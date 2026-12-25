import { createEvaluationContext, evaluate, referenceFound, spoilerView, type GameState, type ReferenceEntry } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C } from './addresses.js';
import { DKR_PEOPLE, type DkrStoryPart } from './manual-text.js';
import { DKR_STORY_SECTION_ID, storyEntryId } from './manual.js';
import { dkrPack } from './pack.js';
import { dkrState, type DkrRaw, type DkrSave } from './source.js';
import { DKR_RACES, WORLD_IDS } from './tracks.js';

const cat = dkrPack.catalogue;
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
const story = () => section(DKR_STORY_SECTION_ID).entries;
const part = (p: DkrStoryPart) => entry(DKR_STORY_SECTION_ID, storyEntryId(p));

/* the four worlds with a key, their bosses, and the world ids the save's bits are by (literals: the test's own copy) */
type DoorWorld = 'dino' | 'sherbet' | 'snowflake' | 'dragon';
const WORLDS: readonly DoorWorld[] = ['dino', 'sherbet', 'snowflake', 'dragon'];
const BOSS: Readonly<Record<DoorWorld, string>> = { dino: 'Tricky', sherbet: 'Bubbler', snowflake: 'Bluey', dragon: 'Smokey' };
const racesOf = (world: string) => DKR_RACES.filter(r => r.world === world).map(r => r.mapId);

/*
 * An adventure file as the source streams it, decoded through dkrState in Central Area with the
 * file in play, as the live pack reads it. `Progress` is what a playthrough has done; each knock-out
 * below removes one thing the game asks for before a part.
 */
interface Progress {
    readonly bosses: readonly DoorWorld[];
    readonly rematches: readonly DoorWorld[];
    readonly wizpig?: boolean;
    readonly trophies?: boolean;
    readonly future?: boolean;
}
type Index = 0 | 1 | 2 | 3;
const INDEXES: readonly Index[] = [0, 1, 2, 3];
type Knock = 'none' | `win:${DoorWorld}:${Index}` | `boss:${DoorWorld}` | `silver:${DoorWorld}:${Index}` | `rematch:${DoorWorld}` | 'amulet' | 'wizpig' | `trophy:${DoorWorld}` | 'future';

function saveOf(p: Progress, knock: Knock = 'none'): DkrSave {
    const course = Array<number>(C.ASSET_LEVEL_HEADERS_COUNT).fill(0);
    let bosses = 0;
    let trophies = 0;
    for (const w of p.bosses) {
        racesOf(w).forEach((id, i) => {
            if (knock !== `win:${w}:${i}`) course[id] = (course[id] ?? 0) | C.RACE_CLEARED;
        });
        if (knock !== `boss:${w}`) bosses |= 1 << WORLD_IDS[w];
    }
    for (const w of p.rematches) {
        racesOf(w).forEach((id, i) => {
            if (knock !== `silver:${w}:${i}`) course[id] = (course[id] ?? 0) | C.RACE_CLEARED_SILVER_COINS;
        });
        if (knock !== `rematch:${w}`) bosses |= 1 << (WORLD_IDS[w] + 6);
    }
    if (p.wizpig && knock !== 'wizpig') bosses |= 1 << WORLD_IDS.central;
    if (p.trophies) for (const w of WORLDS) trophies |= (knock === `trophy:${w}` ? 2 : 3) << ((WORLD_IDS[w] - 1) * 2);
    const future = racesOf('future')[2];
    if (p.future && knock !== 'future' && future !== undefined) course[future] = (course[future] ?? 0) | C.RACE_CLEARED;
    const pieces = p.rematches.length - (knock === 'amulet' ? 1 : 0);
    return { balloons: Array<number>(6).fill(0), courseFlags: course, keys: 0, bosses, trophies, tajFlags: 0, ttAmulet: 0, wizpigAmulet: pieces, cutsceneFlags: 0 };
}

