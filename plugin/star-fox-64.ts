import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { isComplete, raNote, readField, symbol, type Field } from './leads.js';
import { classifyActors, readActors, type RawActor } from './sf64-actors.js';
import { LEVEL_MAPS } from './sf64-level.js';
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
/* Player.pos (Vec3f; pos.z is along the path on rails), .rot (Vec3f), .yRot_114, .trueZpos */
const PLAYER_POS = 0x74;
const PLAYER_ROT_Y = 0xe4 + 4;
const PLAYER_YROT_114 = 0x114;
const PLAYER_TRUE_Z = 0x138;
/* PlayerState Player.state: Fox is in the level while it's LEVEL_INTRO, ACTIVE, DOWN, U_TURN or
 * START_360. LEVEL_COMPLETE flies him off the map (Venom's escape read z 43012, far past the
 * arena's 12500), and ENTER_WARP_ZONE moves him to the warp zone's start: no position then. */
const PLAYER_STATE = 0x1c8;
const IN_LEVEL_STATES: ReadonlySet<number> = new Set([2, 3, 4, 5, 9]);
/* PlayState gPlayState: Play_Init runs at PLAY_INIT, so only PLAY_UPDATE and PLAY_PAUSE have a
 * Fox, a gLevelMode and actors of this level (at each stage start it reads PLAY_STANDBY while
 * gPlayer and gLevelMode still hold the last level's: TAS 7190 snapshots, 2026-12-01) */
const PLAY_STATE = rev1(0x80177854, 4, true);
const PLAY_UPDATE = 2;
const PLAY_PAUSE = 100;
/* LevelMode gLevelMode: 0 on rails, 1 all-range (the map's layers, by roomId) */
const LEVEL_MODE = rev1(0x80177880, 4, true);
/* s32 gLevelPhase: 1 in Meteo's and Sector X's warp zones (Object_LoadLevelObjects) */
const LEVEL_PHASE = rev1(0x8017827c, 4, true);
const WARP_PHASE = 1;
/* the map's warp-zone layer (sf64-map LayoutRoom) */
const WARP_ROOM = 2;
/* Actor gActors[60], Boss gBosses[4] */
const ACTORS = rev1(0x80163fe0, 4).guest;
const BOSSES = rev1(0x8016f110, 4).guest;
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
    /** Fox in the world, and the actors around him: only while a level is being played */
    flight?: Sf64Flight;
};

/** Where Fox is, read while a level is played (gPlayState PLAY_UPDATE or PLAY_PAUSE). */
export interface Sf64Flight {
    /** gLevelMode: 0 on rails, 1 all-range */
    mode: number;
    /** gLevelPhase */
    phase: number;
    /** pos.x, pos.y, trueZpos: the world the level's objects stand in, in either mode */
    pos: [number, number, number];
    /** rot.y + yRot_114, degrees, as the radar draws Fox */
    headingDeg: number;
    actors: RawActor[];
}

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

const FULL_TURN_DEG = 360;
const wrapDeg = (deg: number) => ((deg % FULL_TURN_DEG) + FULL_TURN_DEG) % FULL_TURN_DEG;

/* Fox and the actors on the map: the layer is the level's mode (roomId), for actors too. */
function flightOf(flight: Sf64Flight, levelId: string) {
    const warp = flight.phase === WARP_PHASE && LEVEL_MAPS[levelId]?.warpZone !== undefined;
    const roomId = warp ? WARP_ROOM : flight.mode;
    const [x, y, z] = flight.pos;
    const actors = classifyActors(flight.actors, levelId);
    const onSide = (side: 'npc' | 'enemy') =>
        actors.filter(a => a.side === side).map(({ side: _side, ...a }) => ({ ...a, roomId }));
    return {
        position: { x, y, z, headingDeg: wrapDeg(flight.headingDeg), roomId },
        enemies: onSide('enemy'),
        npcs: onSide('npc'),
    };
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function sf64State(raw: Sf64Raw, asOf: number): GameState {
    const phase = phaseOf(raw.gameState);
    const flying = phase === 'in_stage';
    const inRun = flying || raw.gameState === GAME_STATE.map;
    const save = raw.planets ? saveProgress(raw.planets) : null;
    const locationId = flying ? (LEVELS[raw.level]?.id ?? `level-${raw.level}`) : 'map';
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId,
        difficulty: raw.expert ? 'expert' : 'normal',
        ...(flying && raw.flight ? flightOf(raw.flight, locationId) : { position: null }),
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

const finite = (v: number) => Number.isFinite(v);

/* Fox's position and heading, and the actors, while a level is played; nothing between levels,
 * when gPlayer still points at the last level's Fox. */
function readFlight(memory: GameMemory): Sf64Flight | undefined {
    const playState = readField(memory, PLAY_STATE);
    const mode = readField(memory, LEVEL_MODE);
    const phase = readField(memory, LEVEL_PHASE);
    if ((playState !== PLAY_UPDATE && playState !== PLAY_PAUSE) || mode === null || phase === null) return undefined;
    const pointer = memory.read(BigInt(PLAYER_POINTER), 4)?.readUInt32BE(0);
    if (pointer === undefined || pointer < RAM_START || pointer >= RAM_END) return undefined;
    const player = memory.read(BigInt(pointer), PLAYER_STATE + 4);
    if (!player || !IN_LEVEL_STATES.has(player.readInt32BE(PLAYER_STATE))) return undefined;
    const pos: [number, number, number] = [
        player.readFloatBE(PLAYER_POS),
        player.readFloatBE(PLAYER_POS + 4),
        player.readFloatBE(PLAYER_TRUE_Z),
    ];
    const headingDeg = player.readFloatBE(PLAYER_ROT_Y) + player.readFloatBE(PLAYER_YROT_114);
    if (!pos.every(finite) || !finite(headingDeg)) return undefined;
    return { mode, phase, pos, headingDeg, actors: readActors(memory, ACTORS, BOSSES) };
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
    const flight = readFlight(memory);
    return {
        ...raw,
        ...(planets ? { planets: SAVE_SLOTS.map((_, i) => planets.readUInt8(i)) } : {}),
        ...(runMedals ? { runMedals } : {}),
        ...(shields === undefined ? {} : { shields }),
        ...(flight ? { flight } : {}),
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
