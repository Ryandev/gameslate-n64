import type { GamePhase, GameState, Position3D } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { ADDRESSES as A, DATA_RAM_END, DATA_RAM_START, MAP_COUNT, MAP_KIND, MAP_RECORD, type MapRecord } from './addresses.js';
import { mapLocationId } from './places.js';

/*
 * Bomberman Hero, US (ROM header NBDE, version 0). Addresses from a TAS replay and the game's own
 * debug display, each with its evidence (addresses.ts): the map the game is on and its record
 * (planet, area, stage, kind), the screen's fade, the player's position and facing, and the HUD
 * (health, bombs, fire, gems, score). The title and menus aren't recognised yet (README).
 */

export const GAME_ID = 'bomberman-hero';

/* the HUD's bombs and fire count from 1; the game stores one less (addresses.ts) */
const HUD_BASE = 1;
/* the score is kept in tens */
const SCORE_UNIT = 10;
/* the HUD draws bombs and fire as one digit beside their icons */
const LEVEL_MAX = 9;
/* the bar starts at 4 segments and only grows (addresses.ts); its cap isn't known (README) */
const BAR_START = 4;
/* the HUD draws the score in five digits */
const SCORE_MAX = 99999;
/* the maps' vertices are s16: a position past them is off every map */
const WORLD_LIMIT = 0x8000;
const FULL_TURN_DEG = 360;
/* the player's object: x, y, z at 0, 4, 8; the facing is playerYaw */
const PLAYER_BYTES = A.playerYaw - A.playerPosition + 4;
/* the kinds the replay played on; map 0x6E's kind 5 it never showed, so it throws (addresses.ts) */
const PLAY_KINDS: readonly number[] = [MAP_KIND.stage, MAP_KIND.bonus, MAP_KIND.boss];

/** What one poll reads. */
export interface BhRaw {
    health: number;
    healthMax: number;
    bombs: number;
    fire: number;
    gems: number;
    scoreTenths: number;
    /** mapIndex, and its record's bytes */
    map: MapRecord;
    fade: number;
    player: { x: number; y: number; z: number; yaw: number };
}

function hudCounters(raw: BhRaw): Record<string, number> {
    if (raw.healthMax < BAR_START || raw.health > raw.healthMax) throw new Error(`health ${raw.health} of ${raw.healthMax} isn't a health bar`);
    if (raw.bombs + HUD_BASE > LEVEL_MAX || raw.fire + HUD_BASE > LEVEL_MAX) throw new Error(`bombs ${raw.bombs} and fire ${raw.fire} are past the HUD's ${LEVEL_MAX}`);
    if (raw.scoreTenths * SCORE_UNIT > SCORE_MAX) throw new Error(`score ${raw.scoreTenths * SCORE_UNIT} is past the HUD's five digits`);
    return {
        health: raw.health,
        healthMax: raw.healthMax,
        bombs: raw.bombs + HUD_BASE,
        fire: raw.fire + HUD_BASE,
        gems: raw.gems,
        score: raw.scoreTenths * SCORE_UNIT,
    };
}

/* a fade is up over loading, the results and the planet screens; an event map runs a scene */
function phaseOf(raw: BhRaw): GamePhase {
    if (raw.map.planet === 0) throw new Error(`map ${raw.map.index} has no record (planet 0)`);
    if (raw.map.kind !== MAP_KIND.event && !PLAY_KINDS.includes(raw.map.kind)) throw new Error(`map ${raw.map.index} has kind ${raw.map.kind}, not one the replay showed`);
    if (raw.fade !== 0) return 'loading';
    return raw.map.kind === MAP_KIND.event ? 'cutscene' : 'in_stage';
}

function positionOf({ x, y, z, yaw }: BhRaw['player']): Position3D {
    if (![x, y, z].every(v => Number.isFinite(v) && Math.abs(v) <= WORLD_LIMIT)) throw new Error(`the player at ${x}, ${y}, ${z} is off every map`);
    if (!(yaw >= 0 && yaw <= FULL_TURN_DEG)) throw new Error(`the player's facing ${yaw} isn't 0 to 360 degrees`);
    return { x, y, z, headingDeg: yaw % FULL_TURN_DEG };
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function bhState(raw: BhRaw, asOf: number): GameState {
    const phase = phaseOf(raw);
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId: mapLocationId(raw.map.index),
        position: phase === 'in_stage' ? positionOf(raw.player) : null,
        inventory: [],
        objectives: {},
        flags: {},
        counters: { ...hudCounters(raw), planet: raw.map.planet, area: raw.map.area, stage: raw.map.stage },
    };
}

function readMap(memory: GameMemory): MapRecord | null {
    const indexBytes = memory.read(BigInt(A.mapIndex), 4);
    if (!indexBytes) return null;
    const index = indexBytes.readUInt32BE(0);
    if (index >= MAP_COUNT) throw new Error(`Bomberman Hero's map index is ${index}, past its ${MAP_COUNT} maps`);
    const pointerBytes = memory.read(BigInt(A.mapRecords + 4 * index), 4);
    if (!pointerBytes) return null;
    const pointer = pointerBytes.readUInt32BE(0);
    /* static data loaded with the code: a pointer outside it is a wrong address, not a missing value */
    if (pointer < DATA_RAM_START || pointer >= DATA_RAM_END) throw new Error(`map ${index}'s record pointer is 0x${pointer.toString(16)}, outside the game's data`);
    const record = memory.read(BigInt(pointer), MAP_RECORD.size);
    if (!record) return null;
    return {
        index,
        planet: record.readUInt8(MAP_RECORD.planet),
        area: record.readUInt8(MAP_RECORD.area),
        stage: record.readUInt8(MAP_RECORD.stage),
        kind: record.readUInt8(MAP_RECORD.kind),
    };
}

function readRaw(memory: GameMemory): BhRaw | null {
    const block = memory.read(BigInt(A.bombs), A.healthMax - A.bombs + 1);
    const score = memory.read(BigInt(A.scoreTenths), 2);
    const fade = memory.read(BigInt(A.fade), 1);
    const player = memory.read(BigInt(A.playerPosition), PLAYER_BYTES);
    const map = readMap(memory);
    if (!block || !score || !fade || !player || !map) return null;
    const byte = (address: number) => block.readUInt8(address - A.bombs);
    const float = (address: number) => player.readFloatBE(address - A.playerPosition);
    return {
        health: byte(A.health),
        healthMax: byte(A.healthMax),
        bombs: byte(A.bombs),
        fire: byte(A.fire),
        gems: byte(A.gems),
        scoreTenths: score.readUInt16BE(0),
        map,
        fade: fade.readUInt8(0),
        player: { x: float(A.playerPosition), y: float(A.playerPosition + 4), z: float(A.playerPosition + 8), yaw: float(A.playerYaw) },
    };
}

export const bhSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'map_2d', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NBDE.0', { region: 'bomberman-hero-us (TAS-found addresses, 8700S)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? bhState(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};
