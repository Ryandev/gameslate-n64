import type { CatalogueChip, CatalogueMission, Condition, ReferenceSection } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';
import { getMap } from './maps.js';
import { BANANA_LEVELS, FILE_FLAG_SET, fileFlagBit, KEY_FLAGS, KONGS, LEVELS, SAVE_ITEMS } from './save.js';

/*
 * The levels as a player plans them: what each one asks for and what it hands out, in our own
 * words, each fact checked against two sources (the commit names them): the kongs freed there, the
 * boss and the kong it's fought as (gWorldRequiredKongs, 3C10_map_transition.c), and what the
 * shops sell from each level on (the shops' offer tables, gShop*Offers, menu/1AF0_shop.c). The
 * game's costs (what B. Locker and Scoff ask, the shops' prices) are gameplay values, which stay
 * off the repo (data-licensing.md, ruled 2026-12-06). Missions and chips read the save's
 * per-level counts (save.ts) live.
 */

interface LevelGuide {
    boss?: { name: string; kong: string };
    freed?: string;
    cranky?: string;
    funky?: string;
    candy?: string;
}

/* by world, 0-7 (the seven levels and DK Isles), then Hideout Helm */
const GUIDES: Readonly<Record<string, LevelGuide>> = {
    'jungle-japes': {
        boss: { name: 'Army Dillo', kong: 'Donkey Kong' },
        freed: 'Diddy Kong',
        cranky: 'Baboon Blast (Donkey), Chimpy Charge (Diddy)',
        funky: "Each kong's weapon",
    },
    'angry-aztec': {
        boss: { name: 'Dogadon', kong: 'Diddy Kong' },
        freed: 'Lanky Kong and Tiny Kong',
        cranky: 'Strong Kong (Donkey), Rocketbarrel Boost (Diddy); OrangStand (Lanky) and Mini Monkey (Tiny) once they are freed',
        candy: "Each kong's instrument",
    },
    'frantic-factory': {
        boss: { name: 'Mad Jack', kong: 'Tiny Kong' },
        freed: 'Chunky Kong',
        cranky: 'Gorilla Grab (Donkey), Simian Spring (Diddy), Baboon Balloon (Lanky), Pony Tail Twirl (Tiny); Hunky Chunky and Primate Punch (Chunky)',
        funky: 'A bigger ammo belt',
    },
    'gloomy-galleon': {
        boss: { name: 'Puftoss', kong: 'Lanky Kong' },
        candy: 'The first instrument upgrade',
    },
    'fungi-forest': {
        boss: { name: 'Dogadon', kong: 'Chunky Kong' },
        cranky: 'Super Simian Slam, for every kong',
        funky: 'Homing ammo',
    },
    'crystal-caves': {
        boss: { name: 'Army Dillo', kong: 'Donkey Kong' },
        cranky: 'OrangStand Sprint (Lanky), Monkeyport (Tiny), Gorilla Gone (Chunky)',
        funky: 'The biggest ammo belt',
        candy: 'An extra melon of health',
    },
    'creepy-castle': {
        boss: { name: 'King Kut Out', kong: 'Lanky Kong' },
        cranky: 'Super Duper Simian Slam, for every kong',
        funky: 'The sniper scope',
        candy: 'The second instrument upgrade',
    },
    'dk-isles': { cranky: 'Simian Slam, for every kong' },
    'hideout-helm': {},
};

function guideOf(id: string): LevelGuide {
    const guide = GUIDES[id];
    if (!guide) throw new Error(`DK64 has no guide for ${id}`);
    return guide;
}

/* DK Isles holds one golden banana more than the levels: Tiny's sixth (the Rareware one, gMapObjectFlags) */
const ISLES_EXTRA_KONG = 'tiny';
const GOLDEN_PER_KONG = 5;
/** A kong's golden bananas in a level: five, Tiny's six in DK Isles. */
export const goldenFor = (level: string, kong: string) => GOLDEN_PER_KONG + (level === 'dk-isles' && kong === ISLES_EXTRA_KONG ? 1 : 0);
/** Every golden banana of a level, as the pause menu counts them: 25, DK Isles 26. */
export const goldenTotal = (level: string) => KONGS.reduce((n, k) => n + goldenFor(level, k.id), 0);

