import type { GamePhase, GameState, Position3D } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { ADDRESSES as A, GAME_STATE_MANAGER as GSM, PLAYER_MODEL as PM } from './addresses.js';
import { type CvlodEnemy, enemyDots, readEnemies } from './enemies.js';
import { COORD_MAX, hex, RAM_END, RAM_START } from './ram.js';
import { countId, ITEM_READ_BYTES, ITEM_READ_START, ITEMS } from './items.js';
import { EVENT_FLAGS_SET, SAVE_FLAGS_SET } from './pins.js';
import { locationOf, MAP_MAX } from './places.js';

/*
 * Castlevania: Legacy of Darkness, US (ROM header ND4E, version 0). Addresses from a TAS replay,
 * each with its evidence (addresses.ts): the game's state (play, the opening, the menus), the
 * stage, the character, health, the status, red jewels, gold, the player's position and facing in the room he is in,
 * and the save's event flags and difficulty bits the item pins read.
 */

export const GAME_ID = 'castlevania-legacy-of-darkness';

export { locationOf } from './places.js';

/* the health bar is full at 10000 (addresses.ts) */
export const HEALTH_MAX = 10000;

/* addresses.ts `GAME_STATE_MANAGER`: the game's state id while the player plays */
const GAMEPLAY = 3;

/*
 * What each other state id shows (addresses.ts `GAME_STATE_MANAGER`). 9 is named by the header
 * alone; 2 has no name, so it throws like any id past these.
 */
const SCREENS: ReadonlyMap<number, Extract<GamePhase, 'title' | 'menu' | 'cutscene'>> = new Map([
    [1, 'title'] /* the Konami logos */,
    [4, 'title'] /* the Controller Pak warning */,
    [5, 'cutscene'] /* the opening, the title art at its end included */,
    [6, 'title'] /* the title screen */,
    [7, 'title'] /* the attract demo: the game plays itself */,
    [8, 'title'] /* the save-data menu, file select, difficulty and player select */,
    [9, 'menu'] /* options */,
    [10, 'cutscene'] /* the ending's credits */,
    [11, 'menu'] /* game over */,
    [12, 'title'] /* the Expansion Pak screen */,
]);

/*
 * The last sub-weapon id: the runs showed 0 (none), 1 (the knife, live) and 4 (the axe, the TAS),
 * and the game has four sub-weapons (knife, holy water, cross, axe; the sister game's decomp
 * numbers them 1 to 4), so an id past 4 is a wrong read. Which of 2 and 3 is which no run showed.
 */
export const SUB_WEAPON_MAX = 4;

/** The character in play, by the save's id (addresses.ts `character`); each one checked on screen. */
export const CHARACTERS: Readonly<Record<string, string>> = { '0': 'Reinhardt', '1': 'Carrie', '2': 'Cornell', '3': 'Henry' };

/*
 * The most the HUD can show: it draws gold in five digits ("00000" in TAS 10360S's play frames,
 * BizHawk's screenshots at 12000 and 15000). The game's own cap wasn't found (the
 * sister game's decomp, k64ret/cv64, leaves its gold routine undecompiled, and no run has filled
 * the count), so this is the HUD's bound: a read past it is a wrong address.
 */
export const GOLD_MAX = 99999;

/*
 * The sub-weapons whose corner digit a run has checked against the HUD: the axe (TAS 10360S). The
 * knife's never was (addresses.ts `powerUp`), so its digit isn't sent.
 */
export const POWER_UP_CHECKED: ReadonlySet<number> = new Set([4]);

/* the box's corner digit runs 1 to 3; memory holds it less one (addresses.ts `powerUp`) */
export const POWER_UP_MAX = 3;

/*
 * The status byte's bits the HUD names (addresses.ts `status`, each poked and held in TAS 10360S):
 * 0x08 poison, 0x04 vampirism, and the two together its combined word.
 */
export const STATUS_POISON = 0x08;
export const STATUS_VAMP = 0x04;

