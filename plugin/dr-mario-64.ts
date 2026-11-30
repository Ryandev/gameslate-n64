import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './dm64-addresses.js';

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

/** Raw values in, a GameState out (pure: the tests drive it). */
export function dm64State(raw: Dm64Raw, asOf: number): GameState {
    const phase = phaseOf(raw);
    const playing = phase === 'in_stage' || phase === 'paused';
    const rules = RULES[raw.gamemode];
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
                  stageClear: raw.cnd === C.dm_cnd_win,
                  gameOver: raw.cnd === C.dm_cnd_lose,
              }
            : {},
        counters: playing
            ? { score: raw.score, viruses: raw.viruses, level: raw.level, speed: raw.speed }
            : {},
    };
}

const at = (address: number) => BigInt(address);

function readRaw(memory: GameMemory): Dm64Raw | null {
    const main = memory.read(at(S.main_no), 4);
    const gamesel = memory.read(at(S.evs_gamesel), 4);
    const gamemode = memory.read(at(S.evs_gamemode), 4);
    const story = memory.read(at(S.evs_story_flg), 1);
    const p = memory.read(at(S.game_state_data), SIZES.struct_game_state_data);
    if (!main || !gamesel || !gamemode || !story || !p) return null;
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
