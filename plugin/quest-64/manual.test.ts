import { createEvaluationContext, evaluate, referenceFound, spoilerView, type GameState, type ReferenceEntry } from '@gameslate/sdk';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C } from './addresses.js';
import { EMPTY_SLOT } from './items.js';
import { Q64_PEOPLE, type Q64StoryPart } from './manual-text.js';
import { PART_BOSS, PLAY_ORDER, Q64_STORY_SECTION_ID, STORY_ORDER, storyEntryId } from './manual.js';
import { q64Pack } from './pack.js';
import { MODE, q64State, type Q64Raw } from './source.js';

const cat = q64Pack.catalogue;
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
const story = () => section(Q64_STORY_SECTION_ID).entries;
const part = (p: Q64StoryPart) => entry(Q64_STORY_SECTION_ID, storyEntryId(p));

/*
 * The beaten-boss byte as the source streams it, decoded through q64State in play at the
 * monastery, as the live pack reads it.
 */
const RAW: Q64Raw = {
    mode: MODE.GAMEPLAY,
    state: 0,
    map: C.MAP_MONASTERY,
    submap: 0,
    day: 3,
    hp: 80,
    maxHp: 80,
    mp: 20,
    maxMp: 20,
    agility: 9,
    defense: 8,
    exp: 0,
    elements: [5, 3, 2, 1],
    pos: [0, 0, 0],
    heading: 0,
    npcs: [],
    enemies: [],
    bossesBeaten: 0,
    chests: Array.from({ length: 32 }, () => 0),
    spirits: Array.from({ length: 16 }, () => 0),
    pouch: Array<number>(C.INVENTORY_BYTES).fill(EMPTY_SLOT),
};
const save = (bosses: readonly number[]): GameState => q64State({ ...RAW, bossesBeaten: bosses.reduce((byte, i) => byte | (1 << i), 0) }, 0);
/** The first `n` bosses of the play order beaten: a save played that far. */
const beatenTo = (n: number) => save(PLAY_ORDER.slice(0, n));
const FRESH = save([]);
/* where the boss byte isn't read, each with every bit set so a leaked decode would open everything */
const UNREADS: ReadonlyArray<readonly [string, GameState]> = [
    ['the title', q64State({ ...RAW, mode: MODE.TITLE, bossesBeaten: 0xff }, 0)],
    ['the Controller Pak menu', q64State({ ...RAW, mode: MODE.PAUSED, state: 0x160, map: -1, bossesBeaten: 0xff }, 0)],
    ['a map loading', q64State({ ...RAW, state: 0x40, bossesBeaten: 0xff }, 0)],
];

/*
 * How many bosses, in the play order, open each part: the spec's own table, kept apart from
 * manual.ts's PART_BOSS so a gate moved there fails here.
 */
const OPENS_AT: Readonly<Record<Q64StoryPart, number>> = { start: 0, connor: 1, windward: 2, lake: 3, tunnel: 4, 'boil-hole': 5, castle: 6, throne: 7, beyond: 7 };

const reveal = (e: ReferenceEntry, s: GameState) => (e.revealWhen ? evaluate(e.revealWhen, s, createEvaluationContext(cat, s)) : 'met');
const views = (e: ReferenceEntry, s: GameState) => {
    const ctx = createEvaluationContext(cat, s);
    return (['found', 'left', 'all'] as const).map(level =>
        spoilerView(level, { found: referenceFound(e, s, ctx), safe: e.revealWhen ? evaluate(e.revealWhen, s, ctx) : undefined, kind: 'title' }),
    );
};

const MANUAL_SECTIONS = ['backstory', Q64_STORY_SECTION_ID, 'people', 'how_to_play'];
const manual = () => cat.reference.filter(s => MANUAL_SECTIONS.includes(s.id));
const texts = (e: ReferenceEntry) => [e.title, e.summary ?? '', e.where ?? '', ...(e.notes ?? []), ...(e.rows ?? []).flatMap(r => [r.label, r.detail])];
const wordIn = (name: string) => new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu');

