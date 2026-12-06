/*! Derived from sholdee/conker-decomp (MIT, Copyright (c) 2026 sholdee); see THIRD_PARTY_NOTICES.md */
import { CONSTANTS as C } from './addresses.js';

/*
 * The chapters and their scenes, as the Chapters menu lists them (save_updateListPage, frontend.c):
 * nine categories of the resource table (rom_loadPathTable(…, 3, 8, 0, category),
 * script_loadResourceTable), entry 0 the chapter's name, each later entry one scene. A scene names
 * one task and the cash it starts with (script_areResourceDepsLoaded's dependency and unk0[0]),
 * and the menu lists it once that task's bit in gTaskDoneBits is set; save_startListSelection
 * starts it in the task's level (gTaskManifest, cmdtables.c). The task numbers and the cash are
 * the ROM table's numbers, checked against the player's ROM by a ROM-gated test (chapters.test.ts);
 * the names are ours, written from places: the chapter names in the ROM are game text.
 */

export interface ConkerScene {
    /** the task whose done bit lists the scene (enum TaskId) */
    task: number;
    /** the score the scene starts with when played from the menu */
    startCash: number;
    /** where it starts: the task's level (gTaskManifest) */
    level: number;
}

export interface ConkerChapter {
    slug: string;
    title: string;
    /** the levels its scenes and the tasks they lead to are played in, the first the chapter's own */
    levels: readonly number[];
    scenes: readonly ConkerScene[];
}

const scene = (task: number, startCash: number, level: number): ConkerScene => ({ task, startCash, level });

