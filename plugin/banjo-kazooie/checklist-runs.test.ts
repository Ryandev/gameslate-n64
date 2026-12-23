import fs from 'node:fs';
import path from 'node:path';
import { evaluate, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { rdramMemory } from '../rdram-memory.js';
import { CONSTANTS as C, SYMBOLS as S } from './addresses.js';
import { BK_US } from './assets.js';
import { BK_CHECKLISTS, JINJOS_CHECKLIST, NOTES_CHECKLIST } from './checklists.js';
import { BK_PLACES, getLevel } from './maps.js';
import { PUZZLES, puzzleCounter } from './progress.js';
import { bkSource } from './source.js';

/*
 * The checklists over running games, when given: BK_CHECKLIST_SNAPSHOTS=<a folder with one
 * `gameslate drive` snapshot folder for each run: saves loaded, a replay> (README, Verification).
 * Nothing from it is committed.
 */
const RUNS = process.env.BK_CHECKLIST_SNAPSHOTS;
/* the lists whose rows are found in the world they're listed under; the save takes a world's best notes as Banjo leaves it */
const FOUND_IN_WORLDS = ['jiggies', 'honeycombs', 'mumbo-tokens', NOTES_CHECKLIST];
/* room to read the runs' snapshots on a loaded machine; not a budget */
const READ_RUNS_MS = 180_000;

interface Sample {
    frame: string;
    state: GameState;
    /** the game's own count of the jiggies in hand, the number the pause menu shows */
    jiggiesHeld: number;
    /** a menu came before it: another file may be in play */
    afterMenu: boolean;
}

function samplesOf(run: string): Sample[] {
    const dir = path.join(RUNS ?? '', run);
    let afterMenu = true;
    const samples = fs
        .readdirSync(dir)
        .filter(f => fs.existsSync(path.join(dir, f, 'rdram.bin')))
        .sort()
        .flatMap(frame => {
            const memory = rdramMemory(new Uint8Array(fs.readFileSync(path.join(dir, frame, 'rdram.bin'))), BK_US);
            const state = bkSource.createSession(memory)?.poll();
            const held = memory.read(BigInt(S.D_80385F30 + C.ITEM_26_JIGGY_TOTAL * 4), 4);
            if (!held) throw new Error(`${run} ${frame}: the jiggies held can't be read`);
            if (state?.phase === 'menu' || state?.phase === 'title') afterMenu = true;
            if (state?.phase !== 'in_stage' && state?.phase !== 'paused') return [];
            const sample = { frame, state, jiggiesHeld: held.readInt32BE(0), afterMenu };
            afterMenu = false;
            return [sample];
        });
    if (samples.length === 0) throw new Error(`${run} has no snapshot in play`);
    return samples;
}

const rows = (id: string) => BK_CHECKLISTS.find(s => s.id === id)?.entries ?? [];
const ticked = (id: string, state: GameState) => rows(id).filter(e => e.collectedBy && evaluate(e.collectedBy, state) === 'met');
const worldOf = (state: GameState) => {
    const place = BK_PLACES.find(p => p.slug === state.locationId);
    if (!place) throw new Error(`no place ${state.locationId ?? 'at all'}`);
    return getLevel(place.level).name;
};

describe.runIf(RUNS)('the checklists over running games', () => {
    const runs = fs.existsSync(RUNS ?? '') ? fs.readdirSync(RUNS ?? '') : [];

    it('ticks a jiggy for each one held or placed in a puzzle', () => {
        let seen = 0;
        for (const run of runs)
            for (const { frame, state, jiggiesHeld } of samplesOf(run)) {
                const placed = PUZZLES.reduce((sum, p) => sum + (state.counters?.[puzzleCounter(p)] ?? NaN), 0);
                expect(ticked('jiggies', state).length, `${run} ${frame}`).toBe(jiggiesHeld + placed);
                if (placed > 0 && jiggiesHeld > 0) seen++;
            }
        expect(seen).toBeGreaterThan(0);
    }, READ_RUNS_MS);

    it('ticks what is found while one world is played under that world, and unticks nothing', () => {
        /* the worlds each list has ticked a row in */
        const worlds = new Map(FOUND_IN_WORLDS.map(list => [list, new Set<string>()]));
        let jinjos = 0;
        for (const run of runs) {
            const samples = samplesOf(run);
            for (const [i, { frame, state, afterMenu }] of samples.entries()) {
                const before = samples[i - 1]?.state;
                if (!before || afterMenu) continue;
                for (const list of FOUND_IN_WORLDS) {
                    const had = ticked(list, before);
                    const now = ticked(list, state);
                    expect(had.filter(e => !now.includes(e)).map(e => e.id), `${run} ${frame}`).toEqual([]);
                    if (worldOf(before) !== worldOf(state) && list !== NOTES_CHECKLIST) continue;
                    const newly = now.filter(e => !had.includes(e));
                    for (const e of newly) expect([e.id, e.locationName], `${run} ${frame}`).toEqual([e.id, worldOf(before)]);
                    if (newly.length > 0) worlds.get(list)?.add(worldOf(before));
                }
                if (worldOf(before) !== worldOf(state)) continue;
                /* the game gives the Jinjo jiggy as the fifth is freed */
                const [hadFreed, freed] = [ticked(JINJOS_CHECKLIST, before), ticked(JINJOS_CHECKLIST, state)];
                if (freed.length > hadFreed.length) jinjos++;
                const jinjoJiggy = (s: GameState) => ticked('jiggies', s).some(e => e.locationName === worldOf(s) && /Jinjo/.test(`${e.name} ${e.where ?? ''}`));
                if (jinjoJiggy(state) && !jinjoJiggy(before)) expect(Math.max(freed.length, hadFreed.length), `${run} ${frame}`).toBe(rows(JINJOS_CHECKLIST).length);
            }
        }
        for (const [list, seen] of worlds) expect(seen.size, list).toBeGreaterThan(0);
        expect(worlds.get('jiggies')?.size).toBeGreaterThan(1);
        expect(jinjos).toBeGreaterThan(1);
    }, READ_RUNS_MS);

    it('ticks every row of every list on a file with every jiggy, but for what a visit or a player leaves out', () => {
        /* the Jinjos are this visit's, and no jiggy needs every token */
        const whole = BK_CHECKLISTS.filter(s => s.id !== JINJOS_CHECKLIST && s.id !== 'mumbo-tokens');
        const complete = runs.filter(run => {
            const last = samplesOf(run).at(-1);
            if (!last || ticked('jiggies', last.state).length < rows('jiggies').length) return false;
            for (const { id } of whole) expect([id, rows(id).filter(e => !ticked(id, last.state).includes(e)).map(e => e.id)], run).toEqual([id, []]);
            return true;
        });
        expect(complete.length).toBeGreaterThan(0);
    }, READ_RUNS_MS);
});
