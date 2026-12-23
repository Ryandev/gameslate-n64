import { createEvaluationContext, evaluate, referenceFound, spoilerView, type GameState, type ReferenceEntry } from '@gameslate/sdk';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LEVELS_OPEN_BYTES } from './addresses.js';
import { ANIMALS } from './animals.js';
import { LEVELS } from './levels.js';
import { SSV_CREATURES, type SsvRegion, type SsvStoryPart } from './manual-text.js';
import { PEOPLE_SECTION_ID, REGION_LEVELS, STORY_ORDER, STORY_SECTION_ID } from './manual.js';
import { ssvPack } from './pack.js';
import { ssvState, type SsvRaw } from './source.js';

const cat = ssvPack.catalogue;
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
const part = (p: SsvStoryPart) => entry(STORY_SECTION_ID, `story_${p}`);
const animal = (id: string) => entry(PEOPLE_SECTION_ID, `animal_${id}`);

const PARADE = 31;
const COMPLETED = 0x02;
/* the save's other Progress bits set too, so a gate that read the souvenir or the cells would show */
const OTHER_BITS = 0xf1;

/*
 * The levels open, as determine_available_levels (ui_main_menu.c) builds them from the completed
 * bits, written out apart from manual.ts: level 1 always; a level once the one before it is
 * completed (or it is); a region's first zone once three of the region before are completed;
 * the parade once each region's last zone has given its suit piece.
 */
function openFor(done: ReadonlySet<number>): number[] {
    const open = new Set<number>([1]);
    for (let l = 2; l <= 30; l++) if (done.has(l) || done.has(l - 1)) open.add(l);
    const count = (from: number, to: number) => [...done].filter(l => l >= from && l <= to).length;
    if (count(1, 10) >= 3) open.add(11);
    if (count(11, 17) >= 3) open.add(18);
    if (count(18, 23) >= 3) open.add(24);
    if ([10, 17, 23, 30].every(l => done.has(l))) open.add(PARADE);
    return Array.from({ length: LEVELS_OPEN_BYTES }, (_, i) => (open.has(i + 1) ? 1 : 0));
}

const RAW: SsvRaw = {
    level: 1,
    score: 0,
    levelsOpen: openFor(new Set()),
    loadedLevel: 1,
    ready: 1,
    current: 0,
    animals: null,
    cells: null,
    progress: Array.from({ length: 31 }, () => 0),
    suit: 0,
    visit: null,
};

/** A bank with these levels completed, read in play on `at` (the last of them by default). */
function save(levels: readonly number[], at = levels.at(-1) ?? 1): GameState {
    const done = new Set(levels);
    const progress = Array.from({ length: 31 }, (_, i) => (done.has(i + 1) ? COMPLETED | OTHER_BITS : OTHER_BITS));
    return ssvState({ ...RAW, level: at, loadedLevel: at, progress, levelsOpen: openFor(done) }, 0);
}
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const FRESH = save([]);
const EVERY = save(upTo(31));

/* where the save isn't read: the intro and bank select, each with every bit set so a leaked decode would open everything */
const UNREADS: ReadonlyArray<readonly [string, GameState]> = [
    ['the intro', ssvState({ ...RAW, level: 0x24, progress: Array.from({ length: 31 }, () => 0xff), levelsOpen: Array.from({ length: 31 }, () => 1) }, 0)],
    ['bank select', ssvState({ ...RAW, level: 0x00, progress: Array.from({ length: 31 }, () => 0xff), levelsOpen: Array.from({ length: 31 }, () => 1) }, 0)],
];

const reveal = (e: { revealWhen?: ReferenceEntry['revealWhen'] }, s: GameState) => (e.revealWhen ? evaluate(e.revealWhen, s, createEvaluationContext(cat, s)) : 'met');
const views = (e: ReferenceEntry, s: GameState) => {
    const ctx = createEvaluationContext(cat, s);
    return (['found', 'left', 'all'] as const).map(level =>
        spoilerView(level, { found: referenceFound(e, s, ctx), safe: e.revealWhen ? evaluate(e.revealWhen, s, ctx) : undefined, kind: 'title' }),
    );
};

const MANUAL_SECTIONS = ['backstory', STORY_SECTION_ID, PEOPLE_SECTION_ID, 'how_to_play'];
const manual = () => cat.reference.filter(s => MANUAL_SECTIONS.includes(s.id));
const texts = (e: ReferenceEntry) => [e.title, e.summary ?? '', e.where ?? '', ...(e.notes ?? []), ...(e.rows ?? []).flatMap(r => [r.label, r.detail])];
const SUMMARY_MAX_CHARS = 64;