/* in the menu's order: category 0 to 8 */
export const CHAPTERS: readonly ConkerChapter[] = [
    {
        slug: 'training',
        title: 'The training area',
        levels: [C.LEVEL_W1_TRAINING, C.LEVEL_W1_TRAINING_CAVE, C.LEVEL_W5_THRONE_ROOM],
        scenes: [scene(0x00, 0, C.LEVEL_W1_TRAINING), scene(0x04, 0, C.LEVEL_W1_TRAINING), scene(0x06, 0, C.LEVEL_W1_TRAINING)],
    },
    {
        slug: 'windy',
        title: 'Windy',
        levels: [C.LEVEL_THE_WINDMILL, C.LEVEL_W1_POO_CABIN, C.LEVEL_W1_BULL_PADDOCK, C.LEVEL_W1_BEE_CAVERN],
        scenes: [
            scene(0x0a, 0, C.LEVEL_THE_WINDMILL),
            scene(0x75, 200, C.LEVEL_W1_POO_CABIN),
            scene(0x84, 200, C.LEVEL_W1_BULL_PADDOCK),
            scene(0x85, 200, C.LEVEL_W1_BULL_PADDOCK),
            scene(0x78, 200, C.LEVEL_W1_POO_CABIN),
            scene(0x1c, 300, C.LEVEL_THE_WINDMILL),
            scene(0x0b, 1800, C.LEVEL_THE_WINDMILL),
            scene(0x27, 2110, C.LEVEL_THE_WINDMILL),
        ],
    },
    {
        slug: 'bats-tower',
        title: 'Bats Tower',
        levels: [C.LEVEL_W1_DOG_FISH, C.LEVEL_W1_COG_LAND, C.LEVEL_W1_INSIDE_SAFE, C.LEVEL_W1_DOG_FISH_NURSERY_PART1, C.LEVEL_W2_BOILERROOM],
        scenes: [
            scene(0x45, 300, C.LEVEL_W1_DOG_FISH),
            scene(0x55, 400, C.LEVEL_W1_COG_LAND),
            scene(0x51, 400, C.LEVEL_W1_COG_LAND),
            scene(0x46, 400, C.LEVEL_W1_DOG_FISH),
            scene(0x4b, 400, C.LEVEL_W1_INSIDE_SAFE),
            scene(0x4d, 400, C.LEVEL_W1_INSIDE_SAFE),
            scene(0x86, 400, C.LEVEL_W2_BOILERROOM),
            scene(0x87, 400, C.LEVEL_W2_BOILERROOM),
            scene(0x49, 400, C.LEVEL_W1_DOG_FISH),
        ],
    },
    {
        slug: 'barn',
        title: 'The barn',
        levels: [C.LEVEL_W1_BARN_OUTSIDE, C.LEVEL_W1_BARN_INSIDE, C.LEVEL_W1_BARN_ARENA],
        scenes: [
            scene(0x2d, 100, C.LEVEL_W1_BARN_OUTSIDE),
            scene(0x3c, 200, C.LEVEL_W1_BARN_INSIDE),
            scene(0x36, 200, C.LEVEL_W1_BARN_OUTSIDE),
            scene(0x3d, 300, C.LEVEL_W1_BARN_INSIDE),
            scene(0x41, 300, C.LEVEL_W1_BARN_INSIDE),
            scene(0x43, 300, C.LEVEL_W1_BARN_ARENA),
            scene(0x44, 300, C.LEVEL_W1_BARN_ARENA),
            scene(0x3b, 400, C.LEVEL_W1_BARN_OUTSIDE),
        ],
    },
    {
        slug: 'sewer',
        title: "The Great Mighty Poo's sewer",
        levels: [C.LEVEL_W1_POO_BOSS, C.LEVEL_W1_U_BEND],
        scenes: [
            scene(0x7a, 1000, C.LEVEL_W1_POO_BOSS),
            scene(0x7b, 1000, C.LEVEL_W1_POO_BOSS),
            scene(0x7c, 1000, C.LEVEL_W1_POO_BOSS),
            scene(0x7e, 1100, C.LEVEL_W1_U_BEND),
        ],
    },
    {
        slug: 'uga-buga',
        title: 'Uga Buga',
        levels: [
            C.LEVEL_W1_BRONTO_CAVERN,
            C.LEVEL_W1_VOLCANO_INSIDE,
            C.LEVEL_W1_RAPTOR_NEST,
            C.LEVEL_W1_RAPTOR_NEST_FLOODED,
            C.LEVEL_W1_BRONTO_THROAT,
            C.LEVEL_W1_ROCK_SOLID,
            C.LEVEL_W5_BLADE_BOARDROOM,
            C.LEVEL_W1_VOLCANO_RACE,
            C.LEVEL_W1_DINO_ARENA,
        ],
        scenes: [
            scene(0x57, 1200, C.LEVEL_W1_BRONTO_CAVERN),
            scene(0x66, 1200, C.LEVEL_W1_RAPTOR_NEST),
            scene(0x5e, 1200, C.LEVEL_W1_BRONTO_CAVERN),
            scene(0x60, 1300, C.LEVEL_W1_BRONTO_CAVERN),
            scene(0x6b, 1300, C.LEVEL_W1_ROCK_SOLID),
            scene(0x62, 1400, C.LEVEL_W1_BRONTO_CAVERN),
            scene(0x82, 1610, C.LEVEL_W1_VOLCANO_RACE),
            scene(0x71, 1400, C.LEVEL_W1_DINO_ARENA),
            scene(0x72, 1400, C.LEVEL_W1_DINO_ARENA),
        ],
    },
    {
        slug: 'spooky',
        title: 'Spooky',
        levels: [C.LEVEL_W3_HORROR_INTRO, C.LEVEL_W3_HAUNTED_HOUSE, C.LEVEL_W3_HAUNTED_OUTHOUSE],
        scenes: [
            scene(0xa6, 2110, C.LEVEL_W3_HORROR_INTRO),
            scene(0xa9, 2110, C.LEVEL_W3_HAUNTED_HOUSE),
            scene(0xab, 2110, C.LEVEL_W3_HAUNTED_HOUSE),
            scene(0xad, 2110, C.LEVEL_W3_HAUNTED_HOUSE),
        ],
    },
    {
        slug: 'war',
        title: 'The war',
        levels: [
            C.LEVEL_W2_HARBOUR,
            C.LEVEL_W2_OUTSIDE_MOLEHOLE,
            C.LEVEL_W2_LIFTTUNNEL,
            C.LEVEL_W2_FLAMETUNNEL,
            C.LEVEL_W2_LAB,
            C.LEVEL_W2_MACHINEGUNNEST,
            C.LEVEL_W2_CANYON,
            C.LEVEL_W2_TANK_FACTORY,
            C.LEVEL_W2_TANKTUNNEL,
            C.LEVEL_W2_WARBOSS,
        ],
        scenes: [
            scene(0xc5, 2210, C.LEVEL_THE_WINDMILL),
            scene(0x9e, 2210, C.LEVEL_W2_HARBOUR),
            scene(0x9f, 2210, C.LEVEL_W2_HARBOUR),
            scene(0x8a, 2210, C.LEVEL_W2_OUTSIDE_MOLEHOLE),
            scene(0x8b, 2210, C.LEVEL_W2_OUTSIDE_MOLEHOLE),
            scene(0xa4, 2210, C.LEVEL_W2_LAB),
            scene(0x93, 2210, C.LEVEL_W2_CANYON),
            scene(0x9a, 2210, C.LEVEL_W2_TANK_FACTORY),
            scene(0x9b, 2210, C.LEVEL_W2_TANK_FACTORY),
            scene(0xa1, 2210, C.LEVEL_W2_WARBOSS),
            scene(0xa2, 2210, C.LEVEL_W2_WARBOSS),
            scene(0xa3, 2210, C.LEVEL_W2_WARBOSS),
            scene(0x8d, 2210, C.LEVEL_W2_OUTSIDE_MOLEHOLE),
        ],
    },
    {
        slug: 'heist',
        title: 'The bank job',
        levels: [C.LEVEL_W1_WINDMILL_EXPLODED, C.LEVEL_W5_BANK_ENTRANCE, C.LEVEL_W5_BANK, C.LEVEL_W5_BANK_END, C.LEVEL_W5_END_ARENA],
        scenes: [
            scene(0x2a, 2210, C.LEVEL_W1_WINDMILL_EXPLODED),
            scene(0xb1, 2310, C.LEVEL_W5_BANK),
            scene(0xb6, 0x7d00, C.LEVEL_W5_END_ARENA),
            scene(0xc7, 0x7d00, C.LEVEL_W5_END_ARENA),
        ],
    },
];

