import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { canGiveShard, givenShards, type K64ShardGiver, type K64ShardSource } from './given-shards.js';
import { buildRoomPath, type RawPathNode, type RoomPath } from './path.js';
import { STAGES, type K64StageSpec } from './stages.js';
import type { Rom } from '../rom.js';
import type { Vec3 } from '../topdown.js';

/*
 * ROM stage/room reader for Kirby 64 (`NK4E.0`). The tables and layouts are facts from the kirby64
 * decomp (`src/ovl2/ovl2_2.c:446-560` and `src/ovl1/file.c:1055-1075`):
 * - `ovl1` sits uncompressed at ROM 0x00043790, VRAM 0x8009B540 (`vram - 0x80057db0`).
 * - `D_800D1F98[9][12]` (`0x800D1F98`, ROM `0x0007A1E8`) points to each stage's `StageArea[]` list.
 * - Each `StageArea.biAreaSetup` (`(7 << 16) | idx`) indexes Bank 7's `miscBlockTable` in `gFileTable[7]`.
 */

export const OVL1_VRAM_TO_ROM = 0x80057db0;
export const STAGE_TABLE_ROM = 0x0007a1e8;
const LEVELS_STRIDE = 12;
const SETUP_BANK = 7;
const ENTITY_END = 0x99999999;
/* entity banks that can give a shard: minibosses, helpers (Adeleine), enemy-wave rooms (given-shards.ts) */
const GIVER_BANKS: ReadonlySet<number> = new Set([1, 7, 8]);
const MAX_COORD = 25000;

export interface K64Triangle {
    v1: Vec3;
    v2: Vec3;
    v3: Vec3;
    normalY: number;
    collisionType: number;
    collisionParam: number;
}

export interface K64WaterBox {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
}

export interface K64DoorPin {
    nodeIndex: number;
    pos: Vec3;
    destWorld: number;
    destLevel: number;
    destRoom: number;
}

export interface K64ShardPin {
    /** the spawn's `saveToEeprom`: stage ordinal (STAGES) * 3 + the shard's bit in its stage's save byte
     * (the pickup's func_800B9CB4 sets bit `saveIndex % 3`; shards.ts) */
    saveIndex: number;
    /** placed in the entity list, or spawned when something is done (given-shards.ts) */
    source: K64ShardSource;
    nodeIndex: number;
    pos: Vec3;
    /** how far along the room's path from `pos` it appears (enemy waves) */
    pathOffset: number;
}

export interface K64Room {
    roomIndex: number;
    areaName: string;
    stageContents: number;
    path: RoomPath;
    rawNodes: RawPathNode[];
    triangles: K64Triangle[];
    waterBoxes: K64WaterBox[];
    doors: K64DoorPin[];
    shards: K64ShardPin[];
    goalPos: Vec3 | null;
}

const ovl1Rom = (vram: number): number => (vram >>> 0) - OVL1_VRAM_TO_ROM;

function readAscii(bytes: Uint8Array, offset: number, maxLen = 16): string {
    if (offset < 0 || offset >= bytes.length) return '';
    let s = '';
    for (let i = 0; i < maxLen && offset + i < bytes.length; i++) {
        const ch = bytes[offset + i] ?? 0;
        if (ch === 0) break;
        if (ch >= 0x20 && ch <= 0x7e) s += String.fromCharCode(ch);
    }
    return s;
}

function readBank7MiscRange(rom: Rom, miscIndex: number): [number, number] {
    const fileTableRom = ovl1Rom(S.gFileTable);
    if (fileTableRom < 0 || fileTableRom + (SETUP_BANK + 1) * 4 > rom.bytes.length) {
        throw new Error('Kirby 64 gFileTable outside ROM');
    }
    const bank7Rom = ovl1Rom(rom.view.getUint32(fileTableRom + SETUP_BANK * 4));
    if (bank7Rom < 0 || bank7Rom + SIZES['struct BankHeader'] > rom.bytes.length) {
        throw new Error('Kirby 64 Bank 7 header outside ROM');
    }
    const miscTableRom = ovl1Rom(rom.view.getUint32(bank7Rom + O['struct BankHeader.miscBlockTable']));
    const miscRomOffset = rom.view.getUint32(bank7Rom + O['struct BankHeader.miscROMOffset']);
    const entryAt = miscTableRom + miscIndex * 4;
    if (miscTableRom < 0 || entryAt + 8 > rom.bytes.length) {
        throw new Error(`Kirby 64 misc block ${miscIndex} outside table`);
    }
    const start = miscRomOffset + rom.view.getUint32(entryAt);
    const end = miscRomOffset + rom.view.getUint32(entryAt + 4);
    if (start >= end || end > rom.bytes.length) {
        throw new Error(`Kirby 64 misc block ${miscIndex} invalid range 0x${start.toString(16)}..0x${end.toString(16)}`);
    }
    return [start, end];
}

