/*! Derived from n64decomp/sm64 (CC0 1.0, n64decomp contributors) */
import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { actorsOf, BEHAVIOUR_SEGMENT, checkBehaviourBase, placesMario, type Sm64Object } from './actors.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { CASTLE_PLACES, DONT_RESPAWN_MASK, recordsTaken, roomOf, takenFlag } from './levels.js';
import { capWhereabouts } from './lost-cap.js';
import { cannonFlag, CASTLE_STARS, castleStarFlag, courseByNum, SM64_COURSES, starFlag } from './stars.js';

/*
 * Super Mario 64, US (ROM header NSME, version 0). The n64decomp/sm64 decomp builds this ROM
 * (`make VERSION=us COMPARE=1`, sha1 9bef1128…); every address, offset and constant comes from
 * tools/sm64-addresses.json through `gameslate-plugin addresses`, run on that build's linker map.
 *
 * - In a level: gMarioObject is set. clear_objects() clears it whenever a level's pool is made or
 *   freed (level_script.c), and the title and file select spawn no Mario, so null means a menu,
 *   except on the cake ending, which spawns no Mario either (levels/ending/script.c).
 * - The title's attract demos (gCurrDemoInput set) play real levels on file 1: they are the menu.
 *   The credits flythrough (gCurrCreditsEntry set) visits real courses: a cutscene.
 * - Paused: sCurrPlayMode is PLAY_MODE_PAUSED.
 * - On the menus no file has been chosen (gCurrSaveFileNum starts at 1 and keeps the last file
 *   after Save & Quit), so the save's stars and flags are left out there, not guessed.
 * - The save being played is gSaveBuffer.files[gCurrSaveFileNum - 1][0], which
 *   save_file_collect_star_or_key updates the moment a star is collected.
 * - Other actors: the whole gObjectPool in one read, in a level only. A slot is in use while
 *   activeFlags has ACTIVE_FLAG_ACTIVE (allocate_object sets it, deallocate_object and
 *   clear_objects clear it); changing area unloads the old area's objects (unload_area), so the
 *   pool holds only the area Mario is in. actors.ts names them by behaviour script.
 */

export const GAME_ID = 'super-mario-64';

/* level_update.c:32-36 #defines (not in a header, so the probe can't read them) */
const PLAY_MODE_PAUSED = 2;
/* MarioState.health: the power meter's wedges are its high byte (hud.c), 8 when full */
const HEALTH_WEDGE_SHIFT = 8;
export const MAX_WEDGES = 8;
/* SAVE_FLAG_TO_STAR_FLAG: the castle's secret stars sit at bits 24..28 of the flags */
const CASTLE_STAR_SHIFT = 24;
/* save_file_is_cannon_unlocked: course c's cannon is bit 7 of courseStars[c], the byte after its stars' */
const CANNON_OPEN_BIT = 1 << 7;
const FULL_TURN = 0x10000;

const M = 'struct MarioState';
const F = 'struct SaveFile';
const OB = 'struct Object';

/** Save-file flags the pack shows, by GameState flag id. */
export const SAVE_FLAGS = {
    wingCapSwitch: C.SAVE_FLAG_HAVE_WING_CAP,
    metalCapSwitch: C.SAVE_FLAG_HAVE_METAL_CAP,
    vanishCapSwitch: C.SAVE_FLAG_HAVE_VANISH_CAP,
    basementKey: C.SAVE_FLAG_HAVE_KEY_1,
    upstairsKey: C.SAVE_FLAG_HAVE_KEY_2,
    basementUnlocked: C.SAVE_FLAG_UNLOCKED_BASEMENT_DOOR,
    upstairsUnlocked: C.SAVE_FLAG_UNLOCKED_UPSTAIRS_DOOR,
    moatDrained: C.SAVE_FLAG_MOAT_DRAINED,
    dddSubGone: C.SAVE_FLAG_DDD_MOVED_BACK,
    pssDoorUnlocked: C.SAVE_FLAG_UNLOCKED_PSS_DOOR,
    wfDoorUnlocked: C.SAVE_FLAG_UNLOCKED_WF_DOOR,
    jrbDoorUnlocked: C.SAVE_FLAG_UNLOCKED_JRB_DOOR,
    ccmDoorUnlocked: C.SAVE_FLAG_UNLOCKED_CCM_DOOR,
    bitdwDoorUnlocked: C.SAVE_FLAG_UNLOCKED_BITDW_DOOR,
    bitfsDoorUnlocked: C.SAVE_FLAG_UNLOCKED_BITFS_DOOR,
    fiftyStarDoor: C.SAVE_FLAG_UNLOCKED_50_STAR_DOOR,
} as const satisfies Record<string, number>;

