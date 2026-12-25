import type { EnemyActor, GameState, Position3D } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { ADDRESSES as A, LEVEL_TOTALS as T, MOBJ as M, MOBJ_READ_BYTES, PLAYER as P, PLAYER_READ_BYTES, MS_SECRET, SECTOR } from './addresses.js';
import { monsterFight, NO_FIGHTS, readFights, type D64Fights } from './monster-health.js';
import { itemHereFlag, PICKUP_MOBJ_TYPES, secretSectorsSet } from './pickups.js';
import { MAPS, mapId } from './places.js';
import { keyedItemId } from '../table-key.js';

/*
 * Doom 64, US (ROM header NDME, version 0). Addresses from the reverse-engineered source and the
 * ROM's code (addresses.ts): the phase, the level and skill, and the status bar's health, armor,
 * ammo, keys and weapons, with the level's kills, items and secrets out of its totals; on the map,
 * the player's body (`players[0].mo`), the monsters still alive with their health and the pickups still lying (the
 * `mobjhead` ring), and which secret areas are still unfound (each sector's `MS_SECRET`).
 */

export const GAME_ID = 'doom-64';

/* soul and mega spheres stop at 200 (p_inter.c): the status bar's scale, not a bound on the read */
export const HEALTH_MAX = 200;
export const ARMOR_MAX = 200;
export const AMMO = ['bullets', 'shells', 'cells', 'rockets'] as const;
export type Ammo = (typeof AMMO)[number];
export const SKILLS = ['be-gentle', 'bring-it-on', 'i-own-doom', 'watch-me-die'] as const;
export const CARDS = ['blue_card', 'yellow_card', 'red_card', 'blue_skull', 'yellow_skull', 'red_skull'] as const;
export const WEAPONS = [
    'chainsaw',
    'fist',
    'pistol',
    'shotgun',
    'super_shotgun',
    'chaingun',
    'rocket_launcher',
    'plasma_rifle',
    'bfg_9000',
    'unmaker',
] as const;

/* the monsters, by mobjtype_t (doominfo.h, MT_DEMON1 .. MT_RESURRECTOR: the types spawned with
 * MF_COUNTKILL in doominfo.c) */
export const MONSTERS: ReadonlyMap<number, string> = new Map([
    [4, 'Demon'],
    [5, 'Spectre'],
    [6, 'Mancubus'],
    [7, 'Zombieman'],
    [8, 'Shotgun Guy'],
    [9, 'Imp'],
    [10, 'Nightmare Imp'],
    [11, 'Cacodemon'],
    [12, 'Baron of Hell'],
    [13, 'Hell Knight'],
    [14, 'Lost Soul'],
    [15, 'Arachnotron'],
    [16, 'Cyberdemon'],
    [17, 'Cyberdemon'],
    [18, 'Pain Elemental'],
    [19, 'Mother Demon'],
]);
/* mobj flags (doomdef.h): P_KillMobj clears MF_SHOOTABLE; MF_COUNTKILL marks a monster */
const MF_SHOOTABLE = 0x4;
const MF_COUNTKILL = 0x400000;
/* a pickup a monster dropped as it died (`MF_DROPPED`), not one the level placed */
const MF_DROPPED = 0x20000;
const MT_PLAYER = 0;
const FIXED_ONE = 65536;
const ANGLE_TURN = 2 ** 32;
/* far more things than any level holds (MAP13 places 506); a longer ring is a broken read */
const MAX_THINGS = 4096;
/* far more sectors than any level holds (a few hundred at most); more is a broken read */
const MAX_SECTORS = 4096;
const RDRAM = { start: 0x80000000, end: 0x80800000 } as const;

/* DrawerStatus (addresses.ts) */
const DRAWER = { none: 0, level: 1, storyText: 2, finale: 3 } as const;

/** players[0] as one poll reads it. */
export interface D64Player {
    /** players[0].mo: the player's body */
    mo: number;
    health: number;
    armor: number;
    cards: number[];
    artifacts: number;
    backpack: number;
    weapons: number[];
    ammo: Record<Ammo, number>;
    maxAmmo: Record<Ammo, number>;
    kills: number;
    items: number;
    secrets: number;
}

/** A mobj_t as one poll reads it; `address` is where it sits in RAM. */
export interface D64Mobj {
    address: number;
    x: number;
    y: number;
    z: number;
    angle: number;
    flags: number;
    player: number;
    type: number;
    /** the `state_t` it is in */
    state: number;
    health: number;
}