describe("SSVREF-01: Ref reads like the game's manual", () => {
    it('SSVREF-01: follows the Levels section in a manual’s order', () => expect(cat.reference.map(s => s.id)).toEqual(['levels', ...MANUAL_SECTIONS]));

    it('SSVREF-01: titles every person and animal "Name, the description", with a Where line', () => {
        const people = section(PEOPLE_SECTION_ID).entries;
        expect(people).toHaveLength(2 + 32);
        for (const e of people) {
            expect(e.title, e.id).toMatch(/^[^,]+, the [^,]+$/);
            expect(e.where, e.id).toBeTruthy();
        }
    });

    it('SSVREF-01: keeps every summary to one short line', () => {
        const entries = manual().flatMap(s => s.entries);
        expect(entries.filter(e => !e.summary || e.summary.length > SUMMARY_MAX_CHARS || e.summary.includes('\n')).map(e => e.id)).toEqual([]);
    });
});

/* the zones each part waits for, by level byte: the spec's own table, kept apart from manual.ts's */
const OPENS_ON: Readonly<Record<Exclude<SsvStoryPart, 'start'>, readonly number[]>> = {
    euro: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    arctic: [11, 12, 13, 14, 15, 16, 17],
    jungle: [18, 19, 20, 21, 22, 23],
    desert: [24, 25, 26, 27, 28, 29, 30],
    whole: upTo(30),
};
const GATED_PARTS = Object.keys(OPENS_ON) as ReadonlyArray<Exclude<SsvStoryPart, 'start'>>;

describe('SSVREF-02: the story so far opens a region at a time', () => {
    it('SSVREF-02: has a start part, a part per region and one for the four together', () => {
        expect(STORY_ORDER).toEqual(['start', 'euro', 'arctic', 'jungle', 'desert', 'whole']);
        expect(section(STORY_SECTION_ID).entries.map(e => e.id)).toEqual(STORY_ORDER.map(p => `story_${p}`));
        expect(Object.entries(REGION_LEVELS)).toEqual(Object.entries(OPENS_ON).filter(([p]) => p !== 'whole'));
        expect(part('start').revealWhen).toBeUndefined();
    });

    it('SSVREF-02: on a fresh bank, draws the start part at every level and the rest as "?" at level 2, at level 1 not at all', () => {
        expect(views(part('start'), FRESH)).toEqual(['shown', 'shown', 'shown']);
        for (const p of GATED_PARTS) expect(views(part(p), FRESH), p).toEqual(['withheld', 'masked', 'shown']);
    });

    it.each(GATED_PARTS)('SSVREF-02: %s opens once every zone it waits for is completed', p => {
        expect(reveal(part(p), save(OPENS_ON[p]))).toBe('met');
        /* its last zone alone, which the game can't set without the rest, still holds it back */
        expect(reveal(part(p), save([OPENS_ON[p].at(-1) ?? 0]))).toBe(OPENS_ON[p].length === 1 ? 'met' : 'unmet');
    });

    /* every part's chain with one link knocked out, by index, every other zone of the game completed */
    const knocks = GATED_PARTS.flatMap(p => OPENS_ON[p].map(missing => [p, missing] as const));
    it.each(knocks)('SSVREF-02: %s stays back with zone %i not completed and every other zone done', (p, missing) => {
        expect(reveal(part(p), save(upTo(31).filter(l => l !== missing), 1))).toBe('unmet');
    });

    it('SSVREF-02: each region’s part stands alone: another region done opens nothing of it', () => {
        for (const p of ['euro', 'arctic', 'jungle', 'desert'] as const)
            for (const other of ['euro', 'arctic', 'jungle', 'desert'] as const)
                if (other !== p) expect(reveal(part(p), save(OPENS_ON[other])), `${p} on ${other}`).toBe('unmet');
    });

    it('SSVREF-02: the parade completed opens nothing more than the thirty zones before it', () => {
        const all = cat.reference.flatMap(s => s.entries);
        const shown = (s: GameState) => all.filter(e => reveal(e, s) === 'met').map(e => e.id);
        expect(shown(EVERY)).toEqual(shown(save(upTo(30))));
        expect(shown(EVERY)).toContain('story_whole');
    });

    it.each(UNREADS)('SSVREF-02: holds every gated entry back on %s, where the save is unread', (_, state) => {
        const gated = manual()
            .flatMap(s => s.entries)
            .filter(e => e.revealWhen);
        expect(gated.length).toBe(5 + 22);
        for (const e of gated) {
            expect(reveal(e, state), e.id).toBe('unknown');
            expect(views(e, state), e.id).toEqual(['withheld', 'masked', 'shown']);
        }
    });
});