const RAW: DkrRaw = {
    gameMode: C.GAMEMODE_INGAME,
    menuId: 0,
    loading: false,
    paused: false,
    mapId: C.ASSET_LEVEL_CENTRALAREAHUB,
    tracksMode: false,
    player: { x: 0, y: 0, z: 0, yaw: 0, characterId: C.CHARACTER_TIMBER, vehicleId: C.VEHICLE_CAR, lap: 0, racePosition: 1, bananas: 0 },
    rivals: [],
    save: saveOf({ bosses: [], rematches: [] }),
};
const state = (p: Progress, knock: Knock = 'none'): GameState => dkrState({ ...RAW, save: saveOf(p, knock) }, 0);
const FRESH = state({ bosses: [], rematches: [] });
/* Tracks mode merges every file, and the menus have none chosen: the file isn't read */
const TRACKS = dkrState({ ...RAW, tracksMode: true, save: saveOf({ bosses: WORLDS, rematches: WORLDS, wizpig: true, trophies: true, future: true }) }, 0);
const MENUS = dkrState({ ...RAW, gameMode: C.GAMEMODE_MENU }, 0);
const ALL_REMATCHES: Progress = { bosses: WORLDS, rematches: WORLDS };

/* everything the game asks for before each part, as knock-outs: each one alone must hold the part back */
const bossKnocks = (w: DoorWorld): Knock[] => [...INDEXES.map(i => `win:${w}:${i}` as const), `boss:${w}`];
const rematchKnocks = (w: DoorWorld): Knock[] => [...bossKnocks(w), ...INDEXES.map(i => `silver:${w}:${i}` as const), `rematch:${w}`];
const doorKnocks: Knock[] = [...WORLDS.flatMap(rematchKnocks), 'amulet'];
const lostKnocks: Knock[] = [...doorKnocks, 'wizpig'];
const futureKnocks: Knock[] = [...lostKnocks, ...WORLDS.map(w => `trophy:${w}` as const), 'future'];
const CHAINS: ReadonlyArray<readonly [DkrStoryPart, Progress, readonly Knock[]]> = [
    ...WORLDS.flatMap(w => [[`boss_${w}`, { bosses: [w], rematches: [] }, bossKnocks(w)] as const, [`rematch_${w}`, { bosses: [w], rematches: [w] }, rematchKnocks(w)] as const]),
    ['wizpig_door', { bosses: WORLDS, rematches: WORLDS }, doorKnocks],
    ['wizpig_lost', { bosses: WORLDS, rematches: WORLDS, wizpig: true }, lostKnocks],
    ['future', { bosses: WORLDS, rematches: WORLDS, wizpig: true, trophies: true, future: true }, futureKnocks],
];

const reveal = (e: ReferenceEntry, s: GameState) => (e.revealWhen ? evaluate(e.revealWhen, s, createEvaluationContext(cat, s)) : 'met');
const views = (e: ReferenceEntry, s: GameState) => {
    const ctx = createEvaluationContext(cat, s);
    return (['found', 'left', 'all'] as const).map(level =>
        spoilerView(level, { found: referenceFound(e, s, ctx), safe: e.revealWhen ? evaluate(e.revealWhen, s, ctx) : undefined, kind: 'title' }),
    );
};

const MANUAL_SECTIONS = ['backstory', DKR_STORY_SECTION_ID, 'people', 'how_to_play'];
const manual = () => cat.reference.filter(s => MANUAL_SECTIONS.includes(s.id));
const texts = (e: ReferenceEntry) => [e.title, e.summary ?? '', e.where ?? '', ...(e.notes ?? []), ...(e.rows ?? []).flatMap(r => [r.label, r.detail])];
const wordIn = (name: string) => new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu');

