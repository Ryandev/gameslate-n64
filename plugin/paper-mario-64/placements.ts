import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { PM64_ITEMS } from './items.js';

/*
 * The items a Paper Mario room places, read from the EVT scripts in its overlay (the bytes its
 * MapConfig's DMA range loads at dmaDest). An EVT command is three or more big-endian words:
 * opcode, argc, then argc arguments (EVT_CMD, script_api/macros.h); a call's first argument is the
 * API function's address. Every value here is a fact from the decomp (addresses.ts); the reading
 * is written for GameSlate.
 *
 * What places a collectible, and the save's record of it (all game flags, SaveData.globalFlags):
 *
 * - MakeItemEntity(item, x, y, z, spawnMode, pickupVar): make_item_entity skips the spawn once the
 *   game flag pickupVar names is set, in the spawn modes listed in FLAG_CHECKED_MODES, and the
 *   pickup sets it (item_entity.c). pickupVar 0 keeps no record.
 * - MakeEntity(blueprint, x, y, z, yaw, varargs…, MAKE_ENTITY_END), then the call right after it
 *   naming the flag for gLastCreatedEntityIndex (AssignBlockFlag, AssignPanelFlag,
 *   AssignChestFlag, AssignCrateFlag; entity.c). The blueprint's entityType says what it is:
 *   - item blocks (yellow, red, hidden): vararg 0 is the item; the block turns inert and holds
 *     nothing once the flag is set (entity_ItemBlock_check_if_inactive).
 *   - hidden panels: vararg 1 is the item, a Star Piece when 0 (entity_HiddenPanel_init); the item
 *     it tosses carries the panel's flag.
 *   - chests: vararg 0 is the item (giant chests); a small chest's 0 means its AssignScript
 *     script gives it: Set(LVarA, item) for the common chest scripts (EVT_OPEN_CHEST_*,
 *     world/common/entity/Chest.inc.c), or a call to AddItem, AddKeyItem or AddBadge (Tubba's
 *     Mystical Key). One with neither holds nothing (Boo's Mansion's trap chest). Opening sets the
 *     flag (entity_Chest_open).
 *   - wooden crates: vararg 0 is the item, spawned with the crate's flag (WoodenCrate.c).
 */

const API_CALLS = [
    ['makeItem', S.MakeItemEntity],
    ['makeEntity', S.MakeEntity],
    ['assignScript', S.AssignScript],
    ['blockFlag', S.AssignBlockFlag],
    ['panelFlag', S.AssignPanelFlag],
    ['chestFlag', S.AssignChestFlag],
    ['crateFlag', S.AssignCrateFlag],
    ['addItem', S.AddItem],
    ['addKeyItem', S.AddKeyItem],
    ['addBadge', S.AddBadge],
] as const;
type ApiCall = (typeof API_CALLS)[number][0];
const API_BY_ADDRESS = new Map<number, ApiCall>(API_CALLS.map(([name, address]) => [address, name]));
const GIVE_CALLS: ReadonlySet<ApiCall> = new Set(['addItem', 'addKeyItem', 'addBadge']);

/*
 * The entity code segment, where the blueprints live: it starts with entity_Shadow_init, whose ROM
 * offset is symbol_addrs.txt's `rom:0x102610` (and ver/us/splat.yaml's `entity` start). It ends where
 * font_width begins, VRAM 0x802EB3D0 in splat.yaml's vram classes: font_width is a segment, not a
 * symbol, so the map has no address for it.
 */
export const ENTITY_SEGMENT = { vram: S.entity_Shadow_init, rom: 0x102610, vramEnd: 0x802eb3d0 } as const;

/* an EVT call has at least the function; no item call here takes more than this many words */
const MAX_CALL_ARGS = 16;
/* SaveData.globalFlags: s32[64] up to globalBytes, so 2048 game flags */
export const GAME_FLAG_COUNT = (O['SaveData.globalBytes'] - O['SaveData.globalFlags']) * 8;
const LVAR_A = 10 - C.EVT_LOCAL_VAR_OFFSET;
const ITEM_ID_MASK = 0xffff;

