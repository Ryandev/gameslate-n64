import fs from 'node:fs';
import path from 'node:path';
import { evaluate, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { rdramMemory } from '../rdram-memory.js';
import { CONSTANTS as C, SYMBOLS as S } from './addresses.js';
import { BK_US } from './assets.js';
import { BK_CHECKLISTS } from './checklists.js';
import { BK_PLACES, getLevel } from './maps.js';
import { PUZZLES, puzzleCounter } from './progress.js';
import { bkSource } from './source.js';

/*
 * The checklists over running games, when given: BK_CHECKLIST_SNAPSHOTS=<a folder with one
 * `gameslate drive` snapshot folder for each run: saves loaded, a replay> (README, Verification).
 * Nothing from it is committed.
 */
const RUNS = process.env.BK_CHECKLIST_SNAPSHOTS;
/* the lists whose rows are found in the world they're listed under */
const FOUND_IN_WORLDS = ['jiggies', 'honeycombs', 'mumbo-tokens', 'notes-by-world'];
/* room to read the runs' snapshots on a loaded machine; not a budget */
const READ_RUNS_MS = 180_000;

interface Sample {
    frame: string;
    state: GameState;
    /** the game's own count of the jiggies in hand, the number the pause menu shows */
    jiggiesHeld: number;
}

function samplesOf(run: string): Sample[] {
    const dir = path.join(RUNS ?? '', run);
    return fs
        .readdirSync(dir)
        .filter(f => fs.existsSync(path.join(dir, f, 'rdram.bin')))
        .sort()
        .flatMap(frame => {
            const memory = rdramMemory(new Uint8Array(fs.readFileSync(path.join(dir, frame, 'rdram.bin'))), BK_US);
            const state = bkSource.createSession(memory)?.poll();
            const held = memory.read(BigInt(S.D_80385F30 + C.ITEM_26_JIGGY_TOTAL * 4), 4);
            if (!held) throw new Error(`${run} ${frame}: the jiggies held can't be read`);
            return state?.phase === 'in_stage' || state?.phase === 'paused' ? [{ frame, state, jiggiesHeld: held.readInt32BE(0) }] : [];
        });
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
        const worlds = new Set<string>();
        for (const run of runs) {
            const samples = samplesOf(run);
            for (const [i, { frame, state }] of samples.entries()) {
                const before = samples[i - 1]?.state;
                /* another file, or a game just begun, is no step of play */
                if (!before || ticked('honeycombs', state).length < ticked('honeycombs', before).length) continue;
                for (const list of FOUND_IN_WORLDS) {
                    const had = ticked(list, before);
                    const now = ticked(list, state);
                    expect(had.filter(e => !now.includes(e)).map(e => e.id), `${run} ${frame}`).toEqual([]);
                    if (worldOf(before) !== worldOf(state)) continue;
                    const newly = now.filter(e => !had.includes(e));
                    for (const e of newly) expect([e.id, e.locationName], `${run} ${frame}`).toEqual([e.id, worldOf(state)]);
                    if (newly.length > 0) worlds.add(worldOf(state));
                }
            }
        }
        expect(worlds.size).toBeGreaterThan(1);
    }, READ_RUNS_MS);
});
