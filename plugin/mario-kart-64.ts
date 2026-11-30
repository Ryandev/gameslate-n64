import type { GamePack, GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { isComplete, readField, readVec3f, symbol, type Field } from './leads.js';

/*
 * Mario Kart 64, US (ROM header NKTE, version 0). Addresses come from the n64decomp/mk64
 * decompilation, whose `make` builds the US ROM byte-identical (sha1 579c48e2…), so its symbol
 * map is a source; Player offsets from tools/probe-mk64.c. RetroAchievements' notes for game
 * 10078 corroborate them through the address translation (README), and pointed at most of them.
 * Verified live on 2026-11-30 (README).
 */

const GAME_ID = 'mario-kart-64';

/* gPlayers[0], the first player (Player is 0xDD8 bytes) */
const PLAYER_1 = 0x800f6990;
const PLAYER_CURRENT_RANK = 0x4;
const PLAYER_POS = 0x14;

export const MK64_FIELDS = {
    /* s32 gGamestate: 0-3 menus, 4 racing, 5 ending, 9 credits */
    gameState: symbol(0x800dc50c, 4, true),
    /* s32 gRaceState: 0 none ... 3 in progress, 4 a human finished, 5 done */
    raceState: symbol(0x800dc510, 4, true),
    /* s32 gModeSelection: 0 Grand Prix, 1 Time Trials, 2 Versus, 3 Battle */
    mode: symbol(0x800dc53c, 4, true),
    /* s32 gCCSelection: 0 50cc, 1 100cc, 2 150cc, 3 Extra */
    cc: symbol(0x800dc548, 4, true),
    /* s16 gCurrentCourseId (include/course.h) */
    course: symbol(0x800dc5a0, 2, true),
    /* s16 gPlayers[0].currentRank: 0 is first */
    rank: symbol(PLAYER_1 + PLAYER_CURRENT_RANK, 2, true),
    /* s32 gLapCountByPlayerId[0]: -1 until the start line is first crossed */
    laps: symbol(0x80164390, 4, true),
} satisfies Record<string, Field>;

/* COURSES in the decomp (include/course.h) */
const COURSES = [
    'mario_raceway',
    'choco_mountain',
    'bowsers_castle',
    'banshee_boardwalk',
    'yoshi_valley',
    'frappe_snowland',
    'koopa_troopa_beach',
    'royal_raceway',
    'luigi_raceway',
    'moo_moo_farm',
    'toads_turnpike',
    'kalimari_desert',
    'sherbet_land',
    'rainbow_road',
    'wario_stadium',
    'block_fort',
    'skyscraper',
    'double_deck',
    'dks_jungle_parkway',
    'big_donut',
    'award_ceremony',
];
const MODES = ['grand_prix', 'time_trials', 'versus', 'battle'];
const CLASSES = ['50cc', '100cc', '150cc', 'extra'];

const GAME_STATE = { racing: 4, ending: 5, credits: 9 } as const;
const RACE_IN_PROGRESS = 3;
const RACE_HUMAN_FINISHED = 4;

type Mk64Raw = Record<keyof typeof MK64_FIELDS, number>;

function phaseOf(raw: Mk64Raw): GameState['phase'] {
    if (raw.gameState === GAME_STATE.racing) {
        return raw.raceState === RACE_IN_PROGRESS || raw.raceState === RACE_HUMAN_FINISHED
            ? 'in_stage'
            : 'loading';
    }
    if (raw.gameState === GAME_STATE.ending || raw.gameState === GAME_STATE.credits)
        return 'cutscene';
    return 'menu';
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function mk64State(
    raw: Mk64Raw,
    pos: [number, number, number] | null,
    asOf: number,
): GameState {
    const phase = phaseOf(raw);
    const racing = raw.gameState === GAME_STATE.racing;
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId: racing ? (COURSES[raw.course] ?? `course_${raw.course}`) : 'menus',
        difficulty: CLASSES[raw.cc],
        variant: MODES[raw.mode],
        position:
            racing && pos ? { x: pos[0], y: pos[1], z: pos[2], headingDeg: 0 } : null,
        inventory: [],
        objectives: {},
        flags: {},
        counters: racing
            ? { place: raw.rank + 1, lap: Math.max(1, Math.min(3, raw.laps + 1)) }
            : {},
    };
}

function readRaw(memory: GameMemory): Mk64Raw | null {
    const r = (f: Field) => readField(memory, f);
    const F = MK64_FIELDS;
    const raw = {
        gameState: r(F.gameState),
        raceState: r(F.raceState),
        mode: r(F.mode),
        cc: r(F.cc),
        course: r(F.course),
        rank: r(F.rank),
        laps: r(F.laps),
    };
    return isComplete(raw) ? raw : null;
}

export const mk64Pack: GamePack = {
    id: GAME_ID,
    title: 'Mario Kart 64',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [],
        counters: [
            { id: 'place', label: 'Place', icon: 'flag' },
            { id: 'lap', label: 'Lap', icon: 'repeat', max: 3 },
        ],
        flagSets: [],
        inventoryLayouts: [],
        missions: [],
        collectibles: [],
        reference: [],
        chips: [],
        pinRules: [],
        variants: MODES.map(id => ({ id, label: id.replace('_', ' ') })),
    },
    describeState: state =>
        state.phase === 'in_stage'
            ? [
                  `racing ${state.locationId} (${state.variant ?? '?'}, ${state.difficulty ?? '?'})`,
                  `place ${state.counters?.place ?? '?'}, lap ${state.counters?.lap ?? '?'}`,
              ]
            : [],
};

export const mk64Source: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'stats'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NKTE.0', { region: 'mk64-us (decomp; verified live 2026-11-30)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            if (!raw) return null;
            return mk64State(raw, readVec3f(memory, PLAYER_1 + PLAYER_POS), Date.now());
        },
        close: () => undefined,
    }),
};
