import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import type { ObjectSpawn, TriggerZone } from './water.js';

/* Hand-made object and zone records for the tests, laid out by addresses.ts. */

export const OBJECT: ObjectSpawn = { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1], displayList: 1, modelId: 0, cullRadiusXZ: 0, flags: 0x51, inactive: 0, id: 0, material: 0 };

export function objectBytes(o: ObjectSpawn): Uint8Array {
    const out = new Uint8Array(SIZES.ObjectSpawn);
    const v = new DataView(out.buffer);
    v.setInt16(O['ObjectSpawn.x'], o.pos[0]);
    v.setInt16(O['ObjectSpawn.y'], o.pos[1]);
    v.setInt16(O['ObjectSpawn.z'], o.pos[2]);
    v.setInt16(O['ObjectSpawn.rotX'], o.rot[0]);
    v.setInt16(O['ObjectSpawn.rotY'], o.rot[1]);
    v.setInt16(O['ObjectSpawn.rotZ'], o.rot[2]);
    v.setFloat32(O['ObjectSpawn.scaleX'], o.scale[0]);
    v.setFloat32(O['ObjectSpawn.scaleY'], o.scale[1]);
    v.setFloat32(O['ObjectSpawn.scaleZ'], o.scale[2]);
    v.setUint32(O['ObjectSpawn.displayList'], o.displayList);
    v.setInt32(O['ObjectSpawn.modelId'], o.modelId);
    v.setUint16(O['ObjectSpawn.cullRadiusXZ'], o.cullRadiusXZ);
    v.setUint8(O['ObjectSpawn.flags'], o.flags);
    v.setUint8(O['ObjectSpawn.inactive'], o.inactive);
    v.setUint8(O['ObjectSpawn.id'], o.id);
    v.setUint32(O['ObjectSpawn.material'], o.material);
    /* neighbours the reader must not pick up */
    out[O['ObjectSpawn.flags'] - 1] = 0xff;
    out[O['ObjectSpawn.inactive'] + 1] = 0xff;
    return out;
}

/** kind: ZONE_TYPE_CHAR_FLAGS in bits 7-2, a cylinder; subTypeData 2: water */
export const ZONE: TriggerZone = { pos: [1000, -500, 2000], size: [300, 400, 200], pitchDeg: 0, yawDeg: 0, inactive: 0, kind: C.ZONE_TYPE_CHAR_FLAGS << 2, flags: 0, subTypeData: 2 };

export function zoneBytes(z: TriggerZone): Uint8Array {
    const out = new Uint8Array(SIZES.TriggerZone);
    const v = new DataView(out.buffer);
    v.setInt16(O['TriggerZone.x'], z.pos[0]);
    v.setInt16(O['TriggerZone.y'], z.pos[1]);
    v.setInt16(O['TriggerZone.z'], z.pos[2]);
    v.setInt16(O['TriggerZone.xSize'], z.size[0]);
    v.setInt16(O['TriggerZone.ySize'], z.size[1]);
    v.setInt16(O['TriggerZone.zSize'], z.size[2]);
    v.setFloat32(O['TriggerZone.pitch'], z.pitchDeg);
    v.setFloat32(O['TriggerZone.yaw'], z.yawDeg);
    v.setUint8(O['TriggerZone.inactive'], z.inactive);
    v.setUint8(O['TriggerZone.kind'], z.kind);
    v.setUint8(O['TriggerZone.flags'], z.flags);
    v.setUint8(O['TriggerZone.subTypeData'], z.subTypeData);
    return out;
}

