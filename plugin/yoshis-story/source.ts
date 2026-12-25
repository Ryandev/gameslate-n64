import type { Bytes, EnemyActor, GameState, NpcActor, PlacedActor } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import {
    ACTOR,
    ACTOR_KILLED,
    AREA_SLOT,
    ENTRY_OUT,
    FRUITS_PER_LEVEL,
    LEVELS_PER_PAGE,
    PAGES,
    ROM_TABLES,
    SCENES,
    SUB_POOLS,
    YOSHIS,
    YS,
} from './addresses.js';
import {
    CAST_YOSHI,
    COIN_CAST_IDS,
    FRUIT_CAST_IDS,
    HEART_FRUIT_CAST_ID,
    MELON_CAST_IDS,
    MISS_WARP_CAST_IDS,
    NON_HOSTILE_PROP_UFNS,
    SPECIAL_HEART_CAST_ID,
    UFN_SHY_GUY,
    YOSHI_COLOURS,
    goneBit,
    goneSet,
} from './courses.js';

/*
 * Yoshi's Story, US (`NYSE.0`). Reads storybook/stage state from `D_800F7EA0`, the active room
 * `areaId` from `D_800F843C` (`AreaSlot + 0x01`, fallback `D_800F8438`), live Yoshi `(x, y, facing)`
 * from `D_800F8828`, and active enemies, Melons, Special Hearts, Heart Fruits, and Miss Warps from
 * the 100-slot global `Actor` pool at `D_800C88E0`.
 */

export const GAME_ID = 'yoshis-story';

const KSEG0_START = 0x80080000;
const KSEG0_END = 0x80400000;
const ACTOR_POOL_END = YS.actorPool + ACTOR.SLOTS * ACTOR.STRIDE;
const MAX_STAGE_COORD = 32768;

export interface YsLiveActor {
    slot: number;
    kind: 'enemy' | 'npc';
    label: string;
    x: number;
    y: number;
    z: number;
}

export interface YsLiveRoom {
    areaId: number;
    yoshi?: {
        x: number;
        y: number;
        z: number;
        facingRight: boolean;
    };
    actors: YsLiveActor[];
}

/** The active area's placement list, as the bits `goneSet` streams (courses.ts). */
export interface YsGoneEntries {
    areaId: number;
    bits: number[];
}

/** What one poll reads. */
export interface YsRaw {
    scene: number;
    page: number;
    level: number;
    clearedLevels: number;
    fruitCount: number;
    melons: number;
    score: number;
    currentYoshi: number;
    /** the current Yoshi's petals: read only for a Yoshi in the table (YOSHIS), whose slot it indexes */
    petals?: number;
    luckyFruit?: number;
    specialHearts?: number;
    liveRoom?: YsLiveRoom;
    gone?: YsGoneEntries;
}

function phaseOf(scene: number): GameState['phase'] | null {
    if (scene === SCENES.LEVEL) return 'in_stage';
    if (scene === SCENES.LEVEL_CLEAR) return 'cutscene';
    if (scene === SCENES.STORYBOOK || scene === SCENES.YOSHI_SELECT) return 'menu';
    return null;
}

/** `p1-1` … `p6-4`, as the storybook numbers them */
export const levelId = (page: number, level: number) => `p${page + 1}-${level + 1}`;

const popcount = (n: number) => n.toString(2).replace(/0/g, '').length;
const STORYBOOK_MASK = 2 ** (PAGES * LEVELS_PER_PAGE) - 1;

function buildLiveEntities(live: YsLiveRoom | undefined): Pick<GameState, 'position' | 'enemies' | 'npcs'> {
    if (!live?.yoshi) return { position: null };
    const y = live.yoshi;
    const enemies: EnemyActor[] = [];
    const npcs: NpcActor[] = [];
    for (const a of live.actors) {
        const entry: PlacedActor = {
            id: `${a.kind}-${a.slot}`,
            label: a.label,
            x: a.x,
            y: a.z,
            z: a.y,
            roomId: live.areaId,
        };
        if (a.kind === 'enemy') enemies.push(entry);
        else npcs.push(entry);
    }
    return {
        /* World +X is right (90°), +Y is down (`world.z = y`) so maps project without Y-inversion */
        position: {
            x: y.x,
            y: y.z,
            z: y.y,
            headingDeg: y.facingRight ? 90 : 270,
            roomId: live.areaId,
        },
        ...(enemies.length > 0 ? { enemies } : {}),
        ...(npcs.length > 0 ? { npcs } : {}),
    };
}

