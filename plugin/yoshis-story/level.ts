import { ROM_TABLES } from './addresses.js';
import {
    CAST_YOSHI,
    HEART_FRUIT_CAST_ID,
    MELON_CAST_IDS,
    MELON_HOLDERS,
    MISS_WARP_CAST_IDS,
    SPECIAL_HEART_CAST_ID,
    TELEPORTER_UFNS,
    UFN_DOOR,
    UFN_WARP_PIPE,
    UFN_WARP_VASE,
    type YsCourseSpec,
    type YsMelonRecord,
} from './courses.js';
import type { Rom } from '../rom.js';
import { decompressCmpr } from './cmpr.js';

/*
 * ROM stage/area extractor for Yoshi's Story (`NYSE.0`). `CMPR` files are unpacked by the clean-room
 * decoder in `cmpr.ts`. The tables and layouts are facts from the triage-yoshis-story decomp:
 * - `src/main/dmamgr.c:48-107` (where `CMPR` files are loaded)
 * - `asm/us/nonmatchings/main/O2/65520/func_8006758C.s` (`D_800A6DD4` segment table)
 * - `asm/us/main/6DF40.s:396-508, 820-891` (`D_800A78A0` area table, `AreaHeader`, object placement grid)
 * - `asm/us/main/unitManager.s:756-1170` & `4A430.s:1248-1926` (`D_800A1090` castDB, 16x16 collision tiles)
 */

const CMPR_MAGIC = 0x434d5052; // "CMPR"
const TILE_PX = 16;

export type YsTileKind = 'empty' | 'solid' | 'slope' | 'platform' | 'water';

/** What a placement is: a held melon also says what records it eaten (courses.ts, MELON_HOLDERS). */
export type YsFeatureKind =
    | {
          kind: 'start' | 'melon' | 'heart-fruit' | 'special-heart' | 'miss-warp' | 'warp-vase' | 'warp-pipe' | 'door' | 'exit';
          label: string;
      }
    | { kind: 'held-melon'; label: string; record: YsMelonRecord };

export type YsPlacedFeature = YsFeatureKind & {
    x: number;
    y: number;
    /** its index in the area's placement list, which the game keeps in RAM in the same order */
    entryIndex: number;
};

export interface YsRoom {
    areaId: number;
    widthPx: number;
    heightPx: number;
    tilesX: number;
    tilesY: number;
    /** Row-major `tilesY * tilesX` collision classifications (16x16 world units per tile) */
    tiles: YsTileKind[];
    spawnX: number;
    spawnY: number;
    features: YsPlacedFeature[];
}

export interface RomReaderContext {
    rom: Rom;
    segBases: number[];
    castDb: Map<number, { unitSeg: number; ufn: number }>;
}

function readSegBytes(rom: Rom, segBases: readonly number[], segAddr: number, rawSize: number): Uint8Array {
    const seg = (segAddr >>> 24) & 0x0f;
    const base = segBases[seg] ?? 0;
    const vrom = base + (segAddr & 0x00ffffff);
    if (vrom < 0 || vrom + 4 > rom.bytes.length) {
        throw new Error(`segmented address 0x${segAddr.toString(16)} outside ROM`);
    }
    if (rom.view.getUint32(vrom) === CMPR_MAGIC) {
        return decompressCmpr(rom.bytes, vrom);
    }
    const end = Math.min(rom.bytes.length, vrom + Math.max(rawSize, 4));
    return rom.bytes.subarray(vrom, end);
}

