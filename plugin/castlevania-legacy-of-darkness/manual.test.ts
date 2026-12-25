import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEvaluationContext, evaluate, referenceFound, spoilerProblems, spoilerView, type GameState, type ReferenceEntry } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { ADDRESSES as A, GAME_STATE_MANAGER as GSM } from './addresses.js';
import { console64 } from '../fake-console.js';
import { ITEMS } from './items.js';
import { PEOPLE_SECTION_ID } from './manual.js';
import { cvlodPack, DAY_STARTS_HOUR, NIGHT_STARTS_HOUR } from './pack.js';
import { STAGES } from './places.js';
import { CHARACTERS, type CvlodRaw, cvlodSource, cvlodState } from './source.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const registryDir = path.join(here, '..', 'registry', 'games', 'castlevania-legacy-of-darkness');
const cat = cvlodPack.catalogue;

const section = (id: string) => {
    const s = cat.reference.find(x => x.id === id);
    if (!s) throw new Error(`no Ref section ${id}`);
    return s;
};
const people = () => section(PEOPLE_SECTION_ID).entries;
const person = (id: string) => {
    const e = people().find(x => x.id === `person_${id}`);
    if (!e) throw new Error(`no person ${id}`);
    return e;
};
const manualEntries = () => ['backstory', PEOPLE_SECTION_ID, 'how_to_play'].flatMap(id => section(id).entries);
const texts = (e: ReferenceEntry) => [e.title, e.summary ?? '', e.where ?? '', ...(e.notes ?? []), ...(e.rows ?? []).flatMap(r => [r.label, r.detail])];
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* a name as a whole word, in its own case ("Carrie", not "carried") */
const wordIn = (name: string) => new RegExp(`(?<![\\p{L}\\p{N}_-])${escaped(name)}(?![\\p{L}\\p{N}_-])`, 'u');
/* a word's stem, any case ("sacrific" in "Sacrifice") */
const stemIn = (stem: string) => new RegExp(`(?<![\\p{L}\\p{N}_-])${escaped(stem)}`, 'iu');

/* about one line beside a picture at phone width (the core's ui:demo, QUEST-08) */
const SUMMARY_MAX_CHARS = 64;

/*
 * The save's character byte of each of the four (addresses.ts `character`, each checked on screen
 * in the save runs), written out here, not read from the code under test, and who each opens.
 */
const OPENS: ReadonlyArray<readonly [number, string, readonly string[]]> = [
    [0, 'Reinhardt', ['reinhardt']],
    [1, 'Carrie', ['carrie']],
    [2, 'Cornell', []],
    [3, 'Henry', ['henry']],
    /* an id past the four (a hacked save) opens no one */
    [4, 'character #4', []],
];
const BOOKLET_CAST = ['cornell', 'ada', 'ortega', 'dracula', 'renon'];
const LATER = ['henry', 'reinhardt', 'carrie'];

/* the names only a later quest may tell, every word of each */
const LATER_NAMES = ['Henry', 'Reinhardt', 'Schneider', 'Carrie', 'Fernandez'];
/*
 * Turns of Cornell's story the pack never tells (it reads no story progress), nor the later
 * quests' own: who sides with Dracula, who is behind the raid, what the castle wants of Cornell,
 * Renon's price, and how it ends.
 */
const TWIST_NAMES = ['Gilles', 'Actrise', 'Mary', 'Rosa', 'Death'];
const TWIST_STEMS = ['chimera', 'betray', 'allied', 'sides with', 'sacrific', 'true aim', 'demon', 'soul', '30,000', 'ending', 'defeats Dracula', 'saves Ada', 'rescued'];
const tellsTwist = (t: string) => TWIST_NAMES.some(n => wordIn(n).test(t)) || TWIST_STEMS.some(w => stemIn(w).test(t));

const NO_ITEMS: Record<string, number> = Object.fromEntries(ITEMS.map(item => [item.id, 0]));
const ALL_ITEMS: Record<string, number> = Object.fromEntries(ITEMS.map(item => [item.id, 9]));
const EVERY_EVENT_FLAG: readonly number[] = new Array<number>(A.eventFlagBytes).fill(0xff);

/* the game's state ids (addresses.ts `GAME_STATE_MANAGER`) */
const GAMEPLAY = 3;
const LOGOS = 1;
const OPENING = 5;
const TITLE = 6;
const DEMO = 7;
const FILE_SELECT = 8;
const CREDITS = 10;
const GAME_OVER = 11;
const OPTIONS = 9;
const PAK_WARNING = 4;
const EXPANSION_PAK = 12;
/* the story scenes' map (places.ts SCENES) */
const SCENE_MAP = 0x2c;