const MAIN_MAPS: Readonly<Record<string, number>> = {
    'jungle-japes': C.MAP_JUNGLE_JAPES,
    'angry-aztec': C.MAP_ANGRY_AZTEC,
    'frantic-factory': C.MAP_FRANTIC_FACTORY,
    'gloomy-galleon': C.MAP_GLOOMY_GALLEON,
    'fungi-forest': C.MAP_FUNGI_FOREST,
    'crystal-caves': C.MAP_CRYSTAL_CAVES,
    'creepy-castle': C.MAP_CREEPY_CASTLE,
    'dk-isles': C.MAP_DK_ISLES,
    'hideout-helm': C.MAP_HIDEOUT_HELM,
};
const placeOf = (level: string) => {
    const map = MAIN_MAPS[level];
    if (map === undefined) throw new Error(`DK64 has no main map for ${level}`);
    return getMap(map).slug;
};

/*
 * A save item held, as its flag in the file's slot rather than `has`: outside a file the slot
 * isn't streamed, so a step is unknown there, not "to do" (the inventory is empty off a file)
 */
function held(itemId: string): Condition {
    const item = SAVE_ITEMS.find(i => i.id === itemId);
    if (!item) throw new Error(`DK64 has no save item ${itemId}`);
    return { bit: { set: FILE_FLAG_SET, ...fileFlagBit(item.flag) } };
}

const firstName = (kong: (typeof KONGS)[number]) => kong.name.split(' ')[0] ?? kong.name;

/** The per-level counters: golden bananas for the levels and DK Isles, coloured bananas for the levels, each per kong and in all. */
export const LEVEL_COUNTERS = [
    ...BANANA_LEVELS.flatMap(level => [
        { id: `gb-${level.id}`, label: `${level.name}: golden bananas`, max: goldenTotal(level.id) },
        ...KONGS.map(kong => ({ id: `gb-${level.id}-${kong.id}`, label: `${level.name}: ${firstName(kong)}'s golden bananas`, max: goldenFor(level.id, kong.id) })),
    ]),
    /* no max: the pause menu shows no total for them, and the medal comes at 75 */
    ...LEVELS.flatMap(level => [
        { id: `cb-${level.id}`, label: `${level.name}: coloured bananas` },
        ...KONGS.map(kong => ({ id: `cb-${level.id}-${kong.id}`, label: `${level.name}: ${firstName(kong)}'s coloured bananas` })),
    ]),
];

/** One counters layout a level: its golden bananas per kong, then its coloured bananas per kong. */
export const LEVEL_LAYOUTS = BANANA_LEVELS.map(level => ({
    kind: 'counters' as const,
    id: `level-${level.id}`,
    title: level.name,
    counters: [
        `gb-${level.id}`,
        ...KONGS.map(k => `gb-${level.id}-${k.id}`),
        ...(LEVELS.some(l => l.id === level.id) ? [`cb-${level.id}`, ...KONGS.map(k => `cb-${level.id}-${k.id}`)] : []),
    ],
}));

