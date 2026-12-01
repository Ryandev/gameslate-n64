import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { isComplete, raNote, readField, symbol, type Field } from './leads.js';
import { LEVELS, PLANET_BITS, SAVE_SLOTS } from './sf64-data.js';

/*
 * Star Fox 64, US 1.0 (ROM header NFXE, version 0). The first fields were RetroAchievements
 * code-note leads for game 10248 (fetched 2026-11-29), verified live on 2026-11-30 against the
 * HUD. The sonicdcer/sf64 decomp builds US 1.1 (rev1), whose variables sit 0xA190 higher than
 * 1.0's: that delta holds for every lead (gGameState, gCurrentLevel, gHitCount, gLifeCount,
 * gGoldRingCount, gTeamShields), so the rest are rev1 symbols less 0xA190. Types come from the
 * decomp's declarations; struct offsets and bits from tools/probe-sf64.c.
 */

export const GAME_ID = 'star-fox-64';

/* US 1.1's symbols sit this far above US 1.0's */
const REV1_DELTA = 0xa190;
const rev1 = (address: number, size: 1 | 2 | 4, signed = false) =>
    symbol(address - REV1_DELTA, size, signed);

export const SF64_LEADS = {
    /* GameState gGameState: 3 menu, 4 map, 5 game over, 7 in game, 8 credits */
    gameState: raNote(0x16d6a4, 4),
    /* LevelId gCurrentLevel (s32; RA notes its low byte) */
    level: raNote(0x16e0a4, 4, true),
    /* s16 gLifeCount[0] */
    lives: raNote(0x157912, 2, true),
    /* s32 gHitCount (RA notes its low half) */
    hits: raNote(0x157908, 4, true),
    /* s32 gBombCount[0] */
    bombs: raNote(0x16dc10, 4, true),
    /* u8 gGoldRingCount[0] */
    goldRings: raNote(0x157903, 1),
    /* LaserStrength gLaserStrength[0]: 0 single, 1 twin, 2 hyper */
    laser: raNote(0x157918, 4, true),
    /* s32 gTeamShields[1..3]: Falco, Slippy, Peppy (negative: down) */
    falco: raNote(0x16d724, 4, true),
    slippy: raNote(0x16d728, 4, true),
    peppy: raNote(0x16d72c, 4, true),
    /* bool gExpertMode (an int) */
    expert: rev1(0x801779f8, 4, true),
    /* s32 gMissionNumber: how many planets this run has cleared */
    missionNumber: rev1(0x80177b48, 4, true),
} satisfies Record<string, Field>;

/* s32 gMissionMedal[7]: a medal for each planet cleared this run */
const MISSION_MEDALS = rev1(0x80177bb0, 4).guest;
const MISSIONS_PER_RUN = 7;
/* Player* gPlayer; Player.shields (s32) */
const PLAYER_POINTER = rev1(0x80178280, 4).guest;
const PLAYER_SHIELDS = 0x264;
/* SaveFile gSaveFile: SaveData.planet[16] leads it */
const SAVE_PLANETS = rev1(0x80178870, 1).guest;
/* Play_GetMaxShields: more shield once three gold rings are collected */
const MAX_SHIELDS = 255;
const MAX_SHIELDS_RINGS = 383;
const RINGS_FOR_MORE_SHIELD = 3;
/* KSEG0, where a live pointer into the console's 8 MB lands */
const RAM_START = 0x80000000;
const RAM_END = 0x80800000;

const GAME_STATE = { menu: 3, map: 4, gameOver: 5, inGame: 7, credits: 8 } as const;

/** What one poll reads: the fields, plus the save, this run's medals and Fox's shield. */
export type Sf64Raw = Record<keyof typeof SF64_LEADS, number> & {
    /** SaveData.planet: one byte per save slot (PLANET_BITS) */
    planets?: number[];
    /** gMissionMedal: 1 for each planet cleared with a medal this run */
    runMedals?: number[];
    /** Fox's shield, when gPlayer points at a player */
    shields?: number;
};

function phaseOf(gameState: number): GameState['phase'] {
    if (gameState === GAME_STATE.inGame) return 'in_stage';
    if (gameState === GAME_STATE.map || gameState === GAME_STATE.gameOver) return 'menu';
    if (gameState === GAME_STATE.credits) return 'cutscene';
    if (gameState === GAME_STATE.menu) return 'menu';
    return 'title';
}

/** The flag a save slot's bit sets: `sf_corneria_normalMedal`. */
export const planetFlag = (slot: string, bit: keyof typeof PLANET_BITS) => `sf_${slot}_${bit}`;

const BITS = [
    'normalClear',
    'normalMedal',
    'played',
    'expertClear',
    'expertMedal',
] as const satisfies ReadonlyArray<keyof typeof PLANET_BITS>;

