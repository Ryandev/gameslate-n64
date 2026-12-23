import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { actorReader, conkerActors, type ActorReader, type ConkerActorSlot } from './actors.js';
import { OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { getLevel } from './levels.js';
import {
    fileProgress,
    hudCash,
    needsRaceScale,
    readCutsceneCashOffset,
    readRaceCashScale,
    readSaveSlot,
    readSeenText,
    readTaskBits,
    type RaceCashScale,
} from './progress.js';

/*
 * Conker's Bad Fur Day, US (ROM header NFUE, version 0). The sholdee/conker-decomp decompilation
 * builds this ROM byte for byte (sha1 4cbadd3c…); addresses, offsets, sizes and the level ids come
 * from tools/conker-addresses.json through `gameslate-plugin addresses`. The other actors come from
 * movement_obj (actors.ts), read only while Conker is placed in a level; the save's progress and the
 * HUD's cash adjustments from the task bits (progress.ts).
 */

export const GAME_ID = 'conkers-bad-fur-day';
/*
 * gFrontEndState is the front end's mode (gFrontEndStateHandlers, frontend.c): 0 is play (its
 * handler is the pause menu's), 8 and 9 the credits, 11 the startup scene; the rest are menu
 * screens: the demo (2), the menu pages (3), the end screen (4), a mode's intro (5), results (6), a
 * fade (7) and the unnamed 1 and 10.
 */
const FRONT_END_PLAY = 0;
const FRONT_END_CREDITS: ReadonlySet<number> = new Set([8, 9]);
const FRONT_END_STARTUP = 11;
/* gLevelChangeRequest 5 is boot's (boot_runGame); every later request is 1..4 */
const BOOT_REQUEST = 5;
/* gCutsceneStates[0] 1: a cutscene is playing in this level (ZONE_QUERY_CUTSCENE_PLAYING) */
const CUTSCENE_PLAYING = 1;
const BINARY_ANGLE_TURN = 65536;

/** What one poll reads. */
export interface ConkerRaw {
    /** gMatchState.playerMask: 0 until boot's first game_startMatch, and while a level change
     * clears the match (player_clearMatch) before starting the next */
    playerMask: number;
    level: number;
    /** gLevelChangeRequest: non-zero from a request until game_loadLevel has run */
    levelChange: number;
    frontEndState: number;
    cutsceneState: number;
    paused: boolean;
    /** gIsMultiplayer: the HUD draws the multiplayer overlay instead of Conker's */
    multiplayer: boolean;
    /** P1's stats (gMatchState.players[0]) */
    lives: number;
    score: number;
    /** P1's actor (movement_obj[0]) */
    energy: number;
    position: { x: number; y: number; z: number };
    /** Actor.langle, the facing angle: a binary angle, 65536 to the turn */
    facing: number;
    /** gCurrentSaveSlot: the save slot played, -1 for none */
    saveSlot: number;
    /** gTaskDoneBits' 0x1B bytes, read in play after the first match; null elsewhere */
    taskBits: readonly number[] | null;
    /** gSeenTextBits' 9 bytes: the save's too, one of them lists the last scene (chapters.ts) */
    seenText: readonly number[];
    /** gCutsceneCashOffset: what a playing cutscene takes off the HUD's cash, -1 for nothing */
    cutsceneCashOffset: number;
    /** task 0x83's money scale, read only while the HUD uses it (progress.ts); null otherwise */
    raceCashScale: RaceCashScale | null;
    /** movement_obj's used slots, read only while Conker is placed; null elsewhere, or when every
     * sample of the poll held an impossible value (actors unknown) */
    actors: readonly ConkerActorSlot[] | null;
}

/** what a poll reads first: where the game is, and Conker */
type RawCore = Omit<ConkerRaw, 'actors' | 'saveSlot' | 'taskBits' | 'seenText' | 'cutsceneCashOffset' | 'raceCashScale'>;

/* the HUD draws at most 99 */
const MOST_SHOWN = 99;
/** the tails the US single-player HUD shows: the stored lives less the one in use
 * (hud_drawSinglePlayerHud); the multiplayer overlay draws the lives as stored (playeroverlay) */
const tailsShown = (lives: number, multiplayer: boolean): number =>
    Math.min(multiplayer || lives === 0 ? lives : lives - 1, MOST_SHOWN);

type Mode = 'play' | 'menu' | 'credits' | 'startup';

/** what the front end is doing; throws past its 12 modes, as the read is wrong */
function modeOf(frontEndState: number): Mode {
    if (frontEndState === FRONT_END_PLAY) return 'play';
    if (FRONT_END_CREDITS.has(frontEndState)) return 'credits';
    if (frontEndState === FRONT_END_STARTUP) return 'startup';
    if (frontEndState < FRONT_END_STARTUP) return 'menu';
    throw new Error(`Conker gFrontEndState ${frontEndState} is past gFrontEndStateHandlers`);
}

function phaseOf(raw: RawCore, mode: Mode, kind: ReturnType<typeof getLevel>['kind']): GameState['phase'] {
    if (raw.levelChange !== 0) return 'loading';
    /* the startup scene plays in the cutscene level (save_initMenu) */
    if (mode === 'startup') return 'title';
    if (mode === 'credits' || kind === 'cutscene') return 'cutscene';
    if (mode === 'menu' || kind === 'frontend') return 'menu';
    if (raw.cutsceneState === CUTSCENE_PLAYING) return 'cutscene';
    return raw.paused ? 'paused' : 'in_stage';
}

/** Before boot's first match starts, and while a level change has cleared it: no state. */
const beforeMatch = (raw: RawCore) => raw.playerMask === 0 && (raw.levelChange === 0 || raw.levelChange === BOOT_REQUEST);

/** Whether Conker is placed in a level: where his position, his counts and the other actors are live. */
function placedIn(raw: RawCore): boolean {
    const lvl = getLevel(raw.level);
    const mode = modeOf(raw.frontEndState);
    const phase = phaseOf(raw, mode, lvl.kind);
    return mode === 'play' && phase !== 'loading' && (lvl.kind === 'play' || lvl.kind === 'multiplayer' || lvl.kind === 'test');
}

/** Whether a poll reads the other actors: in a match, with Conker placed. */
const readsActors = (raw: RawCore): boolean => !beforeMatch(raw) && placedIn(raw);

/** Raw values in, a GameState out (pure: the tests drive it); null before the first match starts. */
export function conkerState(raw: ConkerRaw, asOf: number): GameState | null {
    if (beforeMatch(raw)) return null;
    const lvl = getLevel(raw.level);
    const mode = modeOf(raw.frontEndState);
    const phase = phaseOf(raw, mode, lvl.kind);
    const placed = placedIn(raw);
    const locationId = locationOf(mode, lvl);
    /* the save's progress wherever a file is played, loads and cutscenes included */
    const progress = mode === 'play' && raw.taskBits ? fileProgress(raw.saveSlot, { tasks: raw.taskBits, seenText: raw.seenText }) : null;
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId,
        ...(raw.multiplayer ? { variant: 'multiplayer' } : {}),
        position: placed ? { ...raw.position, headingDeg: (raw.facing * 360) / BINARY_ANGLE_TURN } : null,
        ...(placed && raw.actors ? conkerActors(raw.actors) : {}),
        objectives: {},
        flags: {},
        ...(progress?.flagSets ? { flagSets: progress.flagSets } : {}),
        counters: {
            ...(placed ? placedCounters(raw) : {}),
            ...progress?.counters,
        },
    };
}

