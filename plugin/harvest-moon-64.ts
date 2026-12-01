import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './hm64-addresses.js';
import { HM64_MAPS } from './hm64-maps.js';
import { isComplete } from './leads.js';

/*
 * Harvest Moon 64, US (ROM header NYWE, version 0). The harvestwhisperer/hm64-decomp
 * decompilation builds this ROM (sha1 90631460…); addresses, offsets and constants come from
 * tools/hm64-addresses.json through `gameslate-plugin addresses` (C89 probe, Player's size checked
 * against the symbol file's 0x78); map names from tools/gen-hm64-maps.mjs. The opening logos,
 * the funeral intro and the title's demos run as cutscenes in the main game, so they read as the
 * title.
 */

export const GAME_ID = 'harvest-moon-64';

export const SEASONS: Readonly<Record<number, string>> = {
    [C.SPRING]: 'spring',
    [C.SUMMER]: 'summer',
    [C.AUTUMN]: 'autumn',
    [C.WINTER]: 'winter',
};
export const WEATHER: Readonly<Record<string, string>> = {
    [C.SUNNY]: 'Sunny',
    [C.RAIN]: 'Rain',
    [C.SNOW]: 'Snow',
    [C.TYPHOON]: 'Typhoon',
};
/** the five bachelorettes, by NPC id */
export const BACHELORETTES = [
    { id: 'maria', name: 'Maria', npc: C.MARIA },
    { id: 'popuri', name: 'Popuri', npc: C.POPURI },
    { id: 'elli', name: 'Elli', npc: C.ELLI },
    { id: 'ann', name: 'Ann', npc: C.ANN },
    { id: 'karen', name: 'Karen', npc: C.KAREN },
] as const;

/** What one poll reads. */
export interface Hm64Raw {
    mode: number;
    cutsceneFlags: number;
    cutsceneIndex: number;
    map: number;
    year: number;
    season: number;
    day: number;
    hour: number;
    minutes: number;
    gold: number;
    weather: number;
    stamina: number;
    maxStamina: number;
    affection: number[];
    pos: [number, number, number];
    /** gPlayer.currentTool, 0 for none (items.h's tool ids) */
    tool: number;
    /** gPlayer.toolLevels: upgrades of tools 1-5 */
    toolLevels: number[];
    /** gPlayer.heldItem, 0 for nothing (items.h's held-item ids) */
    heldItem: number;
}

/** the tools whose upgrades gPlayer.toolLevels holds, in its order: tools 1-5
 * (overlayScreens.c, the tool-level switch) */
export const UPGRADABLE_TOOLS = ['sickle', 'hoe', 'ax', 'hammer', 'watering_can'] as const;

/* main loop modes (mainLoop.h): ranges, in the header's order */
const inRange = (v: number, from: number, to: number) => v >= from && v <= to;

function modePhase(mode: number): GameState['phase'] {
    if (mode === C.MAIN_GAME || mode === C.DIALOGUE || mode === C.MESSAGE_BOX) return 'in_stage';
    if (mode === C.DIALOGUE_SELECTION || mode === C.SHOP_DIALOGUE) return 'in_stage';
    /* L/R on the farm turns the camera in its own mode, then returns to MAIN_GAME (player.c) */
    if (mode === C.ROTATING) return 'in_stage';
    if (mode === C.DREAM_CUTSCENES || mode === C.END_CUTSCENE || mode === C.TV) return 'cutscene';
    if (inRange(mode, C.END_OF_DAY_1, C.END_OF_FESTIVAL_DAY_2)) return 'cutscene';
    /* OVERLAY_SCREEN_LOAD runs before every pause-screen overlay */
    if (mode === C.OVERLAY_SCREEN_LOAD || inRange(mode, C.PAUSE_SCREEN_LOAD, C.LOTTERY)) return 'paused';
    if (mode === C.TITLE_SCREEN) return 'title';
    /* Known gap: the naming screen also names the horse, a baby or an animal mid-game (cutscenes.c),
     * and nothing marks which; those moments read as a menu. */
    if (inRange(mode, C.NAMING_SCREEN, C.FARM_RANKING_SCREEN)) return 'menu';
    return 'loading';
}

/* The attract sequences before and between title screens play as cutscenes in the main game's
 * mode: the opening logos, the funeral intro (cutsceneCompletionFlags.h: "funeral intro / demos"
 * return to title), the three demos and the How to Play tutorial (title.c). Live 2026-11-30: boot
 * ran 1456, 1450, 1451, 1452. */
