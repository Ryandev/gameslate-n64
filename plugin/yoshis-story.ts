import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import {
    FRUIT_MELON,
    FRUITS_PER_LEVEL,
    LEVELS_PER_PAGE,
    PAGES,
    SCENES,
    YOSHIS,
    YS,
} from './ys-addresses.js';

/*
 * Yoshi's Story, US. The decomp names almost nothing, so the reads are leads checked live against
 * an in-sync TAS replay and the decomp's code (ys-addresses.ts has the evidence for each).
 */

export const GAME_ID = 'yoshis-story';

/** What one poll reads. */
export interface YsRaw {
    scene: number;
    page: number;
    level: number;
    clearedLevels: number;
    fruitCount: number;
    /** the fruit eaten so far this level, in order (fruitCount of them) */
    fruits: number[];
    score: number;
    currentYoshi: number;
    petals: number;
}

/*
 * func_8006E06C runs a level for scenes 7, 8 and 5 alike; only 7 (Story Mode) was seen live, so
 * 8 and 5 count as levels on the decomp's word. Any other scene isn't one this reader has seen:
 * no state rather than a guess.
 */
const LEVEL_SCENES: ReadonlySet<number> = new Set([SCENES.LEVEL, 8, 5]);

function phaseOf(scene: number): GameState['phase'] | null {
    if (LEVEL_SCENES.has(scene)) return 'in_stage';
    if (scene === SCENES.LEVEL_CLEAR) return 'cutscene';
    if (scene === SCENES.STORYBOOK || scene === SCENES.YOSHI_SELECT) return 'menu';
    return null;
}

/** `p1-1` … `p6-4`, as the storybook numbers them */
export const levelId = (page: number, level: number) => `p${page + 1}-${level + 1}`;

const popcount = (n: number) => n.toString(2).replace(/0/g, '').length;

/** Raw values in, a GameState out (pure: the tests drive it); null for a scene not seen live. */
export function ysState(raw: YsRaw, asOf: number): GameState | null {
    const phase = phaseOf(raw.scene);
    if (phase === null) return null;
    const inLevel = phase === 'in_stage' || phase === 'cutscene';
    const choice = raw.page < PAGES && raw.level < LEVELS_PER_PAGE;
    const cleared = popcount(raw.clearedLevels >>> 0);
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId: inLevel && choice ? levelId(raw.page, raw.level) : 'storybook',
        position: null,
        inventory: [],
        objectives: {},
        flags: inLevel ? { allFruit: raw.fruitCount >= FRUITS_PER_LEVEL } : {},
        counters: inLevel
            ? {
                  fruit: raw.fruitCount,
                  melons: raw.fruits.filter(f => f === FRUIT_MELON).length,
                  petals: raw.petals,
                  score: raw.score,
                  levelsCleared: cleared,
              }
            : { levelsCleared: cleared },
    };
}

const at = (address: number) => BigInt(address);

function readRaw(memory: GameMemory): YsRaw | null {
    const scene = memory.read(at(YS.scene), 1);
    const choice = memory.read(at(YS.page), 2);
    const cleared = memory.read(at(YS.clearedLevels), 4);
    const fruit = memory.read(at(YS.fruitCount), 4 + FRUITS_PER_LEVEL * 4);
    const score = memory.read(at(YS.score), 4);
    const yoshi = memory.read(at(YS.currentYoshi), 4 + YOSHIS * 4);
    if (!scene || !choice || !cleared || !fruit || !score || !yoshi) return null;
    const fruitCount = fruit.readInt32BE(0);
    const current = yoshi.readInt32BE(0);
    /* outside 0-30 / 0-7 the struct isn't set up (boot): no state rather than an out-of-range read */
    if (fruitCount < 0 || fruitCount > FRUITS_PER_LEVEL || current < 0 || current >= YOSHIS) return null;
    return {
        scene: scene.readUInt8(0),
        page: choice.readUInt8(0),
        level: choice.readUInt8(1),
        clearedLevels: cleared.readUInt32BE(0),
        fruitCount,
        fruits: Array.from({ length: fruitCount }, (_, i) => fruit.readInt32BE(4 + i * 4)),
        score: score.readInt32BE(0),
        currentYoshi: current,
        petals: yoshi.readInt32BE(4 + current * 4),
    };
}

export const ysSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NYSE.0', { region: 'ys-us (leads checked live against a TAS replay)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? ysState(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};