/* The save's clears and medals as flags, and medal totals. */
function saveProgress(planets: readonly number[]) {
    const flags: Record<string, boolean> = {};
    let medals = 0;
    let expertMedals = 0;
    SAVE_SLOTS.forEach((slot, i) => {
        const byte = planets[i] ?? 0;
        for (const bit of BITS) flags[planetFlag(slot.id, bit)] = (byte & PLANET_BITS[bit]) !== 0;
        if (byte & PLANET_BITS.normalMedal) medals++;
        if (byte & PLANET_BITS.expertMedal) expertMedals++;
    });
    return { flags, counters: { medals, expertMedals } };
}

/* This run's stage and medals: only during a run (the map and the levels). */
function runCounters(raw: Sf64Raw): Record<string, number> {
    const medals = (raw.runMedals ?? [])
        .slice(0, Math.max(0, raw.missionNumber))
        .filter(m => m !== 0).length;
    return { stage: raw.missionNumber + 1, runMedals: medals };
}

/* Fox's and the wingmen's shields, while flying. A wingman who is down has a negative shield:
 * left untracked rather than shown as 0. */
function shieldCounters(raw: Sf64Raw): Record<string, number> {
    const wingmen = { falco: raw.falco, slippy: raw.slippy, peppy: raw.peppy };
    return {
        ...(raw.shields === undefined ? {} : { shields: raw.shields }),
        shieldMax: raw.goldRings >= RINGS_FOR_MORE_SHIELD ? MAX_SHIELDS_RINGS : MAX_SHIELDS,
        ...Object.fromEntries(Object.entries(wingmen).filter(([, v]) => v >= 0)),
    };
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function sf64State(raw: Sf64Raw, asOf: number): GameState {
    const phase = phaseOf(raw.gameState);
    const flying = phase === 'in_stage';
    const inRun = flying || raw.gameState === GAME_STATE.map;
    const save = raw.planets ? saveProgress(raw.planets) : null;
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId: flying ? (LEVELS[raw.level]?.id ?? `level-${raw.level}`) : 'map',
        difficulty: raw.expert ? 'expert' : 'normal',
        position: null,
        inventory: [],
        objectives: {},
        flags: save?.flags ?? {},
        counters: {
            lives: raw.lives,
            hits: raw.hits,
            bombs: raw.bombs,
            goldRings: raw.goldRings,
            laser: raw.laser,
            ...(flying ? shieldCounters(raw) : {}),
            ...(inRun ? runCounters(raw) : {}),
            ...save?.counters,
        },
    };
}

/* Fox's shield through gPlayer; nothing while it doesn't point into RAM (outside a level), or
 * while it points at something that isn't Fox yet: at a stage start the shield read 1122722366
 * (a TAS replay, 2026-12-01), so only a shield the game can hold (0..383) counts. */
function readShields(memory: GameMemory): number | undefined {
    const pointer = memory.read(BigInt(PLAYER_POINTER), 4)?.readUInt32BE(0);
    if (pointer === undefined || pointer < RAM_START || pointer >= RAM_END) return undefined;
    const shields = memory.read(BigInt(pointer + PLAYER_SHIELDS), 4)?.readInt32BE(0);
    return shields !== undefined && shields >= 0 && shields <= MAX_SHIELDS_RINGS ? shields : undefined;
}

const readWords = (memory: GameMemory, guest: number, count: number) => {
    const buf = memory.read(BigInt(guest), count * 4);
    return buf ? Array.from({ length: count }, (_, i) => buf.readInt32BE(i * 4)) : undefined;
};

function readRaw(memory: GameMemory): Sf64Raw | null {
    const r = (f: Field) => readField(memory, f);
    const L = SF64_LEADS;
    const raw = {
        gameState: r(L.gameState),
        level: r(L.level),
        lives: r(L.lives),
        hits: r(L.hits),
        bombs: r(L.bombs),
        goldRings: r(L.goldRings),
        laser: r(L.laser),
        falco: r(L.falco),
        slippy: r(L.slippy),
        peppy: r(L.peppy),
        expert: r(L.expert),
        missionNumber: r(L.missionNumber),
    };
    /* a half-read state is no state */
    if (!isComplete(raw)) return null;
    const planets = memory.read(BigInt(SAVE_PLANETS), SAVE_SLOTS.length);
    const runMedals = readWords(memory, MISSION_MEDALS, MISSIONS_PER_RUN);
    const shields = readShields(memory);
    return {
        ...raw,
        ...(planets ? { planets: SAVE_SLOTS.map((_, i) => planets.readUInt8(i)) } : {}),
        ...(runMedals ? { runMedals } : {}),
        ...(shields === undefined ? {} : { shields }),
    };
}

export const sf64Source: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'objectives', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([
        ['NFXE.0', { region: 'sf64-us-1.0 (leads and decomp; verified live 2026-11-30)' }],
    ]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? sf64State(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};
