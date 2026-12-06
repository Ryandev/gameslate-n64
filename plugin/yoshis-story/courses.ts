/*
 * Yoshi's Story's 24 storybook courses (`p1-1` … `p6-4`) and `castDB` actor / overlay classifiers,
 * shared by ROM map extraction (`level.ts` / `map.ts`) and live RAM actor tracking (`source.ts`).
 */

export interface YsCourseSpec {
    id: string;
    stageId: number;
    page: number;
    level: number;
    name: string;
    pageTitle: string;
}

const PAGE_TITLES = [
    'Page 1: Beginning',
    'Page 2: Cavern',
    'Page 3: Summit',
    'Page 4: Jungle',
    'Page 5: Ocean',
    'Page 6: Finale',
] as const;

const COURSE_TITLES = [
    ['Treasure Hunt', 'Surprise!!', 'Rail Lift', 'Tower Climb'],
    ['Bone Dragon Pit', "Blargg's Boiler", 'Jelly Pipe', 'Torrential Maze'],
    ['Cloud Cruising', 'The Tall Tower', 'Poochy & Nippy', 'Frustration'],
    ['Jungle Hut', 'Jungle Puddle', 'Piranha Grove', 'Neuron Jungle'],
    ["Lots O'Jelly Fish", "Lots O'Fish", "Shy Guy's Ship", 'Go! Go! Yoshi!'],
    ['Mecha Castle', 'Lift Castle', 'Ghost Castle', 'Magma Castle'],
] as const;

export const YS_COURSE_SPECS: readonly YsCourseSpec[] = COURSE_TITLES.flatMap((courses, page) =>
    courses.map((title, level) => ({
        id: `p${page + 1}-${level + 1}`,
        stageId: page * 4 + level + 1,
        page,
        level,
        name: `${page + 1}-${level + 1} ${title}`,
        pageTitle: PAGE_TITLES[page] ?? `Page ${page + 1}`,
    })),
);

export interface YsYoshiColour {
    index: number;
    slug: string;
    name: string;
    favoriteFruit: string;
}

/*
 * Favourite fruits from the fruit table at ROM `0xCB0C4C` (a word per fruit, a 4-bit taste per
 * Yoshi, 4 = favourite), read through `D_8009DF44`/`D_8009DF64[yoshi]` by `func_8002B470`.
 * Indices 0 (green), 3 (blue) and 4 (light blue) are checked against TAS snapshots of the Yoshi on
 * screen; 1 and 5 (red, pink: apple) and 6 and 7 (white, black: every fruit) are not yet told
 * apart on screen.
 */
export const YOSHI_COLOURS: readonly YsYoshiColour[] = [
    { index: 0, slug: 'green', name: 'Green Yoshi', favoriteFruit: 'Watermelon (and Melons)' },
    { index: 1, slug: 'red', name: 'Red Yoshi', favoriteFruit: 'Apple (and Melons)' },
    { index: 2, slug: 'yellow', name: 'Yellow Yoshi', favoriteFruit: 'Banana (and Melons)' },
    { index: 3, slug: 'blue', name: 'Blue Yoshi', favoriteFruit: 'Grapes (and Melons)' },
    { index: 4, slug: 'light-blue', name: 'Light Blue Yoshi', favoriteFruit: 'Grapes (and Melons)' },
    { index: 5, slug: 'pink', name: 'Pink Yoshi', favoriteFruit: 'Apple (and Melons)' },
    { index: 6, slug: 'white', name: 'White Yoshi', favoriteFruit: 'All fruits!' },
    { index: 7, slug: 'black', name: 'Black Yoshi', favoriteFruit: 'All fruits!' },
];

export const YOSHI_DISPLAY: Readonly<Record<string, string>> = Object.fromEntries(
    YOSHI_COLOURS.map(y => [String(y.index), y.name]),
);

/* Verified from `func_8002B088` (`1E360.s:15475-15505`, `0x4030..0x4034` -> `0..4`). */
export const FRUIT_NAMES: Readonly<Record<number, string>> = {
    0: 'Apple',
    1: 'Banana',
    2: 'Watermelon',
    3: 'Grapes',
    4: 'Melon',
};

export const LUCKY_FRUIT_DISPLAY: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(FRUIT_NAMES));

/** `castId` values verified in `1E360.s:15461-15661` and `6DBC0.s:98-128`. */
export const CAST_YOSHI = 0x4001;
export const MELON_CAST_IDS: ReadonlySet<number> = new Set([0x4034, 0x45bc, 0x45bf, 0x45f3]);
export const FRUIT_CAST_IDS: ReadonlySet<number> = new Set([0x4030, 0x4031, 0x4032, 0x4033]);
export const HEART_FRUIT_CAST_ID = 0x4035;
export const SPECIAL_HEART_CAST_ID = 0x4074;
export const MISS_WARP_CAST_IDS: ReadonlySet<number> = new Set([0x4507, 0x4508, 0x4509, 0x450a]);
export const COIN_CAST_IDS: ReadonlySet<number> = new Set([0x406f, 0x4070, 0x466b, 0x473c, 0x473d]);

/**
 * What tells a held melon eaten: `entry` when the melon takes its holder's placement entry and
 * every way the holder ends leaves the entry with the melon or puts it back, so the entry stays
 * out with no actor on it only once the melon is eaten, as a placed melon's does; `none` otherwise.
 */
