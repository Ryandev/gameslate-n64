import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { CASTLE_STARS, castleStarFlag, courseByNum, SM64_COURSES, starFlag } from './stars.js';

/*
 * Super Mario 64, US (ROM header NSME, version 0). The n64decomp/sm64 decomp builds this ROM
 * (`make VERSION=us COMPARE=1`, sha1 9bef1128…); every address, offset and constant comes from
 * tools/sm64-addresses.json through `gameslate-plugin addresses`, run on that build's linker map.
 *
 * - In a level: gMarioObject is set. clear_objects() clears it whenever a level's pool is made or
 *   freed (level_script.c), and the title and file select spawn no Mario, so null means a menu.
 * - Paused: sCurrPlayMode is PLAY_MODE_PAUSED.
 * - The save being played is gSaveBuffer.files[gCurrSaveFileNum - 1][0], which
 *   save_file_collect_star_or_key updates the moment a star is collected.
 */

export const GAME_ID = 'super-mario-64';

/* level_update.c:32-36 #defines (not in a header, so the probe can't read them) */
const PLAY_MODE_PAUSED = 2;
/* MarioState.health: the power meter's wedges are its high byte (hud.c), 8 when full */
const HEALTH_WEDGE_SHIFT = 8;
export const MAX_WEDGES = 8;
/* SAVE_FLAG_TO_STAR_FLAG: the castle's secret stars sit at bits 24..28 of the flags */
const CASTLE_STAR_SHIFT = 24;
const FULL_TURN = 0x10000;

const M = 'struct MarioState';
const F = 'struct SaveFile';

/** Save-file flags the pack shows, by GameState flag id. */
export const SAVE_FLAGS: Readonly<Record<string, number>> = {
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
};

/** The cap Mario has on now: MarioState.flags (sm64.h MARIO_*_CAP). */
const CAPS = [
    ['wing', C.MARIO_WING_CAP],
    ['metal', C.MARIO_METAL_CAP],
    ['vanish', C.MARIO_VANISH_CAP],
] as const;

/** What one poll reads. */
export interface Sm64Raw {
    inLevel: boolean;
    playMode: number;
    courseNum: number;
    actNum: number;
    levelNum: number;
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
        /** courseStars, 25 bytes, by course number - 1 */
        courseStars: readonly number[];
        /** courseCoinScores, 15 bytes, the main courses' best coin counts */
        coinScores: readonly number[];
    };
}

const CASTLE_LEVELS: ReadonlyMap<number, string> = new Map([
    [C.LEVEL_CASTLE, 'castle-inside'],
    [C.LEVEL_CASTLE_GROUNDS, 'castle-grounds'],
    [C.LEVEL_CASTLE_COURTYARD, 'castle-courtyard'],
]);

function locationOf(raw: Sm64Raw): string {
    if (!raw.inLevel) return 'menus';
    if (raw.levelNum === C.LEVEL_ENDING) return 'ending';
    const course = courseByNum(raw.courseNum);
    if (course) return course.slug;
    return CASTLE_LEVELS.get(raw.levelNum) ?? `level-${raw.levelNum}`;
}

function phaseOf(raw: Sm64Raw): GameState['phase'] {
    if (!raw.inLevel) return 'menu';
    if (raw.levelNum === C.LEVEL_ENDING) return 'cutscene';
    return raw.playMode === PLAY_MODE_PAUSED ? 'paused' : 'in_stage';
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

/** Raw values in, a GameState out (pure: the tests drive it). */
export function sm64State(raw: Sm64Raw, asOf: number): GameState {
    const phase = phaseOf(raw);
    const playing = phase === 'in_stage' || phase === 'paused';
    const course = courseByNum(raw.courseNum);
    const saveFlags = Object.fromEntries(Object.entries(SAVE_FLAGS).map(([id, mask]) => [id, (raw.save.flags & mask) !== 0]));
    const cap = CAPS.find(([, mask]) => (raw.mario.flags & mask) !== 0)?.[0];
    const m = raw.mario;
    const stars = starFlags(raw.save);
    const coinScore = course && course.num <= C.COURSE_STAGES_MAX ? raw.save.coinScores[course.num - 1] : undefined;
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId: locationOf(raw),
        position: playing ? { x: m.x, y: m.y, z: m.z, headingDeg: (m.yaw / FULL_TURN) * 360 } : null,
        inventory: Object.entries({
            'wing-cap': saveFlags.wingCapSwitch,
            'metal-cap': saveFlags.metalCapSwitch,
            'vanish-cap': saveFlags.vanishCapSwitch,
            'basement-key': saveFlags.basementKey || saveFlags.basementUnlocked,
            'upstairs-key': saveFlags.upstairsKey || saveFlags.upstairsUnlocked,
        })
            .filter(([, has]) => has)
            .map(([id]) => id),
        objectives: {},
        flags: { ...stars, ...saveFlags, ...(playing && cap ? { [`${cap}CapOn`]: true } : {}) },
        counters: {
            savedStars: Object.values(stars).filter(Boolean).length,
            ...(playing
                ? {
                      wedges: Math.max(0, Math.min(MAX_WEDGES, m.health >> HEALTH_WEDGE_SHIFT)),
                      lives: m.lives,
                      coins: m.coins,
                      stars: m.stars,
                      ...(course && course.num <= C.COURSE_STAGES_MAX ? { act: raw.actNum } : {}),
                      ...(coinScore !== undefined ? { coinScore } : {}),
                  }
                : {}),
        },
    };
}

const at = (address: number) => BigInt(address);

function readRaw(memory: GameMemory): Sm64Raw | null {
    const marioObject = memory.read(at(S.gMarioObject), 4);
    const playMode = memory.read(at(S.sCurrPlayMode), 2);
    const course = memory.read(at(S.gCurrCourseNum), 2);
    const act = memory.read(at(S.gCurrActNum), 2);
    const level = memory.read(at(S.gCurrLevelNum), 2);
    const fileNum = memory.read(at(S.gCurrSaveFileNum), 2);
    const mario = memory.read(at(S.gMarioStates), SIZES[M]);
    if (!marioObject || !playMode || !course || !act || !level || !fileNum || !mario) return null;
    const file = fileNum.readInt16BE(0);
    /* area.c initialises it to 1, so 0 is RAM before the game has loaded its data: no state yet */
    if (file === 0) return null;
    if (file < 1 || file > C.NUM_SAVE_FILES) throw new Error(`Super Mario 64 save file number ${file} is not 1..${C.NUM_SAVE_FILES}`);
    /* each file has two copies (the second a backup), so file n's first copy is 2(n - 1) records in */
    const save = memory.read(at(S.gSaveBuffer + (file - 1) * 2 * SIZES[F]), SIZES[F]);
    if (!save) return null;
    const bytes = (offset: number, count: number) => Array.from({ length: count }, (_, i) => save.readUInt8(offset + i));
    return {
        inLevel: marioObject.readUInt32BE(0) !== 0,
        playMode: playMode.readInt16BE(0),
        courseNum: course.readInt16BE(0),
        actNum: act.readInt16BE(0),
        levelNum: level.readInt16BE(0),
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
            courseStars: bytes(O[`${F}.courseStars`], C.COURSE_COUNT),
            coinScores: bytes(O[`${F}.courseCoinScores`], C.COURSE_STAGES_COUNT),
        },
    };
}

export const sm64Source: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'inventory', 'objectives', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NSME.0', { region: 'sm64-us (decomp, matching sha1)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? sm64State(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};