/* each animal's region, by id, as literals */
const REGION_OF: Readonly<Record<string, SsvRegion>> = {
    dog: 'euro',
    sheep: 'euro',
    ram: 'euro',
    mouse: 'euro',
    racing_dog: 'euro',
    racing_fox: 'euro',
    bear: 'euro',
    rat: 'euro',
    king_rat: 'euro',
    flying_dog: 'euro',
    penguin: 'arctic',
    king_penguin: 'arctic',
    husky: 'arctic',
    rabbit: 'arctic',
    walrus: 'arctic',
    cod: 'arctic',
    polar_bear: 'arctic',
    seagull: 'arctic',
    elephant: 'jungle',
    tortoise: 'jungle',
    hyena: 'jungle',
    piranha: 'jungle',
    hippo: 'jungle',
    gorilla: 'jungle',
    lion: 'jungle',
    parrot: 'jungle',
    chameleon: 'jungle',
    desert_fox: 'desert',
    vulture: 'desert',
    camel: 'desert',
    scorpion: 'desert',
    kangaroo: 'desert',
};
/* the zones that open each region's first zone (three of the region before, the fewest the game takes) */
const REGION_OPENS_AFTER: Readonly<Record<SsvRegion, readonly number[]>> = {
    euro: [],
    arctic: [1, 2, 3],
    jungle: [1, 2, 3, 11, 12, 13],
    desert: [1, 2, 3, 11, 12, 13, 18, 19, 20],
};

/* a bank read in play with these levels completed and these open bytes on, set apart from each other */
function bank(completed: readonly number[], open: readonly number[]): GameState {
    const progress = Array.from({ length: 31 }, (_, i) => (completed.includes(i + 1) ? COMPLETED | OTHER_BITS : OTHER_BITS));
    const levelsOpen = Array.from({ length: LEVELS_OPEN_BYTES }, (_, i) => (open.includes(i + 1) ? 1 : 0));
    return ssvState({ ...RAW, progress, levelsOpen }, 0);
}

describe('SSVREF-03: people and creatures', () => {
    it.each([
        ['arctic', 'penguin', 11],
        ['jungle', 'hyena', 18],
        ['desert', 'camel', 24],
    ] as const)('SSVREF-03: %s’s animals open on the open byte of its first zone alone, not on completed zones', (_, id, first) => {
        expect(reveal(animal(id), bank([], [1, first]))).toBe('met');
        expect(reveal(animal(id), bank(upTo(30), [1]))).toBe('unmet');
        expect(views(animal(id), FRESH)).toEqual(['withheld', 'masked', 'shown']);
    });

    it('SSVREF-03: any three Euro Eden zones open the Arctic’s animals, as the game opens Snow Joke', () => {
        expect(reveal(animal('husky'), save([4, 7, 9]))).toBe('met');
        expect(reveal(animal('husky'), save([4, 7]))).toBe('unmet');
    });

    it('SSVREF-03: names Evo and Dan Danger from the start', () => {
        expect(section(PEOPLE_SECTION_ID).entries.slice(0, 2).map(e => [e.id, e.revealWhen])).toEqual([
            ['person_evo', undefined],
            ['person_dan', undefined],
        ]);
    });

    it('SSVREF-03: names each animal as the map’s dots do, but Kangaroo, which stands for the pogo and the boxing kangaroo', () =>
        expect(SSV_CREATURES.map(c => c.title.split(', the ')[0] ?? '').filter(name => ![...ANIMALS.values()].includes(name))).toEqual(['Kangaroo']));

    it('SSVREF-03: lists every animal under its region', () => expect(Object.fromEntries(SSV_CREATURES.map(c => [c.id, c.region]))).toEqual(REGION_OF));

    it.each(Object.entries(REGION_OF))('SSVREF-03: %s waits for its region’s first zone to open', (id, region) => {
        const opens = REGION_OPENS_AFTER[region];
        expect(reveal(animal(id), FRESH)).toBe(region === 'euro' ? 'met' : 'unmet');
        expect(reveal(animal(id), save(opens))).toBe('met');
        /* a zone short: two of the region before */
        if (opens.length > 0) expect(reveal(animal(id), save(opens.slice(0, -1)))).toBe('unmet');
    });
});

