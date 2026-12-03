import type { Rom } from '../rom.js';
import { PLATFORMS_FIRST, TARGETS_FIRST, type SsbLocationSpec, type SsbRoomSpec } from './data.js';

/*
 * Clean-room Super Smash Bros. (`NALE.0`) ROM stage geometry reader, verified against
 * `/home/ryan/Projects/decomps/ssb64` (`src/sys/dma.c`, `src/lb/lbreloc.c`, `src/mp/mpcollision.c`,
 * `src/mp/mpprocess.c`, `src/gr/grcommon/*.c`, `src/sc/sc1pmanager/sc1pbonusstage.c`).
 *
 * Reads `lbreloc` files (decompressing `vpk0` payloads and resolving both internal and external
 * pointer chains), parses `MPGroundData` + `MPGeometryData` + `gr_desc[1].dobjdesc` for all 41
 * `GRKind` stages (`0..40`), and extracts platforms, walls, ceilings, semi-solids, hazards, warp
 * pipes, grab ledges, camera/blast bounds, spawn points, targets, and stage bumpers.
 */

const VPK0_MAGIC = 0x76706b30; // "vpk0"

/* US ROM (`NALE.0`) `lbreloc` file table & stage descriptor tables */
const RELOC_TABLE_OFFSET = 0x001ac870;
const RELOC_FILE_COUNT = 2132;
const RELOC_DATA_BASE = RELOC_TABLE_OFFSET + (RELOC_FILE_COUNT + 1) * 12; // 0x001b2c6c

const GROUND_FILE_INFOS_ROM = 0x000a7d20; // dMPCollisionGroundFileInfos[41], stride 8
const BONUS1_TARGETS_ROM = 0x00113604; // dSC1PBonusStageTargetDescs[12], stride 12
const BONUS2_BUMPERS_ROM = 0x00113694; // dSC1PBonusStageBumperDescs[12], stride 8

const DOBJ_ARRAY_MAX = 18;
/* MPGroundData: gr_desc[1] (each MPGroundDesc is 0x10) .dobjdesc and .anim_joints */
const GR_DESC1_DOBJDESC = 0x10;
const GR_DESC1_ANIM_JOINTS = 0x14;
/* MPGroundData.map_nodes: Board the Platforms' bumpers, Race to the Finish's nodes */
const GROUND_MAP_NODES = 0x80;
const DOBJ_DESC_STRIDE = 0x2c;
const VERTEX_DATA_STRIDE = 6;
const VERTEX_LINKS_STRIDE = 4;
const LINE_INFO_STRIDE = 0x12;
const MAPOBJ_STRIDE = 6;

const LINE_FLOOR = 0;
const LINE_CEIL = 1;
const LINE_RWALL = 2;
const LINE_LWALL = 3;

const VERTEX_COLL_PASS = 0x4000;
const VERTEX_COLL_CLIFF = 0x8000;

/*GRKind constants for stage-specific yakumono init overrides */
const GRKIND_SECTOR_Z = 1;
const GRKIND_YOSHIS_ISLAND = 5;
/* dGRYosterCloudLineIDs: the three clouds, switched on by grYosterInitAll (gryoster.c) */
const YOSTER_CLOUD_IDS: ReadonlySet<number> = new Set([1, 2, 3]);
/* nMPMaterialDetect: Board the Platforms' platforms (sc1PBonusStageMakePlatforms) */
const MATERIAL_DETECT = 14;
const GRKIND_SAFFRON_CITY = 7;
const GRKIND_MUSHROOM_KINGDOM = 8;
export const GRKIND_RACE_TO_FINISH = 15;

const MAPOBJ_SCALE_L = 5;
const MAPOBJ_SCALE_R = 6;

export interface SsbBounds {
    readonly top: number;
    readonly bottom: number;
    readonly right: number;
    readonly left: number;
}

export type SsbSurfaceKind =
    | 'floor'
    | 'semi_solid'
    | 'ceiling'
    | 'rwall'
    | 'lwall'
    | 'hazard'
    | 'pipe'
    | 'goal_pad';

export interface SsbSegment {
    readonly kind: SsbSurfaceKind;
    readonly yakumonoId: number;
    readonly x1: number;
    readonly y1: number;
    readonly x2: number;
    readonly y2: number;
    readonly material: number;
}

export interface SsbLedge {
    readonly side: 'left' | 'right';
    readonly x: number;
    readonly y: number;
}

