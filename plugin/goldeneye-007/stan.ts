import { OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { inflateRaw } from '../inflate.js';
import type { Rom } from '../rom.js';

/*
 * GoldenEye's stand tiles (the floor Bond and the guards walk on) from the player's US ROM,
 * read the way load_bg_file loads them:
 * - levelinfotable[] (bg.c) names each stage's stan file and its levelscale;
 * - file_resource_table[] (ob.c) gives each file's ROM address, its size being the gap to the
 *   next entry's (obInit);
 * - the file is 0x1172 then raw DEFLATE (decompressdata);
 * - its tiles start at the header's ptr_firstroom and run until a zero word
 *   (stanBuildRoomData), each a StandFileTile and its points, list_of_tilesizes[count] bytes long;
 * - a point is coord16 (s16 x, y, z) and a link, in stan units: world = stan / levelscale
 *   (setLevelScale; stan.c's inv_level_scale).
 * Both tables sit in the game's data segment, which the ROM keeps compressed too (.cdata).
 */

/*
 * The data segment: linker-script symbols the map's ld reader skips, from build/u/ge007.u.map
 * (`_cdataSegmentRomStart = 0x21990`, `_cdataSegmentRomEnd = 0x33590`,
 * `__dataSegmentVaddrStart = 0x80020d90`). readGeData checks what it finds there.
 */
const CDATA_ROM_START = 0x21990;
const CDATA_ROM_END = 0x33590;
const DATA_VRAM = 0x80020d90;
/* levelinfotable's length: STAGES_MAX (bg.c's own define), and the 0x390 bytes the map gives it
 * before D_8004481C */
const LEVEL_TABLE_COUNT = 38;
/* decompressdata's header */
const RZ_MAGIC = [0x11, 0x72] as const;
/* the header's second word: ptr_firstroom (the file is linked at 0) */
const STAN_FIRST_TILE = 4;
/* list_of_tilesizes (stan.c): a tile's bytes by its point count; a count past it ends the walk */
const TILE_SIZES = [0x20, 0x20, 0x20, 0x20, 0x28, 0x30, 0x38, 0x40, 0x48, 0x50, 0x58];
/* StandFileTile's tail half: pointCount in its top 4 bits (the game masks `>> 12 & 0xf`) */
const TILE_TAIL = 6;

export type Vec3 = [number, number, number];

export interface StanTile {
    /** StandTile.room: the room the game files the tile under (prop->stan->room) */
    room: number;
    /** 24-bit packed tile id `(stanIdHi << 8) | stanIdLo` matched by `stanMatchTileName` (`stan.c`) */
    stanId?: number;
    /** the polygon's points in world units */
    points: Vec3[];
}

/** The game's data segment, unpacked. */
export interface GeData {
    view: DataView;
    /** a NUL-terminated string at a data-segment address */
    string(vaddr: number): string;
    word(vaddr: number): number;
}

export function unpackRz(bytes: Uint8Array, what: string): Uint8Array {
    if (bytes[0] !== RZ_MAGIC[0] || bytes[1] !== RZ_MAGIC[1]) throw new Error(`${what}: no 0x1172 header`);
    return inflateRaw(bytes.subarray(2));
}

export function readGeData(rom: Rom): GeData {
    const bytes = unpackRz(rom.bytes.subarray(CDATA_ROM_START, CDATA_ROM_END), 'the data segment');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const offset = (vaddr: number) => {
        const at = vaddr - DATA_VRAM;
        if (at < 0 || at >= bytes.length) throw new Error(`0x${vaddr.toString(16)} is outside the data segment`);
        return at;
    };
    return {
        view,
        word: vaddr => view.getUint32(offset(vaddr)),
        string(vaddr) {
            let at = offset(vaddr);
            let out = '';
            while (at < bytes.length && bytes[at] !== 0) out += String.fromCharCode(bytes[at++] ?? 0);
            return out;
        },
    };
}

/** Each file's ROM span by name (file_resource_table, ended by the entry after the last). */
export function geFiles(data: GeData): Map<string, { start: number; end: number }> {
    const entry = (i: number) => S.file_resource_table + i * SIZES['struct fileentry'];
    if (data.word(entry(0)) !== 0 || data.string(data.word(entry(0) + O['struct fileentry.filename'])) !== '')
        throw new Error("file_resource_table doesn't start with the empty entry");
    const files = new Map<string, { start: number; end: number }>();
    for (let i = 1; data.word(entry(i)) === i; i++) {
        const name = data.string(data.word(entry(i) + O['struct fileentry.filename']));
        const start = data.word(entry(i) + O['struct fileentry.hw_address']);
        const end = data.word(entry(i + 1) + O['struct fileentry.hw_address']);
        if (end >= start) files.set(name, { start, end });
    }
    return files;
}

export interface GeLevelFiles {
    stan: string;
    setup: string;
    scale: number;
}

/** levelinfotable's entry and setup_text_pointers[] name for a stage, as load_bg_file / prop.c find them. */
export function levelFiles(data: GeData, levelId: number): GeLevelFiles {
    for (let i = 0; i < LEVEL_TABLE_COUNT; i++) {
        const entry = S.levelinfotable + i * SIZES['struct levelentry'];
        if (data.view.getInt32(entry + O['struct levelentry.levelID'] - DATA_VRAM) !== levelId) continue;
        const setupPtr = data.word(S.setup_text_pointers + levelId * 4);
        return {
            stan: data.string(data.word(entry + O['struct levelentry.bg_stan_filename'])),
            setup: setupPtr !== 0 ? data.string(setupPtr) : '',
            scale: data.view.getFloat32(entry + O['struct levelentry.levelscale'] - DATA_VRAM),
        };
    }
    throw new Error(`levelinfotable has no stage ${levelId}`);
}

/** A stan file's tiles, in world units (`scale` is the stage's levelscale). */
export function parseStan(file: Uint8Array, scale: number): StanTile[] {
    if (!Number.isFinite(scale) || scale <= 0) throw new Error(`a level scale of ${scale}`);
    const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
    const inverse = Math.fround(1 / scale);
    const tiles: StanTile[] = [];
    for (let at = view.getUint32(STAN_FIRST_TILE); view.getUint32(at) !== 0; ) {
        const count = view.getUint16(at + TILE_TAIL) >> 12;
        const size = TILE_SIZES[count];
        if (size === undefined) throw new Error(`a stand tile at 0x${at.toString(16)} with ${count} points`);
        const points: Vec3[] = [];
        for (let i = 0; i < count; i++) {
            /* the points follow the tile's header */
            const p = at + SIZES.StandFileTile + i * SIZES.StandFilePoint;
            points.push([
                view.getInt16(p + O['StandFilePoint.x']) * inverse,
                view.getInt16(p + O['StandFilePoint.y']) * inverse,
                view.getInt16(p + O['StandFilePoint.z']) * inverse,
            ]);
        }
        const stanId = (view.getUint16(at) << 8) | view.getUint8(at + 2);
        tiles.push({ room: view.getUint8(at + O['StandTile.room']), stanId, points });
        at += size;
    }
    if (tiles.length === 0) throw new Error('a stan file with no tiles');
    return tiles;
}

/** A stage's stand tiles from the ROM, through the game's own tables. */
export function readStageTiles(rom: Rom, data: GeData, files: ReadonlyMap<string, { start: number; end: number }>, levelId: number): StanTile[] {
    const level = levelFiles(data, levelId);
    const span = files.get(level.stan);
    if (!span) throw new Error(`no file ${level.stan} in file_resource_table`);
    return parseStan(unpackRz(rom.bytes.subarray(span.start, span.end), level.stan), level.scale);
}
