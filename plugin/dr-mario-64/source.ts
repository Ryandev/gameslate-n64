import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';

/*
 * Dr. Mario 64, US (ROM header NN6E, version 0). The AngheloAlf/drmario64 decomp builds this ROM
 * (md5 1a793636…); every address, offset and constant comes from tools/dm64-addresses.json through
 * `gameslate-plugin addresses` (probe compiled as C89, sizes checked against the decomp's). The
 * attract demo plays as MAIN_GAME with evs_gamesel set to a demo, so it reads as the title.
 */

export const GAME_ID = 'dr-mario-64';

const P = 'struct_game_state_data';

/** evs_gamesel: who's playing (GSL_*); the demos come after GSL_VSCPU */
export const PLAYER_MODES = ['1-player', '2-player', '4-player', 'vs-com'] as const;
/** evs_gamemode: the rules (GMD_*) */
export const RULES = ['classic', 'flash', 'marathon', 'score-attack'] as const;
/** cap_def_speed: the speed menu's cursor */
export const SPEEDS = { '0': 'Low', '1': 'Med', '2': 'Hi' } as const;

/** Another bottle in a VS game: game_state_data[1..evs_playcnt-1]. */
export interface Dm64Rival {
    viruses: number;
    level: number;
    /** player_type: PLAYERTYPE_0 a person, PLAYERTYPE_1 the computer (main1x.c's main12) */
    playerType: number;
    cnd: number;
}

/** What one poll reads. */
export interface Dm64Raw {
    mainNo: number;
    gamesel: number;
    gamemode: number;
    /** evs_story_flg: story mode, which plays as VS COM (and its last stage as 4-player) */
    storyFlg: number;
    /** game_state_data[0] */
    score: number;
    mode: number;
    viruses: number;
    level: number;
    speed: number;
    gameOver: number;
    /** cnd_static: dm_cnd_win / dm_cnd_lose once player 1's bottle is decided, in every mode */
    cnd: number;
    /** evs_playcnt: the bottles in play, 1, 2 or 4 (GameSize_231, or story's own) */
    playCount: number;
    rivals: Dm64Rival[];
}

const PLAY_COUNTS = [1, 2, 4];

/** The other bottles' ids, players 2-4; pack.ts names their counters from these. */
export const RIVALS = ['p2', 'p3', 'p4'] as const;

export type Outcome = 'playing' | 'cleared' | 'out' | 'draw';

/*
 * cnd_static, decided or not. These are every value dm_game_main.c and main_menu.c set it to:
 * VS and 1P end on win/lose/game_over, Score Attack (GMD_TIME_ATTACK) on clear_*, gover_* and
 * retire_* (dm_game_main.c 4733-4760), a 2P tie on draw. Anything else isn't a bottle's state.
 */
const OUTCOMES: ReadonlyMap<number, Outcome> = new Map([
    [C.dm_cnd_null, 'playing'],
    [C.dm_cnd_wait, 'playing'],
    [C.dm_cnd_pause, 'playing'],
    [C.dm_cnd_win, 'cleared'],
    [C.dm_cnd_clear_wait, 'cleared'],
    [C.dm_cnd_clear_result, 'cleared'],
    [C.dm_cnd_lose, 'out'],
    [C.dm_cnd_game_over, 'out'],
    [C.dm_cnd_gover_wait, 'out'],
    [C.dm_cnd_gover_result, 'out'],
    [C.dm_cnd_retire_wait, 'out'],
    [C.dm_cnd_retire_result, 'out'],
    [C.dm_cnd_draw, 'draw'],
]);

export function outcomeOf(cnd: number, player: number): Outcome {
    const outcome = OUTCOMES.get(cnd);
    if (!outcome) throw new Error(`Dr. Mario 64: player ${player}'s cnd_static ${cnd}`);
    return outcome;
}

const outcomeFlags = (prefix: string, outcome: Outcome) => ({
    [`${prefix}Cleared`]: outcome === 'cleared',
    [`${prefix}Out`]: outcome === 'out',
    [`${prefix}Draw`]: outcome === 'draw',
});

/* players 2-4: viruses left, virus level, whether each is the computer, and how its bottle ended */
function rivalsOf(raw: Dm64Raw): { counters: Record<string, number>; flags: Record<string, boolean> } {
    if (!PLAY_COUNTS.includes(raw.playCount)) throw new Error(`Dr. Mario 64: evs_playcnt ${raw.playCount}`);
    if (raw.rivals.length !== raw.playCount - 1)
        throw new Error(`Dr. Mario 64: ${raw.rivals.length} rivals read for ${raw.playCount} bottles`);
    const counters: Record<string, number> = {};
    let flags: Record<string, boolean> = {};
    raw.rivals.forEach((r, i) => {
        const p = RIVALS[i];
        if (!p) throw new Error(`Dr. Mario 64: a rival past player 4`);
        if (r.playerType !== C.PLAYERTYPE_0 && r.playerType !== C.PLAYERTYPE_1)
            throw new Error(`Dr. Mario 64: player ${i + 2}'s player_type ${r.playerType}`);
        counters[`${p}Viruses`] = r.viruses;
        counters[`${p}Level`] = r.level;
        flags = { ...flags, [`${p}Com`]: r.playerType === C.PLAYERTYPE_1, ...outcomeFlags(p, outcomeOf(r.cnd, i + 2)) };
    });
    return { counters, flags };
}

