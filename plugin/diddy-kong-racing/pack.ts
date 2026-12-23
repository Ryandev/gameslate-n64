import { n64Theme } from '../n64-theme.js';
import type { CatalogueMission, GamePack } from '@gameslate/sdk';
import {
    AMULET_PIECES,
    bossFlag,
    FIRST_PLACE,
    GAME_ID,
    keyFlag,
    raceFlag,
    rematchFlag,
    silverFlag,
    TAJ_CHALLENGES,
    TOTAL_BALLOONS,
    trophyCounter,
    WORLD_BALLOONS,
} from './source.js';
import { DKR_MANUAL } from './manual.js';
import { DKR_CHECKLISTS } from './checklists.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { BOSSES, DKR_PLACES, DKR_RACES, DOOR_WORLDS, TROPHY_WORLDS, WORLD_NAMES, type DkrWorld } from './tracks.js';

/*
 * What Diddy Kong Racing means to GameSlate: the adventure's balloons, keys, trophies, bosses and
 * amulet pieces, each track's win and silver-coin challenge as missions, and the racer's lap,
 * place and bananas. Every condition names an id this file or source.ts declares.
 */

const RACE_LAPS_MAX = 5;
const RACERS_MAX = 8;

/* the track each world's key is hidden in (it lies off the racing line, not in the hub) */
const KEY_TRACKS: Readonly<Record<string, string>> = {
    dino: 'ancient-lake',
    sherbet: 'crescent-island',
    snowflake: 'snowball-valley',
    dragon: 'boulder-canyon',
};

function keyTrackName(world: DkrWorld): string {
    const track = DKR_RACES.find(r => r.slug === KEY_TRACKS[world]);
    if (!track) throw new Error(`Diddy Kong Racing has no key track for ${world}`);
    return track.name;
}

const raceMissions: CatalogueMission[] = DKR_RACES.flatMap(race => {
    const section = race.world ? WORLD_NAMES[race.world] : race.name;
    return [
        { id: raceFlag(race.slug), title: `${race.name}: win the race`, group: 'main', section, location: race.slug, done: { flag: raceFlag(race.slug) } },
        {
            id: silverFlag(race.slug),
            title: `${race.name}: silver coin challenge`,
            group: 'side',
            section,
            location: race.slug,
            done: { flag: silverFlag(race.slug) },
        },
    ];
});

const worldMissions: CatalogueMission[] = DOOR_WORLDS.flatMap(world => {
    const section = WORLD_NAMES[world];
    return [
        { id: bossFlag(world), title: `Beat ${BOSSES[world]}`, group: 'main', section, done: { flag: bossFlag(world) } },
        { id: keyFlag(world), title: `Find the ${section} key`, group: 'side', section, done: { flag: keyFlag(world) } },
        { id: rematchFlag(world), title: `Beat ${BOSSES[world]} again`, group: 'main', section, done: { flag: rematchFlag(world) } },
    ];
});

const trophyMissions: CatalogueMission[] = TROPHY_WORLDS.map(world => ({
    id: trophyCounter(world),
    title: `Win the ${WORLD_NAMES[world]} trophy race`,
    group: 'main',
    section: WORLD_NAMES[world],
    done: { counter: trophyCounter(world), gte: FIRST_PLACE },
}));

const finalMissions: CatalogueMission[] = [
    { id: 'wizpig_1', title: 'Beat Wizpig', group: 'main', section: 'Wizpig', location: 'wizpig-1', done: { flag: 'wizpig_1' } },
    { id: 'wizpig_2', title: 'Beat Wizpig in Future Fun Land', group: 'main', section: 'Wizpig', location: 'wizpig-2', done: { flag: 'wizpig_2' } },
    ...TAJ_CHALLENGES.map(t => ({ id: t.id, title: t.title, group: 'side' as const, section: 'Taj', location: 'central-area', done: { flag: t.id } })),
];

const LOCATIONS: Readonly<Record<string, string>> = {
    menus: 'the menus',
    cutscene: 'a cutscene',
    ...Object.fromEntries(DKR_PLACES.map(p => [p.slug, p.name])),
};

export function placeName(locationId: string): string {
    const name = LOCATIONS[locationId];
    if (name === undefined) throw new Error(`Diddy Kong Racing location ${locationId} is not a place`);
    return name;
}