export type Sm64SaveFlag = keyof typeof SAVE_FLAGS;

/** The cap Mario has on now: MarioState.flags (sm64.h MARIO_*_CAP). */
const CAPS = [
    ['wing', C.MARIO_WING_CAP],
    ['metal', C.MARIO_METAL_CAP],
    ['vanish', C.MARIO_VANISH_CAP],
] as const;

/** What one poll reads. */
export interface Sm64Raw {
    inLevel: boolean;
    /** gCurrDemoInput set: the title's attract demo */
    demo: boolean;
    /** gCurrCreditsEntry set: the credits flythrough */
    credits: boolean;
    playMode: number;
    courseNum: number;
    actNum: number;
    levelNum: number;
    /** gCurrAreaIndex: which of the level's areas Mario is in */
    areaIndex: number;
    mario: {
        flags: number;
        x: number;
        y: number;
        z: number;
        /** faceAngle[1], an s16 turn */
        yaw: number;
        coins: number;
        stars: number;
        lives: number;
        health: number;
    };
    /** gSaveBuffer.files[gCurrSaveFileNum - 1][0] */
    save: {
        flags: number;
        /** the level Mario's cap was blown off in (lost-cap.ts) */
        capLevel: number;
        /** courseStars, 25 bytes, by course number - 1 */
        courseStars: readonly number[];
        /** courseCoinScores, 15 bytes, the main courses' best coin counts */
        coinScores: readonly number[];
    };
    /** the object pool, read only in play; null elsewhere, or when the read failed (actors untracked) */
    pool: Sm64Pool | null;
    /** the objects of the area Mario is in that record being taken (levels.ts recordsTaken), read
     * only in play; null elsewhere, mid area change, or when a read failed (untracked) */
    taken: readonly Sm64Taken[] | null;
}

/** An object that records being taken, placed where Mario is, and whether it is taken this visit. */
export interface Sm64Taken {
    x: number;
    y: number;
    z: number;
    taken: boolean;
}

export interface Sm64Pool {
    /** sSegmentTable[0x13]: where the behaviour scripts sit, as a physical address */
    behaviourBase: number;
    /** the `behavior` of the object gMarioObject points at */
    marioBehavior: number;
    /** the active slots */
    objects: readonly Sm64Object[];
}

function locationOf(raw: Sm64Raw): string {
    if (raw.levelNum === C.LEVEL_ENDING) return 'ending';
    if (!raw.inLevel || raw.demo) return 'menus';
    const course = courseByNum(raw.courseNum);
    if (course) return course.slug;
    const castle = CASTLE_PLACES.get(raw.levelNum);
    /* level_defines.h gives every other level a course; the rest are unused stubs */
    if (!castle) throw new Error(`Super Mario 64 level ${raw.levelNum} has no course and is not the castle`);
    return castle;
}

function phaseOf(raw: Sm64Raw): GameState['phase'] {
    if (raw.levelNum === C.LEVEL_ENDING) return 'cutscene';
    if (!raw.inLevel || raw.demo) return 'menu';
    if (raw.credits) return 'cutscene';
    return raw.playMode === PLAY_MODE_PAUSED ? 'paused' : 'in_stage';
}

/* update_mario_health (mario.c) keeps health in 0xFF..0x880 in play; a hacked file's past that is
   shown as the game holds it (fail-loud.md, "The game's own value") */
function wedgesOf(health: number): number {
    return health >> HEALTH_WEDGE_SHIFT;
}

/** Every star's flag, from the save. */
export function starFlags(save: Sm64Raw['save']): Record<string, boolean> {
    const flags: Record<string, boolean> = {};
    for (const course of SM64_COURSES) {
        const bits = save.courseStars[course.num - 1];
        if (bits === undefined) throw new Error(`Super Mario 64 save has no star byte for course ${course.num}`);
        course.stars.forEach((_, bit) => (flags[starFlag(course.slug, bit)] = ((bits >> bit) & 1) === 1));
    }
    const castle = save.flags >>> CASTLE_STAR_SHIFT;
    CASTLE_STARS.forEach((_, bit) => (flags[castleStarFlag(bit)] = ((castle >> bit) & 1) === 1));
    return flags;
}

