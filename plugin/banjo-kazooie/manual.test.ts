import {
    createEvaluationContext,
    evaluate,
    referenceFound,
    spoilerView,
    type GameState,
    type ReferenceEntry,
} from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { BK_ENEMIES, BK_FORMS, BK_PEOPLE, type BkStoryStage } from './manual-text.js';
import { BK_STORY_ORDER, BK_STORY_SECTION_ID, storyEntryId } from './manual.js';
import { bkPack } from './pack.js';
import { DOOR_OF_GRUNTY_OPEN, WORLD_ENTRANCES } from './progress.js';
import { MOVES } from './source.js';
import { spoilerProblems } from '@gameslate/sdk';

const cat = bkPack.catalogue;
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
const story = () => section(BK_STORY_SECTION_ID).entries;
const part = (i: number) => {
    const e = story()[i];
    if (!e) throw new Error(`no story part ${i}`);
    return e;
};
const WORLDS = WORLD_ENTRANCES.map(w => w.slug);

/* a save in play with these flags set, every other progress flag clear, and these moves learnt */
const save = (set: readonly string[], moves: readonly string[] = []): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 1 },
    locationId: 'spiral-mountain',
    position: null,
    objectives: {},
    flags: Object.fromEntries([
        ...WORLDS.map(w => [`world_open_${w}`, set.includes(`world_open_${w}`)]),
        ['note_door_765', set.includes('note_door_765')],
        [DOOR_OF_GRUNTY_OPEN, set.includes(DOOR_OF_GRUNTY_OPEN)],
    ]),
    inventory: [...moves],
});
/* the title screen: the save isn't read, so no flag or move is known */
const UNREAD: GameState = { phase: 'title', provenance: { source: 'ram', asOf: 1 }, locationId: 'title', position: null, objectives: {}, flags: {} };
const opened = (n: number) => WORLDS.slice(0, n).map(w => `world_open_${w}`);
const FRESH = save([]);

const reveal = (e: ReferenceEntry, s: GameState) =>
    e.revealWhen ? evaluate(e.revealWhen, s, createEvaluationContext(cat, s)) : 'met';
const views = (e: ReferenceEntry, s: GameState) => {
    const ctx = createEvaluationContext(cat, s);
    return (['found', 'left', 'all'] as const).map(level =>
        spoilerView(level, { found: referenceFound(e, s, ctx), safe: e.revealWhen ? evaluate(e.revealWhen, s, ctx) : undefined, kind: 'title' }),
    );
};

const MANUAL_SECTIONS = ['backstory', BK_STORY_SECTION_ID, 'people', 'how_to_play', 'enemies'];
const manual = () => cat.reference.filter(s => MANUAL_SECTIONS.includes(s.id));
const texts = (e: ReferenceEntry) => [e.title, e.summary ?? '', e.where ?? '', ...(e.notes ?? []), ...(e.rows ?? []).flatMap(r => [r.label, r.detail])];

