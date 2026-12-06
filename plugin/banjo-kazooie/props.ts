/*! Derived from banjo.decomp/banjo-kazooie (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import { readModelTriangles, surfaceKind, type BkSurface, type BkTriangle, type Vec3 } from './collision.js';
import type { BkModelProp } from './setup.js';

/*
 * The model props a setup file places, as the floor, wall and ceiling queries collide with them
 * (func_803311D4, func_80331638 and func_803319C0 in code_A5BC0.c, one per cube, after the map
 * model: func_80320B98 asks every source code_999A0.c registers). A prop counts when it isn't an
 * actor prop, is a model prop and has isNotFeatherEggOrNote set, which code7AF80_initCubeFromFile
 * sets on every prop it loads; its model is prop model modelId (asset MODEL_ASSET_OFFSET +
 * modelId, propModelList_getModel), and one without a collision list is passed over.
 *
 * Its place: collisionList_intersectLineGlobal moves the model into the world with
 * func_80252C08(position, (0, yaw × 2, roll × 2), scale / 100) (mlmtx.c), which multiplies
 * translate · yaw · pitch · roll · scale onto row vectors, so a vertex is scaled first, then
 * rolled about z, then turned about y, then moved. In degrees, for yaw a and roll b:
 *   roll: x' = x·cos b − y·sin b, y' = x·sin b + y·cos b
 *   yaw:  x' = x·cos a + z·sin a, z' = −x·sin a + z·cos a
 * The game's π is 3.141592654 (BAD_PI); the difference is far below a unit.
 *
 * A few props are handed to code_C9F00.c's moving objects when the map loads (func_803515EC: the
 * model prop nearest each marker of the actors D_803725C0 names), which collide with the same
 * model from wherever they have moved to; they are drawn where the file places them.
 */

/* code_A5BC0.c: MODEL_ASSET_OFFSET (prop.h) */
export const PROP_MODEL_ASSET_BASE = 0x2d1;
/* propModelList.c: PROP_MODEL_COUNT, the size of the prop model table */
const PROP_MODEL_COUNT = 0x2a2;
const ANGLE_UNIT_DEG = 2;
const SCALE_UNIT = 100;
const DEG = Math.PI / 180;

/** Where the game places a vertex of a model prop's model. */
export function placeVertex(prop: Pick<BkModelProp, 'yaw' | 'roll' | 'position' | 'scale'>, [x, y, z]: Vec3): Vec3 {
    const s = prop.scale / SCALE_UNIT;
    const [ca, sa] = [Math.cos(prop.yaw * ANGLE_UNIT_DEG * DEG), Math.sin(prop.yaw * ANGLE_UNIT_DEG * DEG)];
    const [cb, sb] = [Math.cos(prop.roll * ANGLE_UNIT_DEG * DEG), Math.sin(prop.roll * ANGLE_UNIT_DEG * DEG)];
    const [rx, ry, rz] = [s * (x * cb - y * sb), s * (x * sb + y * cb), s * z];
    return [rx * ca + rz * sa + prop.position[0], ry + prop.position[1], -rx * sa + rz * ca + prop.position[2]];
}

/** The surfaces Banjo touches on a map's model props; `model` reads an asset by id. */
export function propSurfaces(props: readonly BkModelProp[], model: (assetId: number) => Uint8Array): BkSurface[] {
    const triangles = new Map<number, BkTriangle[] | null>();
    return props.flatMap(prop => {
        if (prop.modelId >= PROP_MODEL_COUNT) throw new Error(`model prop at ${prop.position.join(',')}: model ${prop.modelId}, past the ${PROP_MODEL_COUNT} the game holds`);
        if (prop.scale === 0) throw new Error(`model prop at ${prop.position.join(',')}: scale 0, which the game's collision divides by`);
        let own = triangles.get(prop.modelId);
        if (own === undefined) {
            own = readModelTriangles(model(PROP_MODEL_ASSET_BASE + prop.modelId));
            triangles.set(prop.modelId, own);
        }
        return (own ?? []).flatMap(({ corners: [a, b, c], flags }): BkSurface[] => {
            const corners: readonly [Vec3, Vec3, Vec3] = [placeVertex(prop, a), placeVertex(prop, b), placeVertex(prop, c)];
            const kind = surfaceKind(corners, flags);
            return kind ? [{ kind, corners }] : [];
        });
    });
}
