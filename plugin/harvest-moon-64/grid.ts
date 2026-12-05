import type { Rom } from '../rom.js';
import { HM64_EXITS } from './exits.js';
import { HM64_MAPS } from './maps.js';

/*
 * Harvest Moon 64's uncompressed map binaries, read as src/system/map.c and
 * src/game/initialize.c's loadMapAddresses (0x8002CFD4, ROM 0x2DBD4..0x2E468) read them:
 *
 *   loadMapAddresses calls setMapDataAddresses(mapIndex, romStart, romEnd) (jal 0x0c00ee77) 91
 *   times for the US build (NYWE.0). Three entries are 16-byte dummy stubs (8 EMPTY_MAP_1,
 *   65 EMPTY_MAP_2, 68 MINE / _emptyMineMapSegmentRomStart; the playable winter mine is 69 MINE_2).
 *
 *   Each real map slice begins with ten big-endian u32 section offsets:
 *     [0] MapGrid (setMapGrid, map.c:1725): tileSizeX [4], tileSizeZ [5], mapWidth [6],
 *         mapHeight [7], little-endian u16 tileCount [10..11], then mapWidth × mapHeight
 *         little-endian u16 entries [12..] (0 = void, v > 0 => tile v - 1).
 *     [1] Mesh tiles (setTileVertexData, map.c:1901): u32 tileOffsets[tileCount] (BE); at
 *         mesh + tileOffsets[t], byte [5] is fallbackHeight.
 *     [2] TerrainQuads (setTerrainQuad, map.c:2369): 4-byte header, then tileCount × 19-byte
 *         records (baseHeight at [0], six triangle vertex Y bytes at [2, 5, 8, 11, 14, 17]).
 *     [3] Level interactions (getLevelInteractionIndexFromPosition, map.c:1347): 4-byte header,
 *         then mapWidth × mapHeight u8 interaction indices.
 */

export const LOAD_MAP_ADDRS_ROM = 0x2dbd4;
export const LOAD_MAP_ADDRS_END = 0x2e468;
export const JAL_SET_MAP_DATA_ADDRS = 0x0c00ee77;
/* entity.c:1755-1756: entityTopBound = y + 24, entityLowerBound = y - 24 */
export const COLLISION_STEP = 24;
const SHIPPING_BIN_MAPS = new Set([82, 86, 88, 89]);
const SHIPPING_BIN_INTERACTION = 0x10;
const DUMMY_SLICE_MAX = 64;

/** The 47 playable unique locations in HM64_MAPS (excluding the 3 16-byte dummy stubs). */
export const HM64_PLAYABLE_MAPS: ReadonlyArray<{ id: string; name: string; baseMap: number }> = (() => {
    const dummyIds = new Set(['empty-map-1', 'empty-map-2', 'mine']);
    const seen = new Set<string>();
    const out: Array<{ id: string; name: string; baseMap: number }> = [];
    for (const [baseMap, [id, name]] of HM64_MAPS) {
        if (dummyIds.has(id) || seen.has(id)) continue;
        seen.add(id);
        out.push({ id, name, baseMap });
    }
    return out;
})();

export interface GridCell {
    /** effective terrain collision height from getTerrainHeight (map.c:986) */
    height: number;
    /** flat visual mesh (y=0) with impassable fallbackHeight >= 24 (e.g. ocean/pond water) */
    barrier: boolean;
}

export interface GridPin {
    id: string;
    label: string;
    x: number;
    z: number;
    kind: 'exit' | 'poi';
}

export interface Hm64Grid {
    width: number;
    height: number;
    tileSizeX: number;
    tileSizeZ: number;
    /** map.c:373-374: ((mapWidth * tileSizeX) / 2) + (tileSizeX / 2) */
    originX: number;
    originZ: number;
    /** width × height row-major (z * width + x); null on void (gridToTileIndex == 0) */
    cells: ReadonlyArray<GridCell | null>;
    pins: readonly GridPin[];
}

function execStep(ins: number, regs: number[]): void {
    const op = ins >>> 26;
    const rs = (ins >>> 21) & 31;
    const rt = (ins >>> 16) & 31;
    const imm = ins & 0xffff;
    const simm = (imm << 16) >> 16;
    if (op === 15) regs[rt] = (imm << 16) >>> 0;
    else if (op === 9) regs[rt] = ((regs[rs] ?? 0) + simm) >>> 0;
    else if (op === 13) regs[rt] = ((regs[rs] ?? 0) | imm) >>> 0;
    else if ((ins & 0xfc0007ff) === 0x00000021) regs[(ins >>> 11) & 31] = ((regs[rs] ?? 0) + (regs[rt] ?? 0)) >>> 0;
    else if ((ins & 0xfc0007ff) === 0x00000025) regs[(ins >>> 11) & 31] = ((regs[rs] ?? 0) | (regs[rt] ?? 0)) >>> 0;
}