/** Raw values in, a GameState out (pure: the tests drive it); null for a scene not seen live. */
export function ysState(raw: YsRaw, asOf: number): GameState | null {
    const phase = phaseOf(raw.scene);
    if (phase === null) return null;
    const inLevel = phase === 'in_stage' || phase === 'cutscene';
    if (inLevel && (raw.page >= PAGES || raw.level >= LEVELS_PER_PAGE)) return null;
    const cleared = popcount((raw.clearedLevels & STORYBOOK_MASK) >>> 0);
    const entities = phase === 'in_stage' ? buildLiveEntities(raw.liveRoom) : { position: null };
    /* a colour past the table (a hacked save's) names no Yoshi: its colour is sent raw, with no Yoshi and no petals, the rest kept */
    const yoshiDef = inLevel ? YOSHI_COLOURS[raw.currentYoshi] : undefined;
    /* the Yoshi in a level; on the storybook it's left out (not tracked) */
    const inventory = yoshiDef ? { inventory: [`yoshi_${yoshiDef.slug}`] } : {};
    const counters: Record<string, number> = { levelsCleared: cleared };
    if (inLevel) {
        counters.yoshiColour = raw.currentYoshi;
        counters.fruit = raw.fruitCount;
        counters.melons = raw.melons;
        if (raw.petals !== undefined) counters.petals = raw.petals;
        counters.score = raw.score;
        /* the Lucky Fruit is a fruit kind (0-4): one past them names none, so that field alone is left out */
        if (raw.luckyFruit !== undefined && raw.luckyFruit >= 0 && raw.luckyFruit <= 4) {
            counters.luckyFruit = raw.luckyFruit;
        }
        /* fruit, melons, petals, score and Special Hearts as the game holds them, past 30 and 3 too (decided 2026-12-17) */
        if (raw.specialHearts !== undefined) counters.specialHearts = raw.specialHearts;
    }
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId: inLevel ? levelId(raw.page, raw.level) : 'storybook',
        ...entities,
        ...inventory,
        objectives: {},
        flags: inLevel ? { allFruit: raw.fruitCount >= FRUITS_PER_LEVEL } : {},
        ...(phase === 'in_stage' && raw.gone ? { flagSets: { [goneSet(raw.gone.areaId)]: raw.gone.bits } } : {}),
        counters,
    };
}

const at = (address: number) => BigInt(address);
const isRamPtr = (ptr: number) => ptr >= KSEG0_START && ptr < KSEG0_END;
const validCoord = (n: number) => Number.isFinite(n) && Math.abs(n) <= MAX_STAGE_COORD;

function readActiveAreaId(memory: GameMemory): number | null {
    const slotBuf = memory.read(at(YS.areaSlotPtr), 4);
    if (!slotBuf) return null;
    /* no slot (D_800F843C not a pointer): the game itself falls back to D_800F8438 */
    const slotPtr = slotBuf.readUInt32BE(0);
    if (isRamPtr(slotPtr)) {
        const areaByte = memory.read(at(slotPtr + 1), 1)?.readUInt8(0);
        if (areaByte !== undefined && areaByte < 177) return areaByte;
    }
    const fallback = memory.read(at(YS.areaFallback), 1)?.readUInt8(0);
    if (fallback !== undefined && fallback > 0 && fallback < 177) return fallback;
    return null;
}