const raw = (over: Partial<CvlodRaw>): CvlodRaw => ({
    gameState: GAMEPLAY,
    map: 0x10,
    currentMap: over.map ?? 0x10,
    health: 10000,
    jewels: 0,
    gold: 0,
    subWeapon: 0,
    powerUp: 0,
    hour: 8,
    minute: 0,
    character: 2,
    status: 0,
    items: NO_ITEMS,
    eventFlags: new Array<number>(A.eventFlagBytes).fill(0),
    saveFlags: 0x20,
    player: null,
    enemies: [],
    ...over,
});
const inPlay = (character: number, over: Partial<CvlodRaw> = {}) => cvlodState(raw({ character, ...over }), 0);

/* the state through memory: the game's state id, then the save's character byte */
const MANAGER = 0x80300000;
function polled(gameState: number, character: number, manager = MANAGER): GameState {
    const c = console64('ND4E.0');
    c.write(A.gameStateManager, 4, manager);
    c.write(MANAGER + GSM.state, 4, gameState);
    c.write(A.character, 2, character);
    c.write(A.map, 1, 0x10);
    c.write(A.currentMap, 1, 0x10);
    const state = cvlodSource.createSession(c.memory)?.poll();
    if (!state) throw new Error('the source made no state');
    return state;
}

const ctxOf = (s: GameState) => createEvaluationContext(cat, s);
const views = (e: ReferenceEntry, s: GameState) => {
    const ctx = ctxOf(s);
    return (['found', 'left'] as const).map(level =>
        spoilerView(level, { found: referenceFound(e, s, ctx), safe: e.revealWhen ? evaluate(e.revealWhen, s, ctx) : undefined, kind: 'title' }),
    );
};
const shownAt = (s: GameState) => people().filter(e => views(e, s).every(v => v === 'shown')).map(e => e.id.replace(/^person_/, ''));

/*
 * States where the save's character isn't read, each with every item, event flag and the
 * character byte set to a later one: the Konami logos, the opening, the title, the attract demo,
 * the file and player select, game over and the credits.
 */
const UNREAD: ReadonlyArray<readonly [string, number]> = [
    ['the logos', LOGOS],
    ['the opening', OPENING],
    ['the title', TITLE],
    ['the attract demo', DEMO],
    ['the file and player select', FILE_SELECT],
    ['game over', GAME_OVER],
    ['the credits', CREDITS],
    ['options', OPTIONS],
    ['the Controller Pak warning', PAK_WARNING],
    ['the Expansion Pak screen', EXPANSION_PAK],
    ['a load into play (the change pending)', -GAMEPLAY],
];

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

/* what describeState says for Cornell in every named stage, by day, at night, poisoned and bitten, carrying everything */
const cornellLines = () =>
    [...STAGES.keys()].flatMap(map =>
        [
            { map },
            { map, hour: 20, status: 0x08 },
            { map, status: 0x04, items: ALL_ITEMS, subWeapon: 3, powerUp: 2 },
        ].flatMap(over => cvlodPack.describeState?.(inPlay(2, over)) ?? []),
    );

describe("CVLODREF-01: Ref reads like the game's manual", () => {
    it('CVLODREF-01: reads Stages, then Backstory, People, How to Play', () => {
        expect(cat.reference.map(s => [s.id, s.title])).toEqual([
            ['stages', 'Stages'],
            ['backstory', 'Backstory'],
            ['people', 'People'],
            ['how_to_play', 'How to Play'],
        ]);
        expect(manualEntries().flatMap(texts).filter(t => /TODO/.test(t))).toEqual([]);
    });

    it('CVLODREF-01: lists the booklet’s cast, then the later three, each "Name, the description" with a Where line', () => {
        expect(people().map(e => e.id)).toEqual([...BOOKLET_CAST, ...LATER].map(id => `person_${id}`));
        expect(people().map(e => e.title.split(',')[0])).toEqual(['Cornell', 'Ada', 'Ortega', 'Count Dracula', 'Renon', 'Henry', 'Reinhardt Schneider', 'Carrie Fernandez']);
        for (const e of people()) {
            expect(e.title, e.id).toMatch(/^[^,]+, (the |Cornell’s )[^,]+$/);
            expect(e.where, e.id).toMatch(/\S.*\.$/);
        }
    });

    it('CVLODREF-01: every summary is one short line', () => {
        const long = manualEntries().filter(e => (e.summary?.length ?? 0) > SUMMARY_MAX_CHARS || (e.summary ?? '') === '');
        expect(long.map(e => e.id)).toEqual([]);
    });

    it('CVLODREF-01: names no stage by its name: the first, Foggy Lake, is told as a place', () => {
        const named = [...new Set(STAGES.values())].filter(n => manualEntries().flatMap(texts).some(t => t.includes(n)));
        expect(named).toEqual([]);
    });
});

