import type { Bytes, GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { BOARD_EVENT_NAMES, BOARDS, CHARACTERS, getBoard, ISLAND_SCREENS, MINIGAMES, minigameSlug, OTHER_MINIGAMES } from './data.js';
import { LIVE_SPACE_TYPES } from './spaces.js';

/*
 * Mario Party, US (ROM header CLBE, version 0). The mariopartyrd/marioparty decompilation builds
 * this ROM (sha1 1159bd56…); addresses, offsets and sizes come from tools/mp1-addresses.json
 * through `gameslate-plugin addresses`.
 */

export const GAME_ID = 'mario-party';
const PLAYERS = C.NUM_OF_PLAYERS;
/*
 * The overlay running now. The decomp doesn't name it: omOvlGotoEx (0x8005E044, still asm) saves
 * the old id to 0x800C5968 (unless it is 0x83 or 0x7A) and stores its own a0 here (`lui a0,0x800f; lw a0,0x9f4(a0)` …
 * `sw s1,0x9f4(at)`), on every change: a call (omOvlCallEx), a return and a plain goto.
 */
export const CURRENT_OVERLAY = 0x800f09f4;
/*
 * D_800C56D0, the boards' overlays (57330.c): `.data`, whose first entry is 0x36 once boot has
 * copied the main segment into RAM. Before then RAM reads 0, omovlhisidx too, which would pass.
 */
export const BOARD_OVERLAY_TABLE = 0x800c56d0;
const FIRST_BOARD_OVERLAY = 0x36;
/* the last overlay the US ROM has: ovl_83_DebugMinigameMenu */
const LAST_OVERLAY = 0x83;
const PLAYER_IS_CPU = 1; /* PlayerIsCPU: flags & 1 */
/*
 * The board's spaces as the game holds them (`src/engine/spaces.c`; spaces.h names these by
 * address only): LoadBoardSpaces allocates `spaceCnt` BoardSpace records at D_800D8108 and sets
 * D_800F3290 to 1 last; FreeBoardSpaces sets it to 0 first, when a board's exit
 * (func_80056AF4) frees them. symbol_addrs.txt doesn't list D_ names, so the addresses tool can't
 * take these: the ROM-gated map.test.ts checks both functions' own stores and loads instead.
 */
export const BOARD_SPACES_PTR = 0x800d8108;
export const BOARD_SPACES_LOADED = 0x800f3290;
/* the boards hold 35..134 spaces (spaces.ts) */
const MAX_SPACES = 512;
/* the type lookups mask it: `D_800C51B0[space->spaceType & 0xf]` */
const SPACE_TYPE_MASK = 0xf;
const KSEG0_START = 0x80000000;
const KSEG0_END = 0x80800000;

export type OverlayKind = 'minigame' | 'board' | 'board-event' | 'menu' | 'title' | 'cutscene';

const BOARD_OVERLAYS: ReadonlySet<number> = new Set(BOARDS.map(b => b.overlay));
/* the ROM has no ovl_58: ovl_57 ends where ovl_59 starts (marioparty.yaml) */
const NO_OVERLAY = 0x58;
const TITLE_OVERLAYS: ReadonlySet<number> = new Set([0x66, 0x67, 0x81]);
/* ovl_61_OpeningScene and ovl_63_StaffScene */
const FILMS: ReadonlySet<number> = new Set([0x61, 0x63]);
/* the board's calls: Chance Time, ovl_35 (which hands back to the board or the pending call after
 * a mini-game, func_800568A4, and builds no players), the last five turns, results, star
 * purchases, Bowser's and each board's visits (ovl_3F..ovl_60), the board intro, Eternal Star's
 * results, Boo's steal */
const BOARD_EVENTS: ReadonlySet<number> = new Set([
    0x01,
    0x35,
    ...Array.from({ length: 0x60 - 0x3f + 1 }, (_, i) => 0x3f + i).filter(id => id !== NO_OVERLAY),
    0x62,
    0x64,
    0x65,
    /* Mini-Game Stadium's results, a mini-game's and the party's (board index 9) */
    0x7b,
    0x80,
]);

/** What an overlay is, by its id; throws on one the ROM doesn't have, as the read is wrong. */
export function overlayKind(overlay: number): OverlayKind {
    if (!Number.isInteger(overlay) || overlay < 0 || overlay > LAST_OVERLAY)
        throw new Error(`Mario Party overlay ${overlay} is past ovl_83`);
    if (overlay === NO_OVERLAY) throw new Error('Mario Party has no overlay 0x58');
    if (MINIGAMES.has(overlay) || OTHER_MINIGAMES.has(overlay)) return 'minigame';
    if (BOARD_OVERLAYS.has(overlay)) return 'board';
    if (BOARD_EVENTS.has(overlay)) return 'board-event';
    if (TITLE_OVERLAYS.has(overlay)) return 'title';
    if (FILMS.has(overlay)) return 'cutscene';
    /* the save check, Mushroom Village and its houses, the instructions, Mini-Game Island and
     * Stadium's screens, and the debug menus (ovl_68..ovl_83) */
    return 'menu';
}

const PHASES: Readonly<Record<OverlayKind, GameState['phase']>> = {
    minigame: 'in_stage',
    board: 'in_stage',
    'board-event': 'cutscene',
    menu: 'menu',
    title: 'title',
    cutscene: 'cutscene',
};

export interface Mp1Player {
    character: number;
    flags: number;
    coins: number;
    stars: number;
    /** coins_total: coins won and lost in mini-games, for the Mini-Game Star */
    minigameCoins: number;
    /** coins_max: the most coins held, for the Coin Star */
    mostCoins: number;
    happening: number;
    /** where player_obj stands and faces, read only on a board */
    place: { x: number; y: number; z: number; facing: [number, number] } | null;
}

/** What one poll reads. */
export interface Mp1Raw {
    overlay: number;
    board: number;
    maxTurns: number;
    turn: number;
    currentPlayer: number;
    players: Mp1Player[];
    /** each space's type now, by index, read only on a board with its spaces loaded */
    spaceTypes: number[] | null;
    /** GwQuest's lives and coins, read only on Mini-Game Island's screens */
    island: { lives: number; coins: number } | null;
}

function locationOf(kind: OverlayKind, raw: Mp1Raw): string {
    if (kind === 'minigame') return minigameSlug(raw.overlay);
    if (kind === 'board' || kind === 'board-event') return getBoard(raw.board).slug;
    return 'menus';
}

function characterName(character: number): string {
    const name = CHARACTERS[character];
    if (name === undefined) throw new Error(`Mario Party character ${character} is past M_DK`);
    return name;
}

/** a character id the game can have (M_MARIO..M_DK); throws on any other, as the read is wrong */
function characterId(character: number): number {
    characterName(character);
    return character;
}

/* the facing vector points the way the player walks; 0° is up the map (-z), as Mario Party 3's */
const headingOf = ([fx, fz]: [number, number]): number =>
    ((((Math.atan2(fx, -fz) * 180) / Math.PI) % 360) + 360) % 360;

function boardEntities(raw: Mp1Raw): Pick<GameState, 'position' | 'npcs'> {
    const [p1, ...rivals] = raw.players;
    const npcs = rivals.flatMap((p, i) =>
        p.place
            ? [
                  {
                      id: `p${i + 2}`,
                      label: `P${i + 2} ${characterName(p.character)}${raw.currentPlayer === i + 1 ? ' (turn)' : ''}`,
                      x: p.place.x,
                      y: p.place.y,
                      z: p.place.z,
                  },
              ]
            : [],
    );
    return {
        position: p1?.place ? { x: p1.place.x, y: p1.place.y, z: p1.place.z, headingDeg: headingOf(p1.place.facing) } : null,
        ...(npcs.length ? { npcs } : {}),
    };
}

/** curPlayerIndex is only ever 0..3 (57330.c, ovl_3E): any other value is a wrong read */
function playerNumber(index: number): number {
    if (!Number.isInteger(index) || index < 0 || index >= PLAYERS) throw new Error(`Mario Party player index ${index} is past P${PLAYERS}`);
    return index + 1;
}

function partyCounters(raw: Mp1Raw): Record<string, number> {
    const counters: Record<string, number> = {
        turn: raw.turn,
        maxTurns: raw.maxTurns,
        currentPlayer: playerNumber(raw.currentPlayer),
        ...(BOARD_EVENT_NAMES.has(raw.overlay) ? { boardEvent: raw.overlay } : {}),
    };
    raw.players.forEach((p, i) => {
        const n = i + 1;
        counters[`p${n}Character`] = characterId(p.character);
        counters[`p${n}Coins`] = p.coins;
        counters[`p${n}Stars`] = p.stars;
        counters[`p${n}MinigameCoins`] = p.minigameCoins;
        counters[`p${n}MostCoins`] = p.mostCoins;
        counters[`p${n}Happening`] = p.happening;
    });
    return counters;
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function mp1State(raw: Mp1Raw, asOf: number): GameState {
    const kind = overlayKind(raw.overlay);
    const party = kind === 'board' || kind === 'board-event';
    return {
        phase: PHASES[kind],
        provenance: { source: 'ram', asOf },
        locationId: locationOf(kind, raw),
        ...(kind === 'minigame' || kind === 'board' ? { variant: kind } : {}),
        ...(kind === 'board' ? boardEntities(raw) : { position: null }),
        objectives: {},
        flags: party
            ? Object.fromEntries(raw.players.map((p, i) => [`p${i + 1}Cpu`, (p.flags & PLAYER_IS_CPU) !== 0]))
            : {},
        counters: party ? partyCounters(raw) : raw.island ? { islandLives: raw.island.lives, islandCoins: raw.island.coins } : {},
        ...(kind === 'board' && raw.spaceTypes ? { flagSets: { [LIVE_SPACE_TYPES]: raw.spaceTypes } } : {}),
    };
}

const at = (address: number) => BigInt(address);
const isRamPtr = (ptr: number) => ptr >= KSEG0_START && ptr < KSEG0_END;
const SYS = 'GW_SYSTEM';
const PL = 'GW_PLAYER';

/* player_obj is made by the board overlay and freed with it: before then the slot is stale or
 * NULL, which is "not placed yet", not an error */
function readPlace(memory: GameMemory, objPtr: number): Mp1Player['place'] {
    if (!isRamPtr(objPtr)) return null;
    const pos = memory.read(at(objPtr + O['Object.coords']), 12);
    const facing = memory.read(at(objPtr + O['Object.unk_18']), 12);
    if (!pos || !facing) return null;
    const [x, y, z] = [0, 4, 8].map(o => pos.readFloatBE(o));
    const [fx, fz] = [facing.readFloatBE(0), facing.readFloatBE(8)];
    if (x === undefined || y === undefined || z === undefined) return null;
    if (![x, y, z, fx, fz].every(Number.isFinite)) return null;
    return { x, y, z, facing: [fx, fz] };
}

/* a static word of the main segment, which the same poll has already read around: unreadable is a broken read */
function readStatic(memory: GameMemory, address: number, size: number): Bytes {
    const bytes = memory.read(at(address), size);
    if (!bytes) throw new Error(`Mario Party RAM at 0x${address.toString(16)} is unreadable`);
    return bytes;
}

const spacesLoaded = (memory: GameMemory) => readStatic(memory, BOARD_SPACES_LOADED, 2).readUInt16BE(0) === 1;

/*
 * Before LoadBoardSpaces finishes and after FreeBoardSpaces starts, the flag reads 0: not loaded.
 * Loaded, the pointer, the count and the records must read, or the read is wrong. FreeBoardSpaces
 * clears the flag before it frees the records, so the flag is read again after them: a poll that
 * straddled the free drops the types rather than send freed memory.
 */
function readSpaceTypes(memory: GameMemory): number[] | null {
    if (!spacesLoaded(memory)) return null;
    const ptr = readStatic(memory, BOARD_SPACES_PTR, 4).readUInt32BE(0);
    const count = readStatic(memory, S.spaceCnt, 2).readUInt16BE(0);
    if (!isRamPtr(ptr) || count === 0 || count > MAX_SPACES)
        throw new Error(`Mario Party board spaces are loaded but read ${count} at 0x${ptr.toString(16)}`);
    const records = memory.read(at(ptr), count * SIZES.BoardSpace);
    if (!records) throw new Error(`Mario Party board spaces are loaded but ${count} records at 0x${ptr.toString(16)} are unreadable`);
    if (!spacesLoaded(memory)) return null;
    return Array.from({ length: count }, (_, i) => records.readUInt8(i * SIZES.BoardSpace + O['BoardSpace.spaceType']) & SPACE_TYPE_MASK);
}

function readIsland(memory: GameMemory): Mp1Raw['island'] {
    const quest = memory.read(at(S.GwQuest), SIZES.GWQUEST);
    if (!quest) return null;
    return { lives: quest.readInt8(O['GWQUEST.lifeNum']), coins: quest.readInt8(O['GWQUEST.coinNum']) };
}

function readRaw(memory: GameMemory): Mp1Raw | null {
    /* omovlhisidx is .data, -1 until boot's first omOvlCallEx; the current overlay is BSS, so
     * before then it reads 0, Memory Match */
    const table = memory.read(at(BOARD_OVERLAY_TABLE), 4);
    const history = memory.read(at(S.omovlhisidx), 2);
    if (!table || !history) return null;
    if (table.readInt32BE(0) !== FIRST_BOARD_OVERLAY || history.readInt16BE(0) < 0) return null;
    const overlayBytes = memory.read(at(CURRENT_OVERLAY), 4);
    const sys = memory.read(at(S.GwSystem), SIZES.GW_SYSTEM);
    const players = memory.read(at(S.GwPlayer), SIZES.GW_PLAYER * PLAYERS);
    if (!overlayBytes || !sys || !players) return null;
    const overlay = overlayBytes.readInt32BE(0);
    const onBoard = overlayKind(overlay) === 'board';
    /*
     * The board's init (func_80056A08) loads its spaces, then clears every player_obj
     * (func_80053020) before it makes the players; until the spaces load, the slots still point at
     * the last board's objects, freed and reused (a run on 2026-12-08 read 1.9e26 there in the
     * frame DK's Jungle Adventure came back from a call). So positions wait for the spaces too.
     * At the exit, func_80056AF4 closes the models before FreeBoardSpaces clears the flag, so the
     * flag is read again after the places: a poll that straddled the exit drops them, as the types
     * are dropped. The entry can't be closed with this flag: a poll that lands inside
     * func_80056A08, after LoadBoardSpaces and before func_80053020, still reads the stale slots.
     */
    const playersMade = onBoard && spacesLoaded(memory);
    const read = Array.from({ length: PLAYERS }, (_, i) => {
        const base = i * SIZES.GW_PLAYER;
        return {
            character: players.readUInt8(base + O[`${PL}.character`]),
            flags: players.readUInt16BE(base + O[`${PL}.flags`]),
            coins: players.readInt16BE(base + O[`${PL}.coins`]),
            stars: players.readInt16BE(base + O[`${PL}.stars`]),
            minigameCoins: players.readInt16BE(base + O[`${PL}.coins_total`]),
            mostCoins: players.readInt16BE(base + O[`${PL}.coins_max`]),
            happening: players.readUInt8(base + O[`${PL}.happening_count`]),
            place: playersMade ? readPlace(memory, players.readUInt32BE(base + O[`${PL}.player_obj`])) : null,
        };
    });
    const stillMade = playersMade && spacesLoaded(memory);
    return {
        overlay,
        board: sys.readInt16BE(O[`${SYS}.curBoardIndex`]),
        maxTurns: sys.readInt16BE(O[`${SYS}.maxTurns`]),
        turn: sys.readInt16BE(O[`${SYS}.currentTurn`]),
        currentPlayer: sys.readInt16BE(O[`${SYS}.curPlayerIndex`]),
        players: stillMade ? read : read.map(p => ({ ...p, place: null })),
        spaceTypes: onBoard ? readSpaceTypes(memory) : null,
        island: ISLAND_SCREENS.has(overlay) ? readIsland(memory) : null,
    };
}

export const mp1Source: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'map_2d', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['CLBE.0', { region: 'marioparty-us (decomp, matching sha1)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? mp1State(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};
