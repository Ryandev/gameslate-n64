import { describe, expect, it } from 'vitest';
import { OFFSETS as O, SIZES } from './addresses.js';
import { readActorRecords, readSpawnNodes, readVolumeTriggers, RECORD_TYPE_BASE } from './setup.js';

/* hand-made files laid out as the game reads them, at the probed offsets */

const bytesOf = (size: number, write: (v: DataView) => void) => {
    const b = new Uint8Array(size);
    write(new DataView(b.buffer));
    return b;
};

interface ActorSpec {
    type: number;
    id: number;
    at: [number, number, number];
    custom?: number[];
}

/** A setup: `models` placed models (left zeroed), `second` records of the second list, then the actors. */
function setupWith(models: number, second: number, actors: readonly ActorSpec[], trailing = 0): Uint8Array {
    const actorsAt = 4 + models * SIZES.ModelAssetEntry + 4 + second * 0x24;
    return bytesOf(actorsAt + 4 + actors.length * SIZES.ActorListRecord + trailing, v => {
        v.setInt32(0, models);
        v.setInt32(4 + models * SIZES.ModelAssetEntry, second);
        v.setInt32(actorsAt, actors.length);
        actors.forEach((a, i) => {
            const r = actorsAt + 4 + i * SIZES.ActorListRecord;
            v.setFloat32(r + O['ActorListRecord.x'], a.at[0]);
            v.setFloat32(r + O['ActorListRecord.y'], a.at[1]);
            v.setFloat32(r + O['ActorListRecord.z'], a.at[2]);
            v.setInt16(r + O['ActorListRecord.actorType'], a.type - RECORD_TYPE_BASE);
            v.setInt16(r + O['ActorListRecord.id'], a.id);
            (a.custom ?? []).forEach((w, k) => v.setUint32(r + O['ActorListRecord.customData'] + k * 4, w));
        });
    });
}

