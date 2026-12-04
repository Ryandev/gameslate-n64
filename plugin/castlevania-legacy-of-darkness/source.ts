import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { ADDRESSES as A } from './addresses.js';
import { MAP_MAX, SCENES, STAGES } from './places.js';

/*
 * Castlevania: Legacy of Darkness, US (ROM header ND4E, version 0). Addresses from a TAS replay,
 * each with its evidence (addresses.ts). A first cut: the title and menus, the stage, health and
 * red jewels.
 */

export const GAME_ID = 'castlevania-legacy-of-darkness';

/* the health bar is full at 10000 (addresses.ts) */
export const HEALTH_MAX = 10000;

/* addresses.ts `titleScene` holds this from the logo to the player select */
const TITLE_SCENE = 0x2c;

/** What one poll reads. */
export interface CvlodRaw {
    titleScene: number;
    map: number;
    health: number;
    jewels: number;
}

const hex = (n: number) => `0x${n.toString(16).padStart(2, '0')}`;

/** The location id for a map id: a named stage, or `area-0x..` for one the run never visited. */
export function locationOf(map: number): string {
    if (map > MAP_MAX) throw new Error(`map id ${hex(map)} is past the last stage (${hex(MAP_MAX)})`);
    if (SCENES.has(map)) return 'scene';
    const stage = STAGES.get(map);
    return stage === undefined ? `area-${hex(map)}` : stageId(stage);
}

export const stageId = (name: string) => name.toLowerCase().replace(/[^a-z]+/g, '-').replace(/-$/, '');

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
        position: null,
        inventory: [],
        objectives: {},
        flags: {},
        counters: scene ? {} : { health: raw.health, jewels: raw.jewels },
    };
}

function readRaw(memory: GameMemory): CvlodRaw | null {
    const map = memory.read(BigInt(A.map), 1);
    const health = memory.read(BigInt(A.health), 2);
    const jewels = memory.read(BigInt(A.jewels), 1);
    const title = memory.read(BigInt(A.titleScene), 1);
    if (!map || !health || !jewels || !title) return null;
    return { titleScene: title.readUInt8(0), map: map.readUInt8(0), health: health.readUInt16BE(0), jewels: jewels.readUInt8(0) };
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