export const dkrPack: GamePack = {
    /* Timber's Island sky; the balloon gold */
    theme: {
        ...n64Theme({ base: '#0c1a38', accent: '#f2c31a', page: ['#8ec2ff', '#4a7fe0'] }),
        /* the HUD's and menus' own pictures (hud-icons.ts); the app's stand in until the player's assets are built */
        tabIcons: { inventory: 'banana', missions: 'gold_balloon' },
    },
    id: GAME_ID,
    title: 'Diddy Kong Racing',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: DOOR_WORLDS.map(w => ({ id: `key-${w}`, label: `${WORLD_NAMES[w]} key`, category: 'keys', icon: 'key', short: WORLD_NAMES[w].split(' ')[0], source: `Hidden in ${keyTrackName(w)}` })),
        counters: [
            { id: 'balloons', label: 'Balloons', max: TOTAL_BALLOONS, icon: 'gold_balloon' },
            { id: 'worldBalloons', label: 'Balloons here', max: WORLD_BALLOONS, icon: 'gold_balloon' },
            { id: 'keys', label: 'Keys', max: DOOR_WORLDS.length, role: 'keys', icon: 'key' },
            { id: 'ttAmulet', label: 'T.T. amulet pieces', max: AMULET_PIECES, icon: 'tt_amulet' },
            { id: 'wizpigAmulet', label: 'Wizpig amulet pieces', max: AMULET_PIECES, icon: 'wizpig_amulet' },
            ...TROPHY_WORLDS.map(w => ({ id: trophyCounter(w), label: `${WORLD_NAMES[w]} trophy`, max: FIRST_PLACE, icon: 'trophy' })),
            { id: 'bananas', label: 'Bananas', icon: 'banana' },
            /* where the player stands now, not progress toward a whole: there is nothing to list (design rule 12) */
            { id: 'lap', label: 'Lap', max: RACE_LAPS_MAX, amount: true },
            { id: 'position', label: 'Place', max: RACERS_MAX, amount: true },
        ],
        flagSets: [],
        inventoryLayouts: [
            { kind: 'counters', id: 'race', title: 'This race', counters: ['position', 'lap', 'bananas'] },
            { kind: 'counters', id: 'adventure', title: 'Adventure', counters: ['balloons', 'worldBalloons', 'ttAmulet', 'wizpigAmulet'] },
            { kind: 'slotGrid', id: 'keys', title: 'Keys', columns: 4, slots: DOOR_WORLDS.map(w => `key-${w}`) },
        ],
        missions: [...raceMissions, ...worldMissions, ...trophyMissions, ...finalMissions],
        collectibles: DKR_CHECKLISTS,
        reference: [
            {
                id: 'balloon-doors',
                title: 'Balloon doors',
                /* each door by what it opens, with what it takes on the Needs line (design rule 10) */
                entries: [
                    { id: 'boss', title: "The world's boss race", needsText: 'Four races won in that world' },
                    { id: 'rematch', title: "The boss's second race", needsText: `${WORLD_BALLOONS} balloons in that world, the silver coin balloons with them` },
                    { id: 'all', title: `${TOTAL_BALLOONS} balloons`, notes: ['Every balloon in the adventure.'] },
                ],
            },
            /* the manual's sections follow the balloon doors (manual.ts; manual.test.ts covers them) */
            ...DKR_MANUAL,
        ],
        chips: [
            {
                id: 'race-tip',
                label: 'Tip for this race',
                prompt: 'In Diddy Kong Racing I am racing {location}, lap {counter:lap}, in place {counter:position}. Give me a short tip for this track.',
                when: { counter: 'lap', gte: 1 },
            },
            {
                id: 'balloons-here',
                label: 'Balloons left here?',
                prompt: `In Diddy Kong Racing I am in {location} with {counter:worldBalloons} of ${WORLD_BALLOONS} balloons for this world. Which races or challenges give the rest?`,
                when: { counter: 'worldBalloons', lte: WORLD_BALLOONS - 1 },
            },
        ],
        pinRules: [],
        pinCategories: [
            { id: PIN_CATEGORIES.balloons, label: 'Golden Balloons', shownByDefault: true, icon: 'item', doneWord: 'Collected' },
            { id: PIN_CATEGORIES.races, label: 'Tracks and trophy races', shownByDefault: true, icon: 'door', doneWord: 'Collected' },
            { id: PIN_CATEGORIES.amulets, label: 'Amulet pieces', shownByDefault: true, icon: 'powerup', doneWord: 'Collected' },
            { id: PIN_CATEGORIES.keys, label: 'World keys', shownByDefault: true, icon: 'key', doneWord: 'Collected' },
            { id: PIN_CATEGORIES.silverCoins, label: 'Silver coins', shownByDefault: true, icon: 'bonus', doneWord: 'Collected' },
            { id: PIN_CATEGORIES.ways, label: 'Ways to other places', shownByDefault: true, icon: 'exit' },
            /* dozens on some tracks, and nothing to complete: off until asked for */
            { id: PIN_CATEGORIES.bananas, label: 'Bananas', shownByDefault: false, icon: 'item' },
        ],
    },
    describeState: state => {
        const c = state.counters ?? {};
        return [
            placeName(state.locationId),
            ...(c.balloons !== undefined ? [`${c.balloons} of ${TOTAL_BALLOONS} balloons`] : []),
            ...(c.lap !== undefined ? [`lap ${c.lap}, place ${c.position ?? '?'}`] : []),
            ...(c.bananas !== undefined ? [`${c.bananas} bananas`] : []),
            ...(state.flags.tracksMode ? ['Tracks mode (no adventure file)'] : []),
        ];
    },
};