export function buildRomContext(rom: Rom): RomReaderContext {
    if (ROM_TABLES.areaTable + ROM_TABLES.AREA_COUNT * 8 > rom.bytes.length) {
        throw new Error('ROM too small for Yoshi Story tables');
    }
    const segBases = Array.from({ length: 16 }, (_, i) => rom.view.getUint32(ROM_TABLES.segmentBases + i * 4));
    if (segBases[0] !== 0x00001060) {
        throw new Error(`unexpected segment 0 base 0x${(segBases[0] ?? 0).toString(16)}`);
    }
    const castDb = new Map<number, { unitSeg: number; ufn: number }>();
    for (let i = 0; i < ROM_TABLES.CAST_DB_MAX; i++) {
        const at = ROM_TABLES.castDb + i * 12;
        const castId = rom.view.getUint16(at);
        if (castId === 0xffff) break;
        const unitSeg = rom.view.getUint32(at + 4);
        let ufn = 0;
        if (unitSeg !== 0) {
            const uh = readSegBytes(rom, segBases, unitSeg, 0x10);
            if (uh.byteLength >= 0x0c) {
                ufn = new DataView(uh.buffer, uh.byteOffset, uh.byteLength).getUint32(0x08);
            }
        }
        castDb.set(castId, { unitSeg, ufn });
    }
    return { rom, segBases, castDb };
}

function classifyTileWord(tileWord: number): YsTileKind {
    if (tileWord === 0x0000 || tileWord === 0xffff) return 'empty';
    const hi = tileWord >>> 8;
    const lo = tileWord & 0xff;
    const solidity = hi & 0x07;
    const surfaceType = hi & 0xf8;
    const shapeCat = lo >>> 6;
    if (surfaceType === 0x10) return 'water';
    if (surfaceType === 0x38 || surfaceType === 0x40 || solidity === 0) return 'empty';
    if ((hi & 0x03) === 0x02) return 'platform';
    if ((solidity & 0x05) !== 0) return shapeCat === 1 ? 'slope' : 'solid';
    return 'empty';
}

export function classifyPlacedFeature(castId: number, ufn: number): YsFeatureKind | null {
    if (castId === CAST_YOSHI) return { kind: 'start', label: 'Start' };
    if (MELON_CAST_IDS.has(castId)) return { kind: 'melon', label: 'Melon' };
    const holder = MELON_HOLDERS.get(castId);
    if (holder) return { kind: 'held-melon', ...holder };
    if (castId === HEART_FRUIT_CAST_ID) return { kind: 'heart-fruit', label: 'Heart Fruit' };
    if (castId === SPECIAL_HEART_CAST_ID) return { kind: 'special-heart', label: 'Special Heart' };
    if (MISS_WARP_CAST_IDS.has(castId)) return { kind: 'miss-warp', label: `Miss Warp ${castId - 0x4506}` };
    if (ufn === UFN_WARP_VASE) return { kind: 'warp-vase', label: 'Warp Vase' };
    if (ufn === UFN_WARP_PIPE) return { kind: 'warp-pipe', label: 'Warp Pipe' };
    if (ufn === UFN_DOOR) return { kind: 'door', label: 'Door' };
    if (TELEPORTER_UFNS.has(ufn)) return { kind: 'exit', label: 'Area Warp' };
    return null;
}

interface PlacedEntry {
    castId: number;
    x: number;
    y: number;
}

/** The area's placement list: its grid's one cell, 12-byte entries in the order the game copies them. */
function readPlacementList(ctx: RomReaderContext, areaId: number, grid: PlacementGrid): PlacedEntry[] {
    /* func_8006D85C loads only the grid's first cell, so the RAM list is that cell's */
    if (grid.width * grid.height !== 1) {
        throw new Error(`area ${areaId}: a ${grid.width}x${grid.height} placement grid, but the game loads one cell`);
    }
    const hex = (seg: number) => `0x${seg.toString(16)}`;
    const gridBytes = readSegBytes(ctx.rom, ctx.segBases, grid.seg, 4);
    if (gridBytes.byteLength < 4) throw new Error(`area ${areaId}: placement grid ${hex(grid.seg)} is under 4 bytes`);
    const cellSeg = new DataView(gridBytes.buffer, gridBytes.byteOffset, gridBytes.byteLength).getUint32(0);
    if (cellSeg === 0) return [];
    const cellHdr = readSegBytes(ctx.rom, ctx.segBases, cellSeg, 8);
    if (cellHdr.byteLength < 8) throw new Error(`area ${areaId}: placement cell ${hex(cellSeg)} is under 8 bytes`);
    const chv = new DataView(cellHdr.buffer, cellHdr.byteOffset, cellHdr.byteLength);
    const count = chv.getUint16(0);
    const entriesSeg = chv.getUint32(4);
    if (count === 0 || entriesSeg === 0) return [];
    const entries = readSegBytes(ctx.rom, ctx.segBases, entriesSeg, count * 12);
    const ev = new DataView(entries.buffer, entries.byteOffset, entries.byteLength);
    if (count * 12 > ev.byteLength) {
        throw new Error(`area ${areaId}: placement list ${hex(entriesSeg)} of ${count} entries runs past its data`);
    }
    return Array.from({ length: count }, (_, k) => ({
        castId: ev.getUint16(k * 12),
        x: ev.getFloat32(k * 12 + 4),
        y: ev.getFloat32(k * 12 + 8),
    }));
}

