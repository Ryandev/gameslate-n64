import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { classifyPm64Npcs, readWorldNpcs, type Pm64RawNpc } from './actors.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { AREAS, PARTNERS } from './data.js';
import { PM64_ITEMS } from './items.js';
import { PM64_STORY } from './story.js';
import { GAME_FLAGS_SET } from './pin-categories.js';

/*
 * Paper Mario, US (ROM header NMQE, version 0). The pmret/papermario decomp builds this ROM
 * byte-identical (sha1 3837f44c…), so its symbols are a source: every address, offset and constant
 * here comes from tools/pm64-addresses.json through `gameslate-plugin addresses`
 * (plugin/paper-mario-64/addresses.ts). The game mode is the step function in gMainGameMode's first slot
 * (set_game_mode_slot copies each mode's functions there).
 */

export const GAME_ID = 'paper-mario-64';

/* the mode the first slot is running, by its step function */
const MODES = new Map<number, { phase: GameState['phase']; variant?: string }>([
    [S.state_step_world, { phase: 'in_stage', variant: 'field' }],
    [S.state_step_battle, { phase: 'in_stage', variant: 'battle' }],
    [S.state_step_end_battle, { phase: 'in_stage', variant: 'battle' }],
    [S.state_step_pause, { phase: 'paused' }],
    [S.state_step_unpause, { phase: 'paused' }],
    [S.state_step_change_map, { phase: 'loading' }],
    [S.state_step_enter_world, { phase: 'loading' }],
    [S.state_step_exit_file_select, { phase: 'loading' }],
    [S.state_step_file_select, { phase: 'menu' }],
    [S.state_step_title_screen, { phase: 'title' }],
    [S.state_step_startup, { phase: 'title' }],
    [S.state_step_logos, { phase: 'title' }],
    [S.state_step_intro, { phase: 'cutscene' }],
    [S.state_step_demo, { phase: 'cutscene' }],
    [S.state_step_game_over, { phase: 'cutscene' }],
]);

const PARTNER_SLOTS = 12;
const KEY_ITEMS = 32;
const BADGES = 128;
const ITEMS = 10;
const EQUIPPED_BADGES = 64;
/* SaveData.globalFlags: s32[64], up to globalBytes */
const GAME_FLAG_BYTES = O['SaveData.globalBytes'] - O['SaveData.globalFlags'];
/* PlayerData.starPower: a segment is 0x20 (SP_PER_SEG), a whole star 0x100 (SP_PER_BAR) */
const STAR_POWER_PER_STAR = 0x100;

/* level_up.c: a level every 100 star points, up to level 27, where they stay at 0 */
const POINTS_PER_LEVEL = 100;
const TOP_LEVEL = 27;

/** PlayerData, as one poll reads it. */
export interface Pm64Player {
    hp: number;
    maxHp: number;
    fp: number;
    maxFp: number;
    bp: number;
    level: number;
    coins: number;
    starPieces: number;
    starPoints: number;
    boots: number;
    hammer: number;
    maxStarPower: number;
    starPower: number;
    curPartner: number;
    /** partner ids whose slot is enabled */
    partners: number[];
    /** item ids (0, none, left out) */
    items: number[];
    keyItems: number[];
    badges: number[];
    equippedBadges: number[];
}

/** What one poll reads. */
export interface Pm64Raw {
    /** gMainGameMode[0].step */
    step: number;
    /** GameStatus.demoState: non-zero while the title screen's attract demo plays (it runs in the
     * world and battle modes with its own area, partner and story: state_demo.c) */
    demoState: number;
    area: number;
    map: number;
    /** the save's GB_StoryProgress (game byte 0), signed */
    story: number;
    /** the save's game flags (SaveData.globalFlags) as bytes, in the console's order */
    gameFlags: number[];
    player: Pm64Player;
    pos: [number, number, number] | null;
    yawDeg: number | null;
    context?: number;
    npcs?: Pm64RawNpc[];
}

/** An item id's inventory id (`item_FireFlower`); undefined for none or an unknown id. */
export const itemId = (id: number) => {
    const item = id > 0 ? PM64_ITEMS[id] : undefined;
    return item ? `item_${item[0]}` : undefined;
};

const partnerById = (id: number) => PARTNERS.find(p => p.index === id);

/** A chapter's progress counter: how many of its story values the save has passed. */
export const chapterCounter = (chapter: number) => `chapter${chapter}`;

/* BP the equipped badges cost (each badge's move's costBP) */
const bpUsed = (badges: readonly number[]) => badges.reduce((sum, id) => sum + (PM64_ITEMS[id]?.[3] ?? 0), 0);

