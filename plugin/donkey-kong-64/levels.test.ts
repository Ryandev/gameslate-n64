import { createEvaluationContext, getActiveChips, getMissionStatus, getReferenceVisibility, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { goldenFor, goldenTotal, LEVEL_MISSIONS, LEVEL_REFERENCE } from './levels.js';
import { dk64Pack } from './pack.js';
import { fileFlagBit, SAVE_ITEMS } from './save.js';

const KONGS = ['dk', 'diddy', 'lanky', 'tiny', 'chunky'];
const LEVELS = ['jungle-japes', 'angry-aztec', 'frantic-factory', 'gloomy-galleon', 'fungi-forest', 'crystal-caves', 'creepy-castle'];

/* the file's slot with these save items' flags set, as the source streams it */
function slotWith(items: readonly string[]): number[] {
    const slot = Array.from({ length: 0x1ac }, () => 0);
    for (const id of items) {
        const item = SAVE_ITEMS.find(i => i.id === id);
        if (!item) throw new Error(`no item ${id}`);
        const { index, mask } = fileFlagBit(item.flag);
        slot[index] = (slot[index] ?? 0) | mask;
    }
    return slot;
}

/** A state in a file holding `items`, or, with `items` null, off a file: no slot streamed. */
const stateWith = (counters: Record<string, number>, items: string[] | null = []): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 0 },
    locationId: 'jungle-japes',
    position: null,
    inventory: items ?? [],
    objectives: {},
    flags: {},
    counters,
    ...(items ? { flagSets: { file: slotWith(items) } } : {}),
});

const missionOf = (id: string) => {
    const mission = LEVEL_MISSIONS.find(m => m.id === id);
    if (!mission) throw new Error(`no mission ${id}`);
    return mission;
};
const statusOf = (id: string, state: GameState) => getMissionStatus(missionOf(id), state, createEvaluationContext(dk64Pack.catalogue, state));