describe('CVLODREF-02: a later character is told only while a save of theirs is in play', () => {
    it('CVLODREF-02: the booklet’s cast takes no gate; the later three their own character byte', () => {
        for (const id of BOOKLET_CAST) expect(person(id).revealWhen, id).toBeUndefined();
        expect(LATER.map(id => person(id).revealWhen)).toEqual([
            { counter: 'character', gte: 3, lte: 3 },
            { counter: 'character', gte: 0, lte: 0 },
            { counter: 'character', gte: 1, lte: 1 },
        ]);
    });

    it.each(OPENS)('CVLODREF-02: a save of character %i (%s) in play opens %j, in a stage and in a story scene', (character, name, opens) => {
        for (const s of [inPlay(character), inPlay(character, { map: SCENE_MAP, currentMap: SCENE_MAP })]) {
            expect(s.counters?.character).toBe(character);
            expect(shownAt(s), name).toEqual([...BOOKLET_CAST, ...LATER.filter(id => opens.includes(id))]);
        }
    });

    it.each(OPENS)('CVLODREF-02: read from memory in play, character %i (%s) opens %j', (character, name, opens) => {
        expect(shownAt(polled(GAMEPLAY, character)), name).toEqual([...BOOKLET_CAST, ...LATER.filter(id => opens.includes(id))]);
    });

    it.each(UNREAD)('CVLODREF-02: at %s the character is unread, and the later three stay back whatever the byte holds', (_, gameState) => {
        for (const character of [0, 1, 3, 0xffff]) {
            const s = polled(gameState, character);
            expect(s.counters).not.toHaveProperty('character');
            for (const id of LATER) expect(views(person(id), s), `${id} at byte ${character}`).toEqual(['withheld', 'masked']);
            expect(shownAt(s)).toEqual(BOOKLET_CAST);
        }
    });

    it('CVLODREF-02: at boot, before the state manager exists, the later three stay back', () => {
        const s = polled(GAMEPLAY, 3, 0);
        expect(s.counters).not.toHaveProperty('character');
        expect(shownAt(s)).toEqual(BOOKLET_CAST);
    });

    it.each(OPENS)('CVLODREF-02: in play with every item, event flag and save flag set, character %i (%s) still opens only %j', (character, name, opens) => {
        const full = { items: ALL_ITEMS, eventFlags: EVERY_EVENT_FLAG, saveFlags: 0xff, subWeapon: 3, powerUp: 2, status: 0xff, hour: 23 };
        /* a story scene sends the character alone; a stage sends the items and flags too */
        expect(inPlay(character, full).flagSets?.['event-flags']?.every(b => b === 0xff), name).toBe(true);
        for (const s of [inPlay(character, full), inPlay(character, { ...full, map: SCENE_MAP, currentMap: SCENE_MAP })]) {
            expect(shownAt(s), name).toEqual([...BOOKLET_CAST, ...LATER.filter(id => opens.includes(id))]);
        }
    });

    it('CVLODREF-02: over a save’s run (file select, play, a scene, game over, a load, play again), an entry shown in play is shown at every later read in play, and stays back off play', () => {
        for (const [character, name, opens] of OPENS) {
            const inPlayShown = [...BOOKLET_CAST, ...LATER.filter(id => opens.includes(id))];
            const run: ReadonlyArray<readonly [GameState, readonly string[]]> = [
                [polled(FILE_SELECT, character), BOOKLET_CAST],
                [inPlay(character, { map: 0x10 }), inPlayShown],
                [inPlay(character, { map: SCENE_MAP, currentMap: SCENE_MAP, hour: 19 }), inPlayShown],
                ...[...STAGES.keys()].map((map, k): readonly [GameState, readonly string[]] => [
                    inPlay(character, { map, hour: k % 24, gold: k * 100, items: k % 2 ? ALL_ITEMS : NO_ITEMS, subWeapon: k % 5 }),
                    inPlayShown,
                ]),
                [polled(GAME_OVER, character), BOOKLET_CAST],
                [polled(-GAMEPLAY, character), BOOKLET_CAST],
                [inPlay(character, { map: 0x2e, eventFlags: EVERY_EVENT_FLAG }), inPlayShown],
            ];
            for (const [s, shown] of run) expect(shownAt(s), `${name} at ${s.phase} ${s.locationId}`).toEqual(shown);
        }
    });

    it('CVLODREF-02: a later character’s entry names neither of the other two', () => {
        for (const id of LATER) {
            const own = (person(id).title.split(',')[0] ?? '').split(' ');
            const others = LATER_NAMES.filter(n => !own.includes(n));
            expect(
                texts(person(id)).filter(t => others.some(n => wordIn(n).test(t))),
                id,
            ).toEqual([]);
        }
    });
});