function placedCounters(raw: ConkerRaw): Record<string, number> {
    const counts = { health: raw.energy, tails: tailsShown(raw.lives, raw.multiplayer) };
    /* in multiplayer the score is kills and points, not cash */
    if (raw.multiplayer) return counts;
    if (!raw.taskBits) throw new Error('Conker is placed but the task bits, which the HUD reads, were not');
    const cash = hudCash(raw.score, raw.taskBits, raw.raceCashScale, raw.cutsceneState, raw.cutsceneCashOffset);
    /* the HUD draws no cash at 0 or below: none is sent, as in multiplayer */
    return cash === null ? counts : { ...counts, cash };
}

function locationOf(mode: Mode, lvl: ReturnType<typeof getLevel>): string {
    if (mode === 'credits' || lvl.kind === 'cutscene') return 'cutscene';
    if (mode !== 'play' || lvl.kind === 'frontend') return 'menus';
    return lvl.slug;
}

const at = (address: number) => BigInt(address);
const P1_STATS = S.gMatchState + O['MatchState.players'];

function readRaw(memory: GameMemory, actors: ActorReader): ConkerRaw | null {
    const match = memory.read(at(S.gMatchState), SIZES.MatchState);
    const lvl = memory.read(at(S.level), 4);
    const change = memory.read(at(S.gLevelChangeRequest), 1);
    const frontEnd = memory.read(at(S.gFrontEndState), 1);
    const cutscene = memory.read(at(S.gCutsceneStates), 1);
    const paused = memory.read(at(S.gPaused), 1);
    const multiplayer = memory.read(at(S.gIsMultiplayer), 1);
    const actor = memory.read(at(S.movement_obj), SIZES.Actor);
    if (!match || !lvl || !change || !frontEnd || !cutscene || !paused || !multiplayer || !actor) return null;
    const stats = P1_STATS - S.gMatchState;
    const raw = {
        playerMask: match.readUInt16BE(O['MatchState.playerMask']),
        level: lvl.readInt32BE(0),
        levelChange: change.readUInt8(0),
        frontEndState: frontEnd.readUInt8(0),
        cutsceneState: cutscene.readUInt8(0),
        paused: paused.readUInt8(0) !== 0,
        multiplayer: multiplayer.readUInt8(0) !== 0,
        lives: match.readInt8(stats + O['PlayerStats.lives']),
        score: match.readInt32BE(stats + O['PlayerStats.score']),
        energy: actor.readUInt8(O['Actor.energy']),
        position: {
            x: actor.readFloatBE(O['Actor.xpos']),
            y: actor.readFloatBE(O['Actor.ypos']),
            z: actor.readFloatBE(O['Actor.zpos']),
        },
        facing: actor.readUInt16BE(O['Actor.langle']),
    };
    const taskBits = !beforeMatch(raw) && modeOf(raw.frontEndState) === 'play' ? readTaskBits(memory) : null;
    const progress = {
        ...raw,
        saveSlot: readSaveSlot(memory),
        taskBits,
        seenText: readSeenText(memory),
        cutsceneCashOffset: readCutsceneCashOffset(memory),
        raceCashScale: taskBits && needsRaceScale(taskBits) ? readRaceCashScale(memory) : null,
    };
    /* movement_obj is 21 KB: read it only where the state reports actors */
    if (readsActors(raw)) return { ...progress, actors: actors.read() };
    actors.skip();
    return { ...progress, actors: null };
}

export const conkerSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'stats', 'chat_chips', 'map_2d'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NFUE.0', { region: 'conker-us (decomp, matching sha1)' }]]),
    executableHints: [],
    createSession: memory => {
        const actors = actorReader(memory);
        return {
            poll: () => {
                const raw = readRaw(memory, actors);
                return raw ? conkerState(raw, Date.now()) : null;
            },
            close: () => undefined,
        };
    },
};
