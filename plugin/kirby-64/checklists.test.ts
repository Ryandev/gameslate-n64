import { evaluate, findCounterChecklist, progressCountProblems, type CollectibleEntry } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { K64_CHECKLISTS } from './checklists.js';
import { kirby64Pack } from './pack.js';
import { SHARDS_PER_STAGE } from './shards.js';
import { kirby64State, STATE, type Kirby64Raw } from './source.js';
import { STAGES } from './stages.js';

const RAW: Kirby64Raw = {
    state: STATE.WORLD_MAP,
    world: 0,
    level: 0,
    lives: 3,
    hp: 6,
    stars: 0,
    percent: 0,
    shards: Array.from({ length: 24 }, () => 0),
    bosses: [0, 0, 0, 0, 0, 0],
    ability: 0,
};
/* slot (world * 4 + level) → the byte's bits */
const withShards = (bits: Readonly<Record<number, number>>) => ({ ...RAW, shards: RAW.shards.map((_, i) => bits[i] ?? 0) });
const stateOf = (raw: Kirby64Raw) => kirby64State(raw, 0);

const setOf = (id: string) => {
    const set = K64_CHECKLISTS.find(s => s.id === id);
    if (!set) throw new Error(`no checklist ${id}`);
    return set;
};
const rowsOf = (id: string): CollectibleEntry[] => setOf(id).entries ?? [];
const ticked = (id: string, raw: Kirby64Raw) =>
    rowsOf(id)
        .filter(e => e.collectedBy && evaluate(e.collectedBy, stateOf(raw)) === 'met')
        .map(e => `${e.locationName}: ${e.name}`);

const PLANETS = [
    ['pop-star', 9],
    ['rock-star', 12],
    ['aqua-star', 12],
    ['neo-star', 12],
    ['shiver-star', 12],
    ['ripple-star', 9],
] as const;

describe("Kirby 64's checklists (design rule 12)", () => {
    it('opens a list from every count toward a whole, as long as the count goes', () => {
        expect(progressCountProblems(kirby64Pack.catalogue)).toEqual([]);
        const lists = [['shards', 'crystal-shards', 66], ...PLANETS.map(([w, n]) => [`shards_${w}`, `crystal-shards-${w}`, n] as const)] as const;
        for (const [counter, id, rows] of lists) {
            expect(findCounterChecklist(kirby64Pack.catalogue, counter)?.id).toBe(id);
            expect(rowsOf(id)).toHaveLength(rows);
            expect(kirby64Pack.catalogue.counters.find(c => c.id === counter)?.max).toBe(rows);
            expect(new Set(rowsOf(id).map(e => JSON.stringify(e.collectedBy))).size).toBe(rows);
        }
        /* a row of it isn't a hundredth, so the list must not claim the percentage as its count */
        expect(findCounterChecklist(kirby64Pack.catalogue, 'percent')?.id).toBe('file-complete');
        expect(setOf('file-complete').counter).toBeUndefined();
    });

    it("ticks a shard by its own bit, in the whole list and its planet's", () => {
        /* Pop Star 1's third, Rock Star 4's first and second */
        const raw = withShards({ 0: 0b100, 7: 0b011 });
        const found = ['Pop Star 1: Crystal Shard 3', 'Rock Star 4: Crystal Shard 1', 'Rock Star 4: Crystal Shard 2'];
        expect(ticked('crystal-shards', raw)).toEqual(found);
        expect(ticked('crystal-shards-pop-star', raw)).toEqual(found.slice(0, 1));
        expect(ticked('crystal-shards-rock-star', raw)).toEqual(found.slice(1));
        expect(ticked('crystal-shards-aqua-star', raw)).toEqual([]);
        expect(stateOf(raw).counters?.shards).toBe(3);
    });

    it("K64-06: ticks File complete's rows by the boss's byte and by all of a planet's shards", () => {
        expect(ticked('file-complete', { ...RAW, bosses: [0, 1, 0, 0, 0, 0] })).toEqual(["Rock Star: Rock Star's boss"]);
        expect(ticked('file-complete', { ...RAW, bosses: [0, 0, 0, 0, 0, 1] })).toEqual(["Ripple Star: Ripple Star's boss"]);
        expect(ticked('file-complete', withShards({ 0: 7, 1: 7, 2: 7 }))).toEqual(["Pop Star: Pop Star's Crystal Shards"]);
        expect(ticked('file-complete', withShards({ 0: 7, 1: 7, 2: 3 }))).toEqual([]);
        expect(rowsOf('file-complete')).toHaveLength(12);
    });

    it("holds a later planet's rows and list back until a shard is found there or further on, and Pop Star's not", () => {
        const aqua = [...rowsOf('crystal-shards').filter(e => e.locationName === 'Aqua Star 1'), ...rowsOf('file-complete').filter(e => e.locationName === 'Aqua Star'), setOf('crystal-shards-aqua-star')];
        expect(aqua).toHaveLength(SHARDS_PER_STAGE + 2 + 1);
        for (const gated of aqua) {
            if (!gated.revealWhen) throw new Error('not gated');
            expect(evaluate(gated.revealWhen, stateOf(withShards({ 7: 1 })))).toBe('unmet');
            expect(evaluate(gated.revealWhen, stateOf(withShards({ 11: 1 })))).toBe('met');
            expect(evaluate(gated.revealWhen, stateOf(withShards({ 12: 1 })))).toBe('met');
        }
        expect(rowsOf('crystal-shards').filter(e => !e.revealWhen).map(e => e.locationName)).toEqual(STAGES.slice(0, 3).flatMap(s => [s.name, s.name, s.name]));
    });

    it('leaves every row not tracked before a file is loaded and in the boss rush', () => {
        const all = K64_CHECKLISTS.flatMap(s => s.entries ?? []);
        expect(all).toHaveLength(66 + 66 + 12);
        for (const state of [3, STATE.FILE_SELECT, STATE.BOSS_RUSH])
            expect(all.filter(e => !e.collectedBy || evaluate(e.collectedBy, stateOf({ ...RAW, state })) !== 'unknown').map(e => e.id)).toEqual([]);
    });

    it.each([
        ['shard_0', 'In room 1. The Map pins it there.'],
        ['shard_4', 'In room 5: beat the enemy waves. The Map pins it there.'],
        ['shard_8', 'In room 9: beat the miniboss, who drops it. The Map pins the miniboss.'],
        ['shard_40', 'In room 4: Adeleine gives it. The Map pins it there.'],
    ])('says where %s is', (id, where) => {
        expect(rowsOf('crystal-shards').find(e => e.id === id)?.where).toBe(where);
    });
});