describe('CVLODREF-03: How to Play', () => {
    const how = () => section('how_to_play').entries;
    const entry = (id: string) => {
        const e = how().find(x => x.id === `how_${id}`);
        if (!e) throw new Error(`no How to Play entry ${id}`);
        return e;
    };
    const rowsOf = (id: string) => (entry(id).rows ?? []).map(r => [r.label, r.detail] as const);

    it('CVLODREF-03: covers the buttons to saving, in that order, from the start', () => {
        expect(how().map(e => e.id)).toEqual(['how_controls', 'how_health', 'how_jewels', 'how_clock', 'how_shop', 'how_saving']);
        for (const e of how()) expect(e.revealWhen, e.id).toBeUndefined();
    });

    it('CVLODREF-03: each button does its own job, in its own row only', () => {
        const jobs: ReadonlyArray<readonly [string, RegExp]> = [
            ['Control Stick', /Walk/],
            ['A Button', /Jump/],
            ['A Button, at a ledge', /ledge/],
            ['B Button', /at range/],
            ['C Left', /up close/],
            ['C Down', /sub-weapon/],
            ['C Right', /doors and levers/],
            ['C Up', /camera mode/],
            ['C Up, held', /look around/],
            ['Z Button', /Crouch/],
            ['Z Button, at a run', /Slide/],
            ['R Button', /Bring the camera behind/],
            ['R Button, held', /Lock on/],
            ['L Button', /werewolf/],
            ['+Control Pad', /close, middle or far/],
            ['START', /items screen/],
        ];
        const rows = rowsOf('controls');
        expect(rows.map(([label]) => label)).toEqual(jobs.map(([label]) => label));
        for (const [label, job] of jobs) expect(rows.filter(([, d]) => job.test(d)).map(([l]) => l), label).toEqual([label]);
        expect(rows.find(([l]) => l === 'L Button')?.[1]).toMatch(/Cornell alone/);
    });

    it('CVLODREF-03: day and night start at the pack’s own hours, and the cards jump to them', () => {
        expect([DAY_STARTS_HOUR, NIGHT_STARTS_HOUR]).toEqual([6, 18]);
        expect(rowsOf('clock')).toEqual([
            ['Day', 'From 06:00.'],
            ['Night', 'From 18:00. Vampires come out after dark.'],
            ['Sun card', 'Moves the clock on to 06:00.'],
            ['Moon card', 'Moves the clock on to 18:00.'],
        ]);
    });

    it('CVLODREF-03: the jewels’ worth and each sub-weapon’s path, row by row', () => {
        expect(rowsOf('jewels').map(([l]) => l)).toEqual(['Small red jewel', 'Large red jewel', 'Found in', 'Knife', 'Axe', 'Holy water', 'Cross', 'Levels', 'Higher levels', 'PowerUp']);
        expect(rowsOf('jewels').slice(0, 2)).toEqual([
            ['Small red jewel', 'Worth 5.'],
            ['Large red jewel', 'Worth 10.'],
        ]);
        const paths: ReadonlyArray<readonly [string, RegExp]> = [
            ['Knife', /Straight/],
            ['Axe', /arc/],
            ['Holy water', /where it lands/],
            ['Cross', /circling/],
        ];
        for (const [label, how] of paths) expect(rowsOf('jewels').filter(([, d]) => how.test(d)).map(([l]) => l), label).toEqual([label]);
        expect(rowsOf('jewels').find(([l]) => l === 'Levels')?.[1]).toMatch(/^1 to 3, the digit in the box/);
    });

    it('CVLODREF-03: the cures match the statuses the pack names', () => {
        expect(rowsOf('health').find(([l]) => l === 'Poison')?.[1]).toMatch(/Cure ampoule/);
        expect(rowsOf('health').find(([l]) => l === 'Vampire bite')?.[1]).toMatch(/Purifying/);
        expect(rowsOf('health').filter(([, d]) => /Cure ampoule|Purifying/.test(d)).map(([l]) => l)).toEqual(['Poison', 'Vampire bite']);
    });
});

