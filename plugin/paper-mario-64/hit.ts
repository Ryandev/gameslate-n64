import type { Rom } from '../rom.js';
import { yay0Decode } from '../yay0.js';
import { AREAS } from './data.js';
import { readFoliageDrops } from './foliage.js';
import { blueprintTypeReader, readPlacements, type Pm64Placement } from './placements.js';

/*
 * Paper Mario's room collision meshes, read as src/world/world.c and src/collision.c read them:
 *
 *   - gAreas (VRAM 0x800934F0, ROM 0x6E8F0) lists 28 AreaConfig records (s32 mapCount,
 *     MapConfig* maps, char* id, char* jpName). Three entries are non-playable (end, gv, tst).
 *   - Each MapConfig (0x20 bytes) names its room id (e.g. "kmr_00"), MapSettings* settings, and
 *     overlay DMA range (dmaStart, dmaEnd, dmaDest). Five Goomba Region slots (kmr_21..kmr_24,
 *     kmr_30) are 2D chapter/game-end title cards or save prompts with no 3D room gameplay.
 *     Nineteen rooms override wMapHitName inside their overlay (e.g. pra_06 -> "pra_05_hit").
 *   - ASSET_TABLE_FIRST_ENTRY (ROM 0x1E40020) indexes every "<map>_hit" Yay0 asset by 16-byte
 *     ASCII name.
 *   - HitFile (collision.c:171): u32be collisionOffset -> HitFileHeader (numColliders,
 *     collidersOffset, numVertices, verticesOffset, boundingBoxesDataSize, boundingBoxesOffset).
 */

export const G_AREAS_ROM = 0x6e8f0;
export const MAIN_VRAM_TO_ROM = 0x80024c00;
export const ASSET_TABLE_FIRST_ENTRY = 0x1e40020;
const ASSET_HEADER_BYTES = 0x1c;
const AREA_COUNT = 28;
const COLLIDER_FLAG_IGNORE_PLAYER = 0x00010000;
const NON_PLAYABLE_ROOM_IDS = new Set(['kmr_21', 'kmr_22', 'kmr_23', 'kmr_24', 'kmr_30']);
const NON_PLAYABLE_AREA_IDS = new Set(['ending', 'game-over', 'test-map']);

export const PLAYABLE_AREAS: ReadonlyArray<{ areaIndex: number; code: string; id: string; name: string }> =
    AREAS.flatMap((a, areaIndex) =>
        NON_PLAYABLE_AREA_IDS.has(a.id) ? [] : [{ areaIndex, code: a.code, id: a.id, name: a.name }],
    );

export type Point2 = [number, number];

export interface FloorTri {
    pts: [Point2, Point2, Point2];
    y: number;
}

export interface Pm64Entry {
    x: number;
    y: number;
    z: number;
    yaw: number;
}

export interface Pm64Room {
    mapIndex: number;
    code: string;
    floors: FloorTri[];
    walls: Array<[Point2, Point2]>;
    entries: Pm64Entry[];
    /** the items its scripts place (placements.ts) and its trees and bushes drop (foliage.ts) */
    placements: Pm64Placement[];
    /** item calls whose item or position is only known at run time, and tree and bush binds whose drops can't be read */
    unreadPlacements: number;
}

const romOf = (vram: number): number => vram - MAIN_VRAM_TO_ROM;

function readCString(bytes: Uint8Array, off: number, maxLen = 16): string {
    if (off < 0 || off >= bytes.length) throw new Error(`string offset 0x${off.toString(16)} outside ROM`);
    let out = '';
    for (let i = 0; i < maxLen && off + i < bytes.length; i++) {
        const b = bytes[off + i] ?? 0;
        if (b === 0) break;
        out += String.fromCharCode(b);
    }
    return out;
}

/** Reads ASSET_TABLE_FIRST_ENTRY (ROM 0x1E40020) -> assetName -> ROM byte offset. */
export function readAssetOffsets(rom: Rom): ReadonlyMap<string, number> {
    if (ASSET_TABLE_FIRST_ENTRY + ASSET_HEADER_BYTES > rom.bytes.length) {
        throw new Error('Paper Mario ROM shorter than asset table');
    }
    const tableBytes = rom.view.getUint32(ASSET_TABLE_FIRST_ENTRY + 0x10);
    if (tableBytes === 0 || tableBytes % ASSET_HEADER_BYTES !== 0 || ASSET_TABLE_FIRST_ENTRY + tableBytes > rom.bytes.length) {
        throw new Error('Paper Mario asset table header not found at 0x1E40020 (not US NMQE.0?)');
    }
    const map = new Map<string, number>();
    for (let off = 0; off < tableBytes; off += ASSET_HEADER_BYTES) {
        const base = ASSET_TABLE_FIRST_ENTRY + off;
        const name = readCString(rom.bytes, base, 16);
        const rel = rom.view.getUint32(base + 0x10);
        if (name) map.set(name, ASSET_TABLE_FIRST_ENTRY + rel);
    }
    return map;
}