/** The level's totals so far: `totalkills`, `totalitems`, `totalsecret`. */
export interface D64Totals {
    kills: number;
    items: number;
    secrets: number;
}

/** What one poll reads. */
export interface D64Raw {
    drawerStatus: number;
    demoPlayback: number;
    skill: number;
    map: number;
    player: D64Player;
    /** players[0].mo, the mobjhead ring, the totals and each sector's flags: read only in a
     * level (DrawerStatus 1, no demo) */
    body: D64Mobj | null;
    things: D64Mobj[];
    fights: D64Fights;
    totals: D64Totals | null;
    sectorFlags: number[];
    /** the pickups' flags (itemHereFlag) seen in this level since it started, kept by the session */
    itemsSeen: readonly string[];
}

/* no inventory: players[0] is read only in a level (levelState), so elsewhere it's left out, not empty */
const base = (asOf: number): Omit<GameState, 'phase' | 'locationId'> => ({
    provenance: { source: 'ram', asOf },
    position: null,
    objectives: {},
    flags: {},
    counters: {},
});

/* demoplayback: only G_PlayDemoPtr sets it, to true then false (g_game.c), and no save holds it,
 * so another value is a wrong read */
function demoPlaybackOf(value: number): boolean {
    if (value !== 0 && value !== 1) throw new Error(`demoplayback is ${value}, not a boolean`);
    return value === 1;
}

/*
 * A player_t boolean the game reads as C truth: p_inter.c's `if (player->cards[card])`,
 * `if (player->weaponowned[weapon])` and `if (!player->backpack)`, p_spec.c's door checks and
 * st_main.c's key draw all test non-zero, so a hacked 2 is held, as the game treats it
 * (fail-loud.md, "The game's own value"; HACKED-01).
 */
const heldOf = (value: number): boolean => value !== 0;

/*
 * Health, armor, ammo, the maxima and the level's counts are shown as the game holds them, past
 * normal play's 200, its maxammo[] and the level's totals too: a hacked save's values are the
 * game's own (decided 2026-12-17, fail-loud.md).
 */

const LEVEL_COUNTS = ['kills', 'items', 'secrets'] as const;

/** Whether a count reads more than its total: a read torn by a load once, the game's own count if it persists. */
export const countOverTotal = (p: D64Player, totals: D64Totals | null): boolean => totals !== null && LEVEL_COUNTS.some(name => p[name] > totals[name]);

function checkTotals(totals: D64Totals | null): D64Totals {
    if (!totals) throw new Error('a level without its totals');
    return totals;
}

function inventoryOf(p: D64Player): string[] {
    const owned = <T extends string>(ids: readonly T[], values: number[], what: string) =>
        ids.filter((id, i) => {
            const value = values[i];
            if (value === undefined) throw new Error(`${what} ${id} was not read`);
            return heldOf(value);
        });
    return [
        ...owned(WEAPONS, p.weapons, 'weapon').map(w => `weapon_${w}`),
        ...owned(CARDS, p.cards, 'key').map(k => `key_${k}`),
        /* a bit past the three names no artifact: left out, the rest of the state kept */
        ...[1, 2, 3].filter(n => (p.artifacts >> (n - 1)) & 1).map(n => `artifact_${n}`),
        ...(heldOf(p.backpack) ? ['backpack'] : []),
    ];
}

/** The flags of the placed pickups lying in the level now (dropped ones aren't placed). */
export function presentItems(things: readonly D64Mobj[], levelId: string): string[] {
    return things
        .filter(m => PICKUP_MOBJ_TYPES.has(m.type) && !(m.flags & MF_DROPPED))
        .map(m => itemHereFlag(levelId, Math.trunc(m.x / FIXED_ONE), Math.trunc(m.y / FIXED_ONE), m.type));
}

/*
 * True while a pickup lies where it was placed, false once one seen this level is gone. One never
 * seen (taken before GameSlate attached, or not spawned yet) stays unknown, not "collected".
 */
function itemFlags(seen: readonly string[], present: readonly string[]): Record<string, boolean> {
    const here = new Set(present);
    return Object.fromEntries(seen.map(key => [key, here.has(key)]));
}