function inventoryOf(p: Pm64Player): string[] {
    const ids = [...p.items, ...p.keyItems, ...p.badges].flatMap(id => itemId(id) ?? []);
    return [...p.partners.flatMap(id => partnerById(id)?.id ?? []).map(id => `partner_${id}`), ...ids];
}

/** What the next level still needs; 0 at the top. While a won battle's points are tallied the game
 * takes the 100 off before it raises the level, so until then this counts from the level before. */
function nextLevel({ level, starPoints }: Pm64Player): Record<string, number> {
    if (level >= TOP_LEVEL) return { expToNext: 0 };
    const left = POINTS_PER_LEVEL - starPoints;
    /* the game can hold a full 100: 0 left would say this is the top */
    return left > 0 ? { expToNext: left, expStep: POINTS_PER_LEVEL } : {};
}

function countersOf(raw: Pm64Raw): Record<string, number> {
    const p = raw.player;
    return {
        hp: p.hp,
        maxHp: p.maxHp,
        fp: p.fp,
        maxFp: p.maxFp,
        bp: p.bp,
        level: p.level,
        coins: p.coins,
        starPoints: p.starPoints,
        ...nextLevel(p),
        starPieces: p.starPieces,
        boots: p.boots,
        hammer: p.hammer,
        starSpirits: p.maxStarPower,
        starPower: Math.floor((p.starPower / STAR_POWER_PER_STAR) * 100) / 100,
        story: raw.story,
        bpUsed: bpUsed(p.equippedBadges),
        ...Object.fromEntries(
            PM64_STORY.map((values, i) => [chapterCounter(i), values.filter(v => v <= raw.story).length]),
        ),
    };
}

/* Non-playable rooms that run under state_step_world: kmr_21..24, kmr_30 (area 0, maps 12..16),
 * Credits end_00..01 (area 24), and Game Over gv_01 after fade-in (area 26). */
function nonPlayablePhase(area: number, map: number): 'cutscene' | 'menu' | null {
    if (area === 0 && map === 15) return 'menu';
    if (area === 0 && map >= 12 && map <= 16) return 'cutscene';
    if (area === 24 || area === 26) return 'cutscene';
    return null;
}

/** Raw values in, a GameState out (pure: the tests drive it); null for a mode it doesn't know. */
export function pm64State(raw: Pm64Raw, asOf: number): GameState | null {
    const known = MODES.get(raw.step);
    if (!known) return null;
    const cardPhase = nonPlayablePhase(raw.area, raw.map);
    const mode =
        raw.demoState !== 0
            ? { phase: 'title' as const }
            : cardPhase && (known.phase === 'in_stage' || known.phase === 'paused')
              ? { phase: cardPhase }
              : known;
    const area = AREAS[raw.area];
    const playing = mode.phase === 'in_stage' || mode.phase === 'paused';
    const partner = partnerById(raw.player.curPartner);
    /* During battle, btl_save_world_cameras overwrites gPlayerStatus.pos with (0, -1000, 0). */
    const hasPos =
        playing &&
        mode.variant !== 'battle' &&
        raw.context !== C.CONTEXT_BATTLE &&
        cardPhase === null &&
        raw.pos !== null &&
        raw.pos.every(Number.isFinite) &&
        raw.yawDeg !== null &&
        Number.isFinite(raw.yawDeg);
    const actors =
        hasPos && raw.npcs !== undefined ? classifyPm64Npcs(raw.npcs, raw.map) : undefined;
    return {
        phase: mode.phase,
        provenance: { source: 'ram', asOf },
        locationId: playing ? (area?.id ?? `area-${raw.area}`) : 'menus',
        ...(mode.variant ? { variant: mode.variant } : {}),
        position: hasPos && raw.pos && raw.yawDeg !== null
            ? { x: raw.pos[0], y: raw.pos[1], z: raw.pos[2], headingDeg: raw.yawDeg, roomId: raw.map }
            : null,
        ...(actors ? { enemies: actors.enemies, npcs: actors.npcs } : {}),
        /* the file's items, in play only: left out at the menus (not tracked), so `has` reads unknown */
        ...(playing ? { inventory: inventoryOf(raw.player) } : {}),
        ...(playing && partner ? { equipped: `partner_${partner.id}` } : {}),
        objectives: {},
        /* the file's game flags, in play only: the item pins read them, and read unknown at the menus */
        ...(playing ? { flagSets: { [GAME_FLAGS_SET]: raw.gameFlags } } : {}),
        flags: !playing
            ? {}
            : Object.fromEntries(
            raw.player.equippedBadges.flatMap(id => {
                const item = itemId(id);
                return item ? [[`wearing_${item}`, true] as const] : [];
            }),
        ),
        counters: playing ? countersOf(raw) : {},
    };
}

