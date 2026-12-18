import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { bkActors, readActorSlots, type BkActorSlot } from './actors.js';
import { CONSTANTS as C, SYMBOLS as S } from './addresses.js';
import { HONEYCOMBS, honeycombFlag, JIGGIES, jiggyFlag, MUMBO_TOKEN_SET, scoreBitAt } from './collectibles.js';
import { NOTE_LEVELS, placeByMapId, type BkPlace } from './maps.js';
import {
    capacityCounter,
    CAULDRON_PAIRS,
    cauldronFlag,
    CHEATO_CODES,
    cheatoEnteredFlag,
    cheatoFlag,
    DOOR_OF_GRUNTY_FLAG,
    DOOR_OF_GRUNTY_OPEN,
    LAIR_ROUTES,
    lairRouteFlag,
    formFlag,
    RAW_FORM_COUNTER,
    FORMS,
    findForm,
    JINJO_COLOURS,
    jinjoCounter,
    NOTE_DOORS,
    noteDoorFlag,
    progressBit,
    PUZZLES,
    puzzleCounter,
    puzzlePiecesPlaced,
    WORLD_ENTRANCES,
    worldOpenFlag,
} from './progress.js';

/*
 * Banjo-Kazooie, US 1.0 (ROM header NBKE, version 0). The banjo-kazooie decomp builds this ROM
 * byte for byte (`make`, sha1 1fe16320…); every address and constant comes from
 * tools/bk-addresses.json through `gameslate-plugin addresses`, run on that build's linker map.
 * The globals' structs are declared inside .c files, so their fields can't be probed; each field
 * read here is the one its accessor's compiled code reads (objdump -dr on the build's objects):
 *
 * - sGameState.game_mode, s32 at +4 (getGameMode: `lw v0, 4`, code_5C870.c);
 * - sGsWorldData.map, s32 at +4 (gsworld_getMap: `lw v0, 4`, gsworld.c);
 * - D_80385F30, the item counts, s32 per item_e (item_getCount: `sll 2; lw 0`, code_BEF20.c);
 * - sItemscoreNoteScores, each level's best note count, u8 per level_e (code_BEF20.c);
 * - jiggyscore, sHoneycombScore, sMumboTokenScore: one bit per id, in byte (id - 1) / 8 at bit
 *   id & 7, the game's own indexing (jiggyscore.c, honeycombscore.c, mumboscore.c);
 * - learnedAbilities, a bit per ability_e (ability_hasLearned, abilityprogress.c);
 * - sPlayerPosition (a file-static: playerposition.c's .bss + 0) and yaw_deg, in degrees;
 * - gFileProgressFlags' bits (fileProgressBits) and bsStoredState.transformation, u8
 *   (bsStoredStateTransformation): both fields of structs declared in .c files, placed by the
 *   address spec's `statics` with their accessors' loads as evidence; the bits read in progress.ts;
 * - the actor array, suBaddieActorArray (actors.ts).
 */

export const GAME_ID = 'banjo-kazooie';

export const JIGGY_COUNT = JIGGIES.length;
export const HONEYCOMB_COUNT = HONEYCOMBS.length;
export const MUMBO_TOKEN_COUNT = C.MUMBOTOKEN_LAST;
/* each world holds 100 notes (itemscore_noteScores_update's dialog at 100, code_BEF20.c) */
export const NOTES_PER_LEVEL = 100;

/* the score arrays' sizes, from their declarations */
const ITEM_SLOTS = 0x2c; /* D_80385F30[0x2C] */
const NOTE_SCORE_SLOTS = 0xe; /* read through level 0xD, past the declared 0xB (itemscore_noteScores_clear) */
const JIGGY_BYTES = 0xd; /* jiggyscore.D_803832C0[0xD] */
const HONEYCOMB_BYTES = 3; /* sHoneycombScore[3] */
const MUMBO_TOKEN_BYTES = 16; /* MUMBOSCORE_SIZE */
const GAME_MODE_OFFSET = 4;
const MAP_OFFSET = 4;
/* fileProgressFlag_getSizeAndPtr */
const PROGRESS_BYTES = 0x25;

/** Abilities the player learns, by item id: ability_e less camera control (known from the start)
 * and the first note door (a tutorial marker, not a move). */
