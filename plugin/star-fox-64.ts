import type { GamePack, GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { isComplete, raNote, readField, type Field } from './leads.js';

/*
 * Star Fox 64, US 1.0 (ROM header NFXE, version 0). Addresses are RetroAchievements code-note
 * leads for game 10248 (fetched 2026-11-29; RA's hashes list the US 1.0 ROM), verified live on
 * 2026-11-30 against the HUD (README; gold rings unconfirmed). Sizes and meanings are checked
 * against the sonicdcer/sf64 decomp's declarations (built for US 1.1, so its absolute addresses
 * don't apply; its types do).
 */

const GAME_ID = 'star-fox-64';

export const SF64_LEADS = {
    /* GameState gGameState: 3 menu, 4 map, 5 game over, 7 in game, 8 credits */
    gameState: raNote(0x16d6a4, 4),
    /* LevelId gCurrentLevel (s32; RA notes its low byte) */
    level: raNote(0x16e0a4, 4, true),
    /* s16 gLifeCount[0] */
    lives: raNote(0x157912, 2, true),
    /* s32 gHitCount (RA notes its low half) */
    hits: raNote(0x157908, 4, true),
    /* s32 gBombCount[0] */
    bombs: raNote(0x16dc10, 4, true),
    /* u8 gGoldRingCount[0] */
    goldRings: raNote(0x157903, 1),
    /* LaserStrength gLaserStrength[0]: 0 single, 1 twin, 2 hyper */
    laser: raNote(0x157918, 4, true),
    /* s32 gTeamShields[1..3]: Falco, Slippy, Peppy (negative: down) */
    falco: raNote(0x16d724, 4, true),
    slippy: raNote(0x16d728, 4, true),
    peppy: raNote(0x16d72c, 4, true),
} satisfies Record<string, Field>;

/* LevelId in the decomp (include/sf64level.h) */
const LEVELS = [
    'corneria',
    'meteo',
    'sector_x',
    'area_6',
    'level_4',
    'sector_y',
    'venom_1',
    'solar',
    'zoness',
    'venom_andross',
    'training',
    'macbeth',
    'titania',
    'aquas',
    'fortuna',
    'level_15',
    'katina',
    'bolse',
    'sector_z',
    'venom_2',
    'versus',
];

const GAME_STATE = { menu: 3, map: 4, gameOver: 5, inGame: 7, credits: 8 } as const;

function phaseOf(gameState: number): GameState['phase'] {
    if (gameState === GAME_STATE.inGame) return 'in_stage';
    if (gameState === GAME_STATE.map || gameState === GAME_STATE.gameOver) return 'menu';
    if (gameState === GAME_STATE.credits) return 'cutscene';
    if (gameState === GAME_STATE.menu) return 'menu';
    return 'title';
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function sf64State(raw: Sf64Raw, asOf: number): GameState {
    const phase = phaseOf(raw.gameState);
    const wingmen = { falco: raw.falco, slippy: raw.slippy, peppy: raw.peppy };
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId: phase === 'in_stage' ? (LEVELS[raw.level] ?? `level_${raw.level}`) : 'map',
        position: null,
        inventory: [],
        objectives: {},
        flags: {},
        counters: {
            lives: raw.lives,
            hits: raw.hits,
            bombs: raw.bombs,
            goldRings: raw.goldRings,
            laser: raw.laser,
            /* a wingman who is down has a negative shield: untracked rather than "0" */
            ...Object.fromEntries(Object.entries(wingmen).filter(([, v]) => v >= 0)),
        },
    };
}

type Sf64Raw = Record<keyof typeof SF64_LEADS, number>;

function readRaw(memory: GameMemory): Sf64Raw | null {
    const r = (f: Field) => readField(memory, f);
    const L = SF64_LEADS;
    const raw = {
        gameState: r(L.gameState),
        level: r(L.level),
        lives: r(L.lives),
        hits: r(L.hits),
        bombs: r(L.bombs),
        goldRings: r(L.goldRings),
        laser: r(L.laser),
        falco: r(L.falco),
        slippy: r(L.slippy),
        peppy: r(L.peppy),
    };
    /* a half-read state is no state */
    return isComplete(raw) ? raw : null;
}

export const sf64Pack: GamePack = {
    id: GAME_ID,
    title: 'Star Fox 64',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [],
        counters: [
            { id: 'lives', label: 'Lives', icon: 'heart' },
            { id: 'hits', label: 'Hits', icon: 'target' },
            { id: 'bombs', label: 'Bombs', icon: 'bomb' },
            { id: 'goldRings', label: 'Gold rings', icon: 'ring' },
            { id: 'falco', label: 'Falco', icon: 'shield' },
            { id: 'slippy', label: 'Slippy', icon: 'shield' },
            { id: 'peppy', label: 'Peppy', icon: 'shield' },
        ],
        flagSets: [],
        inventoryLayouts: [],
        missions: [],
        collectibles: [],
        reference: [],
        chips: [],
        pinRules: [],
    },
    describeState: state =>
        state.phase === 'in_stage'
            ? [`flying ${state.locationId}`, `${state.counters?.lives ?? '?'} lives`, `${state.counters?.hits ?? '?'} hits`]
            : [],
};

export const sf64Source: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'stats'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NFXE.0', { region: 'sf64-us-1.0 (leads; verified live 2026-11-30)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? sf64State(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};
