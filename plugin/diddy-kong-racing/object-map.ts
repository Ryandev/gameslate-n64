/*! Derived from DavidSM64/Diddy-Kong-Racing (CC0 1.0, its contributors) */
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';

/*
 * A level's object map, unpacked (track_spawn_objects, objects.c): an s32 byte count at the
 * start, the entries from byte 16 (gObjectMap is s32 *, and the spawn list starts
 * sizeof(uintptr_t) words in), read while fewer than that many bytes have gone by. Each entry
 * starts with LevelObjectEntryCommon: the object id's low byte, then its size (the low six bits,
 * the entry's length in bytes) whose top bit is the id's ninth bit, then s16 x, y, z.
 *
 * What an entry is comes from its object header: spawn_object maps the id through the
 * translation table (s16 header indices) and load_object_header reads the header, whose
 * behaviorId names the behaviour and whose modelIds (an offset from the header's start) list its
 * models. spawn_object loads header 0 for an index past the header table; no object map in the
 * US ROM has one, so here it throws, as another ROM would need checking. A setup point
 * (BHV_SETUP_POINT, LevelObjectEntry_SetupPoint) is where racer racerIndex starts when the level
 * is entered by entrance entranceID (spawn_racers reads them that way).
 */

const ENTRIES_AT = 16;
const LENGTH_MASK = 0x3f;
const ID_HIGH_BIT = 0x80;
const MODEL_ID_BYTES = 4;

export interface SetupPoint {
    racer: number;
    entrance: number;
    x: number;
    y: number;
    z: number;
}

/** What load_object_header gives spawn_object for an object id. */
export interface DkrObjectHeader {
    behaviour: number;
    scale: number;
    modelType: number;
    modelIds: readonly number[];
}

export type HeaderOf = (objectId: number) => DkrObjectHeader;

/** One object map entry: its nine-bit id, position, and all its bytes. */
export interface MapEntry {
    id: number;
    x: number;
    y: number;
    z: number;
    at: number;
    bytes: Uint8Array;
    view: DataView;
}

const E = 'struct LevelObjectEntryCommon';
const SP = 'struct LevelObjectEntry_SetupPoint';
const GB = 'struct LevelObjectEntry_GoldenBalloon';
const H = 'struct ObjectHeader';

/** Every entry of an unpacked object map, in spawn order. */
export function readMapEntries(map: Uint8Array): MapEntry[] {
    const view = new DataView(map.buffer, map.byteOffset, map.byteLength);
    if (map.length < ENTRIES_AT) throw new Error('object map: shorter than its header');
    const size = view.getInt32(0);
    const entries: MapEntry[] = [];
    for (let read = 0; read < size; ) {
        const at = ENTRIES_AT + read;
        if (at + SIZES[E] > map.length) throw new Error(`object map: entry at ${at} runs past the map`);
        const sizeByte = view.getUint8(at + O[`${E}.size`]);
        const length = sizeByte & LENGTH_MASK;
        if (length < SIZES[E] || at + length > map.length) throw new Error(`object map: entry at ${at} is ${length} bytes long`);
        const bytes = map.subarray(at, at + length);
        entries.push({
            id: view.getUint8(at + O[`${E}.objectID`]) | ((sizeByte & ID_HIGH_BIT) << 1),
            x: view.getInt16(at + O[`${E}.x`]),
            y: view.getInt16(at + O[`${E}.y`]),
            z: view.getInt16(at + O[`${E}.z`]),
            at,
            bytes,
            view: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
        });
        read += length;
    }
    return entries;
}

/** The level's setup points, in map order. */
export function readSetupPoints(entries: readonly MapEntry[], headerOf: HeaderOf): SetupPoint[] {
    return entries
        .filter(e => headerOf(e.id).behaviour === C.BHV_SETUP_POINT)
        .map(e => {
            if (e.bytes.length < SIZES[SP]) throw new Error(`object map: setup point at ${e.at} is ${e.bytes.length} bytes long`);
            return { racer: e.view.getUint8(O[`${SP}.racerIndex`]), entrance: e.view.getUint8(O[`${SP}.entranceID`]), x: e.x, y: e.y, z: e.z };
        });
}