/** Each course's cannon, open or not, from the save. */
export function cannonFlags(save: Sm64Raw['save']): Record<string, boolean> {
    return Object.fromEntries(
        SM64_COURSES.map(course => {
            const bits = save.courseStars[course.num];
            if (bits === undefined) throw new Error(`Super Mario 64 save has no cannon byte for course ${course.num}`);
            return [cannonFlag(course.slug), (bits & CANNON_OPEN_BIT) !== 0];
        }),
    );
}

/** A main course's best coin count, from the save. */
function coinScoreOf(save: Sm64Raw['save'], courseNum: number): number {
    const score = save.coinScores[courseNum - 1];
    if (score === undefined) throw new Error(`Super Mario 64 save has no coin score for course ${courseNum}`);
    return score;
}

function actorsOfPool(pool: Sm64Pool, roomOf: (area: number) => number) {
    checkBehaviourBase(pool.marioBehavior, pool.behaviourBase);
    return actorsOf(pool.objects, pool.behaviourBase, roomOf);
}

const takenFlags = (taken: readonly Sm64Taken[], room: number) => Object.fromEntries(taken.map(t => [takenFlag(room, t.x, t.y, t.z), t.taken]));

/* the caps switched on and the keys held, from the file's flags */
function fileItems(has: (id: Sm64SaveFlag) => boolean): string[] {
    return Object.entries({
        'wing-cap': has('wingCapSwitch'),
        'metal-cap': has('metalCapSwitch'),
        'vanish-cap': has('vanishCapSwitch'),
        'basement-key': has('basementKey') || has('basementUnlocked'),
        'upstairs-key': has('upstairsKey') || has('upstairsUnlocked'),
    })
        .filter(([, held]) => held)
        .map(([id]) => id);
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function sm64State(raw: Sm64Raw, asOf: number): GameState {
    const phase = phaseOf(raw);
    const playing = phase === 'in_stage' || phase === 'paused';
    const fileChosen = phase !== 'menu';
    const course = courseByNum(raw.courseNum);
    const has = (id: Sm64SaveFlag) => (raw.save.flags & SAVE_FLAGS[id]) !== 0;
    const saveFlags = Object.fromEntries(Object.entries(SAVE_FLAGS).map(([id, mask]) => [id, (raw.save.flags & mask) !== 0]));
    const cap = CAPS.find(([, mask]) => (raw.mario.flags & mask) !== 0)?.[0];
    const m = raw.mario;
    const stars = fileChosen ? starFlags(raw.save) : {};
    const coinScore = fileChosen && course && course.num <= C.COURSE_STAGES_MAX ? coinScoreOf(raw.save, course.num) : undefined;
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId: locationOf(raw),
        position: playing ? { x: m.x, y: m.y, z: m.z, headingDeg: (m.yaw / FULL_TURN) * 360, roomId: roomOf(raw.levelNum, raw.areaIndex) } : null,
        ...(playing && raw.pool ? actorsOfPool(raw.pool, area => roomOf(raw.levelNum, area)) : {}),
        /* the file's caps and keys: left out before a file is chosen (not tracked) */
        ...(fileChosen ? { inventory: fileItems(has) } : {}),
        objectives: {},
        flags: {
            ...stars,
            ...(fileChosen ? { ...saveFlags, ...cannonFlags(raw.save) } : {}),
            ...(playing && cap ? { [`${cap}CapOn`]: true } : {}),
            ...(playing && raw.taken ? takenFlags(raw.taken, roomOf(raw.levelNum, raw.areaIndex)) : {}),
        },
        counters: {
            ...(fileChosen ? { savedStars: Object.values(stars).filter(Boolean).length } : {}),
            ...(playing
                ? {
                      wedges: wedgesOf(m.health),
                      lives: m.lives,
                      coins: m.coins,
                      stars: m.stars,
                      cap: capWhereabouts(raw.save),
                      ...(course && course.num <= C.COURSE_STAGES_MAX ? { act: raw.actNum } : {}),
                      ...(coinScore !== undefined ? { coinScore } : {}),
                  }
                : {}),
        },
    };
}