function findHitOverride(rom: Rom, dmaStart: number, dmaEnd: number): string | null {
    if (dmaEnd <= dmaStart || dmaEnd > rom.bytes.length) return null;
    const slice = rom.bytes.subarray(dmaStart, dmaEnd);
    let cur = '';
    for (let i = 0; i < slice.length; i++) {
        const b = slice[i] ?? 0;
        if ((b >= 0x30 && b <= 0x39) || (b >= 0x61 && b <= 0x7a) || b === 0x5f) {
            cur += String.fromCharCode(b);
        } else {
            if (b === 0 && cur.endsWith('_hit') && cur.length >= 6 && cur.length <= 15) return cur;
            cur = '';
        }
    }
    return null;
}

function readEntries(rom: Rom, settingsVram: number, dmaStart: number, dmaEnd: number, dmaDest: number): Pm64Entry[] {
    const size = dmaEnd - dmaStart;
    if (size <= 0 || dmaEnd > rom.bytes.length) return [];
    const rel = settingsVram - dmaDest;
    if (rel < 0 || rel + 0x40 > size) return [];
    const so = dmaStart + rel;
    const entryPtr = rom.view.getUint32(so + 0x14);
    const entryCount = rom.view.getInt32(so + 0x18);
    const eRel = entryPtr - dmaDest;
    if (entryCount <= 0 || entryCount > 64 || eRel < 0 || eRel + entryCount * 16 > size) return [];
    const entries: Pm64Entry[] = [];
    for (let i = 0; i < entryCount; i++) {
        const eo = dmaStart + eRel + i * 16;
        entries.push({
            x: rom.view.getFloat32(eo),
            y: rom.view.getFloat32(eo + 4),
            z: rom.view.getFloat32(eo + 8),
            yaw: rom.view.getFloat32(eo + 12),
        });
    }
    return entries;
}

function parseHitBytes(hit: Uint8Array): { floors: FloorTri[]; walls: Array<[Point2, Point2]> } {
    const v = new DataView(hit.buffer, hit.byteOffset, hit.byteLength);
    const colOff = v.getUint32(0);
    if (colOff === 0 || colOff + 0x18 > hit.length) return { floors: [], walls: [] };
    const numColliders = v.getInt16(colOff + 0x00);
    const collidersOff = v.getInt32(colOff + 0x04);
    const numVertices = v.getInt16(colOff + 0x08);
    const verticesOff = v.getInt32(colOff + 0x0c);
    const aabbWords = v.getInt16(colOff + 0x10);
    const aabbsOff = v.getInt32(colOff + 0x14);
    const verts: Array<[number, number, number]> = [];
    for (let i = 0; i < numVertices; i++) {
        const vo = verticesOff + i * 6;
        verts.push([v.getInt16(vo), v.getInt16(vo + 2), v.getInt16(vo + 4)]);
    }
    const floors: FloorTri[] = [];
    const walls: Array<[Point2, Point2]> = [];
    const seenWalls = new Set<string>();
    const addWall = (a: Point2, b: Point2) => {
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1) return;
        const k1 = `${a[0]},${a[1]}`;
        const k2 = `${b[0]},${b[1]}`;
        const key = k1 < k2 ? `${k1}:${k2}` : `${k2}:${k1}`;
        if (seenWalls.has(key)) return;
        seenWalls.add(key);
        walls.push([a, b]);
    };
    for (let c = 0; c < numColliders; c++) {
        const co = collidersOff + c * 0x0c;
        const bboxWordOff = v.getInt16(co + 0x00);
        const numTris = v.getInt16(co + 0x06);
        const trisOff = v.getInt32(co + 0x08);
        if (numTris <= 0) continue;
        let flags = 0;
        if (bboxWordOff >= 0 && bboxWordOff + 7 <= aabbWords) {
            flags = v.getInt32(aabbsOff + bboxWordOff * 4 + 0x18);
        }
        if ((flags & COLLIDER_FLAG_IGNORE_PLAYER) !== 0) continue;
        for (let t = 0; t < numTris; t++) {
            const packed = v.getUint32(trisOff + t * 4);
            const p1 = verts[packed & 0x3ff];
            const p2 = verts[(packed >>> 10) & 0x3ff];
            const p3 = verts[(packed >>> 20) & 0x3ff];
            if (!p1 || !p2 || !p3) continue;
            const e13x = p3[0] - p1[0];
            const e13y = p3[1] - p1[1];
            const e13z = p3[2] - p1[2];
            const e21x = p1[0] - p2[0];
            const e21y = p1[1] - p2[1];
            const e21z = p1[2] - p2[2];
            const nx = e13y * e21z - e13z * e21y;
            const ny = e13z * e21x - e13x * e21z;
            const nz = e13x * e21y - e13y * e21x;
            const len = Math.hypot(nx, ny, nz);
            if (len === 0) continue;
            const normalY = ny / len;
            if (normalY >= 0.45) {
                floors.push({
                    pts: [
                        [p1[0], p1[2]],
                        [p2[0], p2[2]],
                        [p3[0], p3[2]],
                    ],
                    y: (p1[1] + p2[1] + p3[1]) / 3,
                });
            } else if (Math.abs(normalY) < 0.45) {
                const pairs: Array<[Point2, Point2]> = [
                    [[p1[0], p1[2]], [p2[0], p2[2]]],
                    [[p2[0], p2[2]], [p3[0], p3[2]]],
                    [[p3[0], p3[2]], [p1[0], p1[2]]],
                ];
                pairs.sort((a, b) => Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1]) - Math.hypot(a[1][0] - a[0][0], a[1][1] - a[0][1]));
                if (pairs[0]) addWall(pairs[0][0], pairs[0][1]);
            }
        }
    }
    return { floors, walls };
}