export interface PlacementGrid {
    width: number;
    height: number;
    seg: number;
}

/**
 * The area's placed features, each with its index in the placement list, and the first placed
 * background unit that carries a collision pool (0 if none does).
 */
export function readPlacedFeatures(
    ctx: RomReaderContext,
    areaId: number,
    grid: PlacementGrid,
): { features: YsPlacedFeature[]; collisionUnitSeg: number } {
    let collisionUnitSeg = 0;
    const features: YsPlacedFeature[] = [];
    readPlacementList(ctx, areaId, grid).forEach(({ castId, x, y }, entryIndex) => {
        const ce = ctx.castDb.get(castId);
        if (castId >>> 14 === 2 && ce?.unitSeg && collisionUnitSeg === 0 && hasCollisionPool(ctx, ce.unitSeg)) {
            collisionUnitSeg = ce.unitSeg;
        }
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        const kind = classifyPlacedFeature(castId, ce?.ufn ?? 0);
        if (kind) features.push({ ...kind, x, y, entryIndex });
    });
    return { features, collisionUnitSeg };
}

function hasCollisionPool(ctx: RomReaderContext, unitSeg: number): boolean {
    const uh = readSegBytes(ctx.rom, ctx.segBases, unitSeg, 0x64);
    return uh.byteLength >= 0x64 && new DataView(uh.buffer, uh.byteOffset, uh.byteLength).getUint32(0x50) !== 0;
}