/** Decodes loadMapAddresses (ROM 0x2DBD4..0x2E468) -> mapIndex -> [romStart, romEnd]. */
export function readMapRomRanges(rom: Rom): ReadonlyMap<number, readonly [number, number]> {
    if (rom.bytes.length < LOAD_MAP_ADDRS_END) {
        throw new Error('HM64 ROM is shorter than loadMapAddresses');
    }
    const ranges = new Map<number, readonly [number, number]>();
    const regs = new Array<number>(32).fill(0);
    for (let pc = LOAD_MAP_ADDRS_ROM; pc < LOAD_MAP_ADDRS_END; pc += 4) {
        const ins = rom.view.getUint32(pc);
        if (ins === JAL_SET_MAP_DATA_ADDRS) {
            execStep(rom.view.getUint32(pc + 4), regs);
            ranges.set(regs[4] ?? 0, [regs[5] ?? 0, regs[6] ?? 0]);
            pc += 4;
        } else {
            execStep(ins, regs);
        }
    }
    if (ranges.size === 0) {
        throw new Error('HM64 loadMapAddresses code not found at 0x2DBD4 (not US NYWE.0?)');
    }
    return ranges;
}

function readTileHeights(slice: Uint8Array, view: DataView, meshOff: number, quadOff: number, tileCount: number): GridCell[] {
    const tiles: GridCell[] = [];
    for (let t = 0; t < tileCount; t++) {
        const tileRel = view.getUint32(meshOff + t * 4);
        if (meshOff + tileRel + 8 > slice.length) throw new Error(`tile ${t} mesh offset out of range`);
        const yOffset = slice[meshOff + tileRel + 4] ?? 0;
        const fallback = slice[meshOff + tileRel + 5] ?? 0;
        const q = quadOff + 4 + t * 19;
        if (q + 19 > slice.length) throw new Error(`tile ${t} terrain quad out of range`);
        const base = slice[q] ?? 0;
        const ySum =
            (slice[q + 2] ?? 0) +
            (slice[q + 5] ?? 0) +
            (slice[q + 8] ?? 0) +
            (slice[q + 11] ?? 0) +
            (slice[q + 14] ?? 0) +
            (slice[q + 17] ?? 0);
        /* map.c:976, 1027-1047: getTerrainHeightAtPosition adds tile->yOffset to local quad/fallback height */
        const height = yOffset + (ySum > 0 ? Math.round(ySum / 6) : fallback || base);
        tiles.push({ height, barrier: ySum === 0 && fallback >= COLLISION_STEP });
    }
    return tiles;
}

function clusterCells(width: number, height: number, match: (idx: number) => boolean): Array<Array<[number, number]>> {
    const seen = new Uint8Array(width * height);
    const clusters: Array<Array<[number, number]>> = [];
    for (let z = 0; z < height; z++) {
        for (let x = 0; x < width; x++) {
            const start = z * width + x;
            if (seen[start] || !match(start)) continue;
            seen[start] = 1;
            const queue: Array<[number, number]> = [[x, z]];
            for (let head = 0; head < queue.length; head++) {
                const [cx, cz] = queue[head] ?? [0, 0];
                for (let dz = -1; dz <= 1; dz++) {
                    for (let dx = -1; dx <= 1; dx++) {
                        const nx = cx + dx;
                        const nz = cz + dz;
                        if (nx < 0 || nz < 0 || nx >= width || nz >= height) continue;
                        const ni = nz * width + nx;
                        if (!seen[ni] && match(ni)) {
                            seen[ni] = 1;
                            queue.push([nx, nz]);
                        }
                    }
                }
            }
            clusters.push(queue);
        }
    }
    return clusters;
}

