/*! Derived from Unstripped/decomp_dk64 (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import { OFFSETS as O, SIZES } from './addresses.js';
import type { Vec3 } from './collision.js';

/*
 * What a Donkey Kong 64 map places besides its models (objects.ts), read as the game loads it:
 *
 * - The setup's actor list (asset table 9): after the placed models and a second list of 0x24-byte
 *   records (modelAssetGetSubtables, 36880_model_slot.c), a count and that many ActorListRecords
 *   (8D3E0_actor_list.c), each an actor type less 0x10 (actorListSpawnNodeInternal) at a position,
 *   with an id and eight words of custom data. A setup ends with the list.
 * - The spawn nodes (asset table 0x10), read as spawnNodeListInitFromMap reads them: a count of
 *   zones, each its vertices, its entries and an id and floor mode; then a count of nodes, each a
 *   SpawnNodeRecord (the head of SpawnNode, actor.h: its row of gSpawnEntryTable, position and id)
 *   and pathCount two-byte steps.
 * - The volume triggers (asset table 0x12, volumeTriggerTableLoad, 1332B0_volume_trigger.c): a
 *   count and that many VolumeTriggerDefs, each a cylinder that fires up to four actions, each a
 *   hook (gVolumeTriggerHooks: the actor that takes it and a subtype) and an eight-byte payload.
 */

export interface ActorRecord {
    /** the actor type (the record's type + 0x10) */
    actorType: number;
    id: number;
    position: Vec3;
    /** the custom data, eight words, as stored */
    customData: number[];
}

export interface SpawnNodeRef {
    /** the node's row of gSpawnEntryTable */
    entryIndex: number;
    id: number;
    position: Vec3;
}

export interface TriggerAction {
    hookIndex: number;
    /** the payload as four s16, as the hooks' handlers read it (actorCutsceneDispatchEvents) */
    payload: [number, number, number, number];
}

export interface VolumeTrigger {
    position: Vec3;
    actions: TriggerAction[];
}

/* modelAssetGetSubtables: the second model list's records are 0x24 bytes */
const SECOND_LIST_RECORD = 0x24;
/* actorListSpawnNodeInternal looks a record's type up as actorType + 0x10 */
export const RECORD_TYPE_BASE = 0x10;
/* spawnNodeListInitFromMap: after a zone's vertices and entries, its id and floor query mode */
const ZONE_TAIL_BYTES = 4;
const CUSTOM_WORDS = 8;
/* VolumeTriggerDef.actions[4] */
const MOST_ACTIONS = 4;

const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** A count read at `at`, refused when its records can't fit before `end`. */
function countAt(view: DataView, at: number, recordBytes: number, what: string): number {
    if (at + 4 > view.byteLength) throw new Error(`${what}: no count at ${at} of ${view.byteLength} bytes`);
    const count = view.getInt32(at);
    if (count < 0 || at + 4 + count * recordBytes > view.byteLength) throw new Error(`${what}: ${count} records run past its ${view.byteLength} bytes`);
    return count;
}

function finite(position: Vec3, what: string): Vec3 {
    if (!position.every(Number.isFinite)) throw new Error(`${what} has a position that isn't a number`);
    return position;
}

/** A setup's actor list; none when the map has no setup. The list must end the setup. */
export function readActorRecords(setup: Uint8Array | null, what: string): ActorRecord[] {
    if (!setup) return [];
    const view = viewOf(setup);
    let at = 4 + countAt(view, 0, SIZES.ModelAssetEntry, what) * SIZES.ModelAssetEntry;
    at += 4 + countAt(view, at, SECOND_LIST_RECORD, what) * SECOND_LIST_RECORD;
    const count = countAt(view, at, SIZES.ActorListRecord, what);
    const end = at + 4 + count * SIZES.ActorListRecord;
    if (end !== setup.length) throw new Error(`${what}: its actor list ends at ${end}, not at its end (${setup.length})`);
    return Array.from({ length: count }, (_, i) => {
        const r = at + 4 + i * SIZES.ActorListRecord;
        const f32 = (field: 'ActorListRecord.x' | 'ActorListRecord.y' | 'ActorListRecord.z') => view.getFloat32(r + O[field]);
        return {
            actorType: view.getInt16(r + O['ActorListRecord.actorType']) + RECORD_TYPE_BASE,
            id: view.getInt16(r + O['ActorListRecord.id']),
            position: finite([f32('ActorListRecord.x'), f32('ActorListRecord.y'), f32('ActorListRecord.z')], `${what}'s actor ${i}`),
            customData: Array.from({ length: CUSTOM_WORDS }, (_, k) => view.getUint32(r + O['ActorListRecord.customData'] + k * 4)),
        };
    });
}