/*
 * The bits the HUD showed as good, each held alone in a poke run (addresses.ts `status`): 0x01,
 * 0x02, 0x10, 0x20, 0x40 and 0x80 (which also emptied the health bar into a game over). Only
 * these are dropped; a bit outside them and the two named would reach the Status line unnamed
 * and throw (pack.ts), but with these eight every bit of the byte has been checked.
 */
export const STATUS_GOOD_BITS = 0x01 | 0x02 | 0x10 | 0x20 | 0x40 | 0x80;

/** The status counter: the byte less the bits the HUD shows as good; 0 when it shows good. */
export const statusOf = (byte: number): number => byte & ~STATUS_GOOD_BITS;

/* the game's clock: hours 0-23, minutes 0-59 */
const HOURS_PER_DAY = 24;
const MINUTES_PER_HOUR = 60;

/* a full turn of the model's u16 yaw */
const YAW_TURN = 65536;

/** The player's model: world position (y up) and the game's yaw (addresses.ts `PLAYER_MODEL`). */
export interface CvlodPlayer {
    x: number;
    y: number;
    z: number;
    yaw: number;
}

/** What one poll reads. */
export interface CvlodRaw {
    /* the game's state id, negated while a change to it is pending; null at boot, before the manager exists */
    gameState: number | null;
    /* the map the game is going to (addresses.ts `map`) */
    map: number;
    /* the map the player is in */
    currentMap: number;
    health: number;
    jewels: number;
    /* addresses.ts `gold` */
    gold: number;
    /* addresses.ts `subWeapon`: 0 for none */
    subWeapon: number;
    /* addresses.ts `powerUp`: the HUD's digit less one */
    powerUp: number;
    hour: number;
    minute: number;
    /* addresses.ts `character`: the character only in play */
    character: number;
    /* addresses.ts `status`: the status byte, every bit */
    status: number;
    /* items.ts's rows: how many of each are carried, by item id */
    items: Readonly<Record<string, number>>;
    /* addresses.ts `eventFlags`: the save's event flags, a byte each */
    eventFlags: readonly number[];
    /* addresses.ts `saveFlags`: the low byte of the save's flags (its difficulty bits) */
    saveFlags: number;
    /* null while the game has no player model (the pointer is 0) */
    player: CvlodPlayer | null;
    /* the game's enemy list (enemies.ts), read in play only */
    enemies: readonly CvlodEnemy[];
}

/*
 * The player in the room he's in. During a room change (`map` already on the next room while the
 * old one is still drawn) there is no position: the old room's would land on the next room's map.
 * The heading is the game's own yaw in degrees: he faces (cos θ, −sin θ) in x and z.
 */
function positionOf(raw: CvlodRaw): Position3D | null {
    if (raw.currentMap > MAP_MAX) throw new Error(`current map ${hex(raw.currentMap)} is past the last stage`);
    if (raw.player === null || raw.currentMap !== raw.map) return null;
    const { x, y, z, yaw } = raw.player;
    for (const v of [x, y, z])
        if (!Number.isFinite(v) || Math.abs(v) > COORD_MAX) throw new Error(`player coordinate ${v} is outside any room`);
    return { x, y, z, headingDeg: (yaw / YAW_TURN) * 360, roomId: raw.currentMap };
}

/* the HUD's: the corner digit only for a sub-weapon whose digit a run checked (`POWER_UP_CHECKED`) */
function vitalsOf(raw: CvlodRaw): Record<string, number> {
    const vitals = { health: raw.health, jewels: raw.jewels, gold: raw.gold, subWeapon: raw.subWeapon, hour: raw.hour, minute: raw.minute, status: statusOf(raw.status) };
    const counts = Object.fromEntries(ITEMS.map(item => [countId(item), itemCount(raw, item.id)]));
    return POWER_UP_CHECKED.has(raw.subWeapon) ? { ...vitals, ...counts, powerUp: raw.powerUp + 1 } : { ...vitals, ...counts };
}

function itemCount(raw: CvlodRaw, id: string): number {
    const count = raw.items[id];
    if (count === undefined) throw new Error(`no count read for ${id}`);
    return count;
}