describe("BKREF-01: Ref reads like the game's manual", () => {
    it('BKREF-01: ends in a manual’s order after the pack’s own section', () =>
        expect(cat.reference.map(s => s.id)).toEqual(['honeycombs', ...MANUAL_SECTIONS]));

    it('BKREF-01: leaves no TODO in any entry', () =>
        expect(manual().flatMap(s => [s.title, s.intro ?? '', ...s.entries.flatMap(texts)]).filter(t => /TODO/.test(t))).toEqual([]));

    it('BKREF-01: gives every person, enemy and spell a Where line and a one-line summary that doesn’t repeat its title', () => {
        const titled = [...section('people').entries, ...section('enemies').entries, ...section('how_to_play').entries.filter(e => e.id.startsWith('form_'))];
        for (const e of titled) {
            expect(e.where, e.id).toBeTruthy();
            expect(e.summary, e.id).toMatch(/^[^\n]{1,80}$/);
            const words = e.title.toLowerCase().split(/[^\p{L}']+/u).filter(Boolean);
            for (let i = 0; i + 3 <= words.length; i++) expect(e.summary?.toLowerCase(), e.id).not.toContain(words.slice(i, i + 3).join(' '));
        }
    });

    it('BKREF-01: pictures Banjo and the Jinjos with the HUD’s own sprites, and nobody else', () => {
        expect(entry('people', 'person_banjo').icon).toBe('banjo');
        expect(entry('people', 'person_jinjos').icon).toBe('jinjo');
        expect(section('people').entries.filter(e => e.icon !== undefined).map(e => e.id)).toEqual(['person_banjo', 'person_jinjos']);
    });
});

describe('BKREF-02: the story so far opens world by world', () => {
    it('BKREF-02: tells Spiral Mountain, the nine worlds in their pictures’ order, the quiz, then the climb', () => {
        expect(BK_STORY_ORDER).toEqual(['spiral-mountain', 'mm', 'ttc', 'cc', 'bgs', 'fp', 'gv', 'mmm', 'rbb', 'ccw', 'furnace-fun', 'last-climb']);
        expect(story().map(e => e.id)).toEqual(BK_STORY_ORDER.map(storyEntryId));
    });

    it('BKREF-02: on a fresh save, draws Spiral Mountain at every level and the rest as "?" at level 2, at level 1 not at all', () => {
        const [first, ...rest] = story();
        if (!first) throw new Error('no story');
        expect(views(first, FRESH)).toEqual(['shown', 'shown', 'shown']);
        for (const e of rest) expect(views(e, FRESH), e.id).toEqual(['withheld', 'masked', 'shown']);
    });

    it.each(WORLDS.map((w, i) => [w, i] as const))('BKREF-02: with %s just opened, its part opens and the next stays back', (_, i) => {
        const s = save(opened(i + 1));
        expect(reveal(part(i + 1), s)).toBe('met');
        expect(reveal(part(i + 2), s)).toBe('unmet');
    });

    it('BKREF-02: a world opened out of order opens its own part only', () => {
        const s = save(['world_open_fp']);
        expect(story().filter(e => reveal(e, s) === 'met').map(e => e.id)).toEqual(['story_spiral-mountain', 'story_fp']);
    });

    it('BKREF-02: tells the quiz once the 765 note door is open with every world, never on the door alone', () => {
        const quiz = entry(BK_STORY_SECTION_ID, 'story_furnace-fun');
        expect(reveal(quiz, save([...opened(9), 'note_door_765']))).toBe('met');
        expect(reveal(quiz, save(opened(9)))).toBe('unmet');
        expect(reveal(quiz, save(['note_door_765']))).toBe('unmet');
        expect(reveal(quiz, save([...WORLDS.slice(1).map(w => `world_open_${w}`), 'note_door_765']))).toBe('unmet');
    });

    it('BKREF-02: tells the climb once the Door of Grunty is open with every world, not at the quiz door', () => {
        const climb = entry(BK_STORY_SECTION_ID, 'story_last-climb');
        expect(reveal(climb, save([...opened(9), DOOR_OF_GRUNTY_OPEN]))).toBe('met');
        expect(reveal(climb, save([...opened(9), 'note_door_765']))).toBe('unmet');
        expect(reveal(climb, save([DOOR_OF_GRUNTY_OPEN]))).toBe('unmet');
    });

    it('BKREF-02: holds every later part back while the save isn’t read', () => {
        for (const e of story().slice(1)) {
            expect(reveal(e, UNREAD), e.id).toBe('unknown');
            expect(views(e, UNREAD), e.id).toEqual(['withheld', 'masked', 'shown']);
        }
    });
});

describe('BKREF-03: characters, enemies and spells are named once their part is reached', () => {
    /* pinned as literals, not through the lookup manual.ts makes */
    const FIRST_MET: Readonly<Record<string, BkStoryStage>> = {
        banjo: 'spiral-mountain',
        kazooie: 'spiral-mountain',
        tooty: 'spiral-mountain',
        bottles: 'spiral-mountain',
        gruntilda: 'spiral-mountain',
        mumbo: 'mm',
        jinjos: 'mm',
        conga: 'mm',
        chimpy: 'mm',
        brentilda: 'ttc',
        blubber: 'ttc',
        nipper: 'ttc',
        clanker: 'cc',
        cheato: 'bgs',
        tiptup: 'bgs',
        'mr-vile': 'bgs',
        tanktup: 'bgs',
        boggy: 'fp',
        wozza: 'fp',
        gobi: 'gv',
        trunker: 'gv',
        jinxy: 'gv',
        motzand: 'mmm',
        napper: 'mmm',
        nabnut: 'ccw',
        eyrie: 'ccw',
        gnawty: 'ccw',
        dingpot: 'last-climb',
    };

    it('BKREF-03: meets each person in the part the sources first show them', () =>
        expect(Object.fromEntries(BK_PEOPLE.map(p => [p.id, p.metIn]))).toEqual(FIRST_MET));

    it('BKREF-03: meets each enemy in the part the sources first show it', () =>
        expect(Object.fromEntries(BK_ENEMIES.map(e => [e.id, e.metIn]))).toEqual({
            snippet: 'ttc',
            snacker: 'ttc',
            shrapnel: 'ttc',
            'mutie-snippet': 'cc',
            flibbit: 'bgs',
            'twinkly-muncher': 'fp',
        }));

    it.each([...BK_PEOPLE.map(p => ['person', p] as const), ...BK_ENEMIES.map(e => ['enemy', e] as const)])(
        'BKREF-03: a %s waits for the part it is first met in',
        (prefix, p) => {
            const e = entry(prefix === 'person' ? 'people' : 'enemies', `${prefix}_${p.id}`);
            const reach = BK_STORY_ORDER.indexOf(p.metIn);
            expect(e.revealWhen).toEqual(entry(BK_STORY_SECTION_ID, storyEntryId(p.metIn)).revealWhen);
            if (reach > 0) expect(views(e, FRESH)).toEqual(['withheld', 'masked', 'shown']);
        },
    );

    it('BKREF-03: casts each of Mumbo’s spells in its own world', () => {
        expect(Object.fromEntries(Object.entries(BK_FORMS).map(([slug, f]) => [slug, f.metIn]))).toEqual({
            termite: 'mm',
            crocodile: 'bgs',
            walrus: 'fp',
            pumpkin: 'mmm',
            bee: 'ccw',
        });
        for (const [slug, f] of Object.entries(BK_FORMS))
            expect(entry('how_to_play', `form_${slug}`).revealWhen, slug).toEqual(entry(BK_STORY_SECTION_ID, storyEntryId(f.metIn)).revealWhen);
        expect(reveal(entry('how_to_play', 'form_crocodile'), save(opened(3)))).toBe('unmet');
        expect(reveal(entry('how_to_play', 'form_crocodile'), save(opened(4)))).toBe('met');
    });
});

describe('BKREF-04: How to Play tells each move once it is learnt', () => {
    it('BKREF-04: has an entry per move, ticked by its item and told once Banjo has it', () => {
        for (const m of MOVES) {
            const e = entry('how_to_play', `how_${m.id}`);
            expect(e.item).toBe(m.id);
            expect(e.title).toBe(m.label);
            expect(reveal(e, save([], [m.id]))).toBe('met');
            expect(reveal(e, save([], MOVES.filter(o => o.id !== m.id).map(o => o.id)))).toBe('unmet');
            expect(reveal(e, UNREAD)).toBe('unknown');
        }
    });

    it('BKREF-04: shows the controller and what to collect from the start', () => {
        const always = section('how_to_play').entries.filter(e => e.revealWhen === undefined);
        expect(always.map(e => e.id)).toEqual(['how_controls', 'how_collect', 'how_lair']);
    });
});

describe('BKREF-05: always-shown text gives nothing away', () => {
    const gated = manual().flatMap(s => s.entries.filter(e => e.revealWhen !== undefined));
    const always = manual().flatMap(s => s.entries.filter(e => e.revealWhen === undefined && e.item === undefined));
    /* the late twists: the quiz, the cauldron that turns, the witch's helper and her sister */
    const TWISTS = ['Dingpot', 'Furnace', 'quiz', 'Klungo', 'Brentilda'];
    /* what the pack draws at every level anyway: a name there is no secret (the Moves grid's
     * labels, the counters' "Jinjos", the missions' "Cheato's code 1") */
    const drawnAnyway = [
        ...cat.items.map(i => i.label),
        ...cat.counters.map(c => c.label),
        ...cat.missions.filter(m => m.revealWhen === undefined).map(m => m.title),
        ...cat.missions.flatMap(m => (m.section ? [m.section] : [])),
    ];
    const wordIn = (name: string) => new RegExp(`(?<![\\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'iu');
    /* a gated entry's name is its title before any description ("Gobi" of "Gobi, the camel") */
    const shortNames = gated.map(e => e.title.split(',')[0]?.trim() ?? e.title);
    const names = [...new Set([...TWISTS, ...shortNames.filter(n => !drawnAnyway.some(t => wordIn(n).test(t)))])];

    it('BKREF-05: the names checked include the characters’ own, not only their full titles', () => {
        expect(names).toEqual(expect.arrayContaining(['Dingpot', 'Snacker', 'Twinkly Muncher', 'Mumbo Jumbo', 'Snippet']));
        for (const drawn of ['Jinjos', 'Gobi', 'Napper']) expect(names).not.toContain(drawn);
    });

    it.each(names)('BKREF-05: no always-shown entry names “%s”', name => {
        for (const e of always) for (const t of texts(e)) expect(t, e.id).not.toMatch(wordIn(name));
    });

    it('BKREF-05: the lair routes that name a move wait for that move, so no always-drawn title gives a move away', () => {
        const route = (id: string) => cat.missions.find(m => m.id === id)?.revealWhen;
        expect(route('lair_wall-wading-boots')).toEqual({ has: 'move-wading-boots' });
        expect(route('lair_cobweb-flight-pad')).toEqual({ has: 'move-flight' });
        expect(MOVES.map(m => m.id)).toEqual(expect.arrayContaining(['move-wading-boots', 'move-flight']));
        expect(spoilerProblems(cat)).toEqual([]);
    });

    it('BKREF-05: the section intros name no gated title', () => {
        for (const s of manual()) for (const n of names) expect(s.intro ?? '', s.id).not.toMatch(wordIn(n));
    });
});