export type YsMelonRecord = 'entry' | 'none';

/*
 * Placements that are not a melon but give one, each found where its object's code (the overlay
 * at its unit's ufn, which the decomp leaves unsplit) spawns castId 0x4034. A melon that is its
 * holder's child (Actor + 0x188) dies with it: func_800447C8 kills an actor's children with it and
 * writes no entry back, so a holder killed that way before its melon leaves takes the entry out
 * with no actor on it, and nothing says the melon wasn't eaten. The other melon givers
 * (lucky-fruit holders, clusters with a varying count, and objects not yet traced) are in the
 * README's Limitations.
 */
export const MELON_HOLDERS: ReadonlyMap<number, { label: string; record: YsMelonRecord }> = new Map([
    /*
     * ufn 0xB6BD00 (Shy Guys and fruit bubbles; on screen in 1-1, a melon in a bubble): spawns
     * the melon as its child and shares its entry (func_80048BE8). The overlay never lets the
     * melon go and kills itself and its children at 0x804017D8 with no write-back.
     */
    [0x41d5, { label: 'Melon (bubble)', record: 'none' }],
    /* the same overlay: an item actor 0x41CE holds the melon (its item 5) and spawns it with no entry */
    [0x452e, { label: 'Melon (held)', record: 'none' }],
    [0x46ac, { label: 'Melon (held)', record: 'none' }],
    /*
     * ufns 0xCE2980 and 0xCDDAE0: Shy Guys carrying the melon as their child, handing it the entry
     * (func_80048C00) only when it leaves them: on Yoshi's tongue (cast 0x400C), on a message, or
     * found detached on a later frame. Any of main's 28 calls to func_800447C8 that reaches a
     * carrier before then takes the melon with it and leaves the entry out; not all are traced.
     */
    [0x419c, { label: 'Melon (carried)', record: 'none' }],
    [0x4186, { label: 'Melon (carried)', record: 'none' }],
    /* ufn 0xDC3330: carries the melon, spawned with no entry */
    [0x4581, { label: 'Melon (carried)', record: 'none' }],
    /*
     * ufns 0xEB9C70 (0x807C3194) and 0xB81370 (0x80422064): spawn the melon, share the entry
     * with it, then kill themselves with func_800447C8, which writes nothing back. The melon
     * outlives that kill, so it is no child of theirs and alone holds the entry. When the spawn
     * fails they write the entry back first (func_80048CC0); 0xB81370's other self-kills
     * (func_800445A4) write it back too, and no other call in either overlay kills them.
     */
    [0x4728, { label: 'Melon (from object)', record: 'entry' }],
    [0x40b5, { label: 'Melon (from object)', record: 'entry' }],
    /* ufn 0xE08200: lets out a melon with no entry */
    [0x4603, { label: 'Melon (from object)', record: 'none' }],
    /* ufn 0xC77340: nothing on screen until Yoshi finds it, then a melon with no entry */
    [0x414f, { label: 'Hidden Melon', record: 'none' }],
]);

/** UnitHeader + 0x08 (`ufn` overlay VROM / behavior entry) values for warps, props, and Shy Guys. */
export const UFN_SHY_GUY = 0x00b6bd00;
export const UFN_WARP_VASE = 0x00c77ca0;
export const UFN_WARP_PIPE = 0x00ce16d0;
export const UFN_DOOR = 0x00e0a6b0;

export const TELEPORTER_UFNS: ReadonlySet<number> = new Set([
    0x00e7ee60, 0x00e7f740, 0x00ba4640, 0x00c00690, 0x00c1a620, 0x00c284a0,
    0x00c68360, 0x00d97070, 0x00e18480, 0x00e40ca0, 0x00e480d0, 0x00e9b930,
    0x00eaf270, 0x00eb2a30, 0x00eba0d0, 0x00ebd7b0,
]);

export const NON_HOSTILE_PROP_UFNS: ReadonlySet<number> = new Set([
    UFN_WARP_VASE,
    UFN_WARP_PIPE,
    UFN_DOOR,
    ...TELEPORTER_UFNS,
    0x00cdba50, // Miss Warp
    0x00cafdd0, // Regular fruit
    0x00c24270, // Special Heart
    0x00c77340, // ? Block / Message Block
    0x00e0f7b0, // Mystery crate
    0x00b782c0, // Item bubble / block
    0x00cad550, // Moving lift / platform
    0x00cddae0, // Rotating / rail platform
]);

/*
 * What the reader streams while Yoshi is in an area: a flag set per area (`gone-<areaId>`), a bit
 * per entry of the area's placement list (entry k is bit k & 7 of byte k >> 3), set when the
 * entry's object left without being put back this visit. Only a melon pin reads it: for a fruit
 * that means eaten (addresses.ts, ENTRY_OUT), and for a holder whose melon takes its entry
 * (MELON_HOLDERS, `entry`) that its melon was eaten, while an enemy's bit means defeated or anything else.
 * The set is absent for any other area, so its pins read unknown there.
 */
export const goneSet = (areaId: number) => `gone-${areaId}`;
export const goneBit = (entryIndex: number) => ({ index: entryIndex >> 3, mask: 1 << (entryIndex & 7) });
