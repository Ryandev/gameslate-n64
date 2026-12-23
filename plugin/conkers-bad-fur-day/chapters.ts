/*! Derived from sholdee/conker-decomp (MIT, Copyright (c) 2026 sholdee); see THIRD_PARTY_NOTICES.md */
import { guard, guardNotNull, type Condition } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';

/*
 * The chapters and their scenes, as the Chapters menu lists them (save_updateListPage, frontend.c):
 * nine categories of the resource table (rom_loadPathTable(…, 3, 8, 0, category),
 * script_loadResourceTable), entry 0 the chapter's name, each later entry one scene. A scene names
 * one task (script_areResourceDepsLoaded's dependency), and the menu lists it once that task's bit
 * in gTaskDoneBits is set, or, for the bank job's last (LAST_SCENE), its text's; save_startListSelection starts it in the task's level, at its spawn point
 * (gTaskManifest, cmdtables.c).
 *
 * Only what means what is copied here: which task lists each scene, its level and spawn point, and the scenes per
 * chapter, checked against the player's ROM by a ROM-gated test (chapters.test.ts). Gameplay values
 * from the same tables (a scene's start cash) are the player's data and stay out. The chapter
 * names in the ROM are game text: ours are written from places, and the ROM-gated test checks
 * none equals the menu's.
 */

export interface ConkerScene {
    /** the task whose done bit lists the scene (enum TaskId) */
    task: number;
    /** where it starts: the task's level (gTaskManifest) */
    level: number;
    /**
     * and the spawn point there: the task's packedSpawnPoint & 0xFFF (script_getTaskSpawnPoint).
     * save_startListSelection puts Conker there with gRespawnPending 0, so player_getSpawnPoint
     * follows no link.
     */
    spawn: number;
}

export interface ConkerChapter {
    slug: string;
    title: string;
    /** the levels its scenes and the tasks they lead to are played in, the first the chapter's own */
    levels: readonly number[];
    scenes: readonly ConkerScene[];
}

const scene = (task: number, level: number, spawn: number): ConkerScene => ({ task, level, spawn });