/** each move, with the word that tells it apart for its slot (Beak Barge, Bomb and Buster all start "Beak") */
export const MOVES: ReadonlyArray<{ id: string; label: string; short: string; ability: number }> = [
    { id: 'move-barge', label: 'Beak Barge', short: 'Barge', ability: C.ABILITY_0_BARGE },
    { id: 'move-beak-bomb', label: 'Beak Bomb', short: 'Bomb', ability: C.ABILITY_1_BEAK_BOMB },
    { id: 'move-beak-buster', label: 'Beak Buster', short: 'Buster', ability: C.ABILITY_2_BEAK_BUSTER },
    { id: 'move-claw-swipe', label: 'Claw Swipe', short: 'Swipe', ability: C.ABILITY_4_CLAW_SWIPE },
    { id: 'move-climb', label: 'Climb', short: 'Climb', ability: C.ABILITY_5_CLIMB },
    { id: 'move-eggs', label: 'Egg Firing', short: 'Eggs', ability: C.ABILITY_6_EGGS },
    { id: 'move-feathery-flap', label: 'Feathery Flap', short: 'Flap', ability: C.ABILITY_7_FEATHERY_FLAP },
    { id: 'move-flap-flip', label: 'Flap Flip', short: 'Flip', ability: C.ABILITY_8_FLAP_FLIP },
    { id: 'move-flight', label: 'Flight', short: 'Flight', ability: C.ABILITY_9_FLIGHT },
    { id: 'move-jump-higher', label: 'Higher jump', short: 'Jump', ability: C.ABILITY_A_HOLD_A_JUMP_HIGHER },
    { id: 'move-rat-a-tat-rap', label: 'Rat-a-tat Rap', short: 'Rap', ability: C.ABILITY_B_RATATAT_RAP },
    { id: 'move-roll', label: 'Forward Roll', short: 'Roll', ability: C.ABILITY_C_ROLL },
    { id: 'move-shock-jump', label: 'Shock Spring Jump', short: 'Shock', ability: C.ABILITY_D_SHOCK_JUMP },
    { id: 'move-wading-boots', label: 'Wading Boots', short: 'Wading', ability: C.ABILITY_E_WADING_BOOTS },
    { id: 'move-dive', label: 'Dive', short: 'Dive', ability: C.ABILITY_F_DIVE },
    { id: 'move-talon-trot', label: 'Talon Trot', short: 'Trot', ability: C.ABILITY_10_TALON_TROT },
    { id: 'move-turbo-talon', label: 'Turbo Talon Trainers', short: 'Turbo', ability: C.ABILITY_11_TURBO_TALON },
    { id: 'move-wonderwing', label: 'Wonderwing', short: 'Wonder', ability: C.ABILITY_12_WONDERWING },
];

export { honeycombFlag, jiggyFlag };
export const notesCounter = (levelSlug: string) => `notes_${levelSlug}`;

/** What one poll reads. */
export interface BkRaw {
    gameMode: number;
    mapId: number;
    /** item counts by item_e */
    items: readonly number[];
    /** best note count by level_e */
    noteScores: readonly number[];
    jiggies: Uint8Array;
    honeycombs: Uint8Array;
    mumboTokens: Uint8Array;
    learnedAbilities: number;
    /** the save's progress bits (gFileProgressFlags) */
    progressFlags: Uint8Array;
    /** transformation_e: 0 until clearScoreStates first runs */
    transformation: number;
    position: { x: number; y: number; z: number };
    yawDeg: number;
    /** the actor array's used slots, read in play only; null outside play, or when the game
     * kept moving the array under the poll (actors unknown) */
    actors: readonly BkActorSlot[] | null;
}

/** The game's score bit for an id: byte (id - 1) / 8, bit id & 7 (jiggyscore_isCollected). */
export function scoreBit(bytes: Uint8Array, id: number): boolean {
    const at = scoreBitAt(id);
    const byte = bytes[at.index];
    if (byte === undefined) throw new Error(`Banjo-Kazooie score id ${id} is past ${bytes.length} bytes`);
    return (byte & at.mask) !== 0;
}

function itemCount(raw: BkRaw, item: number): number {
    const count = raw.items[item];
    if (count === undefined) throw new Error(`Banjo-Kazooie has no count for item ${item}`);
    return count;
}

function noteScore(raw: BkRaw, level: number): number {
    const score = raw.noteScores[level];
    if (score === undefined) throw new Error(`Banjo-Kazooie has no note score for level ${level}`);
    return score;
}