function parseAreaRoom(ctx: RomReaderContext, areaId: number, ah: Uint8Array): YsRoom | null {
    const ahv = new DataView(ah.buffer, ah.byteOffset, ah.byteLength);
    const defaultSpawnX = ahv.getFloat32(0x28);
    const defaultSpawnY = ahv.getFloat32(0x2c);
    const gridW = ah[0x58] ?? 0;
    const gridH = ah[0x59] ?? 0;
    const gridSeg = ahv.getUint32(0x5c);
    if (gridW === 0 || gridH === 0 || gridSeg === 0) return null;

    const { features, collisionUnitSeg } = readPlacedFeatures(ctx, areaId, { width: gridW, height: gridH, seg: gridSeg });
    const start = features.filter(f => f.kind === 'start').at(-1);
    const spawnX = start?.x ?? defaultSpawnX;
    const spawnY = start?.y ?? defaultSpawnY;

    if (collisionUnitSeg === 0) return null;
    const uh = readSegBytes(ctx.rom, ctx.segBases, collisionUnitSeg, 0x64);
    const uhv = new DataView(uh.buffer, uh.byteOffset, uh.byteLength);
    const infoBytes = readSegBytes(ctx.rom, ctx.segBases, uhv.getUint32(0x20), 16);
    const iv = new DataView(infoBytes.buffer, infoBytes.byteOffset, infoBytes.byteLength);
    const widthPx = iv.getInt16(0x08);
    const heightPx = iv.getInt16(0x0a);
    if (widthPx <= 0 || heightPx <= 0) return null;

    const sbDesc = readSegBytes(ctx.rom, ctx.segBases, uhv.getUint32(0x40), 12);
    const sbv = new DataView(sbDesc.buffer, sbDesc.byteOffset, sbDesc.byteLength);
    const sbMap = readSegBytes(ctx.rom, ctx.segBases, sbv.getUint32(0x08), sbv.getUint32(0x00));

    const cpDesc = readSegBytes(ctx.rom, ctx.segBases, uhv.getUint32(0x50), 12);
    const cpv = new DataView(cpDesc.buffer, cpDesc.byteOffset, cpDesc.byteLength);
    const cpDecompSize = cpv.getUint32(0x00);
    const cpPool = readSegBytes(ctx.rom, ctx.segBases, cpv.getUint32(0x08), cpDecompSize);
    const poolView = new DataView(cpPool.buffer, cpPool.byteOffset, cpPool.byteLength);

    const wrap = (uh[0x60] ?? 0) === 1;
    const tilesX = widthPx >> 4;
    const tilesY = heightPx >> 4;
    const superBlocksX = (widthPx + 255) >> 8;
    const superBlocksY = (heightPx + 255) >> 8;
    const atlasStrideTiles = cpDecompSize >>> 5;
    const tiles: YsTileKind[] = new Array<YsTileKind>(tilesX * tilesY);

    for (let ty = 0; ty < tilesY; ty++) {
        const rawBy = ty >> 4;
        const by = wrap && superBlocksY > 0 ? rawBy % superBlocksY : rawBy;
        const atlasY = ty & 0x0f;
        for (let tx = 0; tx < tilesX; tx++) {
            const rawBx = tx >> 4;
            const bx = wrap && superBlocksX > 0 ? rawBx % superBlocksX : rawBx;
            const sbIdx = by * superBlocksX + bx;
            const block = sbIdx < sbMap.length ? (sbMap[sbIdx] ?? 0xff) : 0xff;
            if (block === 0xff) {
                tiles[ty * tilesX + tx] = 'empty';
                continue;
            }
            const atlasX = (block << 4) + (tx & 0x0f);
            const byteOff = (atlasY * atlasStrideTiles + atlasX) * 2;
            const word = byteOff + 2 <= poolView.byteLength ? poolView.getUint16(byteOff) : 0xffff;
            tiles[ty * tilesX + tx] = classifyTileWord(word);
        }
    }

    return {
        areaId,
        widthPx: tilesX * TILE_PX,
        heightPx: tilesY * TILE_PX,
        tilesX,
        tilesY,
        tiles,
        spawnX,
        spawnY,
        features,
    };
}

const romCache = new WeakMap<Rom, Map<number, YsRoom[]>>();

function readAllStageRooms(rom: Rom): Map<number, YsRoom[]> {
    const existing = romCache.get(rom);
    if (existing) return existing;
    const ctx = buildRomContext(rom);
    const byStage = new Map<number, YsRoom[]>();

    for (let areaId = 0; areaId < ROM_TABLES.AREA_COUNT; areaId++) {
        const areaSeg = rom.view.getUint32(ROM_TABLES.areaTable + areaId * 8 + 4);
        if (areaSeg === 0) continue;
        const ah = readSegBytes(rom, ctx.segBases, areaSeg, 0x118);
        if (ah.byteLength < 0x118) continue;
        const ahv = new DataView(ah.buffer, ah.byteOffset, ah.byteLength);
        const stageId = ahv.getInt16(0x110);
        if (stageId < 1 || stageId > 24) continue;
        const room = parseAreaRoom(ctx, areaId, ah);
        if (!room) continue;
        const list = byStage.get(stageId) ?? [];
        list.push(room);
        byStage.set(stageId, list);
    }

    romCache.set(rom, byStage);
    return byStage;
}

/** Reads all playable area rooms of a Yoshi's Story course (`stageId 1..24`) from the US ROM. */
export function readYsCourseRooms(rom: Rom, spec: YsCourseSpec): YsRoom[] {
    const rooms = readAllStageRooms(rom).get(spec.stageId);
    if (!rooms || rooms.length === 0) {
        throw new Error(`${spec.id}: no playable rooms found for stageId ${spec.stageId}`);
    }
    return rooms;
}
