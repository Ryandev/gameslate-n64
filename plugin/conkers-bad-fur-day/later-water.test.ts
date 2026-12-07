import { describe, expect, it } from 'vitest';
import { CONSTANTS as C } from './addresses.js';
import type { Vec3 } from './collision.js';
import { laterWater, type LevelTask } from './later-water.js';
import { ENDDL, modelBytes, tri1, vtx } from './model-bytes.js';
import type { TargetCommand } from './task-scripts.js';
import type { ObjectSpawn, TriggerZone } from './water.js';
import { OBJECT, ZONE } from './water-bytes.js';

/* a 100-unit water triangle at y 0 */
const SHEET: Vec3[] = [
    [0, 0, 0],
    [0, 0, 100],
    [100, 0, 0],
];
const MODELS = [modelBytes(SHEET, [vtx(0, 3, 0), tri1(0, 1, 2), ENDDL])];
const KEEP = 0x7fffffff;
const OFF_PROP: ObjectSpawn = { ...OBJECT, inactive: 1, id: 0xf4, pos: [1000, 0, 2000] };
const OFF_ZONE: TriggerZone = { ...ZONE, inactive: 1 };

const cmd = (target: 'object' | 'zone', id: number, opcode: number, params: (number | null)[] = [], entry: TargetCommand['entry'] = 'loadDone', guarded = false): TargetCommand => ({
    entry,
    target,
    id,
    opcode,
    params,
    guarded,
});
const on = (target: 'object' | 'zone', id: number, entry: TargetCommand['entry'] = 'loadDone', guarded = false) =>
    cmd(target, id, target === 'object' ? C.OBJECT_CMD_ACTIVATE : C.ZONE_CMD_ENABLE, [], entry, guarded);
const task = (id: number, commands: TargetCommand[], cut: [TargetCommand['entry'], string][] = []): LevelTask => ({ id, commands, cut: new Map(cut) });
const props = (objects: ObjectSpawn[]) => [{ list: 'ungrouped' as const, objects }];
const outlines = (lw: ReturnType<typeof laterWater>) => lw.flatMap(w => w.surfaces.map(s => (s.source === 'prop' ? s.outline : [s.zone.pos, s.surface])));

