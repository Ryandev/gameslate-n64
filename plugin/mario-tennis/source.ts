import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { ADDRESSES as A, RAM_ANCHOR } from './addresses.js';

/*
 * Mario Tennis, US (ROM header NM8E, version 0). Addresses from TAS replays, each with its evidence
 * (addresses.ts). A first cut: the player's match (points, games, sets, aces, who plays whom), told
 * apart from the attract demos, the menus and loading.
 */

export const GAME_ID = 'mario-tennis';

/* `onCourt`'s values (addresses.ts) */
const ON_COURT = 3;
const OFF_COURT = 5;
/* 0 between scenes; 6 the black screen before a match or demo loads (watch run, frames 1246 and 9573) */
const BETWEEN: readonly number[] = [0, 6];

/* the points index's calls: 0 love, 1 fifteen, 2 thirty, 3 forty; past that isn't read (README) */
const CALLS = [0, 15, 30, 40] as const;
/* games each at which a set goes to a tiebreak, which counts points 1, 2, 3: never seen, so the
 * points index isn't called there */
const TIEBREAK_GAMES = 6;

/** What one poll reads. */
export interface MtRaw {
    playerMatch: number;
    onCourt: number;
    p1Points: number;
    p2Points: number;
    p1Games: number;
    p2Games: number;
    p1Sets: number;
    p2Sets: number;
    p1Aces: number;
    p2Aces: number;
    p1Character: number;
    p2Character: number;
}

const base = (asOf: number): Omit<GameState, 'phase' | 'locationId'> => ({
    provenance: { source: 'ram', asOf },
    position: null,
    inventory: [],
    objectives: {},
    flags: {},
});

/*
 * Each side's points as the umpire calls them, or, past forty or in a tiebreak (neither seen, so
 * neither read), the raw index as `pNPointsUnread`: the panel shows the called points as not
 * tracked, and the AI is told the raw value.
 */
function pointCounters(raw: MtRaw): Record<string, number> {
    const tiebreak = raw.p1Games >= TIEBREAK_GAMES && raw.p2Games >= TIEBREAK_GAMES;
    const counters: Record<string, number> = {};
    for (const [side, index] of [
        ['p1', raw.p1Points],
        ['p2', raw.p2Points],
    ] as const) {
        const called = tiebreak ? undefined : CALLS[index];
        if (called === undefined) counters[`${side}PointsUnread`] = index;
        else counters[`${side}Points`] = called;
    }
    return counters;
}

function matchCounters(raw: MtRaw): Record<string, number> {
    return {
        ...pointCounters(raw),
        p1Games: raw.p1Games,
        p2Games: raw.p2Games,
        p1Sets: raw.p1Sets,
        p2Sets: raw.p2Sets,
        p1Aces: raw.p1Aces,
        p2Aces: raw.p2Aces,
        p1Character: raw.p1Character,
        p2Character: raw.p2Character,
    };
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function mtState(raw: MtRaw, asOf: number): GameState {
    if (raw.playerMatch !== 0 && raw.playerMatch !== 1)
        throw new Error(`the player-match byte is ${raw.playerMatch}, not 0 or 1`);
    /* between scenes, whichever way the player-match byte reads: it turns 1 at frame 1241 of the
     * watch run, while the court byte is still 0 */
    if (BETWEEN.includes(raw.onCourt)) return { ...base(asOf), phase: 'loading', locationId: 'loading' };
    if (raw.playerMatch === 1) {
        /* the walk-on before the first serve (frames 1405-1428): the court is drawn, play hasn't started */
        if (raw.onCourt === OFF_COURT) return { ...base(asOf), phase: 'cutscene', locationId: 'match' };
        if (raw.onCourt !== ON_COURT)
            throw new Error(`the player's match is on, but the court byte is ${raw.onCourt}, not ${ON_COURT}`);
        return { ...base(asOf), phase: 'in_stage', locationId: 'match', counters: matchCounters(raw) };
    }
    if (raw.onCourt === ON_COURT) return { ...base(asOf), phase: 'title', locationId: 'demo' };
    if (raw.onCourt === OFF_COURT) return { ...base(asOf), phase: 'menu', locationId: 'menus' };
    throw new Error(`the court byte is ${raw.onCourt}, not one the replays showed`);
}

/* the score block, P1 points (0x8015344A) to P2 aces (0x80153457) */
const SCORE_BYTES = A.p2Aces + 2 - A.p1Points;

function readRaw(memory: GameMemory): MtRaw | null {
    const flags = memory.read(BigInt(A.playerMatch), 1);
    const onCourt = memory.read(BigInt(A.onCourt), 1);
    const score = memory.read(BigInt(A.p1Points), SCORE_BYTES);
    const characters = memory.read(BigInt(A.p1Character), A.p2Character - A.p1Character + 1);
    if (!flags || !onCourt || !score || !characters) return null;
    const u8 = (address: number) => score.readUInt8(address - A.p1Points);
    const u16 = (address: number) => score.readUInt16BE(address - A.p1Points);
    return {
        playerMatch: flags.readUInt8(0),
        onCourt: onCourt.readUInt8(0),
        p1Points: u8(A.p1Points),
        p2Points: u8(A.p2Points),
        p1Games: u8(A.p1Games),
        p2Games: u8(A.p2Games),
        p1Sets: u8(A.p1Sets),
        p2Sets: u8(A.p2Sets),
        p1Aces: u16(A.p1Aces),
        p2Aces: u16(A.p2Aces),
        p1Character: characters.readUInt8(0),
        p2Character: characters.readUInt8(A.p2Character - A.p1Character),
    };
}

export const mtSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NM8E.0', { region: 'mario-tennis-us (TAS-found addresses)', ramAnchor: RAM_ANCHOR }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? mtState(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};
