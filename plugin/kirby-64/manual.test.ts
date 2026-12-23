import { createEvaluationContext, evaluate, referenceFound, spoilerProblems, spoilerView, type GameState, type ReferenceEntry } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { K64_BOSSES, K64_ENEMIES, K64_PEOPLE, type K64StoryStage } from './manual-text.js';
import { K64_STORY_ORDER, K64_STORY_SECTION_ID, storyEntryId } from './manual.js';
import { BASES } from './abilities.js';
import { kirby64Pack } from './pack.js';
import { kirby64State, STATE, type Kirby64Raw } from './source.js';

const cat = kirby64Pack.catalogue;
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
const story = () => section(K64_STORY_SECTION_ID).entries;
const part = (stage: K64StoryStage) => entry(K64_STORY_SECTION_ID, storyEntryId(stage));

/*
 * The file's shard bytes, as the source streams them (D_800D6BC8: byte world * 4 + level, bit n a
 * shard), keyed here by byte: a save is decoded through kirby64State, as the live pack reads it.
 */
type Shards = Readonly<Record<number, number>>;
const RAW: Kirby64Raw = { state: STATE.WORLD_MAP, world: 0, level: 0, lives: 3, hp: 6, stars: 0, percent: 0, shards: Array.from({ length: 24 }, () => 0), bosses: [0, 0, 0, 0, 0, 0], ability: 0 };
const save = (shards: Shards): GameState => kirby64State({ ...RAW, shards: RAW.shards.map((b, i) => shards[i] ?? b) }, 1);
/* the file select: no file, so no shard bits and no counts */
const UNREAD = kirby64State({ ...RAW, state: STATE.FILE_SELECT }, 1);
const FRESH = save({});
/* every shard of every planet's stages: bytes 0-2 Pop Star (3 is its boss's), four a planet for Rock to Shiver Star, three (20-22) for Ripple Star */
const ALL: Shards = Object.fromEntries([0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22].map(b => [b, 0b111]));

const reveal = (e: ReferenceEntry, s: GameState) => (e.revealWhen ? evaluate(e.revealWhen, s, createEvaluationContext(cat, s)) : 'met');
const views = (e: ReferenceEntry, s: GameState) => {
    const ctx = createEvaluationContext(cat, s);
    return (['found', 'left', 'all'] as const).map(level =>
        spoilerView(level, { found: referenceFound(e, s, ctx), safe: e.revealWhen ? evaluate(e.revealWhen, s, ctx) : undefined, kind: 'title' }),
    );
};

const MANUAL_SECTIONS = ['backstory', K64_STORY_SECTION_ID, 'people', 'how_to_play', 'bosses', 'enemies'];
const manual = () => cat.reference.filter(s => MANUAL_SECTIONS.includes(s.id));
const texts = (e: ReferenceEntry) => [e.title, e.summary ?? '', e.where ?? '', ...(e.notes ?? []), ...(e.rows ?? []).flatMap(r => [r.label, r.detail])];

