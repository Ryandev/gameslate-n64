import { createEvaluationContext, evaluate, referenceFound, spoilerProblems, spoilerView, type GameState, type ReferenceEntry } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { SM64_CAPS, SM64_ENEMIES, SM64_PEOPLE, type Sm64StoryStage } from './manual-text.js';
import { SM64_STORY_ORDER, SM64_STORY_SECTION_ID, storyEntryId } from './manual.js';
import { sm64Pack } from './pack.js';
import { SAVE_FLAGS } from './source.js';

const cat = sm64Pack.catalogue;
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
const story = () => section(SM64_STORY_SECTION_ID).entries;

/* a file in play with these save flags set (every other clear), this many stars saved, and these
 * caps and keys held */
const save = (set: readonly string[], stars: number, items: readonly string[] = []): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 1 },
    locationId: 'castle-inside',
    position: null,
    objectives: {},
    inventory: [...items],
    flags: Object.fromEntries([...Object.keys(SAVE_FLAGS), ...Array.from({ length: 7 }, (_, i) => `star_bbh_${i + 1}`)].map(f => [f, set.includes(f)])),
    counters: { savedStars: stars },
});
/* the title and file select: no file is chosen, so no flag, star count or item is known */
const UNREAD: GameState = { phase: 'menu', provenance: { source: 'ram', asOf: 1 }, locationId: 'menus', position: null, objectives: {}, flags: {}, counters: {} };
const FRESH = save([], 0);

const reveal = (e: ReferenceEntry, s: GameState) => (e.revealWhen ? evaluate(e.revealWhen, s, createEvaluationContext(cat, s)) : 'met');
const views = (e: ReferenceEntry, s: GameState) => {
    const ctx = createEvaluationContext(cat, s);
    return (['found', 'left', 'all'] as const).map(level =>
        spoilerView(level, { found: referenceFound(e, s, ctx), safe: e.revealWhen ? evaluate(e.revealWhen, s, ctx) : undefined, kind: 'title' }),
    );
};
const opened = (s: GameState) => story().filter(e => reveal(e, s) === 'met').map(e => e.id);

const MANUAL_SECTIONS = ['backstory', SM64_STORY_SECTION_ID, 'people', 'how_to_play', 'enemies'];
const manual = () => cat.reference.filter(s => MANUAL_SECTIONS.includes(s.id));
const texts = (e: ReferenceEntry) => [e.title, e.summary ?? '', e.where ?? '', ...(e.notes ?? []), ...(e.rows ?? []).flatMap(r => [r.label, r.detail])];