describe("DKRREF-01: Ref reads like the game's manual", () => {
    it('DKRREF-01: follows the Balloon doors section in a manual’s order', () => expect(cat.reference.map(s => s.id)).toEqual(['balloon-doors', ...MANUAL_SECTIONS]));

    it('DKRREF-01: leaves no TODO in any entry', () =>
        expect(manual().flatMap(s => [s.title, s.intro ?? '', ...s.entries.flatMap(texts)]).filter(t => /TODO/.test(t))).toEqual([]));

    it('DKRREF-01: gives every character a Where line and a one-line summary that doesn’t repeat its title', () => {
        for (const e of section('people').entries) {
            expect(e.where, e.id).toBeTruthy();
            expect(e.summary, e.id).toMatch(/^[^\n]{1,80}$/);
            for (const w of e.title.toLowerCase().split(/[^\p{L}\p{N}'-]+/u).filter(x => x.length > 3)) expect(e.summary?.toLowerCase(), e.id).not.toMatch(wordIn(w));
        }
    });
});

describe('DKRREF-02: the story so far opens as the adventure file gets there', () => {
    it('DKRREF-02: lists the start, each world’s boss beaten once and twice, then Wizpig', () =>
        expect(story().map(e => e.id)).toEqual([
            'story_start',
            'story_boss_dino',
            'story_rematch_dino',
            'story_boss_snowflake',
            'story_rematch_snowflake',
            'story_boss_sherbet',
            'story_rematch_sherbet',
            'story_boss_dragon',
            'story_rematch_dragon',
            'story_wizpig_door',
            'story_wizpig_lost',
            'story_future',
        ]));

    it('DKRREF-02: on a fresh file, draws the first part at every level and the rest as "?" at level 2, at level 1 not at all', () => {
        expect(views(part('start'), FRESH)).toEqual(['shown', 'shown', 'shown']);
        for (const e of story().slice(1)) expect(views(e, FRESH), e.id).toEqual(['withheld', 'masked', 'shown']);
    });

    it.each(WORLDS)("DKRREF-02: %s's first part opens on its boss beaten with its four races won, and on nothing less", w => {
        expect(reveal(part(`boss_${w}`), state({ bosses: [w], rematches: [] }))).toBe('met');
        expect(reveal(part(`boss_${w}`), state({ bosses: [w], rematches: [] }, `boss:${w}`))).toBe('unmet');
        expect(reveal(part(`boss_${w}`), state({ bosses: [w], rematches: [] }, `win:${w}:0`))).toBe('unmet');
        expect(reveal(part(`rematch_${w}`), state({ bosses: [w], rematches: [] }))).toBe('unmet');
        /* another world's boss opens nothing here */
        const other = WORLDS.find(x => x !== w) ?? w;
        expect(reveal(part(`boss_${w}`), state({ bosses: [other], rematches: [other] }))).toBe('unmet');
    });

    it.each(WORLDS)("DKRREF-02: %s's second part opens on the rematch won after the silver coins, and on nothing less", w => {
        const done: Progress = { bosses: [w], rematches: [w] };
        expect(reveal(part(`rematch_${w}`), state(done))).toBe('met');
        for (const knock of [`rematch:${w}`, `silver:${w}:0`, `boss:${w}`, `win:${w}:0`] as const) expect(reveal(part(`rematch_${w}`), state(done, knock)), knock).toBe('unmet');
    });

    it("DKRREF-02: Wizpig's door opens on every rematch and the four amulet pieces, and the parts after it stay back", () => {
        expect(reveal(part('wizpig_door'), state(ALL_REMATCHES))).toBe('met');
        expect(reveal(part('wizpig_door'), state(ALL_REMATCHES, 'amulet'))).toBe('unmet');
        for (const w of WORLDS) expect(reveal(part('wizpig_door'), state(ALL_REMATCHES, `rematch:${w}`)), w).toBe('unmet');
        expect(reveal(part('wizpig_lost'), state(ALL_REMATCHES))).toBe('unmet');
    });

    it("DKRREF-02: Wizpig's first race lost opens its part, and only with the door's gate met", () => {
        expect(reveal(part('wizpig_lost'), state({ ...ALL_REMATCHES, wizpig: true }))).toBe('met');
        expect(reveal(part('wizpig_lost'), state({ ...ALL_REMATCHES, wizpig: true }, 'amulet'))).toBe('unmet');
        expect(reveal(part('wizpig_lost'), state({ ...ALL_REMATCHES, wizpig: true }, 'wizpig'))).toBe('unmet');
        expect(reveal(part('future'), state({ ...ALL_REMATCHES, wizpig: true, trophies: true }))).toBe('unmet');
    });

    it('DKRREF-02: Future Fun Land opens on gold in the four trophy races and a race won there', () => {
        const done: Progress = { ...ALL_REMATCHES, wizpig: true, trophies: true, future: true };
        expect(reveal(part('future'), state(done))).toBe('met');
        for (const knock of ['future', 'wizpig', 'amulet', ...WORLDS.map(w => `trophy:${w}` as const)] as const) expect(reveal(part('future'), state(done, knock)), knock).toBe('unmet');
    });

    it.each(CHAINS.flatMap(([p, done, knocks]) => knocks.map(k => [p, k, done] as const)))('DKRREF-02: %s stays back with %s missing, however far back in the chain', (p, knock, done) => {
        expect(reveal(part(p), state(done))).toBe('met');
        expect(reveal(part(p), state(done, knock))).toBe('unmet');
    });

    it('DKRREF-02: holds every later part back while no adventure file is read', () => {
        for (const s of [TRACKS, MENUS])
            for (const e of story().slice(1)) {
                expect(reveal(e, s), e.id).toBe('unknown');
                expect(views(e, s), e.id).toEqual(['withheld', 'masked', 'shown']);
            }
    });
});

describe('DKRREF-03: characters', () => {
    it('DKRREF-03: names the booklet’s cast, every one from the start', () => {
        expect(DKR_PEOPLE.map(p => p.id)).toEqual(['diddy', 'timber', 'pipsy', 'tiptup', 'conker', 'bumper', 'banjo', 'krunch', 'taj', 'tt', 'drumstick', 'wizpig', 'tricky', 'bluey', 'bubbler', 'smokey']);
        for (const e of section('people').entries) expect(e.revealWhen, e.id).toBeUndefined();
    });

    it("DKRREF-03: each boss's entry names the world it guards", () => {
        const guards = { tricky: 'Dino Domain', bluey: 'Snowflake Mountain', bubbler: 'Sherbet Island', smokey: 'Dragon Forest' };
        for (const [id, world] of Object.entries(guards)) expect(entry('people', `person_${id}`).where, id).toContain(world);
    });
});

describe('DKRREF-04: How to Play', () => {
    const how = (id: string) => entry('how_to_play', `how_${id}`);

    it('DKRREF-04: shows the controller, vehicles, balloons, bananas, zippers, the adventure, keys and saving, from the start', () =>
        expect(section('how_to_play').entries.map(e => [e.id, e.revealWhen])).toEqual([
            ['how_controls', undefined],
            ['how_vehicles', undefined],
            ['how_balloons', undefined],
            ['how_bananas', undefined],
            ['how_zippers', undefined],
            ['how_adventure', undefined],
            ['how_keys', undefined],
            ['how_saving', undefined],
        ]));

    it('DKRREF-04: gives each use of a button a row of its own, and the five balloon colours', () => {
        expect((how('controls').rows ?? []).map(r => r.label)).toEqual(['Control Stick', 'Control Stick, in the plane', 'A Button', 'B Button', 'Z Button', 'Z Button, with a power-up', 'R Button, in the car', 'R Button, in the hovercraft', 'R Button, in the plane', 'START']);
        expect((how('balloons').rows ?? []).map(r => r.label)).toEqual(['Red', 'Green', 'Yellow', 'Blue', 'Rainbow']);
        expect((how('vehicles').rows ?? []).map(r => r.label)).toEqual(['Car', 'Hovercraft', 'Plane']);
    });

    /* plain facts per row, pinned as patterns: a swapped row fails */
    it('DKRREF-04: says what each colour and each button gives', () => {
        const row = (id: string, label: string) => (how(id).rows ?? []).find(r => r.label === label)?.detail ?? '';
        expect(row('balloons', 'Red')).toMatch(/missile/i);
        expect(row('balloons', 'Red')).toMatch(/homing/i);
        expect(row('balloons', 'Red')).toMatch(/\bten\b|\b10\b/i);
        expect(row('balloons', 'Blue')).toMatch(/boost|speed/i);
        expect(row('balloons', 'Yellow')).toMatch(/shield/i);
        expect(row('balloons', 'Green')).toMatch(/oil/i);
        expect(row('balloons', 'Green')).toMatch(/bubble/i);
        expect(row('balloons', 'Green')).toMatch(/\bmine\b/i);
        expect(row('balloons', 'Blue')).toMatch(/orange/i);
        expect(row('balloons', 'Blue')).toMatch(/purple/i);
        expect(row('balloons', 'Rainbow')).toMatch(/magnet/i);
        /* each colour's word in its own row only: a swapped row fails */
        const WORD: Record<string, RegExp> = { Red: /missile/i, Blue: /boost/i, Yellow: /shield/i, Green: /oil|mine/i, Rainbow: /magnet/i };
        for (const [colour, word] of Object.entries(WORD))
            for (const other of Object.keys(WORD)) if (other !== colour) expect(row('balloons', other), `${colour}'s word in ${other}`).not.toMatch(word);
        expect(row('controls', 'A Button')).toMatch(/accelerat|gas|throttle/i);
        expect(row('controls', 'B Button')).toMatch(/brake/i);
        expect(row('controls', 'R Button, in the car')).toMatch(/slide/i);
        expect(row('controls', 'R Button, in the hovercraft')).toMatch(/hop/i);
        expect(row('controls', 'Z Button')).toMatch(/horn|honk/i);
    });

    it('DKRREF-04: bananas top out at ten and a hit costs two; a zipper boosts harder with A let go', () => {
        expect(texts(how('bananas')).join(' ')).toMatch(/\bten\b|\b10\b/i);
        expect(texts(how('bananas')).join(' ')).toMatch(/\btwo\b|\b2\b/i);
        expect(texts(how('zippers')).join(' ')).toMatch(/\bA\b/);
    });

    it("DKRREF-04: names the track each world's key is on and T.T.'s four arenas", () => {
        const keys = texts(how('keys')).join(' ');
        for (const track of ['Ancient Lake', 'Snowball Valley', 'Crescent Island', 'Boulder Canyon']) expect(keys, track).toContain(track);
        expect((how('keys').rows ?? []).map(r => r.label)).toEqual(['Fire Mountain', 'Icicle Pyramid', 'Darkwater Beach', 'Smokey Castle']);
        expect((how('keys').rows ?? []).find(r => r.label === 'Fire Mountain')?.detail).toMatch(/egg/i);
        expect((how('keys').rows ?? []).find(r => r.label === 'Smokey Castle')?.detail).toMatch(/banana/i);
    });

    it('DKRREF-04: the adventure tells the silver coins and the trophy race, and saving the three files', () => {
        const adventure = texts(how('adventure')).join(' ');
        expect(adventure).toMatch(/silver coin/i);
        expect(adventure).toMatch(/\bdoors?\b/i);
        expect(adventure).toMatch(/\bboss\b/i);
        expect(adventure).toMatch(/trophy/i);
        expect(texts(how('saving')).join(' ')).toMatch(/\bthree\b|\b3\b/i);
    });
});

/*
 * The turns of the story, each with the step of a playthrough it happens at: a text may tell one
 * only once that step is done. Pinned as patterns over the words a retelling would use.
 */
type Step = `boss:${DoorWorld}` | `rematch:${DoorWorld}` | 'all-rematches' | 'wizpig' | 'trophies' | 'future';
const WORLD_NAME: Readonly<Record<DoorWorld, string>> = { dino: 'Dino Domain', sherbet: 'Sherbet Island', snowflake: 'Snowflake Mountain', dragon: 'Dragon Forest' };
const sentence = (a: string, b: string) => new RegExp(`\\b(${a})\\b[^.]*\\b(${b})\\b|\\b(${b})\\b[^.]*\\b(${a})\\b`, 'i');
/* refOnly: a turn the rest of the pack names by design (its missions' sections and titles), read in the Ref only */
const TURNS: ReadonlyArray<{ readonly id: string; readonly at: Step; readonly pattern: RegExp; readonly refOnly?: boolean }> = [
    ...WORLDS.flatMap(w => [
        { id: `${BOSS[w]} lost once`, at: `boss:${w}` as const, pattern: sentence(BOSS[w], 'lost|loses|loss|beaten|beats?|defeat|defeated|outraced|outrun|won against|wins? against') },
        { id: `${BOSS[w]}'s amulet piece`, at: `rematch:${w}` as const, pattern: sentence(BOSS[w], 'amulet') },
        { id: `${WORLD_NAME[w]}'s trophy race open`, at: `rematch:${w}` as const, pattern: sentence(WORLD_NAME[w], 'trophy race'), refOnly: true },
    ]),
    { id: "Wizpig's head open", at: 'all-rematches', pattern: /\bmouth\b|\b(head|jaws?)\b[^.]*\bopen\w*/i },
    { id: 'Wizpig lost', at: 'wizpig', pattern: sentence('Wizpig', 'lost|loses|beaten|defeated|outraced|outrun|fled|flees|gone home|home planet') },
    { id: 'Drumstick a frog', at: 'wizpig', pattern: /\b(frogs?|toads?|turned into|changed into)\b/i },
    { id: 'the lighthouse a rocket', at: 'future', pattern: /\blighthouse\b|\brockets?\b/i },
    { id: 'Future Fun Land reached', at: 'future', pattern: /\bFuture Fun Land\b/i, refOnly: true },
];
/* where each turn is told: a pattern that matches nothing proves nothing */
const TOLD_IN: Readonly<Record<string, DkrStoryPart>> = {
    ...Object.fromEntries(
        WORLDS.flatMap(w => [[`${BOSS[w]} lost once`, `boss_${w}`] as const, [`${BOSS[w]}'s amulet piece`, `rematch_${w}`] as const, [`${WORLD_NAME[w]}'s trophy race open`, `rematch_${w}`] as const]),
    ),
    'Future Fun Land reached': 'future',
    "Wizpig's head open": 'wizpig_door',
    'Wizpig lost': 'wizpig_lost',
    'Drumstick a frog': 'wizpig_lost',
    'the lighthouse a rocket': 'future',
};
/* how it ends: told in no text, gated or not */
const ENDING = /\b(moon|spaceships?|malfunction\w*|unscathed|Adventure Two|credits)\b/i;

/* a playthrough: the worlds in a given order, each boss then its rematch, or every boss first */
function playthrough(order: readonly DoorWorld[], bossesFirst: boolean): Array<{ done: ReadonlySet<Step>; state: GameState }> {
    const steps: Step[] = bossesFirst ? [...order.map(w => `boss:${w}` as const), ...order.map(w => `rematch:${w}` as const)] : order.flatMap(w => [`boss:${w}` as const, `rematch:${w}` as const]);
    /* a world at a time takes Wizpig before the trophies, every boss first the trophies before Wizpig */
    const all: Step[] = [...steps, ...(bossesFirst ? (['trophies', 'wizpig'] as const) : (['wizpig', 'trophies'] as const)), 'future'];
    return [-1, ...all.keys()].map(i => {
        const done = new Set<Step>(all.slice(0, i + 1));
        /* the door opens with the last rematch, whichever world it is in */
        if (WORLDS.every(w => done.has(`rematch:${w}`))) done.add('all-rematches');
        const progress: Progress = {
            bosses: WORLDS.filter(w => done.has(`boss:${w}`)),
            rematches: WORLDS.filter(w => done.has(`rematch:${w}`)),
            wizpig: done.has('wizpig'),
            trophies: done.has('trophies'),
            future: done.has('future'),
        };
        return { done, state: state(progress) };
    });
}
const permutations = <T,>(xs: readonly T[]): T[][] => (xs.length <= 1 ? [[...xs]] : xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map(rest => [x, ...rest])));
const ORDERS = permutations(WORLDS);
const SWEEPS = ORDERS.flatMap(o => [[o.join(' '), o, false] as const, [`${o.join(' ')}, bosses first`, o, true] as const]);

describe('DKRREF-05: nothing is told before its step, and the ending never', () => {
    it('DKRREF-05: the sweep covers every order the four worlds can be taken in, two ways each', () => {
        expect(new Set(ORDERS.map(o => o.join(' '))).size).toBe(24);
        expect(SWEEPS).toHaveLength(48);
    });

    it.each(SWEEPS)(
        'DKRREF-05: playing %s, no shown entry tells a turn not yet reached, and a shown entry stays shown',
        (_, order, bossesFirst) => {
            const shownBefore = new Set<string>();
            const problems: string[] = [];
            for (const { done, state: s } of playthrough(order, bossesFirst)) {
                for (const sec of cat.reference)
                    for (const e of sec.entries) {
                        if (reveal(e, s) !== 'met') {
                            if (shownBefore.has(e.id)) problems.push(`${e.id} closed again after ${[...done].join(', ')}`);
                            continue;
                        }
                        shownBefore.add(e.id);
                        const text = texts(e).join(' \n ');
                        for (const t of TURNS) if (!done.has(t.at) && t.pattern.test(text)) problems.push(`${e.id} tells "${t.id}" after ${[...done].join(', ')}`);
                    }
            }
            expect(problems).toEqual([]);
            expect(shownBefore.size).toBe(cat.reference.flatMap(s => s.entries).length);
        },
    );

    it('DKRREF-05: no text in the Ref tells how the game ends', () =>
        expect(cat.reference.flatMap(s => [s.title, s.intro ?? '', ...s.entries.flatMap(texts)]).filter(t => ENDING.test(t))).toEqual([]));

    it('DKRREF-05: each turn pattern finds its own retelling in its part', () => {
        expect(Object.keys(TOLD_IN).sort()).toEqual(TURNS.map(t => t.id).sort());
        for (const [id, p] of Object.entries(TOLD_IN)) expect(TURNS.find(x => x.id === id)?.pattern.test(texts(part(p)).join(' ')), id).toBe(true);
    });

    /* the rest of the pack (missions, items, counters, chips, layouts) draws its text at every level */
    it('DKRREF-05: nothing the pack draws outside the Ref tells a turn the manual holds back', () => {
        const outside = [
            ...cat.missions.flatMap(m => [m.detail ?? '', m.where ?? '', m.section ?? '', ...(m.steps ?? []).map(s => s.label)]),
            ...cat.items.flatMap(i => [i.label, i.source ?? '']),
            ...cat.counters.map(c => c.label),
            ...cat.chips.flatMap(c => [c.label, c.prompt]),
            ...cat.inventoryLayouts.map(l => l.title),
        ];
        /* mission titles are goals ("Beat Wizpig"), not turns: only the twists are read in them */
        const titles = cat.missions.map(m => m.title);
        const twists = TURNS.filter(t => !t.refOnly && !t.id.endsWith('lost once') && t.id !== 'Wizpig lost');
        expect(outside.filter(t => TURNS.some(x => !x.refOnly && x.pattern.test(t)))).toEqual([]);
        expect(titles.filter(t => twists.some(x => x.pattern.test(t)) || ENDING.test(t))).toEqual([]);
        expect(outside.length).toBeGreaterThan(cat.missions.length);
    });
});