function readLiveRoom(memory: GameMemory, poolBuf: Bytes | null): YsLiveRoom | undefined {
    const areaId = readActiveAreaId(memory);
    if (areaId === null) return undefined;

    const yoshiPtr = memory.read(at(YS.yoshiPtr), 4)?.readUInt32BE(0) ?? 0;
    let yoshi: YsLiveRoom['yoshi'];
    if (yoshiPtr >= YS.actorPool && yoshiPtr + ACTOR.STRIDE <= ACTOR_POOL_END) {
        const yBuf = memory.read(at(yoshiPtr), ACTOR.facing + 4);
        if (
            yBuf &&
            yBuf.readUInt32BE(ACTOR.magic) === ACTOR.MAGIC_VALUE &&
            yBuf.readUInt16BE(ACTOR.castId) === CAST_YOSHI
        ) {
            const x = yBuf.readFloatBE(ACTOR.x);
            const y = yBuf.readFloatBE(ACTOR.y);
            const z = yBuf.readFloatBE(ACTOR.z);
            if (validCoord(x) && validCoord(y) && validCoord(z)) {
                yoshi = { x, y, z, facingRight: yBuf.readInt32BE(ACTOR.facing) !== 0 };
            }
        }
    }

    const actors: YsLiveActor[] = [];
    if (poolBuf) {
        for (let i = 0; i < ACTOR.SLOTS; i++) {
            const base = i * ACTOR.STRIDE;
            if (poolBuf.readUInt32BE(base + ACTOR.magic) !== ACTOR.MAGIC_VALUE) continue;
            if (poolBuf.readUInt8(base + ACTOR.poolState) !== 0) continue;
            if (poolBuf.readUInt8(base + ACTOR.disabledFlag) !== 0) continue;
            const listState = poolBuf.readUInt8(base + ACTOR.activeListState);
            if (listState !== 1 && listState !== 2) continue;

            const castId = poolBuf.readUInt16BE(base + ACTOR.castId);
            /* Skip BG layers (0x8000+), Yoshi & egg/tongue helpers (0x4001..0x402F), coins, and common fruit */
            if ((castId & 0xc000) === 0x8000 || (castId >= 0x4001 && castId <= 0x402f)) continue;
            if (COIN_CAST_IDS.has(castId) || FRUIT_CAST_IDS.has(castId)) continue;

            const x = poolBuf.readFloatBE(base + ACTOR.x);
            const y = poolBuf.readFloatBE(base + ACTOR.y);
            const z = poolBuf.readFloatBE(base + ACTOR.z);
            if (!validCoord(x) || !validCoord(y) || !validCoord(z)) continue;

            if (MELON_CAST_IDS.has(castId)) {
                actors.push({ slot: i, kind: 'npc', label: 'Melon', x, y, z });
                continue;
            }
            if (castId === HEART_FRUIT_CAST_ID) {
                actors.push({ slot: i, kind: 'npc', label: 'Heart Fruit', x, y, z });
                continue;
            }
            if (castId === SPECIAL_HEART_CAST_ID) {
                actors.push({ slot: i, kind: 'npc', label: 'Special Heart', x, y, z });
                continue;
            }
            if (MISS_WARP_CAST_IDS.has(castId)) {
                actors.push({ slot: i, kind: 'npc', label: `Miss Warp ${castId - 0x4506}`, x, y, z });
                continue;
            }

            const hitInfo = poolBuf.readUInt32BE(base + ACTOR.hitInfo);
            if (hitInfo === 0) continue;
            const unitPtr = poolBuf.readUInt32BE(base + ACTOR.unitPtr);
            const ufn = isRamPtr(unitPtr) ? (memory.read(at(unitPtr + 0x08), 4)?.readUInt32BE(0) ?? 0) : 0;
            if (ufn !== 0 && NON_HOSTILE_PROP_UFNS.has(ufn)) continue;
            actors.push({
                slot: i,
                kind: 'enemy',
                label: ufn === UFN_SHY_GUY ? 'Shy Guy' : 'Enemy',
                x,
                y,
                z,
            });
        }
    }

    if (!yoshi && actors.length === 0) return undefined;
    return { areaId, ...(yoshi ? { yoshi } : {}), actors };
}

/** The spawn entry of the actor at `base`, unless it has none or is killed. */
function heldEntry(buf: Bytes, base: number): number | undefined {
    if (buf.readUInt32BE(base + ACTOR.magic) !== ACTOR.MAGIC_VALUE) return undefined;
    if (buf.readUInt8(base + ACTOR.activeListState) === ACTOR_KILLED) return undefined;
    const entry = buf.readUInt32BE(base + ACTOR.spawnEntry);
    return entry === 0 ? undefined : entry;
}

