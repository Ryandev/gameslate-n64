import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEvaluationContext, evaluate, referenceFound, spoilerProblems, spoilerView, type GameState, type ReferenceEntry } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, SYMBOLS as S } from './addresses.js';
import { console64 } from '../fake-console.js';
import { HM64_NPC_NAMES } from './exits.js';
import { HM64_MAPS } from './maps.js';
import { PEOPLE_SECTION_ID, STORY_SECTION_ID } from './manual.js';
import { hm64Pack } from './pack.js';
import { hm64Source, hm64State, type Hm64Raw } from './source.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const registryDir = path.join(here, '..', 'registry', 'games', 'harvest-moon-64');
const cat = hm64Pack.catalogue;

const section = (id: string) => {
    const s = cat.reference.find(x => x.id === id);
    if (!s) throw new Error(`no Ref section ${id}`);
    return s;
};
const entryIn = (sectionId: string, id: string) => {
    const e = section(sectionId).entries.find(x => x.id === id);
    if (!e) throw new Error(`no Ref entry ${id} in ${sectionId}`);
    return e;
};
const MANUAL_SECTIONS = ['backstory', STORY_SECTION_ID, PEOPLE_SECTION_ID, 'how_to_play'];
const manualEntries = () => MANUAL_SECTIONS.flatMap(id => section(id).entries);
const texts = (e: ReferenceEntry) => [e.title, e.summary ?? '', e.where ?? '', ...(e.notes ?? []), ...(e.rows ?? []).flatMap(r => [r.label, r.detail])];
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* a name as a whole word, in its own case ("Ann", not "Anne" or "annual") */
const wordIn = (name: string) => new RegExp(`(?<![\\p{L}\\p{N}_-])${escaped(name)}(?![\\p{L}\\p{N}_-])`, 'u');
/* a word's stem, any case ("evaluat" in "Evaluation") */
const stemIn = (stem: string) => new RegExp(`(?<![\\p{L}\\p{N}_-])${escaped(stem)}`, 'iu');

/* about one line beside a picture at phone width (the core's ui:demo, QUEST-08) */
const SUMMARY_MAX_CHARS = 64;

/* the life event bits (gameStatus.h, addresses.ts), written out here, not read from the code under test */
const MARRIED_BIT = 0;
const HAVE_BABY_BIT = 1;
const LIFE_WORDS = C.LIFE_EVENT_BYTES / 4;
const lifeWith = (...bits: number[]) => {
    const words = Array<number>(LIFE_WORDS).fill(0);
    for (const b of bits) words[Math.floor(b / 32)] = ((words[Math.floor(b / 32)] ?? 0) | (1 << b % 32)) >>> 0;
    return words;
};
const EVERY_LIFE_BIT = Array<number>(LIFE_WORDS).fill(0xffffffff);

const RAW: Hm64Raw = {
    mode: C.MAIN_GAME,
    cutsceneFlags: 0,
    cutsceneIndex: 0,
    map: 82,
    year: 1,
    season: C.SPRING,
    day: 3,
    hour: 9,
    minutes: 30,
    gold: 300,
    weather: C.SUNNY,
    stamina: 80,
    maxStamina: 100,
    affection: Array<number>(C.MAX_NPCS).fill(0),
    pos: [1, 2, 3],
    tool: 0,
    toolLevels: [0, 0, 0, 0, 0],
    heldItem: 0,
    toolSlots: [2, 1, 3, 4, 5, 0, 0, 0, 0],
    toolbox: Array<number>(C.MAX_TOOLBOX_SLOTS).fill(0),
    keyItems: Array<number>(C.MAX_KEY_ITEMS).fill(0),
    rucksack: Array<number>(C.MAX_RUCKSACK_SLOTS - 1).fill(0),
    lifeEvents: Array<number>(LIFE_WORDS).fill(0),
};
const inGame = (over: Partial<Hm64Raw> = {}) => hm64State({ ...RAW, ...over }, 0);

