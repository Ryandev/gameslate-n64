import { createEvaluationContext, evaluate, referenceFound, spoilerProblems, spoilerView, type GameState, type ReferenceEntry } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { DK64_BOSSES, DK64_ENEMIES, DK64_PEOPLE, type Dk64StoryStage } from './manual-text.js';
import { DK64_STORY_ORDER, DK64_STORY_SECTION_ID, storyEntryId } from './manual.js';
import { dk64Pack } from './pack.js';
import { BOSS_KONGS } from './levels.js';
import { fileFlagBit, KONGS, SAVE_ITEMS } from './save.js';

const cat = dk64Pack.catalogue;
const section = (id: string) => {
    const s = cat.reference.find(x => x.id === id);
    if (!s) throw new Error(`no Ref section ${id}`);
    return s;
};
const entry = (sectionId: string, id: string) => {
    const e = section(sectionId).entries.find(x => x.id === id);
    if (!e) throw new Error(`no Ref entry ${sectionId}/${id}`);
    return e;
};
const story = () => section(DK64_STORY_SECTION_ID).entries;
const part = (stage: Dk64StoryStage) => entry(DK64_STORY_SECTION_ID, storyEntryId(stage));

const LEVELS = ['jungle-japes', 'angry-aztec', 'frantic-factory', 'gloomy-galleon', 'fungi-forest', 'crystal-caves', 'creepy-castle'] as const;
const KEYS = Array.from({ length: 8 }, (_, i) => `key-${i + 1}`);

/* the file's slot with these save items' flags set, as the source streams it (fileFlagBit) */
function slotWith(items: readonly string[]): number[] {
    const slot = Array.from({ length: 0x1ac }, () => 0);
    for (const id of items) {
        const item = SAVE_ITEMS.find(i => i.id === id);
        if (!item) throw new Error(`no save item ${id}`);
        const { index, mask } = fileFlagBit(item.flag);
        slot[index] = (slot[index] ?? 0) | mask;
    }
    return slot;
}

interface Save {
    /** levels with a golden banana found */
    readonly levels?: readonly string[];
    /** save items held: keys, kongs freed */
    readonly items?: readonly string[];
    readonly fairies?: number;
}

/* a file in play: every level's golden bananas counted (0 unless begun), the fairies, the slot's flags */
const save = ({ levels = [], items = [], fairies = 0 }: Save): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 1 },
    locationId: 'dk-isles',
    position: null,
    objectives: {},
    flags: {},
    inventory: [...items],
    counters: { fairies, ...Object.fromEntries(LEVELS.map(l => [`gb-${l}`, levels.includes(l) ? 1 : 0])) },
    flagSets: { file: slotWith(items) },
});
/* the main menu: no file, so no slot and no counts */
const UNREAD: GameState = { phase: 'menu', provenance: { source: 'ram', asOf: 1 }, locationId: 'main-menu', position: null, objectives: {}, flags: {} };
const FRESH = save({});

const reveal = (e: ReferenceEntry, s: GameState) => (e.revealWhen ? evaluate(e.revealWhen, s, createEvaluationContext(cat, s)) : 'met');
const views = (e: ReferenceEntry, s: GameState) => {
    const ctx = createEvaluationContext(cat, s);
    return (['found', 'left', 'all'] as const).map(level =>
        spoilerView(level, { found: referenceFound(e, s, ctx), safe: e.revealWhen ? evaluate(e.revealWhen, s, ctx) : undefined, kind: 'title' }),
    );
};

const MANUAL_SECTIONS = ['backstory', DK64_STORY_SECTION_ID, 'people', 'how_to_play', 'bosses', 'enemies'];
const manual = () => cat.reference.filter(s => MANUAL_SECTIONS.includes(s.id));
const texts = (e: ReferenceEntry) => [e.title, e.summary ?? '', e.where ?? '', ...(e.notes ?? []), ...(e.rows ?? []).flatMap(r => [r.label, r.detail])];

