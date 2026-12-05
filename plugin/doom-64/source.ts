import type { EnemyActor, GameState, Position3D } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { ADDRESSES as A, MOBJ as M, MOBJ_READ_BYTES, PLAYER as P, PLAYER_READ_BYTES } from './addresses.js';
import { MAPS, mapId } from './places.js';

/*
 * Doom 64, US (ROM header NDME, version 0). Addresses from the reverse-engineered source and the
 * ROM's code (addresses.ts): the phase, the level and skill, and the status bar's health, armor,
 * ammo, keys and weapons, with the level's kills, items and secrets; on the map, the player's body
 * (`players[0].mo`) and the monsters still alive (the `mobjhead` ring).
 */

export const GAME_ID = 'doom-64';

/* soul and mega spheres stop at 200 (p_inter.c), damage at 0 */
export const HEALTH_MAX = 200;
export const ARMOR_MAX = 200;
export const AMMO = ['bullets', 'shells', 'cells', 'rockets'] as const;
export type Ammo = (typeof AMMO)[number];
/* maxammo[] before a backpack doubles it (p_inter.c) */
const BASE_MAX_AMMO = { bullets: 200, shells: 50, cells: 300, rockets: 50 } as const satisfies Record<Ammo, number>;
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
const ARTIFACT_COUNT = 3;

/* the monsters, by mobjtype_t (doominfo.h, MT_DEMON1 .. MT_RESURRECTOR: the types spawned with
 * MF_COUNTKILL in doominfo.c) */
const MONSTERS: ReadonlyMap<number, string> = new Map([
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
const MT_PLAYER = 0;
const FIXED_ONE = 65536;
const ANGLE_TURN = 2 ** 32;
/* far more things than any level holds (MAP13 places 506); a longer ring is a broken read */
const MAX_THINGS = 4096;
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
    health: number;
}

/** What one poll reads. */
export interface D64Raw {
    drawerStatus: number;
    demoPlayback: number;
    skill: number;
    map: number;
    player: D64Player;
    /** players[0].mo and the mobjhead ring: read only in a level (DrawerStatus 1, no demo) */
    body: D64Mobj | null;
    things: D64Mobj[];
}

const base = (asOf: number): Omit<GameState, 'phase' | 'locationId'> => ({
    provenance: { source: 'ram', asOf },
    position: null,
    inventory: [],
    objectives: {},
    flags: {},
    counters: {},
});

function boolOf(value: number, what: string): boolean {
    if (value !== 0 && value !== 1) throw new Error(`${what} is ${value}, not a boolean`);
    return value === 1;
}

function checkPlayer(p: D64Player): void {
    if (p.health < 0 || p.health > HEALTH_MAX) throw new Error(`health ${p.health} is outside 0..${HEALTH_MAX}`);
    if (p.armor < 0 || p.armor > ARMOR_MAX) throw new Error(`armor ${p.armor} is outside 0..${ARMOR_MAX}`);
    const doubled = boolOf(p.backpack, 'the backpack') ? 2 : 1;
    for (const name of AMMO) {
        const max = BASE_MAX_AMMO[name] * doubled;
        if (p.maxAmmo[name] !== max) throw new Error(`max ${name} ${p.maxAmmo[name]} isn't ${max}`);
        const ammo = p.ammo[name];
        if (ammo < 0 || ammo > max) throw new Error(`${name} ${ammo} is outside 0..${max}`);
    }
    if (p.artifacts >>> ARTIFACT_COUNT !== 0) throw new Error(`artifact bits ${p.artifacts} past the three`);
    if (p.kills < 0 || p.items < 0 || p.secrets < 0) throw new Error('a level count is negative');
}

function inventoryOf(p: D64Player): string[] {
    /* a missing flag reads as -1, which boolOf refuses */
    const owned = <T extends string>(ids: readonly T[], values: number[], what: string) =>
        ids.filter((id, i) => boolOf(values[i] ?? -1, `${what} ${id}`));
    return [
        ...owned(WEAPONS, p.weapons, 'weapon').map(w => `weapon_${w}`),
        ...owned(CARDS, p.cards, 'key').map(k => `key_${k}`),
        ...[1, 2, 3].filter(n => (p.artifacts >> (n - 1)) & 1).map(n => `artifact_${n}`),
        ...(p.backpack === 1 ? ['backpack'] : []),
    ];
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

/** The monsters still alive, as map markers. A counted kill of a type the table lacks throws. */
export function liveMonsters(things: readonly D64Mobj[]): EnemyActor[] {
    return things.flatMap(m => {
        if (!(m.flags & MF_COUNTKILL)) return [];
        const label = MONSTERS.get(m.type);
        if (!label) throw new Error(`thing 0x${m.address.toString(16)} counts as a kill but its type ${m.type} is no monster we know`);
        const alive = m.flags & MF_SHOOTABLE && m.health > 0;
        return alive ? [{ id: `mobj-${m.address.toString(16)}`, label, ...worldOf(m) }] : [];
    });
}

function levelState(raw: D64Raw, asOf: number): GameState {
    if (!Number.isInteger(raw.map) || raw.map < 1 || raw.map > MAPS.length)
        throw new Error(`gamemap ${raw.map} is not a level (1..${MAPS.length})`);
    const skill = SKILLS[raw.skill];
    if (skill === undefined) throw new Error(`gameskill ${raw.skill} is not one of the four skills`);
    const p = raw.player;
    checkPlayer(p);
    const counters: Record<string, number> = {
        health: p.health,
        armor: p.armor,
        kills: p.kills,
        items: p.items,
        secrets: p.secrets,
    };
    for (const name of AMMO) {
        counters[name] = p.ammo[name];
        counters[`${name}Max`] = p.maxAmmo[name];
    }
    return {
        ...base(asOf),
        phase: 'in_stage',
        locationId: mapId(raw.map),
        difficulty: skill,
        position: positionOf(raw.body),
        enemies: liveMonsters(raw.things),
        inventory: inventoryOf(p),
        counters,
    };
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function d64State(raw: D64Raw, asOf: number): GameState {
    /* the title screen is a demo of level 33, and the attract demos play levels 3, 9, 17, 32 */
    if (boolOf(raw.demoPlayback, 'demoplayback')) return { ...base(asOf), phase: 'title', locationId: 'menus' };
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

/* in a level, the player's body and the ring; elsewhere neither is the level's */
function readLevelThings(memory: GameMemory, player: D64Player, first: number): Pick<D64Raw, 'body' | 'things'> | null {
    const body = readMobj(memory, player.mo, 'players[0].mo');
    const things = readThings(memory, first);
    return body && things ? { body: body.mobj, things } : null;
}

function readRaw(memory: GameMemory): D64Raw | null {
    const word = (address: number) => memory.read(BigInt(address), 4)?.readInt32BE(0);
    const drawerStatus = word(A.drawerStatus);
    const demoPlayback = word(A.demoPlayback);
    const skill = word(A.gameSkill);
    const map = word(A.gameMap);
    const first = readRingStart(memory);
    const player = readPlayer(memory);
    if (drawerStatus === undefined || demoPlayback === undefined || skill === undefined || map === undefined || first === undefined || !player)
        return null;
    const inLevel = drawerStatus === DRAWER.level && demoPlayback === 0;
    const level = inLevel ? readLevelThings(memory, player, first) : { body: null, things: [] };
    return level ? { drawerStatus, demoPlayback, skill, map, player, ...level } : null;
}

export const d64Source: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'map_2d', 'stats', 'inventory', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NDME.0', { region: 'doom64-us (DOOM64-RE addresses)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? d64State(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};
