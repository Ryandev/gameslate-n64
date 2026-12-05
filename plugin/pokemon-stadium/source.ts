import type { GamePhase, GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, SYMBOLS } from './addresses.js';

/*
 * Pokémon Stadium, US (ROM header NPOE, version 0). A first cut: the mode the player is in, from
 * gCurrentGameState (the triage-pokestadium decomp, addresses.ts), which main's loop switches on.
 * A mode's own menus and its battles share one state, so in_stage here means "in that mode".
 */

export const GAME_ID = 'pokemon-stadium';

/* gCurrentGameState is .data, 1 from the ROM: it reads 0 only before IPL3 copies the segment
 * (power-on, a reset). The game never writes 0, so a 0 is "nothing readable yet", not a place */
const BEFORE_BOOT = 0;

/** The pack's places: every mode below is one, and pack.ts names each. */
export const PLACE_IDS = [
    'intro',
    'title',
    'menu-select',
    'area-select',
    'options',
    'gallery',
    'event-battle',
    'stadium',
    'free-battle',
    'vs-mewtwo',
    'kids-club',
    'victory-palace',
    'pokemon-lab',
    'gb-tower',
    'gym-leader-castle',
    'battle-now',
] as const;
export type PlaceId = (typeof PLACE_IDS)[number];

/** Each state the retail game reaches: its phase and the pack's place id. */
export const MODES: ReadonlyMap<number, { phase: GamePhase; place: PlaceId }> = new Map([
    [C.STATE_N64_LOGO_INTRO, { phase: 'title', place: 'intro' }],
    [C.STATE_FAST_N64_LOGO, { phase: 'title', place: 'intro' }],
    [C.STATE_TITLE_SCREEN, { phase: 'title', place: 'title' }],
    [C.STATE_MENU_SELECT, { phase: 'menu', place: 'menu-select' }],
    [C.STATE_AREA_SELECT, { phase: 'menu', place: 'area-select' }],
    [C.STATE_OPTIONS, { phase: 'menu', place: 'options' }],
    [C.STATE_GALLERY, { phase: 'in_stage', place: 'gallery' }],
    [C.STATE_EVENT_BATTLE, { phase: 'in_stage', place: 'event-battle' }],
    [C.STATE_BATTLE_FROM_EVENT, { phase: 'in_stage', place: 'event-battle' }],
    [C.STATE_STADIUM_MENU, { phase: 'in_stage', place: 'stadium' }],
    [C.STATE_FREE_BATTLE, { phase: 'in_stage', place: 'free-battle' }],
    [C.STATE_VS_MEWTWO, { phase: 'in_stage', place: 'vs-mewtwo' }],
    [C.STATE_KIDS_CLUB, { phase: 'in_stage', place: 'kids-club' }],
    [C.STATE_VICTORY_PALACE, { phase: 'in_stage', place: 'victory-palace' }],
    [C.STATE_POKEMON_LAB, { phase: 'in_stage', place: 'pokemon-lab' }],
    [C.STATE_GB_TOWER, { phase: 'in_stage', place: 'gb-tower' }],
    [C.STATE_GYM_LEADER_CASTLE, { phase: 'in_stage', place: 'gym-leader-castle' }],
    [C.STATE_BATTLE_NOW_1P, { phase: 'in_stage', place: 'battle-now' }],
    [C.STATE_BATTLE_NOW_2P, { phase: 'in_stage', place: 'battle-now' }],
]);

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

/** gCurrentGameState in, a GameState out (pure: the tests drive it). */
export function stadiumState(gameState: number, asOf: number): GameState {
    const mode = MODES.get(gameState);
    if (!mode) {
        const why = UNREACHED.includes(gameState) ? 'a state the retail game never enters' : 'not a state the decomp names';
        throw new Error(`Pokémon Stadium's gCurrentGameState is 0x${(gameState >>> 0).toString(16)}: ${why}`);
    }
    return {
        provenance: { source: 'ram', asOf },
        position: null,
        inventory: [],
        objectives: {},
        flags: {},
        phase: mode.phase,
        locationId: mode.place,
    };
}

function readGameState(memory: GameMemory): number | null {
    const bytes = memory.read(BigInt(SYMBOLS.gCurrentGameState), 4);
    return bytes ? bytes.readInt32BE(0) : null;
}

export const stadiumSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NPOE.0', { region: 'pokemon-stadium-us (triage-pokestadium decomp)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const gameState = readGameState(memory);
            return gameState === null || gameState === BEFORE_BOOT ? null : stadiumState(gameState, Date.now());
        },
        close: () => undefined,
    }),
};