export interface SsbMapPoint {
    readonly kind: number;
    readonly x: number;
    readonly y: number;
}

export interface SsbPoint2D {
    readonly x: number;
    readonly y: number;
}

export interface SsbStageRoom {
    readonly gkind: number;
    readonly roomIndex: number;
    readonly slug: string;
    readonly label: string;
    readonly cameraBounds: SsbBounds;
    readonly blastBounds: SsbBounds;
    readonly segments: readonly SsbSegment[];
    readonly ledges: readonly SsbLedge[];
    readonly mapObjs: readonly SsbMapPoint[];
    readonly targets: readonly SsbPoint2D[];
    readonly bumpers: readonly SsbPoint2D[];
}

interface HuffNode {
    readonly left: HuffNode | null;
    readonly right: HuffNode | null;
    readonly value: number;
}

/** Clean-room `syDmaDecodeVpk0` (`src/sys/dma.c:160-389`). */
export function decodeVpk0(src: Uint8Array, startOffset = 0): Uint8Array {
    if (startOffset + 8 > src.length) {
        throw new Error(`vpk0 header truncated at 0x${startOffset.toString(16)}`);
    }
    const view = new DataView(src.buffer, src.byteOffset, src.byteLength);
    const magic = view.getUint32(startOffset, false);
    if (magic !== VPK0_MAGIC) {
        throw new Error(`expected vpk0 magic at 0x${startOffset.toString(16)}, got 0x${magic.toString(16)}`);
    }
    const outSize = view.getUint32(startOffset + 4, false);
    const out = new Uint8Array(outSize);

    let pos = startOffset + 8;
    let bitBuf = 0;
    let bitsNum = 0;

    const getBits = (n: number): number => {
        if (n <= 0) return 0;
        if (n > 16) {
            return getBits(n - 16) * 0x10000 + getBits(16);
        }
        if (bitsNum < n) {
            const hi = src[pos];
            const lo = src[pos + 1];
            if (hi === undefined || lo === undefined) throw new Error(`vpk0 stream overrun at 0x${pos.toString(16)}`);
            pos += 2;
            bitBuf = ((bitBuf << 16) | (hi << 8) | lo) >>> 0;
            bitsNum += 16;
        }
        bitsNum -= n;
        return ((bitBuf << (32 - n - bitsNum)) >>> (32 - n)) >>> 0;
    };

    /* an empty tree is legal (syDmaDecodeVpk0 leaves it NULL) until a back-reference needs it */
    const readTree = (): HuffNode | null => {
        const stack: HuffNode[] = [];
        for (;;) {
            const bit = getBits(1);
            if (bit !== 0 && stack.length < 2) break;
            if (bit !== 0) {
                const right = stack.pop();
                const left = stack.pop();
                if (!left || !right) throw new Error('vpk0 Huffman stack underflow');
                stack.push({ left, right, value: 0 });
            } else {
                stack.push({ left: null, right: null, value: getBits(8) });
            }
        }
        return stack[0] ?? null;
    };

    const readHuff = (tree: HuffNode | null): number => {
        if (!tree) throw new Error('vpk0 back-reference with an empty Huffman tree');
        let node = tree;
        while (node.left !== null && node.right !== null) {
            node = getBits(1) === 0 ? node.left : node.right;
        }
        return getBits(node.value);
    };

    const sampleMethod = getBits(8);
    const offsetsTree = readTree();
    const lengthsTree = readTree();

    let outPtr = 0;
    while (outPtr < outSize) {
        if (getBits(1) === 0) {
            out[outPtr++] = getBits(8);
        } else {
            let copySrc: number;
            if (sampleMethod !== 0) {
                let rem = 0;
                let v = readHuff(offsetsTree);
                if (v <= 2) {
                    rem = v + 1;
                    v = readHuff(offsetsTree);
                }
                copySrc = outPtr - v * 4 - rem + 8;
            } else {
                copySrc = outPtr - readHuff(offsetsTree);
            }
            const len = readHuff(lengthsTree);
            if (copySrc < 0 || copySrc >= outPtr) {
                throw new Error(`vpk0 invalid back-reference ${copySrc} at outPtr=${outPtr}`);
            }
            /* byte by byte: a copy may overlap its own output (a run) */
            for (let i = 0; i < len && outPtr < outSize; i++) {
                const byte = out[copySrc++];
                if (byte === undefined) throw new Error(`vpk0 back-reference past the output at ${copySrc}`);
                out[outPtr++] = byte;
            }
        }
    }
    return out;
}