/* bit n set while sector n's MS_SECRET is: the game clears it as the player finds the secret */
function secretBits(sectorFlags: readonly number[]): number[] {
    const bytes = new Array<number>(Math.ceil(sectorFlags.length / 8)).fill(0);
    sectorFlags.forEach((flags, i) => {
        if (flags & MS_SECRET) bytes[i >> 3] = (bytes[i >> 3] ?? 0) | (1 << (i & 7));
    });
    return bytes;
}

/* world x is Doom x, y the height, z Doom y; the heading is Doom's angle (anticlockwise from east) */
const worldOf = (m: D64Mobj) => ({
    x: m.x / FIXED_ONE,
    y: m.z / FIXED_ONE,
    z: m.y / FIXED_ONE,
    headingDeg: ((m.angle >>> 0) / ANGLE_TURN) * 360,
});

function positionOf(body: D64Mobj | null): Position3D {
    if (!body) throw new Error('a level without the player\'s body (players[0].mo)');
    if (body.player !== A.player || body.type !== MT_PLAYER)
        throw new Error(`players[0].mo (0x${body.address.toString(16)}) is type ${body.type} of player 0x${body.player.toString(16)}, not the player's body`);
    return worldOf(body);
}

/** The monsters still alive, as map markers, each with its health. A counted kill of a type the table lacks throws. */
export function liveMonsters(things: readonly D64Mobj[], fights: D64Fights): EnemyActor[] {
    return things.flatMap(m => {
        if (!(m.flags & MF_COUNTKILL)) return [];
        const label = MONSTERS.get(m.type);
        if (!label) throw new Error(`thing 0x${m.address.toString(16)} counts as a kill but its type ${m.type} is no monster we know`);
        const alive = m.flags & MF_SHOOTABLE && m.health > 0;
        return alive ? [{ id: `mobj-${m.address.toString(16)}`, label, ...worldOf(m), ...monsterFight(m, fights) }] : [];
    });
}

