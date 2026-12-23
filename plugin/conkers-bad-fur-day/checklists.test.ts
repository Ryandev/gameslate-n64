import { evaluate, findCounterChecklist, progressCountProblems, type CollectibleEntry, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CHAPTERS, chapterProgress, SEEN_TEXT_BYTES, TASK_BYTES } from './chapters.js';
import { conkerPack } from './pack.js';
import { fileProgress } from './progress.js';

const bitsWith = (...tasks: number[]) => {
    const bits = new Array<number>(TASK_BYTES).fill(0);
    for (const t of tasks) bits[t >> 3] = (bits[t >> 3] ?? 0) | (1 << (t & 7));
    return bits;
};
const NONE_SEEN = new Array<number>(SEEN_TEXT_BYTES).fill(0);
/* the text whose seen bit lists the bank's last scene (save_updateListPage) */
const LAST_SCENE_SEEN = [0, 0, 0, 0, 0, 0, 0, 0, 0x20];
/* a state as the source builds it from a save slot's bits; null: no slot in play */
const stateWith = (bits: number[] | null, seenText = NONE_SEEN): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 0 },
    locationId: 'the-windmill',
    position: null,
    inventory: [],
    objectives: {},
    flags: {},
    ...(bits ? fileProgress(0, { tasks: bits, seenText }) : {}),
});
const rowsOf = (counter: string): CollectibleEntry[] => {
    const rows = findCounterChecklist(conkerPack.catalogue, counter)?.entries;
    if (!rows) throw new Error(`${counter} opens no rows`);
    return rows;
};
const statusOf = (row: CollectibleEntry, state: GameState) => {
    if (!row.collectedBy) throw new Error(`${row.id} has no state`);
    return evaluate(row.collectedBy, state);
};
const ticked = (counter: string, bits: number[]) => rowsOf(counter).filter(r => statusOf(r, stateWith(bits)) === 'met').map(r => `${r.locationName}: ${r.name}`);