/** An item's id by its decomp identifier (`StarPiece`); throws when the table has no such item. */
export function pm64ItemIndex(identifier: string): number {
    const id = PM64_ITEMS.findIndex(([name]) => name === identifier);
    if (id < 0) throw new Error(`no Paper Mario item ${identifier}`);
    return id;
}

/* ITEM_STAR_PIECE, the hidden panel's default (entity_HiddenPanel_init) */
export const STAR_PIECE = pm64ItemIndex('StarPiece');

/** The spawn modes in which make_item_entity checks the pickup flag (and the pickup sets it). */
export const FLAG_CHECKED_MODES: ReadonlySet<number> = new Set([
    C.ITEM_SPAWN_MODE_KEY,
    C.ITEM_SPAWN_MODE_TOSS_NEVER_VANISH,
    C.ITEM_SPAWN_MODE_TOSS,
    C.ITEM_SPAWN_MODE_TOSS_SPAWN_ONCE,
    C.ITEM_SPAWN_MODE_TOSS_SPAWN_ONCE_NEVER_VANISH,
    C.ITEM_SPAWN_MODE_ITEM_BLOCK_ITEM,
    C.ITEM_SPAWN_MODE_ITEM_BLOCK_BADGE,
    C.ITEM_SPAWN_MODE_FALL_NEVER_VANISH,
    C.ITEM_SPAWN_MODE_FALL,
    C.ITEM_SPAWN_MODE_FALL_SPAWN_ONCE,
    C.ITEM_SPAWN_MODE_FIXED_NEVER_VANISH,
    C.ITEM_SPAWN_MODE_FIXED,
    C.ITEM_SPAWN_MODE_ITEM_BLOCK_COIN,
    C.ITEM_SPAWN_MODE_TOSS_HIGHER_NEVER_VANISH,
]);

/** The entities that hold an item. */
type Pm64EntityHolder = 'block' | 'hidden-block' | 'panel' | 'chest' | 'crate';
/** Where an item sits: loose in the field, inside the entity that gives it, or in a tree or bush it drops from (foliage.ts). */
export type Pm64ItemHolder = 'field' | Pm64EntityHolder | 'tree' | 'bush';

const HOLDER_BY_ENTITY_TYPE = new Map<number, Pm64EntityHolder>([
    [C.ENTITY_TYPE_YELLOW_BLOCK, 'block'],
    [C.ENTITY_TYPE_RED_BLOCK, 'block'],
    [C.ENTITY_TYPE_HIDDEN_YELLOW_BLOCK, 'hidden-block'],
    [C.ENTITY_TYPE_HIDDEN_RED_BLOCK, 'hidden-block'],
    [C.ENTITY_TYPE_HIDDEN_PANEL, 'panel'],
    [C.ENTITY_TYPE_CHEST, 'chest'],
    [C.ENTITY_TYPE_WOODEN_CRATE, 'crate'],
]);

const FLAG_CALL_BY_HOLDER: Readonly<Record<Pm64EntityHolder, ApiCall>> = {
    block: 'blockFlag',
    'hidden-block': 'blockFlag',
    panel: 'panelFlag',
    chest: 'chestFlag',
    crate: 'crateFlag',
};

/*
 * Holders that may go without a flag: an item block with none refills on every visit
 * (entity_ItemBlock_check_if_inactive checks no flag). A panel, chest or crate holding an item with
 * no flag call right after it is counted unread, not pinned: nothing tells what records it (the
 * ROM census finds four: Toad Town's machi test room's two hammer chests and two apple crates in
 * Boo's Mansion's obk_05).
 */
const REFILLS: ReadonlySet<Pm64EntityHolder> = new Set(['block', 'hidden-block']);

/** One item a room's scripts place. `flag` is the game flag that records it, null when none does. */
export interface Pm64Placement {
    holder: Pm64ItemHolder;
    item: number;
    x: number;
    y: number;
    z: number;
    flag: number | null;
}

/** A room's placements, and how many item calls had a position or item only known at run time. */
export interface Pm64RoomPlacements {
    placements: Pm64Placement[];
    unread: number;
}