describe('SSVREF-04: How to Play', () => {
    const rows = (id: string) => (entry('how_to_play', `how_${id}`).rows ?? []).map(r => [r.label, r.detail]);

    it('SSVREF-04: shows the controller, hosts, energy, a zone, opening the station and saving, from the start', () =>
        expect(section('how_to_play').entries.map(e => [e.id, e.revealWhen])).toEqual([
            ['how_controls', undefined],
            ['how_hosts', undefined],
            ['how_energy', undefined],
            ['how_zones', undefined],
            ['how_opening', undefined],
            ['how_saving', undefined],
        ]));

    it('SSVREF-04: gives each button its own job, as the booklet’s picture and the decomp agree', () =>
        expect(rows('controls')).toEqual([
            ['Control Stick', 'Move.'],
            ['A Button', 'The host’s first move.'],
            ['B Button', 'The host’s second move.'],
            ['R Button', 'Jump out of the host, or into another.'],
            ['Z Button', 'Look through the host’s eyes, and back.'],
            ['C Up', 'Pull the camera back.'],
            ['C Down', 'Bring the camera in.'],
            ['C Left / C Right', 'Swing the camera round.'],
            ['START', 'Pause.'],
        ]));

    it('SSVREF-04: opens zones and regions as determine_available_levels does', () =>
        expect(rows('opening')).toEqual([
            ['Within a region', 'Each zone opens when the one before it is cleared.'],
            ['The next region', 'Its first zone opens after any three of the region before.'],
            ['Zone select', 'Pick any zone open, cleared ones too, to play again.'],
            ['Last of all', 'The control room, once every region is cleared.'],
        ]));
});

/* each animal's name in text, whole words, singular or plural, to find before its region opens */
const NAMES: Readonly<Record<string, RegExp>> = {
    penguin: /\bpenguins?\b/i,
    king_penguin: /\bking penguins?\b/i,
    husky: /\bhusk(y|ies)\b/i,
    rabbit: /\brabbits?\b/i,
    walrus: /\bwalrus(es)?\b/i,
    cod: /\bcods?\b/i,
    polar_bear: /\bpolar bears?\b/i,
    seagull: /\bseagulls?\b/i,
    elephant: /\belephants?\b/i,
    tortoise: /\btortoises?\b/i,
    hyena: /\bhyenas?\b/i,
    piranha: /\bpiranhas?\b/i,
    hippo: /\bhippos?\b/i,
    gorilla: /\bgorillas?\b/i,
    lion: /\blions?\b/i,
    parrot: /\bparrots?\b/i,
    chameleon: /\bchameleons?\b/i,
    desert_fox: /\bdesert fox(es)?\b/i,
    vulture: /\bvultures?\b/i,
    camel: /\bcamels?\b/i,
    scorpion: /\bscorpions?\b/i,
    kangaroo: /\bkangaroos?\b/i,
};

/*
 * The level titles are drawn at every level (Levels, the missions), and one names an animal of
 * a later region ("Penguin Playpen"): they are taken out of a text before the names are looked
 * for, and the title that does is pinned here.
 */
const TITLES_NAMING_ANIMALS = [...LEVELS.values()].filter(t => Object.values(NAMES).some(n => n.test(t)));
const withoutTitles = (text: string) => [...LEVELS.values()].reduce((t, title) => t.split(title).join(' '), text);

/* the suit's pieces and colours, told only in the part for the four regions together */
const SUIT = /\b(torso|heads?|arms?|legs?|pieces?)\b|\b(bronze|silver|gold)\b|\b(is|are|whole) (whole|complete|together)\b|\bwhole again\b|\b(return\w*|restor\w*|rebuil\w*|reassembl\w*)\b/i;

/* what no string the pack draws tells, gated or not: who runs the station, and how the last zone ends */
const HELD_BACK =
    /\bbrains?\b|\bshrink\w*|\bnew york\b|\bstatue of liberty\b|\bmastermind\b|\bvillain\w*|\b(crash\w*|land\w*|fall\w*|hit\w*|smash\w*)\b[^.]*\b(into|on|in) (the )?earth\b|\bearth\b[^.]*\b(saved|safe|hit|struck|crashed)\b|\bevery animal\b[^.]*\b(back|again|return\w*)\b|\bprofessor cheese\b|\bworld president\b|\bending\b|\bscientists?\b|\bboss\w*|\bowner\b|\bruns the station\b|\bin charge\b|\bends?\b|\bfinale\b|\bplunge\w*|\bspared\b/i;

