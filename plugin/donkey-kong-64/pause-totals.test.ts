import fs from 'node:fs';
import path from 'node:path';
import { evaluate, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { rdramMemory } from '../rdram-memory.js';
import { DK64_US } from './assets.js';
import { DK64_CHECKLISTS } from './checklists.js';
import { dk64Source } from './source.js';

/*
 * The checklists against the totals the game's own pause menu works out, when given:
 * DK64_PAUSE_SNAPSHOTS=<a folder with one `gameslate drive attract` snapshot folder for each save
 * paused> (README, Verification). Nothing from it is committed.
 */
const RUNS = process.env.DK64_PAUSE_SNAPSHOTS;
/* gPauseCollectibleCounts, nine s16s hudPauseMenuRefreshTotals fills as the menu opens, by its index */
const PAUSE_COUNTS = 0x807fc828;
const PAUSE_TOTALS: Array<[index: number, checklist: (id: string) => boolean, counter: string]> = [
    [0, id => id.startsWith('golden-'), 'goldenBananas'],
    [1, id => id === 'battle-crowns', 'crowns'],
    [2, id => id === 'boss-keys', 'keys'],
    [3, id => id === 'banana-medals', 'medals'],
    [5, id => id === 'banana-fairies', 'fairies'],
    [7, id => id === 'blueprints-turned-in', 'blueprints'],
];
/* room to read the runs' snapshots on a loaded machine; not a budget */
const READ_RUNS_MS = 120_000;

const rowsOf = (of: (id: string) => boolean) => DK64_CHECKLISTS.filter(s => of(s.id)).flatMap(s => s.entries ?? []);
const tickedIn = (state: GameState, of: (id: string) => boolean) => rowsOf(of).filter(e => e.collectedBy && evaluate(e.collectedBy, state) === 'met');

describe.runIf(RUNS)("the checklists against the pause menu's own totals", () => {
    it('ticks as many rows of each list, and counts as many, as the menu says', () => {
        const runs = fs.readdirSync(RUNS ?? '');
        const partial = new Set<number>();
        for (const run of runs) {
            const dir = path.join(RUNS ?? '', run);
            let paused = 0;
            for (const frame of fs.readdirSync(dir).filter(f => fs.existsSync(path.join(dir, f, 'rdram.bin'))).sort()) {
                const memory = rdramMemory(new Uint8Array(fs.readFileSync(path.join(dir, frame, 'rdram.bin'))), DK64_US);
                const state = dk64Source.createSession(memory)?.poll();
                if (state?.phase !== 'paused') continue;
                const totals = memory.read(BigInt(PAUSE_COUNTS), 9 * 2);
                if (!totals) throw new Error(`${run} ${frame}: the pause totals can't be read`);
                paused++;
                for (const [index, of, counter] of PAUSE_TOTALS) {
                    const total = totals.readInt16BE(index * 2);
                    if (total > 0 && total < rowsOf(of).length) partial.add(index);
                    expect([counter, tickedIn(state, of).length, state.counters?.[counter]], `${run} ${frame}`).toEqual([counter, total, total]);
                }
            }
            expect(paused, `${run} never pauses`).toBeGreaterThan(0);
        }
        /* a full save can't show a row counted under another's flag: each list is seen part done too */
        expect([...partial].sort()).toEqual(PAUSE_TOTALS.map(([index]) => index));
    }, READ_RUNS_MS);
});