const DEMO_MODES: ReadonlySet<number> = new Set([C.GAME_MODE_6_FILE_PLAYBACK, C.GAME_MODE_7_ATTRACT_DEMO]);
/* the extras func_802E4A08 also counts as not playing: Bottles' bonus, the credits' picture
 * box, Stop 'n' Swop's picture, and mode 5 */
const SHOW_MODES: ReadonlySet<number> = new Set([
    C.GAME_MODE_5_UNKNOWN,
    C.GAME_MODE_8_BOTTLES_BONUS,
    C.GAME_MODE_9_BANJO_AND_KAZOOIE,
    C.GAME_MODE_A_SNS_PICTURE,
]);
const TITLE_MAPS: ReadonlySet<number> = new Set([C.MAP_1E_CS_START_NINTENDO, C.MAP_1F_CS_START_RAREWARE]);

type BkScene = Pick<BkRaw, 'gameMode' | 'mapId'>;

function phaseOf(raw: BkScene, place: BkPlace | undefined): GameState['phase'] {
    /* game_setMode(2) runs every map change (game_changeMap), 1 the Start-to-skip that precedes it */
    if (raw.gameMode === C.GAME_MODE_1_UNKNOWN || raw.gameMode === C.GAME_MODE_2_UNKNOWN) return 'loading';
    if (DEMO_MODES.has(raw.gameMode)) return 'menu';
    if (SHOW_MODES.has(raw.gameMode)) return 'cutscene';
    if (raw.gameMode !== C.GAME_MODE_3_NORMAL && raw.gameMode !== C.GAME_MODE_4_PAUSED)
        throw new Error(`Banjo-Kazooie game mode ${raw.gameMode} is not a mode`);
    if (TITLE_MAPS.has(raw.mapId)) return 'title';
    if (raw.mapId === C.MAP_91_FILE_SELECT) return 'menu';
    if (place?.level === C.LEVEL_D_CUTSCENE) return 'cutscene';
    return raw.gameMode === C.GAME_MODE_4_PAUSED ? 'paused' : 'in_stage';
}

function placeOf(raw: BkScene): BkPlace | undefined {
    if (raw.gameMode !== C.GAME_MODE_3_NORMAL && raw.gameMode !== C.GAME_MODE_4_PAUSED) return undefined;
    const place = placeByMapId(raw.mapId);
    if (!place) throw new Error(`Banjo-Kazooie map ${raw.mapId} is not a place`);
    return place;
}

/** The save's flags: every jiggy and honeycomb piece, and the lair's doors, routes and Cheato codes. */
export function saveFlags(raw: BkRaw): Record<string, boolean> {
    const flags: Record<string, boolean> = {};
    for (const j of JIGGIES) flags[jiggyFlag(j.slug)] = scoreBit(raw.jiggies, j.id);
    for (const h of HONEYCOMBS) flags[honeycombFlag(h.slug)] = scoreBit(raw.honeycombs, h.id);
    return { ...flags, ...lairFlags(raw.progressFlags) };
}

/** The lair's progress bits: note doors, world entrances, routes, warp cauldrons and Cheato's codes. */
function lairFlags(bits: Uint8Array): Record<string, boolean> {
    const flags: Record<string, boolean> = { [DOOR_OF_GRUNTY_OPEN]: progressBit(bits, DOOR_OF_GRUNTY_FLAG) };
    for (const d of NOTE_DOORS) flags[noteDoorFlag(d)] = progressBit(bits, d.progressFlag);
    for (const w of WORLD_ENTRANCES) flags[worldOpenFlag(w.slug)] = progressBit(bits, w.progressFlag);
    for (const r of LAIR_ROUTES) flags[lairRouteFlag(r.slug)] = progressBit(bits, r.progressFlag);
    for (const p of CAULDRON_PAIRS) p.progressFlags.forEach((bit, i) => (flags[cauldronFlag(p.slug, i)] = progressBit(bits, bit)));
    for (const c of CHEATO_CODES) {
        flags[cheatoFlag(c.slug)] = progressBit(bits, c.progressFlag);
        flags[cheatoEnteredFlag(c.slug)] = progressBit(bits, c.enteredFlag);
    }
    return flags;
}

const countBits = (bytes: Uint8Array, last: number) => Array.from({ length: last }, (_, i) => scoreBit(bytes, i + 1)).filter(Boolean).length;

