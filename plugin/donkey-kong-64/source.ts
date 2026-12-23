import type { Bytes, GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { dk64Actors, readActorSlots, type Dk64ActorSlot } from './actors.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { getMap, getWorld, ID_ONLY_PLACES, LOBBY_MAPS, TEST_MAP, WORLD_ISLES, type DkWorld } from './maps.js';
import { boughtItems, type Dk64Bought } from './moves.js';
import { FILE_FLAG_SET, fileFlags, fileSlot, levelCounters, saveProgress, SLOT_BUFFER_BYTES, type Dk64SaveRaw, type KongCounts } from './save.js';

/*
 * Donkey Kong 64, US (ROM header NDOE, version 0). The Unstripped/decomp_dk64 decompilation builds
 * this ROM byte for byte; addresses, offsets, sizes and the map and kong ids come from
 * tools/dk64-addresses.json through `gameslate-plugin addresses`.
 */

export const GAME_ID = 'donkey-kong-64';
/* gGlobalPauseFlags bit 1: the game is frozen under the pause menu (pauseStateUpdate, 450_main_loop.c) */
const PAUSED_BIT = 2;
/*
 * gScreenRenderFlags bit 0 with gScreenFadeProgress at 31.0: the screen is held black while a map
 * loads, the frames the main loop draws nothing and counts gMapLoadCountdown down
 * (450_main_loop.c). A TAS replay caught them reading in_stage with the kong not yet placed.
 */
const RENDER_HOLD_BIT = 1;
const FADE_HELD_BLACK = 31;
/* gScreenRenderFlags bit 4: a cutscene holds the screen (camIsCutsceneActive, 201B0_camera.c) */
const CUTSCENE_RENDER_BIT = 0x10;
/* melon pips per melon: 4 in single player, 10 in multiplayer (healthGetPerMelon, 10D2D0_health_hud.c) */
const PIPS_PER_MELON = 4;
const PIPS_PER_MELON_MULTIPLAYER = 10;
/* abilityEnergy per crystal coconut, the HUD's step (slotQueueGetCountStep; 0.006666667 in FCCD0_slot_queue.c) */
const ENERGY_PER_CRYSTAL = 150;
/* the pause menu's golden banana total: kongs 0-4 over all 14 world slots (hudPauseMenuRefreshTotals) */
const BANANA_KONGS = 5;
const BANANA_WORLDS = 14;
/* yaw is a 12-bit angle: 0x800 is half a turn (boss/C920.c faces away by adding it) */
const YAW_TURN = 4096;
/*
 * gMenuCurrentMode 3, MENU_MODE_DEMO: the attract demo plays a recorded run through a real map
 * (enum MenuMode, src/global/117190_menu_transition.c; the enum lives in that .c, so the header
 * probe can't reach it)
 */
const MENU_MODE_DEMO = 3;
/* the last mode menuSetup's switch handles (case 14, 117190_menu_transition.c) */
const MENU_MODE_LAST = 14;
/* four players: gPlayerInventoryTable has four blocks */
const MOST_PLAYERS = 4;
const RDRAM_START = 0x80000000;
const RDRAM_END = 0x80800000;

/** What one poll reads. */
export interface Dk64Raw {
    map: number;
    /** gMapHubWorldIndex[map], the game's own map → world table */
    world: number;
    gameMode: number;
    /** gMenuCurrentMode, the menu system's mode for this map */
    menuMode: number;
    pauseFlags: number;
    renderFlags: number;
    /** gScreenFadeProgress, the fade to black: 31 is fully black */
    fadeProgress: number;
    /** gPlayerCount: 2 or more in multiplayer */
    playerCount: number;
    /** gPlayerCharacterId[0], P1's character */
    character: number;
    /** P1's inventory (gPlayerInventoryTable[0]) */
    inventory: Dk64Inventory;
    /** P1's actor (*gPrimaryPlayerActor), or null while the pointer is */
    player: { x: number; y: number; z: number; yaw: number } | null;
    /** the save buffer and which slot is the file being played */
    save: Dk64SaveRaw;
    /** the allocated actors (actors.ts), read in play only; null outside play, or when the game
     * kept changing the table under the poll (actors unknown) */
    actors: readonly Dk64ActorSlot[] | null;
}

/** The kong's HUD counts, and kongs 0-4's banana counts per world (KongCounts). */
export interface Dk64Inventory extends KongCounts {
    health: number;
    melons: number;
    ammo: number;
    throwAmmo: number;
    abilityEnergy: number;
    cameraFilm: number;
    /** each character's coins, PlayerInventory.kong[0..7].coins */
    coins: readonly number[];
    /** what each kong has bought (moves.ts) */
    bought: Dk64Bought;
}

const KONG_COUNTERS: Readonly<Record<number, true>> = {
    [C.CHARACTER_DONKEY]: true,
    [C.CHARACTER_DIDDY]: true,
    [C.CHARACTER_LANKY]: true,
    [C.CHARACTER_TINY]: true,
    [C.CHARACTER_CHUNKY]: true,
    [C.CHARACTER_KRUSHA]: true,
};

/** the game mode; throws on a value the game never sets (2, 5, past 6), as the read is wrong */
function checkGameMode(mode: number): number {
    const known: readonly number[] = [C.GAME_MODE_PLAY, C.GAME_MODE_CAM_PATH, C.GAME_MODE_ARCADE, C.GAME_MODE_JETPAC, C.GAME_MODE_TRANSITION];
    if (!known.includes(mode)) throw new Error(`DK64 gGameMode ${mode} is not in enum GameMode`);
    return mode;
}

/** the menu mode, player count and banana table; throws on a value the game never holds, as the read is wrong */
function checkRanges(raw: Dk64Raw): void {
    if (!Number.isInteger(raw.menuMode) || raw.menuMode < 0 || raw.menuMode > MENU_MODE_LAST) {
        throw new Error(`DK64 gMenuCurrentMode ${raw.menuMode} is past menuSetup's modes`);
    }
    if (!Number.isInteger(raw.playerCount) || raw.playerCount < 0 || raw.playerCount > MOST_PLAYERS) {
        throw new Error(`DK64 gPlayerCount ${raw.playerCount} is past ${MOST_PLAYERS} players`);
    }
    const inv = raw.inventory;
    for (const [what, rows] of [['golden', inv.goldenBananas], ['coloured', inv.coloredBananas], ['delivered', inv.bananasDelivered]] as const) {
        if (rows.length !== BANANA_KONGS || rows.some(row => row.length !== BANANA_WORLDS)) {
            throw new Error(`DK64 ${what} bananas must be ${BANANA_KONGS} kongs × ${BANANA_WORLDS} worlds`);
        }
    }
}

function phaseOf(raw: Dk64Raw, world: DkWorld): GameState['phase'] {
    if (raw.gameMode === C.GAME_MODE_TRANSITION) return 'loading';
    if ((raw.renderFlags & RENDER_HOLD_BIT) !== 0 && raw.fadeProgress === FADE_HELD_BLACK) return 'loading';
    if (raw.map === C.MAP_STARTUP) return 'title';
    if (raw.map === C.MAP_MAIN_MENU || raw.menuMode === MENU_MODE_DEMO) return 'menu';
    if (world.kind === 'cutscene') return 'cutscene';
    if (raw.gameMode === C.GAME_MODE_CAM_PATH || (raw.renderFlags & CUTSCENE_RENDER_BIT) !== 0) return 'cutscene';
    return (raw.pauseFlags & PAUSED_BIT) !== 0 ? 'paused' : 'in_stage';
}

/** On a map in play, playing or paused: where the kong and the map's actors are live. */
function inPlay(raw: Dk64Raw, world: DkWorld): boolean {
    const phase = phaseOf(raw, world);
    return (phase === 'in_stage' || phase === 'paused') && raw.gameMode === C.GAME_MODE_PLAY;
}

/* review: a named cutscene or menu map keeps its own place (the DK Rap, the level intros, which
 * also hold the game-over screen); only the attract demo, on a borrowed map, reads the menus */
function locationOf(raw: Dk64Raw): string {
    if (raw.menuMode === MENU_MODE_DEMO) return 'menus';
    return getMap(raw.map).slug;
}

const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);

