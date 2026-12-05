import type { EnemyActor, GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { DKR_RACES, DOOR_WORLDS, placeByMapId, ROOM_AS_BUILT, ROOM_MIRRORED, TROPHY_WORLDS, WORLD_IDS, type DkrPlace, type DkrWorld } from './tracks.js';

/*
 * Diddy Kong Racing, US 1.1 (ROM header NDYE, version 1). The triage Diddy-Kong-Racing decomp
 * builds this ROM (`make REGION=us VERSION=v80`, sha1 6d96743d…); every address, offset and
 * constant comes from tools/dkr-addresses.json through `gameslate-plugin addresses`, run on that
 * build's linker map.
 *
 * - gGameMode (thread3_main.h): GAMEMODE_INTRO is the boot logos, GAMEMODE_MENU every menu and
 *   the title's attract demos (load_level_for_menu, menu.c), GAMEMODE_INGAME a level. Two
 *   menus are films, not menus: the new adventure's opening (MENU_NEWGAME_CINEMATIC) and the
 *   credits (MENU_CREDITS), told apart by gCurrentMenuId (menu.c).
 * - gMapId (game.c) is the level loaded: an index into the level header table.
 * - gSettingsPtr is the adventure being played: balloons (balloonsPtr[0] the total, [world] each
 *   world's), course flags by map id, keys, bosses, trophies, Taj's challenges, the amulets. Tracks
 *   mode plays without a file (gIsInTracksMode), and on the menus none is chosen yet, so the
 *   save is read only in an adventure's level.
 * - The racers are gRacersByPort[0..gNumRacers) (objects.c, get_racer_object_by_port): port 0 is
 *   player 1, the rest are rivals; each Object points at its Object_Racer (Object.racer).
 * - A race can be drawn mirrored (get_filtered_cheats, menu.c): the world is the same, only the
 *   viewport is flipped (camera.c), so the position stays and the reader reports which drawing
 *   matches the screen as roomId (tracks.ts ROOM_*).
 */

export const GAME_ID = 'diddy-kong-racing';

/* the most racers a race holds: Settings.racers[8] */
const MAX_RACERS = 8;
/* balloons (game.c:514, :523-530): 47 in all, 8 in each world */
export const TOTAL_BALLOONS = 47;
export const WORLD_BALLOONS = 8;
/* Settings.trophies: two bits per world from Dino Domain to Future Fun Land (structs.h, objects.c:2007); 3 is first place */
const TROPHY_BITS = 2;
const TROPHY_MASK = 3;
/* Settings.bosses: a world's first boss race is bit `world`, its rematch bit `world + 6`
 * (object_functions.c:3685-3690); Wizpig's first race is bit 0 and the last bit 5 (menu.c:13015) */
const REMATCH_SHIFT = 6;
const FULL_TURN = 0x10000;
/* gNumberOfWorlds counts the level headers' worlds, Central Area to Future Fun Land (game.c) */
const WORLD_COUNT = Object.keys(WORLD_IDS).length;
/* KSEG0, where a live pointer into the console's 8 MB of RAM lands */
const RAM_START = 0x80000000;
const RAM_END = 0x80800000;

const CHARACTERS: ReadonlyMap<number, string> = new Map([
    [C.CHARACTER_KRUNCH, 'Krunch'],
    [C.CHARACTER_BUMPER, 'Bumper'],
    [C.CHARACTER_TIPTUP, 'Tiptup'],
    [C.CHARACTER_CONKER, 'Conker'],
    [C.CHARACTER_TIMBER, 'Timber'],
    [C.CHARACTER_BANJO, 'Banjo'],
    [C.CHARACTER_DRUMSTICK, 'Drumstick'],
    [C.CHARACTER_PIPSY, 'Pipsy'],
    [C.CHARACTER_TT, 'T.T.'],
    [C.CHARACTER_DIDDY, 'Diddy'],
]);

export interface DkrRacer {
    x: number;
    y: number;
    z: number;
    /** trans.rotation.y_rotation, an s16 turn */
    yaw: number;
    characterId: number;
    vehicleId: number;
    /** Object_Racer.lap: laps done, so the HUD's lap is lap + 1 (game_ui.c:2319) */
    lap: number;
    /** Object_Racer.racePosition, from 1 (game_ui.c:2196) */
    racePosition: number;
    bananas: number;
}

export interface DkrSave {
    /** balloonsPtr: [0] the total, then each world's */
    balloons: readonly number[];
    /** courseFlagsPtr, by map id */
    courseFlags: readonly number[];
    keys: number;
    bosses: number;
    trophies: number;
    tajFlags: number;
    ttAmulet: number;
    wizpigAmulet: number;
    cutsceneFlags: number;
}

/** What one poll reads. */
export interface DkrRaw {
    gameMode: number;
    /** gCurrentMenuId: which menu runs while gameMode is GAMEMODE_MENU */
    menuId: number;
    loading: boolean;
    paused: boolean;
    mapId: number;
    tracksMode: boolean;
    /** the screen is drawn mirrored (isMirrored) */
    mirrored: boolean;
    /** port 0's racer, when the level has racers */
    player?: DkrRacer;
    rivals: readonly DkrRacer[];
    save: DkrSave;
}

export const raceFlag = (slug: string) => `win_${slug}`;
export const silverFlag = (slug: string) => `silver_${slug}`;
export const keyFlag = (world: DkrWorld) => `key_${world}`;
export const bossFlag = (world: DkrWorld) => `boss_${world}`;
export const rematchFlag = (world: DkrWorld) => `rematch_${world}`;
export const trophyCounter = (world: DkrWorld) => `trophy_${world}`;

/** Taj's three challenges, by flag id. */
export const TAJ_CHALLENGES: ReadonlyArray<{ id: string; title: string; mask: number }> = [
    { id: 'taj_car', title: "Taj's car challenge", mask: C.TAJ_FLAGS_CAR_CHAL_COMPLETED },
    { id: 'taj_hover', title: "Taj's hovercraft challenge", mask: C.TAJ_FLAGS_HOVER_CHAL_COMPLETED },
    { id: 'taj_plane', title: "Taj's plane challenge", mask: C.TAJ_FLAGS_PLANE_CHAL_COMPLETED },
];

/** What get_filtered_cheats (menu.c) reads to decide CHEAT_MIRRORED_TRACKS. */
export interface MirrorInputs {
    /** gIsInRace: the level's race type is a plain race or a boss race (level_load, game.c) */
    inRace: boolean;
    adventureTwo: boolean;
    tracksMode: boolean;
    /** gTimeTrialEnabled */
    timeTrial: boolean;
    /** gActiveMagicCodes, the cheats entered on the magic codes menu */
    magicCodes: number;
}

/**
 * get_filtered_cheats: outside a race nothing is mirrored; in one, Adventure Two always is, and
 * the mirror cheat counts only in Tracks mode without time trial (in an adventure or a time trial
 * the cheats are masked to CHEATS_ALLOWED_IN_ADVENTURE_AND_TIME_TRIAL, which leaves it out; the
 * challenge mask keeps it).
 */
export function isMirrored(m: MirrorInputs): boolean {
    if (!m.inRace) return false;
    if (m.adventureTwo) return true;
    return m.tracksMode && !m.timeTrial && (m.magicCodes & C.CHEAT_MIRRORED_TRACKS) !== 0;
}

const FILM_MENUS: ReadonlySet<number> = new Set([C.MENU_NEWGAME_CINEMATIC, C.MENU_CREDITS]);

function phaseOf(raw: DkrRaw, place: DkrPlace | undefined): GameState['phase'] {
    if (raw.gameMode === C.GAMEMODE_INTRO) return 'title';
    if (raw.gameMode === C.GAMEMODE_MENU) return FILM_MENUS.has(raw.menuId) ? 'cutscene' : 'menu';
    if (raw.gameMode !== C.GAMEMODE_INGAME) throw new Error(`Diddy Kong Racing game mode ${raw.gameMode} is not intro, menu or in game`);
    if (raw.loading) return 'loading';
    if (place?.kind === 'scene') return 'cutscene';
    return raw.paused ? 'paused' : 'in_stage';
}

function placeOf(raw: DkrRaw): DkrPlace | undefined {
    if (raw.gameMode !== C.GAMEMODE_INGAME) return undefined;
    const place = placeByMapId(raw.mapId);
    if (!place) throw new Error(`Diddy Kong Racing map id ${raw.mapId} is not a level`);
    return place;
}

const bit = (value: number, index: number) => ((value >>> index) & 1) === 1;

function courseFlag(save: DkrSave, mapId: number): number {
    const flags = save.courseFlags[mapId];
    if (flags === undefined) throw new Error(`Diddy Kong Racing save has no course flags for map ${mapId}`);
    return flags;
}

function balloonsIn(save: DkrSave, worldId: number): number {
    const count = save.balloons[worldId];
    if (count === undefined) throw new Error(`Diddy Kong Racing save has no balloon count for world ${worldId}`);
    return count;
}

/** Every adventure flag, from the save. */
export function saveFlags(save: DkrSave): Record<string, boolean> {
    const flags: Record<string, boolean> = {};
    for (const race of DKR_RACES) {
        const course = courseFlag(save, race.mapId);
        flags[raceFlag(race.slug)] = (course & C.RACE_CLEARED) !== 0;
        flags[silverFlag(race.slug)] = (course & C.RACE_CLEARED_SILVER_COINS) !== 0;
    }
    for (const world of DOOR_WORLDS) {
        const id = WORLD_IDS[world];
        flags[keyFlag(world)] = bit(save.keys, id);
        flags[bossFlag(world)] = bit(save.bosses, id);
        flags[rematchFlag(world)] = bit(save.bosses, id + REMATCH_SHIFT);
    }
    flags.wizpig_1 = bit(save.bosses, WORLD_IDS.central);
    flags.wizpig_2 = bit(save.bosses, WORLD_IDS.future);
    for (const taj of TAJ_CHALLENGES) flags[taj.id] = (save.tajFlags & taj.mask) !== 0;
    flags.adventureTwo = (save.cutsceneFlags & C.CUTSCENE_ADVENTURE_TWO) !== 0;
    return flags;
}

/** The save's counters: balloons, amulet pieces, keys, and each world's trophy place (3 = first). */
export function saveCounters(save: DkrSave, place: DkrPlace | undefined): Record<string, number> {
    const counters: Record<string, number> = {
        balloons: balloonsIn(save, WORLD_IDS.central),
        ttAmulet: save.ttAmulet,
        wizpigAmulet: save.wizpigAmulet,
        keys: DOOR_WORLDS.filter(w => bit(save.keys, WORLD_IDS[w])).length,
    };
    for (const world of TROPHY_WORLDS) {
        counters[trophyCounter(world)] = (save.trophies >>> ((WORLD_IDS[world] - 1) * TROPHY_BITS)) & TROPHY_MASK;
    }
    if (place?.world && place.world !== 'central') counters.worldBalloons = balloonsIn(save, WORLD_IDS[place.world]);
    return counters;
}

/** A rival's name: its character, the boss it is in a boss race, or Taj on his carpet. */
function racerLabel(racer: DkrRacer, place: DkrPlace | undefined): string {
    /* Taj races on his carpet as the player's own character (mode_init_taj_race, objects.c) */
    if (racer.vehicleId === C.VEHICLE_CARPET) return 'Taj';
    if (racer.vehicleId >= C.VEHICLE_BOSSES && place && (place.kind === 'boss' || place.kind === 'rematch')) return place.name.replace(/ \(.*\)$/, '');
    const name = CHARACTERS.get(racer.characterId);
    if (!name) throw new Error(`Diddy Kong Racing character id ${racer.characterId} is not a racer`);
    return name;
}

const rivalActor = (racer: DkrRacer, i: number, place: DkrPlace | undefined): EnemyActor => ({
    id: `racer-${i + 1}`,
    label: racerLabel(racer, place),
    x: racer.x,
    y: racer.y,
    z: racer.z,
    headingDeg: (racer.yaw / FULL_TURN) * 360,
});

/** The racer's own numbers: bananas everywhere, the lap and place in a race. */
function racerCounters(player: DkrRacer, place: DkrPlace | undefined): Record<string, number> {
    const racing = place?.kind === 'race' || place?.kind === 'boss' || place?.kind === 'rematch';
    return {
        bananas: player.bananas,
        ...(racing ? { lap: player.lap + 1, position: player.racePosition } : {}),
    };
}

/* a scene level is a cutscene even while it loads: the registry lists no scene places */
function locationOf(place: DkrPlace | undefined, phase: GameState['phase']): string {
    if (place) return place.kind === 'scene' ? 'cutscene' : place.slug;
    return phase === 'cutscene' ? 'cutscene' : 'menus';
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function dkrState(raw: DkrRaw, asOf: number): GameState {
    const place = placeOf(raw);
    const phase = phaseOf(raw, place);
    const playing = phase === 'in_stage' || phase === 'paused';
    /* an adventure's file is known once it is in a level; Tracks mode has none */
    const fileChosen = raw.gameMode === C.GAMEMODE_INGAME && !raw.tracksMode;
    const player = playing ? raw.player : undefined;
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId: locationOf(place, phase),
        position: player
            ? { x: player.x, y: player.y, z: player.z, headingDeg: (player.yaw / FULL_TURN) * 360, roomId: raw.mirrored ? ROOM_MIRRORED : ROOM_AS_BUILT }
            : null,
        ...(player ? { enemies: raw.rivals.map((r, i) => rivalActor(r, i, place)) } : {}),
        inventory: fileChosen ? DOOR_WORLDS.filter(w => bit(raw.save.keys, WORLD_IDS[w])).map(w => `key-${w}`) : [],
        objectives: {},
        /* gIsInTracksMode starts TRUE (menu.c), so it says something only in a level */
        flags: {
            ...(fileChosen ? saveFlags(raw.save) : {}),
            ...(raw.gameMode === C.GAMEMODE_INGAME ? { tracksMode: raw.tracksMode } : {}),
        },
        counters: {
            ...(fileChosen ? saveCounters(raw.save, place) : {}),
            ...(player ? racerCounters(player, place) : {}),
        },
    };
}

const at = (address: number) => BigInt(address);
const inRam = (pointer: number) => pointer >= RAM_START && pointer < RAM_END;

function pointerAt(memory: GameMemory, address: number, what: string): number | null {
    const bytes = memory.read(at(address), 4);
    if (!bytes) return null;
    const pointer = bytes.readUInt32BE(0);
    if (!inRam(pointer)) throw new Error(`Diddy Kong Racing ${what} 0x${pointer.toString(16)} is not in RAM`);
    return pointer;
}

function readRacer(memory: GameMemory, object: number): DkrRacer | null {
    const trans = memory.read(at(object + O['struct Object.trans']), SIZES['struct ObjectTransform']);
    const racerPointer = pointerAt(memory, object + O['struct Object.racer'], 'racer data');
    if (!trans || racerPointer === null) return null;
    const racer = memory.read(at(racerPointer), SIZES['struct Object_Racer']);
    if (!racer) return null;
    const R = 'struct Object_Racer';
    const position = O['struct ObjectTransform.x_position'];
    return {
        x: trans.readFloatBE(position),
        y: trans.readFloatBE(position + 4),
        z: trans.readFloatBE(position + 8),
        yaw: trans.readInt16BE(O['struct ObjectTransform.rotation']),
        characterId: racer.readInt8(O[`${R}.characterId`]),
        vehicleId: racer.readInt8(O[`${R}.vehicleID`]),
        lap: racer.readInt8(O[`${R}.lap`]),
        racePosition: racer.readInt16BE(O[`${R}.racePosition`]),
        bananas: racer.readInt8(O[`${R}.bananas`]),
    };
}

function readRacers(memory: GameMemory): DkrRacer[] | null {
    const count = memory.read(at(S.gNumRacers), 4)?.readInt32BE(0);
    if (count === undefined) return null;
    if (count < 0 || count > MAX_RACERS) throw new Error(`Diddy Kong Racing has ${count} racers, not 0..${MAX_RACERS}`);
    if (count === 0) return [];
    const list = pointerAt(memory, S.gRacersByPort, 'racer list');
    if (list === null) return null;
    const racers: DkrRacer[] = [];
    for (let i = 0; i < count; i++) {
        /* spawn_racers sets gNumRacers before it fills the list (objects.c:1149, :1313) */
        const slot = memory.read(at(list + i * 4), 4);
        if (!slot || slot.readUInt32BE(0) === 0) return null;
        const object = pointerAt(memory, list + i * 4, `racer ${i}`);
        const racer = object === null ? null : readRacer(memory, object);
        if (!racer) return null;
        racers.push(racer);
    }
    return racers;
}

function readSave(memory: GameMemory, settings: number): DkrSave | null {
    const T = 'struct Settings';
    const s = memory.read(at(settings), SIZES[T]);
    const levels = memory.read(at(S.gNumberOfLevelHeaders), 4)?.readInt32BE(0);
    const worlds = memory.read(at(S.gNumberOfWorlds), 4)?.readInt32BE(0);
    if (!s || levels === undefined || worlds === undefined) return null;
    if (levels !== C.ASSET_LEVEL_HEADERS_COUNT) throw new Error(`Diddy Kong Racing has ${levels} level headers, not ${C.ASSET_LEVEL_HEADERS_COUNT}`);
    if (worlds !== WORLD_COUNT) throw new Error(`Diddy Kong Racing has ${worlds} worlds, not ${WORLD_COUNT}`);
    const balloonsAt = s.readUInt32BE(O[`${T}.balloonsPtr`]);
    const flagsAt = s.readUInt32BE(O[`${T}.courseFlagsPtr`]);
    if (!inRam(balloonsAt) || !inRam(flagsAt)) throw new Error('Diddy Kong Racing settings point outside RAM');
    const balloons = memory.read(at(balloonsAt), worlds * 2);
    const flags = memory.read(at(flagsAt), levels * 4);
    if (!balloons || !flags) return null;
    return {
        balloons: Array.from({ length: worlds }, (_, i) => balloons.readInt16BE(i * 2)),
        courseFlags: Array.from({ length: levels }, (_, i) => flags.readInt32BE(i * 4)),
        keys: s.readUInt16BE(O[`${T}.keys`]),
        bosses: s.readUInt16BE(O[`${T}.bosses`]),
        trophies: s.readUInt16BE(O[`${T}.trophies`]),
        tajFlags: s.readUInt16BE(O[`${T}.tajFlags`]),
        ttAmulet: s.readUInt8(O[`${T}.ttAmulet`]),
        wizpigAmulet: s.readUInt8(O[`${T}.wizpigAmulet`]),
        cutsceneFlags: s.readUInt32BE(O[`${T}.cutsceneFlags`]),
    };
}

function readRaw(memory: GameMemory): DkrRaw | null {
    const settingsWord = memory.read(at(S.gSettingsPtr), 4);
    const gameModeWord = memory.read(at(S.gGameMode), 4);
    const menuId = memory.read(at(S.gCurrentMenuId), 4);
    const loadingByte = memory.read(at(S.gIsLoading), 1);
    const pausedByte = memory.read(at(S.gIsPaused), 1);
    const mapIdWord = memory.read(at(S.gMapId), 4);
    const tracksMode = memory.read(at(S.gIsInTracksMode), 4);
    const inRace = memory.read(at(S.gIsInRace), 4);
    const adventureTwo = memory.read(at(S.gIsInAdventureTwo), 4);
    const magicCodes = memory.read(at(S.gActiveMagicCodes), 4);
    const timeTrial = memory.read(at(S.gTimeTrialEnabled), 1);
    if (!settingsWord || !gameModeWord || !menuId || !loadingByte || !pausedByte || !mapIdWord || !tracksMode) return null;
    if (!inRace || !adventureTwo || !magicCodes || !timeTrial) return null;
    /* boot allocates the settings (calc_and_alloc_heap_for_settings); before that there is no game */
    if (settingsWord.readUInt32BE(0) === 0) return null;
    const settings = pointerAt(memory, S.gSettingsPtr, 'settings');
    const save = settings === null ? null : readSave(memory, settings);
    if (!save) return null;
    const gameMode = gameModeWord.readInt32BE(0);
    const loading = loadingByte.readInt8(0) !== 0;
    const mapId = mapIdWord.readInt32BE(0);
    /* racers exist only in a loaded level: on the menus and mid-load the list is stale or half filled */
    const inLevel = gameMode === C.GAMEMODE_INGAME && !loading;
    const racers = inLevel ? readRacers(memory) : [];
    if (!racers) return null;
    const [player, ...rivals] = racers;
    /*
     * gGameMode is BSS, so it reads GAMEMODE_INGAME (0) on map 0 from the settings' allocation
     * until thread3_main sets GAMEMODE_INTRO after init_game: a level that isn't a scene always
     * has the player's racer, so one without it isn't running yet.
     */
    if (inLevel && !player && placeByMapId(mapId)?.kind !== 'scene') return null;
    return {
        gameMode,
        menuId: menuId.readInt32BE(0),
        loading,
        paused: pausedByte.readInt8(0) !== 0,
        mapId,
        tracksMode: tracksMode.readInt32BE(0) !== 0,
        mirrored: isMirrored({
            inRace: inRace.readInt32BE(0) !== 0,
            adventureTwo: adventureTwo.readInt32BE(0) !== 0,
            tracksMode: tracksMode.readInt32BE(0) !== 0,
            timeTrial: timeTrial.readUInt8(0) !== 0,
            magicCodes: magicCodes.readInt32BE(0),
        }),
        ...(player ? { player } : {}),
        rivals,
        save,
    };
}

export const dkrSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'inventory', 'objectives', 'stats', 'chat_chips', 'map_2d'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NDYE.1', { region: 'dkr-us-1.1 (decomp, matching sha1)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? dkrState(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};