/** A golden balloon lying in the level; one Taj leaves for a challenge won isn't there until then. */
export interface GoldenBalloon {
    id: number;
    x: number;
    y: number;
    z: number;
}

/** A balloon Taj leaves for the challenge (1 to 3) it names. */
export interface TajBalloon extends GoldenBalloon {
    challenge: number;
}

/** Every golden balloon, by balloonID, with its challengeID (0 for one no challenge holds back). */
function readBalloons(entries: readonly MapEntry[], headerOf: HeaderOf): TajBalloon[] {
    return entries
        .filter(e => headerOf(e.id).behaviour === C.BHV_GOLDEN_BALLOON)
        .map(e => {
            if (e.bytes.length < SIZES[GB]) throw new Error(`object map: golden balloon at ${e.at} is ${e.bytes.length} bytes long`);
            return { id: e.view.getInt8(O[`${GB}.balloonID`]), challenge: e.view.getInt8(O[`${GB}.challengeID`]), x: e.x, y: e.y, z: e.z };
        })
        .sort((a, b) => a.id - b.id);
}

/** The level's golden balloons, by balloonID, without Taj's (a challengeID, obj_init_goldenballoon). */
export const readGoldenBalloons = (entries: readonly MapEntry[], headerOf: HeaderOf): GoldenBalloon[] =>
    readBalloons(entries, headerOf).flatMap(({ challenge, ...b }) => (challenge === 0 ? [b] : []));

/** The balloons Taj leaves, by balloonID. */
export const readTajBalloons = (entries: readonly MapEntry[], headerOf: HeaderOf): TajBalloon[] => readBalloons(entries, headerOf).filter(b => b.challenge !== 0);

function readHeader(header: DataView, index: number): DkrObjectHeader {
    if (header.byteLength < SIZES[H]) throw new Error(`object header ${index} is ${header.byteLength} bytes, not ${SIZES[H]}`);
    const count = header.getInt8(O[`${H}.numberOfModelIds`]);
    const ids = header.getUint32(O[`${H}.modelIds`]);
    if (count < 0 || ids + count * MODEL_ID_BYTES > header.byteLength) throw new Error(`object header ${index}: ${count} model ids at ${ids} run past it`);
    return {
        behaviour: header.getInt8(O[`${H}.behaviorId`]),
        scale: header.getFloat32(O[`${H}.scale`]),
        modelType: header.getInt8(O[`${H}.modelType`]),
        modelIds: Array.from({ length: count }, (_, i) => header.getInt32(ids + i * MODEL_ID_BYTES)),
    };
}

/** The header lookup, from the translation table, the header table's offsets and the headers' section. */
export function headerLookup(translation: Uint8Array, headerOffsets: readonly number[], headers: Uint8Array): HeaderOf {
    const view = new DataView(translation.buffer, translation.byteOffset, translation.byteLength);
    const headerCount = headerOffsets.length - 1;
    const read = new Map<number, DkrObjectHeader>();
    return objectId => {
        if ((objectId + 1) * 2 > translation.length) throw new Error(`object id ${objectId} is past the translation table`);
        const translated = view.getInt16(objectId * 2);
        if (translated < 0 || translated >= headerCount) throw new Error(`object id ${objectId} translates to header ${translated} of ${headerCount}`);
        const known = read.get(translated);
        if (known) return known;
        const start = headerOffsets[translated];
        const end = headerOffsets[translated + 1];
        if (start === undefined || end === undefined || end > headers.length) throw new Error(`object header ${translated} runs past its section`);
        const header = readHeader(new DataView(headers.buffer, headers.byteOffset + start, end - start), translated);
        read.set(translated, header);
        return header;
    };
}
