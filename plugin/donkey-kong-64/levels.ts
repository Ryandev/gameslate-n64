import type { CatalogueChip, CatalogueMission, Condition, ReferenceSection } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';
import { getMap } from './maps.js';
import { BANANA_LEVELS, FILE_FLAG_SET, fileFlagBit, KEY_FLAGS, KONGS, LEVELS, SAVE_ITEMS } from './save.js';

/*
 * The levels as a player plans them: what each one asks for, in our own words, each fact checked
 * against two sources (the commit names them): the kongs freed there, and the boss and the kong
 * it's fought as (the kong ids are gWorldRequiredKongs', 3C10_map_transition.c, which map.test.ts
 * checks against the player's ROM). The game's costs (what B. Locker and Scoff ask, the shops'
 * prices) are gameplay values, which stay off the repo (data-licensing.md, ruled 2026-12-06). What
 * the shops sell from each level waits for a ROM check of their offer tables (gShop*Offers, in the
 * menu overlay). Missions and chips read the save's per-level counts (save.ts) live.
 */

type KongId = (typeof KONGS)[number]['id'];

interface LevelGuide {
    /** the boss, and the kong the boss door lets through (gWorldRequiredKongs) */
    boss?: { name: string; kong: KongId };
    freed?: string;
}

/* by world, 0-7 (the seven levels and DK Isles), then Hideout Helm */
const GUIDES: Readonly<Record<string, LevelGuide>> = {
    'jungle-japes': { boss: { name: 'Army Dillo', kong: 'dk' }, freed: 'Diddy Kong' },
    'angry-aztec': { boss: { name: 'Dogadon', kong: 'diddy' }, freed: 'Lanky Kong and Tiny Kong' },
    'frantic-factory': { boss: { name: 'Mad Jack', kong: 'tiny' }, freed: 'Chunky Kong' },
    'gloomy-galleon': { boss: { name: 'Puftoss', kong: 'lanky' } },
    'fungi-forest': { boss: { name: 'Dogadon', kong: 'chunky' } },
    'crystal-caves': { boss: { name: 'Army Dillo', kong: 'dk' } },
    'creepy-castle': { boss: { name: 'King Kut Out', kong: 'lanky' } },
    'dk-isles': {},
    'hideout-helm': {},
};

/** The kong each of the seven levels' boss doors takes, as a kong index (gWorldRequiredKongs' first seven). */
export const BOSS_KONGS: readonly number[] = LEVELS.map(level => {
    const kong = GUIDES[level.id]?.boss?.kong;
    const index = KONGS.findIndex(k => k.id === kong);
    if (index < 0) throw new Error(`DK64 has no boss kong for ${level.id}`);
    return index;
});

const kongNameOf = (id: KongId) => {
    const kong = KONGS.find(k => k.id === id);
    if (!kong) throw new Error(`DK64 has no kong ${id}`);
    return kong.name;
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
 * A save item held, as its flag in the file's slot: outside a file the slot isn't streamed, so a
 * step is unknown there, not "to do"
 */
export function held(itemId: string): Condition {
    const item = SAVE_ITEMS.find(i => i.id === itemId);
    if (!item) throw new Error(`DK64 has no save item ${itemId}`);
    return heldFlag(item.flag);
}
/** A file flag set. */
export function heldFlag(flag: number): Condition {
    return { bit: { set: FILE_FLAG_SET, ...fileFlagBit(flag) } };
}

/** The checklist of a level's golden bananas (checklists.ts), which its count and each kong's open. */
export const goldenChecklist = (level: string) => `golden-${level}`;

const firstName = (kong: (typeof KONGS)[number]) => kong.name.split(' ')[0] ?? kong.name;

/** The per-level counters: golden bananas for the levels and DK Isles, coloured bananas for the levels, each per kong and in all. */
export const LEVEL_COUNTERS = [
    ...BANANA_LEVELS.flatMap(level => [
        { id: `gb-${level.id}`, label: `${level.name}: golden bananas`, max: goldenTotal(level.id) },
        ...KONGS.map(kong => ({ id: `gb-${level.id}-${kong.id}`, label: `${level.name}: ${firstName(kong)}'s golden bananas`, max: goldenFor(level.id, kong.id), opens: { checklist: goldenChecklist(level.id) } })),
    ]),
    /* no max: the pause menu shows no total for them, and the medal threshold is a gameplay value (data-licensing.md) */
    ...LEVELS.flatMap(level => [
        { id: `cb-${level.id}`, label: `${level.name}: coloured bananas` },
        ...KONGS.map(kong => ({ id: `cb-${level.id}-${kong.id}`, label: `${level.name}: ${firstName(kong)}'s coloured bananas` })),
    ]),
];

/*
 * A level shows once the player is into it: one of its golden bananas found, Hideout Helm once
 * Creepy Castle's key is won. The first level and DK Isles show from the start. Its mission,
 * its Items layout and its Ref entry are held back alike, so none gives the others away.
 */
export function levelReveal(level: string): Condition | undefined {
    if (level === 'jungle-japes' || level === 'dk-isles') return undefined;
    if (level === 'hideout-helm') return held(`key-${LEVELS.length}`);
    return { counter: `gb-${level}`, gte: 1 };
}
function revealOf(level: string): { revealWhen?: Condition } {
    const reveal = levelReveal(level);
    return reveal ? { revealWhen: reveal } : {};
}

/** One counters layout a level: its golden bananas per kong, then its coloured bananas per kong. */
export const LEVEL_LAYOUTS = BANANA_LEVELS.map(level => ({
    kind: 'counters' as const,
    id: `level-${level.id}`,
    title: level.name,
    ...revealOf(level.id),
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
            ...revealOf(level.id),
        };
    }),
    {
        id: 'level-hideout-helm',
        title: 'Hideout Helm',
        group: 'main',
        section: 'Levels',
        location: placeOf('hideout-helm'),
        ...revealOf('hideout-helm'),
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

/* what Snide gives and what he takes on rows of their own (design rule 10) */
const SNIDE_ROWS = [
    { label: 'From Snide', detail: 'One golden banana a kong, with no map pin' },
    { label: 'Snide needs', detail: "That kong's blueprint from this level, turned in at Snide's HQ" },
];

/** Per level: its golden bananas, who is freed there, and the boss and who fights it. */
export const LEVEL_REFERENCE: ReferenceSection = {
    id: 'levels',
    title: 'Levels',
    defaultOpen: true,
    entries: LEVEL_ORDER.map(level => {
        const g = guideOf(level.id);
        const rows = [
            { label: 'Golden bananas', detail: level.id === 'hideout-helm' ? 'None: five banana medals instead, one a kong' : `${goldenTotal(level.id)}, ${level.id === 'dk-isles' ? 'five a kong and one more for Tiny' : 'five a kong'}` },
            /* Snide's bananas are the only ones with no place on the map (menu/0_main_state.c): the list says where they are */
            ...(level.id === 'hideout-helm' ? [] : SNIDE_ROWS),
            ...(g.freed ? [{ label: 'Freed here', detail: g.freed }] : []),
            ...(g.boss
                ? [
                      { label: 'Boss', detail: `${g.boss.name}, fought as ${kongNameOf(g.boss.kong)}` },
                      { label: 'Boss needs', detail: 'Scoff fed enough coloured bananas' },
                  ]
                : []),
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
        /* it names its level, so below spoiler level 3 it waits for the level's own reveal (SPOILERS-26) */
        ...revealOf(level.id),
    };
});