/** The save's counters: jiggies, honeycomb pieces and Mumbo tokens found, and each world's best notes. */
export function saveCounters(raw: BkRaw): Record<string, number> {
    const counters: Record<string, number> = {
        jiggies: JIGGIES.filter(j => scoreBit(raw.jiggies, j.id)).length,
        honeycombs: HONEYCOMBS.filter(h => scoreBit(raw.honeycombs, h.id)).length,
        mumboTokensFound: countBits(raw.mumboTokens, MUMBO_TOKEN_COUNT),
        notes: NOTE_LEVELS.reduce((sum, l) => sum + noteScore(raw, l.id), 0),
        noteDoorsOpen: NOTE_DOORS.filter(d => progressBit(raw.progressFlags, d.progressFlag)).length,
        /* the game's own test: jigsawPicture_isJigsawPictureComplete (lair/jigsawpicture.c) compares
         * the pieces placed `==` the picture's cost, so a hacked 12 of 10 is no finished puzzle */
        puzzlesDone: PUZZLES.filter(p => puzzlePiecesPlaced(raw.progressFlags, p) === p.pieces).length,
        worldsOpen: WORLD_ENTRANCES.filter(w => progressBit(raw.progressFlags, w.progressFlag)).length,
    };
    for (const c of CHEATO_CODES) counters[capacityCounter(c)] = progressBit(raw.progressFlags, c.enteredFlag) ? c.capacity * 2 : c.capacity;
    for (const level of NOTE_LEVELS) counters[notesCounter(level.slug)] = noteScore(raw, level.id);
    for (const p of PUZZLES) counters[puzzleCounter(p)] = puzzlePiecesPlaced(raw.progressFlags, p);
    return counters;
}

/** What Banjo carries now: the HUD's counts. */
function heldCounters(raw: BkRaw): Record<string, number> {
    return {
        levelNotes: itemCount(raw, C.ITEM_C_NOTE),
        eggs: itemCount(raw, C.ITEM_D_EGGS),
        redFeathers: itemCount(raw, C.ITEM_F_RED_FEATHER),
        goldFeathers: itemCount(raw, C.ITEM_10_GOLD_FEATHER),
        ...jinjoCounters(raw),
        health: itemCount(raw, C.ITEM_14_HEALTH),
        healthMax: itemCount(raw, C.ITEM_15_HEALTH_TOTAL),
        lives: itemCount(raw, C.ITEM_16_LIFE),
        air: itemCount(raw, C.ITEM_17_AIR),
        mumboTokens: itemCount(raw, C.ITEM_1C_MUMBO_TOKEN),
    };
}

/** Banjo's form: one flag per form, the current one set. */
function formFlags(raw: BkRaw): Record<string, boolean> {
    /* a transformation_e past the table names no form: the flags are left out (unknown) and the
       value is shown raw (formCounter), the rest of the state kept (fail-loud.md, "The game's own value") */
    const current = findForm(raw.transformation);
    if (!current) return {};
    return Object.fromEntries(FORMS.map(f => [formFlag(f.slug), f === current]));
}

/** A transformation_e past the table, raw, as `rawForm` (HACKED-02); a named form is in the flags. */
const formCounter = (raw: BkRaw): Record<string, number> =>
    findForm(raw.transformation) ? {} : { [RAW_FORM_COUNTER]: raw.transformation };

/** The Jinjos found this visit: a counter per colour (0 or 1) and their count, from the mask. */
function jinjoCounters(raw: BkRaw): Record<string, number> {
    /* bits past the five name no colour (only a hacked save sets them): each colour reads its own bit */
    const mask = itemCount(raw, C.ITEM_12_JINJOS);
    const found = JINJO_COLOURS.map(j => [jinjoCounter(j.slug), (mask >>> j.bit) & 1] as const);
    return { ...Object.fromEntries(found), jinjos: found.filter(([, f]) => f === 1).length };
}

/** In a world, playing or paused: where Banjo, his actors and his HUD are live. */
function isPlaying(raw: BkScene): boolean {
    const phase = phaseOf(raw, placeOf(raw));
    return phase === 'in_stage' || phase === 'paused';
}