const isDemo = (gamesel: number) => gamesel >= C.GSL_1DEMO && gamesel <= C.GSL_4DEMO;

function phaseOf(raw: Dm64Raw): GameState['phase'] {
    if (raw.mainNo === C.MAIN_GAME) {
        if (isDemo(raw.gamesel)) return 'title';
        if (raw.mode === C.dm_mode_pause || raw.mode === C.dm_mode_pause_retry) return 'paused';
        return 'in_stage';
    }
    if (raw.mainNo === C.MAIN_MENU) return 'menu';
    /* MAIN_TECHMES is the story ending's last message */
    if (raw.mainNo === C.MAIN_STORY || raw.mainNo === C.MAIN_MANUAL || raw.mainNo === C.MAIN_TECHMES)
        return 'cutscene';
    return 'title';
}

/* player 1 keeps the names it had before the other bottles were read */
const playerOneFlags = (outcome: Outcome) => ({
    stageClear: outcome === 'cleared',
    gameOver: outcome === 'out',
    draw: outcome === 'draw',
});

/** Raw values in, a GameState out (pure: the tests drive it). */
export function dm64State(raw: Dm64Raw, asOf: number): GameState {
    const phase = phaseOf(raw);
    const playing = phase === 'in_stage' || phase === 'paused';
    const rules = RULES[raw.gamemode];
    const rivals = playing ? rivalsOf(raw) : { counters: {}, flags: {} };
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId: !playing
            ? 'menus'
            : raw.storyFlg !== 0
              ? 'story'
              : (PLAYER_MODES[raw.gamesel] ?? `mode-${raw.gamesel}`),
        ...(playing && rules ? { variant: rules } : {}),
        position: null,
        inventory: [],
        objectives: {},
        flags: playing
            ? {
                  ...playerOneFlags(outcomeOf(raw.cnd, 1)),
                  ...rivals.flags,
              }
            : {},
        counters: playing
            ? { score: raw.score, viruses: raw.viruses, level: raw.level, speed: raw.speed, ...rivals.counters }
            : {},
    };
}

const at = (address: number) => BigInt(address);

type MemoryBytes = NonNullable<ReturnType<GameMemory['read']>>;

function readRival(p: MemoryBytes): Dm64Rival {
    return {
        viruses: p.readUInt8(O[`${P}.virus_number`]),
        level: p.readUInt8(O[`${P}.virus_level`]),
        playerType: p.readUInt8(O[`${P}.player_type`]),
        cnd: p.readInt32BE(O[`${P}.cnd_static`]),
    };
}

/* game_state_data[MAX_PLAYERS], one struct per bottle; only the first evs_playcnt are in play */
function readRivals(memory: GameMemory, playCount: number): Dm64Rival[] | null {
    const rivals: Dm64Rival[] = [];
    for (let i = 1; i < Math.min(playCount, C.MAX_PLAYERS); i++) {
        const p = memory.read(at(S.game_state_data + i * SIZES.struct_game_state_data), SIZES.struct_game_state_data);
        if (!p) return null;
        rivals.push(readRival(p));
    }
    return rivals;
}

function readRaw(memory: GameMemory): Dm64Raw | null {
    const main = memory.read(at(S.main_no), 4);
    const gamesel = memory.read(at(S.evs_gamesel), 4);
    const gamemode = memory.read(at(S.evs_gamemode), 4);
    const story = memory.read(at(S.evs_story_flg), 1);
    const playcnt = memory.read(at(S.evs_playcnt), 1);
    const p = memory.read(at(S.game_state_data), SIZES.struct_game_state_data);
    if (!main || !gamesel || !gamemode || !story || !playcnt || !p) return null;
    const playCount = playcnt.readUInt8(0);
    /* outside a game (and in the demos) the other structs aren't in use, so aren't read */
    const inGame = main.readInt32BE(0) === C.MAIN_GAME && !isDemo(gamesel.readInt32BE(0));
    const rivals = inGame ? readRivals(memory, playCount) : [];
    if (!rivals) return null;
    return {
        mainNo: main.readInt32BE(0),
        gamesel: gamesel.readInt32BE(0),
        gamemode: gamemode.readInt32BE(0),
        storyFlg: story.readInt8(0),
        score: p.readUInt32BE(O[`${P}.game_score`]),
        mode: p.readInt32BE(O[`${P}.mode_now`]),
        viruses: p.readUInt8(O[`${P}.virus_number`]),
        level: p.readUInt8(O[`${P}.virus_level`]),
        speed: p.readUInt8(O[`${P}.cap_def_speed`]),
        gameOver: p.readUInt8(O[`${P}.flg_game_over`]),
        cnd: p.readInt32BE(O[`${P}.cnd_static`]),
        playCount,
        rivals,
    };
}

export const dm64Source: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NN6E.0', { region: 'dm64-us (decomp, matching md5)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? dm64State(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};