function buildPins(
    baseMap: number,
    dims: { width: number; height: number; tileSizeX: number; tileSizeZ: number; originX: number; originZ: number },
    interactions: Uint8Array,
): GridPin[] {
    const { width, height, tileSizeX, tileSizeZ, originX, originZ } = dims;
    const worldCenter = (cells: ReadonlyArray<[number, number]>): [number, number] => {
        const sx = cells.reduce((s, [gx]) => s + (gx + 0.5) * tileSizeX - originX, 0);
        const sz = cells.reduce((s, [, gz]) => s + (gz + 0.5) * tileSizeZ - originZ, 0);
        return [Math.round((sx / cells.length) * 10) / 10, Math.round((sz / cells.length) * 10) / 10];
    };
    const pins: GridPin[] = [];
    const mapExits = HM64_EXITS.get(baseMap);
    if (mapExits) {
        let exitSeq = 0;
        for (const [interIdx, destBaseMap] of mapExits) {
            if (destBaseMap === baseMap) continue;
            const destName = HM64_MAPS.get(destBaseMap)?.[1] ?? `Map ${destBaseMap}`;
            for (const cluster of clusterCells(width, height, i => interactions[i] === interIdx)) {
                const [x, z] = worldCenter(cluster);
                pins.push({ id: `exit-${exitSeq++}`, label: `To ${destName}`, x, z, kind: 'exit' });
            }
        }
    }
    if (SHIPPING_BIN_MAPS.has(baseMap)) {
        const bins = clusterCells(width, height, i => interactions[i] === SHIPPING_BIN_INTERACTION);
        bins.forEach((cluster, i) => {
            const [x, z] = worldCenter(cluster);
            pins.push({ id: i === 0 ? 'shipping-bin' : `shipping-bin-${i + 1}`, label: 'Shipping Bin', x, z, kind: 'poi' });
        });
    }
    return pins;
}

/** Reads one map's tile height/collision grid and exit/POI pins from the ROM. */
export function readMapGrid(
    rom: Rom,
    baseMap: number,
    name: string,
    ranges: ReadonlyMap<number, readonly [number, number]> = readMapRomRanges(rom),
): Hm64Grid {
    const range = ranges.get(baseMap);
    if (!range) throw new Error(`${name} (map ${baseMap}): not in loadMapAddresses`);
    const [start, end] = range;
    if (start >= end || end > rom.bytes.length || end - start <= DUMMY_SLICE_MAX) {
        throw new Error(`${name} (map ${baseMap}): empty or out-of-range slice ${start}..${end}`);
    }
    const slice = rom.bytes.subarray(start, end);
    const view = new DataView(slice.buffer, slice.byteOffset, slice.byteLength);
    const gridOff = view.getUint32(0);
    const meshOff = view.getUint32(4);
    const quadOff = view.getUint32(8);
    const interOff = view.getUint32(12);
    if (Math.max(gridOff + 12, meshOff, quadOff + 4, interOff + 4) > slice.length) {
        throw new Error(`${name} (map ${baseMap}): section offset outside map slice`);
    }
    const tileSizeX = slice[gridOff + 4] ?? 0;
    const tileSizeZ = slice[gridOff + 5] ?? 0;
    const width = slice[gridOff + 6] ?? 0;
    const height = slice[gridOff + 7] ?? 0;
    const tileCount = view.getUint16(gridOff + 10, true);
    if (width === 0 || height === 0 || tileSizeX === 0 || tileSizeZ === 0) {
        throw new Error(`${name} (map ${baseMap}): zero grid dimensions`);
    }
    const count = width * height;
    if (gridOff + 12 + count * 2 > slice.length || interOff + 4 + count > slice.length) {
        throw new Error(`${name} (map ${baseMap}): grid data truncated`);
    }
    const tiles = readTileHeights(slice, view, meshOff, quadOff, tileCount);
    const cells: Array<GridCell | null> = [];
    for (let i = 0; i < count; i++) {
        const raw = view.getUint16(gridOff + 12 + i * 2, true);
        if (raw === 0) {
            cells.push(null);
        } else {
            const tile = tiles[raw - 1];
            if (!tile) throw new Error(`${name} (map ${baseMap}): cell ${i} references tile ${raw - 1} >= ${tileCount}`);
            cells.push(tile);
        }
    }
    const originX = Math.floor((width * tileSizeX) / 2) + Math.floor(tileSizeX / 2);
    const originZ = Math.floor((height * tileSizeZ) / 2) + Math.floor(tileSizeZ / 2);
    const interactions = slice.subarray(interOff + 4, interOff + 4 + count);
    return {
        width,
        height,
        tileSizeX,
        tileSizeZ,
        originX,
        originZ,
        cells,
        pins: buildPins(baseMap, { width, height, tileSizeX, tileSizeZ, originX, originZ }, interactions),
    };
}