/* in the menu's order: category 0 to 8 */
export const CHAPTERS = [
    {
        slug: 'training',
        title: 'The training area',
        levels: [C.LEVEL_W1_TRAINING, C.LEVEL_W1_TRAINING_CAVE, C.LEVEL_W5_THRONE_ROOM],
        scenes: [scene(0x00, C.LEVEL_W1_TRAINING, 0), scene(0x04, C.LEVEL_W1_TRAINING, 0), scene(0x06, C.LEVEL_W1_TRAINING, 6)],
    },
    {
        slug: 'windy',
        title: 'Around the windmill',
        levels: [C.LEVEL_THE_WINDMILL, C.LEVEL_W1_POO_CABIN, C.LEVEL_W1_BULL_PADDOCK, C.LEVEL_W1_BEE_CAVERN],
        scenes: [
            scene(0x0a, C.LEVEL_THE_WINDMILL, 0),
            scene(0x75, C.LEVEL_W1_POO_CABIN, 0),
            scene(0x84, C.LEVEL_W1_BULL_PADDOCK, 0),
            scene(0x85, C.LEVEL_W1_BULL_PADDOCK, 0),
            scene(0x78, C.LEVEL_W1_POO_CABIN, 1),
            scene(0x1c, C.LEVEL_THE_WINDMILL, 6),
            scene(0x0b, C.LEVEL_THE_WINDMILL, 0),
            scene(0x27, C.LEVEL_THE_WINDMILL, 0),
        ],
    },
    {
        slug: 'bats-tower',
        title: 'The river and the tower',
        levels: [C.LEVEL_W1_DOG_FISH, C.LEVEL_W1_COG_LAND, C.LEVEL_W1_INSIDE_SAFE, C.LEVEL_W1_DOG_FISH_NURSERY_PART1, C.LEVEL_W2_BOILERROOM],
        scenes: [
            scene(0x45, C.LEVEL_W1_DOG_FISH, 0),
            scene(0x55, C.LEVEL_W1_COG_LAND, 0),
            scene(0x51, C.LEVEL_W1_COG_LAND, 0),
            scene(0x46, C.LEVEL_W1_DOG_FISH, 1),
            scene(0x4b, C.LEVEL_W1_INSIDE_SAFE, 0),
            scene(0x4d, C.LEVEL_W1_INSIDE_SAFE, 0),
            scene(0x86, C.LEVEL_W2_BOILERROOM, 0),
            scene(0x87, C.LEVEL_W2_BOILERROOM, 0),
            scene(0x49, C.LEVEL_W1_DOG_FISH, 2),
        ],
    },
    {
        slug: 'barn',
        title: 'The barn',
        levels: [C.LEVEL_W1_BARN_OUTSIDE, C.LEVEL_W1_BARN_INSIDE, C.LEVEL_W1_BARN_ARENA],
        scenes: [
            scene(0x2d, C.LEVEL_W1_BARN_OUTSIDE, 0),
            scene(0x3c, C.LEVEL_W1_BARN_INSIDE, 0),
            scene(0x36, C.LEVEL_W1_BARN_OUTSIDE, 0),
            scene(0x3d, C.LEVEL_W1_BARN_INSIDE, 1),
            scene(0x41, C.LEVEL_W1_BARN_INSIDE, 0),
            scene(0x43, C.LEVEL_W1_BARN_ARENA, 0),
            scene(0x44, C.LEVEL_W1_BARN_ARENA, 0),
            scene(0x3b, C.LEVEL_W1_BARN_OUTSIDE, 5),
        ],
    },
    {
        slug: 'sewer',
        title: "The Great Mighty Poo's sewer",
        levels: [C.LEVEL_W1_POO_BOSS, C.LEVEL_W1_U_BEND],
        scenes: [
            scene(0x7a, C.LEVEL_W1_POO_BOSS, 0),
            scene(0x7b, C.LEVEL_W1_POO_BOSS, 0),
            scene(0x7c, C.LEVEL_W1_POO_BOSS, 0),
            scene(0x7e, C.LEVEL_W1_U_BEND, 4),
        ],
    },
    {
        slug: 'uga-buga',
        title: "The cavemen's land",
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
            scene(0x57, C.LEVEL_W1_BRONTO_CAVERN, 0),
            scene(0x66, C.LEVEL_W1_RAPTOR_NEST, 1),
            scene(0x5e, C.LEVEL_W1_BRONTO_CAVERN, 7),
            scene(0x60, C.LEVEL_W1_BRONTO_CAVERN, 2),
            scene(0x6b, C.LEVEL_W1_ROCK_SOLID, 0),
            scene(0x62, C.LEVEL_W1_BRONTO_CAVERN, 6),
            scene(0x82, C.LEVEL_W1_VOLCANO_RACE, 0),
            scene(0x71, C.LEVEL_W1_DINO_ARENA, 0),
            scene(0x72, C.LEVEL_W1_DINO_ARENA, 0),
        ],
    },
    {
        slug: 'spooky',
        title: 'The haunted house',
        levels: [C.LEVEL_W3_HORROR_INTRO, C.LEVEL_W3_HAUNTED_HOUSE, C.LEVEL_W3_HAUNTED_OUTHOUSE],
        scenes: [
            scene(0xa6, C.LEVEL_W3_HORROR_INTRO, 0),
            scene(0xa9, C.LEVEL_W3_HAUNTED_HOUSE, 5),
            scene(0xab, C.LEVEL_W3_HAUNTED_HOUSE, 0),
            scene(0xad, C.LEVEL_W3_HAUNTED_HOUSE, 0),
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
            scene(0xc5, C.LEVEL_THE_WINDMILL, 26),
            scene(0x9e, C.LEVEL_W2_HARBOUR, 0),
            scene(0x9f, C.LEVEL_W2_HARBOUR, 0),
            scene(0x8a, C.LEVEL_W2_OUTSIDE_MOLEHOLE, 0),
            scene(0x8b, C.LEVEL_W2_OUTSIDE_MOLEHOLE, 1),
            scene(0xa4, C.LEVEL_W2_LAB, 0),
            scene(0x93, C.LEVEL_W2_CANYON, 0),
            scene(0x9a, C.LEVEL_W2_TANK_FACTORY, 0),
            scene(0x9b, C.LEVEL_W2_TANK_FACTORY, 0),
            scene(0xa1, C.LEVEL_W2_WARBOSS, 0),
            scene(0xa2, C.LEVEL_W2_WARBOSS, 0),
            scene(0xa3, C.LEVEL_W2_WARBOSS, 2),
            scene(0x8d, C.LEVEL_W2_OUTSIDE_MOLEHOLE, 0),
        ],
    },
    {
        slug: 'heist',
        title: 'The bank job',
        levels: [C.LEVEL_W1_WINDMILL_EXPLODED, C.LEVEL_W5_BANK_ENTRANCE, C.LEVEL_W5_BANK, C.LEVEL_W5_BANK_END, C.LEVEL_W5_END_ARENA],
        scenes: [
            scene(0x2a, C.LEVEL_W1_WINDMILL_EXPLODED, 2),
            scene(0xb1, C.LEVEL_W5_BANK, 0),
            scene(0xb6, C.LEVEL_W5_END_ARENA, 1),
            scene(0xc7, C.LEVEL_W5_END_ARENA, 0),
        ],
    },
] as const satisfies readonly ConkerChapter[];

export type ChapterSlug = (typeof CHAPTERS)[number]['slug'];

/* gTaskDoneBits is 0x1B bytes (script_reallocTaskDoneBits, save_readFile): one byte more than TASK_COUNT needs */
export const TASK_BYTES = 0x1b;
export const TASKS_FLAG_SET = 'tasks';

