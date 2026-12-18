import type { GameState, NpcActor } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { HM64_NPC_NAMES } from './exits.js';
import { ownedOf, TOOL_IDS } from './inventory.js';
import { milestoneFlags } from './milestones.js';
import { HM64_MAPS } from './maps.js';
import { isComplete } from '../leads.js';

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
    /** gPlayer.direction (0..7 CW from South +Z; graphic.c:672) */
    direction?: number;
    /** whether entities[0] is controlled by a cutscene (ENTITY_MAP_SPACE_INDEPENDENT, entity.h:20) */
    playerCutsceneControlled?: boolean;
    /** villagers currently loaded on gBaseMapIndex (npc.c:446) */
    npcs?: NpcActor[];
    /** gPlayer.currentTool, 0 for none (items.h's tool ids) */
    tool: number;
    /** gPlayer.toolLevels: upgrades of tools 1-5 */
    toolLevels: number[];
    /** gPlayer.heldItem, 0 for nothing (items.h's held-item ids) */
    heldItem: number;
    /** gPlayer.toolSlots then currentTool: the rucksack's MAX_TOOL_SLOTS_RUCKSACK tool slots */
    toolSlots: number[];
    /** gToolboxSlots: the house's toolbox */
    toolbox: number[];
    /** gPlayer.keyItemSlots */
    keyItems: number[];
    /** lifeEventBits, as u32 words (milestones.ts) */
    lifeEvents: number[];
    /** gPlayer.belongingsSlots: the rucksack's goods (heldItem, what's in Pete's hands, isn't one) */
    rucksack: number[];
}

/** the tools whose upgrades gPlayer.toolLevels holds, in its order: tools 1-5
 * (overlayScreens.c, the tool-level switch) */
export const UPGRADABLE_TOOLS = ['sickle', 'hoe', 'ax', 'hammer', 'watering_can'] as const;

/* graphic.c:672: direction 0..7 is world-compass CW from South (+Z); North (-Z, up) is 4 */
export const directionToHeadingDeg = (direction: number): number =>
    direction < 8 ? ((direction + 4) % 8) * 45 : 180;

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
    /* Background cutscene banks stay CUTSCENE_ACTIVE during free-roam in Mine 2, Winter Cave, and
     * 5 PM Farm; Pete loses free movement only when ENTITY_MAP_SPACE_INDEPENDENT is set on entities[0]
     * (transition.c:57, entity.c:897). Default true when omitted in synthetic unit tests. */
    if (phase === 'in_stage' && raw.cutsceneFlags & C.CUTSCENE_ACTIVE && (raw.playerCutsceneControlled ?? true)) {
        return 'cutscene';
    }
    return phase;
}

