import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { isComplete, readField, readVec3f, symbol, type Field } from '../leads.js';
import { keyedItemId, rawKeyName } from '../table-key.js';
import { CLASSES, COURSES, CUPS, DRIVERS, ITEMS, MODES, TROPHIES } from './data.js';

/*
 * Mario Kart 64, US (ROM header NKTE, version 0). Addresses come from the n64decomp/mk64
 * decompilation, whose `make` builds the US ROM byte-identical (sha1 579c48e2…), so its symbol
 * map is a source; struct offsets from tools/probe-mk64.c. RetroAchievements' notes for game
 * 10078 corroborate them through the address translation (README). Verified live on 2026-11-30.
 */

export const GAME_ID = 'mario-kart-64';

/* gPlayers[0], the first player (Player is 0xDD8 bytes) */
const PLAYER_1 = 0x800f6990;
const PLAYER_CURRENT_RANK = 0x4;
const PLAYER_CURRENT_ITEM = 0x10;
const PLAYER_POS = 0x14;
/* Vec3s rotation: [1] is the yaw, a binary angle (0x10000 a full turn) */
const PLAYER_YAW = 0x2c + 2;
const FULL_TURN = 0x10000;
/* gPlayers[0..7]: every kart in the race, human or CPU (tools/probe-mk64.c) */
const PLAYER_SIZE = 0xdd8;
const PLAYER_COUNT = 8;
const PLAYER_TYPE = 0x0;
const PLAYER_CHARACTER = 0x254;
/* Player.type bits (defines.h) */
const PLAYER_EXISTS = 0x8000;
const PLAYER_HUMAN = 0x4000;
/* Time Trials' ghosts are human-flagged karts with this bit (spawn_players.c) */
const PLAYER_INVISIBLE_OR_BOMB = 0x0100;
/* playerHUD[0] (hud_player): race time and lap durations, in centiseconds */
const HUD_1 = 0x8018ca70;
const HUD_RACE_TIME = 0x8;
const HUD_LAP_DURATIONS = 0x20;
/* gSaveData: time-trial records (per cup, per course, 0x18 each), then each class's GP points */
const SAVE_DATA = 0x8018eb90;
const SAVE_BYTES = 0x184;
const SAVE_GP_POINTS = 0x180;
const RECORDS_PER_CUP = 0x60;
const RECORDS_PER_COURSE = 0x18;
/* a record's low 20 bits are centiseconds; the game's empty record is 100 minutes */
const RECORD_MASK = 0xfffff;
const NO_RECORD_CS = 600_000;

export const MK64_FIELDS = {
    /* s32 gGamestate: 0-3 menus, 4 racing, 5 ending, 9 credits */
    gameState: symbol(0x800dc50c, 4, true),
    /* s32 gRaceState: 0 none ... 3 in progress, 4 a human finished, 5 done */
    raceState: symbol(0x800dc510, 4, true),
    /* s32 gModeSelection: 0 Grand Prix, 1 Time Trials, 2 Versus, 3 Battle */
    mode: symbol(0x800dc53c, 4, true),
    /* s32 gCCSelection: 0 50cc, 1 100cc, 2 150cc, 3 Extra */
    cc: symbol(0x800dc548, 4, true),
    /* s16 gCurrentCourseId (include/course.h) */
    course: symbol(0x800dc5a0, 2, true),
    /* s16 gPlayers[0].currentRank: 0 is first */
    rank: symbol(PLAYER_1 + PLAYER_CURRENT_RANK, 2, true),
    /* s32 gLapCountByPlayerId[0]: -1 until the start line is first crossed */
    laps: symbol(0x80164390, 4, true),
    /* s16 gPlayers[0].currentItemCopy: the item in the item window (ITEMS) */
    item: symbol(PLAYER_1 + PLAYER_CURRENT_ITEM, 2, true),
    /* s8 gCharacterSelections[0]: player 1's driver */
    driver: symbol(0x800e86a8, 1, true),
    /* u32 playerHUD[0].someTimer: time since the race started */
    raceTimeCs: symbol(HUD_1 + HUD_RACE_TIME, 4),
    /* s32 gIsMirrorMode: Extra's courses are the normal ones with x negated */
    mirror: symbol(0x800dc604, 4, true),
    /* s16 gPlayers[0].rotation[1] */
    yaw: symbol(PLAYER_1 + PLAYER_YAW, 2, true),
} satisfies Record<string, Field>;

const GAME_STATE = { racing: 4, ending: 5, credits: 9 } as const;
const RACE_IN_PROGRESS = 3;
const RACE_HUMAN_FINISHED = 4;

/** What one poll reads: the fields, plus the save data and lap times when they could be read. */
export type Mk64Raw = Record<keyof typeof MK64_FIELDS, number> & {
    /** each lap's duration, centiseconds (0 until it's run) */
    lapCs?: number[];
    /** grandPrixPoints, by class: two bits per cup (3 gold, 2 silver, 1 bronze) */
    gpPoints?: number[];
    /** best 3-lap time-trial record per course id, centiseconds, or null for none */
    recordsCs?: Array<number | null>;
    /** the other karts in the race (gPlayers[1..7] that exist) */
    rivals?: Mk64Rival[];
};