/** Reads every playable room of area `areaIndex` (0..27 in gAreas) from the US ROM. */
export function readAreaRooms(
    rom: Rom,
    areaIndex: number,
    expectedAreaCode: string,
    assets: ReadonlyMap<string, number> = readAssetOffsets(rom),
): Pm64Room[] {
    if (areaIndex < 0 || areaIndex >= AREA_COUNT) throw new Error(`area index ${areaIndex} out of range`);
    const ao = G_AREAS_ROM + areaIndex * 0x10;
    if (ao + 0x10 > rom.bytes.length) throw new Error('ROM shorter than gAreas');
    const mapCount = rom.view.getInt32(ao);
    const mapsVram = rom.view.getUint32(ao + 4);
    const areaIdStr = readCString(rom.bytes, romOf(rom.view.getUint32(ao + 8)), 16);
    if (areaIdStr !== `area_${expectedAreaCode}`) {
        throw new Error(`gAreas[${areaIndex}] is "${areaIdStr}", expected "area_${expectedAreaCode}"`);
    }
    const mapsRom = romOf(mapsVram);
    const entityTypeOf = blueprintTypeReader(rom.view);
    const rooms: Pm64Room[] = [];
    for (let m = 0; m < mapCount; m++) {
        const mo = mapsRom + m * 0x20;
        const code = readCString(rom.bytes, romOf(rom.view.getUint32(mo)), 16);
        if (NON_PLAYABLE_ROOM_IDS.has(code)) continue;
        const settingsVram = rom.view.getUint32(mo + 4);
        const dmaStart = rom.view.getUint32(mo + 8);
        const dmaEnd = rom.view.getUint32(mo + 12);
        const dmaDest = rom.view.getUint32(mo + 16);
        const defaultHit = `${code}_hit`;
        const hitName = assets.has(defaultHit) ? defaultHit : (findHitOverride(rom, dmaStart, dmaEnd) ?? defaultHit);
        const hitRom = assets.get(hitName);
        if (hitRom === undefined) throw new Error(`${code}: missing hit asset ${hitName}`);
        if (dmaEnd <= dmaStart || dmaEnd > rom.bytes.length) throw new Error(`${code}: overlay outside the ROM`);
        const { floors, walls } = parseHitBytes(yay0Decode(rom.bytes, hitRom));
        const entries = readEntries(rom, settingsVram, dmaStart, dmaEnd, dmaDest);
        if (floors.length === 0 && walls.length === 0 && entries.length === 0) continue;
        const overlay = { view: rom.view, start: dmaStart, size: dmaEnd - dmaStart, dmaDest };
        const placed = readPlacements(overlay, entityTypeOf);
        const dropped = readFoliageDrops(overlay);
        rooms.push({
            mapIndex: m,
            code,
            floors,
            walls,
            entries,
            placements: [...placed.placements, ...dropped.placements],
            unreadPlacements: placed.unread + dropped.unread,
        });
    }
    return rooms;
}