/** A mission a level: each kong's golden bananas, blueprints and medals, and its boss key. */
export const LEVEL_MISSIONS: CatalogueMission[] = [
    ...BANANA_LEVELS.map((level, world): CatalogueMission => {
        const isLevel = LEVELS.some(l => l.id === level.id);
        const steps = [
            ...KONGS.map(kong => ({
                id: `gb-${kong.id}`,
                label: `${kong.name}: all ${goldenFor(level.id, kong.id)} golden bananas`,
                done: { counter: `gb-${level.id}-${kong.id}`, gte: goldenFor(level.id, kong.id) },
            })),
            ...KONGS.map(kong => ({ id: `blueprint-${kong.id}`, label: `${kong.name}'s blueprint to Snide`, done: held(`blueprint-turned-${level.id}-${kong.id}`) })),
            ...(isLevel ? KONGS.map(kong => ({ id: `medal-${kong.id}`, label: `${kong.name}'s banana medal`, done: held(`medal-${level.id}-${kong.id}`) })) : []),
            ...(isLevel ? [{ id: 'key', label: `Boss Key ${world + 1}`, done: held(`key-${world + 1}`) }] : []),
        ];
        return {
            id: `level-${level.id}`,
            title: level.name,
            group: 'main',
            section: 'Levels',
            location: placeOf(level.id),
            done: { all: steps.map(s => s.done) },
            progress: { counter: `gb-${level.id}`, target: goldenTotal(level.id) },
            steps,
        };
    }),
    {
        id: 'level-hideout-helm',
        title: 'Hideout Helm',
        group: 'main',
        section: 'Levels',
        location: placeOf('hideout-helm'),
        done: { all: [...KONGS.map(kong => held(`medal-hideout-helm-${kong.id}`)), held(`key-${KEY_FLAGS.length}`)] },
        steps: [
            ...KONGS.map(kong => ({ id: `medal-${kong.id}`, label: `${kong.name}'s banana medal`, done: held(`medal-hideout-helm-${kong.id}`) })),
            { id: 'key', label: `Boss Key ${KEY_FLAGS.length}`, done: held(`key-${KEY_FLAGS.length}`) },
        ],
    },
    {
        id: 'kongs',
        title: 'Free the kongs',
        group: 'main',
        section: 'Kongs',
        done: { all: KONGS.filter(k => k.id !== 'dk').map(k => held(`kong-${k.id}`)) },
        steps: KONGS.filter(k => k.id !== 'dk').map(k => ({ id: k.id, label: `${k.name} freed`, done: held(`kong-${k.id}`) })),
    },
];

const LEVEL_ORDER = [...BANANA_LEVELS.slice(0, LEVELS.length), { id: 'hideout-helm', name: 'Hideout Helm' }, ...BANANA_LEVELS.slice(LEVELS.length)];

/*
 * A level shows once the player is into it: one of its golden bananas found, Hideout Helm once
 * Creepy Castle's key is won. The first level and DK Isles show from the start.
 */
function revealOf(level: string): { revealWhen?: Condition } {
    if (level === 'jungle-japes' || level === 'dk-isles') return {};
    if (level === 'hideout-helm') return { revealWhen: held(`key-${LEVELS.length}`) };
    return { revealWhen: { counter: `gb-${level}`, gte: 1 } };
}

/** Per level: its golden bananas, who is freed and fights the boss there, and what the shops sell from it on. */
export const LEVEL_REFERENCE: ReferenceSection = {
    id: 'levels',
    title: 'Levels',
    defaultOpen: true,
    entries: LEVEL_ORDER.map(level => {
        const g = guideOf(level.id);
        const rows = [
            { label: 'Golden bananas', detail: level.id === 'hideout-helm' ? 'None: five banana medals instead, one a kong' : `${goldenTotal(level.id)}, ${level.id === 'dk-isles' ? 'five a kong and one more for Tiny' : 'five a kong'}` },
            ...(g.freed ? [{ label: 'Freed here', detail: g.freed }] : []),
            ...(g.boss ? [{ label: 'Boss', detail: `${g.boss.name}, fought as ${g.boss.kong}, once Scoff has been fed enough coloured bananas` }] : []),
            ...(g.cranky ? [{ label: "Cranky's", detail: g.cranky }] : []),
            ...(g.funky ? [{ label: "Funky's", detail: g.funky }] : []),
            ...(g.candy ? [{ label: "Candy's", detail: g.candy }] : []),
        ];
        return {
            id: level.id,
            title: level.name,
            rows,
            ...revealOf(level.id),
        };
    }),
};

/** A chip a level, shown there: what each kong still has to find, from the live counts. */
export const LEVEL_CHIPS: CatalogueChip[] = BANANA_LEVELS.map((level, world) => {
    const kongs = KONGS.map(k => `${firstName(k)} {counter:gb-${level.id}-${k.id}}/${goldenFor(level.id, k.id)}`).join(', ');
    const feed = LEVELS.some(l => l.id === level.id) ? ` I have {counter:cb-${level.id}} of its coloured bananas for Scoff.` : '';
    return {
        id: `level-${level.id}`,
        label: `What's left in ${level.name}?`,
        prompt: `In Donkey Kong 64 I have {counter:gb-${level.id}} of ${level.name}'s ${goldenTotal(level.id)} golden bananas (${kongs}).${feed} Which kong should I play next here, and what should they look for? Keep it to hints.`,
        when: { counter: 'level', gte: world, lte: world },
    };
});
