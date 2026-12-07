import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { evtGameFlag, FLAG_CHECKED_MODES, type Pm64Overlay, type Pm64Placement, type Pm64RoomPlacements } from './placements.js';

/*
 * The items Paper Mario's trees and bushes drop, read from a room's overlay. Every value here is a
 * fact from the decomp (addresses.ts); the reading is written for GameSlate.
 *
 * A room hands a tree or bush its config in LVar0: Set(LVar0, config), then BindTrigger (hammer,
 * bomb or the A button) or Exec of the room's own copy of the shake or search script, which takes
 * LVar0 along (evt_handle_bind copies varTable[0]). A room choosing between two configs sets LVar0
 * in both arms of an If, then binds once after EndIf.
 *
 * The scripts are told apart by how they unpack the config (common/foliage.inc.c): optionally a
 * SetTimescale, UseBuf(LVar0), BufRead4, then a tree's BufRead1 (ShakeTreeConfig has five
 * pointers, SearchBushConfig four), then GetPlayerPos; each calls DropItemEntity for every entry of
 * the config's FoliageDropList. DropItemEntity passes the entry's pickupFlag to make_item_entity,
 * which, like MakeItemEntity, skips the spawn once that game flag is set in the spawn modes
 * FLAG_CHECKED_MODES lists, and the pickup sets it. A drop with pickupFlag 0 (berries, coconuts)
 * isn't recorded in the save, so it gets no flag: at most its spawnFlag, an area or map flag the
 * script checks first, stops it dropping again until that flag resets.
 */

export type Pm64Foliage = 'tree' | 'bush';
/** What a bound script is: a tree's or bush's, 'unreadable' when it unpacks a config like one but can't be read to the end, null for any other script. */
export type Pm64ScriptKind = Pm64Foliage | 'unreadable' | null;

const DROPS_FIELD: Readonly<Record<Pm64Foliage, number>> = { tree: O['ShakeTreeConfig.drops'], bush: O['SearchBushConfig.drops'] };
const CONFIG_SIZE: Readonly<Record<Pm64Foliage, number>> = { tree: SIZES.ShakeTreeConfig, bush: SIZES.SearchBushConfig };
const DROP = {
    first: O['FoliageDropList.drops'],
    stride: O['FoliageDropList.drops[1]'] - O['FoliageDropList.drops'],
    item: O['FoliageDropList.drops[0].itemID'] - O['FoliageDropList.drops'],
    pos: O['FoliageDropList.drops[0].pos'] - O['FoliageDropList.drops'],
    mode: O['FoliageDropList.drops[0].spawnMode'] - O['FoliageDropList.drops'],
    flag: O['FoliageDropList.drops[0].pickupFlag'] - O['FoliageDropList.drops'],
} as const;

const LVAR_0 = 0 - C.EVT_LOCAL_VAR_OFFSET;
/* no command a foliage script or its setup uses takes more arguments (PlayEffect takes the most) */
const MAX_ARGS = 32;
/* a foliage script is about 100 commands; one longer than this is not one */
const MAX_SCRIPT_COMMANDS = 400;
/* between Set(LVar0, config) and the bind: at most an Else, a Set in the other arm, and EndIf */
const MAX_SETUP_COMMANDS = 4;

interface Command {
    op: number;
    args: number[];
    next: number;
}

/** The byte offset in the overlay of `size` bytes at `vram`, null when they aren't all inside it. */
function offsetOf(o: Pm64Overlay, vram: number, size: number): number | null {
    const off = o.start + (vram - o.dmaDest);
    return vram >= o.dmaDest && off + size <= o.start + o.size ? off : null;
}

function commandAt(o: Pm64Overlay, off: number): Command | null {
    if (off < o.start || off + 8 > o.start + o.size) return null;
    const argc = o.view.getInt32(off + 4);
    if (argc < 0 || argc > MAX_ARGS || off + 8 + argc * 4 > o.start + o.size) return null;
    const args = Array.from({ length: argc }, (_, i) => o.view.getInt32(off + 8 + i * 4));
    return { op: o.view.getInt32(off), args, next: off + 8 + argc * 4 };
}