/* a tool code items.h doesn't name (a hacked save) marks nothing; the tool counter still holds it raw */
function equippedOf(inGame: boolean, tool: number): { equipped?: string } {
    const id = inGame && tool !== 0 ? ownedOf('tool', [tool])[0] : undefined;
    return id && TOOL_IDS.includes(id) ? { equipped: id } : {};
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function hm64State(raw: Hm64Raw, asOf: number): GameState {
    const phase = phaseOf(raw);
    const inGame = phase === 'in_stage' || phase === 'paused' || (phase === 'cutscene' && !isDemo(raw));
    const season = SEASONS[raw.season];
    const finitePos = raw.pos.every(Number.isFinite);
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId: inGame ? (HM64_MAPS.get(raw.map)?.[0] ?? `map-${raw.map}`) : 'menus',
        ...(inGame && season ? { variant: season } : {}),
        position:
            phase === 'in_stage' && finitePos
                ? {
                      x: raw.pos[0],
                      y: raw.pos[1],
                      z: raw.pos[2],
                      headingDeg: directionToHeadingDeg(raw.direction ?? 4),
                  }
                : null,
        ...(phase === 'in_stage' && raw.npcs && raw.npcs.length > 0 ? { npcs: raw.npcs } : {}),
        /* the file's tools and items, in the game only: left out at the menus and demos (not tracked) */
        ...(inGame
            ? { inventory: [...new Set([...ownedOf('tool', [...raw.toolSlots, ...raw.toolbox]), ...ownedOf('key', raw.keyItems), ...ownedOf('item', raw.rucksack)])] }
            : {}),
        /* the tool in hand, marked in Tools owned as the tool in use (design rule 7: one picture, not its name in a counter) */
        ...equippedOf(inGame, raw.tool),
        objectives: {},
        flags: inGame ? milestoneFlags(raw.lifeEvents) : {},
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

type MemBytes = NonNullable<ReturnType<GameMemory['read']>>;

const bytesAt = (buf: MemBytes, offset: number, count: number) => Array.from({ length: count }, (_, i) => buf.readUInt8(offset + i));

function readCoords(buf: MemBytes, base: number): [number, number, number] {
    return [buf.readFloatBE(base), buf.readFloatBE(base + 4), buf.readFloatBE(base + 8)];
}

function readNpcsOnMap(memory: GameMemory, entities: MemBytes | null, baseMap: number): NpcActor[] {
    if (!entities) return [];
    const npcBuf = memory.read(at(S.npcs), C.MAX_NPCS * SIZES.npcInfo);
    if (!npcBuf) return [];
    const activeMask = C.NPC_ACTIVE | C.NPC_ENTITY_LOADED;
    const out: NpcActor[] = [];
    for (let i = 0; i < C.MAX_NPCS; i++) {
        const nOff = i * SIZES.npcInfo;
        const flags = npcBuf.readUInt16BE(nOff + O['npcInfo.flags']);
        if ((flags & activeMask) !== activeMask) continue;
        if (npcBuf.readUInt8(nOff + O['npcInfo.levelIndex']) !== baseMap) continue;
        /* npc.h:76: u16 entityIndex (21..48 for villagers/wife/baby) */
        const entityIndex = npcBuf.readUInt16BE(nOff + O['npcInfo.entityIndex']);
        if (entityIndex === 0 || entityIndex >= C.MAX_ENTITIES) continue;
        const eOff = entityIndex * SIZES.Entity;
        if ((entities.readUInt16BE(eOff + O['Entity.flags']) & C.ENTITY_ACTIVE) === 0) continue;
        const [x, y, z] = readCoords(entities, eOff + O['Entity.coordinates']);
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
        const label = HM64_NPC_NAMES.get(i);
        if (!label) continue;
        out.push({
            id: `npc-${i}`,
            label,
            x,
            y,
            z,
            headingDeg: directionToHeadingDeg(npcBuf.readUInt8(nOff + O['npcInfo.direction'])),
        });
    }
    return out;
}

function readRaw(memory: GameMemory): Hm64Raw | null {
    const mode = memory.read(at(S.mainLoopCallbackCurrentIndex), 2);
    const flags = memory.read(at(S.gCutsceneFlags), 4);
    const index = memory.read(at(S.gCutsceneIndex), 2);
    /* gBaseMapIndex, a u8, is the map you're on (live: 87 HOUSE in the house); gMainMapIndex isn't */
    const map = memory.read(at(S.gBaseMapIndex), 1);
    const gold = memory.read(at(S.gGold), 4);
    const player = memory.read(at(S.gPlayer), SIZES.Player);
    const affection = memory.read(at(S.npcAffection), C.MAX_NPCS);
    const toolbox = memory.read(at(S.gToolboxSlots), C.MAX_TOOLBOX_SLOTS);
    const lifeEvents = memory.read(at(S.lifeEventBits), C.LIFE_EVENT_BYTES);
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
    if (!mode || !flags || !index || !map || !gold || !player || !affection || !toolbox || !lifeEvents || !isComplete(bytes)) return null;
    const mapId = map.readUInt8(0);
    const entities = memory.read(at(S.entities), C.MAX_ENTITIES * SIZES.Entity);
    const entity0Flags = entities ? entities.readUInt16BE(O['Entity.flags']) : 0;
    /* gPlayer.coordinates only syncs on loadLevel (transition.c:129); entities[0] (ENTITY_PLAYER)
     * holds Pete's live per-frame position whenever ENTITY_ACTIVE is set. */
    const entity0Active = entities !== null && (entity0Flags & C.ENTITY_ACTIVE) !== 0;
    const pos =
        entity0Active && entities
            ? readCoords(entities, O['Entity.coordinates'])
            : readCoords(player, O['Player.coordinates']);
    return {
        ...bytes,
        mode: mode.readUInt16BE(0),
        cutsceneFlags: flags.readUInt32BE(0),
        cutsceneIndex: index.readUInt16BE(0),
        map: mapId,
        gold: gold.readUInt32BE(0),
        stamina: player.readUInt8(O['Player.currentStamina']),
        affection: Array.from({ length: C.MAX_NPCS }, (_, i) => affection.readUInt8(i)),
        pos,
        direction: player.readUInt8(O['Player.direction']),
        playerCutsceneControlled: entity0Active ? (entity0Flags & C.ENTITY_MAP_SPACE_INDEPENDENT) !== 0 : true,
        npcs: readNpcsOnMap(memory, entities, mapId),
        tool: player.readUInt8(O['Player.currentTool']),
        toolLevels: UPGRADABLE_TOOLS.map((_, i) => player.readUInt8(O['Player.toolLevels'] + i)),
        heldItem: player.readUInt8(O['Player.heldItem']),
        /* storeTool and checkHaveTool run MAX_TOOL_SLOTS_RUCKSACK (9) over the 8-byte toolSlots:
         * the ninth is the byte after, currentTool, the tool in hand, which Pete still owns */
        toolSlots: bytesAt(player, O['Player.toolSlots'], C.MAX_TOOL_SLOTS_RUCKSACK),
        toolbox: bytesAt(toolbox, 0, C.MAX_TOOLBOX_SLOTS),
        keyItems: bytesAt(player, O['Player.keyItemSlots'], C.MAX_KEY_ITEMS),
        /* addItemToRucksack's ninth slot is heldItem, whatever is in Pete's hands: a baby, an animal
         * facing any of 8 ways, a tavern drink, ids items.h leaves unnamed. It stays the heldItem
         * counter; only the 8 goods slots are the rucksack. Their ids are the items items.c's
         * itemFlags marks ITEM_RUCKSACK_STORABLE, all 57 or lower and all named. */
        rucksack: bytesAt(player, O['Player.belongingsSlots'], C.MAX_RUCKSACK_SLOTS - 1),
        lifeEvents: Array.from({ length: C.LIFE_EVENT_BYTES / 4 }, (_, i) => lifeEvents.readUInt32BE(i * 4)),
    };
}

export const hm64Source: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'map_2d', 'inventory', 'stats', 'chat_chips'],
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