const at = (address: number) => BigInt(address);
const SEGMENT_ENTRY_BYTES = 4;
/*
 * An in-level area change (warp_area: unload_mario_area, load_area, then load_mario_area) frees
 * Mario's object while gMarioObject still points at it, and the new area's objects can take the
 * slot before Mario is spawned again; a poll can also read gMarioObject and the pool on either
 * side of it. Those polls see another script in "Mario's" slot, for a frame or two: they leave
 * the actors untracked. A wrong segment base misses on every poll, so a run this long throws.
 */
const MARIO_MISSES_BEFORE_THROW = 3;

/** The pool, from one read of all OBJECT_POOL_CAPACITY objects; null when a read fails. */
function readPool(memory: GameMemory, marioObject: number): Sm64Pool | null {
    const stride = SIZES[OB];
    const segment = memory.read(at(S.sSegmentTable + BEHAVIOUR_SEGMENT * SEGMENT_ENTRY_BYTES), SEGMENT_ENTRY_BYTES);
    const pool = memory.read(at(S.gObjectPool), C.OBJECT_POOL_CAPACITY * stride);
    if (!segment || !pool) return null;
    /* create_object only hands out pool slots, and gMarioObject is one of them */
    const marioSlot = (marioObject - S.gObjectPool) / stride;
    if (!Number.isInteger(marioSlot) || marioSlot < 0 || marioSlot >= C.OBJECT_POOL_CAPACITY)
        throw new Error(`Super Mario 64's gMarioObject 0x${marioObject.toString(16)} is not a slot of the object pool`);
    const objects: Sm64Object[] = [];
    for (let slot = 0; slot < C.OBJECT_POOL_CAPACITY; slot++) {
        const base = slot * stride;
        if ((pool.readInt16BE(base + O[`${OB}.activeFlags`]) & C.ACTIVE_FLAG_ACTIVE) === 0) continue;
        objects.push({
            slot,
            behavior: pool.readUInt32BE(base + O[`${OB}.behavior`]),
            areaIndex: pool.readInt8(base + O[`${OB}.header.gfx.areaIndex`]),
            x: pool.readFloatBE(base + O[`${OB}.oPosX`]),
            y: pool.readFloatBE(base + O[`${OB}.oPosY`]),
            z: pool.readFloatBE(base + O[`${OB}.oPosZ`]),
            yaw: pool.readInt32BE(base + O[`${OB}.oFaceAngleYaw`]),
            bhvParam2: pool.readInt32BE(base + O[`${OB}.oBhvParams2ndByte`]),
        });
    }
    return { behaviourBase: segment.readUInt32BE(0), marioBehavior: pool.readUInt32BE(marioSlot * stride + O[`${OB}.behavior`]), objects };
}

const AREA = 'struct Area';
/* spawn_macro_objects: five s16s an entry (preset and rotation, x, y, z, params), ending at -1 or
 * a preset id below 31 */
const MACRO_ENTRY_WORDS = 5;
const MACRO_ENTRY_BYTES = MACRO_ENTRY_WORDS * 2;
const MACRO_LIST_END = -1;
const MACRO_PRESET_MASK = 0x1ff;
const MACRO_PRESET_BASE = 31;
const MACRO_READ_ENTRIES = 64;
/* far longer than any area's list in the US ROM: a list that runs on is not one */
const MAX_MACRO_ENTRIES = 2048;
/* the macro presets whose objects recordsTaken keeps (map.test.ts checks them against the ROM's table) */
export const TAKEN_PRESETS: ReadonlySet<number> = new Set([
    C.macro_red_coin,
    C.macro_hidden_star_trigger,
    C.macro_1up,
    C.macro_1up_beat_bitdw_bowser,
    C.macro_1up_beat_bitfs_bowser,
    C.macro_box_koopa_shell,
    C.macro_box_one_coin,
    C.macro_box_three_coins,
    C.macro_box_ten_coins,
    C.macro_box_1up,
    C.macro_box_1up_running_away,
]);
const BYTE = 0xff;
const SPAWN = 'struct SpawnInfo';
/* far more than any area's OBJECTs in the US ROM (castle_inside has 107 over its three areas):
 * a list that runs on is not one */
const MAX_SPAWN_INFOS = 512;

