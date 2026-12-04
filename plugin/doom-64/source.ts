import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { ADDRESSES as A, PLAYER as P, PLAYER_READ_BYTES } from './addresses.js';
import { MAPS, mapId } from './places.js';

/*
 * Doom 64, US (ROM header NDME, version 0). Addresses from the reverse-engineered source and the
 * ROM's code (addresses.ts). A first cut: the phase, the level and skill, and the status bar's
 * health, armor, ammo, keys and weapons, with the level's kills, items and secrets.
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

/* DrawerStatus (addresses.ts) */
const DRAWER = { none: 0, level: 1, storyText: 2, finale: 3 } as const;

/** players[0] as one poll reads it. */
export interface D64Player {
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

/** What one poll reads. */
export interface D64Raw {
    drawerStatus: number;
    demoPlayback: number;
    skill: number;
    map: number;
    player: D64Player;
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

function readRaw(memory: GameMemory): D64Raw | null {
    const word = (address: number) => memory.read(BigInt(address), 4)?.readInt32BE(0);
    const drawerStatus = word(A.drawerStatus);
    const demoPlayback = word(A.demoPlayback);
    const skill = word(A.gameSkill);
    const map = word(A.gameMap);
    const player = readPlayer(memory);
    if (drawerStatus === undefined || demoPlayback === undefined || skill === undefined || map === undefined || !player)
        return null;
    return { drawerStatus, demoPlayback, skill, map, player };
}

export const d64Source: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'stats', 'inventory', 'chat_chips'],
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
