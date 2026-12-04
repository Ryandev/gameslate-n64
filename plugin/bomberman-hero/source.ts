import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { ADDRESSES as A } from './addresses.js';

/*
 * Bomberman Hero, US (ROM header NBDE, version 0). Addresses from a TAS replay, each with its
 * evidence (addresses.ts). A first cut: health, bombs, fire, gems and score as the HUD shows them.
 * The stage and the title aren't read yet (README, Known Gaps), so every poll reads as play.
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

/** What one poll reads. */
export interface BhRaw {
    health: number;
    healthMax: number;
    bombs: number;
    fire: number;
    gems: number;
    scoreTenths: number;
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function bhState(raw: BhRaw, asOf: number): GameState {
    if (raw.healthMax < BAR_START || raw.health > raw.healthMax)
        throw new Error(`health ${raw.health} of ${raw.healthMax} isn't a health bar`);
    if (raw.bombs + HUD_BASE > LEVEL_MAX || raw.fire + HUD_BASE > LEVEL_MAX)
        throw new Error(`bombs ${raw.bombs} and fire ${raw.fire} are past the HUD's ${LEVEL_MAX}`);
    if (raw.scoreTenths * SCORE_UNIT > SCORE_MAX)
        throw new Error(`score ${raw.scoreTenths * SCORE_UNIT} is past the HUD's five digits`);
    return {
        phase: 'in_stage',
        provenance: { source: 'ram', asOf },
        locationId: 'playing',
        position: null,
        inventory: [],
        objectives: {},
        flags: {},
        counters: {
            health: raw.health,
            healthMax: raw.healthMax,
            bombs: raw.bombs + HUD_BASE,
            fire: raw.fire + HUD_BASE,
            gems: raw.gems,
            score: raw.scoreTenths * SCORE_UNIT,
        },
    };
}

function readRaw(memory: GameMemory): BhRaw | null {
    const block = memory.read(BigInt(A.bombs), A.healthMax - A.bombs + 1);
    const score = memory.read(BigInt(A.scoreTenths), 2);
    if (!block || !score) return null;
    const byte = (address: number) => block.readUInt8(address - A.bombs);
    return {
        health: byte(A.health),
        healthMax: byte(A.healthMax),
        bombs: byte(A.bombs),
        fire: byte(A.fire),
        gems: byte(A.gems),
        scoreTenths: score.readUInt16BE(0),
    };
}

export const bhSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['stats', 'chat_chips'],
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