/**
 * The objects that record being taken (levels.ts recordsTaken) in the area Mario is in, from the
 * two lists load_area spawns it from, as the level script loaded them: its macro object list and
 * its OBJECT commands' SpawnInfos. Taking one deactivates it, and
 * unload_deactivated_objects_in_list then ORs RESPAWN_INFO_DONT_RESPAWN into what its respawnInfo
 * points at (set_object_respawn_info_bits), so it doesn't respawn this visit. A new visit loads
 * both lists afresh. Null between areas (unload_area clears gCurrentArea) or when a read fails.
 */
function readTaken(memory: GameMemory, areaIndex: number): Sm64Taken[] | null {
    const current = memory.read(at(S.gCurrentArea), 4);
    const areaAt = current?.readUInt32BE(0) ?? 0;
    if (areaAt === 0) return null;
    const area = memory.read(at(areaAt), SIZES[AREA]);
    if (!area || area.readInt8(O[`${AREA}.index`]) !== areaIndex) return null;
    const macros = readTakenMacros(memory, area.readUInt32BE(O[`${AREA}.macroObjects`]));
    const placed = readTakenSpawnInfos(memory, area.readUInt32BE(O[`${AREA}.objectSpawnInfos`]));
    return macros && placed ? [...macros, ...placed] : null;
}

/* spawn_macro_objects points respawnInfo at the entry's params word: its high byte is the mark */
function readTakenMacros(memory: GameMemory, listAt: number): Sm64Taken[] | null {
    if (listAt === 0) return [];
    const found: Sm64Taken[] = [];
    for (let first = 0; first < MAX_MACRO_ENTRIES; first += MACRO_READ_ENTRIES) {
        const chunk = memory.read(at(listAt + first * MACRO_ENTRY_BYTES), MACRO_READ_ENTRIES * MACRO_ENTRY_BYTES);
        if (!chunk) return null;
        for (let i = 0; i < MACRO_READ_ENTRIES; i++) {
            const word = (n: number) => chunk.readInt16BE((i * MACRO_ENTRY_WORDS + n) * 2);
            if (word(0) === MACRO_LIST_END || (word(0) & MACRO_PRESET_MASK) < MACRO_PRESET_BASE) return found;
            if (!TAKEN_PRESETS.has((word(0) & MACRO_PRESET_MASK) - MACRO_PRESET_BASE)) continue;
            found.push({ x: word(1), y: word(2), z: word(3), taken: ((word(4) >> 8) & BYTE) === C.RESPAWN_INFO_DONT_RESPAWN });
        }
    }
    throw new Error(`Super Mario 64's macro object list at 0x${listAt.toString(16)} has no end in ${MAX_MACRO_ENTRIES} entries`);
}

/*
 * spawn_objects_from_info points respawnInfo at the SpawnInfo's behaviorArg: its third byte is the
 * mark. level_cmd_place_object made one per OBJECT placed in this act, holding the command's
 * behaviour script (a segmented address, as a Placement keeps it) and parameter.
 */
function readTakenSpawnInfos(memory: GameMemory, firstAt: number): Sm64Taken[] | null {
    const found: Sm64Taken[] = [];
    let nodeAt = firstAt;
    for (let n = 0; nodeAt !== 0; n++) {
        if (n === MAX_SPAWN_INFOS) throw new Error(`Super Mario 64's SpawnInfo list at 0x${firstAt.toString(16)} has no end in ${MAX_SPAWN_INFOS} entries`);
        const node = memory.read(at(nodeAt), SIZES[SPAWN]);
        if (!node) return null;
        const arg = node.readUInt32BE(O[`${SPAWN}.behaviorArg`]);
        if (recordsTaken(node.readUInt32BE(O[`${SPAWN}.behaviorScript`]), (arg >>> 16) & BYTE)) {
            const pos = O[`${SPAWN}.startPos`];
            found.push({ x: node.readInt16BE(pos), y: node.readInt16BE(pos + 2), z: node.readInt16BE(pos + 4), taken: (arg & DONT_RESPAWN_MASK) === DONT_RESPAWN_MASK });
        }
        nodeAt = node.readUInt32BE(O[`${SPAWN}.next`]);
    }
    return found;
}