/* gSeenTextBits, the context texts already shown: 9 bytes, in the save beside the tasks (save_writeSlot) */
export const SEEN_TEXT_BYTES = 9;
export const SEEN_TEXT_FLAG_SET = 'seenText';

/*
 * The bank job's last scene, which the menu also lists once context text 0x45 has been seen
 * (D_800BE3DE, from gSeenTextBits[8] & 0x20 in save_readFile): a finished file someone shared has
 * that bit and not the task's.
 */
const LAST_SCENE = { task: 0xc7, textByte: 8, textMask: 0x20 } as const;

/** The save slot's bits: the tasks done and the texts seen. */
export interface SaveBits {
    tasks: readonly number[];
    seenText: readonly number[];
}

/** A task's done bit as a condition on the streamed `tasks` flag set. */
export const taskDone = (task: number): Condition => ({ bit: { set: TASKS_FLAG_SET, index: task >> 3, mask: 1 << (task & 7) } });

/** When the Chapters menu lists the scene a task names. */
export const sceneListed = (task: number): Condition =>
    task === LAST_SCENE.task ? { any: [taskDone(task), { bit: { set: SEEN_TEXT_FLAG_SET, index: LAST_SCENE.textByte, mask: LAST_SCENE.textMask } }] } : taskDone(task);

/** Whether a task's bit is set in the 0x1B task bytes. */
export function isDone(bits: readonly number[], task: number): boolean {
    if (bits.length !== TASK_BYTES) throw new Error(`Conker task bits: ${bits.length} bytes, not ${TASK_BYTES}`);
    const byte = bits[task >> 3];
    if (byte === undefined) throw new Error(`Conker task 0x${task.toString(16)} is past the task bits`);
    return (byte & (1 << (task & 7))) !== 0;
}

/* sceneListed for the counters, on the bits as read */
function isListed({ tasks, seenText }: SaveBits, task: number): boolean {
    const seen = seenText[LAST_SCENE.textByte];
    if (seen === undefined || seenText.length !== SEEN_TEXT_BYTES) throw new Error(`Conker seen texts: ${seenText.length} bytes, not ${SEEN_TEXT_BYTES}`);
    return isDone(tasks, task) || (task === LAST_SCENE.task && (seen & LAST_SCENE.textMask) !== 0);
}

/** The chapters the menu lists for these bits (a chapter with a listed scene; the first always), and their listed scenes. */
export function chapterProgress(bits: SaveBits): { chaptersReached: number; scenesReached: number } {
    const listed = CHAPTERS.map(ch => ch.scenes.filter(s => isListed(bits, s.task)).length);
    return {
        /* save_updateListPage always lists the first chapter's first scene */
        chaptersReached: listed.filter((n, i) => n > 0 || i === 0).length,
        scenesReached: listed.reduce((sum, n) => sum + n, 0),
    };
}

export const SCENE_COUNT = CHAPTERS.reduce((n, ch) => n + ch.scenes.length, 0);

/*
 * The order the story is played in, which isn't the menu's: the barn comes before the river and
 * the tower (Nintendo Power's and BradyGames' guides agree, and the windmill's poo cabin opens only
 * once the barn is under way). Each chapter is reached only through the ones before it.
 */
export const PLAY_ORDER = ['training', 'windy', 'barn', 'bats-tower', 'sewer', 'uga-buga', 'spooky', 'war', 'heist'] as const satisfies readonly ChapterSlug[];

export function getChapter(slug: ChapterSlug): ConkerChapter {
    const ch = CHAPTERS.find(c => c.slug === slug);
    guardNotNull(ch, `Conker has no chapter ${slug}`);
    return ch;
}

/** The menu lists a chapter once one of its scenes is listed (save_updateListPage). */
export const chapterListed = (ch: ConkerChapter): Condition => ({ any: ch.scenes.map(s => sceneListed(s.task)) });

/**
 * When a chapter is safe to name: every chapter up to it in the play order has a scene listed;
 * undefined for the first, which the menu always lists. The task bits are the save's (only a
 * finished file has been compared with the menu: the README's Caveats), so the whole chain is asked for, not
 * the chapter alone: a misread bit can then hold a chapter back, never name one early.
 */
export function chapterOpen(slug: ChapterSlug): Condition | undefined {
    const at = PLAY_ORDER.indexOf(slug);
    guard(at >= 0, `Conker chapter ${slug} is not in the play order`);
    if (at === 0) return undefined;
    return { all: PLAY_ORDER.slice(1, at + 1).map(s => chapterListed(getChapter(s))) };
}

/** `revealWhen` for what opens with a chapter ('start': shown from the start), to spread into an entry. */
export function chapterReveal(slug: ChapterSlug | 'start'): { revealWhen?: Condition } {
    const when = slug === 'start' ? undefined : chapterOpen(slug);
    return when ? { revealWhen: when } : {};
}

/** the chapter a level belongs to, or undefined for a level no chapter plays in */
export const chapterOfLevel = (level: number): ConkerChapter | undefined => CHAPTERS.find(ch => ch.levels.some(l => l === level));