/** The script a BindTrigger or Exec starts, by its VRAM; null for any other command. */
function boundScript(cmd: Command): number | null {
    const bind = cmd.op === C.EVT_OP_BIND_TRIGGER && cmd.args.length === 5;
    const exec = (cmd.op === C.EVT_OP_EXEC || cmd.op === C.EVT_OP_EXEC_WAIT) && cmd.args.length === 1;
    return bind || exec ? (cmd.args[0] ?? 0) >>> 0 : null;
}

const isCallTo = (cmd: Command | null, fn: number) => cmd?.op === C.EVT_OP_CALL && (cmd.args[0] ?? 0) >>> 0 === fn;

/* whether the script calls DropItemEntity before its END; 'unreadable' when it leaves the overlay or runs past MAX_SCRIPT_COMMANDS first */
function callsDropItemEntity(o: Pm64Overlay, from: number): boolean | 'unreadable' {
    let cmd = commandAt(o, from);
    for (let n = 0; n < MAX_SCRIPT_COMMANDS; n++) {
        if (!cmd) return 'unreadable';
        if (cmd.op === C.EVT_OP_END) return false;
        if (isCallTo(cmd, S.DropItemEntity)) return true;
        cmd = commandAt(o, cmd.next);
    }
    return 'unreadable';
}

/* after BufRead4: a tree's BufRead1 then GetPlayerPos, or a bush's GetPlayerPos; null for anything else */
function kindAfterRead4(o: Pm64Overlay, next: Command | null): Pm64Foliage | null {
    if (next?.op === C.EVT_OP_BUF_READ1) return isCallTo(commandAt(o, next.next), S.GetPlayerPos) ? 'tree' : null;
    return isCallTo(next, S.GetPlayerPos) ? 'bush' : null;
}

/** Whether the script at `vram` shakes a tree or searches a bush (and drops items). */
export function foliageScriptKind(o: Pm64Overlay, vram: number): Pm64ScriptKind {
    const start = offsetOf(o, vram, 8);
    let cmd = start === null ? null : commandAt(o, start);
    if (cmd?.op === C.EVT_OP_SET_TIMESCALE) cmd = commandAt(o, cmd.next);
    if (!cmd || cmd.op !== C.EVT_OP_USE_BUF || cmd.args[0] !== LVAR_0) return null;
    const read4 = commandAt(o, cmd.next);
    if (read4?.op !== C.EVT_OP_BUF_READ4) return null;
    const drops = callsDropItemEntity(o, read4.next);
    if (drops !== true) return drops === false ? null : 'unreadable';
    /* it unpacks a config and drops items, so it is foliage: one shaped like neither is a misread */
    return kindAfterRead4(o, commandAt(o, read4.next)) ?? 'unreadable';
}

/*
 * The foliage binds a Set(LVar0, config) reaches: the first bind after it, past at most an Else, a
 * Set of LVar0 in the other arm and an EndIf, and the binds right after that one (a tree's hammer
 * and bomb triggers). Empty when anything else comes first.
 */
function bindsReached(o: Pm64Overlay, from: number, binds: ReadonlyMap<number, Pm64Foliage>): number[] {
    let off = from;
    let otherArm = false;
    for (let n = 0; n <= MAX_SETUP_COMMANDS; n++) {
        const cmd = commandAt(o, off);
        if (!cmd) return [];
        if (binds.has(off)) {
            const reached = [off];
            for (let next = cmd.next; binds.has(next); next = commandAt(o, next)?.next ?? -1) reached.push(next);
            return reached;
        }
        if (cmd.op === C.EVT_OP_ELSE) otherArm = true;
        else if (!(cmd.op === C.EVT_OP_END_IF || (otherArm && cmd.op === C.EVT_OP_SET && cmd.args[0] === LVAR_0))) return [];
        off = cmd.next;
    }
    return [];
}