function readRaw(memory: GameMemory): Sm64Raw | null {
    const marioObject = memory.read(at(S.gMarioObject), 4);
    const playMode = memory.read(at(S.sCurrPlayMode), 2);
    const course = memory.read(at(S.gCurrCourseNum), 2);
    const act = memory.read(at(S.gCurrActNum), 2);
    const level = memory.read(at(S.gCurrLevelNum), 2);
    const area = memory.read(at(S.gCurrAreaIndex), 2);
    const fileNum = memory.read(at(S.gCurrSaveFileNum), 2);
    const mario = memory.read(at(S.gMarioStates), SIZES[M]);
    const demo = memory.read(at(S.gCurrDemoInput), 4);
    const credits = memory.read(at(S.gCurrCreditsEntry), 4);
    if (!marioObject || !playMode || !course || !act || !level || !area || !fileNum || !mario || !demo || !credits) return null;
    const file = fileNum.readInt16BE(0);
    /* area.c initialises it to 1, so 0 is RAM before the game has loaded its data: no state yet */
    if (file === 0) return null;
    if (file < 1 || file > C.NUM_SAVE_FILES) throw new Error(`Super Mario 64 save file number ${file} is not 1..${C.NUM_SAVE_FILES}`);
    /* each file has two copies (the second a backup), so file n's first copy is 2(n - 1) records in */
    const save = memory.read(at(S.gSaveBuffer + (file - 1) * 2 * SIZES[F]), SIZES[F]);
    if (!save) return null;
    const bytes = (offset: number, count: number) => Array.from({ length: count }, (_, i) => save.readUInt8(offset + i));
    const marioAt = marioObject.readUInt32BE(0);
    const inLevel = marioAt !== 0;
    const inDemo = demo.readUInt32BE(0) !== 0;
    const inCredits = credits.readUInt32BE(0) !== 0;
    /* the pool is 140 KiB: read it only where the state reports actors */
    const actorsShown = inLevel && !inDemo && !inCredits;
    const pool = actorsShown ? readPool(memory, marioAt) : null;
    const areaIndex = area.readInt16BE(0);
    const taken = actorsShown ? readTaken(memory, areaIndex) : null;
    return {
        inLevel,
        demo: inDemo,
        credits: inCredits,
        playMode: playMode.readInt16BE(0),
        courseNum: course.readInt16BE(0),
        actNum: act.readInt16BE(0),
        levelNum: level.readInt16BE(0),
        areaIndex,
        mario: {
            flags: mario.readUInt32BE(O[`${M}.flags`]),
            x: mario.readFloatBE(O[`${M}.pos`]),
            y: mario.readFloatBE(O[`${M}.pos`] + 4),
            z: mario.readFloatBE(O[`${M}.pos`] + 8),
            yaw: mario.readInt16BE(O[`${M}.faceAngle`] + 2),
            coins: mario.readInt16BE(O[`${M}.numCoins`]),
            stars: mario.readInt16BE(O[`${M}.numStars`]),
            lives: mario.readInt8(O[`${M}.numLives`]),
            health: mario.readInt16BE(O[`${M}.health`]),
        },
        save: {
            flags: save.readUInt32BE(O[`${F}.flags`]),
            capLevel: save.readUInt8(O[`${F}.capLevel`]),
            courseStars: bytes(O[`${F}.courseStars`], C.COURSE_COUNT),
            coinScores: bytes(O[`${F}.courseCoinScores`], C.COURSE_STAGES_COUNT),
        },
        pool,
        taken,
    };
}

export const sm64Source: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'inventory', 'objectives', 'stats', 'chat_chips', 'map_2d'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NSME.0', { region: 'sm64-us (decomp, matching sha1)' }]]),
    executableHints: [],
    createSession: memory => {
        let marioMisses = 0;
        return {
            poll: () => {
                const raw = readRaw(memory);
                if (!raw) return null;
                const pool = raw.pool;
                if (pool && !placesMario(pool.marioBehavior, pool.behaviourBase)) {
                    marioMisses++;
                    if (marioMisses >= MARIO_MISSES_BEFORE_THROW) checkBehaviourBase(pool.marioBehavior, pool.behaviourBase);
                    return sm64State({ ...raw, pool: null }, Date.now());
                }
                if (pool) marioMisses = 0;
                return sm64State(raw, Date.now());
            },
            close: () => undefined,
        };
    },
};