/* every string the pack draws, but ids, conditions and pictures */
const SKIP = new Set(['id', 'icon', 'flag', 'counter', 'has', 'locationId', 'item', 'needs', 'slots', 'counters', 'location', 'count', 'max', 'role', 'set', 'kind']);
const CONDITIONS = new Set(['done', 'revealWhen', 'collectedBy', 'when', 'availableWhen', 'hiddenWhen', 'failed']);
function strings(v: unknown, out: string[]): string[] {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) for (const x of v) strings(x, out);
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!SKIP.has(k) && !CONDITIONS.has(k)) strings(x, out);
    return out;
}
const REGISTRY = path.join(import.meta.dirname, '..', 'registry', 'games', 'space-station-silicon-valley');
const registryStrings = () => fs.readdirSync(REGISTRY).flatMap(f => strings(JSON.parse(fs.readFileSync(path.join(REGISTRY, f), 'utf8')), []));

/*
 * Two orders of play, each zone entered only once it is open (openFor): straight through, and
 * hopping to each new region after its first three zones.
 */
const STRAIGHT = upTo(31);
const HOPPING = [1, 2, 3, 11, 12, 13, 18, 19, 20, 24, 25, 26, 27, 28, 29, 30, 4, 5, 6, 7, 8, 9, 10, 14, 15, 16, 17, 21, 22, 23, 31];

const regionOpen = (region: SsvRegion, done: ReadonlySet<number>) => {
    const first = REGION_LEVELS[region][0] ?? 0;
    return openFor(done)[first - 1] === 1;
};
const partOpen = (p: SsvStoryPart, done: ReadonlySet<number>) => p === 'start' || OPENS_ON[p].every(l => done.has(l));

function sweep(order: readonly number[]): string[] {
    const problems: string[] = [];
    const shownBefore = new Set<string>();
    const missions: ReferenceEntry[] = cat.missions.map(m => ({ id: m.id, title: m.title, notes: [m.where ?? '', m.detail ?? ''], ...(m.revealWhen ? { revealWhen: m.revealWhen } : {}) }));
    const steps = [...UNREADS.map(([, state]) => ({ done: new Set<number>(), state })), ...order.map((_, k) => ({ done: new Set(order.slice(0, k + 1)), state: save(order.slice(0, k + 1)) }))];
    order.forEach((level, k) => {
        if (openFor(new Set(order.slice(0, k)))[level - 1] !== 1) problems.push(`zone ${level} played before it opened`);
    });
    for (const { done, state } of steps) {
        const check = (where: string, text: string) => {
            const plain = withoutTitles(text);
            for (const c of SSV_CREATURES) {
                const name = NAMES[c.id];
                if (name && !regionOpen(c.region, done) && name.test(plain)) problems.push(`${where} names ${c.id} with ${[...done].join(',')} done`);
            }
            if (!partOpen('whole', done) && SUIT.test(text)) problems.push(`${where} tells the suit with ${[...done].join(',')} done`);
        };
        for (const sec of [...cat.reference, { id: 'missions', title: '', entries: missions }])
            for (const e of sec.entries) {
                const key = `${sec.id}/${e.id}`;
                if (reveal(e, state) !== 'met') {
                    if (shownBefore.has(key)) problems.push(`${key} closed again`);
                    continue;
                }
                shownBefore.add(key);
                check(key, texts(e).join(' \n '));
            }
        for (const text of [...cat.reference.flatMap(sec => [sec.title, sec.intro ?? '']), ...cat.chips.flatMap(c => [c.label, c.prompt]), ...(ssvPack.describeState?.(state) ?? [])])
            check(`"${text}"`, text);
    }
    if (shownBefore.size !== cat.reference.flatMap(s => s.entries).length + cat.missions.length) problems.push(`only ${shownBefore.size} entries ever shown`);
    return problems;
}

