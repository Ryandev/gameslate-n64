import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';

/*
 * Kirby 64: The Crystal Shards, US (ROM header NK4E, version 0). The farisawan-2000/kirby64
 * decompilation builds this ROM (sha1 6cea2d46…). It names few variables, so each address says
 * where it comes from: a name in tools/symbol_addrs.txt, or a splat `D_<address>` name read by the
 * decomp function given. Every one was checked live on 2026-11-30 (README).
 */

export const GAME_ID = 'kirby-64';

export const ADDRESSES = {
    /** s32, symbol_addrs.txt; the state machine in game_tick (src/ovl1/game.c) */
    gGameState: 0x800be4f0,
    /** s32, the world being played or picked, from 0 (game.c: D_800BE500 = D_800D6B98) */
    currentWorld: 0x800d6b98,
    /** s32, the level in it, from 0 (game.c: D_800BE504 = D_800D6B9C) */
    currentLevel: 0x800d6b9c,
    /** s32, symbol_addrs.txt */
    gKirbyLives: 0x800d6e4c,
    /** f32, symbol_addrs.txt; 6.0 is full (func_800A34C8) */
    gKirbyHp: 0x800d6e50,
    /** s32, symbol_addrs.txt */
    gKirbyStars: 0x800d6e60,
    /** s32, symbol_addrs.txt; the file's percentage */
    savePercentComplete: 0x800d6ba8,
    /** u8[24]: shard bits of world * 4 + stage, bit n for shard n (func_80153294_ovl4,
     * saveCollectedAllShards) */
    shards: 0x800d6bc8,
} as const;

/** gGameState values (game_tick, src/ovl1/game.c; live 2026-11-30) */
export const STATE = {
    /** 1..9: the title, with attract demos at 4, 6 and 8 (func_800A3150) */
    TITLE_FIRST: 1,
    TITLE_LAST: 9,
    FILE_SELECT: 10,
    /** the world map (a new file's opening storybook plays here first) */
    WORLD_MAP: 11,
    LEVEL_SELECT: 12,
    /** the how-to-play lessons, for a file that hasn't cleared Pop Star 1 (func_800A3408) */
    INSTRUCTIONS: 14,
    /** a level is running (func_800F6AD4) */
    LEVEL: 15,
    GAME_OVER_A: 16,
    GAME_OVER_B: 17,
    ENDING_A: 18,
    ENDING_B: 19,
    CUTSCENE: 21,
    /** the boss rush: each boss's level in turn (func_800A34C8) */
    BOSS_RUSH: 33,
    /** cutscenes played in turn (func_800A36C0) */
    CUTSCENES: 34,
    /** 22..32: overlay-5 screens (options, the theater, the boss rush's end), most opened from
     * the file select and returning to it (game_tick) */
    OVERLAY_FIRST: 22,
    OVERLAY_LAST: 32,
} as const;

/* the states reached only by choosing a file (game_tick, case 10 -> 11), where its percentage and
 * shards are the file's: the overlay screens above are opened from the file select too */
const FILE_STATES: ReadonlySet<number> = new Set([
    STATE.WORLD_MAP,
    STATE.LEVEL_SELECT,
    STATE.INSTRUCTIONS,
    STATE.LEVEL,
    STATE.GAME_OVER_A,
    STATE.GAME_OVER_B,
    STATE.ENDING_A,
    STATE.ENDING_B,
]);

/** The worlds in order, and how many levels each has, the boss's last (D_800BE560, read live:
 * 4, 5, 5, 5, 5, 4, 1). Dark Star has only its boss. */
export const WORLDS = [
    { id: 'pop-star', name: 'Pop Star', levels: 4 },
    { id: 'rock-star', name: 'Rock Star', levels: 5 },
    { id: 'aqua-star', name: 'Aqua Star', levels: 5 },
    { id: 'neo-star', name: 'Neo Star', levels: 5 },
    { id: 'shiver-star', name: 'Shiver Star', levels: 5 },
    { id: 'ripple-star', name: 'Ripple Star', levels: 4 },
    { id: 'dark-star', name: 'Dark Star', levels: 1 },
] as const;

/** shard slots per world in the shard array; each stage before the boss holds three shards */
const SLOTS_PER_WORLD = 4;
export const SHARDS_PER_STAGE = 3;
export const SHARD_BYTES = 24;
/** the live HUD shows lives less one (gKirbyLives 3 under "02"); the game ends when a death
 * leaves it at 0 (game_tick, case 15) */
const HUD_LIVES_OFFSET = 1;

/** World and stage of each shard-holding stage, in order: Pop Star 1 … Ripple Star 3. */
export const STAGES = WORLDS.flatMap((world, w) =>
    Array.from({ length: world.levels - 1 }, (_, l) => ({
        id: `${world.id}-${l + 1}`,
        name: `${world.name} ${l + 1}`,
        world: w,
        level: l,
    })),
);