/** Entries an actor in D_800C88E0 is out on: any allocated, not killed actor's spawn entry. */
function entriesWithActor(poolBuf: Bytes): Set<number> {
    const owned = new Set<number>();
    for (let i = 0; i < ACTOR.SLOTS; i++) {
        const base = i * ACTOR.STRIDE;
        if (poolBuf.readUInt8(base + ACTOR.poolState) !== 0) continue;
        const entry = heldEntry(poolBuf, base);
        if (entry !== undefined) owned.add(entry);
    }
    return owned;
}

const hex = (address: number) => `0x${address.toString(16)}`;

/*
 * Adds the entries actors in the other pools (SUB_POOLS) are out on: a melon another placement
 * spawns or lets out lives there. False when a pool can't be read whole: with an owner
 * missed, an entry would read eaten while its melon is still out.
 */
function addSubPoolEntries(memory: GameMemory, owned: Set<number>): boolean {
    const fail = (why: string) => {
        memory.log?.(`gone entries unknown this poll: ${why}`);
        return false;
    };
    const list = memory.read(at(SUB_POOLS.list), SUB_POOLS.MAX_POOLS * 4);
    if (!list) return fail(`the pool list at ${hex(SUB_POOLS.list)} can't be read`);
    for (let i = 0; i < SUB_POOLS.MAX_POOLS; i++) {
        const pool = list.readUInt32BE(i * 4);
        if (pool === 0) continue;
        if (!isRamPtr(pool)) return fail(`pool ${i} points outside RAM (${hex(pool)})`);
        const head = memory.read(at(pool), SUB_POOLS.HEADER_BYTES);
        if (!head) return fail(`pool ${i}'s header at ${hex(pool)} can't be read`);
        const count = head.readUInt32BE(SUB_POOLS.count);
        const first = head.readUInt32BE(SUB_POOLS.first);
        if (count === 0) continue;
        if (count > SUB_POOLS.MAX_ELEMENTS) return fail(`pool ${i} at ${hex(pool)} counts ${count} elements`);
        if (!isRamPtr(first)) return fail(`pool ${i}'s elements point outside RAM (${hex(first)})`);
        const elements = memory.read(at(first), count * SUB_POOLS.ELEMENT_STRIDE);
        if (!elements) return fail(`pool ${i}'s ${count} elements at ${hex(first)} can't be read`);
        for (let k = 0; k < count; k++) {
            const element = k * SUB_POOLS.ELEMENT_STRIDE;
            if (elements.readUInt8(element + SUB_POOLS.inUse) === 0) continue;
            const entry = heldEntry(elements, element + SUB_POOLS.actor);
            if (entry !== undefined) owned.add(entry);
        }
    }
    return true;
}

interface PlacementList {
    areaId: number;
    entriesAt: number;
    count: number;
    words: Bytes;
}

/** The active AreaSlot's placement list, or undefined unless the slot has the shape func_8006D508 gives it. */
function readPlacementList(memory: GameMemory): PlacementList | undefined {
    const slot = memory.read(at(YS.areaSlotPtr), 4)?.readUInt32BE(0);
    if (slot === undefined || !isRamPtr(slot)) return undefined;
    const head = memory.read(at(slot), AREA_SLOT.entries);
    if (!head) return undefined;
    const areaId = head.readUInt8(AREA_SLOT.areaId);
    const count = head.readInt16BE(AREA_SLOT.count);
    if (
        areaId >= ROM_TABLES.AREA_COUNT ||
        head.readUInt32BE(AREA_SLOT.gridPtr) !== slot + AREA_SLOT.grid ||
        head.readUInt32BE(AREA_SLOT.grid) !== slot + AREA_SLOT.count ||
        head.readUInt32BE(AREA_SLOT.entriesPtr) !== slot + AREA_SLOT.entries ||
        count < 0 ||
        count >= AREA_SLOT.MAX_ENTRIES
    ) {
        return undefined;
    }
    const entriesAt = slot + AREA_SLOT.entries;
    const words = memory.read(at(entriesAt), count * AREA_SLOT.ENTRY_STRIDE);
    return words ? { areaId, entriesAt, count, words } : undefined;
}

