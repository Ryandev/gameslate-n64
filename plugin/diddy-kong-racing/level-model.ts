/*! Derived from DavidSM64/Diddy-Kong-Racing (CC0 1.0, its contributors) */
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';

/*
 * A level's geometry (LevelModel, structs.h), unpacked, as generate_track (tracks.c) lays it out:
 * pointers are offsets from the model's start. Each segment has vertices (s16 x, y, z), triangles
 * (flags and three vertex indices) and batches; batch b covers triangles [b.facesOffset,
 * (b + 1).facesOffset) over vertices from b.verticesOffset, and the batch after the last holds
 * the end offsets. A batch's texture (TextureInfo) names its surface type.
 *
 * What the racers touch, as the game's collision sees it:
 * - ground: track_init_collision builds collision only for triangles without TRI_FLAG_80 in
 *   batches without RENDER_NO_COLLISION;
 * - water: get_wave_properties takes SURFACE_WATER_CALM and _WAVY as water.
 *   get_level_segment_waves finds calm water even in no-collision batches, and adds the
 *   segment's wave level as wavy water, which RENDER_WATER batches draw (wave blocks are built
 *   from them, waves.c); both are kept whatever their flags. TRI_FLAG_80 triangles never count.
 * - SURFACE_WATER_UNK_F is left out like any other no-collision batch, though
 *   get_level_segment_waves finds it: racer.c only lowers gCurrentCourseHeight to it, the
 *   height racers are held under, so it is an invisible cap, not something to drive on.
 *
 * The world is y up. A triangle faces along the game's own normal (track_init_collision's nx,
 * ny, nz); it is a floor when the unit normal's y is above 0.5, the slope get_wave_properties
 * still takes for water underfoot, a ceiling below −0.5, else a wall. Water faces up the same way.
 */

export type Vec3 = readonly [number, number, number];

export type DkrSurfaceKind = 'floor' | 'water' | 'wall' | 'ceiling';

export interface DkrSurface {
    kind: DkrSurfaceKind;
    corners: readonly [Vec3, Vec3, Vec3];
}

const UP_NORMAL_Y = 0.5;
const NO_TEXTURE = 0xff;
const WATER_SURFACES: ReadonlySet<number> = new Set([C.SURFACE_WATER_CALM, C.SURFACE_WATER_WAVY]);

const M = 'struct LevelModel';
const SEG = 'struct LevelModelSegment';
const BATCH = 'struct TriangleBatchInfo';

/** The kind of surface a triangle is, by the game's normal, or null when it has no area. */
export function surfaceKind(t: readonly [Vec3, Vec3, Vec3], water: boolean): DkrSurfaceKind | null {
    const [[x1, y1, z1], [x2, y2, z2], [x3, y3, z3]] = t;
    const nx = y1 * (z2 - z3) + y2 * (z3 - z1) + y3 * (z1 - z2);
    const ny = z1 * (x2 - x3) + z2 * (x3 - x1) + z3 * (x1 - x2);
    const nz = x1 * (y2 - y3) + x2 * (y3 - y1) + x3 * (y1 - y2);
    const length = Math.hypot(nx, ny, nz);
    if (length === 0) return null;
    const up = ny / length;
    if (up > UP_NORMAL_Y) return water ? 'water' : 'floor';
    if (up < -UP_NORMAL_Y) return 'ceiling';
    return 'wall';
}

class ModelReader {
    readonly view: DataView;
    constructor(readonly bytes: Uint8Array) {
        this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }
    /** an array of `count` records of `size` bytes at `offset`, checked to lie in the model */
    array(offset: number, count: number, size: number, what: string): number {
        if (offset < 0 || count < 0 || offset + count * size > this.bytes.length) throw new Error(`level model: ${what} (${count} at ${offset}) runs past the model`);
        return offset;
    }
}

interface Batch {
    texture: number;
    vertices: number;
    faces: number;
    flags: number;
}

