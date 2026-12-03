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

/** `castId` values verified in `1E360.s:15461-15661` and `6DBC0.s:98-128`. */
export const CAST_YOSHI = 0x4001;
export const MELON_CAST_IDS: ReadonlySet<number> = new Set([0x4034, 0x45bc, 0x45bf, 0x45f3]);
export const FRUIT_CAST_IDS: ReadonlySet<number> = new Set([0x4030, 0x4031, 0x4032, 0x4033]);
export const HEART_FRUIT_CAST_ID = 0x4035;
export const SPECIAL_HEART_CAST_ID = 0x4074;
export const MISS_WARP_CAST_IDS: ReadonlySet<number> = new Set([0x4507, 0x4508, 0x4509, 0x450a]);
export const COIN_CAST_IDS: ReadonlySet<number> = new Set([0x406f, 0x4070, 0x466b, 0x473c, 0x473d]);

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