/** A map's spawn nodes; none when it has no spawn-node file. The nodes must end the file. */
export function readSpawnNodes(nodes: Uint8Array | null, what: string): SpawnNodeRef[] {
    if (!nodes) return [];
    const view = viewOf(nodes);
    let at = 0;
    const s16 = () => {
        if (at + 2 > view.byteLength) throw new Error(`${what}: runs past its ${view.byteLength} bytes`);
        at += 2;
        return view.getInt16(at - 2);
    };
    const zones = s16();
    for (let z = 0; z < zones; z++) {
        /* s16() moves `at` itself, so its count is taken before `at` is added to */
        const vertices = s16();
        at += vertices * SIZES.ZoneVertex;
        const entries = s16();
        at += entries * SIZES.ZoneEntry + ZONE_TAIL_BYTES;
    }
    const count = s16();
    const out: SpawnNodeRef[] = [];
    for (let n = 0; n < count; n++) {
        if (at + SIZES.SpawnNodeRecord > view.byteLength) throw new Error(`${what}: node ${n} runs past its ${view.byteLength} bytes`);
        out.push({
            entryIndex: view.getUint8(at + O['SpawnNode.baseEntryIndex']),
            id: view.getUint8(at + O['SpawnNode.id']),
            position: [view.getInt16(at + O['SpawnNode.x']), view.getInt16(at + O['SpawnNode.y']), view.getInt16(at + O['SpawnNode.z'])],
        });
        at += SIZES.SpawnNodeRecord + view.getUint8(at + O['SpawnNode.pathCount']) * SIZES.SpawnPathStep;
    }
    if (at !== view.byteLength) throw new Error(`${what}: its nodes end at ${at}, not at its end (${view.byteLength})`);
    return out;
}

/** A map's volume triggers; none when it has no trigger file. The triggers must end the file. */
export function readVolumeTriggers(triggers: Uint8Array | null, what: string): VolumeTrigger[] {
    if (!triggers) return [];
    const view = viewOf(triggers);
    if (view.byteLength < 2) throw new Error(`${what}: no count`);
    const count = view.getInt16(0);
    if (count < 0 || 2 + count * SIZES.VolumeTriggerDef !== view.byteLength) {
        throw new Error(`${what}: ${count} triggers don't fill its ${view.byteLength} bytes`);
    }
    return Array.from({ length: count }, (_, i) => {
        const t = 2 + i * SIZES.VolumeTriggerDef;
        const actionCount = view.getUint8(t + O['VolumeTriggerDef.actionCount']);
        if (actionCount > MOST_ACTIONS) throw new Error(`${what}: trigger ${i} has ${actionCount} actions, past ${MOST_ACTIONS}`);
        return {
            position: [view.getInt16(t + O['VolumeTriggerDef.x']), view.getInt16(t + O['VolumeTriggerDef.y']), view.getInt16(t + O['VolumeTriggerDef.z'])],
            actions: Array.from({ length: actionCount }, (_, k) => {
                const a = t + O['VolumeTriggerDef.actions'] + k * SIZES.VolumeTriggerAction;
                const word = (w: number) => view.getInt16(a + O['VolumeTriggerAction.payload'] + w * 2);
                return {
                    hookIndex: view.getInt16(a + O['VolumeTriggerAction.hookIndex']),
                    payload: [word(0), word(1), word(2), word(3)] as [number, number, number, number],
                };
            }),
        };
    });
}