function readBatches(r: ModelReader, segment: number): { batches: Batch[]; triangles: number; vertices: number } {
    const count = r.view.getInt16(segment + O[`${SEG}.numberOfBatches`]);
    const triangles = r.view.getInt16(segment + O[`${SEG}.numberOfTriangles`]);
    const vertices = r.view.getInt16(segment + O[`${SEG}.numberOfVertices`]);
    /* the batch after the last holds the end offsets */
    const at = r.array(r.view.getUint32(segment + O[`${SEG}.batches`]), count + 1, SIZES[BATCH], 'batches');
    const batches = Array.from({ length: count + 1 }, (_, i): Batch => {
        const b = at + i * SIZES[BATCH];
        return {
            texture: r.view.getUint8(b + O[`${BATCH}.textureIndex`]),
            vertices: r.view.getInt16(b + O[`${BATCH}.verticesOffset`]),
            faces: r.view.getInt16(b + O[`${BATCH}.facesOffset`]),
            flags: r.view.getUint32(b + O[`${BATCH}.flags`]),
        };
    });
    const end = batches[count];
    if (end?.faces !== triangles) throw new Error(`level model: the batches end at triangle ${end?.faces}, the segment has ${triangles}`);
    return { batches: batches.slice(0, count), triangles, vertices };
}

function surfaceTypeOf(r: ModelReader, textures: number, textureCount: number, index: number): number | null {
    if (index === NO_TEXTURE) return null;
    if (index >= textureCount) throw new Error(`level model: texture ${index} of ${textureCount}`);
    return r.view.getInt8(textures + index * SIZES['struct TextureInfo'] + O['struct TextureInfo.surfaceType']);
}

function readSegment(r: ModelReader, segment: number, surfaceOf: (texture: number) => number | null, out: DkrSurface[]): void {
    const { batches, triangles, vertices } = readBatches(r, segment);
    const tris = r.array(r.view.getUint32(segment + O[`${SEG}.triangles`]), triangles, SIZES['struct Triangle'], 'triangles');
    const verts = r.array(r.view.getUint32(segment + O[`${SEG}.vertices`]), vertices, SIZES['struct Vertex'], 'vertices');
    batches.forEach((batch, i) => {
        const next = batches[i + 1]?.faces ?? triangles;
        if (batch.faces < 0 || next < batch.faces) throw new Error(`level model: batch ${i} runs from triangle ${batch.faces} to ${next}`);
        const surface = surfaceOf(batch.texture);
        const waveLevel = (batch.flags & C.RENDER_WATER) !== 0;
        const water = waveLevel || (surface !== null && WATER_SURFACES.has(surface));
        const keptWithoutCollision = waveLevel || surface === C.SURFACE_WATER_CALM;
        if (!keptWithoutCollision && (batch.flags & C.RENDER_NO_COLLISION) !== 0) return;
        for (let t = batch.faces; t < next; t++) {
            const tri = tris + t * SIZES['struct Triangle'];
            if ((r.view.getUint8(tri + O['struct Triangle.flags']) & C.TRI_FLAG_80) !== 0) continue;
            const corner = (field: 'vi0' | 'vi1' | 'vi2'): Vec3 => {
                const index = batch.vertices + r.view.getUint8(tri + O[`struct Triangle.${field}`]);
                if (index < 0 || index >= vertices) throw new Error(`level model: vertex ${index} of ${vertices}`);
                const v = verts + index * SIZES['struct Vertex'];
                return [r.view.getInt16(v + O['struct Vertex.x']), r.view.getInt16(v + O['struct Vertex.y']), r.view.getInt16(v + O['struct Vertex.z'])];
            };
            const corners: readonly [Vec3, Vec3, Vec3] = [corner('vi0'), corner('vi1'), corner('vi2')];
            const kind = surfaceKind(corners, water);
            if (kind) out.push({ kind, corners });
        }
    });
}

/** Every surface a racer can touch in an unpacked level model. */
export function readLevelModel(bytes: Uint8Array): DkrSurface[] {
    const r = new ModelReader(bytes);
    r.array(0, 1, SIZES[M], 'header');
    const textureCount = r.view.getInt16(O[`${M}.numberOfTextures`]);
    const textures = r.array(r.view.getUint32(O[`${M}.textures`]), textureCount, SIZES['struct TextureInfo'], 'textures');
    const segmentCount = r.view.getInt16(O[`${M}.numberOfSegments`]);
    const segments = r.array(r.view.getUint32(O[`${M}.segments`]), segmentCount, SIZES[SEG], 'segments');
    const out: DkrSurface[] = [];
    for (let s = 0; s < segmentCount; s++) readSegment(r, segments + s * SIZES[SEG], t => surfaceTypeOf(r, textures, textureCount, t), out);
    return out;
}