describe("Q64REF-01: Ref reads like the game's manual", () => {
    it('Q64REF-01: follows the Places section in a manual’s order', () => expect(cat.reference.map(s => s.id)).toEqual(['places', ...MANUAL_SECTIONS]));

    it('Q64REF-01: leaves no TODO in any entry', () =>
        expect(manual().flatMap(s => [s.title, s.intro ?? '', ...s.entries.flatMap(texts)]).filter(t => /TODO/.test(t))).toEqual([]));

    it('Q64REF-01: titles every person "Name, the description", with a Where line and a one-line summary that doesn’t repeat the title', () => {
        const people = section('people').entries;
        expect(people.length).toBeGreaterThan(10);
        for (const e of people) {
            expect(e.title, e.id).toMatch(/^[^,]+, the [^,]+$/);
            expect(e.where, e.id).toBeTruthy();
            expect(e.summary, e.id).toMatch(/^[^\n]{1,90}$/);
            for (const w of e.title.toLowerCase().split(/[^\p{L}\p{N}'-]+/u).filter(x => x.length > 3)) expect(e.summary?.toLowerCase(), e.id).not.toMatch(wordIn(w));
        }
    });
});

describe('Q64REF-02: the story so far opens a boss at a time, in the play order', () => {
    it('Q64REF-02: plays the bosses in gBossData’s order, one part each, then what follows the castle', () => {
        /* pinned as literals: Connor Fortress, Windward Forest, the lake, Baragoon Tunnel, Boil Hole, Brannoch Castle twice, the last */
        expect(PLAY_ORDER).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
        expect(STORY_ORDER).toEqual(['start', 'connor', 'windward', 'lake', 'tunnel', 'boil-hole', 'castle', 'throne', 'beyond']);
        expect(Object.entries(PART_BOSS)).toEqual([
            ['connor', 0],
            ['windward', 1],
            ['lake', 2],
            ['tunnel', 3],
            ['boil-hole', 4],
            ['castle', 5],
            ['throne', 6],
            ['beyond', 6],
        ]);
        expect(story().map(e => e.id)).toEqual(STORY_ORDER.map(storyEntryId));
    });

    it('Q64REF-02: on a fresh save, draws the first part at every level and the rest as "?" at level 2, at level 1 not at all', () => {
        expect(views(part('start'), FRESH)).toEqual(['shown', 'shown', 'shown']);
        for (const e of story().slice(1)) expect(views(e, FRESH), e.id).toEqual(['withheld', 'masked', 'shown']);
    });

    const gated = STORY_ORDER.filter((p): p is Exclude<Q64StoryPart, 'start'> => p !== 'start');
    it.each(gated)('Q64REF-02: %s opens once its boss and every boss before it is beaten, and not a boss sooner', p => {
        const k = OPENS_AT[p] - 1;
        const boss = PLAY_ORDER[k] ?? -1;
        expect(reveal(part(p), beatenTo(k + 1))).toBe('met');
        expect(reveal(part(p), beatenTo(k))).toBe('unmet');
        /* its own boss alone */
        expect(reveal(part(p), save([boss]))).toBe(k === 0 ? 'met' : 'unmet');
    });

    /* every part's chain with one link knocked out, by index */
    const knocks = gated.flatMap(p => PLAY_ORDER.slice(0, OPENS_AT[p]).map(missing => [p, missing] as const));
    it.each(knocks)('Q64REF-02: %s stays back with boss %i not beaten, every other boss of its chain beaten', (p, missing) => {
        expect(reveal(part(p), save(PLAY_ORDER.slice(0, OPENS_AT[p]).filter(i => i !== missing)))).toBe('unmet');
    });

    it('Q64REF-02: the last boss beaten opens nothing more than the second Brannoch boss did', () => {
        const all = [...cat.reference.flatMap(s => s.entries)];
        const shown = (s: GameState) => all.filter(e => reveal(e, s) === 'met').map(e => e.id);
        expect(shown(beatenTo(8))).toEqual(shown(beatenTo(7)));
    });

    it.each(UNREADS)('Q64REF-02: holds every gated part and person back on %s, where the boss byte is unread', (_, state) => {
        const gatedEntries = [...story(), ...section('people').entries].filter(e => e.revealWhen);
        expect(gatedEntries.length).toBeGreaterThan(20);
        for (const e of gatedEntries) {
            expect(reveal(e, state), e.id).toBe('unknown');
            expect(views(e, state), e.id).toEqual(['withheld', 'masked', 'shown']);
        }
    });
});


/** A part is open at `n` bosses beaten (in the play order) when its boss is among them. */
const openAt = (p: Q64StoryPart, n: number) => OPENS_AT[p] <= n;

describe('Q64REF-03: people', () => {
    /* pinned as literals: the opening's people from the start, the rest with the part they turn up in */
    it('Q64REF-03: names the opening’s cast from the start and the rest once their part opens', () => {
        expect(Q64_PEOPLE.map(p => [p.id, p.met])).toEqual([
            ['brian', 'start'],
            ['bartholomy', 'start'],
            ['abbott', 'start'],
            ['shannon', 'start'],
            ['scottfort', 'connor'],
            ['flora', 'connor'],
            ['solvaring', 'connor'],
            ['leila', 'windward'],
            ['micah', 'windward'],
            ['leonardo', 'windward'],
            ['zelse', 'windward'],
            ['epona', 'lake'],
            ['colleen', 'lake'],
            ['kiliac', 'lake'],
            ['nepty', 'lake'],
            ['deanna', 'tunnel'],
            ['fargo', 'tunnel'],
            ['shilf', 'tunnel'],
            ['beigis', 'boil-hole'],
            ['mammon', 'boil-hole'],
            ['guilty', 'castle'],
        ]);
        for (const p of Q64_PEOPLE) {
            const e = entry('people', `person_${p.id}`);
            if (p.met === 'start') expect(e.revealWhen, p.id).toBeUndefined();
            else expect(e.revealWhen, p.id).toBe(part(p.met).revealWhen);
        }
    });

    it('Q64REF-03: a boss’s entry stays back until its part opens, and opens with it', () => {
        expect(reveal(entry('people', 'person_shilf'), beatenTo(3))).toBe('unmet');
        expect(reveal(entry('people', 'person_shilf'), beatenTo(4))).toBe('met');
        expect(reveal(entry('people', 'person_mammon'), beatenTo(4))).toBe('unmet');
        expect(reveal(entry('people', 'person_mammon'), beatenTo(5))).toBe('met');
        expect(reveal(entry('people', 'person_mammon'), save([0, 1, 2, 4]))).toBe('unmet');
    });
});

describe('Q64REF-04: How to Play', () => {
    it('Q64REF-04: shows the controls, battle, elements, growth, spells, items and saving, from the start', () =>
        expect(section('how_to_play').entries.map(e => [e.id, e.revealWhen])).toEqual([
            ['how_controls', undefined],
            ['how_battle', undefined],
            ['how_elements', undefined],
            ['how_growth', undefined],
            ['how_spells', undefined],
            ['how_items', undefined],
            ['how_saving', undefined],
        ]));

    it('Q64REF-04: names each travelling button once', () =>
        expect((entry('how_to_play', 'how_controls').rows ?? []).map(r => r.label)).toEqual(['Control Stick', 'A Button', 'Z Button', 'B Button', 'L Button', 'R Button', 'C Buttons', 'START']));

    it('Q64REF-04: gives each C button its own element in battle, each element in its own row only', () => {
        const rows = entry('how_to_play', 'how_battle').rows ?? [];
        const element: Record<string, string> = { 'C Up': 'Fire', 'C Down': 'Water', 'C Left': 'Earth', 'C Right': 'Wind' };
        for (const [button, name] of Object.entries(element)) {
            const own = rows.filter(r => r.label === button);
            expect(own, button).toHaveLength(1);
            expect(own[0]?.detail, button).toMatch(wordIn(name));
            for (const r of rows.filter(x => x.label !== button)) expect(`${r.label} ${r.detail}`, `${button} ${r.label}`).not.toMatch(wordIn(name));
        }
    });

    it('Q64REF-04: lists the spells by element, healing among the water spells', () => {
        const rows = entry('how_to_play', 'how_spells').rows ?? [];
        expect(rows.map(r => r.label).slice(0, 4)).toEqual(['Fire', 'Earth', 'Wind', 'Water']);
        const row = (label: string) => rows.find(r => r.label === label)?.detail ?? '';
        expect(row('Fire')).toMatch(/\bFire Ball\b/);
        expect(row('Earth')).toMatch(/\bRock\b/);
        expect(row('Wind')).toMatch(/\bWind Cutter\b/);
        expect(row('Water')).toMatch(/\bWater Pillar\b/);
        for (const label of ['Healing', 'Escape', 'Exit']) {
            expect(row(label), label).toMatch(wordIn('water'));
            for (const other of ['fire', 'earth', 'wind']) expect(row(label), `${label} ${other}`).not.toMatch(wordIn(other));
        }
        for (const label of ['Fire', 'Earth', 'Wind']) expect(row(label), label).not.toMatch(/\b(Healing|Escape|Exit)\b/);
    });

    it('Q64REF-04: says saving is at an inn, and how high an element goes', () => {
        expect(entry('how_to_play', 'how_saving').summary).toBe('Spend a night at an inn to save.');
        expect(texts(entry('how_to_play', 'how_saving')).join(' ')).toMatch(/\bup to 15\b/);
        expect((entry('how_to_play', 'how_elements').rows ?? []).find(r => r.label === 'The limit')?.detail).toBe('A ceiling of 50 in each element.');
    });

    it('Q64REF-04: says what raises each of HP, MP, defence and agility, and what each travelling button does', () => {
        expect((entry('how_to_play', 'how_growth').rows ?? []).map(r => [r.label, r.detail])).toEqual([
            ['Maximum HP', 'Rises from fighting with the staff.'],
            ['Maximum MP', 'Rises from using magic.'],
            ['Defence', 'Rises from taking hits.'],
            ['Agility', 'Rises from dodging.'],
        ]);
        expect((entry('how_to_play', 'how_controls').rows ?? []).map(r => r.detail)).toEqual([
            'Walk Brian around.',
            'Talk, read, look, and pick up items and spirits.',
            'Also opens chests and collects spirits.',
            'Turn the camera; keep it held while walking and the camera follows.',
            'A different camera angle.',
            'Bring up the inventory, or put it away.',
            'Cast the few spells that work outside a fight, such as Healing and Exit.',
            'Check Brian’s status and the options.',
        ]);
    });
});

/*
 * The turns of the story, each with the first part allowed to tell it: parts open one after
 * another, a part on its own boss beaten, and tell no boss's fight before the next part.
 */
const TURNS: ReadonlyArray<{ readonly id: string; readonly in: Q64StoryPart; readonly pattern: RegExp }> = [
    { id: 'the Earth Orb won', in: 'windward', pattern: /\bEarth Orb\b[^.]*\b(won|back|recover\w*|returned|in hand|regained)\b|\b(won|wins|win|recover\w*|regain\w*|retriev\w*|took|takes)\b[^.]*\bEarth Orb\b/i },
    { id: 'the Wind Jade won', in: 'lake', pattern: /\bWind Jade\b[^.]*\b(won|back|recover\w*|in hand|regained)\b|\b(won|wins|win|recover\w*|regain\w*|retriev\w*|took|takes)\b[^.]*\bWind Jade\b/i },
    { id: 'Zelse the missing vagabond', in: 'windward', pattern: /\bZelse\b[^.]*\b(vagabonds?|missing)\b|\bmissing\b[^.]*\bZelse\b/i },
    { id: 'the Water Jewel won', in: 'tunnel', pattern: /\bWater Jewel\b[^.]*\b(won|keep|kept|back|recover\w*|in hand)\b|\b(won|wins|win|keep|kept|recover\w*|took|takes)\b[^.]*\bWater Jewel\b/i },
    { id: 'Shilf’s master', in: 'boil-hole', pattern: /\bMammon\b|\bShilf\b[^.]*\bserv\w*/i },
    { id: 'Beigis burned Greenoch', in: 'boil-hole', pattern: /\bGreenoch\b[^.]*\b(burn\w*|ash\w*|fire|torch\w*)\b|\b(burn\w*|torch\w*)\b[^.]*\bGreenoch\b/i },
    { id: 'the Fire Ruby won', in: 'castle', pattern: /\bFire Ruby\b[^.]*\b(won|back|in hand)\b|\b(won|wins|win|took|takes)\b[^.]*\bFire Ruby\b|\ball four stones\b/i },
    { id: 'Shannon holds the father', in: 'throne', pattern: /\bShannon\b[^.]*\b(captive|holds|holding|held|prisoner)\b/i },
    { id: 'the book handed over', in: 'beyond', pattern: /\bShannon\b[^.]*\b(hands|gives|handed|passes)\b|\bEletale\b[^.]*\b(handed|given)\b/i },
];

/* what no string the pack draws tells, gated or not: Shannon's nature and purpose, Epona's old deed, the ending */
const HELD_BACK =
    /\bpuppet\w*|\bartificial\b|\bLavaar\b|\bShannon\b[^.]*\b(serv\w*|work\w* for|made|created|Mammon)\b|\bMammon\b[^.]*\b(made|created|puppet)\b|\bseal\w*\b[^.]*\bMammon\b|\bMammon\b[^.]*\bseal\w*|\bMammon\b[^.]*\b(destroy\w*|defeat\w*|beaten|falls?|fell|dies|died|vanish\w*|gone|banish\w*)\b|\b(destroy\w*|defeat\w*|beat\w*|banish\w*)\b[^.]*\bMammon\b|\b(rescu\w*|free\w*|sav(e|es|ed|ing))\b[^.]*\b(father|Bartholomy)\b|\b(father|Bartholomy)\b[^.]*\b(rescued|freed|saved|safe|home)\b|\bbook\b[^.]*\b(returned|restored)\b|\b(return\w*|restor\w*)\b[^.]*\b(Eletale|the book)\b[^.]*\b(monastery|crypt|place)\b|\bending\b/i;

/* each gated person's bare name, to find in another entry before their part opens */
const NAMES: Readonly<Record<string, RegExp>> = {
    scottfort: /\bScottfort\b/i,
    flora: /\bFlora\b/i,
    solvaring: /\bSolvaring\b/i,
    leila: /\bLeila\b/i,
    micah: /\bMicah\b/i,
    leonardo: /\bLeonardo\b/i,
    zelse: /\bZelse\b/i,
    epona: /\bEpona\b/i,
    colleen: /\bColleen\b/i,
    kiliac: /\bKiliac\b/i,
    nepty: /\bNepty\b/i,
    deanna: /\bDeanna\b/i,
    fargo: /\bFargo\b/i,
    shilf: /\bShilf\b/i,
    beigis: /\bBeigis\b/i,
    mammon: /\bMammon\b/i,
    guilty: /\bGuilty\b/,
};

/* every string the pack draws, but ids, conditions and pictures */
const SKIP = new Set(['id', 'icon', 'flag', 'counter', 'has', 'locationId', 'item', 'needs', 'slots', 'counters', 'location', 'count', 'max', 'role']);
const CONDITIONS = new Set(['done', 'revealWhen', 'collectedBy', 'when', 'availableWhen', 'hiddenWhen', 'failed']);
function strings(v: unknown, out: string[]): string[] {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) for (const x of v) strings(x, out);
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!SKIP.has(k) && !CONDITIONS.has(k)) strings(x, out);
    return out;
}
const REGISTRY = path.join(import.meta.dirname, '..', 'registry', 'games', 'quest-64', 'manifest.json');
const registryNames = () => strings(JSON.parse(fs.readFileSync(REGISTRY, 'utf8')), []);

/* the text drawn from the start, word for word: an edited line fails until someone has read it for spoilers */
const ALWAYS_SHOWN = [
    'Why Brian leaves home',
    'Who leaves: Brian, an apprentice of Melrode Monastery. Whom he seeks: his father.',
    'Lord Bartholomy is a Spirit Tamer, away after the Eletale Book.',
    'The Eletale Book',
    'The monastery’s great book of nature magic, now stolen.',
    'Animals across Celtland have turned savage since it went.',
    'Spirit Tamers and Celtland',
    'Brian’s home island, split between Kennishire, Carmagh and Highland.',
    'Spirit Tamers like Bartholomy work their magic through Earth, Fire, Water and Wind.',
    'Leaving the monastery',
    'Brian’s road: Melrode, by the monastery, then Dondoran.',
    'Shannon, a fellow traveller, is at the Melrode inn.',
    'Brian, the apprentice',
    'Sets out after a lost parent and a stolen book.',
    'With you all the way, starting at Melrode Monastery.',
    'Lord Bartholomy, the missing father',
    'A Spirit Tamer who went after the Eletale Book.',
    'Away from the monastery.',
    'Grand Abbott, the head of Melrode Monastery',
    'Brian’s superior among the monks.',
    'At the monastery.',
    'Shannon, the traveller',
    'Stops at inns along the road and has a hint or two.',
    'First at the Melrode inn.',
];

/* names a gated part brings in that no person's entry holds, with the part that first tells them */
const GATED_WORDS: ReadonlyArray<readonly [RegExp, Q64StoryPart]> = [
    [/\bGreenoch\b/, 'boil-hole'],
    [/\bRose Knights?\b/i, 'castle'],
    [/\bTower Jail\b/i, 'tunnel'],
    [/\bCrystal Well\b/i, 'lake'],
];

describe('Q64REF-05: nothing is told before its part, and the ending never', () => {
    /* the text drawn from the start: a new line fails until someone has read it for spoilers */
    it('Q64REF-05: the Backstory, the first part and the people shown from the start hold only the lines read for spoilers', () => {
        const fromStart = [...section('backstory').entries, part('start'), ...section('people').entries.filter(e => !e.revealWhen)];
        expect(fromStart.flatMap(e => texts(e).filter(t => t !== ''))).toEqual(ALWAYS_SHOWN);
    });


    it('Q64REF-05: lists a name for every gated person, each found in their own entry', () => {
        expect(Object.keys(NAMES)).toEqual(Q64_PEOPLE.filter(p => p.met !== 'start').map(p => p.id));
        for (const [id, name] of Object.entries(NAMES)) expect(name.test(texts(entry('people', `person_${id}`)).join(' ')), id).toBe(true);
    });

    /* a playthrough a boss at a time, the menus first */
    const steps = [...UNREADS.map(([, state]) => ({ open: 0, state })), ...PLAY_ORDER.map((_, n) => ({ open: n, state: beatenTo(n) })), { open: 8, state: beatenTo(8) }];

    it('Q64REF-05: at every step of a playthrough, no shown entry tells a later turn or names a person not yet met, and none closes again', () => {
        const shownBefore = new Set<string>();
        const problems: string[] = [];
        const missions: ReferenceEntry[] = cat.missions.map(m => ({ id: m.id, title: m.title, notes: [m.where ?? '', m.detail ?? ''], ...(m.revealWhen ? { revealWhen: m.revealWhen } : {}) }));
        for (const { open, state } of steps)
            for (const sec of [...cat.reference, { id: 'missions', title: '', entries: missions }])
                for (const e of sec.entries) {
                    const key = `${sec.id}/${e.id}`;
                    if (reveal(e, state) !== 'met') {
                        if (shownBefore.has(key)) problems.push(`${key} closed again at ${open}`);
                        continue;
                    }
                    shownBefore.add(key);
                    const text = texts(e).join(' \n ');
                    for (const t of TURNS) if (!openAt(t.in, open) && t.pattern.test(text)) problems.push(`${key} tells "${t.id}" with ${open} bosses beaten`);
                    for (const p of Q64_PEOPLE) {
                        const name = NAMES[p.id];
                        if (name && !openAt(p.met, open) && name.test(text)) problems.push(`${key} names ${p.id} with ${open} bosses beaten`);
                    }
                    for (const [word, from] of GATED_WORDS) if (!openAt(from, open) && word.test(text)) problems.push(`${key} names ${word.source} with ${open} bosses beaten`);
                }
        /* the chips and the AI's state summary, drawn or sent whatever the Ref shows */
        for (const { open, state } of steps) {
            const sent = [...cat.chips.flatMap(c => [c.label, c.prompt]), ...(q64Pack.describeState?.(state) ?? [])];
            for (const text of sent) {
                for (const t of TURNS) if (!openAt(t.in, open) && t.pattern.test(text)) problems.push(`"${text}" tells "${t.id}" with ${open} bosses beaten`);
                for (const p of Q64_PEOPLE) if (!openAt(p.met, open) && NAMES[p.id]?.test(text)) problems.push(`"${text}" names ${p.id} with ${open} bosses beaten`);
            }
        }
        expect(problems).toEqual([]);
        expect(shownBefore.size).toBe(cat.reference.flatMap(s => s.entries).length + cat.missions.length);
    });

    it('Q64REF-05: no always-drawn heading, intro, place name or map name tells a turn or names a gated person', () => {
        const drawn = [...cat.reference.flatMap(s => [s.title, s.intro ?? '']), ...section('places').entries.map(e => e.title), ...registryNames(), ...cat.missions.map(m => m.title), ...cat.chips.flatMap(c => [c.label, c.prompt])];
        expect(drawn.filter(t => TURNS.some(x => x.pattern.test(t)) || Object.values(NAMES).some(n => n.test(t)))).toEqual([]);
    });

    it('Q64REF-05: no string the pack draws, the AI’s state summary or the map’s names tells what the game never does here', () => {
        const state = beatenTo(7);
        expect(strings(cat, []).filter(t => HELD_BACK.test(t))).toEqual([]);
        expect((q64Pack.describeState?.(state) ?? []).filter(t => HELD_BACK.test(t))).toEqual([]);
        expect(registryNames().filter(t => HELD_BACK.test(t))).toEqual([]);
    });

    it('Q64REF-05: the sweeps read the steps they claim to, and the lists catch a retelling', () => {
        const all = strings(cat, []);
        expect(all).toContain('Where do I go next?');
        expect(all).toContain('Beat the boss of Bed of Loch Kilderey');
        expect(registryNames()).toContain('Uncharted Realm');
        for (const line of [
            'Shannon was a puppet all along.',
            'Mammon made Shannon to free him.',
            'Epona sealed Mammon away long ago.',
            'Brian destroys Mammon.',
            'Brian rescues his father.',
            'His father is safe at last.',
            'The book is returned to the monastery.',
            'Shannon serves Mammon.',
            'Shannon is an artificial girl.',
            'Lavaar waits in Shamwood.',
            'Shannon was made to free him.',
            'The puppet master Mammon created her.',
            'Mammon is sealed in his world.',
            'Mammon falls at last.',
            'The book returned to its place in the monastery.',
            'The ending follows.',
        ])
            expect(HELD_BACK.test(line), line).toBe(true);
    });

    it('Q64REF-05: the book changes hands in the part for what follows Beigis, not in the throne room’s', () => {
        const handover = TURNS.find(t => t.id === 'the book handed over')?.pattern;
        expect(handover?.test(texts(part('throne')).join(' '))).toBe(false);
        expect(handover?.test(texts(part('beyond')).join(' '))).toBe(true);
    });

    it('Q64REF-05: each turn pattern finds its own retelling in the part allowed to tell it', () => {
        for (const t of TURNS) expect(t.pattern.test(texts(part(t.in)).join(' ')), t.id).toBe(true);
    });
});
