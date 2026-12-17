import type { GamePhase, GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, SYMBOLS } from './addresses.js';
import { readBattle, type Battle, type BattlePokemon } from './battle.js';
import type { PlaceId } from './places.js';

/*
 * Pokémon Stadium, US (ROM header NPOE, version 0): the mode the player is in, from
 * gCurrentGameState (the triage-pokestadium decomp, addresses.ts), which main's loop switches on,
 * and whether a battle is on (battle.ts). A battle mode's state covers its menus, team picking and
 * results as well as its battles, so the battle itself is told apart by the battle overlay.
 */

export const GAME_ID = 'pokemon-stadium';

/* gCurrentGameState is .data, 1 from the ROM: it reads 0 only before IPL3 copies the segment
 * (power-on, a reset). The game never writes 0, so a 0 is "nothing readable yet", not a place */
const BEFORE_BOOT = 0;

/** Each state the retail game reaches: its phase and the pack's place id. */
export const MODES: ReadonlyMap<number, { phase: GamePhase; place: PlaceId }> = new Map([
    [C.STATE_N64_LOGO_INTRO, { phase: 'title', place: 'intro' }],
    [C.STATE_FAST_N64_LOGO, { phase: 'title', place: 'intro' }],
    [C.STATE_TITLE_SCREEN, { phase: 'title', place: 'title' }],
    [C.STATE_MENU_SELECT, { phase: 'menu', place: 'menu-select' }],
    [C.STATE_AREA_SELECT, { phase: 'menu', place: 'area-select' }],
    [C.STATE_OPTIONS, { phase: 'menu', place: 'options' }],
    [C.STATE_GALLERY, { phase: 'in_stage', place: 'gallery' }],
    /* a battle mode reads as its menus until its battle loads (battleState) */
    [C.STATE_EVENT_BATTLE, { phase: 'menu', place: 'event-battle' }],
    [C.STATE_BATTLE_FROM_EVENT, { phase: 'menu', place: 'event-battle' }],
    [C.STATE_STADIUM_MENU, { phase: 'menu', place: 'stadium' }],
    [C.STATE_FREE_BATTLE, { phase: 'menu', place: 'free-battle' }],
    [C.STATE_VS_MEWTWO, { phase: 'menu', place: 'vs-mewtwo' }],
    [C.STATE_KIDS_CLUB, { phase: 'in_stage', place: 'kids-club' }],
    [C.STATE_VICTORY_PALACE, { phase: 'in_stage', place: 'victory-palace' }],
    [C.STATE_POKEMON_LAB, { phase: 'in_stage', place: 'pokemon-lab' }],
    [C.STATE_GB_TOWER, { phase: 'in_stage', place: 'gb-tower' }],
    [C.STATE_GYM_LEADER_CASTLE, { phase: 'menu', place: 'gym-leader-castle' }],
    [C.STATE_BATTLE_NOW_1P, { phase: 'menu', place: 'battle-now' }],
    [C.STATE_BATTLE_NOW_2P, { phase: 'menu', place: 'battle-now' }],
]);

/* the states whose handlers (29BA0.c) load the battle overlay: each battle mode, and the title
 * screen's demo battle (func_800293CC). A battle read in any other state means the read is wrong */
const BATTLE_STATES: readonly number[] = [
    C.STATE_TITLE_SCREEN,
    C.STATE_BATTLE_FROM_EVENT,
    C.STATE_STADIUM_MENU,
    C.STATE_FREE_BATTLE,
    C.STATE_VS_MEWTWO,
    C.STATE_GYM_LEADER_CASTLE,
    C.STATE_BATTLE_NOW_1P,
    C.STATE_BATTLE_NOW_2P,
];

/** The counter prefix of each side: player 1, then the opponent (player 2 or the COM). */
export const SIDE_PREFIXES = ['p1', 'p2'] as const;
export type SidePrefix = (typeof SIDE_PREFIXES)[number];

function sideCounters(prefix: SidePrefix, pokemon: BattlePokemon | null): Record<string, number> {
    if (!pokemon) return {};
    return {
        ...(pokemon.species === null ? {} : { [`${prefix}Species`]: pokemon.species }),
        [`${prefix}Hp`]: pokemon.hp,
        [`${prefix}MaxHp`]: pokemon.maxHp,
        [`${prefix}Level`]: pokemon.level,
    };
}

/* states the decomp names that a retail cart never reaches (an N64DD boot, a stubbed debug menu,
 * kiosk modes): reading one means the read is wrong. Checked in the decomp: 0x80-0x82 come only
 * from the title screen's func_82100054 (fragment36), behind a static flag nothing sets, and the
 * debug-menu fragments reached from 0x80 itself; nothing assigns the N64DD boot */
export const UNREACHED: readonly number[] = [
    C.STATE_N64DD_BOOT_UNUSED,
    C.STATE_STUBBED_DEBUG,
    C.STATE_FAST_BATTLE,
    C.STATE_KIDS_CLUB_TITLE,
];

/** gCurrentGameState and the battle on now (or null) in, a GameState out (pure: the tests drive it). */
export function stadiumState(gameState: number, asOf: number, battle: Battle | null = null): GameState {
    const mode = MODES.get(gameState);
    if (!mode) {
        const why = UNREACHED.includes(gameState) ? 'a state the retail game never enters' : 'not a state the decomp names';
        throw new Error(`Pokémon Stadium's gCurrentGameState is 0x${(gameState >>> 0).toString(16)}: ${why}`);
    }
    const base = { provenance: { source: 'ram' as const, asOf }, position: null, objectives: {}, locationId: mode.place };
    if (!battle) return { ...base, flags: { inBattle: false }, phase: mode.phase };
    if (!BATTLE_STATES.includes(gameState)) {
        throw new Error(`Pokémon Stadium: a battle is loaded in state 0x${(gameState >>> 0).toString(16)}, which never battles`);
    }
    return {
        ...base,
        flags: { inBattle: true },
        /* the title screen's battle is its attract demo: still the title */
        phase: gameState === C.STATE_TITLE_SCREEN ? mode.phase : 'in_stage',
        counters: { ...sideCounters(SIDE_PREFIXES[0], battle[0]), ...sideCounters(SIDE_PREFIXES[1], battle[1]) },
    };
}

function readGameState(memory: GameMemory): number | null {
    const bytes = memory.read(BigInt(SYMBOLS.gCurrentGameState), 4);
    return bytes ? bytes.readInt32BE(0) : null;
}

export const stadiumSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NPOE.0', { region: 'pokemon-stadium-us (triage-pokestadium decomp)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const gameState = readGameState(memory);
            if (gameState === null || gameState === BEFORE_BOOT) return null;
            return stadiumState(gameState, Date.now(), readBattle(memory));
        },
        close: () => undefined,
    }),
};