/*
 * A bit per entry out (ENTRY_OUT) in the list read before the pools and again after them, with no
 * actor on it in any pool. The game takes an entry out after it spawns the actor and puts it back before it
 * kills one, so an entry the pool read raced is in neither state twice: read once, a melon
 * coming on screen or going off it would flicker eaten.
 */
function readGoneEntries(memory: GameMemory, before: PlacementList, poolBuf: Bytes): YsGoneEntries | undefined {
    const owned = entriesWithActor(poolBuf);
    /* D_800C88E0 is read before the other pools: func_80048C00 gives the melon its holder's entry
     * before it clears the holder's, so one handed over between the reads is seen in one of them */
    if (!addSubPoolEntries(memory, owned)) return undefined;
    const after = memory.read(at(before.entriesAt), before.count * AREA_SLOT.ENTRY_STRIDE);
    if (!after) return undefined;
    const bits = new Array<number>(Math.ceil(before.count / 8)).fill(0);
    for (let k = 0; k < before.count; k++) {
        const word = k * AREA_SLOT.ENTRY_STRIDE;
        const out = before.words.readUInt32BE(word) === ENTRY_OUT && after.readUInt32BE(word) === ENTRY_OUT;
        if (!out || owned.has(before.entriesAt + word)) continue;
        const { index, mask } = goneBit(k);
        bits[index] = (bits[index] ?? 0) | mask;
    }
    return { areaId: before.areaId, bits };
}

function readRaw(memory: GameMemory): YsRaw | null {
    const scene = memory.read(at(YS.scene), 1);
    const choice = memory.read(at(YS.page), 2);
    const cleared = memory.read(at(YS.clearedLevels), 4);
    const fruit = memory.read(at(YS.fruitCount), 4);
    const melons = memory.read(at(YS.melons), 4);
    const score = memory.read(at(YS.score), 4);
    const luckyBuf = memory.read(at(YS.luckyFruit), 4);
    const specialBuf = memory.read(at(YS.specialHearts), 4);
    const yoshi = memory.read(at(YS.currentYoshi), 4 + YOSHIS * 4);
    if (!scene || !choice || !cleared || !fruit || !melons || !score || !yoshi) return null;
    /* boot memory is told from play by the scene byte (phaseOf), never by these values' range */
    const fruitCount = fruit.readInt32BE(0);
    const current = yoshi.readInt32BE(0);
    const petalsKnown = current >= 0 && current < YOSHIS;

    const rawLucky = luckyBuf?.readInt32BE(0);
    const luckyFruit = rawLucky !== undefined && rawLucky >= 0 && rawLucky <= 4 ? rawLucky : undefined;
    const specialHearts = specialBuf?.readInt32BE(0);

    const sceneNum = scene.readUInt8(0);
    const inLevel = sceneNum === SCENES.LEVEL;
    const placed = inLevel ? readPlacementList(memory) : undefined;
    const poolBuf = inLevel ? memory.read(at(YS.actorPool), ACTOR.SLOTS * ACTOR.STRIDE) : null;
    const liveRoom = inLevel ? readLiveRoom(memory, poolBuf) : undefined;
    const gone = placed && poolBuf ? readGoneEntries(memory, placed, poolBuf) : undefined;
    return {
        scene: sceneNum,
        page: choice.readUInt8(0),
        level: choice.readUInt8(1),
        clearedLevels: cleared.readUInt32BE(0),
        fruitCount,
        melons: melons.readInt32BE(0),
        score: score.readInt32BE(0),
        currentYoshi: current,
        ...(petalsKnown ? { petals: yoshi.readInt32BE(4 + current * 4) } : {}),
        ...(luckyFruit !== undefined ? { luckyFruit } : {}),
        ...(specialHearts !== undefined ? { specialHearts } : {}),
        ...(liveRoom ? { liveRoom } : {}),
        ...(gone ? { gone } : {}),
    };
}

export const ysSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'map_2d', 'inventory', 'stats', 'chat_chips'],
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
