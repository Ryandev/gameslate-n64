import type { EnemyActor, GameState, NpcActor } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { BOSSES_BEATEN, bossFlag, Q64_BOSSES } from './bosses.js';
import { EMPTY_SLOT, pouchCounts, pouchItemId } from './items.js';
import { Q64_MAPS } from './maps.js';

/*
 * Quest 64, US (ROM header NETE, version 0). The Rainchus/Quest64-Decomp decompilation builds this
 * ROM (sha1 91b96e93…); addresses, offsets and the player struct's size (0x4C) come from
 * tools/q64-addresses.json through `gameslate-plugin addresses`, map names from
 * tools/gen-q64-maps.mjs. Checked live on 2026-11-30 against the status screen (README).
 */

export const GAME_ID = 'quest-64';

/** gGameMode (src/1850.c: MODE_GAMEPLAY 1 … MODE_CREDITS 5; defined there, not in a header) */
export const MODE = { GAMEPLAY: 1, PAUSED: 2, TITLE: 3, SPLASH: 4, CREDITS: 5 } as const;
/** gGameState bit set while a message box is up, a conversation or an item found (src/1850.c;
 * live: set while the Abbott speaks) */
const STATE_MESSAGE = 2;
/** gGameState bit set until func_80001800 finishes loading a map, posrot, NPCs and enemies
 * (also still set on the Title Screen's Controller Pak Load/Delete menu, which uses MODE.PAUSED) */
const STATE_LOADING = 0x40;
const ELEMENT_COUNT = 4;
/* Vec3f: three f32 */
const VEC3_BYTES = 12;
const DEG_PER_RAD = 180 / Math.PI;

/*
 * The people in the current submap: func_800080E8 spawns them (MapData.unk38's list, those whose
 * submap is gNextSubmap) into gNPCData's slots in order, 0x84 bytes each, and counts them in
 * D_8007BCE4; the per-frame update (func_80007B64) walks that many slots. Each slot's PosRot is at
 * +0x14 (the spawn copies x, z and the facing to +0x14, +0x1C and +0x24, the floor height to +0x18).
 */
const NPC_COUNT = 0x8007bce4;
const NPC_BYTES = 0x84;
/* gNPCData is 0x840 bytes (symbol_addrs.txt) */
const NPC_SLOTS = 16;
const NPC_POSROT = 0x14;
/* PosRot: pos (Vec3f), then rot (Vec3f): rot.y is 0x10 in */
const POSROT_ROT_Y = 0x10;
/*
 * The monsters in a battle: D_8007C998 holds six EnemyAction slots (func_80008BB0 marks all six
 * empty with battleData.monster_id = -1), and D_8007C990 counts the live ones; func_80008C20 runs
 * that many, skipping empty slots.
 */
const ENEMY_COUNT = 0x8007c990;
const ENEMIES = 0x8007c998;
const ENEMY_SLOTS = 6;
const NO_MONSTER = -1;
/*
 * The bosses' rows, one each in gBossData's order, that func_8000B7DC (from the ROM: 0x8000B808)
 * points a boss's slot at. A boss stands apart (D_8007D1A8) until its battle starts, which puts it in
 * the first slot (0x8001C978), so a boss in a slot is one being fought. No symbol file names them.
 */
const BOSS_ROWS = 0x803a9f20;
const BOSS_COUNT = 8;

/*
 * The experience each spirit level takes, an s32 a level. The battle's end (0x800078FC, in the ROM)
 * takes `[level]` off `exp` once it is that much and raises `spiritLevel`, so `exp` counts this level
 * alone; the status screen's bar (0x80029A1C) is exp * 100 / `[level]`. From level 98 on the same code
 * sets `exp` to 0: there is no more to earn. No symbol file names the table.
 */
const EXP_TABLE = 0x80053d3c;
const TOP_LEVEL = 98;

/** What one poll reads. */
export interface Q64Raw {
    mode: number;
    state: number;
    map: number;
    submap: number;
    day: number;
    hp: number;
    maxHp: number;
    mp: number;
    maxMp: number;
    agility: number;
    defense: number;
    exp: number;
    /** what this spirit level takes; null from the top level on */
    expStep: number | null;
    /** levels of the four elements; which byte is which element isn't settled yet (README) */
    elements: number[];
    /** gPlayerData1.posrot.pos */
    pos: [number, number, number];
    /** gPlayerData1.posrot.rot.y, radians: Brian faces (sin, cos) of it in world x/z */
    heading: number;
    /** the submap's people: pos and rot.y */
    npcs: RawActor[];
    /** a battle's monsters */
    enemies: RawMonster[];
    /** D_8007D19C: bit i set once boss i is beaten (bosses.ts) */
    bossesBeaten: number;
    /** gInventory: an item code per slot, EMPTY_SLOT where there is none (items.ts) */
    pouch: number[];
}

/** The pouch's items, each once, in the order the menu lists them (first slot first). */
export function pouchOf(slots: readonly number[]): string[] {
    const ids = slots.filter(code => code !== EMPTY_SLOT).map(pouchItemId);
    return [...new Set(ids)];
}