/* every line the manual draws, word for word, by section: an edited line fails until someone has read it again for spoilers and copying */
const MANUAL_LINES: Readonly<Record<string, readonly string[]>> = {
    backstory: [
        'The job',
        'Find out why a lost space station is bearing down on Earth.',
        'Who goes',
        'Dan Danger and his robot partner, Evo.',
        'Silicon Valley',
        'A station stocked with robot animals in 2001, lost a thousand years from its first day up.',
        'Seen again',
        'Out past Uranus.',
        'The four regions',
        'Four lands under one roof, cleared zone by zone.',
        'Euro Eden',
        'Ten zones, from Smashing Start.',
        'Arctic Kingdom',
        'Seven zones, from Snow Joke.',
        'Jungle Safari',
        'Six zones, from Jungle Japes.',
        'Desert Adventure',
        'Seven zones, from Fun In The Sun.',
    ],
    story_so_far: [
        'After the crash',
        'The landing wrecks the ship and leaves Evo a bare chip.',
        'Evo, landed',
        'Left no bigger than a microchip.',
        'Dan, landed',
        'Stuck fast in the wreck.',
        'Lost',
        'Evo’s shell suit, broken up and spread about the station.',
        'First stop',
        'Smashing Start, in Euro Eden.',
        'Euro Eden crossed',
        'All ten of its zones behind Evo.',
        'From',
        'Smashing Start.',
        'To',
        'Give A Dog A Bonus, flown as a flying dog.',
        'On the way',
        'Fat Bear Mountain, The Engine Room and a rat-run of sewers.',
        'Arctic Kingdom crossed',
        'All seven of its zones behind Evo.',
        'From',
        'Snow Joke.',
        'To',
        'Walrace 64, a race with Evo as one of the walruses.',
        'On the way',
        'Pinball Blizzard, Hoppa Choppa and Something Fishy.',
        'Jungle Safari crossed',
        'All six of its zones behind Evo.',
        'From',
        'Jungle Japes.',
        'To',
        'Evo’s Escape.',
        'On the way',
        'Swamp Of Eternal Stench and Weight For It!',
        'Desert Adventure crossed',
        'All seven of its zones behind Evo.',
        'From',
        'Fun In The Sun.',
        'To',
        'Punch up Pyramid, a boxing ring.',
        'On the way',
        'Borassic Park, Whirlwind Tour and Shifting Sands.',
        'Evo in one piece',
        'The four regions are cleared, and the suit is whole.',
        'Shell suit',
        'Torso, head, arms and legs, each back from a region’s last zone.',
        'Open now',
        'Big Celebration Parade.',
        'Suit colour',
        'Bronze with under 200 power cells kept, silver with under 390, gold with all 390.',
    ],
    people: [
        'Evo, the robot',
        'You: a robot riding the animals.',
        'In whichever animal you have taken over.',
        'Dan Danger, the human partner',
        'Sets each zone’s goals over the radio.',
        'In the wreck of their ship.',
        'Dog, the farm dog',
        'Goes on foot.',
        'Euro Eden.',
        'In water',
        'Floats.',
        'Sheep, the woolly one',
        'Goes on foot.',
        'Euro Eden.',
        'In water',
        'Floats.',
        'Ram, the horned sheep',
        'Goes on foot.',
        'Euro Eden.',
        'In water',
        'Floats.',
        'Kin',
        'On a spring: the springy ram.',
        'Racing mouse, the mouse racer',
        'Rolls or slides rather than walks.',
        'Euro Eden.',
        'In water',
        'Floats, but the water harms it.',
        'Racing dog, the dog on wheels',
        'Rolls or slides rather than walks.',
        'Euro Eden.',
        'In water',
        'Floats.',
        'Racing fox, the fox on wheels',
        'Rolls or slides rather than walks.',
        'Euro Eden.',
        'In water',
        'Floats.',
        'Bear, the brown bear',
        'Goes on foot.',
        'Euro Eden.',
        'In water',
        'Floats, but the water harms it.',
        'Rat, the sewer rat',
        'Rolls or slides rather than walks.',
        'Euro Eden.',
        'In water',
        'Sinks.',
        'King rat, the rats’ king',
        'Rolls or slides rather than walks.',
        'Euro Eden.',
        'In water',
        'Sinks.',
        'Flying dog, the dog with wings',
        'Flies like a plane.',
        'Euro Eden.',
        'Penguin, the flightless bird',
        'Goes on foot.',
        'Arctic Kingdom.',
        'In water',
        'Floats.',
        'King penguin, the penguins’ king',
        'Goes on foot.',
        'Arctic Kingdom.',
        'In water',
        'Floats.',
        'Husky, the sled dog',
        'Goes on foot.',
        'Arctic Kingdom.',
        'In water',
        'Floats.',
        'Kin',
        'On skis: the ski husky, which the water harms.',
        'Rabbit, the snow hopper',
        'Bounces about on a spring.',
        'Arctic Kingdom.',
        'In water',
        'Floats.',
        'Kin',
        'With a rotor: the heli-rabbit.',
        'Walrus, the tusker',
        'Rolls or slides rather than walks.',
        'Arctic Kingdom.',
        'In water',
        'Floats.',
        'Cool cod, the fish',
        'Lives in the water.',
        'Arctic Kingdom.',
        'In water',
        'Swims.',
        'Polar bear, the white bear',
        'Goes on foot.',
        'Arctic Kingdom.',
        'In water',
        'Sinks, and walks the bottom.',
        'Kin',
        'On tank tracks: the polar tank.',
        'Seagull, the sea bird',
        'Flaps into the air.',
        'Arctic Kingdom.',
        'In water',
        'Floats.',
        'Elephant, the tusked giant',
        'Goes on foot.',
        'Jungle Safari.',
        'In water',
        'Sinks, and walks the bottom.',
        'Tortoise tank, the tortoise on tracks',
        'Rolls or slides rather than walks.',
        'Jungle Safari.',
        'In water',
        'Sinks.',
        'Kin',
        'Built for speed: the racing tortoise.',
        'Hyena, the scavenger',
        'Goes on foot.',
        'Jungle Safari.',
        'In water',
        'Floats.',
        'Kin',
        'On a motorbike: the hyena biker.',
        'Piranha, the river fish',
        'Lives in the water.',
        'Jungle Safari.',
        'In water',
        'Swims.',
        'Hippo, the river horse',
        'Goes on foot.',
        'Jungle Safari.',
        'In water',
        'Sinks, and walks the bottom.',
        'Gorilla, the great ape',
        'Goes on foot.',
        'Jungle Safari.',
        'In water',
        'Floats.',
        'Lion, the big cat',
        'Goes on foot.',
        'Jungle Safari.',
        'In water',
        'Floats.',
        'Parrot, the jungle bird',
        'Flaps into the air.',
        'Jungle Safari.',
        'In water',
        'Floats.',
        'Chameleon, the lizard',
        'Goes on foot.',
        'Jungle Safari.',
        'In water',
        'Floats, but the water harms it.',
        'Desert fox, the sand fox',
        'Goes on foot.',
        'Desert Adventure.',
        'In water',
        'Floats, but the water harms it.',
        'Kin',
        'Armed: the armed desert fox.',
        'Vulture, the carrion bird',
        'Flaps into the air.',
        'Desert Adventure.',
        'In water',
        'Floats.',
        'Camel, the humped one',
        'Goes on foot.',
        'Desert Adventure.',
        'In water',
        'Floats.',
        'Kin',
        'With a gun on its back: the cannon camel.',
        'Scorpion, the desert crawler',
        'Goes on foot.',
        'Desert Adventure.',
        'In water',
        'Floats, but the water harms it.',
        'Kangaroo, the pogo jumper',
        'Bounces about on a spring.',
        'Desert Adventure.',
        'In water',
        'Floats.',
        'Kin',
        'In the ring: the boxing kangaroo.',
    ],
    how_to_play: [
        'The controller',
        'Your host’s two moves sit on A and B.',
        'Control Stick',
        'Move.',
        'A Button',
        'The host’s first move.',
        'B Button',
        'The host’s second move.',
        'R Button',
        'Jump out of the host, or into another.',
        'Z Button',
        'Look through the host’s eyes, and back.',
        'C Up',
        'Pull the camera back.',
        'C Down',
        'Bring the camera in.',
        'C Left / C Right',
        'Swing the camera round.',
        'START',
        'Pause.',
        'Taking over animals',
        'Beat an animal, then hop inside it.',
        'How',
        'Knock it out, then press R to jump across to it.',
        'Between hosts',
        'Keep the trip short: the bare chip is fragile.',
        'Each kind',
        'Two moves of its own; some cross water, some fly, some sink.',
        'Power',
        'A move may run down; the two lights on screen show what each has left.',
        'Terminals',
        'The station’s file on whatever you are riding.',
        'Energy',
        'Keep the green bar up.',
        'Refills',
        'Smash crates for energy power-ups, and pick up those lying about.',
        'Their bar',
        'Blue, for the animal you are fighting.',
        'Your bar',
        'Green; red is a warning, and out means death.',
        'A zone',
        'Do what Dan’s brief asks, then leave by the exit.',
        'Brief',
        'Dan’s list of goals, shown before the zone and again from the pause menu.',
        'Exit',
        'A teleporter that stays dead until Dan’s goals are all done; you arrive by another.',
        'Power cells',
        'Purple, 15 in most zones; the more you keep, the better for Evo.',
        'Souvenir',
        'One hidden somewhere in most zones, worth taking home.',
        'Cameras',
        'In many zones, a look over the whole zone from the air.',
        'Opening the station',
        'Clear three zones of a region to open the next.',
        'Within a region',
        'Each zone opens when the one before it is cleared.',
        'The next region',
        'Its first zone opens after any three of the region before.',
        'Zone select',
        'Pick any zone open, cleared ones too, to play again.',
        'Last of all',
        'The control room, once every region is cleared.',
        'Saving',
        'Each zone you clear goes into your bank at once.',
        'Banks',
        'Four save slots, picked at the start.',
        'Copy and delete',
        'From the bank screen, each asking you to confirm.',
    ],
};