describe('the levels (levels.ts)', () => {
    it("counts the game's 201 golden bananas: five a kong a level, and Tiny's sixth in DK Isles", () => {
        expect([...LEVELS, 'dk-isles'].reduce((n, level) => n + goldenTotal(level), 0)).toBe(201);
        expect(goldenTotal('jungle-japes')).toBe(25);
        expect(goldenTotal('dk-isles')).toBe(26);
        expect(goldenFor('dk-isles', 'tiny')).toBe(6);
        expect(goldenFor('dk-isles', 'lanky')).toBe(5);
    });

    it("is done once every kong's bananas, blueprints and medals and the boss key are in, and unknown outside a file", () => {
        const all = Object.fromEntries(KONGS.map(k => [`gb-jungle-japes-${k}`, 5]));
        const items = ['key-1', ...KONGS.flatMap(k => [`blueprint-turned-jungle-japes-${k}`, `medal-jungle-japes-${k}`])];
        expect(statusOf('level-jungle-japes', stateWith({ ...all, 'gb-jungle-japes': 25 }, items))).toBe('done');
        /* one banana short, or the key not yet won */
        expect(statusOf('level-jungle-japes', stateWith({ ...all, 'gb-jungle-japes-tiny': 4 }, items))).toBe('active');
        expect(statusOf('level-jungle-japes', stateWith(all, items.slice(1)))).toBe('active');
        /* no file: the counts aren't sent, so not "to do" */
        expect(statusOf('level-jungle-japes', stateWith({}, null))).toBe('unknown');
        expect(statusOf('kongs', stateWith({}, null))).toBe('unknown');
        /* DK Isles has no medals or key, and Tiny's six */
        const isles = Object.fromEntries(KONGS.map(k => [`gb-dk-isles-${k}`, goldenFor('dk-isles', k)]));
        const islesItems = KONGS.map(k => `blueprint-turned-dk-isles-${k}`);
        expect(statusOf('level-dk-isles', stateWith(isles, islesItems))).toBe('done');
        expect(statusOf('level-dk-isles', stateWith({ ...isles, 'gb-dk-isles-tiny': 5 }, islesItems))).toBe('active');
        expect(statusOf('level-hideout-helm', stateWith({}, ['key-8', ...KONGS.map(k => `medal-hideout-helm-${k}`)]))).toBe('done');
        expect(statusOf('kongs', stateWith({}, ['kong-diddy', 'kong-lanky', 'kong-tiny']))).toBe('active');
    });

    it("offers a level's chip only in that level, with each kong's count filled in", () => {
        const counts = { ...Object.fromEntries(KONGS.map((k, i) => [`gb-angry-aztec-${k}`, i])), 'gb-angry-aztec': 10, 'cb-angry-aztec': 77, goldenBananas: 30, health: 3 };
        const chipsAt = (level: number | undefined) => getActiveChips(dk64Pack.catalogue, stateWith(level === undefined ? counts : { ...counts, level }), { location: 'Angry Aztec' }).map(c => c.id);
        expect(chipsAt(1)).toContain('level-angry-aztec');
        expect(chipsAt(1).filter(id => id.startsWith('level-'))).toEqual(['level-angry-aztec']);
        expect(chipsAt(0)).not.toContain('level-angry-aztec');
        expect(chipsAt(undefined).filter(id => id.startsWith('level-'))).toEqual([]);
        const chip = getActiveChips(dk64Pack.catalogue, stateWith({ ...counts, level: 1 }), { location: 'Angry Aztec' }).find(c => c.id === 'level-angry-aztec');
        expect(chip?.prompt).toContain("I have 10 of Angry Aztec's 25 golden bananas (Donkey 0/5, Diddy 1/5, Lanky 2/5, Tiny 3/5, Chunky 4/5)");
        expect(chip?.prompt).toContain('I have 77 of its coloured bananas for Scoff.');
        /* DK Isles' chip at level 7 (the lobbies too), with Tiny's six and no Scoff */
        const isles = { ...Object.fromEntries(KONGS.map(k => [`gb-dk-isles-${k}`, 1])), 'gb-dk-isles': 5, level: 7 };
        const islesChips = getActiveChips(dk64Pack.catalogue, stateWith(isles), { location: 'DK Isles' });
        expect(islesChips.filter(c => c.id.startsWith('level-')).map(c => c.id)).toEqual(['level-dk-isles']);
        expect(islesChips.find(c => c.id === 'level-dk-isles')?.prompt).toContain("I have 5 of DK Isles's 26 golden bananas (Donkey 1/5, Diddy 1/5, Lanky 1/5, Tiny 1/6, Chunky 1/5).");
        expect(islesChips.find(c => c.id === 'level-dk-isles')?.prompt).not.toContain('Scoff');
        /* Hideout Helm (level 8) has no chip */
        expect(getActiveChips(dk64Pack.catalogue, stateWith({ ...isles, level: 8 }), { location: 'Hideout Helm' }).filter(c => c.id.startsWith('level-'))).toEqual([]);
    });

    it("holds a level's chip back with the level's mission (SPOILERS-26): it names the level", () => {
        let gated = 0;
        for (const level of LEVELS) {
            const mission = LEVEL_MISSIONS.find(m => m.id === `level-${level}`);
            const chip = dk64Pack.catalogue.chips.find(c => c.id === `level-${level}`);
            expect(mission).toBeDefined();
            expect(chip).toBeDefined();
            expect(chip?.revealWhen).toEqual(mission?.revealWhen);
            if (chip?.revealWhen) gated++;
        }
        /* Jungle Japes shows from the start; the other six wait */
        expect(gated).toBe(LEVELS.length - 1);
        expect(dk64Pack.catalogue.chips.find(c => c.id === 'level-angry-aztec')?.revealWhen).toEqual({ counter: 'gb-angry-aztec', gte: 1 });
    });

    it('shows a level in the reference once one of its golden bananas is found, Helm once Castle\'s key is won', () => {
        const section = dk64Pack.catalogue.reference.find(r => r.id === 'levels');
        const entry = (id: string) => {
            const found = section?.entries.find(e => e.id === id);
            if (!found) throw new Error(`no entry ${id}`);
            return found;
        };
        const visible = (id: string, state: GameState) => getReferenceVisibility(entry(id), state, {});
        expect(visible('frantic-factory', stateWith({ 'gb-frantic-factory': 0 }))).toBe('hidden');
        expect(visible('frantic-factory', stateWith({ 'gb-frantic-factory': 1 }))).toBe('revealed');
        expect(visible('frantic-factory', stateWith({}, null))).toBe('unknown');
        expect(visible('hideout-helm', stateWith({}, ['key-6']))).toBe('hidden');
        expect(visible('hideout-helm', stateWith({}, ['key-7']))).toBe('revealed');
        expect(visible('jungle-japes', stateWith({}, null))).toBe('revealed');
        expect(section?.entries.map(e => e.id)).toEqual([...LEVELS, 'hideout-helm', 'dk-isles']);
        /* the game's costs and counts are gameplay values, read on the PC or left out (data-licensing.md):
         * no number in any row but the golden bananas' own count, which the pause menu shows */
        const rows = section?.entries.flatMap(e => e.rows ?? []) ?? [];
        expect(rows.length).toBeGreaterThan(9);
        expect(rows.filter(r => r.label !== 'Golden bananas' && /\d/.test(`${r.label} ${r.detail}`))).toEqual([]);
        /* Snide's golden bananas, which have no pin, in every level that has golden bananas */
        const snide = (id: string) => (entry(id).rows ?? []).filter(r => r.label === 'From Snide');
        expect([...LEVELS, 'dk-isles'].filter(id => snide(id).length !== 1)).toEqual([]);
        expect(snide('hideout-helm')).toEqual([]);
        /* the boss door's kong, by name */
        expect(entry('angry-aztec').rows).toContainEqual({ label: 'Boss', detail: 'Dogadon, fought as Diddy Kong' });
    });

    it('DESIGN-06: gives what Snide and the boss give and what they take on rows of their own, never one sentence', () => {
        const section = LEVEL_REFERENCE;
        const rowsOf = (id: string) => section.entries.find(e => e.id === id)?.rows ?? [];
        expect(rowsOf('angry-aztec')).toEqual(
            expect.arrayContaining([
                { label: 'From Snide', detail: 'One golden banana a kong, with no map pin' },
                { label: 'Snide needs', detail: "That kong's blueprint from this level, turned in at Snide's HQ" },
                { label: 'Boss', detail: 'Dogadon, fought as Diddy Kong' },
                { label: 'Boss needs', detail: 'Scoff fed enough coloured bananas' },
            ]),
        );
        const details = section.entries.flatMap(e => (e.rows ?? []).map(r => r.detail));
        expect(details.filter(d => /turn in .* at |once Scoff/.test(d))).toEqual([]);
    });
});