export interface RawActor {
    pos: [number, number, number];
    heading: number;
}

/** A battle's monster: its slot's currHP, and the maxHP of the row its kind has, which it is spawned
 * with (func_80008FE0) and healed up to. The slot's own field at 0xC, `maxHP` in the decomp, is its
 * magic: Drain Magic takes from it (0x800167F4). */
export interface RawMonster extends RawActor {
    /** which of the six slots: its own while it lives, as the game never moves one */
    slot: number;
    boss: boolean;
    hp: number;
    maxHp: number;
}

/* a felled monster keeps its slot while it falls, with 0 left */
function monstersOf(raw: readonly RawMonster[], roomId: number): EnemyActor[] {
    return raw
        .filter(m => m.hp > 0)
        .map(m => ({
            id: `monster-${m.slot}`,
            label: m.boss ? 'Boss' : 'Monster',
            ...at(m.pos, m.heading),
            roomId,
            health: { left: m.hp, ...(m.maxHp > 0 ? { full: m.maxHp } : {}) },
            ...(m.boss ? { boss: true } : {}),
        }));
}

/** What the next spirit level still needs, and how much this one takes; 0 left at the top. */
function nextLevel({ exp, expStep }: Pick<Q64Raw, 'exp' | 'expStep'>): Record<string, number> {
    if (expStep === null) return { expToNext: 0 };
    const left = expStep - exp;
    /* earned, and the level not yet given: nothing true to say until it is */
    return left > 0 ? { expToNext: left, expStep } : {};
}

function phaseOf(mode: number, state: number, map: number): GameState['phase'] {
    if (mode === MODE.GAMEPLAY || mode === MODE.PAUSED) {
        if ((state & STATE_LOADING) !== 0 || map < 0) return mode === MODE.PAUSED ? 'menu' : 'loading';
        return mode === MODE.GAMEPLAY ? 'in_stage' : 'paused';
    }
    /* the splash runs the story intro, and the title returns to it when left alone (src/1850.c) */
    if (mode === MODE.TITLE || mode === MODE.SPLASH) return 'title';
    if (mode === MODE.CREDITS) return 'cutscene';
    return 'loading';
}

const at = (pos: [number, number, number], heading: number) => ({ x: pos[0], y: pos[1], z: pos[2], headingDeg: heading * DEG_PER_RAD });

function peopleOf(raw: readonly RawActor[], roomId: number): NpcActor[] {
    return raw.map((a, i) => ({ id: `npc-${i}`, label: 'Villager', ...at(a.pos, a.heading), roomId }));
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function q64State(raw: Q64Raw, asOf: number): GameState {
    const phase = phaseOf(raw.mode, raw.state, raw.map);
    const inGame = phase === 'in_stage' || phase === 'paused';
    const actors: Pick<GameState, 'npcs' | 'enemies'> = inGame
        ? {
              npcs: peopleOf(raw.npcs, raw.submap),
              enemies: monstersOf(raw.enemies, raw.submap),
          }
        : {};
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId: inGame ? (Q64_MAPS.get(raw.map)?.[0] ?? `map-${raw.map}`) : 'menus',
        /* the submap is the room; GameState keeps a room only inside position */
        position: inGame ? { ...at(raw.pos, raw.heading), roomId: raw.submap } : null,
        ...actors,
        /* the pouch, in the game only: left out at the menus (not tracked) */
        ...(inGame ? { inventory: pouchOf(raw.pouch) } : {}),
        objectives: {},
        flags: inGame
            ? {
                  messageBox: (raw.state & STATE_MESSAGE) !== 0,
                  ...Object.fromEntries(Q64_BOSSES.map(b => [bossFlag(b), (raw.bossesBeaten & (1 << b.index)) !== 0])),
              }
            : {},
        counters: inGame
            ? {
                  hp: raw.hp,
                  maxHp: raw.maxHp,
                  mp: raw.mp,
                  maxMp: raw.maxMp,
                  agility: raw.agility,
                  defense: raw.defense,
                  exp: raw.exp,
                  ...nextLevel(raw),
                  spirits: raw.elements.reduce((sum, n) => sum + n, 0),
                  day: raw.day,
                  ...pouchCounts(raw.pouch),
              }
            : {},
    };
}

const addr = (address: number) => BigInt(address);
const P = 'PlayerMainData';

const vec3 = (b: { readFloatBE(o: number): number }, o: number): [number, number, number] => [b.readFloatBE(o), b.readFloatBE(o + 4), b.readFloatBE(o + 8)];

/* the first `count` slots (count from the game, checked against the slots there are) */
function readNpcs(memory: GameMemory): RawActor[] | null {
    const n = memory.read(addr(NPC_COUNT), 4)?.readInt32BE(0);
    const slots = memory.read(addr(S.gNPCData), NPC_BYTES * NPC_SLOTS);
    if (n === undefined || !slots) return null;
    if (n < 0 || n > NPC_SLOTS) throw new Error(`Quest 64 counts ${n} people in ${NPC_SLOTS} slots`);
    return Array.from({ length: n }, (_, i) => {
        const o = i * NPC_BYTES + NPC_POSROT;
        return { pos: vec3(slots, o), heading: slots.readFloatBE(o + POSROT_ROT_Y) };
    });
}