function parseRoomBlock(
    view: DataView,
    bytes: Uint8Array,
    blockStart: number,
    blockEnd: number,
    roomIndex: number,
    areaName: string,
    stageContents: number,
): { room: K64Room; givers: K64ShardGiver[] } {
    const blockLen = blockEnd - blockStart;
    if (blockLen < SIZES['struct LevelHeader']) throw new Error(`${areaName}: level header too short`);
    const colRel = view.getUint32(blockStart + O['struct LevelHeader.collisionHeader']);
    const nodeRel = view.getUint32(blockStart + O['struct LevelHeader.nodeHeader']);
    const entRel = view.getUint32(blockStart + O['struct LevelHeader.entityIDs']);
    if (colRel + SIZES['struct CollisionHeader'] > blockLen || nodeRel + SIZES['struct NodeHeader'] > blockLen) {
        throw new Error(`${areaName}: header offsets out of block`);
    }

    /* 1. Collision vertices, normals, triangles, and water boxes */
    const colAt = blockStart + colRel;
    const triOff = blockStart + view.getUint32(colAt + O['struct CollisionHeader.Triangles']);
    const triLen = view.getUint32(colAt + O['struct CollisionHeader.Len_Triangles']);
    const vertOff = blockStart + view.getUint32(colAt + O['struct CollisionHeader.Vertices']);
    const vertLen = view.getUint32(colAt + O['struct CollisionHeader.Len_Vertices']);
    const normOff = blockStart + view.getUint32(colAt + O['struct CollisionHeader.Triangle_Normals']);
    const normLen = view.getUint32(colAt + O['struct CollisionHeader.Len_Triangle_Normals']);
    const waterRel = view.getUint32(colAt + O['struct CollisionHeader.WaterData']);
    const waterLen = view.getUint32(colAt + O['struct CollisionHeader.Len_WaterData']);

    const vertices: Vec3[] = [[0, 0, 0]];
    for (let i = 1; i < vertLen; i++) {
        const at = vertOff + i * 6;
        if (at + 6 > blockEnd) break;
        const vx = view.getInt16(at);
        const vy = view.getInt16(at + 2);
        const vz = view.getInt16(at + 4);
        vertices.push([vx, vy, vz]);
    }

    const normalYs: number[] = [0];
    for (let i = 1; i < normLen; i++) {
        const at = normOff + i * SIZES['struct Normal'];
        normalYs.push(at + 8 <= blockEnd ? view.getFloat32(at + 4) : 0);
    }

    const triangles: K64Triangle[] = [];
    for (let i = 1; i < triLen; i++) {
        const at = triOff + i * SIZES['struct CollisionTriangle'];
        if (at + SIZES['struct CollisionTriangle'] > blockEnd) break;
        const i1 = view.getUint16(at + O['struct CollisionTriangle.vertex']);
        const i2 = view.getUint16(at + O['struct CollisionTriangle.vertex'] + 2);
        const i3 = view.getUint16(at + O['struct CollisionTriangle.vertex'] + 4);
        const v1 = vertices[i1];
        const v2 = vertices[i2];
        const v3 = vertices[i3];
        if (!v1 || !v2 || !v3 || i1 === 0 || i2 === 0 || i3 === 0) continue;
        if ([v1, v2, v3].some(p => p.some(c => Math.abs(c) > MAX_COORD))) continue;
        const normIdx = view.getUint16(at + O['struct CollisionTriangle.polyCount']);
        triangles.push({
            v1,
            v2,
            v3,
            normalY: normalYs[normIdx] ?? 0,
            collisionType: view.getUint16(at + O['struct CollisionTriangle.collisionType']),
            collisionParam: view.getUint16(at + O['struct CollisionTriangle.collisionParameter']),
        });
    }

    const waterBoxes: K64WaterBox[] = [];
    if (waterRel > 0 && waterLen > 0 && waterRel + waterLen * SIZES['struct WaterData'] <= blockLen) {
        const waterAt = blockStart + waterRel;
        for (let i = 0; i < waterLen; i++) {
            const at = waterAt + i * SIZES['struct WaterData'];
            const minX = view.getFloat32(at + O['struct WaterData.Pos1']);
            const maxX = view.getFloat32(at + O['struct WaterData.Pos2']);
            const wMinY = view.getFloat32(at + O['struct WaterData.Pos3']);
            const wMaxY = view.getFloat32(at + O['struct WaterData.Pos4']);
            if (
                [minX, maxX, wMinY, wMaxY].every(n => Number.isFinite(n) && Math.abs(n) <= MAX_COORD) &&
                maxX > minX &&
                wMaxY > wMinY
            ) {
                waterBoxes.push({ minX, maxX, minY: wMinY, maxY: wMaxY });
            }
        }
    }

    /* 2. PathNodeHeader splines & KirbyNode door warps */
    const nodeAt = blockStart + nodeRel;
    const nodeCount = view.getUint32(nodeAt + O['struct NodeHeader.pathNodeCount']);
    const phBase = blockStart + view.getUint32(nodeAt + O['struct NodeHeader.pathHeader']);
    const rawNodes: RawPathNode[] = [];
    const doors: K64DoorPin[] = [];

    for (let n = 0; n < nodeCount; n++) {
        const ph = phBase + n * SIZES['struct PathNodeHeader'];
        if (ph + SIZES['struct PathNodeHeader'] > blockEnd) break;
        const knAt = blockStart + view.getUint32(ph + O['struct PathNodeHeader.node']);
        const ftrAt = blockStart + view.getUint32(ph + O['struct PathNodeHeader.footer']);
        const connAt = blockStart + view.getUint32(ph + O['struct PathNodeHeader.connections']);
        const connCount = view.getUint16(ph + O['struct PathNodeHeader.connectionCount']);
        const selfConn = view.getUint16(ph + O['struct PathNodeHeader.isSelfConnected']);
        if (ftrAt + SIZES['struct PathNodeFooter'] > blockEnd) continue;

        const ftrFlags = view.getUint16(ftrAt + O['struct PathNodeFooter.FlagUnk']);
        const secCount = view.getUint16(ftrAt + O['struct PathNodeFooter.unk2']);
        const mtxAt = blockStart + view.getUint32(ftrAt + O['struct PathNodeFooter.Position_Matrix']);
        const firstKnot = (ftrFlags & 0x200) !== 0 ? 1 : 0;
        const knots: Vec3[] = [];
        for (let k = 0; k < secCount; k++) {
            const m = mtxAt + (firstKnot + k) * 12;
            if (m + 12 > blockEnd) break;
            const kx = view.getFloat32(m);
            const ky = view.getFloat32(m + 4);
            const kz = view.getFloat32(m + 8);
            if ([kx, ky, kz].every(c => Number.isFinite(c) && Math.abs(c) <= MAX_COORD)) {
                knots.push([kx, ky, kz]);
            }
        }

        let prevNode: number | null = null;
        let nextNode: number | null = null;
        for (let c = 0; c < connCount; c++) {
            const ca = connAt + c * 4;
            if (ca + 4 > blockEnd) break;
            const myKnot = bytes[ca] ?? 0;
            const otherNode = bytes[ca + 2] ?? 0;
            if (otherNode < nodeCount && otherNode !== n) {
                if (myKnot === 0 && prevNode === null) prevNode = otherNode;
                else if (myKnot > 0 && nextNode === null) nextNode = otherNode;
            }
        }

        rawNodes.push({ index: n, knots, prevNode, nextNode, isLoop: selfConn !== 0 });

        if (knAt + O['struct KirbyNode.Camera'] <= blockEnd) {
            const knFlags = view.getUint16(knAt + O['struct KirbyNode.flags']);
            if ((knFlags & 1) !== 0 && knots.length > 0) {
                const mid = knots[Math.floor(knots.length / 2)] ?? knots[0];
                const warpAt = knAt + O['struct KirbyNode.warpDest'];
                if (mid) {
                    doors.push({
                        nodeIndex: n,
                        pos: mid,
                        destWorld: bytes[warpAt] ?? 0,
                        destLevel: bytes[warpAt + 1] ?? 0,
                        destRoom: bytes[warpAt + 2] ?? 0,
                    });
                }
            }
        }
    }

    /* 3. Static Entity spawns: Crystal Shards ([3, 7]), entities that give one (GIVER_BANKS) and Goal Bonus star ([3, 10]) */
    const shards: K64ShardPin[] = [];
    const givers: K64ShardGiver[] = [];
    let goalPos: Vec3 | null = null;
    if (entRel > 0 && entRel < blockLen) {
        let eo = blockStart + entRel;
        while (eo + SIZES['struct Entity'] <= blockEnd && view.getUint32(eo) !== ENTITY_END) {
            const unk5 = bytes[eo + O['struct Entity.unk5']] ?? 0;
            if ((unk5 & 0x08) === 0) {
                const nodeNum = bytes[eo + O['struct Entity.nodeNum']] ?? 0;
                const bankId = bytes[eo + O['struct Entity.bankID']] ?? 0;
                const entityId = bytes[eo + O['struct Entity.entityID']] ?? 0;
                const posAt = eo + O['struct Entity.pos'];
                const ex = view.getFloat32(posAt);
                const ey = view.getFloat32(posAt + 4);
                const ez = view.getFloat32(posAt + 8);
                if ([ex, ey, ez].every(c => Number.isFinite(c) && Math.abs(c) <= MAX_COORD)) {
                    if (bankId === 3 && entityId === 7) {
                        shards.push({
                            saveIndex: view.getInt16(eo + O['struct Entity.saveToEeprom']),
                            source: 'placed',
                            nodeIndex: nodeNum,
                            pos: [ex, ey, ez],
                            pathOffset: 0,
                        });
                    } else if (GIVER_BANKS.has(bankId)) {
                        givers.push({ bankId, entityId, action: bytes[eo + O['struct Entity.action']] ?? 0, nodeIndex: nodeNum, pos: [ex, ey, ez] });
                    } else if (bankId === 3 && entityId === 10 && !goalPos) {
                        goalPos = [ex, ey, ez];
                    }
                }
            }
            eo += SIZES['struct Entity'];
        }
    }

    const topDown = stageContents === C.FINAL_BOSS;
    const path = buildRoomPath(rawNodes, topDown);

    return {
        room: {
            roomIndex,
            areaName: areaName || `Room ${roomIndex + 1}`,
            stageContents,
            path,
            rawNodes,
            triangles,
            waterBoxes,
            doors,
            shards,
            goalPos,
        },
        givers,
    };
}