describe('SSVREF-05: nothing is told before its region, and the ending never', () => {
    it('SSVREF-05: lists a name for every animal of a later region, each found in its own entry', () => {
        expect(Object.keys(NAMES)).toEqual(SSV_CREATURES.filter(c => c.region !== 'euro').map(c => c.id));
        for (const [id, name] of Object.entries(NAMES)) expect(name.test(texts(animal(id)).join(' ')), id).toBe(true);
        expect(TITLES_NAMING_ANIMALS).toEqual(['Penguin Playpen']);
    });

    it.each([
        ['straight through', STRAIGHT],
        ['hopping regions', HOPPING],
    ])('SSVREF-05: played %s, no shown entry names an animal of a region not open or tells the suit, and none closes again', (_, order) =>
        expect(sweep(order)).toEqual([]));

    it('SSVREF-05: the suit is told in the part for the four regions together, and the turn list finds it', () => {
        expect(SUIT.test(texts(part('whole')).join(' '))).toBe(true);
        for (const p of STORY_ORDER.filter(x => x !== 'whole')) expect(SUIT.test(texts(part(p)).join(' ')), p).toBe(false);
        for (const line of ['Evo gets his torso back.', 'The head is back on.', 'The suit is whole again.', 'A gold suit awaits.', 'His arms are back.', 'Euro Eden gives Evo his legs.', 'Prize: the head.', 'Arctic Kingdom ends with Evo’s arms.', 'His legs return.', 'The four pieces come home.', 'Evo’s legs are restored.', 'Evo is whole again.', 'The shell is rebuilt.']) expect(SUIT.test(line), line).toBe(true);
    });

    it('SSVREF-05: no string the pack draws, the AI’s state summary, the registry or the dot labels tells who runs the station or how the last zone ends', () => {
        expect(strings(cat, []).filter(t => HELD_BACK.test(t))).toEqual([]);
        for (const s of [FRESH, save(upTo(30)), EVERY]) expect((ssvPack.describeState?.(s) ?? []).filter(t => HELD_BACK.test(t))).toEqual([]);
        expect(registryStrings().filter(t => HELD_BACK.test(t))).toEqual([]);
        expect([...ANIMALS.values()].filter(t => HELD_BACK.test(t))).toEqual([]);
    });

    it('SSVREF-05: the sweeps read what they claim to, and the held-back list catches a retelling', () => {
        const all = strings(cat, []);
        expect(all).toContain('Stuck here?');
        expect(all).toContain('Penguin Playpen');
        expect(all).toContain('Evo in one piece');
        expect(registryStrings().length).toBeGreaterThan(0);
        for (const line of [
            'An evil brain runs the station.',
            'It fires a shrink ray at Earth.',
            'The station crashes into the Earth.',
            'It lands in New York.',
            'Every animal you beat comes back for the parade.',
            'The villain waits in the control room.',
            'Earth is saved.',
            'A mad scientist runs the station.',
            'The boss is waiting in the control room.',
            'It ends in a parade.',
            'The finale is a parade.',
            'The station plunges to Earth.',
            'Earth is spared.',
        ])
            expect(HELD_BACK.test(line), line).toBe(true);
    });

    it('SSVREF-05: every manual heading and intro is the one read for spoilers and copying, word for word', () =>
        expect(manual().map(sec => [sec.id, sec.title, sec.intro])).toEqual([
            ['backstory', 'Backstory', undefined],
            [STORY_SECTION_ID, 'The Story So Far', 'A region’s part opens once every zone in it is completed.'],
            [PEOPLE_SECTION_ID, 'People and Creatures', 'Evo and Dan, then the animals by region, each region’s once its first zone opens.'],
            ['how_to_play', 'How to Play', 'The buttons, taking over animals, energy, a zone’s goals, opening the station and saving.'],
        ]));

    it('SSVREF-05: every section holds only the lines read for spoilers and copying, word for word', () =>
        expect(Object.fromEntries(manual().map(sec => [sec.id, sec.entries.flatMap(e => texts(e).filter(t => t !== ''))]))).toEqual(MANUAL_LINES));
});
