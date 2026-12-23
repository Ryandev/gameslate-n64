import { evaluate, findCounterChecklist, progressCountProblems, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { mp3Pack } from './pack.js';

const rows = findCounterChecklist(mp3Pack.catalogue, 'storyStages')?.entries ?? [];
const after = (storyStages?: number): GameState => ({
    phase: 'menu',
    provenance: { source: 'ram', asOf: 0 },
    locationId: 'menus',
    position: null,
    inventory: [],
    objectives: {},
    flags: {},
    counters: storyStages === undefined ? {} : { storyStages, storyStagesTotal: 13 },
});

describe('MP3-01: the list Story Mode stages cleared opens (design rule 12)', () => {
    it('lists the 13 stages in the order the TAS replay played them, each by its map', () => {
        expect(progressCountProblems(mp3Pack.catalogue)).toEqual([]);
        expect(rows.map(r => `${r.name}. ${r.where}`)).toEqual([
            'Stage 1. Board: Chilly Waters.',
            'Stage 2. Duel: Gate Guy.',
            'Stage 3. Board: Deep Bloober Sea.',
            'Stage 4. Duel: Arrowhead.',
            'Stage 5. Board: Spiny Desert.',
            'Stage 6. Duel: Pipesqueak.',
            'Stage 7. Board: Woody Woods.',
            'Stage 8. Duel: Blowhard.',
            'Stage 9. Board: Creepy Cavern.',
            'Stage 10. Duel: Mr. Mover.',
            'Stage 11. Duel: Backtrack.',
            "Stage 12. Board: Waluigi's Island.",
            'Stage 13. The final battle.',
        ]);
    });

    it('ticks as many as are cleared, and shows one more: the stage to play next', () => {
        for (let n = 0; n <= rows.length; n++) {
            const state = after(n);
            expect(rows.filter(r => r.collectedBy && evaluate(r.collectedBy, state) === 'met')).toEqual(rows.slice(0, n));
            expect(rows.filter(r => !r.revealWhen || evaluate(r.revealWhen, state) === 'met')).toEqual(rows.slice(0, n + 1));
        }
    });

    it('claims nothing while no story is read', () => {
        for (const r of rows) expect(r.collectedBy && evaluate(r.collectedBy, after())).toBe('unknown');
    });
});