describe('water a task turns on later (later-water.ts)', () => {
    it('takes a water prop a done task turns on as the level loads, where the level places it', () => {
        const tasks: LevelTask[] = [task(0x84, [on('object', 0xf4)])];
        const lw = laterWater(props([OFF_PROP]), [], MODELS, () => tasks);
        expect(lw.map(w => [w.task, w.pin])).toEqual([[0x84, [1050, 0, 2050]]]);
        expect(outlines(lw)).toEqual([
            [
                [1000, 0, 2000],
                [1000, 0, 2100],
                [1100, 0, 2000],
            ],
        ]);
    });

    it('places it where that DONE entry moves it, keeping a coordinate of 0x7FFFFFFF', () => {
        const tasks: LevelTask[] = [task(0x44, [on('object', 0xf4), cmd('object', 0xf4, C.OBJECT_CMD_SET_POSITION, [KEEP, 1234, KEEP])])];
        expect(outlines(laterWater(props([OFF_PROP]), [], MODELS, () => tasks))[0]).toEqual([
            [1000, 1234, 2000],
            [1000, 1234, 2100],
            [1100, 1234, 2000],
        ]);
    });

    it('takes a water zone at inactive 1 the same way, moved to all three s16 coordinates, its surface on top', () => {
        const tasks: LevelTask[] = [task(0x44, [on('zone', 1), cmd('zone', 1, C.ZONE_CMD_SET_POSITION, [0, -1050, 0x18000])])];
        const lw = laterWater([], [ZONE, OFF_ZONE, { ...OFF_ZONE, inactive: 2 }], MODELS, () => tasks);
        expect(outlines(lw)).toEqual([[[0, -1050, -0x8000], -1050 + ZONE.size[1]]]);
        expect(lw[0]?.pin).toEqual([0, -1050 + ZONE.size[1], -0x8000]);
    });

    it('groups by task, and passes over water that is on, objects and zones that are no water, and zones the tests skip for good', () => {
        const tasks: LevelTask[] = [
            task(1, [on('object', 0xf4), on('zone', 0)]),
            task(2, [on('object', 0xf5)]),
        ];
        const objects = [OFF_PROP, { ...OFF_PROP, id: 0xf5 }, { ...OFF_PROP, id: 0xf6, flags: 0x11 }, { ...OFF_PROP, id: 0xf7, inactive: 0 }];
        const zones = [OFF_ZONE, { ...OFF_ZONE, subTypeData: 0 }, { ...OFF_ZONE, flags: 4 }];
        expect(laterWater(props(objects), zones, MODELS, () => tasks).map(w => [w.task, w.surfaces.map(s => s.source)])).toEqual([
            [1, ['prop', 'zone']],
            [2, ['prop']],
        ]);
    });

    it.each([
        ['no task turns it on', [task(1, [])], /ungrouped object 0: water off at load that no task's DONE entry surely turns on/],
        ['only a running task does', [task(1, [on('object', 0xf4, 'run'), on('object', 0xf4, 'done')])], /no task's DONE entry surely/],
        ['only past a branch the run cannot read', [task(1, [on('object', 0xf4, 'loadDone', true)])], /no task's DONE entry surely/],
        ['another object is turned on', [task(1, [on('object', 0xf5), on('zone', 0xf4)])], /no task's DONE entry surely/],
        [
            'two tasks do',
            [
                task(1, [on('object', 0xf4)]),
                task(2, [on('object', 0xf4)]),
            ],
            /turned on by tasks 1, 2/,
        ],
        ['its place is unknown', [task(1, [on('object', 0xf4), cmd('object', 0xf4, C.OBJECT_CMD_SET_POSITION, [KEEP, null, KEEP])])], /task 1 places the water where the run can't tell/],
        ['its place is past a branch', [task(1, [on('object', 0xf4), cmd('object', 0xf4, C.OBJECT_CMD_SET_POSITION, [KEEP, 1, KEEP], 'loadDone', true)])], /can't tell/],
        [
            'it is given two places',
            [task(1, [on('object', 0xf4), cmd('object', 0xf4, C.OBJECT_CMD_SET_POSITION, [KEEP, 1, KEEP]), cmd('object', 0xf4, C.OBJECT_CMD_SET_POSITION, [KEEP, 2, KEEP])])],
            /can't tell/,
        ],
    ])('refuses a water prop off at load when %s', (_, tasks, error) => {
        expect(() => laterWater(props([OFF_PROP]), [], MODELS, () => tasks)).toThrow(error);
    });

    it('reads no task unless the level has water off at load', () => {
        const never = () => {
            throw new Error('read');
        };
        expect(laterWater(props([{ ...OFF_PROP, inactive: 0 }]), [ZONE], MODELS, never)).toEqual([]);
        let reads = 0;
        const once = () => {
            reads += 1;
            return [task(1, [on('object', 0xf4), on('object', 0xf5)])];
        };
        laterWater(props([OFF_PROP, { ...OFF_PROP, id: 0xf5 }]), [], MODELS, once);
        expect(reads).toBe(1);
    });

    it("refuses water off at load in a level with a DONE entry the run couldn't follow all of", () => {
        const tasks = [task(1, [on('object', 0xf4)]), task(2, [], [['loadDone', 'an unknown jump']])];
        expect(() => laterWater(props([OFF_PROP]), [], MODELS, () => tasks)).toThrow(/couldn't follow all of the DONE entry of task 2 \(an unknown jump\)/);
        /* a cut running entry says nothing about the DONE entry */
        expect(laterWater(props([OFF_PROP]), [], MODELS, () => [task(1, [on('object', 0xf4)], [['run', 'x']])])).toHaveLength(1);
    });

    it('refuses a task whose water has no surface to pin', () => {
        const edgeOn = [modelBytes([[0, 0, 0], [100, 0, 0], [0, 100, 0]], [vtx(0, 3, 0), tri1(0, 1, 2), ENDDL])];
        expect(() => laterWater(props([OFF_PROP]), [], edgeOn, () => [task(7, [on('object', 0xf4)])])).toThrow(/task 7: turns on water with no surface/);
    });

    it('refuses a water prop off at load with no id a script could name', () => {
        expect(() => laterWater(props([{ ...OFF_PROP, id: 0 }]), [], MODELS, () => [])).toThrow(/ungrouped object 0: water off at load with no id a script could name/);
    });
});