/** Another kart in the race, as read from its Player. */
export interface Mk64Rival {
    /** gPlayers index */
    slot: number;
    /** characterId (DRIVERS) */
    driver: number;
    human: boolean;
    /** a Time Trials ghost (human-flagged, but nobody's playing it) */
    ghost: boolean;
    pos: [number, number, number];
    yaw: number;
}

function phaseOf(raw: Mk64Raw): GameState['phase'] {
    if (raw.gameState === GAME_STATE.racing) {
        return raw.raceState === RACE_IN_PROGRESS || raw.raceState === RACE_HUMAN_FINISHED
            ? 'in_stage'
            : 'loading';
    }
    if (raw.gameState === GAME_STATE.ending || raw.gameState === GAME_STATE.credits)
        return 'cutscene';
    return 'menu';
}

const seconds = (cs: number) => Math.round(cs) / 100;

/** A cup's trophy in a class: 0 none, 1 bronze, 2 silver, 3 gold. */
export const trophyOf = (gpPoints: readonly number[], cc: number, cup: number) =>
    ((gpPoints[cc] ?? 0) >> (cup * 2)) & 3;

/** The flag a cup's trophy sets: `gp_150cc_star_gold` (gold also sets silver and bronze). */
export const trophyFlag = (cc: string, cup: string, trophy: string) => `gp_${cc}_${cup}_${trophy}`;

/* Grand Prix trophies as flags, and totals. */
function trophies(gpPoints: readonly number[]) {
    const flags: Record<string, boolean> = {};
    let won = 0;
    let gold = 0;
    CLASSES.forEach((cls, cc) =>
        CUPS.forEach((cup, i) => {
            const t = trophyOf(gpPoints, cc, i);
            for (const trophy of TROPHIES)
                flags[trophyFlag(cls.id, cup.id, trophy.id)] = t >= trophy.points;
            if (t > 0) won++;
            if (t === 3) gold++;
        }),
    );
    return { flags, counters: { trophies: won, goldTrophies: gold } };
}

/* Race counters: place, lap, time and the laps run so far (only while racing). */
function raceCounters(raw: Mk64Raw): Record<string, number> {
    const laps = (raw.lapCs ?? []).flatMap((cs, i) =>
        cs > 0 ? [[`lap${i + 1}Time`, seconds(cs)] as const] : [],
    );
    return {
        place: raw.rank + 1,
        lap: Math.max(1, Math.min(3, raw.laps + 1)),
        raceTime: seconds(raw.raceTimeCs),
        ...Object.fromEntries(laps),
    };
}

/* Best 3-lap records, per course with one (an empty record is left out, not shown as 0). */
const recordCounters = (recordsCs: ReadonlyArray<number | null> = []) =>
    Object.fromEntries(
        recordsCs.flatMap((cs, id) => {
            const course = COURSES[id];
            return cs === null || !course ? [] : [[`record_${course.id}`, seconds(cs)] as const];
        }),
    );

/* Where the kart is on the course as the map draws it: a mirrored (Extra) course is the normal
 * one with x negated, so x and the heading flip back. */
function positionOf(mirror: number, yaw: number, [x, y, z]: [number, number, number]) {
    const degrees = (yaw / FULL_TURN) * 360;
    return mirror
        ? { x: -x, y, z, headingDeg: -degrees }
        : { x, y, z, headingDeg: degrees };
}

const kartLabel = (name: string, rival: Mk64Rival) => {
    if (rival.ghost) return `${name} (ghost)`;
    return rival.human ? `${name} (P${rival.slot + 1})` : name;
};

/* A rival kart as a map actor: the driver's name, and "(P2)" for another human in Versus. */
function rivalActor(mirror: number, rival: Mk64Rival) {
    const { x, y, z, headingDeg } = positionOf(mirror, rival.yaw, rival.pos);
    const name = DRIVERS[rival.driver]?.name ?? rawKeyName('driver', rival.driver);
    return {
        id: `kart-${rival.slot}`,
        label: kartLabel(name, rival),
        x,
        y,
        z,
        headingDeg,
    };
}

/* the driver and item in a race, only item 0 being none. Each is a key into its table: one past it
 * is streamed raw (table-key.ts) and the rest of the state kept (fail-loud.md, "The game's own value") */
