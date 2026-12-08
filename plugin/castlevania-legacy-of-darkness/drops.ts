import type { Rom } from '../rom.js';
import type { Condition, MapLandmark } from '@gameslate/sdk';
import { categoryOf, eventFlagBit, GONE_ONCE_FLAGGED, hiddenWhenOf, ITEM_KINDS, notesOf, PICKUPS } from './pins.js';
import { overlayOffset, readMapOverlay, viewOf, type SpawnEntry } from './rooms.js';

/*
 * What candles, crates and lamps drop, as pins. Facts from the US ROM's code, read in the TAS
 * replay's RAM (README, Map; nothing from a decomp):
 *
 * - Actor 0x1D9 is the breakable. Its init (0x80160928) takes row (fourth variable) of the map's
 *   drop rows: 12-byte rows at the pointer MAP_DROP_ROWS holds for the map (RAM 0x8019197C + 4 ×
 *   map, in the main code's data beside MAP_DATA; the rows sit in the map's overlay).
 * - A row: u16 the breakable's look (+0), u16 the kind it drops (+2, the same kind an item spawn
 *   entry's fourth variable holds: pins.ts `ITEM_KINDS`), u32 an event flag (+4), u16 a setting
 *   the dropped interactable gets (+8), u16 (+10).
 * - No count bounds the rows: the init indexes them unchecked. What bounds a row's shape: the
 *   init takes a look under 16 through a jump table and makes nothing of a larger one (0x80160A28:
 *   it frees the breakable, as when its allocation fails); every US row's setting is 0, 0x4000
 *   or 0x4001 and its +10 is 0. In every US map the rows of that shape run from row 0 to the last
 *   a breakable names (two maps keep one or two more), and the 12 bytes after them are other data
 *   without it (the ROM test), so a row without it is an index past the map's rows.
 * - When it breaks (0x80161284), it drops nothing if the flag isn't 0 and is set, or if the kind
 *   is 0; otherwise it makes an interactable (0x80163958) holding the kind, and the flag, which
 *   is set as the item is taken. No chance is rolled: a row drops its kind every time it breaks
 *   until its flag is set, and a row with flag 0 drops again each time.
 * - The breakable's own spawn entry passes the same spawn gate as every entry (pins.ts), so a pin
 *   is hidden where the gate refuses it, and, for an entry with 0x80, once the flag its first
 *   variable names is set (the breakable no longer spawns).
 * - Breaking it doesn't set that flag, so the pin isn't hidden by its own break: the breakable's
 *   code (0x80160928 to 0x8016141C) loads the flag test's address (0x800048A0), never the flag set's
 *   (0x800048C4), and the spawn gate sets an entry's first-variable flag only for flags 0x10 (at
 *   0x8014233C), which no US breakable has. The six with 0x80 and a flag not their row's (Castle
 *   Keep's map 0x14) all name 0x17D, as do eight other entries there: a room event, tested by the
 *   map's overlay code. What sets it isn't known (no code in the TAS's RAM sets it by an
 *   immediate, and the TAS never set it).
 */

/** The breakable: candles, crates and lamps. */
export const BREAKABLE_ACTOR = 0x1d9;

/* the ROM offset of RAM 0x8019197C: one pointer per map (0 for none), in the main code's data */
const MAP_DROP_ROWS = 0x11222c;
const DROP_ROW_BYTES = 12;
const POINTER_BYTES = 4;
/* a row's shape (above): the looks the init draws, every US row's settings and +10 */
const LOOKS = 16;
const ROW_SETTINGS: ReadonlySet<number> = new Set([0, 0x4000, 0x4001]);
const ROW_PAD = 0;

/** A breakable's row: the kind it drops (0 for nothing) and the event flag that stops it (0 for none). */
export interface DropRow {
    kind: number;
    flag: number;
}

const hex = (n: number) => `0x${n.toString(16)}`;

/**
 * Row `index` of map `map`'s drop rows; throws when the map has none, the row is outside its
 * overlay, isn't shaped as every US row is, or drops a kind `ITEM_KINDS` doesn't name.
 */
export function readDropRow(rom: Rom, map: number, index: number): DropRow {
    const overlay = readMapOverlay(rom, map);
    const rows = rom.view.getUint32(MAP_DROP_ROWS + map * POINTER_BYTES);
    const what = `map ${hex(map)}'s drop row ${index}`;
    if (rows === 0) throw new Error(`map ${hex(map)} has a breakable (row ${index}) but no drop rows`);
    const at = overlayOffset(overlay, rows + index * DROP_ROW_BYTES, DROP_ROW_BYTES, what);
    const view = viewOf(overlay);
    const [look, setting, pad] = [view.getUint16(at), view.getUint16(at + 8), view.getUint16(at + 10)];
    if (look >= LOOKS || !ROW_SETTINGS.has(setting) || pad !== ROW_PAD)
        throw new Error(`${what} (look ${hex(look)}, setting ${hex(setting)}, then ${hex(pad)}) isn't shaped as every US row is: past the map's rows?`);
    const kind = view.getUint16(at + 2);
    if (kind !== 0 && !ITEM_KINDS.has(kind)) throw new Error(`${what} drops kind ${hex(kind)}, which no US row drops`);
    return { kind, flag: view.getUint32(at + 4) };
}

/* the pickup a kind names: every kind a US row drops is named, so another is a misread */
function pickupOf(kind: number, id: string) {
    const pickup = PICKUPS.find(p => p.id === ITEM_KINDS.get(kind));
    if (!pickup) throw new Error(`spawn entry ${id}'s breakable drops kind ${hex(kind)}, which no pickup names`);
    return pickup;
}

/* the flag that stops the breakable spawning, when it isn't the row's own (that one marks the pin taken) */
function goneWith(e: SpawnEntry, row: DropRow): Condition | undefined {
    const [flag] = e.variables;
    return e.flags & GONE_ONCE_FLAGGED && flag !== 0 && flag !== row.flag ? eventFlagBit(flag) : undefined;
}

/** A breakable's pin, for a row that drops something: named by its kind, taken once its flag is set. */
export function dropPin(e: SpawnEntry, row: DropRow, id: string): MapLandmark {
    if (e.actor !== BREAKABLE_ACTOR) throw new Error(`spawn entry ${id} (actor ${hex(e.actor)}) is no breakable`);
    if (row.kind === 0) throw new Error(`spawn entry ${id}'s breakable drops nothing`);
    const known = pickupOf(row.kind, id);
    const hiddenWhen = hiddenWhenOf(e, goneWith(e, row));
    const notes = [
        'In a candle, crate or lamp: break it.',
        ...(row.flag === 0 ? ['The game keeps no record of it: it drops again each time.'] : []),
        ...notesOf(e),
    ];
    return {
        id,
        label: known.label,
        world: e.position,
        kind: 'poi',
        ...categoryOf(known),
        ...(row.flag === 0 ? {} : { collectedBy: eventFlagBit(row.flag) }),
        ...(hiddenWhen ? { hiddenWhen } : {}),
        context: notes.join(' '),
    };
}

/** A map's drop pins: each breakable whose row drops something, by the entry's place among the map's spawn entries. */
export function dropPins(entries: readonly SpawnEntry[], rowOf: (index: number) => DropRow, map: number): MapLandmark[] {
    return entries.flatMap((e, i) => {
        if (e.actor !== BREAKABLE_ACTOR) return [];
        const row = rowOf(e.variables[3]);
        return row.kind === 0 ? [] : [dropPin(e, row, `drop-${map.toString(16).padStart(2, '0')}-${i}`)];
    });
}