const isDemo = (raw: Hm64Raw) =>
    (raw.cutsceneFlags & C.CUTSCENE_ACTIVE) !== 0 &&
    (raw.cutsceneIndex === C.CUTSCENE_OPENING_LOGOS ||
        inRange(raw.cutsceneIndex, C.CUTSCENE_FUNERAL, C.CUTSCENE_FUNERAL_EPILOGUE) ||
        inRange(raw.cutsceneIndex, C.CUTSCENE_DEMO_1, C.CUTSCENE_DEMO_3) ||
        inRange(raw.cutsceneIndex, C.CUTSCENE_HOW_TO_PLAY_INTRO, C.CUTSCENE_HOW_TO_PLAY_DOG));

function phaseOf(raw: Hm64Raw): GameState['phase'] {
    if (isDemo(raw)) return 'title';
    const phase = modePhase(raw.mode);
    /* a cutscene plays inside the main game's own mode */
    if (phase === 'in_stage' && raw.cutsceneFlags & C.CUTSCENE_ACTIVE) return 'cutscene';
    return phase;
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function hm64State(raw: Hm64Raw, asOf: number): GameState {
    const phase = phaseOf(raw);
    const inGame = phase === 'in_stage' || phase === 'paused' || (phase === 'cutscene' && !isDemo(raw));
    const season = SEASONS[raw.season];
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId: inGame ? (HM64_MAPS.get(raw.map)?.[0] ?? `map-${raw.map}`) : 'menus',
        ...(inGame && season ? { variant: season } : {}),
        position:
            phase === 'in_stage' ? { x: raw.pos[0], y: raw.pos[1], z: raw.pos[2], headingDeg: 0 } : null,
        inventory: [],
        objectives: {},
        flags: {},
        counters: inGame
            ? {
                  gold: raw.gold,
                  stamina: raw.stamina,
                  maxStamina: raw.maxStamina,
                  year: raw.year,
                  day: raw.day,
                  hour: raw.hour,
                  minute: raw.minutes,
                  weather: raw.weather,
                  ...Object.fromEntries(BACHELORETTES.map(b => [`affection_${b.id}`, raw.affection[b.npc] ?? 0])),
                  ...Object.fromEntries(UPGRADABLE_TOOLS.map((t, i) => [`toolLevel_${t}`, raw.toolLevels[i] ?? 0])),
                  /* empty hands are no tool and no item, so those counters are left out */
                  ...(raw.tool !== 0 ? { tool: raw.tool } : {}),
                  ...(raw.heldItem !== 0 ? { heldItem: raw.heldItem } : {}),
              }
            : {},
    };
}

const at = (address: number) => BigInt(address);
const u8 = (memory: GameMemory, address: number) => memory.read(at(address), 1)?.readUInt8(0);

function readRaw(memory: GameMemory): Hm64Raw | null {
    const mode = memory.read(at(S.mainLoopCallbackCurrentIndex), 2);
    const flags = memory.read(at(S.gCutsceneFlags), 4);
    const index = memory.read(at(S.gCutsceneIndex), 2);
    /* gBaseMapIndex, a u8, is the map you're on (live: 87 HOUSE in the house); gMainMapIndex isn't */
    const map = memory.read(at(S.gBaseMapIndex), 1);
    const gold = memory.read(at(S.gGold), 4);
    const player = memory.read(at(S.gPlayer), SIZES.Player);
    const affection = memory.read(at(S.npcAffection), C.MAX_NPCS);
    const bytes = {
        year: u8(memory, S.gYear) ?? null,
        season: u8(memory, S.gSeason) ?? null,
        day: u8(memory, S.gDayOfMonth) ?? null,
        hour: u8(memory, S.gHour) ?? null,
        minutes: u8(memory, S.gMinutes) ?? null,
        weather: u8(memory, S.gWeather) ?? null,
        maxStamina: u8(memory, S.gMaximumStamina) ?? null,
    };
    /* a half-read state is no state */
    if (!mode || !flags || !index || !map || !gold || !player || !affection || !isComplete(bytes)) return null;
    const pos = O['Player.coordinates'];
    return {
        ...bytes,
        mode: mode.readUInt16BE(0),
        cutsceneFlags: flags.readUInt32BE(0),
        cutsceneIndex: index.readUInt16BE(0),
        map: map.readUInt8(0),
        gold: gold.readUInt32BE(0),
        stamina: player.readUInt8(O['Player.currentStamina']),
        affection: Array.from({ length: C.MAX_NPCS }, (_, i) => affection.readUInt8(i)),
        pos: [player.readFloatBE(pos), player.readFloatBE(pos + 4), player.readFloatBE(pos + 8)],
        tool: player.readUInt8(O['Player.currentTool']),
        toolLevels: UPGRADABLE_TOOLS.map((_, i) => player.readUInt8(O['Player.toolLevels'] + i)),
        heldItem: player.readUInt8(O['Player.heldItem']),
    };
}

export const hm64Source: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NYWE.0', { region: 'hm64-us (decomp, matching sha1)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? hm64State(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};