interface RelocPtr {
    readonly fileId: number;
    readonly offset: number;
}

interface RelocFile {
    readonly fileId: number;
    readonly bytes: Uint8Array;
    readonly view: DataView;
    readonly ptrs: ReadonlyMap<number, RelocPtr>;
}

export class SsbRelocReader {
    private readonly rom: Rom;
    private readonly cache = new Map<number, RelocFile>();

    constructor(rom: Rom) {
        this.rom = rom;
    }

    getFile(fileId: number): RelocFile {
        const hit = this.cache.get(fileId);
        if (hit) return hit;
        if (fileId < 0 || fileId >= RELOC_FILE_COUNT) {
            throw new Error(`SSB reloc fileId out of range: ${fileId}`);
        }
        const entryOff = RELOC_TABLE_OFFSET + fileId * 12;
        const word0 = this.rom.view.getUint32(entryOff, false);
        const isCompressed = (word0 >>> 31) !== 0;
        const romDataStart = RELOC_DATA_BASE + (word0 & 0x7fffffff);
        const relocIntern = this.rom.view.getUint16(entryOff + 4, false);
        const compressedWords = this.rom.view.getUint16(entryOff + 6, false);
        const relocExtern = this.rom.view.getUint16(entryOff + 8, false);
        const decompressedWords = this.rom.view.getUint16(entryOff + 10, false);

        const bytes = isCompressed
            ? decodeVpk0(this.rom.bytes, romDataStart)
            : this.rom.bytes.slice(romDataStart, romDataStart + decompressedWords * 4);
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const ptrs = new Map<number, RelocPtr>();

        let reloc = relocIntern;
        let guard = 0;
        while (reloc !== 0xffff) {
            if (++guard > 65536) throw new Error(`reloc intern cycle in file ${fileId}`);
            const byteOff = reloc * 4;
            const nextReloc = view.getUint16(byteOff, false);
            const targetWords = view.getUint16(byteOff + 2, false);
            ptrs.set(byteOff, { fileId, offset: targetWords * 4 });
            reloc = nextReloc;
        }

        let extReloc = relocExtern;
        let extRomCsr = romDataStart + compressedWords * 4;
        guard = 0;
        while (extReloc !== 0xffff) {
            if (++guard > 65536) throw new Error(`reloc extern cycle in file ${fileId}`);
            const byteOff = extReloc * 4;
            const nextReloc = view.getUint16(byteOff, false);
            const targetWords = view.getUint16(byteOff + 2, false);
            const targetFileId = this.rom.view.getUint16(extRomCsr, false);
            extRomCsr += 2;
            ptrs.set(byteOff, { fileId: targetFileId, offset: targetWords * 4 });
            extReloc = nextReloc;
        }

        const parsed: RelocFile = { fileId, bytes, view, ptrs };
        this.cache.set(fileId, parsed);
        return parsed;
    }
}

function readDObjTranslations(file: RelocFile, startOffset: number): SsbPoint2D[] {
    const out: SsbPoint2D[] = [];
    for (let off = startOffset; off + DOBJ_DESC_STRIDE <= file.bytes.length; off += DOBJ_DESC_STRIDE) {
        const id = file.view.getInt32(off, false);
        if (id === DOBJ_ARRAY_MAX) break;
        const x = file.view.getFloat32(off + 0x08, false);
        const y = file.view.getFloat32(off + 0x0c, false);
        out.push({ x, y });
    }
    return out;
}

function classifyFloorSurface(gkind: number, flags: number): SsbSurfaceKind {
    const mat = flags & 0x00ff;
    if ((mat >= 7 && mat <= 11) || mat === 15) return 'hazard';
    if (mat === 12 || mat === 13) return 'pipe';
    if (mat === 14 && (gkind === GRKIND_RACE_TO_FINISH || gkind >= PLATFORMS_FIRST)) return 'goal_pad';
    if ((flags & VERTEX_COLL_PASS) !== 0) return 'semi_solid';
    return 'floor';
}

/*
 * Where a yakumono's lines sit: the collision code adds its DObj's translate only when the DObj
 * is animated or its stage switched it on (mpcollision.c, `anim_joint.event32 != NULL ||
 * user_data.s != nMPYakumonoStatusNone`); otherwise its vertices are already in place. `switchedOn`
 * is the stage code's mpCollisionSetYakumonoOnID; the cases below set a status or a translate.
 */