function locationOf(place: BkPlace | undefined, phase: GameState['phase']): string {
    if (phase === 'cutscene') return 'cutscene';
    if (!place || phase === 'title' || phase === 'menu') return 'menus';
    return place.level === C.LEVEL_D_CUTSCENE ? 'cutscene' : place.slug;
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function bkState(raw: BkRaw, asOf: number): GameState {
    const place = placeOf(raw);
    const phase = phaseOf(raw, place);
    const playing = isPlaying(raw);
    /*
     * file select loads each file's scores as the cursor passes it (gameSelect.c), and the demos
     * play their own; anywhere else (a map change keeps the old map, a cutscene, Bottles' bonus)
     * the chosen file's save stays in RAM
     */
    const fileChosen =
        !DEMO_MODES.has(raw.gameMode) && !TITLE_MAPS.has(raw.mapId) && raw.mapId !== C.MAP_91_FILE_SELECT;
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId: locationOf(place, phase),
        position: playing ? { ...raw.position, headingDeg: raw.yawDeg } : null,
        ...(playing && raw.actors ? bkActors(raw.actors) : {}),
        /* the moves are the file's: none chosen, they're left out (not tracked), not "none learned" */
        ...(fileChosen ? { inventory: MOVES.filter(m => ((raw.learnedAbilities >>> m.ability) & 1) === 1).map(m => m.id) } : {}),
        objectives: {},
        /* the Mumbo tokens' save bits, which the map's token pins read one by one */
        ...(fileChosen ? { flagSets: { [MUMBO_TOKEN_SET]: Array.from(raw.mumboTokens) } } : {}),
        flags: {
            ...(fileChosen ? saveFlags(raw) : {}),
            ...(playing ? formFlags(raw) : {}),
        },
        counters: {
            ...(fileChosen ? saveCounters(raw) : {}),
            ...(playing ? { ...heldCounters(raw), ...formCounter(raw) } : {}),
        },
    };
}

const at = (address: number) => BigInt(address);

function readRaw(memory: GameMemory): BkRaw | null {
    const mode = memory.read(at(S.sGameState + GAME_MODE_OFFSET), 4);
    const map = memory.read(at(S.sGsWorldData + MAP_OFFSET), 4);
    const items = memory.read(at(S.D_80385F30), ITEM_SLOTS * 4);
    const notes = memory.read(at(S.sItemscoreNoteScores), NOTE_SCORE_SLOTS);
    const jiggies = memory.read(at(S.jiggyscore), JIGGY_BYTES);
    const honeycombs = memory.read(at(S.sHoneycombScore), HONEYCOMB_BYTES);
    const mumboTokens = memory.read(at(S.sMumboTokenScore), MUMBO_TOKEN_BYTES);
    const abilities = memory.read(at(S.learnedAbilities), 4);
    const progress = memory.read(at(S.fileProgressBits), PROGRESS_BYTES);
    const transformation = memory.read(at(S.bsStoredStateTransformation), 1);
    const position = memory.read(at(S.sPlayerPosition), 12);
    const yaw = memory.read(at(S.yaw_deg), 4);
    if (!mode || !map || !items || !notes || !jiggies || !honeycombs || !mumboTokens || !abilities || !progress || !transformation || !position || !yaw)
        return null;
    const gameMode = mode.readInt32BE(0);
    /* BSS zero until game_init's first game_setMode: no game yet */
    if (gameMode === 0) return null;
    const scene = { gameMode, mapId: map.readInt32BE(0) };
    return {
        ...scene,
        items: Array.from({ length: ITEM_SLOTS }, (_, i) => items.readInt32BE(i * 4)),
        noteScores: Array.from(notes.data),
        jiggies: Uint8Array.from(jiggies.data),
        honeycombs: Uint8Array.from(honeycombs.data),
        mumboTokens: Uint8Array.from(mumboTokens.data),
        learnedAbilities: abilities.readUInt32BE(0),
        progressFlags: Uint8Array.from(progress.data),
        transformation: transformation.readUInt8(0),
        position: { x: position.readFloatBE(0), y: position.readFloatBE(4), z: position.readFloatBE(8) },
        yawDeg: yaw.readFloatBE(0),
        actors: isPlaying(scene) ? readActorSlots(memory) : null,
    };
}

export const bkSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'inventory', 'objectives', 'stats', 'chat_chips', 'map_2d'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NBKE.0', { region: 'bk-us-1.0 (decomp, matching sha1)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? bkState(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};