/* gTaskDoneBits is 0x1B bytes (script_reallocTaskDoneBits, save_readFile): one byte more than TASK_COUNT needs */
export const TASK_BYTES = 0x1b;
export const TASKS_FLAG_SET = 'tasks';

/** A task's done bit as a condition on the streamed `tasks` flag set. */
export const taskDone = (task: number) => ({ bit: { set: TASKS_FLAG_SET, index: task >> 3, mask: 1 << (task & 7) } });

const isDone = (bits: readonly number[], task: number): boolean => ((bits[task >> 3] ?? 0) & (1 << (task & 7))) !== 0;

/** The chapters the menu lists for these bits (a chapter with a listed scene; the first always), and their listed scenes. */
export function chapterProgress(bits: readonly number[]): { chaptersReached: number; scenesReached: number } {
    if (bits.length !== TASK_BYTES) throw new Error(`Conker task bits: ${bits.length} bytes, not ${TASK_BYTES}`);
    const listed = CHAPTERS.map(ch => ch.scenes.filter(s => isDone(bits, s.task)).length);
    return {
        /* save_updateListPage always lists the first chapter's first scene */
        chaptersReached: listed.filter((n, i) => n > 0 || i === 0).length,
        scenesReached: listed.reduce((sum, n) => sum + n, 0),
    };
}

export const SCENE_COUNT = CHAPTERS.reduce((n, ch) => n + ch.scenes.length, 0);

/** the chapter a level belongs to, or undefined for a level no chapter plays in */
export const chapterOfLevel = (level: number): ConkerChapter | undefined => CHAPTERS.find(ch => ch.levels.includes(level));