/* the live slots, as many as the game counts */
function readEnemies(memory: GameMemory): RawMonster[] | null {
    const n = memory.read(addr(ENEMY_COUNT), 4)?.readInt32BE(0);
    const slots = memory.read(addr(ENEMIES), SIZES.EnemyAction * ENEMY_SLOTS);
    if (n === undefined || !slots) return null;
    if (n < 0 || n > ENEMY_SLOTS) throw new Error(`Quest 64 counts ${n} monsters in ${ENEMY_SLOTS} slots`);
    const out: RawMonster[] = [];
    for (let i = 0; i < ENEMY_SLOTS && out.length < n; i++) {
        const slot = i * SIZES.EnemyAction;
        const b = slot + O['EnemyAction.battleData'];
        if (slots.readInt16BE(b + O['MonsterBattleData.monster_id']) === NO_MONSTER) continue;
        const o = b + O['MonsterBattleData.posrot'];
        const row = slots.readUInt32BE(slot + O['EnemyAction.monBaseData']);
        const maxHp = memory.read(addr(row + O['MonsterBaseData.maxHP']), 2)?.readUInt16BE(0);
        if (maxHp === undefined) return null;
        out.push({
            pos: vec3(slots, o),
            heading: slots.readFloatBE(o + POSROT_ROT_Y),
            hp: slots.readUInt16BE(slot + O['EnemyAction.currHP']),
            maxHp,
            slot: i,
            boss: row >= BOSS_ROWS && row < BOSS_ROWS + BOSS_COUNT * SIZES.MonsterBaseData,
        });
    }
    return out;
}

/* this level's row of the table; undefined when it can't be read */
function readExpStep(memory: GameMemory, level: number): number | null | undefined {
    if (level >= TOP_LEVEL) return null;
    return memory.read(addr(EXP_TABLE + level * 4), 4)?.readInt32BE(0);
}

function readRaw(memory: GameMemory): Q64Raw | null {
    const mode = memory.read(addr(S.gGameMode), 2);
    const state = memory.read(addr(S.gGameState), 4);
    /* symbol_addrs.txt names 0x80084EE4 / 0x80084EE8 gNextMap / gNextSubmap, but func_8000BD10
     * copies the staged map/submap INTO them on load and every runtime system (func_8000EE60
     * walls, func_800080E8 NPCs, Controller Pak saves) reads them as the active loaded map */
    const map = memory.read(addr(S.gNextMap), 4);
    const submap = memory.read(addr(S.gNextSubmap), 4);
    const day = memory.read(addr(S.gCurrentDay), 2);
    const p = memory.read(addr(S.gPlayerMainData), SIZES.PlayerMainData);
    const expStep = p ? readExpStep(memory, p.readUInt8(O[`${P}.spiritLevel`])) : undefined;
    const pos = memory.read(addr(S.gPlayerData1 + O['PlayerPosData.posrot']), VEC3_BYTES);
    const heading = memory.read(addr(S.gPlayerData1 + O['PlayerPosData.posrot.rot.y']), 4);
    const npcs = readNpcs(memory);
    const enemies = readEnemies(memory);
    const bosses = memory.read(addr(BOSSES_BEATEN), 1);
    const pouch = memory.read(addr(S.gInventory), C.INVENTORY_BYTES);
    /* a half-read state is no state */
    if (!mode || !state || !map || !submap || !day || !p || expStep === undefined || !pos || !heading || !npcs || !enemies || !bosses || !pouch) return null;
    return {
        mode: mode.readUInt16BE(0),
        state: state.readInt32BE(0),
        map: map.readInt32BE(0),
        submap: submap.readInt32BE(0),
        day: day.readUInt16BE(0),
        hp: p.readUInt16BE(O[`${P}.currHP`]),
        maxHp: p.readUInt16BE(O[`${P}.maxHP`]),
        mp: p.readUInt16BE(O[`${P}.currMP`]),
        maxMp: p.readUInt16BE(O[`${P}.maxMP`]),
        agility: p.readUInt16BE(O[`${P}.agi`]),
        defense: p.readUInt16BE(O[`${P}.def`]),
        exp: p.readInt32BE(O[`${P}.exp`]),
        expStep,
        elements: Array.from({ length: ELEMENT_COUNT }, (_, i) => p.readUInt8(O[`${P}.elements`] + i)),
        pos: vec3(pos, 0),
        heading: heading.readFloatBE(0),
        npcs,
        enemies,
        bossesBeaten: bosses.readUInt8(0),
        pouch: Array.from({ length: C.INVENTORY_BYTES }, (_, i) => pouch.readUInt8(i)),
    };
}

export const q64Source: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'map_2d', 'inventory', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NETE.0', { region: 'quest64-us (decomp, matching sha1)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? q64State(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};