describe("CBFD-06: Items' chapter and scene lists (design rule 12)", () => {
    it('opens a list from both counts, as long as each goes', () => {
        expect(progressCountProblems(conkerPack.catalogue)).toEqual([]);
        const max = (id: string) => conkerPack.catalogue.counters.find(c => c.id === id)?.max;
        expect([rowsOf('chaptersReached').length, rowsOf('scenesReached').length]).toEqual([9, 62]);
        expect([max('chaptersReached'), max('scenesReached')]).toEqual([9, 62]);
    });

    it("ticks each scene by its own task's bit alone, and its chapter with it", () => {
        const scenes = rowsOf('scenesReached');
        CHAPTERS.flatMap(ch => ch.scenes.map(s => ({ ch, task: s.task }))).forEach(({ ch, task }, i) => {
            const state = stateWith(bitsWith(task));
            expect(scenes.flatMap((r, at) => (statusOf(r, state) === 'met' ? [at] : []))).toEqual([i]);
            const chapters = rowsOf('chaptersReached').filter(r => statusOf(r, state) === 'met').map(r => r.name);
            expect(chapters).toEqual([...new Set([CHAPTERS[0].title, ch.title])]);
        });
    });

    it("CBFD-06: ticks the bank's last scene, its step and its chapter by its seen text, which is all a finished file keeps", () => {
        const all = CHAPTERS.flatMap(ch => ch.scenes.map(s => s.task));
        const state = stateWith(bitsWith(...all.filter(t => t !== 0xc7)), LAST_SCENE_SEEN);
        expect(state.counters).toEqual({ chaptersReached: 9, scenesReached: all.length });
        expect(rowsOf('scenesReached').filter(r => statusOf(r, state) !== 'met')).toEqual([]);
        const heist = conkerPack.catalogue.missions.find(m => m.id === 'chapter-heist');
        if (!heist?.done) throw new Error('no bank job mission');
        expect(evaluate(heist.done, state)).toBe('met');
        expect(heist.steps?.map(s => evaluate(s.done, state))).toEqual(heist.steps?.map(() => 'met'));
        /* and with nothing else listed, the chapter's row ticks as its counter counts it */
        const alone = stateWith(bitsWith(), LAST_SCENE_SEEN);
        const row = rowsOf('chaptersReached').find(r => r.id === 'reached-heist');
        expect(row && statusOf(row, alone)).toBe('met');
        /* unseen, the scene and its chapter stay open */
        expect(evaluate(heist.done, stateWith(bitsWith(...all.filter(t => t !== 0xc7))))).toBe('unmet');
    });

    it('ticks as many rows as the counters count', () => {
        for (const bits of [bitsWith(), bitsWith(0x0a), bitsWith(0x00, 0x0a, 0x75, 0x2a), bitsWith(...CHAPTERS.flatMap(ch => ch.scenes.map(s => s.task)))]) {
            const { chaptersReached, scenesReached } = chapterProgress({ tasks: bits, seenText: NONE_SEEN });
            expect([ticked('chaptersReached', bits).length, ticked('scenesReached', bits).length]).toEqual([chaptersReached, scenesReached]);
        }
    });

    it("says where a scene starts, under its chapter's title", () => {
        const row = (id: string) => rowsOf('scenesReached').find(r => r.id === id);
        /* the poo cabin's second visit; the war's first scene, back at the windmill */
        expect(row('scene-windy-5')).toMatchObject({ name: 'Scene 5', locationName: 'Around the windmill', where: 'Starts: the poo cabin.' });
        expect(row('scene-war-1')).toMatchObject({ name: 'Scene 1', locationName: 'The war', where: 'Starts: the windmill.' });
        expect(rowsOf('chaptersReached').find(r => r.id === 'reached-war')?.where).toBe('Starts: the windmill.');
    });

    it("holds a chapter's rows back until it and every chapter before it is listed", () => {
        const barn = [...rowsOf('chaptersReached').filter(r => r.name === 'The barn'), ...rowsOf('scenesReached').filter(r => r.locationName === 'The barn')];
        expect(barn).toHaveLength(1 + 8);
        for (const row of barn) {
            if (!row.revealWhen) throw new Error(`${row.id} is not gated`);
            /* Windy listed but not the barn; the barn alone; both */
            expect(evaluate(row.revealWhen, stateWith(bitsWith(0x0a)))).toBe('unmet');
            expect(evaluate(row.revealWhen, stateWith(bitsWith(0x2d)))).toBe('unmet');
            expect(evaluate(row.revealWhen, stateWith(bitsWith(0x0a, 0x2d)))).toBe('met');
        }
        const open = [...rowsOf('chaptersReached'), ...rowsOf('scenesReached')].filter(r => !r.revealWhen);
        expect(open.map(r => r.id)).toEqual(['reached-training', 'scene-training-1', 'scene-training-2', 'scene-training-3']);
    });

    it('names, a chapter at a time, only the chapters reached', () => {
        /* the order the story reaches them, written out: not the menu's */
        const order = ['training', 'windy', 'barn', 'bats-tower', 'sewer', 'uga-buga', 'spooky', 'war', 'heist'];
        const tasks: number[] = [];
        order.forEach((slug, n) => {
            const first = CHAPTERS.find(ch => ch.slug === slug)?.scenes[0];
            if (!first) throw new Error(`no chapter ${slug}`);
            tasks.push(first.task);
            const state = stateWith(bitsWith(...tasks));
            const shown = (counter: string) => new Set(rowsOf(counter).filter(r => !r.revealWhen || evaluate(r.revealWhen, state) === 'met').map(r => (counter === 'chaptersReached' ? r.name : r.locationName)));
            const reached = new Set(CHAPTERS.filter(ch => order.slice(0, n + 1).includes(ch.slug)).map(ch => ch.title));
            expect(shown('chaptersReached')).toEqual(reached);
            expect(shown('scenesReached')).toEqual(reached);
        });
    });

    it('leaves every row not tracked while no save slot is in play', () => {
        const all = [...rowsOf('chaptersReached'), ...rowsOf('scenesReached')];
        expect(all.map(r => statusOf(r, stateWith(null)))).toEqual(all.map(() => 'unknown'));
    });
});