describe('the setup\'s actor list (setup.ts)', () => {
    it('reads each record past the two model lists, its type less 0x10, position, id and custom data', () => {
        const setup = setupWith(2, 3, [
            { type: 28, id: 7, at: [1.5, -2, 300], custom: [0, 0, 5] },
            { type: 139, id: 8, at: [10, 20, 30] },
        ]);
        expect(readActorRecords(setup, 'test')).toEqual([
            { actorType: 28, id: 7, position: [1.5, -2, 300], customData: [0, 0, 5, 0, 0, 0, 0, 0] },
            { actorType: 139, id: 8, position: [10, 20, 30], customData: [0, 0, 0, 0, 0, 0, 0, 0] },
        ]);
        expect(readActorRecords(null, 'test')).toEqual([]);
    });

    it('refuses a list that does not end the setup, a count past it and a position that is not a number', () => {
        expect(() => readActorRecords(setupWith(0, 0, [{ type: 28, id: 1, at: [0, 0, 0] }], 4), 'test')).toThrow(/ends at \d+, not at its end/);
        const short = setupWith(0, 0, [{ type: 28, id: 1, at: [0, 0, 0] }]);
        expect(() => readActorRecords(short.subarray(0, short.length - 1), 'test')).toThrow(/run past/);
        expect(() => readActorRecords(setupWith(0, 0, [{ type: 28, id: 1, at: [NaN, 0, 0] }]), 'test')).toThrow(/position that isn't a number/);
        expect(() => readActorRecords(new Uint8Array(2), 'test')).toThrow(/no count/);
    });
});

interface NodeSpec {
    entry: number;
    id: number;
    at: [number, number, number];
    steps?: number;
}

/** A spawn-node file: zones of `vertices` and `entries`, then the nodes, each with its path steps. */
function nodesWith(zones: readonly { vertices: number; entries: number }[], nodes: readonly NodeSpec[], trailing = 0): Uint8Array {
    const zoneBytes = zones.reduce((n, z) => n + 2 + z.vertices * SIZES.ZoneVertex + 2 + z.entries * SIZES.ZoneEntry + 4, 0);
    const nodeBytes = nodes.reduce((n, s) => n + SIZES.SpawnNodeRecord + (s.steps ?? 0) * SIZES.SpawnPathStep, 0);
    return bytesOf(2 + zoneBytes + 2 + nodeBytes + trailing, v => {
        let at = 0;
        v.setInt16(at, zones.length);
        at += 2;
        for (const z of zones) {
            v.setInt16(at, z.vertices);
            at += 2 + z.vertices * SIZES.ZoneVertex;
            v.setInt16(at, z.entries);
            at += 2 + z.entries * SIZES.ZoneEntry + 4;
        }
        v.setInt16(at, nodes.length);
        at += 2;
        for (const n of nodes) {
            v.setUint8(at + O['SpawnNode.baseEntryIndex'], n.entry);
            v.setUint8(at + O['SpawnNode.id'], n.id);
            v.setInt16(at + O['SpawnNode.x'], n.at[0]);
            v.setInt16(at + O['SpawnNode.y'], n.at[1]);
            v.setInt16(at + O['SpawnNode.z'], n.at[2]);
            v.setUint8(at + O['SpawnNode.pathCount'], n.steps ?? 0);
            at += SIZES.SpawnNodeRecord + (n.steps ?? 0) * SIZES.SpawnPathStep;
        }
    });
}

describe('the spawn nodes (setup.ts)', () => {
    it('reads each node past the zones, stepping over its path', () => {
        const file = nodesWith(
            [
                { vertices: 3, entries: 2 },
                { vertices: 4, entries: 0 },
            ],
            [
                { entry: 5, id: 1, at: [100, -20, 300], steps: 3 },
                { entry: 200, id: 9, at: [-1, 2, -3] },
            ],
        );
        expect(readSpawnNodes(file, 'test')).toEqual([
            { entryIndex: 5, id: 1, position: [100, -20, 300] },
            { entryIndex: 200, id: 9, position: [-1, 2, -3] },
        ]);
        expect(readSpawnNodes(null, 'test')).toEqual([]);
    });

    it('refuses nodes that do not end the file, and a file cut short', () => {
        expect(() => readSpawnNodes(nodesWith([], [{ entry: 1, id: 1, at: [0, 0, 0] }], 2), 'test')).toThrow(/end at \d+, not at its end/);
        const file = nodesWith([], [{ entry: 1, id: 1, at: [0, 0, 0] }]);
        expect(() => readSpawnNodes(file.subarray(0, file.length - 1), 'test')).toThrow(/node 0 runs past/);
        expect(() => readSpawnNodes(new Uint8Array(1), 'test')).toThrow(/runs past/);
    });
});

/** A trigger file: each trigger's position and actions, each a hook and four payload words. */
function triggersWith(triggers: readonly { at: [number, number, number]; actions: readonly [number, number[]][]; count?: number }[], extra = 0): Uint8Array {
    return bytesOf(2 + triggers.length * SIZES.VolumeTriggerDef + extra, v => {
        v.setInt16(0, triggers.length);
        triggers.forEach((t, i) => {
            const at = 2 + i * SIZES.VolumeTriggerDef;
            v.setInt16(at + O['VolumeTriggerDef.x'], t.at[0]);
            v.setInt16(at + O['VolumeTriggerDef.y'], t.at[1]);
            v.setInt16(at + O['VolumeTriggerDef.z'], t.at[2]);
            v.setUint8(at + O['VolumeTriggerDef.actionCount'], t.count ?? t.actions.length);
            t.actions.forEach(([hook, payload], k) => {
                const a = at + O['VolumeTriggerDef.actions'] + k * SIZES.VolumeTriggerAction;
                v.setInt16(a + O['VolumeTriggerAction.hookIndex'], hook);
                payload.forEach((w, n) => v.setInt16(a + O['VolumeTriggerAction.payload'] + n * 2, w));
            });
        });
    });
}

describe('the volume triggers (setup.ts)', () => {
    it('reads each trigger\'s position and its actions\' hooks and payloads', () => {
        const file = triggersWith([
            { at: [10, 20, -30], actions: [[4, [0x22, 3, -1, 0]], [7, [1, 2, 3, 4]]] },
            { at: [0, 0, 0], actions: [] },
        ]);
        expect(readVolumeTriggers(file, 'test')).toEqual([
            {
                position: [10, 20, -30],
                actions: [
                    { hookIndex: 4, payload: [0x22, 3, -1, 0] },
                    { hookIndex: 7, payload: [1, 2, 3, 4] },
                ],
            },
            { position: [0, 0, 0], actions: [] },
        ]);
        expect(readVolumeTriggers(null, 'test')).toEqual([]);
    });

    it('refuses triggers that do not fill the file, more than four actions, and no count', () => {
        expect(() => readVolumeTriggers(triggersWith([{ at: [0, 0, 0], actions: [] }], 2), 'test')).toThrow(/don't fill/);
        expect(() => readVolumeTriggers(triggersWith([{ at: [0, 0, 0], actions: [], count: 5 }]), 'test')).toThrow(/5 actions, past 4/);
        expect(() => readVolumeTriggers(new Uint8Array(1), 'test')).toThrow(/no count/);
    });
});