/* the screens where the save isn't read, each sent with every life event bit set */
const UNREAD: ReadonlyArray<readonly [string, Partial<Hm64Raw>]> = [
    ['the title', { mode: C.TITLE_SCREEN }],
    ['the game select', { mode: C.SELECT_GAME }],
    ['the naming screen', { mode: C.NAMING_SCREEN }],
    ['the farm ranking', { mode: C.FARM_RANKING_SCREEN }],
    ['a map load', { mode: C.MAP_LOAD }],
    ['a title demo', { cutsceneFlags: C.CUTSCENE_ACTIVE, cutsceneIndex: C.CUTSCENE_DEMO_1 }],
    ['the funeral intro', { cutsceneFlags: C.CUTSCENE_ACTIVE, cutsceneIndex: C.CUTSCENE_FUNERAL }],
    ["the title's How to Play tutorial", { cutsceneFlags: C.CUTSCENE_ACTIVE, cutsceneIndex: C.CUTSCENE_HOW_TO_PLAY_DOG }],
];

const views = (e: ReferenceEntry, s: GameState) => {
    const ctx = createEvaluationContext(cat, s);
    return (['found', 'left'] as const).map(level =>
        spoilerView(level, { found: referenceFound(e, s, ctx), safe: e.revealWhen ? evaluate(e.revealWhen, s, ctx) : undefined, kind: 'title' }),
    );
};
const storyShownAt = (s: GameState) =>
    section(STORY_SECTION_ID)
        .entries.filter(e => views(e, s).every(v => v === 'shown'))
        .map(e => e.id);

/* the polled state, through memory: the main loop's mode, then the life event words */
function polled(mode: number, lifeEvents: readonly number[]): GameState {
    const c = console64('NYWE.0');
    c.write(S.mainLoopCallbackCurrentIndex, 2, mode);
    lifeEvents.forEach((w, i) => c.write(S.lifeEventBits + i * 4, 4, w));
    const state = hm64Source.createSession(c.memory)?.poll();
    if (!state) throw new Error('the source made no state');
    return state;
}

/* Every string drawn whatever the save holds: the catalogue with every gated thing, condition and id left out. */
const NOT_DRAWN = new Set(['id', 'done', 'progress', 'when', 'availableWhen', 'revealWhen', 'flag', 'counter', 'icon', 'display']);
function alwaysDrawn(value: unknown): string[] {
    if (typeof value === 'string') return [value];
    if (Array.isArray(value)) return value.flatMap(alwaysDrawn);
    if (value !== null && typeof value === 'object') {
        if ('revealWhen' in value) return [];
        return Object.entries(value).flatMap(([k, v]) => (NOT_DRAWN.has(k) ? [] : alwaysDrawn(v)));
    }
    return [];
}
const registryStrings = () =>
    fs
        .readdirSync(registryDir)
        .filter(f => f.endsWith('.json'))
        .flatMap(f => alwaysDrawn(JSON.parse(fs.readFileSync(path.join(registryDir, f), 'utf8'))));
/* what describeState says on every named map, in each season, with every milestone and every tool level */
const describedLines = () =>
    [...HM64_MAPS.keys()].flatMap(map =>
        [C.SPRING, C.SUMMER, C.AUTUMN, C.WINTER].flatMap(season =>
            hm64Pack.describeState?.(inGame({ map, season, year: 3, lifeEvents: EVERY_LIFE_BIT, toolLevels: [2, 2, 2, 2, 2] })) ?? [],
        ),
    );

/*
 * What the pack never tells: how a festival, a race or the father's visit turns out, whom a
 * rival marries or who leaves the village, and the secrets of the hills (the goddess of the
 * spring and the kappa of the pond, which the game leaves for the player to find).
 */
