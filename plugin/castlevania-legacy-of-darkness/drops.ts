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
 *   the dropped interactable gets (+8).
 * - When it breaks (0x80161284), it drops nothing if the flag isn't 0 and is set, or if the kind
 *   is 0; otherwise it makes an interactable (0x80163958) holding the kind, and the flag, which
 *   is set as the item is taken. No chance is rolled: a row drops its kind every time it breaks
 *   until its flag is set, and a row with flag 0 drops again each time.
 * - The breakable's own spawn entry passes the same spawn gate as every entry (pins.ts), so a pin
 *   is hidden where the gate refuses it, and, for an entry with 0x80, once the flag its first
 *   variable names is set (the breakable no longer spawns).
 */

/** The breakable: candles, crates and lamps. */
export const BREAKABLE_ACTOR = 0x1d9;

/* the ROM offset of RAM 0x8019197C: one pointer per map (0 for none), in the main code's data */
const MAP_DROP_ROWS = 0x11222c;
const DROP_ROW_BYTES = 12;
const POINTER_BYTES = 4;

/** A breakable's row: the kind it drops (0 for nothing) and the event flag that stops it (0 for none). */
export interface DropRow {
    kind: number;
    flag: number;
}

const hex = (n: number) => `0x${n.toString(16)}`;

/** Row `index` of map `map`'s drop rows; throws when the map has none or the row is outside its overlay. */
export function readDropRow(rom: Rom, map: number, index: number): DropRow {
    const overlay = readMapOverlay(rom, map);
    const rows = rom.view.getUint32(MAP_DROP_ROWS + map * POINTER_BYTES);
    if (rows === 0) throw new Error(`map ${hex(map)} has a breakable (row ${index}) but no drop rows`);
    const at = overlayOffset(overlay, rows + index * DROP_ROW_BYTES, DROP_ROW_BYTES, `map ${hex(map)}'s drop row ${index}`);
    const view = viewOf(overlay);
    return { kind: view.getUint16(at + 2), flag: view.getUint32(at + 4) };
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
    const known = PICKUPS.find(pickup => pickup.id === ITEM_KINDS.get(row.kind));
    const hiddenWhen = hiddenWhenOf(e, goneWith(e, row));
    const notes = [
        'In a candle, crate or lamp: break it.',
        ...(known ? [] : [`Which item isn't known yet (item ${hex(row.kind)}).`]),
        ...(row.flag === 0 ? ['The game keeps no record of it: it drops again each time.'] : []),
        ...notesOf(e),
    ];
    return {
        id,
        label: known?.label ?? 'Item',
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