function coinsOf(inv: Dk64Inventory, kong: number): number {
    const coins = inv.coins[kong];
    if (coins === undefined) throw new Error(`DK64 inventory has no coin row for character ${kong}`);
    return coins;
}

function counters(raw: Dk64Raw, multiplayer: boolean): Record<string, number> {
    const inv = raw.inventory;
    const kong = raw.character;
    return {
        kong,
        health: inv.health,
        healthMax: inv.melons * (multiplayer ? PIPS_PER_MELON_MULTIPLAYER : PIPS_PER_MELON),
        melons: inv.melons,
        /* Rambi's and Enguarde's rows hold no coins of their own: the kong inside keeps them */
        ...(KONG_COUNTERS[kong] ? { coins: coinsOf(inv, kong) } : {}),
        ammo: inv.ammo,
        oranges: inv.throwAmmo,
        crystals: Math.ceil(inv.abilityEnergy / ENERGY_PER_CRYSTAL),
        film: inv.cameraFilm,
        goldenBananas: sum(inv.goldenBananas.map(sum)),
    };
}

/** Raw values in, a GameState out (pure: the tests drive it); null before the first map loads. */
export function dk64State(raw: Dk64Raw, asOf: number): GameState | null {
    /* gCurrentMap is BSS: 0, the test map no play reaches, until boot loads MAP_STARTUP */
    if (raw.map === TEST_MAP) return null;
    getMap(raw.map);
    const world = getWorld(raw.world);
    checkGameMode(raw.gameMode);
    checkRanges(raw);
    const multiplayer = raw.playerCount >= 2;
    const phase = phaseOf(raw, world);
    const playing = inPlay(raw, world);
    const placed = playing && raw.player !== null;
    /* a file is played from the moment one is chosen, through loads and cutscenes; not on the
     * startup screens, the main menu or the demo, and not in multiplayer, which plays on a scratch
     * slot (eepromGetSectionBuffer) */
    const inFile = !multiplayer && raw.map !== C.MAP_STARTUP && raw.map !== C.MAP_MAIN_MENU && raw.menuMode !== MENU_MODE_DEMO;
    const progress = inFile ? saveProgress(fileFlags(raw.save)) : null;
    /* the file's slot, flags and model bits, for the pins' and missions' bit conditions */
    const slot = inFile ? fileSlot(raw.save) : null;
    const locationId = locationOf(raw);
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId,
        ...(multiplayer ? { variant: 'multiplayer' } : {}),
        position:
            placed && raw.player
                ? { x: raw.player.x, y: raw.player.y, z: raw.player.z, headingDeg: (raw.player.yaw * 360) / YAW_TURN }
                : null,
        ...(playing && raw.actors ? dk64Actors(raw.actors) : {}),
        /* the file's items, in a file only: left out off one (not tracked) */
        ...(progress ? { inventory: [...progress.items, ...boughtItems(raw.inventory.bought)] } : {}),
        objectives: {},
        flags: {},
        ...(slot ? { flagSets: { [FILE_FLAG_SET]: Array.from(slot.data) } } : {}),
        /* the world, read live, says where a map known only by its id is (describeState). Only
         * there: the counter also reaches the AI's LIVE_STATE through the core's shared counters,
         * where "World: a shop" on the main menu would mislead it */
        counters: {
            ...(ID_ONLY_PLACES.has(locationId) ? { world: world.index } : {}),
            /* the level the kong is in, for the level's chip: only in a file, and only a level. A
             * lobby's own gMapHubWorldIndex is the level it opens on, but it lies in DK Isles and
             * its collectibles count there (collectibles.ts), so its chip is DK Isles' */
            ...(progress && world.kind === 'world' ? { level: LOBBY_MAPS.has(raw.map) ? WORLD_ISLES : world.index } : {}),
            ...(placed ? counters(raw, multiplayer) : {}),
            ...progress?.counters,
            /* the per-level counts are the file's: kept in the inventory through loads and cutscenes */
            ...(progress ? levelCounters(raw.inventory) : {}),
        },
    };
}