/** The bytes of one room's overlay, as its MapConfig loads them. */
export interface Pm64Overlay {
    view: DataView;
    /** where the overlay starts in `view` and its length */
    start: number;
    size: number;
    /** the VRAM it is loaded at (MapConfig.dmaDest) */
    dmaDest: number;
}

interface Call {
    fn: ApiCall;
    args: number[];
    /** the byte offset of the next command */
    next: number;
}

/** An EVT argument's value when it's a constant (an integer or a fixed-point number); null for a variable. */
export function evtConstant(v: number): number | null {
    if (v > C.EVT_LOCAL_VAR_CUTOFF) return v;
    if (v <= C.EVT_FIXED_CUTOFF && v > C.EVT_IGNORE_ARG) return Math.trunc((v + C.EVT_FIXED_OFFSET) / 1024);
    return null;
}

/**
 * The game flag an EVT flag argument names, null for 0 (no record): a GameFlag, or a plain number,
 * which evt_get_variable_index passes through as the flag's index (Toad Town's machi test room
 * uses 1). Anything else (an area or map flag, a variable) is refused: the ROM census finds none
 * on an item.
 */
export function evtGameFlag(v: number): number | null {
    if (v === 0) return null;
    const gameFlag = v <= C.EVT_GAME_FLAG_CUTOFF && v > C.EVT_AREA_BYTE_CUTOFF;
    const index = gameFlag ? v + C.EVT_GAME_FLAG_OFFSET : v;
    if ((gameFlag || v > 0) && index >= 0 && index < GAME_FLAG_COUNT) return index;
    throw new Error(`EVT value ${v} is not a game flag`);
}

/** Where game flag `flag` sits in SaveData.globalFlags read as bytes: s32 words, big-endian, bit flag % 32 (get_global_flag). */
export function gameFlagBit(flag: number): { index: number; mask: number } {
    if (!Number.isInteger(flag) || flag < 0 || flag >= GAME_FLAG_COUNT) throw new Error(`game flag ${flag} out of range`);
    const bit = flag % 32;
    return { index: Math.floor(flag / 32) * 4 + 3 - Math.floor(bit / 8), mask: 1 << bit % 8 };
}

function callAt(o: Pm64Overlay, off: number): Call | null {
    const end = o.start + o.size;
    if (off < o.start || off + 12 > end) return null;
    if (o.view.getInt32(off) !== C.EVT_OP_CALL) return null;
    const argc = o.view.getInt32(off + 4);
    if (argc < 1 || argc > MAX_CALL_ARGS || off + 8 + argc * 4 > end) return null;
    const fn = API_BY_ADDRESS.get(o.view.getUint32(off + 8));
    if (!fn) return null;
    const args = Array.from({ length: argc - 1 }, (_, i) => o.view.getInt32(off + 12 + i * 4));
    return { fn, args, next: off + 8 + argc * 4 };
}

/* how many commands of a chest's script to look through for the item it gives */
const CHEST_SCRIPT_COMMANDS = 8;

/*
 * A small chest's item, from its script: Set(LVarA, item), or a call giving one. 0 when the script
 * ends (END or RETURN) having given nothing (Boo's Mansion's trap chest); 'unread' when the item is
 * a variable, or the script runs past the commands looked at or out of the overlay before it ends.
 */
function chestScriptItem(o: Pm64Overlay, scriptVram: number): number | 'unread' {
    const end = o.start + o.size;
    let off = o.start + (scriptVram - o.dmaDest);
    for (let n = 0; n < CHEST_SCRIPT_COMMANDS && off >= o.start && off + 8 <= end; n++) {
        const [op, argc] = [o.view.getInt32(off), o.view.getInt32(off + 4)];
        if (op === C.EVT_OP_END || op === C.EVT_OP_RETURN) return 0;
        if (argc < 0 || off + 8 + argc * 4 > end) return 'unread';
        if (op === C.EVT_OP_SET && argc === 2 && o.view.getInt32(off + 8) === LVAR_A) return evtConstant(o.view.getInt32(off + 12)) ?? 'unread';
        const call = callAt(o, off);
        if (call && GIVE_CALLS.has(call.fn)) return evtConstant(call.args[0] ?? 0) ?? 'unread';
        off += 8 + argc * 4;
    }
    return 'unread';
}