/** Every level by id: the stages, each world's boss, and Dark Star. */
export const LEVEL_NAMES: ReadonlyMap<string, string> = new Map(
    WORLDS.flatMap((w, wi) =>
        Array.from({ length: w.levels }, (_, l) => {
            const name = w.levels === 1 ? w.name : l === w.levels - 1 ? `${w.name} boss` : `${w.name} ${l + 1}`;
            return [levelId(wi, l) ?? '', name] as const;
        }),
    ),
);

export function levelId(world: number, level: number): string | null {
    const w = WORLDS[world];
    if (!w || level < 0 || level >= w.levels) return null;
    if (w.levels === 1) return w.id;
    return level === w.levels - 1 ? `${w.id}-boss` : `${w.id}-${level + 1}`;
}

/** What one poll reads. */
export interface Kirby64Raw {
    state: number;
    world: number;
    level: number;
    lives: number;
    hp: number;
    stars: number;
    percent: number;
    shards: number[];
}

function phaseOf(state: number): GameState['phase'] {
    if (state >= STATE.TITLE_FIRST && state <= STATE.TITLE_LAST) return 'title';
    if (state === STATE.LEVEL || state === STATE.BOSS_RUSH) return 'in_stage';
    if (state === STATE.INSTRUCTIONS || state === STATE.CUTSCENE || state === STATE.CUTSCENES) return 'cutscene';
    if (state === STATE.ENDING_A || state === STATE.ENDING_B) return 'cutscene';
    if (state === STATE.FILE_SELECT || state === STATE.WORLD_MAP || state === STATE.LEVEL_SELECT) return 'menu';
    if (state === STATE.GAME_OVER_A || state === STATE.GAME_OVER_B) return 'menu';
    if (state >= STATE.OVERLAY_FIRST && state <= STATE.OVERLAY_LAST) return 'menu';
    return 'loading';
}

const shardBits = (byte: number) => (byte & 1) + ((byte >> 1) & 1) + ((byte >> 2) & 1);

function shardCounters(shards: readonly number[]): Record<string, number> {
    const perStage = STAGES.map(s => [`shards_${s.id}`, shardBits(shards[s.world * SLOTS_PER_WORLD + s.level] ?? 0)] as const);
    const perWorld = WORLDS.slice(0, -1).map((world, w) => [
        `shards_${world.id}`,
        perStage.filter((_, i) => STAGES[i]?.world === w).reduce((sum, [, n]) => sum + n, 0),
    ]);
    return {
        ...Object.fromEntries(perStage),
        ...Object.fromEntries(perWorld),
        shards: perStage.reduce((sum, [, n]) => sum + n, 0),
    };
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function kirby64State(raw: Kirby64Raw, asOf: number): GameState {
    const phase = phaseOf(raw.state);
    const playing = phase === 'in_stage';
    const level = playing ? levelId(raw.world, raw.level) : null;
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId: playing ? (level ?? `world-${raw.world}-${raw.level}`) : 'menus',
        position: null,
        inventory: [],
        objectives: {},
        flags: {},
        counters: {
            ...(playing ? { lives: raw.lives - HUD_LIVES_OFFSET, hp: raw.hp, stars: raw.stars } : {}),
            /* savePercentComplete and the shard bits are recomputed when the game saves (end of a
             * level), so a shard found mid-level shows after it */
            ...(FILE_STATES.has(raw.state) ? { percent: raw.percent, ...shardCounters(raw.shards) } : {}),
        },
    };
}

const at = (address: number) => BigInt(address);

function readRaw(memory: GameMemory): Kirby64Raw | null {
    const A = ADDRESSES;
    const words = [A.gGameState, A.currentWorld, A.currentLevel, A.gKirbyLives, A.gKirbyStars, A.savePercentComplete].map(
        a => memory.read(at(a), 4),
    );
    const hp = memory.read(at(A.gKirbyHp), 4);
    const shards = memory.read(at(A.shards), SHARD_BYTES);
    /* a half-read state is no state */
    const [state, world, level, lives, stars, percent] = words;
    if (!state || !world || !level || !lives || !stars || !percent || !hp || !shards) return null;
    return {
        state: state.readInt32BE(0),
        world: world.readInt32BE(0),
        level: level.readInt32BE(0),
        lives: lives.readInt32BE(0),
        hp: hp.readFloatBE(0),
        stars: stars.readInt32BE(0),
        percent: percent.readInt32BE(0),
        shards: Array.from({ length: SHARD_BYTES }, (_, i) => shards.readUInt8(i)),
    };
}

export const kirby64Source: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NK4E.0', { region: 'kirby64-us (decomp, matching sha1)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? kirby64State(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};