/** The items a config's drop list names; 'unread' when the config or its list isn't in the overlay, or names a negative item. */
export function readDrops(o: Pm64Overlay, config: number, kind: Pm64Foliage): Pm64Placement[] | 'unread' {
    const cfg = offsetOf(o, config, CONFIG_SIZE[kind]);
    if (cfg === null) return 'unread';
    const list = o.view.getUint32(cfg + DROPS_FIELD[kind]);
    if (list === 0) return [];
    const head = offsetOf(o, list, DROP.first);
    const count = head === null ? -1 : o.view.getInt32(head + O['FoliageDropList.count']);
    if (head === null || count < 0 || offsetOf(o, list, DROP.first + count * DROP.stride) === null) return 'unread';
    const entries = Array.from({ length: count }, (_, i) => head + DROP.first + i * DROP.stride);
    /* item 0 is an empty slot; a negative id is no item, so the list is misread */
    if (entries.some(at => o.view.getInt32(at + DROP.item) < 0)) return 'unread';
    return entries.flatMap((at): Pm64Placement[] => {
        const item = o.view.getInt32(at + DROP.item);
        if (item === 0) return [];
        const [x, y, z] = [o.view.getInt32(at + DROP.pos), o.view.getInt32(at + DROP.pos + 4), o.view.getInt32(at + DROP.pos + 8)];
        const flag = FLAG_CHECKED_MODES.has(o.view.getInt32(at + DROP.mode)) ? evtGameFlag(o.view.getInt32(at + DROP.flag)) : null;
        return [{ holder: kind, item, x, y, z, flag }];
    });
}

/**
 * Every item a room's trees and bushes drop, one config at a time however often it's bound. A
 * foliage bind no Set(LVar0, config) reaches, a bind of a script that can't be read as foliage
 * though it unpacks a config and drops items, and a config or drop list outside the overlay or
 * naming a negative item, count as unread.
 */
export function readFoliageDrops(o: Pm64Overlay): Pm64RoomPlacements {
    const kinds = new Map<number, Pm64ScriptKind>();
    const kindOf = (vram: number) => {
        if (!kinds.has(vram)) kinds.set(vram, foliageScriptKind(o, vram));
        return kinds.get(vram) ?? null;
    };
    const binds = new Map<number, Pm64Foliage>();
    let unreadableBinds = 0;
    const sets: Array<{ config: number; next: number }> = [];
    for (let off = o.start; off + 8 <= o.start + o.size; off += 4) {
        const cmd = commandAt(o, off);
        if (!cmd) continue;
        const script = boundScript(cmd);
        const kind = script === null ? null : kindOf(script);
        if (kind === 'unreadable') unreadableBinds++;
        else if (kind) binds.set(off, kind);
        if (cmd.op === C.EVT_OP_SET && cmd.args.length === 2 && cmd.args[0] === LVAR_0) sets.push({ config: (cmd.args[1] ?? 0) >>> 0, next: cmd.next });
    }
    const reached = new Set<number>();
    const configs = new Map<number, Pm64Foliage>();
    for (const { config, next } of sets) {
        const found = bindsReached(o, next, binds);
        const kind = found[0] === undefined ? undefined : binds.get(found[0]);
        if (!kind) continue;
        const prior = configs.get(config);
        if (prior !== undefined && prior !== kind) throw new Error(`config 0x${config.toString(16)} is bound as both a tree and a bush`);
        configs.set(config, kind);
        for (const b of found) reached.add(b);
    }
    let unread = unreadableBinds + [...binds.keys()].filter(b => !reached.has(b)).length;
    const placements: Pm64Placement[] = [];
    for (const [config, kind] of configs) {
        const drops = readDrops(o, config, kind);
        if (drops === 'unread') unread++;
        else for (const d of drops) placements.push(d);
    }
    return { placements, unread };
}
