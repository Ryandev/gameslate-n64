import { createEvaluationContext, evaluate, referenceFound, spoilerView, type GameState, type ReferenceEntry } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C } from './addresses.js';
import { CHAPTERS, PLAY_ORDER, SEEN_TEXT_BYTES, TASK_BYTES, type ChapterSlug } from './chapters.js';
import { CONKER_PEOPLE } from './manual-text.js';
import { CONKER_STORY_SECTION_ID, storyEntryId } from './manual.js';
import { conkerPack } from './pack.js';
import { conkerState, type ConkerRaw } from './source.js';

const cat = conkerPack.catalogue;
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
const story = () => section(CONKER_STORY_SECTION_ID).entries;
const part = (slug: ChapterSlug) => entry(CONKER_STORY_SECTION_ID, storyEntryId(slug));

/*
 * A save slot's progress as the source streams it: the 0x1B task bytes, decoded through
 * conkerState in play at the windmill with slot 0 chosen, as the live pack reads it.
 */
const RAW: ConkerRaw = {
    playerMask: 1,
    level: C.LEVEL_THE_WINDMILL,
    levelChange: 0,
    frontEndState: 0,
    cutsceneState: 0,
    paused: false,
    multiplayer: false,
    lives: 4,
    score: 0,
    energy: 4,
    position: { x: 0, y: 0, z: 0 },
    facing: 0,
    saveSlot: 0,
    taskBits: new Array<number>(TASK_BYTES).fill(0),
    seenText: new Array<number>(SEEN_TEXT_BYTES).fill(0),
    cutsceneCashOffset: -1,
    /* the lava race's scene listed without the next: the HUD reads the race's scale, here unloaded */
    raceCashScale: 'unloaded',
    actors: null,
};
function decoded(raw: ConkerRaw): GameState {
    const s = conkerState(raw, 0);
    if (!s) throw new Error('no state');
    return s;
}
const bitsWith = (tasks: readonly number[]) => {
    const bits = new Array<number>(TASK_BYTES).fill(0);
    for (const t of tasks) bits[t >> 3] = (bits[t >> 3] ?? 0) | (1 << (t & 7));
    return bits;
};
const save = (tasks: readonly number[]) => decoded({ ...RAW, taskBits: bitsWith(tasks) });
/* no slot chosen: the Chapters menu's replays and the menus send no progress */
const UNREAD = decoded({ ...RAW, saveSlot: -1 });
const FRESH = save([]);

const scenesOf = (slug: ChapterSlug) => {
    const ch = CHAPTERS.find(c => c.slug === slug);
    if (!ch) throw new Error(`no chapter ${slug}`);
    return ch.scenes.map(s => s.task);
};
const firstScene = (slug: ChapterSlug) => {
    const t = scenesOf(slug)[0];
    if (t === undefined) throw new Error(`no scene in ${slug}`);
    return t;
};
/** Every scene of the first `n` chapters in the play order listed: a slot played that far. */
const playedTo = (n: number) => save(PLAY_ORDER.slice(0, n).flatMap(scenesOf));
/** The first scene of each of the first `n` chapters only: just reached, nothing more. */
const reachedTo = (n: number) => save(PLAY_ORDER.slice(0, n).map(firstScene));

const reveal = (e: ReferenceEntry, s: GameState) => (e.revealWhen ? evaluate(e.revealWhen, s, createEvaluationContext(cat, s)) : 'met');
const views = (e: ReferenceEntry, s: GameState) => {
    const ctx = createEvaluationContext(cat, s);
    return (['found', 'left', 'all'] as const).map(level =>
        spoilerView(level, { found: referenceFound(e, s, ctx), safe: e.revealWhen ? evaluate(e.revealWhen, s, ctx) : undefined, kind: 'title' }),
    );
};