function heldOf(raw: Mk64Raw): string[] {
    const driver = keyedItemId('driver', DRIVERS[raw.driver]?.id, raw.driver);
    return raw.item === 0 ? [driver] : [driver, keyedItemId('item', ITEMS[raw.item]?.id, raw.item)];
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function mk64State(
    raw: Mk64Raw,
    pos: [number, number, number] | null,
    asOf: number,
): GameState {
    const phase = phaseOf(raw);
    const racing = raw.gameState === GAME_STATE.racing;
    const won = raw.gpPoints ? trophies(raw.gpPoints) : null;
    const held = racing ? heldOf(raw) : null;
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId: racing ? (COURSES[raw.course]?.id ?? `course-${raw.course}`) : 'menus',
        /* a class past the four (a hacked game's) is held raw, `class-<n>` (HACKED-02) */
        difficulty: CLASSES[raw.cc]?.id ?? keyedItemId('class', undefined, raw.cc),
        variant: MODES[raw.mode],
        position: racing && pos ? positionOf(raw.mirror, raw.yaw, pos) : null,
        ...(racing && raw.rivals ? { enemies: raw.rivals.map(r => rivalActor(raw.mirror, r)) } : {}),
        /* the driver and held item, read in a race only: left out at the menus (not tracked) */
        ...(held ? { inventory: held } : {}),
        objectives: {},
        flags: won?.flags ?? {},
        counters: {
            ...(racing ? raceCounters(raw) : {}),
            ...won?.counters,
            ...recordCounters(raw.recordsCs),
        },
    };
}

/** The best 3-lap record in a course's save slot (3 bytes, little-endian), or null for none. */
export function recordAt(save: { readUInt8(at: number): number }, at: number): number | null {
    const record =
        (save.readUInt8(at) | (save.readUInt8(at + 1) << 8) | (save.readUInt8(at + 2) << 16)) &
        RECORD_MASK;
    return record >= NO_RECORD_CS ? null : record;
}

/* the save data's GP points and records; nothing when the block can't be read */
function readSave(memory: GameMemory): Pick<Mk64Raw, 'gpPoints' | 'recordsCs'> {
    const save = memory.read(BigInt(SAVE_DATA), SAVE_BYTES);
    if (!save) return {};
    const recordsCs: Array<number | null> = COURSES.map(() => null);
    CUPS.forEach((cup, c) =>
        cup.courses.forEach((course, i) => {
            recordsCs[course] = recordAt(save, c * RECORDS_PER_CUP + i * RECORDS_PER_COURSE);
        }),
    );
    return { gpPoints: [0, 1, 2, 3].map(cc => save.readUInt8(SAVE_GP_POINTS + cc)), recordsCs };
}

/* gPlayers[1..7] that exist; a kart that can't be read is left off, not guessed */
function readRivals(memory: GameMemory): Mk64Rival[] {
    const rivals: Mk64Rival[] = [];
    for (let slot = 1; slot < PLAYER_COUNT; slot++) {
        const base = PLAYER_1 + slot * PLAYER_SIZE;
        const head = memory.read(BigInt(base), PLAYER_YAW + 2);
        const character = memory.read(BigInt(base + PLAYER_CHARACTER), 2);
        if (!head || !character) continue;
        const type = head.readUInt16BE(PLAYER_TYPE);
        if ((type & PLAYER_EXISTS) === 0) continue;
        rivals.push({
            slot,
            driver: character.readUInt16BE(0),
            human: (type & PLAYER_HUMAN) !== 0,
            ghost: (type & PLAYER_INVISIBLE_OR_BOMB) !== 0 && (type & PLAYER_HUMAN) !== 0,
            pos: [
                head.readFloatBE(PLAYER_POS),
                head.readFloatBE(PLAYER_POS + 4),
                head.readFloatBE(PLAYER_POS + 8),
            ],
            yaw: head.readInt16BE(PLAYER_YAW),
        });
    }
    return rivals;
}

function readRaw(memory: GameMemory): Mk64Raw | null {
    const r = (f: Field) => readField(memory, f);
    const F = MK64_FIELDS;
    const raw = {
        gameState: r(F.gameState),
        raceState: r(F.raceState),
        mode: r(F.mode),
        cc: r(F.cc),
        course: r(F.course),
        rank: r(F.rank),
        laps: r(F.laps),
        item: r(F.item),
        driver: r(F.driver),
        raceTimeCs: r(F.raceTimeCs),
        mirror: r(F.mirror),
        yaw: r(F.yaw),
    };
    if (!isComplete(raw)) return null;
    const laps = memory.read(BigInt(HUD_1 + HUD_LAP_DURATIONS), 12);
    return {
        ...raw,
        ...(laps ? { lapCs: [0, 4, 8].map(at => laps.readUInt32BE(at)) } : {}),
        ...readSave(memory),
        ...(raw.gameState === GAME_STATE.racing ? { rivals: readRivals(memory) } : {}),
    };
}

export const mk64Source: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'map_2d', 'inventory', 'objectives', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([
        ['NKTE.0', { region: 'mk64-us (decomp; verified live 2026-11-30)' }],
    ]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            if (!raw) return null;
            return mk64State(raw, readVec3f(memory, PLAYER_1 + PLAYER_POS), Date.now());
        },
        close: () => undefined,
    }),
};