describe("DK64-01: Ref reads like the game's manual", () => {
    it('DK64-01: follows the Levels list in a manual’s order', () => expect(cat.reference.map(s => s.id)).toEqual(['levels', ...MANUAL_SECTIONS]));

    it('DK64-01: leaves no TODO in any entry', () =>
        expect(manual().flatMap(s => [s.title, s.intro ?? '', ...s.entries.flatMap(texts)]).filter(t => /TODO/.test(t))).toEqual([]));

    it('DK64-01: gives every person, boss and enemy a Where line and a one-line summary that doesn’t repeat its title', () => {
        for (const e of [...section('people').entries, ...section('bosses').entries, ...section('enemies').entries]) {
            expect(e.where, e.id).toBeTruthy();
            expect(e.summary, e.id).toMatch(/^[^\n]{1,80}$/);
            const words = e.title.toLowerCase().split(/[^\p{L}']+/u).filter(Boolean);
            for (let i = 0; i + 3 <= words.length; i++) expect(e.summary?.toLowerCase(), e.id).not.toContain(words.slice(i, i + 3).join(' '));
        }
    });
});

describe('DK64-02: the story so far opens level by level', () => {
    it('DK64-02: tells DK Isles, the seven levels, Hideout Helm, then the last battle', () => {
        expect(DK64_STORY_ORDER).toEqual(['dk-isles', ...LEVELS, 'hideout-helm', 'last-battle']);
        expect(story().map(e => e.id)).toEqual(DK64_STORY_ORDER.map(storyEntryId));
    });

    it('DK64-02: on a fresh file, draws DK Isles at every level and the rest as "?" at level 2, at level 1 not at all', () => {
        expect(views(part('dk-isles'), FRESH)).toEqual(['shown', 'shown', 'shown']);
        for (const e of story().slice(1)) expect(views(e, FRESH), e.id).toEqual(['withheld', 'masked', 'shown']);
    });

    it.each(LEVELS.map((l, i) => [l, i] as const))('DK64-02: with a golden banana in %s, its part opens and the next stays back', (level, i) => {
        const s = save({ levels: LEVELS.slice(0, i + 1) });
        expect(reveal(part(level), s)).toBe('met');
        expect(reveal(part(DK64_STORY_ORDER[i + 2] ?? 'last-battle'), s)).toBe('unmet');
    });

    it('DK64-02: a level begun out of order opens its own part only', () => {
        const s = save({ levels: ['fungi-forest'] });
        expect(story().filter(e => reveal(e, s) === 'met').map(e => e.id)).toEqual(['story_dk-isles', 'story_fungi-forest']);
    });

    it('DK64-02: tells Hideout Helm once the seventh key is won, as its Levels entry shows', () => {
        expect(reveal(part('hideout-helm'), save({ items: KEYS.slice(0, 7) }))).toBe('met');
        expect(reveal(part('hideout-helm'), save({ levels: LEVELS, items: KEYS.slice(0, 6) }))).toBe('unmet');
        expect(part('hideout-helm').revealWhen).toEqual(entry('levels', 'hideout-helm').revealWhen);
    });

    it('DK64-02: tells the last battle only with all eight keys and every level begun, never on the eighth key alone', () => {
        const last = part('last-battle');
        expect(reveal(last, save({ levels: LEVELS, items: KEYS }))).toBe('met');
        expect(reveal(last, save({ items: KEYS }))).toBe('unmet');
        expect(reveal(last, save({ levels: LEVELS, items: ['key-8'] }))).toBe('unmet');
        expect(reveal(last, save({ levels: LEVELS, items: KEYS.slice(0, 7) }))).toBe('unmet');
        expect(reveal(last, save({ levels: LEVELS.slice(1), items: KEYS }))).toBe('unmet');
    });

    it('DK64-02: holds every later part back while no file is chosen', () => {
        for (const e of story().slice(1)) {
            expect(reveal(e, UNREAD), e.id).toBe('unknown');
            expect(views(e, UNREAD), e.id).toEqual(['withheld', 'masked', 'shown']);
        }
    });
});

describe('DK64-03: characters, bosses and enemies are named once met', () => {
    /* pinned as literals, not through the lookup manual.ts makes */
    it('DK64-03: names the booklet’s cast from the start, each kong once freed and the rest where first met', () =>
        expect(Object.fromEntries(DK64_PEOPLE.map(p => [p.id, p.metIn]))).toEqual({
            'donkey-kong': 'start',
            cranky: 'start',
            funky: 'start',
            candy: 'start',
            wrinkly: 'start',
            snide: 'start',
            'troff-n-scoff': 'start',
            'k-lumsy': 'start',
            'k-rool': 'start',
            diddy: 'freed-diddy',
            lanky: 'freed-lanky',
            tiny: 'freed-tiny',
            chunky: 'freed-chunky',
            rambi: 'jungle-japes',
            enguarde: 'gloomy-galleon',
            'fairy-princess': 'first-fairy',
        }));

    it.each([
        ['diddy', 'jungle-japes'],
        ['lanky', 'angry-aztec'],
        ['tiny', 'angry-aztec'],
        ['chunky', 'frantic-factory'],
    ] as const)('DK64-03: %s opens once freed with their cage’s level begun, never on the flag or the level alone', (kong, cage) => {
        const e = entry('people', `person_${kong}`);
        expect(reveal(e, save({ levels: [cage], items: [`kong-${kong}`] }))).toBe('met');
        expect(reveal(e, save({ items: [`kong-${kong}`] }))).toBe('unmet');
        expect(reveal(e, save({ levels: [cage] }))).toBe('unmet');
        expect(reveal(e, UNREAD)).toBe('unknown');
        /* the kong's kit in How to Play opens with them, and ticks as their freed slot */
        const kit = entry('how_to_play', `how_kong_${kong}`);
        expect(kit.revealWhen).toEqual(e.revealWhen);
        expect(kit.item).toBe(`kong-${kong}`);
    });

    it('DK64-03: names the Banana Fairy Princess once a fairy is photographed', () => {
        const e = entry('people', 'person_fairy-princess');
        expect(reveal(e, save({ fairies: 1 }))).toBe('met');
        expect(reveal(e, FRESH)).toBe('unmet');
        expect(entry('how_to_play', 'how_camera').revealWhen).toEqual(e.revealWhen);
    });

    it('DK64-03: tells each boss once its level opens, and the last fight with the last battle', () => {
        expect(Object.fromEntries(DK64_BOSSES.map(b => [b.id, b.metIn]))).toEqual({
            'army-dillo': 'jungle-japes',
            dogadon: 'angry-aztec',
            'mad-jack': 'frantic-factory',
            puftoss: 'gloomy-galleon',
            'dogadon-again': 'fungi-forest',
            'army-dillo-again': 'crystal-caves',
            'king-kut-out': 'creepy-castle',
            'k-rool-ring': 'last-battle',
        });
    });

    it('DK64-03: names the kong each boss door takes, as the Levels list does (gWorldRequiredKongs, checked against the ROM)', () => {
        const levelBosses = ['army-dillo', 'dogadon', 'mad-jack', 'puftoss', 'dogadon-again', 'army-dillo-again', 'king-kut-out'];
        levelBosses.forEach((id, world) => {
            const kong = KONGS[BOSS_KONGS[world] ?? -1];
            if (!kong) throw new Error(`no boss kong for world ${world}`);
            expect(entry('bosses', `boss_${id}`).where, id).toContain(kong.name);
        });
    });

    it.each([...DK64_BOSSES.map(b => ['boss', b] as const), ...DK64_ENEMIES.map(e => ['enemy', e] as const), ...DK64_PEOPLE.map(p => ['person', p] as const)])(
        'DK64-03: a %s met in a part of the story opens with that part',
        (prefix, p) => {
            const e = entry(prefix === 'boss' ? 'bosses' : prefix === 'enemy' ? 'enemies' : 'people', `${prefix}_${p.id}`);
            if (p.metIn === 'start') expect(e.revealWhen).toBeUndefined();
            else if ((DK64_STORY_ORDER as readonly string[]).includes(p.metIn)) expect(e.revealWhen).toEqual(entry(DK64_STORY_SECTION_ID, `story_${p.metIn}`).revealWhen);
            if (p.metIn !== 'start') expect(views(e, FRESH), e.id).toEqual(['withheld', 'masked', 'shown']);
        },
    );
});

describe('DK64-04: How to Play', () => {
    it('DK64-04: shows the controller, the moves every kong has, the shops and what to collect from the start, and Donkey Kong’s kit', () => {
        const always = section('how_to_play').entries.filter(e => e.revealWhen === undefined);
        expect(always.map(e => e.id)).toEqual(['how_controls', 'how_moves', 'how_tag', 'how_potions', 'how_shooters', 'how_instruments', 'how_collect', 'how_getting-around', 'how_kong_dk']);
    });
});

/*
 * A playthrough, a step at a time (each the last plus one banana, kong, key or fairy): which part
 * each step opens, the step each person is first named at, and at every step no shown entry
 * naming anyone whose own entry is still held back.
 */
const STEPS: ReadonlyArray<{ readonly id: string; readonly add: Save }> = [
    { id: 'new-file', add: {} },
    { id: 'japes-banana', add: { levels: ['jungle-japes'] } },
    { id: 'diddy-freed', add: { items: ['kong-diddy'] } },
    { id: 'key-1', add: { items: ['key-1'] } },
    { id: 'aztec-banana', add: { levels: ['angry-aztec'] } },
    { id: 'lanky-freed', add: { items: ['kong-lanky'] } },
    { id: 'tiny-freed', add: { items: ['kong-tiny'] } },
    { id: 'first-fairy', add: { fairies: 1 } },
    { id: 'key-2', add: { items: ['key-2'] } },
    { id: 'factory-banana', add: { levels: ['frantic-factory'] } },
    { id: 'chunky-freed', add: { items: ['kong-chunky'] } },
    { id: 'key-3', add: { items: ['key-3'] } },
    { id: 'galleon-banana', add: { levels: ['gloomy-galleon'] } },
    { id: 'key-4', add: { items: ['key-4'] } },
    { id: 'fungi-banana', add: { levels: ['fungi-forest'] } },
    { id: 'key-5', add: { items: ['key-5'] } },
    { id: 'caves-banana', add: { levels: ['crystal-caves'] } },
    { id: 'key-6', add: { items: ['key-6'] } },
    { id: 'castle-banana', add: { levels: ['creepy-castle'] } },
    { id: 'key-7', add: { items: ['key-7'] } },
    { id: 'key-8', add: { items: ['key-8'] } },
];
const PLAYTHROUGH: ReadonlyArray<{ readonly id: string; readonly state: GameState }> = STEPS.reduce<Array<{ id: string; state: GameState; acc: Required<Save> }>>((out, step) => {
    const prev = out.at(-1)?.acc ?? { levels: [], items: [], fairies: 0 };
    const acc = { levels: [...prev.levels, ...(step.add.levels ?? [])], items: [...prev.items, ...(step.add.items ?? [])], fairies: step.add.fairies ?? prev.fairies };
    return [...out, { id: step.id, state: save(acc), acc }];
}, []);
const shownAt = (s: GameState) => manual().flatMap(sec => sec.entries.filter(e => reveal(e, s) === 'met'));
const firstStep = (id: string) => PLAYTHROUGH.find(p => shownAt(p.state).some(e => e.id === id))?.id;

/* what the pack draws at every level anyway: a name there is no secret (the Kongs freed grid's
 * "Diddy Kong freed", the counters' "Banana fairies", the always-drawn missions' titles) */
const drawnAnyway = [
    ...cat.items.map(i => i.label),
    ...cat.counters.map(c => c.label),
    ...cat.missions.filter(m => m.revealWhen === undefined).map(m => m.title),
    ...cat.missions.flatMap(m => (m.section ? [m.section] : [])),
];
const wordIn = (name: string) => new RegExp(`(?<![\\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'iu');
const shortName = (e: ReferenceEntry) => e.title.split(',')[0]?.trim() ?? e.title;
const gatedEntries = () => manual().flatMap(s => s.entries.filter(e => e.revealWhen !== undefined));
/* a gated person, boss or enemy, and the levels, by the names text would use */
/* the levels' names are checked whatever the item labels say: the pack holds each level's
 * mission, layout and Ref entry back so that none gives the others away (levels.ts) */
const gatedLevels = (s?: GameState) =>
    cat.missions.filter(m => m.revealWhen !== undefined && (s === undefined || evaluate(m.revealWhen, s, createEvaluationContext(cat, s)) !== 'met')).map(m => m.title);
const gatedNames = () => [
    ...new Set([
        ...gatedEntries()
            .filter(e => /^(person|boss|enemy)_/.test(e.id))
            .map(shortName)
            .filter(n => !drawnAnyway.some(t => wordIn(n).test(t))),
        ...gatedLevels(),
    ]),
];
/* the end: how the island is saved */
const TWISTS = ['boxing', 'boot', 'shut down', 'shuts down'];
/* how K. Rool is beaten: told nowhere, the last battle's own part included (it opens before the fight) */
const ENDING = ['boxing', 'boot', 'knock', 'knocks', 'knocked', 'defeated'];
/* names a held-back entry also goes by, beside its title */
const ALIASES: Readonly<Record<string, readonly string[]>> = { 'person_fairy-princess': ['Princess'] };

describe('DK64-05: no text gives away what is still held back', () => {
    it('DK64-05: the names checked include the gated people’s, bosses’ and levels’ own, and skip what is drawn anyway', () => {
        expect(gatedNames()).toEqual(expect.arrayContaining(['Rambi', 'Enguarde', 'Dogadon', 'Mad Jack', 'Puftoss', 'King Kut Out', 'Angry Aztec', 'Hideout Helm']));
        for (const drawn of ['Diddy Kong', 'Lanky Kong', 'Tiny Kong', 'Chunky Kong', 'Jungle Japes']) expect(gatedNames()).not.toContain(drawn);
    });

    it.each(['Rambi', 'Dogadon', 'Angry Aztec', 'Hideout Helm', ...TWISTS])('DK64-05: no always-shown entry names “%s”', name => {
        for (const s of manual()) {
            expect(s.intro ?? '', s.id).not.toMatch(wordIn(name));
            for (const e of s.entries.filter(x => x.revealWhen === undefined)) for (const t of texts(e)) expect(t, e.id).not.toMatch(wordIn(name));
        }
    });

    it('DK64-05: no always-shown entry names any gated name', () => {
        const always = manual().flatMap(s => s.entries.filter(e => e.revealWhen === undefined));
        for (const n of gatedNames()) for (const e of always) for (const t of texts(e)) expect(t, `${e.id} names ${n}`).not.toMatch(wordIn(n));
    });

    it.each(ENDING)('DK64-05: no entry, gated or not, tells the end with “%s”', word => {
        for (const s of manual()) for (const e of s.entries) for (const t of texts(e)) expect(t, e.id).not.toMatch(wordIn(word));
    });

    it('DK64-05: no section title or intro names any gated name, drawn as they are at every level', () => {
        for (const s of manual()) for (const n of [...gatedNames(), 'Princess']) for (const t of [s.title, s.intro ?? '']) expect(t, `${s.id} names ${n}`).not.toMatch(wordIn(n));
    });

    it('DK64-05: spoilerProblems finds nothing', () => expect(spoilerProblems(cat)).toEqual([]));

    it('DK64-05: a playthrough opens each part at its own step', () =>
        expect(Object.fromEntries(DK64_STORY_ORDER.map(stage => [stage, firstStep(storyEntryId(stage))]))).toEqual({
            'dk-isles': 'new-file',
            'jungle-japes': 'japes-banana',
            'angry-aztec': 'aztec-banana',
            'frantic-factory': 'factory-banana',
            'gloomy-galleon': 'galleon-banana',
            'fungi-forest': 'fungi-banana',
            'crystal-caves': 'caves-banana',
            'creepy-castle': 'castle-banana',
            'hideout-helm': 'key-7',
            'last-battle': 'key-8',
        }));

    it('DK64-05: a playthrough names each kong, animal friend and the Princess at their own step', () =>
        expect(Object.fromEntries(['diddy', 'lanky', 'tiny', 'chunky', 'rambi', 'enguarde', 'fairy-princess'].map(id => [id, firstStep(`person_${id}`)]))).toEqual({
            diddy: 'diddy-freed',
            lanky: 'lanky-freed',
            tiny: 'tiny-freed',
            chunky: 'chunky-freed',
            rambi: 'japes-banana',
            enguarde: 'galleon-banana',
            'fairy-princess': 'first-fairy',
        }));

    it.each(PLAYTHROUGH.map(p => [p.id, p.state] as const))('DK64-05: at %s, no shown entry names anyone or any level still held back', (_, s) => {
        const shown = shownAt(s);
        const shownIds = new Set(shown.map(e => e.id));
        const heldNames = gatedEntries()
            .filter(e => /^(person|boss|enemy)_/.test(e.id) && !shownIds.has(e.id))
            .flatMap(e => [shortName(e), ...(ALIASES[e.id] ?? [])]);
        const names = [...new Set([...heldNames.filter(n => !drawnAnyway.some(t => wordIn(n).test(t))), ...gatedLevels(s)])];
        for (const n of names) for (const e of shown) for (const t of texts(e)) expect(t, `${e.id} names ${n}`).not.toMatch(wordIn(n));
        /* a name stays named once it is */
        const at = PLAYTHROUGH.findIndex(p => p.state === s);
        const before = at > 0 ? PLAYTHROUGH[at - 1]?.state : undefined;
        if (before) for (const e of shownAt(before)) expect(shownIds.has(e.id), e.id).toBe(true);
    });
});
