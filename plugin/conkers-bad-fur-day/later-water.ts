/*! Derived from sholdee/conker-decomp (MIT, Copyright (c) 2026 sholdee); see THIRD_PARTY_NOTICES.md */
import { CONSTANTS as C } from './addresses.js';
import type { Vec3 } from './collision.js';
import type { TargetCommand, TaskEntry } from './task-scripts.js';
import { isWaterProp, isWaterZone, isZoneOff, propWater, zoneWater, type ObjectList, type ObjectSpawn, type TriggerZone, type WaterSurface } from './water.js';

/*
 * Water that is off when the level loads and that a task turns on: a water prop with `inactive`
 * set (OBJECT_CMD_ACTIVATE clears it, script_worldObjectCommand) or a water zone at inactive 1
 * (ZONE_CMD_ENABLE, zone_setDisabled). The game never tests it until then (water.ts).
 *
 * It's drawn in its lasting on state: as a level load runs the DONE entry of a task already done
 * (task-scripts.ts' `loadDone`, on a zeroed BSS). A task whose DONE entry turns the water on on
 * every path the run follows turns it on whenever the level loads once the task is done, at the
 * place that entry gives it (OBJECT_CMD_SET_POSITION keeps a coordinate of 0x7FFFFFFF;
 * ZONE_CMD_SET_POSITION sets all three). Before that, the task's other entries may turn it on,
 * move it and turn it off again while it runs; that isn't drawn. Water no such entry turns on, a
 * prop with no id for a script to name, a place the run can't read, or a level with a DONE entry
 * the run couldn't follow all of is refused, not guessed. The tasks are traced only for a level
 * with water off at load.
 */

/** What a task turns on for good once it's done, with the surfaces it then holds. */
export interface LaterWater {
    task: number;
    surfaces: WaterSurface[];
    /** where its pin stands: the middle of its extent, at its highest surface */
    pin: Vec3;
}

export interface LevelTask {
    id: number;
    commands: readonly TargetCommand[];
    /** the entries a path of which the trace couldn't follow */
    cut: ReadonlyMap<TaskEntry, string>;
}

/* OBJECT_CMD_SET_POSITION's "leave this coordinate" */
const ARG_KEEP = 0x7fffffff;

type Item = { what: string; target: 'object' | 'zone'; id: number };

/** The one task whose load-time DONE entry surely turns `item` on, and the place it gives it, if any. */
function turnedOnBy(item: Item, tasks: readonly LevelTask[]): { task: number; place: Vec3 | null } {
    const unread = tasks.filter(t => t.cut.has('loadDone'));
    if (unread.length > 0) throw new Error(`${item.what}: water off at load, and the run couldn't follow all of the DONE entry of task ${unread.map(t => `${t.id} (${t.cut.get('loadDone') ?? ''})`).join(', ')}`);
    const on = item.target === 'object' ? C.OBJECT_CMD_ACTIVATE : C.ZONE_CMD_ENABLE;
    const move = item.target === 'object' ? C.OBJECT_CMD_SET_POSITION : C.ZONE_CMD_SET_POSITION;
    const of = (c: TargetCommand) => c.entry === 'loadDone' && c.target === item.target && c.id === item.id;
    const by = tasks.filter(t => t.commands.some(c => of(c) && c.opcode === on && !c.guarded));
    const [only, ...more] = by;
    if (!only) throw new Error(`${item.what}: water off at load that no task's DONE entry surely turns on`);
    if (more.length > 0) throw new Error(`${item.what}: water turned on by tasks ${by.map(t => t.id).join(', ')}`);
    const places = only.commands.filter(c => of(c) && c.opcode === move);
    const [place, ...others] = places;
    if (!place) return { task: only.id, place: null };
    const [x, y, z] = place.params;
    if (others.length > 0 || place.guarded || x === null || x === undefined || y === null || y === undefined || z === null || z === undefined)
        throw new Error(`${item.what}: task ${only.id} places the water where the run can't tell`);
    return { task: only.id, place: [x, y, z] };
}

const S16_SPAN = 0x10000;
/* zone_setPosition takes s16s */
const toS16 = (v: number) => ((((v + S16_SPAN / 2) % S16_SPAN) + S16_SPAN) % S16_SPAN) - S16_SPAN / 2;

function pinOf(task: number, surfaces: readonly WaterSurface[]): Vec3 {
    if (surfaces.length === 0) throw new Error(`task ${task}: turns on water with no surface`);
    const points = surfaces.flatMap((w): Vec3[] => (w.source === 'prop' ? [...w.outline] : [[w.zone.pos[0], w.surface, w.zone.pos[2]]]));
    const low = (axis: 0 | 1 | 2) => points.reduce((m, p) => Math.min(m, p[axis]), Infinity);
    const high = (axis: 0 | 1 | 2) => points.reduce((m, p) => Math.max(m, p[axis]), -Infinity);
    const mid = (axis: 0 | 2) => (low(axis) + high(axis)) / 2;
    return [mid(0), high(1), mid(2)];
}

/** The water a level's tasks turn on later, by task, in its lasting on state. */
export function laterWater(
    lists: readonly { list: ObjectList; objects: readonly ObjectSpawn[] }[],
    zones: readonly TriggerZone[],
    levelModels: readonly (Uint8Array | null)[],
    levelTasks: () => readonly LevelTask[],
): LaterWater[] {
    let read: readonly LevelTask[] | null = null;
    const tasksOnce = () => (read ??= levelTasks());
    const byTask = new Map<number, WaterSurface[]>();
    const add = (task: number, surfaces: readonly WaterSurface[]) => byTask.set(task, [...(byTask.get(task) ?? []), ...surfaces]);
    for (const { list, objects } of lists)
        objects.forEach((o, i) => {
            if (!isWaterProp(o, list) || o.inactive === 0) return;
            const what = `${list} object ${i}`;
            if (o.id === 0) throw new Error(`${what}: water off at load with no id a script could name`);
            const { task, place } = turnedOnBy({ what, target: 'object', id: o.id }, tasksOnce());
            const keep = (axis: 0 | 1 | 2) => (place === null || place[axis] === ARG_KEEP ? o.pos[axis] : place[axis]);
            add(task, propWater([{ ...o, inactive: 0, pos: [keep(0), keep(1), keep(2)] }], list, levelModels));
        });
    zones.forEach((zone, i) => {
        if (!isWaterZone(zone) || !isZoneOff(zone)) return;
        const { task, place } = turnedOnBy({ what: `zone ${i}`, target: 'zone', id: i }, tasksOnce());
        const pos: Vec3 = place ? [toS16(place[0]), toS16(place[1]), toS16(place[2])] : zone.pos;
        add(task, zoneWater([{ ...zone, inactive: 0, pos }]));
    });
    return [...byTask].map(([task, surfaces]) => ({ task, surfaces, pin: pinOf(task, surfaces) }));
}
