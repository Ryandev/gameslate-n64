import { encodeMethod1, type Block1 } from './rnc.encode.js';
import { LEVEL_TABLE_ENTRIES, LEVEL_TABLE_ROM, PLACEMENT_SECTION, POINT_BYTES, POINTS_X, POINTS_Z, TERRAIN_SECTION, type TerrainPoint } from './level.js';

/* Test-only: Space Station Silicon Valley ROMs and level files built from explicit terrain. */

/* the raw table's top value class holds runs of up to 2^15 - 1 literals */
const LITERALS_PER_BLOCK = 30000;
const TERMINATOR = 3;
const LEVELS_AT = LEVEL_TABLE_ROM + LEVEL_TABLE_ENTRIES * 8;

/** Bytes packed as an RNC method-1 file of literal-only blocks. */
export function rnc(bytes: Uint8Array): Uint8Array {
    const blocks: Block1[] = [];
    for (let at = 0; at < bytes.length; at += LITERALS_PER_BLOCK) blocks.push({ chunks: [{ literals: [...bytes.subarray(at, at + LITERALS_PER_BLOCK)] }] });
    return encodeMethod1(blocks).file;
}

/** Section 9's bytes: every point `base`, with `edit` overriding some by file index (i, j). */
export function terrainBytes(base: Partial<TerrainPoint>, edit: (i: number, j: number) => Partial<TerrainPoint> | undefined = () => undefined): Uint8Array {
    const out = new Uint8Array(POINTS_X * POINTS_Z * POINT_BYTES);
    for (let i = 0; i < POINTS_X; i++)
        for (let j = 0; j < POINTS_Z; j++) {
            const p = { floor: 0, upper: 0, structure: 0, flip: false, edges: 0, water: 0, ...base, ...edit(i, j) };
            out.set([p.floor, p.upper, 0, p.structure, p.flip ? 1 : 0, p.edges, p.water, 0], (i * POINTS_Z + j) * POINT_BYTES);
        }
    return out;
}

/** A level file: each section a type byte and its own RNC file, then the terminator, all packed. */
export function levelFile(sections: ReadonlyArray<readonly [number, Uint8Array]>, terminate = true): Uint8Array {
    const parts = sections.flatMap(([type, bytes]) => [Uint8Array.of(type), rnc(bytes)]);
    const all = [...parts, ...(terminate ? [Uint8Array.of(TERMINATOR)] : [])];
    const body = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of all) {
        body.set(p, at);
        at += p.length;
    }
    return rnc(body);
}

/* a placement section with no objects: an s16 count of 0 */
export const NO_PLACEMENTS = new Uint8Array(2);

/** A level that places nothing on this terrain. */
export const terrainLevel = (terrain: Uint8Array) => levelFile([[PLACEMENT_SECTION, NO_PLACEMENTS], [TERRAIN_SECTION, terrain]]);

/** A .z64 ROM with the US header and these level files (1-based); every other level is only a terminator. */
export function syntheticRom(levels: ReadonlyMap<number, Uint8Array>, code = 'NSVE'): Uint8Array {
    const empty = levelFile([]);
    const files = Array.from({ length: LEVEL_TABLE_ENTRIES }, (_, k) => levels.get(k + 1) ?? empty);
    const rom = new Uint8Array(LEVELS_AT + files.reduce((n, f) => n + f.length, 0));
    const view = new DataView(rom.buffer);
    view.setUint32(0, 0x80371240);
    rom.set(Array.from(code, ch => ch.charCodeAt(0)), 0x3b);
    let at = LEVELS_AT;
    files.forEach((f, k) => {
        view.setUint32(LEVEL_TABLE_ROM + k * 8, at);
        rom.set(f, at);
        at += f.length;
        view.setUint32(LEVEL_TABLE_ROM + k * 8 + 4, at);
    });
    return rom;
}

export const romFile = (bytes: Uint8Array, name = 'sssv.z64') => ({ name, size: bytes.length, read: (offset: number, length: number) => bytes.subarray(offset, offset + length) });