function yakumonoOffset(
    gkind: number,
    yakumonoId: number,
    dobjs: readonly SsbPoint2D[],
    placed: boolean,
    mapObjs: readonly SsbMapPoint[],
): SsbPoint2D | null {
    if (gkind === GRKIND_SECTOR_Z && yakumonoId === 1) {
        /* grSectorInitAll disables yakumono 1 (flying Arwing deck stored at origin) */
        return null;
    }
    if (gkind === GRKIND_MUSHROOM_KINGDOM && (yakumonoId === 1 || yakumonoId === 2)) {
        const wantKind = yakumonoId === 1 ? MAPOBJ_SCALE_L : MAPOBJ_SCALE_R;
        const scaleObj = mapObjs.find(m => m.kind === wantKind);
        if (!scaleObj) throw new Error(`Mushroom Kingdom has no scale map object ${wantKind}`);
        return { x: scaleObj.x, y: scaleObj.y };
    }
    const base = dobjs[yakumonoId];
    if (!base) throw new Error(`SSB stage gkind=${gkind}: yakumono ${yakumonoId} has no DObj`);
    if (gkind === GRKIND_SAFFRON_CITY && yakumonoId === 3) {
        /* grYamabukiInitGroundVars sets the Saffron Pokémon door LWall x-translation to 960 */
        return { x: 960, y: base.y };
    }
    return placed ? base : { x: 0, y: 0 };
}