const at = (address: number) => BigInt(address);

function readInventory(inv: Bytes): Dk64Inventory {
    const row = (k: number) => O['PlayerInventory.kong'] + k * SIZES.KongInventory;
    const perWorld = (field: 'KongInventory.goldenBananas' | 'KongInventory.coloredBananas' | 'KongInventory.bananasDelivered') =>
        Array.from({ length: BANANA_KONGS }, (_, k) => Array.from({ length: BANANA_WORLDS }, (_, w) => inv.readUInt16BE(row(k) + O[field] + w * 2)));
    const perKong = (field: 'KongInventory.moveLevel' | 'KongInventory.weaponFlags' | 'KongInventory.instrumentFlags') =>
        Array.from({ length: BANANA_KONGS }, (_, k) => inv.readUInt8(row(k) + O[field]));
    return {
        health: inv.readInt8(O['PlayerInventory.health']),
        melons: inv.readUInt8(O['PlayerInventory.melons']),
        ammo: inv.readUInt16BE(O['PlayerInventory.ammo']),
        throwAmmo: inv.readUInt16BE(O['PlayerInventory.throwAmmo']),
        abilityEnergy: inv.readUInt16BE(O['PlayerInventory.abilityEnergy']),
        cameraFilm: inv.readUInt16BE(O['PlayerInventory.cameraFilm']),
        coins: Array.from({ length: C.CHARACTER_ENGUARDE + 1 }, (_, k) => inv.readUInt16BE(row(k) + O['KongInventory.coins'])),
        bought: {
            moveLevel: perKong('KongInventory.moveLevel'),
            weaponFlags: perKong('KongInventory.weaponFlags'),
            instrumentFlags: perKong('KongInventory.instrumentFlags'),
            slamLevel: inv.readUInt8(row(0) + O['KongInventory.slamLevel']),
            ammoBeltLevel: inv.readUInt8(row(0) + O['KongInventory.ammoBeltLevel']),
        },
        goldenBananas: perWorld('KongInventory.goldenBananas'),
        coloredBananas: perWorld('KongInventory.coloredBananas'),
        bananasDelivered: perWorld('KongInventory.bananasDelivered'),
    };
}

