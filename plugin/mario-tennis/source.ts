import type { GameState, NpcActor, PlacedActor, Position3D } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { ADDRESSES as A, CONSTANTS as C, RAM_ANCHOR } from './addresses.js';
import { characterName } from './characters.js';
import { SURROUNDS } from './court.js';
import type { OnCourtPlace } from './places.js';

/*
 * Mario Tennis, US (ROM header NM8E, version 0). Addresses from TAS replays, each with its evidence
 * (addresses.ts). A first cut: the player's match (points, games, sets, aces, who plays whom), told
 * apart from the attract demos, the menus and loading; and, on court, where the players and the ball are.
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

/* the places with the court on (places.ts), where the players are placed */
const MATCH: OnCourtPlace = 'match';
const DEMO: OnCourtPlace = 'demo';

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
    /** P3 and P4 (doubles partners of P1 and P2); 0 in singles */
    p3Character: number;
    p4Character: number;
    /** the players and the ball, read only while a match or demo is on court */
    court: MtCourt | null;
}

/** One body on court, in the game's units (court.ts): x across, y up, z along (+z the near end). */
export interface MtBody {
    x: number;
    y: number;
    z: number;
}

/** A player on court: where, and the way they face (radians, addresses.ts). */
export interface MtPlayer extends MtBody {
    heading: number;
}

/** What the court holds: P1, P2 (and P3, P4 in doubles), in the game's order, and the ball. */
export interface MtCourt {
    players: MtPlayer[];
    /** the replay byte: 1 while the last point is replayed */
    replay: number;
    /** the ball-in-play byte: 1 from the serve's toss until the point is decided */
    ballInPlay: number;
    ball: MtBody;
}

