import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { ADDRESSES as A, LEVELS_OPEN_BYTES } from './addresses.js';
import { LEVELS, levelId } from './levels.js';

/*
 * Space Station Silicon Valley, US (ROM header NSVE, version 0). Addresses from a TAS replay, each
 * with its evidence (addresses.ts). A first cut: the level, the score and how many levels are
 * open.
 */

export const GAME_ID = 'space-station-silicon-valley';

/* the `level` byte's values outside play that the replay showed (addresses.ts) */
const BANK_SELECT = 0x00;
const INTRO = 0x24;

/** What one poll reads. */
export interface SsvRaw {
    level: number;
    score: number;
    levelsOpen: number[];
}

const base = (asOf: number): Omit<GameState, 'phase' | 'locationId'> => ({
    provenance: { source: 'ram', asOf },
    position: null,
    inventory: [],
    objectives: {},
    flags: {},
    counters: {},
});

function openCount(bytes: readonly number[]): number {
    const bad = bytes.findIndex(b => b !== 0 && b !== 1);
    if (bad >= 0) throw new Error(`level-open byte ${bad} is ${bytes[bad]}, not 0 or 1`);
    return bytes.filter(b => b === 1).length;
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function ssvState(raw: SsvRaw, asOf: number): GameState {
    if (raw.levelsOpen.length !== LEVELS_OPEN_BYTES)
        throw new Error(`${raw.levelsOpen.length} level-open bytes, not ${LEVELS_OPEN_BYTES}`);
    const levelsOpen = openCount(raw.levelsOpen);
    if (raw.level === INTRO) return { ...base(asOf), phase: 'title', locationId: 'intro' };
    if (raw.level === BANK_SELECT) return { ...base(asOf), phase: 'menu', locationId: 'bank-select' };
    if (!LEVELS.has(raw.level)) throw new Error(`level byte 0x${raw.level.toString(16)} isn't a level`);
    return {
        ...base(asOf),
        phase: 'in_stage',
        locationId: levelId(raw.level),
        counters: { score: raw.score, levelsOpen },
    };
}

function readRaw(memory: GameMemory): SsvRaw | null {
    const level = memory.read(BigInt(A.level), 1);
    const score = memory.read(BigInt(A.score), 4);
    const open = memory.read(BigInt(A.levelsOpen), LEVELS_OPEN_BYTES);
    if (!level || !score || !open) return null;
    const levelsOpen = Array.from({ length: LEVELS_OPEN_BYTES }, (_, i) => open.readUInt8(i));
    return { level: level.readUInt8(0), score: score.readUInt32BE(0), levelsOpen };
}

export const ssvSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NSVE.0', { region: 'sssv-us (TAS-checked addresses, 4012M)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? ssvState(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};
