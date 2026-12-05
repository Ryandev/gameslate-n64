import type { GameState, Position3D } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { ADDRESSES as A, PLAYER_MODEL as PM } from './addresses.js';
import { locationOf, MAP_MAX } from './places.js';

/*
 * Castlevania: Legacy of Darkness, US (ROM header ND4E, version 0). Addresses from a TAS replay,
 * each with its evidence (addresses.ts): the title and menus, the stage, health, red jewels, and
 * the player's position and facing in the room he is in.
 */

export const GAME_ID = 'castlevania-legacy-of-darkness';

export { locationOf } from './places.js';

/* the health bar is full at 10000 (addresses.ts) */
export const HEALTH_MAX = 10000;

/* addresses.ts `titleScene` holds this from the logo to the player select */
const TITLE_SCENE = 0x2c;

/* a full turn of the model's u16 yaw */
const YAW_TURN = 65536;

/* the map data's vertices are s16, so a coordinate past this is no place in a room */
const COORD_MAX = 32768;

/* RDRAM's guest range, 8 MB as the emulator gives it */
const RAM_START = 0x80000000;
const RAM_END = 0x80800000;

/** The player's model: world position (y up) and the game's yaw (addresses.ts `PLAYER_MODEL`). */
export interface CvlodPlayer {
    x: number;
    y: number;
    z: number;
    yaw: number;
}

/** What one poll reads. */
export interface CvlodRaw {
    titleScene: number;
    /* the map the game is going to (addresses.ts `map`) */
    map: number;
    /* the map the player is in */
    currentMap: number;
    health: number;
    jewels: number;
    /* null while the game has no player model (the pointer is 0) */
    player: CvlodPlayer | null;
}

const hex = (n: number) => `0x${n.toString(16)}`;

/*
 * The player in the room he's in. During a room change (`map` already on the next room while the
 * old one is still drawn) there is no position: the old room's would land on the next room's map.
 * The heading is the game's own yaw in degrees: he faces (cos θ, −sin θ) in x and z.
 */
function positionOf(raw: CvlodRaw): Position3D | null {
    if (raw.currentMap > MAP_MAX) throw new Error(`current map ${hex(raw.currentMap)} is past the last stage`);
    if (raw.player === null || raw.currentMap !== raw.map) return null;
    const { x, y, z, yaw } = raw.player;
    for (const v of [x, y, z])
        if (!Number.isFinite(v) || Math.abs(v) > COORD_MAX) throw new Error(`player coordinate ${v} is outside any room`);
    return { x, y, z, headingDeg: (yaw / YAW_TURN) * 360, roomId: raw.currentMap };
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function cvlodState(raw: CvlodRaw, asOf: number): GameState {
    if (raw.titleScene === TITLE_SCENE)
        return {
            phase: 'title',
            provenance: { source: 'ram', asOf },
            locationId: 'menus',
            position: null,
            inventory: [],
            objectives: {},
            flags: {},
            counters: {},
        };
    if (raw.health > HEALTH_MAX) throw new Error(`health ${raw.health} is over ${HEALTH_MAX}`);
    const locationId = locationOf(raw.map);
    const scene = locationId === 'scene';
    return {
        phase: scene ? 'cutscene' : 'in_stage',
        provenance: { source: 'ram', asOf },
        locationId,
        position: scene ? null : positionOf(raw),
        inventory: [],
        objectives: {},
        flags: {},
        counters: scene ? {} : { health: raw.health, jewels: raw.jewels },
    };
}

/* the player model's fields, or null when the game has none; undefined when a read fails */
function readPlayer(memory: GameMemory): CvlodPlayer | null | undefined {
    const pointer = memory.read(BigInt(A.playerModel), 4)?.readUInt32BE(0);
    if (pointer === undefined) return undefined;
    if (pointer === 0) return null;
    if (pointer < RAM_START || pointer + PM.readBytes > RAM_END) throw new Error(`player model ${hex(pointer)} is outside RAM`);
    const m = memory.read(BigInt(pointer), PM.readBytes);
    if (!m) return undefined;
    return {
        x: m.readFloatBE(PM.position),
        y: m.readFloatBE(PM.position + 4),
        z: m.readFloatBE(PM.position + 8),
        yaw: m.readUInt16BE(PM.yaw),
    };
}

function readRaw(memory: GameMemory): CvlodRaw | null {
    const map = memory.read(BigInt(A.map), 1);
    const currentMap = memory.read(BigInt(A.currentMap), 1);
    const health = memory.read(BigInt(A.health), 2);
    const jewels = memory.read(BigInt(A.jewels), 1);
    const title = memory.read(BigInt(A.titleScene), 1)?.readUInt8(0);
    if (title === undefined) return null;
    /* the title sends no position, so its model (a title prop, or none) isn't read or checked */
    const player = title === TITLE_SCENE ? null : readPlayer(memory);
    if (!map || !currentMap || !health || !jewels || player === undefined) return null;
    return {
        titleScene: title,
        map: map.readUInt8(0),
        currentMap: currentMap.readUInt8(0),
        health: health.readUInt16BE(0),
        jewels: jewels.readUInt8(0),
        player,
    };
}

export const cvlodSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['ND4E.0', { region: 'cvlod-us (TAS-found addresses, 10360S)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? cvlodState(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};
