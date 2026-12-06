/*! Derived from DavidSM64/Diddy-Kong-Racing (CC0 1.0, its contributors) */
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import type { Vec3 } from './level-model.js';

/*
 * An object's model (ObjectModel, structs.h), unpacked, as object_model_init (object_models.c)
 * lays it out: pointers are offsets from the model's start. Batch b covers triangles
 * [b.facesOffset, (b + 1).facesOffset) over vertices from b.verticesOffset, and the batch after
 * the last holds the end offsets.
 *
 * Its collision is what model_init_collision builds planes from: every triangle of every batch
 * without RENDER_NO_COLLISION, from the model's own vertices (an animated object collides with
 * its rest pose). Unlike the level's, triangle flags don't matter here.
 */

export type Triangle = readonly [Vec3, Vec3, Vec3];

const M = 'struct ObjectModel';
const BATCH = 'struct TriangleBatchInfo';

/** The triangles a racer collides with, in the model's own space. */
export function readObjectCollision(bytes: Uint8Array): Triangle[] {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const array = (offset: number, count: number, size: number, what: string) => {
        if (offset < 0 || count < 0 || offset + count * size > bytes.length) throw new Error(`object model: ${what} (${count} at ${offset}) runs past the model`);
        return offset;
    };
    array(0, 1, SIZES[M], 'header');
    const vertexCount = view.getInt16(O[`${M}.numberOfVertices`]);
    const triangleCount = view.getInt16(O[`${M}.numberOfTriangles`]);
    const batchCount = view.getInt16(O[`${M}.numberOfBatches`]);
    const verts = array(view.getUint32(O[`${M}.vertices`]), vertexCount, SIZES['struct Vertex'], 'vertices');
    const tris = array(view.getUint32(O[`${M}.triangles`]), triangleCount, SIZES['struct Triangle'], 'triangles');
    const batches = array(view.getUint32(O[`${M}.batches`]), batchCount + 1, SIZES[BATCH], 'batches');
    const field = (b: number, name: 'facesOffset' | 'verticesOffset') => view.getInt16(batches + b * SIZES[BATCH] + O[`${BATCH}.${name}`]);
    if (field(batchCount, 'facesOffset') !== triangleCount) throw new Error(`object model: the batches end at triangle ${field(batchCount, 'facesOffset')}, the model has ${triangleCount}`);
    /* every batch, kept or not, from triangle 0 up to the end, never going back */
    for (let b = 0, before = 0; b <= batchCount; b++) {
        const first = field(b, 'facesOffset');
        if (first < before || first > triangleCount) throw new Error(`object model: batch ${b} starts at triangle ${first}, after ${before} of ${triangleCount}`);
        before = first;
    }
    const out: Triangle[] = [];
    for (let b = 0; b < batchCount; b++) {
        if ((view.getUint32(batches + b * SIZES[BATCH] + O[`${BATCH}.flags`]) & C.RENDER_NO_COLLISION) !== 0) continue;
        const first = field(b, 'facesOffset');
        const next = field(b + 1, 'facesOffset');
        const base = field(b, 'verticesOffset');
        for (let t = first; t < next; t++) {
            const tri = tris + t * SIZES['struct Triangle'];
            const corner = (name: 'vi0' | 'vi1' | 'vi2'): Vec3 => {
                const index = base + view.getUint8(tri + O[`struct Triangle.${name}`]);
                if (index < 0 || index >= vertexCount) throw new Error(`object model: vertex ${index} of ${vertexCount}`);
                const v = verts + index * SIZES['struct Vertex'];
                return [view.getInt16(v + O['struct Vertex.x']), view.getInt16(v + O['struct Vertex.y']), view.getInt16(v + O['struct Vertex.z'])];
            };
            out.push([corner('vi0'), corner('vi1'), corner('vi2')]);
        }
    }
    return out;
}