/** *gPrimaryPlayerActor; throws on a pointer outside RDRAM, as the read is wrong */
function readPlayer(memory: GameMemory, pointer: number): Dk64Raw['player'] | undefined {
    if (pointer === 0) return null;
    if (pointer < RDRAM_START || pointer >= RDRAM_END) throw new Error(`DK64 gPrimaryPlayerActor 0x${pointer.toString(16)} is outside RDRAM`);
    const actor = memory.read(at(pointer), SIZES.Actor);
    if (!actor) return undefined;
    return {
        x: actor.readFloatBE(O['Actor.x']),
        y: actor.readFloatBE(O['Actor.y']),
        z: actor.readFloatBE(O['Actor.z']),
        yaw: actor.readUInt16BE(O['Actor.yaw']) % YAW_TURN,
    };
}

function readRaw(memory: GameMemory): Dk64Raw | null {
    const map = memory.read(at(S.gCurrentMap), 4);
    const mode = memory.read(at(S.gGameMode), 1);
    const menu = memory.read(at(S.gMenuCurrentMode), 1);
    const pause = memory.read(at(S.gGlobalPauseFlags), 4);
    const render = memory.read(at(S.gScreenRenderFlags), 1);
    const fade = memory.read(at(S.gScreenFadeProgress), 4);
    const count = memory.read(at(S.gPlayerCount), 1);
    const character = memory.read(at(S.gPlayerCharacterId), 1);
    const inventory = memory.read(at(S.gPlayerInventoryTable), SIZES.PlayerInventory);
    const pointer = memory.read(at(S.gPrimaryPlayerActor), 4);
    const models = memory.read(at(S.gModelCountTotal), 2);
    const slot = memory.read(at(S.gEepromCurrentSlot), 1);
    const sectors = memory.read(at(S.gEepromSectorSlot), 4);
    const buffer = memory.read(at(S.sEepromSlotBuffer), SLOT_BUFFER_BYTES);
    if (!models || !slot || !sectors || !buffer) return null;
    if (!map || !mode || !menu || !pause || !render || !fade || !count || !character || !inventory || !pointer) return null;
    const mapId = map.readInt32BE(0);
    /* bounds the table read below; dk64State refuses the same id */
    getMap(mapId);
    const world = memory.read(at(S.gMapHubWorldIndex + mapId), 1);
    const player = readPlayer(memory, pointer.readUInt32BE(0));
    /* an unreadable actor is an unreadable poll, as every other failed read here: a position
     * dropped alone would show the kong as nowhere while the rest of the state looked live */
    if (!world || player === undefined) return null;
    const raw: Dk64Raw = {
        map: mapId,
        world: world.readUInt8(0),
        gameMode: mode.readUInt8(0),
        menuMode: menu.readUInt8(0),
        pauseFlags: pause.readUInt32BE(0),
        renderFlags: render.readUInt8(0),
        fadeProgress: fade.readFloatBE(0),
        playerCount: count.readUInt8(0),
        character: character.readUInt8(0),
        inventory: readInventory(inventory),
        player,
        save: {
            modelCount: models.readInt16BE(0),
            currentSlot: slot.readUInt8(0),
            sectors: [0, 1, 2, 3].map(i => sectors.readUInt8(i)),
            buffer,
        },
        actors: null,
    };
    /* the table is cleared and refilled at each map load (actorInit): read it only in play */
    const playing = raw.map !== TEST_MAP && inPlay(raw, getWorld(raw.world));
    if (!playing) return raw;
    const actors = readActorSlots(memory);
    /* a map load between the map read and the table's would put the new map's actors on the old
     * one, ids and all: they are unknown this poll */
    const mapAfter = memory.read(at(S.gCurrentMap), 4);
    if (!mapAfter) return null;
    return { ...raw, actors: mapAfter.readInt32BE(0) === mapId ? actors : null };
}

export const dk64Source: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'inventory', 'stats', 'chat_chips', 'map_2d'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NDOE.0', { region: 'dk64-us (decomp, matching sha1)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? dk64State(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};