/** Reads all rooms of a Kirby 64 stage from the player's US ROM (`NK4E.0`). */
export function readK64StageRooms(rom: Rom, spec: K64StageSpec): K64Room[] {
    const ptrAt = STAGE_TABLE_ROM + (spec.world * LEVELS_STRIDE + spec.level) * 4;
    if (ptrAt + 4 > rom.bytes.length) throw new Error(`${spec.id}: stage table outside ROM`);
    const stageVram = rom.view.getUint32(ptrAt);
    let areaRom = ovl1Rom(stageVram);
    if (areaRom < 0 || areaRom + SIZES['struct StageArea'] > rom.bytes.length) {
        throw new Error(`${spec.id}: invalid StageArea pointer 0x${stageVram.toString(16)}`);
    }

    const rooms: K64Room[] = [];
    const ordinal = STAGES.findIndex(s => s.id === spec.id);
    let roomIndex = 0;
    while (areaRom + SIZES['struct StageArea'] <= rom.bytes.length && roomIndex < 24) {
        const geoA = rom.view.getUint32(areaRom + O['struct StageArea.liGeoBlockA']);
        const biSetup = rom.view.getUint32(areaRom + O['struct StageArea.biAreaSetup']);
        if (geoA === 0 && biSetup === 0) break;
        const bank = biSetup >>> 16;
        const miscIdx = biSetup & 0xffff;
        if (bank !== SETUP_BANK) {
            throw new Error(`${spec.id} room ${roomIndex}: unexpected setup bank ${bank}`);
        }
        const stageContents = rom.view.getUint16(areaRom + O['struct StageArea.stageContents']);
        const nameVram = rom.view.getUint32(areaRom + O['struct StageArea.areaName']);
        const areaName = readAscii(rom.bytes, ovl1Rom(nameVram));
        const [start, end] = readBank7MiscRange(rom, miscIdx);
        const parsed = parseRoomBlock(rom.view, rom.bytes, start, end, roomIndex, areaName, stageContents);
        const { room } = parsed;
        const givers = parsed.givers.filter(canGiveShard);
        if (ordinal < 0 && givers.length > 0) throw new Error(`${spec.id} is not a shard stage but has shard givers`);
        const knots = new Map(room.rawNodes.map(n => [n.index, n.knots]));
        rooms.push({ ...room, shards: [...room.shards, ...givenShards(rom, ordinal, givers, knots)] });
        roomIndex++;
        areaRom += SIZES['struct StageArea'];
    }

    if (rooms.length === 0) throw new Error(`${spec.id}: stage has no rooms`);
    return rooms;
}