const MANUAL_SECTIONS = ['backstory', CONKER_STORY_SECTION_ID, 'people', 'how_to_play'];
const manual = () => cat.reference.filter(s => MANUAL_SECTIONS.includes(s.id));
const texts = (e: ReferenceEntry) => [e.title, e.summary ?? '', e.where ?? '', ...(e.notes ?? []), ...(e.rows ?? []).flatMap(r => [r.label, r.detail])];
const wordIn = (name: string) => new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu');

describe("CBFD-01: Ref reads like the game's manual", () => {
    it('CBFD-01: follows the Chapters section in a manual’s order', () => expect(cat.reference.map(s => s.id)).toEqual(['chapters', ...MANUAL_SECTIONS]));

    it('CBFD-01: leaves no TODO in any entry', () =>
        expect(manual().flatMap(s => [s.title, s.intro ?? '', ...s.entries.flatMap(texts)]).filter(t => /TODO/.test(t))).toEqual([]));

    it('CBFD-01: gives every character a Where line and a one-line summary that doesn’t repeat its title', () => {
        const people = section('people').entries;
        expect(people.length).toBeGreaterThan(10);
        for (const e of people) {
            expect(e.where, e.id).toBeTruthy();
            expect(e.summary, e.id).toMatch(/^[^\n]{1,80}$/);
            for (const w of e.title.toLowerCase().split(/[^\p{L}\p{N}'-]+/u).filter(x => x.length > 3)) expect(e.summary?.toLowerCase(), e.id).not.toMatch(wordIn(w));
        }
    });
});

describe('CBFD-02: the story so far opens a chapter at a time, in the play order', () => {
    it('CBFD-02: tells one part per chapter, the barn before the river and the tower', () => {
        expect(story().map(e => e.id)).toEqual([
            'story_training',
            'story_windy',
            'story_barn',
            'story_bats-tower',
            'story_sewer',
            'story_uga-buga',
            'story_spooky',
            'story_war',
            'story_heist',
        ]);
        expect([...PLAY_ORDER].sort()).toEqual(CHAPTERS.map(c => c.slug).sort());
    });

    it('CBFD-02: on a fresh slot, draws the first part at every level and the rest as "?" at level 2, at level 1 not at all', () => {
        expect(views(part('training'), FRESH)).toEqual(['shown', 'shown', 'shown']);
        for (const e of story().slice(1)) expect(views(e, FRESH), e.id).toEqual(['withheld', 'masked', 'shown']);
    });

    it.each(PLAY_ORDER.slice(1).map((slug, i) => [slug, i + 2] as const))('CBFD-02: %s opens once it and every chapter before it is reached, and the next stays back', (slug, n) => {
        expect(reveal(part(slug), reachedTo(n))).toBe('met');
        expect(reveal(part(slug), playedTo(n - 1))).toBe('unmet');
        const next = PLAY_ORDER[n];
        if (next) expect(reveal(part(next), reachedTo(n)), next).toBe('unmet');
    });

    it('CBFD-02: any scene of a chapter reaches it, the last as well as the first', () => {
        const later = (slug: ChapterSlug) => scenesOf(slug).at(-1) ?? -1;
        expect(reveal(part('bats-tower'), save([later('windy'), later('barn'), later('bats-tower')]))).toBe('met');
    });

    it('CBFD-02: a chapter reached with an earlier one not opens nothing: a misread bit can only hold a part back', () => {
        /* the bank job's own scenes, and every chapter before it but the war */
        const gap = PLAY_ORDER.filter(s => s !== 'war').flatMap(scenesOf);
        expect(reveal(part('heist'), save(gap))).toBe('unmet');
        expect(reveal(part('heist'), save([...gap, firstScene('war')]))).toBe('met');
        /* the river and the tower is reached through the barn */
        expect(reveal(part('bats-tower'), save([firstScene('windy'), firstScene('bats-tower')]))).toBe('unmet');
    });

    /* every chapter k past the second, with one earlier chapter j (not the first, always listed) left out */
    const gaps = PLAY_ORDER.flatMap((slug, k) => PLAY_ORDER.slice(1, k).map(missing => [slug, missing] as const));
    it.each(gaps)('CBFD-02: %s stays back with %s not reached, however far back it is', (slug, missing) => {
        const k = PLAY_ORDER.indexOf(slug);
        const tasks = PLAY_ORDER.slice(0, k + 1)
            .filter(s => s !== missing)
            .flatMap(scenesOf);
        expect(reveal(part(slug), save(tasks))).toBe('unmet');
    });

    it('CBFD-02: holds every later part back while no save slot is in play', () => {
        for (const e of story().slice(1)) {
            expect(reveal(e, UNREAD), e.id).toBe('unknown');
            expect(views(e, UNREAD), e.id).toEqual(['withheld', 'masked', 'shown']);
        }
    });

    it("CBFD-02: a chapter's mission and its Chapters entry share its part's gate", () => {
        for (const slug of PLAY_ORDER) {
            const gate = part(slug).revealWhen;
            expect(cat.missions.find(m => m.id === `chapter-${slug}`)?.revealWhen, slug).toEqual(gate);
            expect(entry('chapters', `chapter-${slug}`).revealWhen, slug).toEqual(gate);
        }
    });
});

describe('CBFD-03: characters', () => {
    /* pinned as literals: the booklet's own cast from the start, the rest with the chapter they turn up in */
    it('CBFD-03: names the booklet’s cast from the start and the rest once their chapter opens', () => {
        expect(CONKER_PEOPLE.map(p => [p.id, p.metIn])).toEqual([
            ['conker', 'start'],
            ['berri', 'start'],
            ['birdy', 'start'],
            ['panther_king', 'start'],
            ['tediz', 'start'],
            ['queen_bee', 'windy'],
            ['gregg', 'windy'],
            ['marvin', 'barn'],
            ['franky', 'barn'],
            ['king_bee', 'barn'],
            ['catfish', 'bats-tower'],
            ['bullfish', 'bats-tower'],
            ['poo', 'sewer'],
            ['ugas', 'uga-buga'],
            ['fangy', 'uga-buga'],
            ['buga', 'uga-buga'],
            ['weaso', 'uga-buga'],
            ['batula', 'spooky'],
            ['barrel', 'spooky'],
            ['rodent', 'war'],
        ]);
        for (const p of CONKER_PEOPLE) {
            const e = entry('people', `person_${p.id}`);
            if (p.metIn === 'start') expect(e.revealWhen, p.id).toBeUndefined();
            else expect(e.revealWhen, p.id).toEqual(part(p.metIn).revealWhen);
        }
    });
});

describe('CBFD-04: How to Play', () => {
    it('CBFD-04: shows the controller, B pads, chocolate and tails, cash, and saving, from the start', () =>
        expect(section('how_to_play').entries.map(e => [e.id, e.revealWhen])).toEqual([
            ['how_controls', undefined],
            ['how_pads', undefined],
            ['how_health', undefined],
            ['how_cash', undefined],
            ['how_saving', undefined],
        ]));

    it('CBFD-04: gives each use of a button a row of its own', () => {
        const rows = entry('how_to_play', 'how_controls').rows ?? [];
        expect(rows.map(r => r.label)).toEqual(['Control Stick', 'A Button', 'A Button, again in mid-air', 'Z Button', 'A Button, from a crouch', 'B Button', 'B Button, on a B pad', 'R Button', 'START', 'On a rope, chain or ladder', 'Off a rope, chain or ladder', 'B Button, in water', 'B Button, held underwater']);
    });

    it('CBFD-04: tells how to climb and how to swim', () => {
        const told = (entry('how_to_play', 'how_controls').rows ?? []).map(r => `${r.label}: ${r.detail}`);
        expect(told).toContain('On a rope, chain or ladder: Jump on, then push the stick up or down.');
        expect(told).toContain('Off a rope, chain or ladder: A lets go.');
        expect(told).toContain('B Button, in water: Dive, later on; at first he only paddles about on top.');
        expect(told).toContain('B Button, held underwater: Swim along.');
    });
});

/*
 * The turns of the story, each with the chapter it happens in: a text may tell one only once the
 * chapter after it is open (parts open one after another). Pinned as patterns over the words a
 * retelling would use.
 */
const TURNS: ReadonlyArray<{ readonly id: string; readonly in: ChapterSlug; readonly pattern: RegExp }> = [
    { id: 'Franky won over', in: 'barn', pattern: /\bFranky\b[^.]*\b(friend|ally|carries|carry|rides?)\b/i },
    { id: 'the haystack is a robot', in: 'barn', pattern: /\bhaybot\b|\bhaystacks?\b[^.]*\brobot\b/i },
    { id: 'the mouse eats too much', in: 'barn', pattern: /\b(Marvin|mouse)\b[^.]*\b(dies|died|dead|killed|burst|explodes?)\b/i },
    { id: 'the catfish eaten', in: 'bats-tower', pattern: /\bBullfish\b[^.]*\b(loose|ate|eats|eaten|free)\b|\bno catfish\b|\bcatfish\b[^.]*\beaten\b/i },
    { id: 'the singer flushed', in: 'sewer', pattern: /\bflush\w*/i },
    { id: 'the bomb on the Ugas', in: 'uga-buga', pattern: /\bbomb\w*/i },
    { id: 'Berri found among the cavemen', in: 'uga-buga', pattern: /\bfound Berri\b|\bBerri\b[^.]*\b(found|cage|caged|freed)\b/i },
    { id: 'the lake drained', in: 'barn', pattern: /\blake\b[^.]*\bdrain\w*|\bdrain\w*\b[^.]*\blake\b/i },
    { id: 'the champion beaten', in: 'uga-buga', pattern: /\bchampion\b[^.]*\b(past|beat\w*)\b|\b(past|beat\w*)\b[^.]*\bchampion\b/i },
    /* the hive's second theft comes on the last visit to the windmill, after the cavemen */
    { id: 'the hive stolen again', in: 'uga-buga', pattern: /\bhive\b[^.]*\b(second time|again)\b/i },
    { id: 'Conker made a bat', in: 'spooky', pattern: /\bmade a bat\b|\binto a bat\b|\bbit him\b/i },
    { id: 'the Tediz machine brought down', in: 'war', pattern: /\bgiant machine\b|\brobot\b|\bself-destruct\w*/i },
];
/* where each told turn is retold: a pattern that matches nothing proves nothing */
const TOLD_IN: Readonly<Record<string, ChapterSlug>> = {
    'the lake drained': 'bats-tower',
    'the catfish eaten': 'sewer',
    'the singer flushed': 'uga-buga',
    'the bomb on the Ugas': 'spooky',
    'Berri found among the cavemen': 'spooky',
    'the champion beaten': 'spooky',
    'the hive stolen again': 'spooky',
    'Conker made a bat': 'war',
    'the Tediz machine brought down': 'heist',
};
/* how it ends: told in no text, gated or not */
const ENDING = /\b(trap|trapped|alien|spaceship|airlock|crowned|Heinrich|double-cross\w*)\b|\bBerri\b[^.]*\b(shot|dies|died|dead|killed)\b/i;
/* each character's bare name, to find in another entry before they are met */
const NAMES: Readonly<Record<string, RegExp>> = {
    queen_bee: /\bqueen bee\b/i,
    gregg: /\bGregg\b|\bGrim Reaper\b/i,
    marvin: /\bMarvin\b/i,
    franky: /\bFranky\b/i,
    king_bee: /\bking bee\b/i,
    catfish: /\bcatfish\b/i,
    bullfish: /\bBullfish\b/i,
    poo: /\bGreat Mighty Poo\b/i,
    ugas: /\bUgas?\b/i,
    fangy: /\bFangy\b/i,
    buga: /\bBuga the Knut\b|\bthe Knut\b/i,
    weaso: /\bWeaso\b/i,
    batula: /\bBatula\b/i,
    barrel: /\bMr\.? Barrel\b/i,
    rodent: /\bRodent\b/i,
};

describe('CBFD-05: nothing is told before its chapter, and the ending never', () => {
    it('CBFD-05: lists a name for every gated character, each found in their own entry', () => {
        expect(Object.keys(NAMES)).toEqual(CONKER_PEOPLE.filter(p => p.metIn !== 'start').map(p => p.id));
        for (const [id, name] of Object.entries(NAMES)) expect(name.test(texts(entry('people', `person_${id}`)).join(' ')), id).toBe(true);
    });

    /* a playthrough a chapter at a time: each step reaches one more chapter (its first scene), then plays it through */
    const steps = PLAY_ORDER.flatMap((_, i) => [{ open: i + 1, state: reachedTo(i + 1) }, { open: i + 1, state: playedTo(i + 1) }]);

    it('CBFD-05: at every step of a playthrough, no shown entry tells a later turn or names a character not yet met', () => {
        const shownBefore = new Set<string>();
        const problems: string[] = [];
        for (const { open, state } of steps) {
            const opened = PLAY_ORDER.slice(0, open);
            /* the chapters' missions open on the same gates, and draw their title, Where line and detail */
            const missions: ReferenceEntry[] = cat.missions.map(m => ({
                id: `mission:${m.id}`,
                title: m.title,
                notes: [m.where ?? '', m.detail ?? ''],
                ...(m.revealWhen ? { revealWhen: m.revealWhen } : {}),
            }));
            for (const sec of [...cat.reference, { entries: missions }])
                for (const e of sec.entries) {
                    if (reveal(e, state) !== 'met') {
                        if (shownBefore.has(e.id)) problems.push(`${e.id} closed again at ${open}`);
                        continue;
                    }
                    shownBefore.add(e.id);
                    const text = texts(e).join(' \n ');
                    for (const t of TURNS) if (PLAY_ORDER.indexOf(t.in) >= open - 1 && t.pattern.test(text)) problems.push(`${e.id} tells "${t.id}" with ${opened.length} chapters open`);
                    for (const p of CONKER_PEOPLE) {
                        const name = NAMES[p.id];
                        if (p.metIn !== 'start' && name && !opened.includes(p.metIn) && name.test(text)) problems.push(`${e.id} names ${p.id} with ${opened.length} chapters open`);
                    }
                }
        }
        expect(problems).toEqual([]);
        expect(shownBefore.size).toBe(cat.reference.flatMap(s => s.entries).length + cat.missions.length);
    });

    it('CBFD-05: no text in the Ref tells how the game ends', () =>
        expect(cat.reference.flatMap(s => [s.title, s.intro ?? '', ...s.entries.flatMap(texts)]).filter(t => ENDING.test(t))).toEqual([]));

    it('CBFD-05: each turn pattern finds its own retelling in the part after its chapter', () => {
        for (const [id, slug] of Object.entries(TOLD_IN)) {
            const t = TURNS.find(x => x.id === id);
            expect(t?.pattern.test(texts(part(slug)).join(' ')), id).toBe(true);
        }
    });

    it('CBFD-05: the barn’s turn patterns, told nowhere, still find a retelling', () => {
        /* golden sentences: a pattern that can't match would pass any early telling */
        const golden: Record<string, string> = {
            'Franky won over': 'Franky became his friend.',
            'the haystack is a robot': 'The last haystack was a robot.',
            'the mouse eats too much': 'Marvin ate until he burst.',
        };
        for (const t of TURNS) expect(t.id in golden || t.id in TOLD_IN, t.id).toBe(true);
        for (const [id, line] of Object.entries(golden)) expect(TURNS.find(x => x.id === id)?.pattern.test(line), id).toBe(true);
    });
});