const base = (asOf: number): Omit<GameState, 'phase' | 'locationId'> => ({
    provenance: { source: 'ram', asOf },
    position: null,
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

/*
 * In doubles only the four characters: the score bytes were only checked in singles (the TAS match),
 * so a doubles match's points, games, sets and aces are left out and show as not tracked.
 */
function matchCounters(raw: MtRaw): Record<string, number> {
    const characters = { p1Character: raw.p1Character, p2Character: raw.p2Character };
    if (raw.court?.players.length === C.DOUBLES)
        return { ...characters, p3Character: raw.p3Character, p4Character: raw.p4Character };
    return {
        ...pointCounters(raw),
        p1Games: raw.p1Games,
        p2Games: raw.p2Games,
        p1Sets: raw.p1Sets,
        p2Sets: raw.p2Sets,
        p1Aces: raw.p1Aces,
        p2Aces: raw.p2Aces,
        ...characters,
    };
}

function inSurrounds(what: string, body: MtBody, maxY: number): void {
    const inside =
        Math.abs(body.x) <= SURROUNDS.halfWidth && Math.abs(body.z) <= SURROUNDS.halfLength && body.y >= 0 && body.y <= maxY;
    if (!inside) throw new Error(`${what} is at (${body.x}, ${body.y}, ${body.z}), outside the court's surrounds`);
}

/* a byte the replays only showed as 0 or 1, as a boolean */
function flag(name: string, value: number): boolean {
    if (value !== 0 && value !== 1) throw new Error(`the ${name} byte is ${value}, not 0 or 1`);
    return value === 1;
}

const RADIANS_TO_DEGREES = 180 / Math.PI;
/* the heading is an f32, and 2π rounded to one is a little over the f64 2π */
const FULL_TURN_F32 = Math.fround(C.FULL_TURN);

/*
 * P1 as the position (the person's player in their match, a CPU in a demo), P2 and P4 (the other
 * side) as enemies, P3 (P1's doubles partner) and the ball, while it's in play, as npcs (the sdk has
 * no kind for an object: the ball rides in npcs until the core's docs/refactor-survey.md item 8
 * gives it one). The sides
 * change ends with the games, so labels name the player, not the end. Nothing is placed during a
 * replay: the structs then hold the replayed point (addresses.ts).
 */
function courtActors(raw: MtRaw): Pick<GameState, 'position' | 'enemies' | 'npcs'> {
    const { court } = raw;
    if (!court) throw new Error("the court is on, but the players' positions weren't read");
    if (flag('replay', court.replay)) return { position: null };
    const inPlay = flag('ball-in-play', court.ballInPlay);
    const characters = [raw.p1Character, raw.p2Character, raw.p3Character, raw.p4Character] as const;
    const actors = court.players.map((p, i): PlacedActor => {
        inSurrounds(`P${i + 1}`, p, SURROUNDS.playerMaxY);
        if (!(p.heading >= 0 && p.heading <= FULL_TURN_F32)) throw new Error(`P${i + 1} faces ${p.heading} radians, not 0 to 2π`);
        const character = characters[i];
        if (character === undefined) throw new Error(`P${i + 1} has no character byte`);
        return { id: `p${i + 1}`, label: `${characterName(character)} (P${i + 1})`, x: p.x, y: p.y, z: p.z, headingDeg: p.heading * RADIANS_TO_DEGREES };
    });
    const [, ...others] = actors;
    const p1 = court.players[0];
    if (!p1) throw new Error('the court has no players');
    if (inPlay) inSurrounds('the ball', court.ball, SURROUNDS.ballMaxY);
    const ball: NpcActor[] = inPlay ? [{ id: 'ball', label: 'Ball', ...court.ball }] : [];
    const position: Position3D = { x: p1.x, y: p1.y, z: p1.z, headingDeg: p1.heading * RADIANS_TO_DEGREES };
    return {
        position,
        enemies: others.filter(a => a.id !== 'p3'),
        npcs: [...others.filter(a => a.id === 'p3'), ...ball],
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
        if (raw.onCourt === OFF_COURT) return { ...base(asOf), phase: 'cutscene', locationId: MATCH };
        if (raw.onCourt !== ON_COURT)
            throw new Error(`the player's match is on, but the court byte is ${raw.onCourt}, not ${ON_COURT}`);
        return { ...base(asOf), phase: 'in_stage', locationId: MATCH, counters: matchCounters(raw), ...courtActors(raw) };
    }
    if (raw.onCourt === ON_COURT) return { ...base(asOf), phase: 'title', locationId: DEMO, ...courtActors(raw) };
    if (raw.onCourt === OFF_COURT) return { ...base(asOf), phase: 'menu', locationId: 'menus' };
    throw new Error(`the court byte is ${raw.onCourt}, not one the replays showed`);
}

/* the score block, P1 points (0x8015344A) to P2 aces (0x80153457) */
const SCORE_BYTES = A.p2Aces + 2 - A.p1Points;

/* the players' and the ball's places, while the court is on; null when memory can't be read */
function readCourt(memory: GameMemory): MtCourt | null {
    const count = memory.read(BigInt(A.playerCount), 4)?.readUInt32BE(0);
    if (count === undefined) return null;
    if (count !== C.SINGLES && count !== C.DOUBLES) throw new Error(`the court has ${count} players, not ${C.SINGLES} or ${C.DOUBLES}`);
    const players: MtPlayer[] = [];
    for (let i = 0; i < count; i++) {
        const p = memory.read(BigInt(A.players + i * C.PLAYER_STRIDE), C.PLAYER_READ_BYTES);
        if (!p) return null;
        players.push({ x: p.readFloatBE(C.PLAYER_X), y: p.readFloatBE(C.PLAYER_Y), z: p.readFloatBE(C.PLAYER_Z), heading: p.readFloatBE(C.PLAYER_HEADING) });
    }
    /* the ball's place follows the players' in the shadow list */
    const ball = memory.read(BigInt(A.shadowList + count * C.SHADOW_STRIDE), C.SHADOW_STRIDE);
    const replay = memory.read(BigInt(A.replay), 4);
    const ballInPlay = memory.read(BigInt(A.ballInPlay), 1);
    if (!ball || !replay || !ballInPlay) return null;
    return {
        players,
        replay: replay.readUInt32BE(0),
        ballInPlay: ballInPlay.readUInt8(0),
        ball: { x: ball.readFloatBE(0), y: ball.readFloatBE(4), z: ball.readFloatBE(8) },
    };
}

function readRaw(memory: GameMemory): MtRaw | null {
    const flags = memory.read(BigInt(A.playerMatch), 1);
    const onCourt = memory.read(BigInt(A.onCourt), 1);
    const score = memory.read(BigInt(A.p1Points), SCORE_BYTES);
    const characters = memory.read(BigInt(A.p1Character), A.p4Character - A.p1Character + 1);
    if (!flags || !onCourt || !score || !characters) return null;
    const courtOn = onCourt.readUInt8(0) === ON_COURT;
    const court = courtOn ? readCourt(memory) : null;
    if (courtOn && !court) return null;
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
        p3Character: characters.readUInt8(A.p3Character - A.p1Character),
        p4Character: characters.readUInt8(A.p4Character - A.p1Character),
        court,
    };
}

export const mtSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['stats', 'chat_chips', 'map_2d'],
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