describe('CVLODREF-04: what the pack draws whatever the save holds names no later character and no twist', () => {
    const drawn = () => [...alwaysDrawn(cat), ...registryStrings(), ...cornellLines()];

    it('CVLODREF-04: the sweep reaches stage names, counter labels, items, chips, the Ref, the registry and describeState', () => {
        expect(drawn()).toEqual(
            expect.arrayContaining(['Castle Keep (final battle)', 'Red jewels', 'Oldreys Diary', 'Cure the bite?', 'Where it begins', 'Renon, the salesman', 'Forest of Silence', 'playing as Cornell', 'Menus']),
        );
    });

    it('CVLODREF-04: no always-drawn string names a later character', () => {
        expect(drawn().filter(t => LATER_NAMES.some(n => wordIn(n).test(t)))).toEqual([]);
    });

    it('CVLODREF-04: no string the pack draws, gated or not, tells a twist or the ending', () => {
        const displays = cat.counters.flatMap(c => Object.values(c.display ?? {}));
        expect(displays).toEqual(expect.arrayContaining(['Henry', 'Vampire bite']));
        const lines = [...Object.keys(CHARACTERS).map(Number), 4].flatMap(c => cvlodPack.describeState?.(inPlay(c, { status: 0x0c, items: ALL_ITEMS, subWeapon: 2 })) ?? []);
        expect(lines).toEqual(expect.arrayContaining(['playing as Henry', 'playing as character #4']));
        const all = [...drawn(), ...manualEntries().flatMap(texts), ...displays, ...lines];
        expect(all.filter(tellsTwist)).toEqual([]);
    });

    it('CVLODREF-04: the one place the pack names them is the Character counter’s value names, drawn only for the save in play', () => {
        const withDisplay = cat.counters.filter(c => c.display !== undefined && LATER_NAMES.some(n => Object.values(c.display ?? {}).some(v => wordIn(n).test(v))));
        expect(withDisplay.map(c => c.id)).toEqual(['character']);
    });

    it('CVLODREF-04: spoilerProblems finds nothing', () => expect(spoilerProblems(cat)).toEqual([]));

    it('CVLODREF-04: the always-shown Ref intros, Backstory and booklet cast read as pinned', () => {
        expect(cat.reference.map(s => s.intro ?? '')).toEqual([
            '',
            '',
            'Who Cornell knows, and who he will deal with. More are told once you play their quest.',
            'The buttons, harm and healing, jewels and sub-weapons, the clock, Renon and saving.',
        ]);
        expect(section('backstory').entries.map(texts)).toEqual([
            ['Where it begins', 'Cornell, Dracula’s castle, the year 1844.', '', 'Who', 'Cornell, a man-beast.', 'Missing', 'Ada, his younger sister.', 'Whose castle', 'Count Dracula’s, newly returned.', 'First stop', 'A lake under fog.'],
            ['What you play', 'Cornell’s quest first; more open after it.', '', 'Players', 'One.', 'At a new game', 'The difficulty, then the character.'],
        ]);
        expect(BOOKLET_CAST.map(id => texts(person(id)))).toEqual([
            ['Cornell, the man-beast', 'The hero, who can take a wolf’s form.', 'Played from the start.', 'His people', 'The man-beasts, who keep their power sealed.', 'His own', 'Unsealed by a year of hard training.', 'Wolf form fuel', 'Red jewels, spent until there are none.', 'Wolf form', 'Tougher, and stronger in a fight.'],
            ['Ada, Cornell’s sister', 'Younger than Cornell; taken when the village burned.', 'Somewhere in the castle.'],
            ['Ortega, Cornell’s rival', 'A man-beast, Cornell’s friend from boyhood.', 'One of Cornell’s own people.', 'Fights', 'Martial arts.'],
            ['Count Dracula, the castle’s lord', 'The vampire lord; the castle is his.', 'At the heart of his castle.'],
            ['Renon, the salesman', 'A trader in the castle who takes gold.', 'Wherever a contract lies; touch it and he comes.', 'His stock', 'Food, cures, a healing kit, Sun and Moon cards.'],
        ]);
        /* gated, but only the twist list would stand between them and a turn of the story: pinned too */
        expect(LATER.map(id => texts(person(id)))).toEqual([
            ['Henry, the knight', 'Knight of the Church, on a rescue.', 'His own quest.', 'His task', 'Six children are missing in the castle; he has seven days to bring them out.', 'His gun', 'Six shots, then a pause to reload.'],
            ['Reinhardt Schneider, the hunter', 'Belmont, vampire hunter, whip.', 'His own quest.', 'Up close', 'A short sword.', 'At range', 'The whip, stronger with each power-up.'],
            ['Carrie Fernandez, the young witch', 'Witch; orbs of magic.', 'Her own quest.', 'Up close', 'Rings.', 'At range', 'Orbs that home in; hold the button to charge one.'],
        ]);
        expect(section('how_to_play').entries.map(texts)).toEqual([
            ['The buttons', 'The first button setting; Options has two more.', '', 'Auto, Battle and Action are the camera modes; boss fights and some scenes pick one for you.', 'Control Stick', 'Walk, or push further to run; flick back to turn around.', 'A Button', 'Jump, standing or on the move.', 'A Button, at a ledge', 'Climb: catch the ledge mid-jump, push on.', 'B Button', 'Strike at range.', 'C Left', 'Strike up close.', 'C Down', 'Throw the sub-weapon.', 'C Right', 'Talk to people, take items, search, work doors and levers.', 'C Up', 'Switch the camera mode.', 'C Up, held', 'Tilt the stick to look around.', 'Z Button', 'Crouch.', 'Z Button, at a run', 'Slide, which can hurt an enemy.', 'R Button', 'Bring the camera behind you.', 'R Button, held', 'Lock on to the nearest enemy.', 'L Button', 'Turn into the werewolf (Cornell alone).', '+Control Pad', 'Step the camera: close, middle or far.', 'START', 'The items screen.'],
            ['Health and harm', 'An empty bar ends the game, and so can a fall.', '', 'Takes health', 'Enemies, traps, long drops.', 'Ends it at once', 'A cliff, some floors, deep or bottomless water.', 'Poison', 'Health ebbs away. Cure: a Cure ampoule.', 'Vampire bite', 'Blocks healing items and the ranged strike. Cure: Purifying. Untreated, you turn, and the game ends.', 'Healing', 'Roast beef heals more than roast chicken.'],
            ['Red jewels and sub-weapons', 'Jewels are what the sub-weapons and the werewolf spend.', '', 'Small red jewel', 'Worth 5.', 'Large red jewel', 'Worth 10.', 'Found in', 'Candles and torches, and what beaten enemies leave.', 'Knife', 'Straight line, and fast.', 'Axe', 'An arc.', 'Holy water', 'Holy fire where it lands.', 'Cross', 'A circling path.', 'Levels', '1 to 3, the digit in the box; a second of the same kind raises it.', 'Higher levels', 'Fire on the knife, thunder and a shock wave on the axe, up to three hit by the cross, harder holy water.', 'PowerUp', 'Up to two held; the ranged strike gets stronger.'],
            ['Day and night', 'The game keeps a clock: the sun by day, the moon by night.', '', 'Some doors and devices work only by day, others only by night.', 'Day', 'From 06:00.', 'Night', 'From 18:00. Vampires come out after dark.', 'Sun card', 'Moves the clock on to 06:00.', 'Moon card', 'Moves the clock on to 18:00.'],
            ['Gold, Renon and keys', 'Gold buys from Renon; keys open their doors.', '', 'Gold', 'From beaten enemies, and in bags of gold.', 'The contract', 'Left in several places. Touch it to call Renon and buy.', 'Keys', 'Spent by the door each one fits, when you open it.'],
            ['Saving and continuing', 'Save at a White Jewel; it needs a Controller Pak.', '', 'White Jewel', 'Touch one and answer yes: the game goes into the file you loaded.', 'No Pak', 'Play goes on, but the White Jewels can’t save.', 'Kept', 'What has happened so far, the clock, your gold and items.', 'Game over', 'Pick up again from the last save, or from the stage’s start.'],
        ]);
    });
});