function levelState(raw: D64Raw, asOf: number): GameState {
    if (!Number.isInteger(raw.map) || raw.map < 1 || raw.map > MAPS.length)
        throw new Error(`gamemap ${raw.map} is not a level (1..${MAPS.length})`);
    /* a gameskill past the four (a hacked game's) is held raw, `skill-<n>` (HACKED-02). It matches no
     * skill a thing is placed on, so the pins placed by skill read hidden: what the game spawns then is
     * unknown, as P_SpawnMapThing (DOOM64-RE, without ENABLE_NIGHTMARE) leaves its spawn bit unset (README) */
    const skill = SKILLS[raw.skill] ?? keyedItemId('skill', undefined, raw.skill);
    const p = raw.player;
    const totals = checkTotals(raw.totals);
    const counters: Record<string, number> = {
        health: p.health,
        armor: p.armor,
        kills: p.kills,
        items: p.items,
        secrets: p.secrets,
        killsTotal: totals.kills,
        itemsTotal: totals.items,
        secretsTotal: totals.secrets,
    };
    for (const name of AMMO) {
        counters[name] = p.ammo[name];
        counters[`${name}Max`] = p.maxAmmo[name];
    }
    const levelId = mapId(raw.map);
    return {
        ...base(asOf),
        phase: 'in_stage',
        locationId: levelId,
        difficulty: skill,
        position: positionOf(raw.body),
        enemies: liveMonsters(raw.things, raw.fights),
        inventory: inventoryOf(p),
        counters,
        flags: itemFlags(raw.itemsSeen, presentItems(raw.things, levelId)),
        flagSets: { [secretSectorsSet(levelId)]: secretBits(raw.sectorFlags) },
    };
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function d64State(raw: D64Raw, asOf: number): GameState {
    /* the title screen is a demo of level 33, and the attract demos play levels 3, 9, 17, 32 */
    if (demoPlaybackOf(raw.demoPlayback)) return { ...base(asOf), phase: 'title', locationId: 'menus' };
    switch (raw.drawerStatus) {
        case DRAWER.none:
            return { ...base(asOf), phase: 'menu', locationId: 'menus' };
        case DRAWER.storyText:
        case DRAWER.finale:
            return { ...base(asOf), phase: 'cutscene', locationId: 'story' };
        case DRAWER.level:
            return levelState(raw, asOf);
        default:
            throw new Error(`DrawerStatus ${raw.drawerStatus} is not one the game sets (0..3)`);
    }
}

const outsideRam = (address: number) => address < RDRAM.start || address + MOBJ_READ_BYTES > RDRAM.end;

function inRam(address: number, what: string): number {
    if (outsideRam(address)) throw new Error(`${what} 0x${address.toString(16)} is outside RAM`);
    return address;
}

/* one thing, and the next in the ring */
function readMobj(memory: GameMemory, address: number, what: string): { mobj: D64Mobj; next: number } | null {
    const b = memory.read(BigInt(inRam(address, what)), MOBJ_READ_BYTES);
    if (!b) return null;
    const mobj = {
        address,
        x: b.readInt32BE(M.x),
        y: b.readInt32BE(M.y),
        z: b.readInt32BE(M.z),
        angle: b.readUInt32BE(M.angle),
        flags: b.readUInt32BE(M.flags),
        player: b.readUInt32BE(M.player),
        type: b.readInt32BE(M.type),
        state: b.readUInt32BE(M.state),
        health: b.readInt32BE(M.health),
    };
    return { mobj, next: b.readUInt32BE(M.next) };
}

/* A walk of the ring: the things, memory that couldn't be read, or a link that breaks the ring. */
type RingWalk = { kind: 'things'; things: D64Mobj[] } | { kind: 'unreadable' } | { kind: 'broken'; reason: string };

const readRingStart = (memory: GameMemory) => memory.read(BigInt(A.mobjHead), M.next + 4)?.readUInt32BE(M.next);

/* the ring from mobjhead.next (`first`) back round to mobjhead (P_RunMobjBase's walk) */
function walkRing(memory: GameMemory, first: number | undefined): RingWalk {
    if (first === undefined) return { kind: 'unreadable' };
    const things: D64Mobj[] = [];
    for (let at = first; at !== A.mobjHead; ) {
        if (things.length >= MAX_THINGS) return { kind: 'broken', reason: `the mobjhead ring runs past ${MAX_THINGS} things` };
        if (outsideRam(at)) return { kind: 'broken', reason: `a thing in the mobjhead ring 0x${at.toString(16)} is outside RAM` };
        const read = readMobj(memory, at, 'a thing in the mobjhead ring');
        if (!read) return { kind: 'unreadable' };
        things.push(read.mobj);
        at = read.next;
    }
    return { kind: 'things', things };
}

/*
 * The emulator runs while the ring is walked, so a thing freed mid-walk can leave a link that
 * points out of RAM or round a loop. Such a walk is retried once from mobjhead; a ring broken
 * twice running is a wrong address, not a race.
 */
function readThings(memory: GameMemory, first: number): D64Mobj[] | null {
    let walk = walkRing(memory, first);
    if (walk.kind === 'broken') walk = walkRing(memory, readRingStart(memory));
    if (walk.kind === 'broken') throw new Error(`${walk.reason}, on two walks running`);
    return walk.kind === 'things' ? walk.things : null;
}

function readPlayer(memory: GameMemory): D64Player | null {
    const b = memory.read(BigInt(A.player), PLAYER_READ_BYTES);
    if (!b) return null;
    const ints = (offset: number, n: number) => Array.from({ length: n }, (_, i) => b.readInt32BE(offset + 4 * i));
    const byAmmo = (offset: number): Record<Ammo, number> => ({
        bullets: b.readInt32BE(offset),
        shells: b.readInt32BE(offset + 4),
        cells: b.readInt32BE(offset + 8),
        rockets: b.readInt32BE(offset + 12),
    });
    return {
        mo: b.readUInt32BE(P.mo),
        health: b.readInt32BE(P.health),
        armor: b.readInt32BE(P.armorPoints),
        cards: ints(P.cards, CARDS.length),
        artifacts: b.readInt32BE(P.artifacts),
        backpack: b.readInt32BE(P.backpack),
        weapons: ints(P.weaponOwned, WEAPONS.length),
        ammo: byAmmo(P.ammo),
        maxAmmo: byAmmo(P.maxAmmo),
        kills: b.readInt32BE(P.killCount),
        items: b.readInt32BE(P.itemCount),
        secrets: b.readInt32BE(P.secretCount),
    };
}

function readTotals(memory: GameMemory): D64Totals | null {
    const b = memory.read(BigInt(A.levelTotals), T.items + 4);
    if (!b) return null;
    const totals = { kills: b.readInt32BE(T.kills), items: b.readInt32BE(T.items), secrets: b.readInt32BE(T.secrets) };
    if (totals.kills < 0 || totals.items < 0 || totals.secrets < 0) throw new Error(`a level total is negative: ${JSON.stringify(totals)}`);
    return totals;
}

/* each sector's flags, in one read of the sectors array */
function readSectorFlags(memory: GameMemory): number[] | null {
    const head = memory.read(BigInt(A.sectors), 4)?.readUInt32BE(0);
    const count = memory.read(BigInt(A.numSectors), 4)?.readInt32BE(0);
    if (head === undefined || count === undefined) return null;
    if (count < 1 || count > MAX_SECTORS) throw new Error(`numsectors ${count} is outside 1..${MAX_SECTORS}`);
    const bytes = count * SECTOR.strideBytes;
    if (head < RDRAM.start || head + bytes > RDRAM.end) throw new Error(`sectors 0x${head.toString(16)} (${count}) is outside RAM`);
    const b = memory.read(BigInt(head), bytes);
    if (!b) return null;
    return Array.from({ length: count }, (_, i) => b.readUInt32BE(i * SECTOR.strideBytes + SECTOR.flags));
}

type LevelReads = Pick<D64Raw, 'body' | 'things' | 'fights' | 'totals' | 'sectorFlags'>;

/* in a level, the player's body, the ring, the totals and the sectors; elsewhere none is the level's */
function readLevelThings(memory: GameMemory, player: D64Player, first: number): LevelReads | null {
    const body = readMobj(memory, player.mo, 'players[0].mo');
    const things = readThings(memory, first);
    const fights = things && readFights(memory, things);
    const totals = readTotals(memory);
    const sectorFlags = readSectorFlags(memory);
    return body && things && fights && totals && sectorFlags ? { body: body.mobj, things, fights, totals, sectorFlags } : null;
}

/** One poll's reads, and which instance of the level they are of (`end_time`). */
interface Read {
    raw: Omit<D64Raw, 'itemsSeen'>;
    endTime: number;
}

/*
 * The game runs while it is read: a level that ends or reloads between the first word and the
 * last (DrawerStatus or end_time changed) leaves a torn read, which polls nothing.
 */
function readRaw(memory: GameMemory): Read | null {
    const word = (address: number) => memory.read(BigInt(address), 4)?.readInt32BE(0);
    const endTime = word(A.endTime);
    const drawerStatus = word(A.drawerStatus);
    const demoPlayback = word(A.demoPlayback);
    const skill = word(A.gameSkill);
    const map = word(A.gameMap);
    const first = readRingStart(memory);
    const player = readPlayer(memory);
    if (endTime === undefined || drawerStatus === undefined || demoPlayback === undefined || skill === undefined || map === undefined || first === undefined || !player)
        return null;
    const inLevel = drawerStatus === DRAWER.level && demoPlayback === 0;
    const level = inLevel ? readLevelThings(memory, player, first) : { body: null, things: [], fights: NO_FIGHTS, totals: null, sectorFlags: [] };
    if (!level || word(A.drawerStatus) !== drawerStatus || word(A.endTime) !== endTime) return null;
    return { raw: { drawerStatus, demoPlayback, skill, map, player, ...level }, endTime };
}

/*
 * A session's memory between polls: the pickups seen in the level instance now played (a new
 * instance, a death's reload included, starts a new list; so does any poll outside a level), and
 * the instance whose last poll read a count over its total.
 */
function d64Session(memory: GameMemory) {
    const fresh = () => ({ instance: '', items: new Set<string>() });
    let seen = fresh();
    let overTotalIn = '';
    return {
        poll: (): GameState | null => {
            const read = readRaw(memory);
            if (!read?.raw.body) {
                seen = fresh();
                overTotalIn = '';
                return read ? d64State({ ...read.raw, itemsSeen: [] }, Date.now()) : null;
            }
            const { raw } = read;
            const instance = `${raw.map}:${read.endTime}`;
            if (instance !== seen.instance) seen = { instance, items: new Set() };
            /* once is a read torn by a load, dropped; still over on the next poll in that instance, it is the game's count, shown */
            if (!countOverTotal(raw.player, raw.totals)) overTotalIn = '';
            else if (overTotalIn !== instance) {
                overTotalIn = instance;
                return null;
            }
            for (const key of presentItems(raw.things, mapId(raw.map))) seen.items.add(key);
            return d64State({ ...raw, itemsSeen: [...seen.items] }, Date.now());
        },
        close: () => undefined,
    };
}

export const d64Source: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'map_2d', 'stats', 'inventory', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NDME.0', { region: 'doom64-us (DOOM64-RE addresses)' }]]),
    executableHints: [],
    createSession: d64Session,
};