export function readSsbStageRoom(reader: SsbRelocReader, rom: Rom, spec: SsbRoomSpec): SsbStageRoom {
    const { gkind } = spec;
    const infoOff = GROUND_FILE_INFOS_ROM + gkind * 8;
    const mapFileId = rom.view.getUint32(infoOff, false);
    const hdrOff = rom.view.getUint32(infoOff + 4, false);

    const mapFile = reader.getFile(mapFileId);
    const cameraBounds: SsbBounds = {
        top: mapFile.view.getInt16(hdrOff + 0x6c, false),
        bottom: mapFile.view.getInt16(hdrOff + 0x6e, false),
        right: mapFile.view.getInt16(hdrOff + 0x70, false),
        left: mapFile.view.getInt16(hdrOff + 0x72, false),
    };
    const blastBounds: SsbBounds = {
        top: mapFile.view.getInt16(hdrOff + 0x74, false),
        bottom: mapFile.view.getInt16(hdrOff + 0x76, false),
        right: mapFile.view.getInt16(hdrOff + 0x78, false),
        left: mapFile.view.getInt16(hdrOff + 0x7a, false),
    };

    /* gr_desc[1]: the yakumono DObjs (dobjdesc) and their animations (anim_joints), read unchecked by mpCollisionAllocYakumono */
    const layer1Ptr = mapFile.ptrs.get(hdrOff + GR_DESC1_DOBJDESC);
    if (!layer1Ptr) throw new Error(`SSB stage gkind=${gkind} missing gr_desc[1].dobjdesc relocation`);
    const layer1File = reader.getFile(layer1Ptr.fileId);
    const dobjs = readDObjTranslations(layer1File, layer1Ptr.offset);
    const animPtr = mapFile.ptrs.get(hdrOff + GR_DESC1_ANIM_JOINTS);
    const animFile = animPtr ? reader.getFile(animPtr.fileId) : null;
    /* anim_joints[i] is DObj i's animation: a relocated pointer, or 0 for none (lbCommonAddDObjAnimJointAll) */
    const animated = (i: number) => (animPtr && animFile ? animFile.ptrs.has(animPtr.offset + i * 4) : false);

    const geomPtr = mapFile.ptrs.get(hdrOff + 0x40);
    if (!geomPtr) {
        throw new Error(`SSB stage gkind=${gkind} missing map_geometry relocation`);
    }
    const geomFile = reader.getFile(geomPtr.fileId);
    const gOff = geomPtr.offset;

    const yakumonoCount = geomFile.view.getUint16(gOff, false);
    const vdataPtr = geomFile.ptrs.get(gOff + 0x04);
    const vidPtr = geomFile.ptrs.get(gOff + 0x08);
    const vlinksPtr = geomFile.ptrs.get(gOff + 0x0c);
    const linfoPtr = geomFile.ptrs.get(gOff + 0x10);
    const mapobjCount = geomFile.view.getUint16(gOff + 0x14, false);
    const mapobjsPtr = geomFile.ptrs.get(gOff + 0x18);

    if (!vdataPtr || !vidPtr || !vlinksPtr || !linfoPtr || (mapobjCount > 0 && !mapobjsPtr)) {
        throw new Error(`SSB stage gkind=${gkind} incomplete MPGeometryData relocations`);
    }

    const vdataFile = reader.getFile(vdataPtr.fileId);
    const vidFile = reader.getFile(vidPtr.fileId);
    const vlinksFile = reader.getFile(vlinksPtr.fileId);
    const linfoFile = reader.getFile(linfoPtr.fileId);

    const mapObjs: SsbMapPoint[] = [];
    if (mapobjCount > 0 && mapobjsPtr) {
        const mobjFile = reader.getFile(mapobjsPtr.fileId);
        for (let i = 0; i < mapobjCount; i++) {
            const mOff = mapobjsPtr.offset + i * MAPOBJ_STRIDE;
            mapObjs.push({
                kind: mobjFile.view.getUint16(mOff, false),
                x: mobjFile.view.getInt16(mOff + 2, false),
                y: mobjFile.view.getInt16(mOff + 4, false),
            });
        }
    }

    const readVertex = (vid: number) => {
        const off = vdataPtr.offset + vid * VERTEX_DATA_STRIDE;
        return {
            vid,
            x: vdataFile.view.getInt16(off, false),
            y: vdataFile.view.getInt16(off + 2, false),
            flags: vdataFile.view.getUint16(off + 4, false),
        };
    };

    const readPolylineVids = (lineId: number): number[] => {
        const off = vlinksPtr.offset + lineId * VERTEX_LINKS_STRIDE;
        const startIdx = vlinksFile.view.getUint16(off, false);
        const count = vlinksFile.view.getUint16(off + 2, false);
        const vids: number[] = [];
        for (let i = 0; i < count; i++) {
            vids.push(vidFile.view.getUint16(vidPtr.offset + (startIdx + i) * 2, false));
        }
        return vids;
    };

    const segments: SsbSegment[] = [];
    const ledges: SsbLedge[] = [];

    for (let yk = 0; yk < yakumonoCount; yk++) {
        const liOff = linfoPtr.offset + yk * LINE_INFO_STRIDE;
        const yakumonoId = linfoFile.view.getUint16(liOff, false);
        const floorGroup = linfoFile.view.getUint16(liOff + 2 + LINE_FLOOR * 4, false);
        const floorCount = linfoFile.view.getUint16(liOff + 2 + LINE_FLOOR * 4 + 2, false);
        const hasDetectFloor = Array.from({ length: floorCount }, (_, l) => readPolylineVids(floorGroup + l)).some(
            vids => vids.some(vid => (readVertex(vid).flags & 0x00ff) === MATERIAL_DETECT),
        );
        const switchedOn =
            (gkind === GRKIND_YOSHIS_ISLAND && YOSTER_CLOUD_IDS.has(yakumonoId)) ||
            (gkind >= PLATFORMS_FIRST && hasDetectFloor);
        const offset = yakumonoOffset(gkind, yakumonoId, dobjs, animated(yakumonoId) || switchedOn, mapObjs);
        if (!offset) continue;

        /* Collect wall vertex IDs in this yakumono to suppress concave interior corner ledges */
        const rwallVids = new Set<number>();
        const lwallVids = new Set<number>();
        for (const wallKind of [LINE_RWALL, LINE_LWALL] as const) {
            const ldOff = liOff + 2 + wallKind * 4;
            const groupId = linfoFile.view.getUint16(ldOff, false);
            const lineCount = linfoFile.view.getUint16(ldOff + 2, false);
            const targetSet = wallKind === LINE_RWALL ? rwallVids : lwallVids;
            for (let l = 0; l < lineCount; l++) {
                for (const vid of readPolylineVids(groupId + l)) targetSet.add(vid);
            }
        }

        for (let lineType = 0; lineType < 4; lineType++) {
            const ldOff = liOff + 2 + lineType * 4;
            const groupId = linfoFile.view.getUint16(ldOff, false);
            const lineCount = linfoFile.view.getUint16(ldOff + 2, false);

            for (let l = 0; l < lineCount; l++) {
                const vids = readPolylineVids(groupId + l);
                if (vids.length < 2) continue;
                const verts = vids.map(readVertex);

                for (const [s, a] of verts.entries()) {
                    const b = verts[s + 1];
                    if (!b) break;
                    const kind: SsbSurfaceKind =
                        lineType === LINE_FLOOR
                            ? classifyFloorSurface(gkind, a.flags)
                            : lineType === LINE_CEIL
                              ? 'ceiling'
                              : lineType === LINE_RWALL
                                ? 'rwall'
                                : 'lwall';
                    segments.push({
                        kind,
                        yakumonoId,
                        x1: a.x + offset.x,
                        y1: a.y + offset.y,
                        x2: b.x + offset.x,
                        y2: b.y + offset.y,
                        material: a.flags & 0x00ff,
                    });
                }

                if (lineType === LINE_FLOOR) {
                    /* Grab ledges at a floor's outer ends: a CLIFF segment, and on the left not
                     * material 4 (mpprocess.c:1066, 1116). Skipping ends that meet a wall is our
                     * own heuristic, against ledges drawn in concave corners. */
                    /* a segment's flags are its first vertex's, so the last segment's are the next-to-last vertex's */
                    const [first] = verts;
                    const [beforeLast, last] = verts.slice(-2);
                    if (!first || !beforeLast || !last) throw new Error(`SSB floor line ${groupId + l} has under 2 vertices`);
                    const leftEnd = first.x <= last.x ? first : last;
                    const rightEnd = first.x <= last.x ? last : first;
                    const leftSegFlags = first.x <= last.x ? first.flags : beforeLast.flags;
                    const rightSegFlags = first.x <= last.x ? beforeLast.flags : first.flags;

                    if (
                        (leftSegFlags & VERTEX_COLL_CLIFF) !== 0 &&
                        (leftSegFlags & 0x00ff) !== 4 &&
                        !rwallVids.has(leftEnd.vid)
                    ) {
                        ledges.push({ side: 'left', x: leftEnd.x + offset.x, y: leftEnd.y + offset.y });
                    }
                    if ((rightSegFlags & VERTEX_COLL_CLIFF) !== 0 && !lwallVids.has(rightEnd.vid)) {
                        ledges.push({ side: 'right', x: rightEnd.x + offset.x, y: rightEnd.y + offset.y });
                    }
                }
            }
        }
    }

    const targets: SsbPoint2D[] = [];
    if (gkind >= TARGETS_FIRST && gkind < PLATFORMS_FIRST) {
        const descOff = BONUS1_TARGETS_ROM + (gkind - TARGETS_FIRST) * 12;
        const targetsDobjOff = rom.view.getUint32(descOff + 4, false);
        if (targetsDobjOff > 0) {
            targets.push(...readDObjTranslations(layer1File, targetsDobjOff).slice(1));
        }
    }

    const bumpers: SsbPoint2D[] = [];
    if (gkind >= PLATFORMS_FIRST && gkind < PLATFORMS_FIRST + 12) {
        /* sc1PBonusStageMakeBumpers: only with map_nodes, whose file holds the bumper DObjs at this offset */
        const descOff = BONUS2_BUMPERS_ROM + (gkind - PLATFORMS_FIRST) * 8;
        const bumpersDobjOff = rom.view.getUint32(descOff, false);
        const nodesPtr = mapFile.ptrs.get(hdrOff + GROUND_MAP_NODES);
        if (nodesPtr) {
            bumpers.push(...readDObjTranslations(reader.getFile(nodesPtr.fileId), bumpersDobjOff).slice(1));
        }
    } else if (gkind === GRKIND_RACE_TO_FINISH) {
        const nodesPtr = mapFile.ptrs.get(hdrOff + GROUND_MAP_NODES);
        if (nodesPtr) {
            const nodesFile = reader.getFile(nodesPtr.fileId);
            bumpers.push(...readDObjTranslations(nodesFile, nodesPtr.offset).slice(1));
        }
    }

    return {
        gkind,
        roomIndex: spec.roomIndex,
        slug: spec.slug,
        label: spec.label,
        cameraBounds,
        blastBounds,
        segments,
        ledges,
        mapObjs,
        targets,
        bumpers,
    };
}

export function readSsbLocationRooms(
    reader: SsbRelocReader,
    rom: Rom,
    spec: SsbLocationSpec,
): SsbStageRoom[] {
    return spec.rooms.map(room => readSsbStageRoom(reader, rom, room));
}