describe("K64-01: Ref reads like the game's manual", () => {
    it('K64-01: follows the Power Combos and Worlds in a manual’s order', () => expect(cat.reference.map(s => s.id)).toEqual(['combos', 'worlds', ...MANUAL_SECTIONS]));

    it('K64-01: leaves no TODO in any entry', () =>
        expect(manual().flatMap(s => [s.title, s.intro ?? '', ...s.entries.flatMap(texts)]).filter(t => /TODO/.test(t))).toEqual([]));

    it('K64-01: gives every person, boss and enemy a Where line and a one-line summary that doesn’t repeat its title', () => {
        for (const e of [...section('people').entries, ...section('bosses').entries, ...section('enemies').entries]) {
            expect(e.where, e.id).toBeTruthy();
            expect(e.summary, e.id).toMatch(/^[^\n]{1,80}$/);
            /* titles are one or two words: no word of four letters or more comes back in the summary */
            for (const w of e.title.toLowerCase().split(/[^\p{L}\p{N}²'-]+/u).filter(x => x.length > 3)) expect(e.summary?.toLowerCase(), e.id).not.toMatch(wordIn(w));
        }
    });
});

/* the planets after Pop Star, with a shard byte of their first stage */
const PLANETS = [
    ['rock-star', 4],
    ['aqua-star', 8],
    ['neo-star', 12],
    ['shiver-star', 16],
    ['ripple-star', 20],
] as const;

describe('K64-02: the story so far opens planet by planet', () => {
    it('K64-02: tells Pop Star, the five planets after it, then Dark Star', () => {
        expect(K64_STORY_ORDER).toEqual(['pop-star', 'rock-star', 'aqua-star', 'neo-star', 'shiver-star', 'ripple-star', 'dark-star']);
        expect(story().map(e => e.id)).toEqual(K64_STORY_ORDER.map(storyEntryId));
    });

    it('K64-02: on a fresh file, draws Pop Star at every level and the rest as "?" at level 2, at level 1 not at all', () => {
        expect(views(part('pop-star'), FRESH)).toEqual(['shown', 'shown', 'shown']);
        for (const e of story().slice(1)) expect(views(e, FRESH), e.id).toEqual(['withheld', 'masked', 'shown']);
    });

    it.each(PLANETS.map(([p, byte], i) => [p, byte, i] as const))('K64-02: with a shard on %s, its part opens and the next stays back', (planet, byte, i) => {
        const s = save({ [byte]: 0b001 });
        expect(reveal(part(planet), s)).toBe('met');
        expect(reveal(part(K64_STORY_ORDER[i + 2] ?? 'dark-star'), s)).toBe('unmet');
        /* a shard on Pop Star alone opens none of them */
        expect(reveal(part(planet), save({ 0: 0b111, 1: 0b111, 2: 0b111 }))).toBe('unmet');
    });

    it('K64-02: a shard on a later planet opens every planet before it: the planets open one after another', () =>
        expect(story().filter(e => reveal(e, save({ 16: 0b010 })) === 'met').map(e => e.id)).toEqual([
            'story_pop-star',
            'story_rock-star',
            'story_aqua-star',
            'story_neo-star',
            'story_shiver-star',
        ]));

    it('K64-02: tells Dark Star only with every Crystal Shard, never with one short', () => {
        expect(reveal(part('dark-star'), save(ALL))).toBe('met');
        expect(reveal(part('dark-star'), save({ ...ALL, 22: 0b011 }))).toBe('unmet');
        expect(reveal(part('dark-star'), save({ ...ALL, 0: 0b110 }))).toBe('unmet');
    });

    it('K64-02: holds every later part back while no file is chosen', () => {
        for (const e of story().slice(1)) {
            expect(reveal(e, UNREAD), e.id).toBe('unknown');
            expect(views(e, UNREAD), e.id).toEqual(['withheld', 'masked', 'shown']);
        }
    });
});

/* each friend's Pop Star stage byte, their shard that byte's bit 2 (save indexes 2, 5 and 8), and
 * the next stage's byte (byte 3 is Pop Star's boss, which holds none: Rock Star 1's is 4) */
const FRIENDS = [
    ['waddle-dee', 0, 1],
    ['adeleine', 1, 2],
    ['king-dedede', 2, 4],
] as const;

describe('K64-03: characters, bosses and enemies are named once met', () => {
    /* pinned as literals, not through the lookup manual.ts makes */
    it('K64-03: names Kirby, Ribbon and Dark Matter from the start, and each friend once freed', () =>
        expect(Object.fromEntries(K64_PEOPLE.map(p => [p.id, p.metIn]))).toEqual({
            kirby: 'start',
            ribbon: 'start',
            'dark-matter': 'start',
            'waddle-dee': 'freed-waddle-dee',
            adeleine: 'freed-adeleine',
            'king-dedede': 'freed-king-dedede',
        }));

    it.each(FRIENDS)('K64-03: %s opens on their own shard, or a shard in a later stage, never on the stage’s other shards', (friend, byte, next) => {
        const e = entry('people', `person_${friend}`);
        expect(reveal(e, save({ [byte]: 0b100 }))).toBe('met');
        expect(reveal(e, save({ [next]: 0b001 }))).toBe('met');
        expect(reveal(e, save({ [byte]: 0b011 }))).toBe('unmet');
        expect(reveal(e, FRESH)).toBe('unmet');
        expect(reveal(e, UNREAD)).toBe('unknown');
    });

    it('K64-03: tells each boss once its planet opens, and the true final boss only with every shard', () =>
        expect(Object.fromEntries(K64_BOSSES.map(b => [b.id, b.metIn]))).toEqual({
            'whispy-woods': 'pop-star',
            pix: 'rock-star',
            acro: 'aqua-star',
            magman: 'neo-star',
            'hr-h': 'shiver-star',
            'miracle-matter': 'ripple-star',
            'zero-two': 'dark-star',
        }));

    it('K64-03: names each enemy once the planet it is first met on opens', () =>
        expect(Object.fromEntries(K64_ENEMIES.map(e => [e.id, e.metIn]))).toEqual({
            bouncy: 'pop-star',
            kacti: 'rock-star',
            kany: 'aqua-star',
            kapar: 'aqua-star',
            blowfish: 'aqua-star',
            galbo: 'neo-star',
        }));

    it('K64-03: every boss and enemy’s Where line starts with the planet it opens with', () => {
        const planet: Readonly<Record<string, string>> = { 'pop-star': 'Pop Star', 'rock-star': 'Rock Star', 'aqua-star': 'Aqua Star', 'neo-star': 'Neo Star', 'shiver-star': 'Shiver Star', 'ripple-star': 'Ripple Star', 'dark-star': 'Dark Star' };
        for (const p of [...K64_BOSSES, ...K64_ENEMIES]) expect(p.where.startsWith(planet[p.metIn] ?? '?'), p.id).toBe(true);
    });

    it.each([...K64_BOSSES.map(b => ['boss', b] as const), ...K64_ENEMIES.map(e => ['enemy', e] as const), ...K64_PEOPLE.map(p => ['person', p] as const)])(
        'K64-03: a %s met in a part of the story opens with that part',
        (prefix, p) => {
            const e = entry(prefix === 'boss' ? 'bosses' : prefix === 'enemy' ? 'enemies' : 'people', `${prefix}_${p.id}`);
            if (p.metIn === 'start' || p.metIn === 'pop-star') expect(e.revealWhen).toBeUndefined();
            else if ((K64_STORY_ORDER as readonly string[]).includes(p.metIn)) expect(e.revealWhen).toEqual(entry(K64_STORY_SECTION_ID, `story_${p.metIn}`).revealWhen);
            if (p.metIn !== 'start' && p.metIn !== 'pop-star') expect(views(e, FRESH), e.id).toEqual(['withheld', 'masked', 'shown']);
        },
    );
});

describe('K64-04: How to Play', () => {
    it('K64-04: shows the controller, copy abilities, how to make a Power Combo, the shards and what to pick up, from the start', () =>
        expect(section('how_to_play').entries.map(e => [e.id, e.revealWhen])).toEqual([
            ['how_controls', undefined],
            ['how_copy', undefined],
            ['how_combos', undefined],
            ['how_shards', undefined],
            ['how_pickups', undefined],
        ]));

    it('K64-04: names each base ability as the pack’s ability grid does, and doesn’t repeat the 28 combos the Power Combos section lists', () => {
        const copy = entry('how_to_play', 'how_copy');
        expect(BASES).toHaveLength(7);
        for (const base of BASES) expect(texts(copy).join(' '), base).toMatch(wordIn(base));
        /* the combos are the Power Combos section's: this entry says how to make one, naming no power */
        const combos = texts(entry('how_to_play', 'how_combos')).join(' ');
        for (const base of BASES) expect(combos, base).not.toMatch(wordIn(base));
    });
});

/*
 * A playthrough, a step at a time (each the last plus one shard): which part each step opens, the
 * step each person is first named at, and at every step no shown entry naming anyone whose own
 * entry is still held back. Stages and planets open in one order only, so one playthrough covers
 * them.
 */
const STEPS: ReadonlyArray<{ readonly id: string; readonly byte: number; readonly bit: number }> = [
    { id: 'new-file', byte: -2, bit: 0 },
    { id: 'pop-star-1-shard', byte: 0, bit: 0 },
    { id: 'waddle-dee-shard', byte: 0, bit: 2 },
    { id: 'pop-star-2-shard', byte: 1, bit: 0 },
    { id: 'adeleine-shard', byte: 1, bit: 2 },
    { id: 'dedede-shard', byte: 2, bit: 2 },
    { id: 'rock-star-shard', byte: 4, bit: 0 },
    { id: 'aqua-star-shard', byte: 8, bit: 0 },
    { id: 'neo-star-shard', byte: 12, bit: 0 },
    { id: 'shiver-star-shard', byte: 16, bit: 0 },
    { id: 'ripple-star-shard', byte: 20, bit: 0 },
    { id: 'all-but-one', byte: -1, bit: 0 },
    { id: 'last-shard', byte: 22, bit: 2 },
];
const PLAYTHROUGH: ReadonlyArray<{ readonly id: string; readonly state: GameState }> = STEPS.reduce<Array<{ id: string; state: GameState; acc: Record<number, number> }>>(
    (out, step) => {
        const prev = out.at(-1)?.acc ?? {};
        const acc: Record<number, number> =
            step.byte === -2 ? {} : step.byte < 0 ? { ...ALL, 22: 0b011 } : { ...prev, [step.byte]: (prev[step.byte] ?? 0) | (1 << step.bit) };
        return [...out, { id: step.id, state: save(acc), acc }];
    },
    [],
);
const shownAt = (s: GameState) => manual().flatMap(sec => sec.entries.filter(e => reveal(e, s) === 'met'));
const firstStep = (id: string) => PLAYTHROUGH.find(p => shownAt(p.state).some(e => e.id === id))?.id;

/* what the pack draws at every level anyway: a name there is no secret (the planets' missions and
 * shard counters, the Worlds list, the ability grids) */
const drawnAnyway = [
    ...cat.items.map(i => i.label),
    ...cat.counters.map(c => c.label),
    ...cat.missions.filter(m => m.revealWhen === undefined).map(m => m.title),
    ...cat.missions.flatMap(m => (m.section ? [m.section] : [])),
];
const wordIn = (name: string) => new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu');
const shortName = (e: ReferenceEntry) => e.title.split(',')[0]?.trim() ?? e.title;
const gatedEntries = () => manual().flatMap(s => s.entries.filter(e => e.revealWhen !== undefined));
/* names a held-back entry also goes by, beside its title: the bare name of a titled person, the
 * robot's second form, and the true final boss read aloud */
const ALIASES: Readonly<Record<string, readonly string[]>> = {
    'person_king-dedede': ['Dedede'],
    'boss_hr-h': ['HR-E'],
    'boss_zero-two': ['Zero Two'],
};
const gatedNames = () => [
    ...new Set(
        gatedEntries()
            .filter(e => /^(person|boss|enemy)_/.test(e.id))
            .flatMap(e => [shortName(e), ...(ALIASES[e.id] ?? [])])
            .filter(n => !drawnAnyway.some(t => wordIn(n).test(t))),
    ),
];
/* how it ends, and the Queen's part in it: told nowhere, Dark Star's own part included (it opens before the last fight) */
const ENDING = ['defeated', 'defeats', 'destroyed', 'beat', 'beats', 'saves', 'restored', 'whole again', 'medal', 'medals', 'ending', 'Queen', 'possessed'];

describe('K64-05: no text gives away what is still held back', () => {
    it('K64-05: the names checked are the gated people’s and bosses’ own, with their bare names, and skip what is drawn anyway', () => {
        expect(gatedNames()).toEqual(
            expect.arrayContaining(['Waddle Dee', 'Adeleine', 'King Dedede', 'Dedede', 'Pix', 'Acro', 'Magman', 'HR-H', 'HR-E', 'Miracle Matter', '0²', 'Zero Two', 'Kacti', 'Kany', 'Kapar', 'Blowfish', 'Galbo']),
        );
        /* no gated name is skipped as drawn anyway: the pack draws none of them at every level */
        const skipped = gatedEntries()
            .filter(e => /^(person|boss|enemy)_/.test(e.id))
            .flatMap(e => [shortName(e), ...(ALIASES[e.id] ?? [])])
            .filter(n => drawnAnyway.some(t => wordIn(n).test(t)));
        expect(skipped).toEqual([]);
        expect(drawnAnyway).toEqual(expect.arrayContaining(['Rock Star shards', 'Ripple Star', 'Burning']));
    });

    it('K64-05: every gated person and boss has its bare name in the check (the aliases name entries that exist)', () => {
        const ids = gatedEntries().map(e => e.id);
        for (const id of Object.keys(ALIASES)) expect(ids, id).toContain(id);
        /* a gated title of two words or more has its bare name listed, or is on this list of names never shortened */
        const NO_BARE_NAME = ['person_waddle-dee', 'boss_miracle-matter'];
        const multiWord = gatedEntries().filter(e => /^(person|boss|enemy)_/.test(e.id) && shortName(e).split(' ').length > 1).map(e => e.id);
        expect(multiWord.filter(id => !(id in ALIASES) && !NO_BARE_NAME.includes(id))).toEqual([]);
    });

    it('K64-05: no always-shown entry names any gated name', () => {
        const always = manual().flatMap(s => s.entries.filter(e => e.revealWhen === undefined));
        for (const n of gatedNames()) for (const e of always) for (const t of texts(e)) expect(t, `${e.id} names ${n}`).not.toMatch(wordIn(n));
    });

    it.each(ENDING)('K64-05: no entry, gated or not, tells the end with “%s”', word => {
        for (const s of manual()) for (const e of s.entries) for (const t of texts(e)) expect(t, e.id).not.toMatch(wordIn(word));
    });

    it('K64-05: no section title or intro names any gated name, drawn as they are at every level', () => {
        for (const s of manual()) for (const n of gatedNames()) for (const t of [s.title, s.intro ?? '']) expect(t, `${s.id} names ${n}`).not.toMatch(wordIn(n));
    });

    it('K64-05: spoilerProblems finds nothing', () => expect(spoilerProblems(cat)).toEqual([]));

    it('K64-05: a playthrough opens each part at its own step', () =>
        expect(Object.fromEntries(K64_STORY_ORDER.map(stage => [stage, firstStep(storyEntryId(stage))]))).toEqual({
            'pop-star': 'new-file',
            'rock-star': 'rock-star-shard',
            'aqua-star': 'aqua-star-shard',
            'neo-star': 'neo-star-shard',
            'shiver-star': 'shiver-star-shard',
            'ripple-star': 'ripple-star-shard',
            'dark-star': 'last-shard',
        }));

    it('K64-05: a playthrough names each friend and boss at their own step', () =>
        expect(
            Object.fromEntries(
                ['person_waddle-dee', 'person_adeleine', 'person_king-dedede', 'boss_pix', 'boss_miracle-matter', 'boss_zero-two'].map(id => [id, firstStep(id)]),
            ),
        ).toEqual({
            'person_waddle-dee': 'waddle-dee-shard',
            person_adeleine: 'adeleine-shard',
            'person_king-dedede': 'dedede-shard',
            boss_pix: 'rock-star-shard',
            'boss_miracle-matter': 'ripple-star-shard',
            'boss_zero-two': 'last-shard',
        }));

    it.each(PLAYTHROUGH.map(p => [p.id, p.state] as const))('K64-05: at %s, no shown entry names anyone still held back', (_, s) => {
        const shown = shownAt(s);
        const shownIds = new Set(shown.map(e => e.id));
        const held = gatedEntries()
            .filter(e => /^(person|boss|enemy)_/.test(e.id) && !shownIds.has(e.id))
            .flatMap(e => [shortName(e), ...(ALIASES[e.id] ?? [])])
            .filter(n => !drawnAnyway.some(t => wordIn(n).test(t)));
        for (const n of new Set(held)) for (const e of shown) for (const t of texts(e)) expect(t, `${e.id} names ${n}`).not.toMatch(wordIn(n));
        /* a name stays named once it is */
        const at = PLAYTHROUGH.findIndex(p => p.state === s);
        const before = at > 0 ? PLAYTHROUGH[at - 1]?.state : undefined;
        if (before) for (const e of shownAt(before)) expect(shownIds.has(e.id), e.id).toBe(true);
    });
});