/* the items carried: every named row with a count above 0 */
const carried = (raw: CvlodRaw) => ITEMS.filter(item => itemCount(raw, item.id) > 0).map(item => item.id);

/* bound each value a stage sends by what the game can hold, so a wrong address throws */
function checkVitals(raw: CvlodRaw): void {
    if (raw.health > HEALTH_MAX) throw new Error(`health ${raw.health} is over ${HEALTH_MAX}`);
    if (raw.gold > GOLD_MAX) throw new Error(`gold ${raw.gold} is past the HUD's five digits (${GOLD_MAX})`);
    if (raw.subWeapon > SUB_WEAPON_MAX) throw new Error(`sub-weapon ${raw.subWeapon} is past the last (${SUB_WEAPON_MAX})`);
    /* the digit is sent only for a sub-weapon whose digit a run checked (vitalsOf) */
    if (POWER_UP_CHECKED.has(raw.subWeapon) && raw.powerUp >= POWER_UP_MAX) throw new Error(`power-up ${raw.powerUp} is past the box's 3`);
    if (raw.hour >= HOURS_PER_DAY || raw.minute >= MINUTES_PER_HOUR) throw new Error(`clock ${raw.hour}:${raw.minute} is no time of day`);
}

/* a screen with no stage: no vitals, no position */
function offStage(phase: GamePhase, locationId: string, asOf: number): GameState {
    return { phase, provenance: { source: 'ram', asOf }, locationId, position: null, objectives: {}, flags: {}, counters: {} };
}

/*
 * The phase of a state other than play: boot (no manager yet) and a pending change load. The
 * stage bytes move through maps in the opening and the demo too (the attract run), so they can't
 * tell play from these.
 */
function screenOf(gameState: number | null): GamePhase {
    if (gameState === null) return 'loading';
    const id = Math.abs(gameState);
    if (id !== GAMEPLAY && !SCREENS.has(id)) throw new Error(`game state ${gameState} is not one the game names`);
    if (gameState < 0) return 'loading';
    const screen = SCREENS.get(id);
    if (screen === undefined) throw new Error(`game state ${gameState} is play, not a screen`);
    return screen;
}

/*
 * Where a screen is: a cutscene's (or a pending change to one, so the opening doesn't flick to
 * the menus at each of its map changes) is the story scene, the rest the menus.
 */
function placeOf(gameState: number | null): string {
    return gameState !== null && SCREENS.get(Math.abs(gameState)) === 'cutscene' ? 'scene' : 'menus';
}

/** A character's name by the save's id; an id past the four is a wrong read. */
export function characterName(character: number): string {
    const name = CHARACTERS[String(character)];
    if (name === undefined) throw new Error(`character ${character} is none of the four`);
    return name;
}