describe("SM64REF-01: Ref reads like the game's manual", () => {
    it('SM64REF-01: follows the star doors in a manual’s order', () => expect(cat.reference.map(s => s.id)).toEqual(['star-doors', ...MANUAL_SECTIONS]));

    it('SM64REF-01: leaves no TODO in any entry', () =>
        expect(manual().flatMap(s => [s.title, s.intro ?? '', ...s.entries.flatMap(texts)]).filter(t => /TODO/.test(t))).toEqual([]));

    it('SM64REF-01: gives every person, enemy and cap a Where line and a one-line summary that doesn’t repeat its title', () => {
        const titled = [...section('people').entries, ...section('enemies').entries, ...section('how_to_play').entries.filter(e => e.item !== undefined)];
        expect(titled.length).toBeGreaterThan(3);
        for (const e of titled) {
            expect(e.where, e.id).toBeTruthy();
            expect(e.summary, e.id).toMatch(/^[^\n]{1,80}$/);
            const words = e.title.toLowerCase().split(/[^\p{L}']+/u).filter(Boolean);
            for (let i = 0; i + 3 <= words.length; i++) expect(e.summary?.toLowerCase(), e.id).not.toContain(words.slice(i, i + 3).join(' '));
            /* a title of fewer than three words: its name before any description, as a whole word */
            const name = e.title.split(',')[0]?.trim() ?? e.title;
            expect(e.summary, e.id).not.toMatch(new RegExp(`(?<![\\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'iu'));
        }
    });

    it('SM64REF-01: pictures Mario with the HUD’s own head, and nobody else', () => {
        expect(entry('people', 'person_mario').icon).toBe('mario_head');
        expect([...section('people').entries, ...section('enemies').entries].filter(e => e.icon !== undefined).map(e => e.id)).toEqual(['person_mario']);
    });
});

describe('SM64REF-02: the story so far opens door by door', () => {
    it('SM64REF-02: tells the castle, then each door’s part, the haunted house, the keys’ floors and the last climb', () => {
        expect(SM64_STORY_ORDER).toEqual(['castle', 'wf', 'jrb', 'ccm', 'bitdw', 'bbh', 'basement', 'ddd', 'upstairs', 'third-floor', 'sky']);
        expect(story().map(e => e.id)).toEqual(SM64_STORY_ORDER.map(storyEntryId));
    });

    it('SM64REF-02: on a fresh file, draws the castle at every level and the rest as "?" at level 2, at level 1 not at all', () => {
        const [first, ...rest] = story();
        if (!first) throw new Error('no story');
        expect(views(first, FRESH)).toEqual(['shown', 'shown', 'shown']);
        for (const e of rest) expect(views(e, FRESH), e.id).toEqual(['withheld', 'masked', 'shown']);
    });

    /* [part, a save just past its gate, saves just short of it]: the stars each door asks are
     * written out here, not read from doors.ts */
    const GATES: ReadonlyArray<readonly [Sm64StoryStage, GameState[], GameState[]]> = [
        ['wf', [save(['wfDoorUnlocked'], 1)], [save(['wfDoorUnlocked'], 0), save([], 1)]],
        ['jrb', [save(['jrbDoorUnlocked'], 3)], [save(['jrbDoorUnlocked'], 2), save([], 3)]],
        ['ccm', [save(['ccmDoorUnlocked'], 3)], [save(['ccmDoorUnlocked'], 2), save([], 3)]],
        ['bitdw', [save(['bitdwDoorUnlocked'], 8)], [save(['bitdwDoorUnlocked'], 7), save([], 8)]],
        ['bbh', [save(['star_bbh_1'], 1), save(['star_bbh_7'], 13)], [save([], 13)]],
        ['basement', [save(['basementKey'], 8), save(['basementUnlocked'], 8)], [save(['basementKey'], 7), save(['basementUnlocked'], 7), save([], 8)]],
        ['ddd', [save(['bitfsDoorUnlocked'], 30)], [save(['bitfsDoorUnlocked'], 29), save([], 30)]],
        ['upstairs', [save(['upstairsKey'], 30), save(['upstairsUnlocked'], 30)], [save(['upstairsKey'], 29), save(['upstairsUnlocked'], 29), save([], 30)]],
        ['third-floor', [save(['fiftyStarDoor'], 50)], [save(['fiftyStarDoor'], 49), save([], 50)]],
    ];

    it.each(GATES)('SM64REF-02: %s’s part opens just past its gate, alone, and stays back just short of it', (stage, past, short) => {
        for (const s of past) expect(opened(s)).toEqual(['story_castle', storyEntryId(stage)]);
        for (const s of short) expect(opened(s)).not.toContain(storyEntryId(stage));
    });

    it('SM64REF-02: tells the last climb with 70 stars and the upstairs key, never on the stars alone', () => {
        const climb = entry(SM64_STORY_SECTION_ID, 'story_sky');
        expect(reveal(climb, save(['upstairsUnlocked'], 70))).toBe('met');
        expect(reveal(climb, save(['upstairsKey'], 70))).toBe('met');
        expect(reveal(climb, save(['upstairsUnlocked'], 69))).toBe('unmet');
        expect(reveal(climb, save([], 120))).toBe('unmet');
    });

    it('SM64REF-02: holds every later part back while no file is chosen', () => {
        for (const e of story().slice(1)) {
            expect(reveal(e, UNREAD), e.id).toBe('unknown');
            expect(views(e, UNREAD), e.id).toEqual(['withheld', 'masked', 'shown']);
        }
    });
});

describe('SM64REF-03: characters and enemies are named once their part is reached', () => {
    /* pinned as literals, not through the lookup manual.ts makes */
    const FIRST_MET: Readonly<Record<string, Sm64StoryStage>> = {
        mario: 'castle',
        princess: 'castle',
        toad: 'castle',
        bowser: 'castle',
        'lakitu-bros': 'castle',
        'bob-omb-buddy': 'castle',
        'king-bob-omb': 'castle',
        'koopa-the-quick': 'castle',
        'whomp-king': 'wf',
        unagi: 'jrb',
        penguin: 'ccm',
        snowman: 'ccm',
        'big-boo': 'bbh',
        mips: 'basement',
        dorrie: 'basement',
        wiggler: 'upstairs',
        ukiki: 'upstairs',
    };
    const ENEMY_FIRST_MET: Readonly<Record<string, Sm64StoryStage>> = {
        goomba: 'castle',
        'bob-omb': 'castle',
        'koopa-troopa': 'castle',
        'chain-chomp': 'castle',
        'piranha-plant': 'wf',
        thwomp: 'wf',
        whomp: 'wf',
        'bullet-bill': 'wf',
        spindrift: 'ccm',
        'mr-blizzard': 'ccm',
        amp: 'bitdw',
        boo: 'bbh',
        'mr-i': 'bbh',
        'mad-piano': 'bbh',
        swoop: 'basement',
        'monty-mole': 'basement',
        bully: 'basement',
        klepto: 'basement',
        sushi: 'ddd',
        'manta-ray': 'ddd',
        skeeter: 'upstairs',
        chuckya: 'upstairs',
    };

    it('SM64REF-03: meets each person in the part the sources first show them', () =>
        expect(Object.fromEntries(SM64_PEOPLE.map(p => [p.id, p.metIn]))).toEqual(FIRST_MET));

    it('SM64REF-03: meets each enemy in the part the sources first show it', () =>
        expect(Object.fromEntries(SM64_ENEMIES.map(e => [e.id, e.metIn]))).toEqual(ENEMY_FIRST_MET));

    it.each([...SM64_PEOPLE.map(p => ['person', p] as const), ...SM64_ENEMIES.map(e => ['enemy', e] as const)])(
        'SM64REF-03: a %s waits for the part it is first met in',
        (prefix, p) => {
            const e = entry(prefix === 'person' ? 'people' : 'enemies', `${prefix}_${p.id}`);
            expect(e.revealWhen).toEqual(entry(SM64_STORY_SECTION_ID, storyEntryId(p.metIn)).revealWhen);
            if (p.metIn !== 'castle') expect(views(e, FRESH), p.id).toEqual(['withheld', 'masked', 'shown']);
        },
    );
});

describe('SM64REF-04: How to Play tells the controls and moves from the start, and each cap once its switch is pressed', () => {
    it('SM64REF-04: shows the controller, the meters, the jumps, the moves, what to collect and the camera from the start', () => {
        const always = section('how_to_play').entries.filter(e => e.revealWhen === undefined);
        expect(always.map(e => e.id)).toEqual(['how_controls', 'how_meters', 'how_jumps', 'how_moves', 'how_collect', 'how_camera']);
    });

    it.each(['wing-cap', 'metal-cap', 'vanish-cap'])('SM64REF-04: tells the %s once its switch is pressed, ticked by its slot', cap => {
        const e = entry('how_to_play', `how_${cap}`);
        expect(e.item).toBe(cap);
        expect(cat.items.some(i => i.id === cap)).toBe(true);
        const others = Object.keys(SM64_CAPS).filter(c => c !== cap);
        expect(reveal(e, save([], 0, [cap]))).toBe('met');
        expect(reveal(e, save([], 120, others))).toBe('unmet');
        expect(reveal(e, UNREAD)).toBe('unknown');
    });
});

describe('SM64REF-05: always-shown text gives nothing away', () => {
    const gated = manual().flatMap(s => s.entries.filter(e => e.revealWhen !== undefined));
    const always = manual().flatMap(s => s.entries.filter(e => e.revealWhen === undefined));
    /* the game's end and what waits after it: who is on the roof, where the princess is */
    const TWISTS = ['Yoshi', 'stained glass', 'roof'];
    /* what the pack draws at every level anyway: a name there is no secret (the caps and keys'
     * slots, the counters, the course headings and the star doors' titles) */
    const drawnAnyway = [
        ...cat.items.map(i => i.label),
        ...cat.counters.map(c => c.label),
        ...cat.missions.filter(m => m.revealWhen === undefined).map(m => m.title),
        ...cat.missions.flatMap(m => (m.section ? [m.section] : [])),
        ...section('star-doors').entries.map(e => e.title),
    ];
    const wordIn = (name: string) => new RegExp(`(?<![\\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'iu');
    /* a gated entry's name is its title before any description ("Klepto" of "Klepto, the condor") */
    const shortNames = gated.map(e => e.title.split(',')[0]?.trim() ?? e.title);
    const names = [...new Set([...TWISTS, ...shortNames.filter(n => !drawnAnyway.some(t => wordIn(n).test(t)))])];

    it('SM64REF-05: the names checked include gated characters’ own names, and not what the pack draws anyway', () => {
        expect(names).toEqual(expect.arrayContaining(['Yoshi', 'Klepto', 'Wiggler', 'MIPS', 'Whomp King', 'Unagi']));
        /* the caps' slots and the course headings draw these at every level */
        expect(shortNames.filter(n => drawnAnyway.some(t => wordIn(n).test(t))).sort()).toEqual(['Big Boo', 'Metal Cap', 'Vanish Cap', 'Wing Cap']);
    });

    it.each(names)('SM64REF-05: no always-shown entry names “%s”', name => {
        for (const e of always) for (const t of texts(e)) expect(t, e.id).not.toMatch(wordIn(name));
    });

    it('SM64REF-05: the section intros name no gated title, and spoilerProblems finds nothing', () => {
        for (const s of manual()) for (const n of names) expect(s.intro ?? '', s.id).not.toMatch(wordIn(n));
        expect(spoilerProblems(cat)).toEqual([]);
    });
});