/* the constant values of EVT arguments; null when one is a variable or missing */
function constantsOf(args: ReadonlyArray<number | undefined>): number[] | null {
    const out: number[] = [];
    for (const a of args) {
        const v = a === undefined ? null : evtConstant(a);
        if (v === null) return null;
        out.push(v);
    }
    return out;
}

function fieldItem(call: Call): Pm64Placement | 'unread' | null {
    const flagArg = call.args[5];
    if (flagArg === undefined) throw new Error('MakeItemEntity with fewer than 6 arguments');
    const values = constantsOf(call.args.slice(0, 5));
    if (!values) return 'unread';
    const [item = 0, x = 0, y = 0, z = 0, mode = 0] = values;
    if (item <= 0) return null;
    const flag = FLAG_CHECKED_MODES.has(mode) ? evtGameFlag(flagArg) : null;
    return { holder: 'field', item: item & ITEM_ID_MASK, x, y, z, flag };
}

function entityItem(
    o: Pm64Overlay,
    call: Call,
    calls: ReadonlyMap<number, Call>,
    entityTypeOf: (vram: number) => number | null,
): Pm64Placement | 'unread' | null {
    const [blueprint, ...rest] = call.args;
    const holder = blueprint === undefined ? undefined : HOLDER_BY_ENTITY_TYPE.get(entityTypeOf(blueprint >>> 0) ?? -1);
    if (!holder) return null;
    const end = rest.indexOf(C.MAKE_ENTITY_END);
    const varargs = rest.slice(4, end < 0 ? undefined : end);
    const values = constantsOf([...rest.slice(0, 3), (holder === 'panel' ? varargs[1] : varargs[0]) ?? 0]);
    if (!values) return 'unread';
    const [x = 0, y = 0, z = 0, given = 0] = values;
    const next = calls.get(call.next);
    const flagCall = next?.fn === FLAG_CALL_BY_HOLDER[holder] ? next : undefined;
    /* the chest's AssignScript follows its flag call, or the MakeEntity itself when it has none */
    const script = flagCall ? calls.get(flagCall.next) : next;
    const item =
        given !== 0 ? given
        : holder === 'panel' ? STAR_PIECE
        : holder === 'chest' && script?.fn === 'assignScript' ? chestScriptItem(o, (script.args[0] ?? 0) >>> 0)
        : 0;
    if (item === 'unread') return 'unread';
    /* 0 holds nothing; a crate's -1 is empty (WoodenCrate.c) */
    if (item <= 0) return null;
    if (!flagCall && !REFILLS.has(holder)) return 'unread';
    return { holder, item: item & ITEM_ID_MASK, x, y, z, flag: flagCall ? evtGameFlag(flagCall.args[0] ?? 0) : null };
}

/** Every item a room's overlay places with constant arguments, in script order. */
export function readPlacements(o: Pm64Overlay, entityTypeOf: (vram: number) => number | null): Pm64RoomPlacements {
    const calls = new Map<number, Call>();
    for (let off = o.start; off + 12 <= o.start + o.size; off += 4) {
        const call = callAt(o, off);
        if (call) calls.set(off, call);
    }
    const placements: Pm64Placement[] = [];
    let unread = 0;
    for (const call of calls.values()) {
        const found =
            call.fn === 'makeItem' ? fieldItem(call) : call.fn === 'makeEntity' ? entityItem(o, call, calls, entityTypeOf) : null;
        if (found === 'unread') unread++;
        else if (found) placements.push(found);
    }
    return { placements, unread };
}

/** The entityType of the blueprint at `vram` in the entity segment, read from the ROM; null outside it. */
export function blueprintTypeReader(view: DataView): (vram: number) => number | null {
    return vram => {
        if (vram < ENTITY_SEGMENT.vram || vram + SIZES.EntityBlueprint > ENTITY_SEGMENT.vramEnd) return null;
        return view.getUint8(vram - ENTITY_SEGMENT.vram + ENTITY_SEGMENT.rom + O['EntityBlueprint.entityType']);
    };
}