/* the character in play, checked */
function characterOf(raw: CvlodRaw): number {
    characterName(raw.character);
    return raw.character;
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function cvlodState(raw: CvlodRaw, asOf: number): GameState {
    if (raw.gameState !== GAMEPLAY) {
        const phase = screenOf(raw.gameState);
        return offStage(phase, placeOf(raw.gameState), asOf);
    }
    const locationId = locationOf(raw.map);
    const scene = locationId === 'scene';
    /* the character is read in play's story scenes too: each one's intro is on a scene map */
    const character = characterOf(raw);
    /* a scene sends no vitals, so the bytes it doesn't use aren't checked */
    if (!scene) checkVitals(raw);
    const position = scene ? null : positionOf(raw);
    return {
        phase: scene ? 'cutscene' : 'in_stage',
        provenance: { source: 'ram', asOf },
        locationId,
        position,
        /* only with the room in: while the next one loads the list may still hold the old room's */
        ...(position?.roomId === undefined ? {} : { enemies: enemyDots(raw.enemies, position.roomId) }),
        objectives: {},
        flags: {},
        counters: scene ? { character } : { character, ...vitalsOf(raw) },
        /* the item pins' collected and gate conditions read these (pins.ts) */
        ...(scene ? {} : { inventory: carried(raw), flagSets: { [EVENT_FLAGS_SET]: [...raw.eventFlags], [SAVE_FLAGS_SET]: [raw.saveFlags] } }),
    };
}

/* the player model's fields, or null when the game has none; undefined when a read fails */
function readPlayer(memory: GameMemory): CvlodPlayer | null | undefined {
    const pointer = memory.read(BigInt(A.playerModel), 4)?.readUInt32BE(0);
    if (pointer === undefined) return undefined;
    if (pointer === 0) return null;
    if (pointer < RAM_START || pointer + PM.readBytes > RAM_END) throw new Error(`player model ${hex(pointer)} is outside RAM`);
    const m = memory.read(BigInt(pointer), PM.readBytes);
    if (!m) return undefined;
    return {
        x: m.readFloatBE(PM.position),
        y: m.readFloatBE(PM.position + 4),
        z: m.readFloatBE(PM.position + 8),
        yaw: m.readUInt16BE(PM.yaw),
    };
}

/* the state id, or null before the manager exists; undefined when a read fails */
function readGameState(memory: GameMemory): number | null | undefined {
    const pointer = memory.read(BigInt(A.gameStateManager), 4)?.readUInt32BE(0);
    if (pointer === undefined) return undefined;
    if (pointer === 0) return null;
    if (pointer < RAM_START || pointer + GSM.state + 4 > RAM_END) throw new Error(`game state manager ${hex(pointer)} is outside RAM`);
    return memory.read(BigInt(pointer + GSM.state), 4)?.readInt32BE(0);
}

function readRaw(memory: GameMemory): CvlodRaw | null {
    const map = memory.read(BigInt(A.map), 1);
    const currentMap = memory.read(BigInt(A.currentMap), 1);
    const health = memory.read(BigInt(A.health), 2);
    const jewels = memory.read(BigInt(A.jewels), 1);
    const gold = memory.read(BigInt(A.gold), 4);
    const subWeapon = memory.read(BigInt(A.subWeapon), 2);
    const powerUp = memory.read(BigInt(A.powerUp), 1);
    const clock = memory.read(BigInt(A.hour), 4);
    const character = memory.read(BigInt(A.character), 2);
    const status = memory.read(BigInt(A.status), 1);
    const items = memory.read(BigInt(ITEM_READ_START), ITEM_READ_BYTES);
    const eventFlags = memory.read(BigInt(A.eventFlags), A.eventFlagBytes);
    const saveFlags = memory.read(BigInt(A.saveFlags), 1);
    const gameState = readGameState(memory);
    if (gameState === undefined) return null;
    /* only play has a player: the opening and the demo move models of their own */
    const player = gameState === GAMEPLAY ? readPlayer(memory) : null;
    const enemies = gameState === GAMEPLAY ? readEnemies(memory) : [];
    if (enemies === undefined) return null;
    if (!map || !currentMap || !health || !jewels || !gold || !subWeapon || !powerUp || !clock || !character || !status || !items || !eventFlags || !saveFlags || player === undefined) return null;
    return {
        gameState,
        map: map.readUInt8(0),
        currentMap: currentMap.readUInt8(0),
        health: health.readUInt16BE(0),
        jewels: jewels.readUInt8(0),
        gold: gold.readUInt32BE(0),
        subWeapon: subWeapon.readUInt16BE(0),
        powerUp: powerUp.readUInt8(0),
        hour: clock.readUInt16BE(0),
        minute: clock.readUInt16BE(A.minute - A.hour),
        character: character.readUInt16BE(0),
        status: status.readUInt8(0),
        items: Object.fromEntries(ITEMS.map(item => [item.id, items.readUInt8(item.address - ITEM_READ_START)])),
        eventFlags: [...eventFlags.data],
        saveFlags: saveFlags.readUInt8(0),
        player,
        enemies,
    };
}

export const cvlodSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'map_2d', 'stats', 'chat_chips', 'inventory'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['ND4E.0', { region: 'cvlod-us (TAS-found addresses, 10360S)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? cvlodState(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};