const HELD_BACK_NAMES = ['Goddess', 'Kappa'];
/* whole words, any case ("won" before a full stop too, not "wonder") */
const HELD_BACK_WORDS = ['won', 'wins', 'lose', 'loses', 'lost', 'beat', 'beats', 'wed', 'weds', 'bride', 'husband', 'placed', 'pleased', 'proud'];
const HELD_BACK_STEMS = ['winner', 'takes first', 'came first', 'first place', 'finished first', 'takes second', 'evaluat', 'verdict', 'disappoint', 'approv', 'ending', 'game over', 'rival', 'suitor', 'marries', 'will marry', 'married to', 'leaves', 'left the', 'runs off', 'moves away', 'move away', 'depart', 'for good', 'goddess', 'kappa', 'power berr'];
const anyCaseWord = (w: string) => new RegExp(`(?<![\\p{L}\\p{N}_-])${escaped(w)}(?![\\p{L}\\p{N}_-])`, 'iu');
const holdsBack = (t: string) =>
    HELD_BACK_NAMES.some(n => wordIn(n).test(t)) || HELD_BACK_WORDS.some(w => anyCaseWord(w).test(t)) || HELD_BACK_STEMS.some(w => stemIn(w).test(t));

const BACHELORETTES = ['Maria', 'Popuri', 'Elli', 'Ann', 'Karen'];
/*
 * The map's dot labels for a rival couple's child: a dot is drawn only while that child is on the
 * map, so the game has shown the wedding by then. Pinned, so a new label can't hide here.
 */
const COUPLES_CHILD_LABELS = ['Maria Harris Baby', 'Popuri Gray Baby', 'Elli Jeff Baby', 'Ann Cliff Baby', 'Karen Kai Baby'];
const dotLabels = () => [...new Set(HM64_NPC_NAMES.values())];
/* every string in a value, gated or not, less conditions and ids */
function everyString(value: unknown): string[] {
    if (typeof value === 'string') return [value];
    if (Array.isArray(value)) return value.flatMap(everyString);
    if (value !== null && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => (NOT_DRAWN.has(k) ? [] : everyString(v)));
    return [];
}
const RIVALS = ['Harris', 'Gray', 'Jeff', 'Cliff', 'Kai'];

