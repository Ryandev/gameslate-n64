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
 * translation table (s16 header indices) and the header's behaviorId names the behaviour.
 * spawn_object loads header 0 for an index past the header table; no object map in the US ROM
 * has one, so here it throws, as another ROM would need checking. A setup point
 * (BHV_SETUP_POINT, LevelObjectEntry_SetupPoint) is where racer racerIndex starts when the level
 * is entered by entrance entranceID (spawn_racers reads them that way).
 */

const ENTRIES_AT = 16;
const LENGTH_MASK = 0x3f;
const ID_HIGH_BIT = 0x80;

export interface SetupPoint {
    racer: number;
    entrance: number;
    x: number;
    y: number;
    z: number;
}

/** Each object id's behaviour, from the translation table and the object headers. */
export type BehaviourOf = (objectId: number) => number;

const E = 'struct LevelObjectEntryCommon';
const SP = 'struct LevelObjectEntry_SetupPoint';

/** The level's setup points, in map order. */
export function readSetupPoints(map: Uint8Array, behaviourOf: BehaviourOf): SetupPoint[] {
    const view = new DataView(map.buffer, map.byteOffset, map.byteLength);
    if (map.length < ENTRIES_AT) throw new Error('object map: shorter than its header');
    const size = view.getInt32(0);
    const points: SetupPoint[] = [];
    for (let read = 0; read < size; ) {
        const at = ENTRIES_AT + read;
        if (at + SIZES[E] > map.length) throw new Error(`object map: entry at ${at} runs past the map`);
        const sizeByte = view.getUint8(at + O[`${E}.size`]);
        const length = sizeByte & LENGTH_MASK;
        if (length < SIZES[E] || at + length > map.length) throw new Error(`object map: entry at ${at} is ${length} bytes long`);
        const id = view.getUint8(at + O[`${E}.objectID`]) | ((sizeByte & ID_HIGH_BIT) << 1);
        if (behaviourOf(id) === C.BHV_SETUP_POINT) {
            if (length < SIZES[SP]) throw new Error(`object map: setup point at ${at} is ${length} bytes long`);
            points.push({
                racer: view.getUint8(at + O[`${SP}.racerIndex`]),
                entrance: view.getUint8(at + O[`${SP}.entranceID`]),
                x: view.getInt16(at + O[`${E}.x`]),
                y: view.getInt16(at + O[`${E}.y`]),
                z: view.getInt16(at + O[`${E}.z`]),
            });
        }
        read += length;
    }
    return points;
}

/** The behaviour lookup, from the translation table, the header table's offsets and the headers' section. */
export function behaviourLookup(translation: Uint8Array, headerOffsets: readonly number[], headers: Uint8Array): BehaviourOf {
    const view = new DataView(translation.buffer, translation.byteOffset, translation.byteLength);
    const headerCount = headerOffsets.length - 1;
    return objectId => {
        if ((objectId + 1) * 2 > translation.length) throw new Error(`object id ${objectId} is past the translation table`);
        const translated = view.getInt16(objectId * 2);
        if (translated < 0 || translated >= headerCount) throw new Error(`object id ${objectId} translates to header ${translated} of ${headerCount}`);
        const start = headerOffsets[translated];
        const end = headerOffsets[translated + 1];
        const at = O['struct ObjectHeader.behaviorId'];
        if (start === undefined || end === undefined || end - start <= at || end > headers.length) throw new Error(`object header ${translated} is too short for its behaviour`);
        return new DataView(headers.buffer, headers.byteOffset + start, end - start).getInt8(at);
    };
}