type Block = { readInt8(at: number): number; readUInt8(at: number): number; readInt16BE(at: number): number };

const s16s = (b: Block, at: number, n: number) =>
    Array.from({ length: n }, (_, i) => b.readInt16BE(at + i * 2)).filter(id => id > 0);

/** PlayerData from its block. */
export function playerFrom(b: Block): Pm64Player {
    const partnerBase = O['PlayerData.partners'];
    const partnerBytes = SIZES.PartnerData;
    return {
        hp: b.readInt8(O['PlayerData.curHP']),
        maxHp: b.readInt8(O['PlayerData.curMaxHP']),
        fp: b.readInt8(O['PlayerData.curFP']),
        maxFp: b.readInt8(O['PlayerData.curMaxFP']),
        bp: b.readInt8(O['PlayerData.maxBP']),
        level: b.readInt8(O['PlayerData.level']),
        coins: b.readInt16BE(O['PlayerData.coins']),
        starPieces: b.readUInt8(O['PlayerData.starPieces']),
        starPoints: b.readInt8(O['PlayerData.starPoints']),
        boots: b.readInt8(O['PlayerData.bootsLevel']),
        hammer: b.readInt8(O['PlayerData.hammerLevel']),
        maxStarPower: b.readInt8(O['PlayerData.maxStarPower']),
        starPower: b.readInt16BE(O['PlayerData.starPower']),
        curPartner: b.readInt8(O['PlayerData.curPartner']),
        partners: Array.from({ length: PARTNER_SLOTS }, (_, i) => i).filter(
            i => i > 0 && b.readUInt8(partnerBase + i * partnerBytes) !== 0,
        ),
        items: s16s(b, O['PlayerData.invItems'], ITEMS),
        keyItems: s16s(b, O['PlayerData.keyItems'], KEY_ITEMS),
        badges: s16s(b, O['PlayerData.badges'], BADGES),
        equippedBadges: s16s(b, O['PlayerData.equippedBadges'], EQUIPPED_BADGES),
    };
}

const at = (address: number) => BigInt(address);

function readRaw(memory: GameMemory): Pm64Raw | null {
    const mode = memory.read(at(S.gMainGameMode + O['GameMode.step']), 4);
    const status = memory.read(at(S.gGameStatus), SIZES.GameStatus);
    const player = memory.read(at(S.gPlayerData), SIZES.PlayerData);
    /* GB_StoryProgress is game byte 0: SaveData.globalBytes[0] */
    const story = memory.read(at(S.gCurrentSaveFile + O['SaveData.globalBytes']), 1);
    const flags = memory.read(at(S.gCurrentSaveFile + O['SaveData.globalFlags']), GAME_FLAG_BYTES);
    if (!mode || !status || !player || !story || !flags) return null;
    const ps = memory.read(at(S.gPlayerStatus), SIZES.PlayerStatus);
    const pos = O['PlayerStatus.pos'];
    const context = status.readInt8(O['GameStatus.context']);
    const area = status.readInt16BE(O['GameStatus.areaID']);
    const map = status.readInt16BE(O['GameStatus.mapID']);
    const demoState = status.readInt8(O['GameStatus.demoState']);
    const step = mode.readUInt32BE(0);
    const inField =
        demoState === 0 &&
        context !== C.CONTEXT_BATTLE &&
        (step === S.state_step_world || step === S.state_step_pause || step === S.state_step_unpause) &&
        nonPlayablePhase(area, map) === null;
    return {
        step,
        demoState,
        context,
        area,
        map,
        story: story.readInt8(0),
        gameFlags: Array.from({ length: GAME_FLAG_BYTES }, (_, i) => flags.readUInt8(i)),
        player: playerFrom(player),
        pos: ps ? [ps.readFloatBE(pos), ps.readFloatBE(pos + 4), ps.readFloatBE(pos + 8)] : null,
        yawDeg: ps ? ps.readFloatBE(O['PlayerStatus.curYaw']) : null,
        ...(inField ? { npcs: readWorldNpcs(memory, area, map) } : {}),
    };
}

export const pm64Source: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'map_2d', 'inventory', 'objectives', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NMQE.0', { region: 'pm64-us (decomp, byte-identical)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? pm64State(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};