describe("HM64REF-01: Ref reads like the game's manual", () => {
    it('HM64REF-01: reads Backstory, The Story So Far, People, How to Play, and no other section', () => {
        expect(cat.reference.map(s => [s.id, s.title])).toEqual([
            ['backstory', 'Backstory'],
            ['story_so_far', 'The Story So Far'],
            ['people', 'People'],
            ['how_to_play', 'How to Play'],
        ]);
        /* People opens first, as the old Bachelorettes section did */
        expect(cat.reference.map(s => s.defaultOpen ?? false)).toEqual([false, false, true, false]);
        expect(manualEntries().flatMap(texts).filter(t => /TODO/.test(t))).toEqual([]);
    });

    it('HM64REF-01: People lead with the five bachelorettes, then the village, each "Name, the description" by the name the map dots give', () => {
        const names = section(PEOPLE_SECTION_ID).entries.map(e => e.title.split(',')[0]);
        expect(names).toEqual([
            ...BACHELORETTES,
            'Mayor',
            "Mayor's Wife",
            'Lillia',
            'Basil',
            'Jeff',
            'Ellen',
            'Rick',
            'Saibara',
            'Doug',
            'Gray',
            'Gotz',
            'Sasha',
            'Kai',
            'Potion Master',
            'Kent',
            'Stu',
            'Midwife',
            'May',
            'Shipper',
            'Pastor',
            'Duke',
            'Harris',
            'Cliff',
            'Greg',
            'Master Carpenter',
        ]);
        const dotLabels = new Set(HM64_NPC_NAMES.values());
        expect(names.filter(n => n === undefined || !dotLabels.has(n))).toEqual([]);
        for (const e of section(PEOPLE_SECTION_ID).entries) {
            expect(e.title, e.id).toMatch(/^[^,]+, (the |\w+'s )[^,]+$/);
            expect(e.where, e.id).toMatch(/\S.*\.$/);
            expect(e.revealWhen, e.id).toBeUndefined();
        }
    });

    it('HM64REF-01: every summary is one short line', () => {
        const long = manualEntries().filter(e => (e.summary?.length ?? 0) > SUMMARY_MAX_CHARS || (e.summary ?? '') === '');
        expect(long.map(e => e.id)).toEqual([]);
    });
});

describe("HM64REF-02: The Story So Far opens on the save's own wedding and birth", () => {
    it('HM64REF-02: each part takes its milestone flag, and nothing else does', () => {
        expect(section(STORY_SECTION_ID).entries.map(e => [e.id, e.revealWhen])).toEqual([
            ['story_wedded', { flag: 'milestone_married' }],
            ['story_child', { flag: 'milestone_baby' }],
        ]);
        for (const id of ['backstory', PEOPLE_SECTION_ID, 'how_to_play']) {
            expect(section(id).entries.filter(e => e.revealWhen !== undefined).map(e => e.id), id).toEqual([]);
        }
    });

    /* the bits a save holds, and the parts they open */
    const OPENS: ReadonlyArray<readonly [string, readonly number[], readonly string[]]> = [
        ['a new game', [], []],
        ['the wedding', [MARRIED_BIT], ['story_wedded']],
        ['the birth alone', [HAVE_BABY_BIT], ['story_child']],
        ['the wedding and the birth', [MARRIED_BIT, HAVE_BABY_BIT], ['story_wedded', 'story_child']],
        /* every other milestone: house, horse, festivals and the village's works */
        ['every other milestone', [16, 17, 18, 20, 21, 5, 83, 84, 85, 86, 48, 72, 76, 69], []],
    ];

    it.each(OPENS)('HM64REF-02: in the game, %s opens %j', (_, bits, opens) => {
        expect(storyShownAt(inGame({ lifeEvents: lifeWith(...bits) }))).toEqual(opens);
        /* the same through memory, on the farm and at the pause screen */
        expect(storyShownAt(polled(C.MAIN_GAME, lifeWith(...bits)))).toEqual(opens);
        expect(storyShownAt(polled(C.PAUSE_SCREEN, lifeWith(...bits)))).toEqual(opens);
    });

    it('HM64REF-02: with every life event bit set in the game, both parts open', () => {
        expect(storyShownAt(inGame({ lifeEvents: EVERY_LIFE_BIT }))).toEqual(['story_wedded', 'story_child']);
    });

    it.each(UNREAD)('HM64REF-02: at %s the bits are unread, and both parts stay back with every bit set', (_, over) => {
        const s = inGame({ ...over, lifeEvents: EVERY_LIFE_BIT });
        expect(s.flags).toEqual({});
        for (const e of section(STORY_SECTION_ID).entries) expect(views(e, s), e.id).toEqual(['withheld', 'masked']);
    });

    it('HM64REF-02: over a save (title, a new game, the wedding, a load, the birth), a part once shown in the game stays shown in the game', () => {
        const run: ReadonlyArray<readonly [GameState, readonly string[]]> = [
            [polled(C.TITLE_SCREEN, lifeWith(MARRIED_BIT, HAVE_BABY_BIT)), []],
            [inGame({ year: 1, season: C.SPRING, day: 3 }), []],
            [inGame({ year: 1, season: C.AUTUMN, day: 10, lifeEvents: lifeWith(16) }), []],
            [inGame({ year: 1, season: C.WINTER, day: 7, lifeEvents: lifeWith(16, MARRIED_BIT) }), ['story_wedded']],
            [inGame({ mode: C.MAP_LOAD, lifeEvents: lifeWith(16, MARRIED_BIT) }), []],
            [inGame({ year: 2, season: C.SPRING, day: 1, map: 1, lifeEvents: lifeWith(16, 21, MARRIED_BIT) }), ['story_wedded']],
            [inGame({ year: 2, season: C.SUMMER, day: 12, lifeEvents: lifeWith(16, 21, MARRIED_BIT, HAVE_BABY_BIT) }), ['story_wedded', 'story_child']],
            [inGame({ year: 3, season: C.SPRING, day: 30, lifeEvents: lifeWith(16, 21, MARRIED_BIT, HAVE_BABY_BIT, 83) }), ['story_wedded', 'story_child']],
        ];
        for (const [s, shown] of run) expect(storyShownAt(s), `${s.phase} ${s.locationId} ${String(s.counters?.year)}`).toEqual(shown);
    });

    it('HM64REF-02: no part names a bachelorette or a rival: the pack does not read whom you married', () => {
        const told = section(STORY_SECTION_ID).entries.flatMap(texts);
        expect(told.filter(t => [...BACHELORETTES, ...RIVALS].some(n => wordIn(n).test(t)))).toEqual([]);
    });
});

describe('HM64REF-03: How to Play', () => {
    const how = () => section('how_to_play').entries;
    const rowsOf = (id: string) => (entryIn('how_to_play', `how_${id}`).rows ?? []).map(r => [r.label, r.detail] as const);

    it('HM64REF-03: covers the buttons to saving, in that order, from the start', () => {
        expect(how().map(e => e.id)).toEqual(['how_controls', 'how_day', 'how_seasons', 'how_crops', 'how_animals', 'how_tools', 'how_shipping', 'how_marriage', 'how_festivals', 'how_saving']);
        for (const e of how()) expect(e.revealWhen, e.id).toBeUndefined();
    });

    it("HM64REF-03: each button does the job the decomp's player.c gives it, in its own row only", () => {
        const jobs: ReadonlyArray<readonly [string, RegExp]> = [
            ['Control Stick', /Walk/],
            ['A Button', /Talk/],
            ['A Button, holding something', /Give it/],
            ['A Button, riding', /Get off/],
            ['B Button', /tool/],
            ['B Button, held', /strong swing/],
            ['Z Button', /Tells you/],
            ['C Up', /Stow/],
            ['C Down', /Eat/],
            ['C Left', /horse/],
            ['C Right', /dog/],
            ['L and R Buttons', /Turn the view/],
            ['START', /rucksack screen/],
        ];
        const rows = rowsOf('controls');
        expect(rows.map(([label]) => label)).toEqual(jobs.map(([label]) => label));
        for (const [label, job] of jobs) expect(rows.filter(([, d]) => job.test(d)).map(([l]) => l), label).toEqual([label]);
    });

    it('HM64REF-03: each season names its own crops, in its own row only', () => {
        const crops: ReadonlyArray<readonly [string, RegExp]> = [
            ['Spring', /Turnips/],
            ['Summer', /Corn/],
            ['Autumn', /Eggplant/],
            ['Winter', /strawberries/],
        ];
        for (const [label, crop] of crops) expect(rowsOf('crops').filter(([, d]) => crop.test(d)).map(([l]) => l), label).toEqual([label]);
    });

    it('HM64REF-03: the tools to start are the five the pack counts upgrades of', () => {
        expect(rowsOf('tools').find(([l]) => l === 'From day one')?.[1]).toBe('Sickle, hoe, axe, hammer, watering can.');
        expect(cat.counters.filter(c => c.id.startsWith('toolLevel_')).map(c => c.label)).toEqual([
            'Sickle upgrades',
            'Hoe upgrades',
            'Ax upgrades',
            'Hammer upgrades',
            'Watering can upgrades',
        ]);
    });
});

describe('HM64REF-04: what the pack draws tells no outcome and no secret', () => {
    const drawn = () => [...alwaysDrawn(cat), ...registryStrings(), ...describedLines(), ...dotLabels().filter(l => !COUPLES_CHILD_LABELS.includes(l))];

    it('HM64REF-04: the sweep reaches milestones, counter labels, items, chips, the Ref, the registry and describeState', () => {
        expect(drawn()).toEqual(
            expect.arrayContaining(['Win the Horse Race', 'Max stamina', 'Blue Feather', "I'm getting tired", 'Where it begins', 'Greg, the fisherman', 'Harvest Sprite Cave', '16 of 16 milestones reached']),
        );
    });

    it('HM64REF-04: no string the pack draws, gated or not, tells an outcome or a secret', () => {
        const displays = cat.counters.flatMap(c => Object.values(c.display ?? {}));
        expect(displays).toEqual(expect.arrayContaining(['Typhoon']));
        const all = [...drawn(), ...everyString(cat), ...displays];
        expect(all.filter(holdsBack)).toEqual([]);
    });

    it("HM64REF-04: outside the pinned Ref no drawn string names a rival with a bachelorette, but a rival couple's child's dot while it is on the map", () => {
        expect(dotLabels().filter(l => RIVALS.some(r => wordIn(r).test(l)) && BACHELORETTES.some(b => wordIn(b).test(l)))).toEqual(COUPLES_CHILD_LABELS);
        const outsideRef = [...alwaysDrawn({ ...cat, reference: [] }), ...registryStrings(), ...describedLines(), ...dotLabels().filter(l => !COUPLES_CHILD_LABELS.includes(l))];
        expect(outsideRef).toEqual(expect.arrayContaining(['Get married', 'Gourmet Judge']));
        expect(outsideRef.filter(t => RIVALS.some(r => wordIn(r).test(t)) && BACHELORETTES.some(b => wordIn(b).test(t)))).toEqual([]);
    });

    it('HM64REF-04: the held-back list catches an outcome said in other words', () => {
        const outcomes = [
            'Karen leaves the village',
            'Your father’s evaluation',
            'Gray marries Popuri',
            'You won the race',
            'Gray won.',
            'Gray weds Popuri',
            'the bride',
            'husband and wife',
            'Cliff moves away',
            'she departs',
            'goes home for good',
            'Your father is pleased with the farm',
            'he is disappointed',
            'he approves',
            'Kai beat you',
            'first place',
            'placed first',
            'finished first',
            'takes second',
            'The Goddess appears',
        ];
        expect(outcomes.filter(t => !holdsBack(t))).toEqual([]);
        expect(['Win the Horse Race', 'Take first prize at the Cow Festival', 'Get married', 'Wedded life', 'Gourmet Judge', 'Annual', 'Popular', 'wonder'].filter(holdsBack)).toEqual([]);
    });

    it('HM64REF-04: spoilerProblems finds nothing', () => expect(spoilerProblems(cat)).toEqual([]));

    it('HM64REF-04: the Ref intros and every manual entry read as pinned', () => {
        expect(cat.reference.map(s => s.intro ?? '')).toEqual([
            '',
            'Your own life on the farm, told as it happens.',
            'The five you might marry, then the rest of the village.',
            'The buttons, the day, crops, animals, tools, shipping, marriage, festivals and saving.',
        ]);
        expect(section('backstory').entries.map(texts)).toEqual(PINNED.backstory);
        expect(section(STORY_SECTION_ID).entries.map(texts)).toEqual(PINNED.story);
        expect(section(PEOPLE_SECTION_ID).entries.map(texts)).toEqual(PINNED.people);
        expect(section('how_to_play').entries.map(texts)).toEqual(PINNED.how);
    });
});

/* the manual word for word: an edited line fails here and is read again against the sources */
const PINNED: Readonly<Record<'backstory' | 'story' | 'people' | 'how', readonly (readonly string[])[]>> = {
    backstory: [
        ["Where it begins","Your grandfather has died, and his farm is yours.","","Day one","Spring 3, year 1, with a walk round the village led by the Mayor.","The house","Grandpa's own, small and old.","Company","A dog of your own.","The land","Stumps, stones and weeds all over it.","Neighbours","Green Ranch, and Flower Bud Village.","Year 3","On Summer 1 your father comes to see what you have made of the farm."],
        ["Starting a game","One player; four save files on the cartridge.","","You name","Yourself, the farm and the dog.","Birthday","The 25th of a season you pick."],
    ],
    story: [
        ["Wedded life","There are two of you on the farm now.","","Needed for a baby","A baby bed in the house, and a contented wife.","Earliest birth","90 days on from the wedding.","Chores","Shared, for as long as she is content."],
        ["A child at home","You pick the name once the baby arrives.","","At the birth","The Midwife, in the farmhouse."],
    ],
    people: [
        ["Maria, the librarian","At the desk of the village library.","The library, or the Mayor's house.","Family","The Mayor and his wife."],
        ["Popuri, the florist's daughter","Often by the flower shop.","In or beside the flower shop.","Family","Lillia and Basil."],
        ["Elli, the baker's helper","Behind the counter at the bakery.","The bakery, which is also her home.","Family","Ellen, her grandmother."],
        ["Ann, the rancher's daughter","Out with the animals on Green Ranch.","Green Ranch.","Family","Doug, her father, and Gray, her brother."],
        ["Karen, the barmaid","Serves at the bar in the evening.","The vineyard by day, the bar at night.","Family","Gotz and Sasha, who run the vineyard."],
        ["Mayor, the village's head","Shows you round the village on day one.","The Mayor's house, or out in town.","Family","His wife, and Maria."],
        ["Mayor's Wife, Maria's mother","Wife of the Mayor.","The Mayor's house.","Family","The Mayor, and Maria."],
        ["Lillia, the florist","Owns the flower shop.","The flower shop.","Family","Basil, and Popuri."],
        ["Basil, the botanist","Plants are his study.","The flower shop.","Family","Lillia, and Popuri."],
        ["Jeff, the baker","Cakes, pies and cookies are his.","The bakery."],
        ["Ellen, Elli's grandmother","The bakery is her home too.","The bakery.","Family","Elli."],
        ["Rick, the tool seller","Owns the tool shop.","The tool shop.","Stock","Brush, milker, shears and furniture; later a blue feather.","Family","Cousin to Ann and Gray."],
        ["Saibara, the craftsman","Keeps the shop of crafts next to Rick.","The craft shop."],
        ["Doug, the ranch's owner","Sells: livestock, feed, animal medicine.","Green Ranch.","Family","Ann and Gray."],
        ["Gray, the ranch hand","Tends the animals at Green Ranch.","Green Ranch.","Family","Doug, and Ann."],
        ["Gotz, the vintner","Owns the vineyard.","The vineyard.","Family","Sasha, and Karen."],
        ["Sasha, Karen's mother","Lives at the vineyard.","The vineyard house.","Family","Gotz, and Karen."],
        ["Kai, the vineyard hand","Works the vines for Gotz.","The vineyard."],
        ["Potion Master, the herb doctor","Sells medicine.","The potion shop.","Family","Kent and Stu, his grandsons."],
        ["Kent, the boy","One of two brothers.","The potion shop.","Family","Stu, and the Potion Master."],
        ["Stu, Kent's brother","The other brother.","The potion shop.","Family","Kent, and the Potion Master."],
        ["Midwife, May's grandmother","Delivers babies.","Her own house in the village.","Family","The Shipper, her son, and May."],
        ["May, the little girl","The youngest in that house.","The Midwife's house.","Family","The Shipper, and the Midwife."],
        ["Shipper, the buyer","Empties your shipping bins and pays you for them.","Your farm, each evening.","Family","The Midwife, and May."],
        ["Pastor, the minister","The church is his.","The church."],
        ["Duke, the barkeeper","Pours the drinks.","The bar."],
        ["Harris, the mail carrier","Brings the post.","His round, all over the valley."],
        ["Cliff, the wanderer","Has a falcon, Cain.","No fixed place.","Family","Karen's cousin."],
        ["Greg, the fisherman","The fishing pole comes from him.","A tent by the river."],
        ["Master Carpenter, the builder","Adds rooms to the house for gold and lumber.","The carpenters’ cabin on the mountain.","Crew","Two carpenters."],
    ],
    how: [
        ["The buttons","Walk, act with A, swing a tool with B.","","Control Stick","Walk, and pick in menus.","A Button","Talk, pick up, open doors.","A Button, holding something","Give it, put it down or throw it.","A Button, riding","Get off.","B Button","Use the tool you have out.","B Button, held","Let go for a strong swing.","Z Button","Tells you what you are holding.","C Up","Stow what you are holding in the rucksack.","C Down","Eat what you are holding.","C Left","Whistle for the horse.","C Right","Whistle for the dog.","L and R Buttons","Turn the view, on the farm only.","START","The rucksack screen."],
        ["A day and its stamina","Work tires you; bed puts you right.","","Stamina","Spent by each swing of a tool; a night's sleep fills it, food gives a little back.","Falling ill","Risked by overwork, by work in the rain, and by work late at night.","Shops","Keep hours, and close on the daytime festivals; the bar opens in the evening.","Sunday morning","Church service; most villagers attend."],
        ["Seasons and weather","Four seasons of 30 days each make a year.","","Weather","Sun, rain, snow, and now and then a typhoon.","Rain","Waters the fields for you.","Season’s end","Unpicked crops die off.","Your TV","Channel 1 the forecast, 2 the coming events, 3 farming tips."],
        ["Fields and crops","Steps: clear, till, sow, water daily.","","Clearing","The sickle for weeds, the hammer for stones, the axe for stumps, which give lumber.","Seed bags","One bag sows nine squares, 3 by 3.","Seeds","From the flower shop; each season brings its own.","Spring","Turnips, potatoes, cabbage.","Summer","Corn, tomatoes.","Autumn","Eggplant.","Winter","Nothing grows outdoors; a greenhouse lets you grow strawberries.","Grass","Cut with the sickle, it is fodder; it grows without water.","Wild food","Herbs, berries, fruit and mushrooms in the hills; some mushrooms make you ill.","Flowers","For gifts and for show; they have no price."],
        ["Animals","Dog and horse, then livestock from the ranch.","","Dog","Yours from the first day.","Horse","A foal, free from Green Ranch in spring of year 1; ride it once grown.","Feed first","The ranch sells no animal to a farm without the feed for it.","Chickens","From Green Ranch; up to six; the incubator hatches eggs.","Cows","From Green Ranch; Rick's milker milks them; a Miracle Potion means a calf in 21 days.","Sheep","From Green Ranch; Rick's shears take the wool, a week between shearings.","Daily care","Food and a brushing; indoors when it rains.","A sick cow","Medicine from Green Ranch."],
        ["Tools and upgrades","Three levels each, shown by the colour of the tool.","","From day one","Sickle, hoe, axe, hammer, watering can.","Colours","Plain, silver, gold.","Raised by","Work done with that tool.","A higher level","Less time per job.","Carried","Up to 8 tools and up to 8 goods.","Toolbox","In the house, for the rest.","Watering can","Fill it at the well."],
        ["Shipping and gold","What goes in a shipping bin is paid for that evening.","","Bins","One by the fields, and more for eggs, milk and wool.","Collected by","The Shipper, every evening.","The horse","Its saddlebags take crops and ship them too."],
        ["Marriage","A church wedding, held on a Sunday.","","Candidates","Maria, Popuri, Elli, Ann, Karen.","The day","The first Sunday after she accepts.","Needs","A kitchen in the house, the blue feather, and her heart at pink, its top colour.","Blue feather","Rick’s shop, once one of the five is ready."],
        ["Festivals","Most fill the Town Square; the daytime ones shut the shops.","","Spring","New Year’s Festival (from year 2), Planting Festival, Horse Race, Flower Festival.","Summer","Fireworks, Vegetable Festival, Firefly Festival, Sea Festival.","Autumn","Cow Festival, Harvest Festival, Egg Festival, a second Horse Race.","Winter","Thanksgiving, Dog Race, Starry Night, Spirit Festival, New Year’s Eve.","Races","Enter your own horse or dog, or bet on the others for medals, which buy prizes."],
        ["Saving","The diary by the bed saves the game.","","Without it","Bed still ends the day, unsaved."],
    ],
};
