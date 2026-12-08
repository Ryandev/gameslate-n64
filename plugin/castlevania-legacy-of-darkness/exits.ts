import type { MapLandmark } from '@gameslate/sdk';
import type { Rom } from '../rom.js';
import { hiddenWhenOf, notesOf } from './pins.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { MAP_MAX, STAGES } from './places.js';
import { overlayOffset, readMapOverlay, viewOf, type SpawnEntry } from './rooms.js';

/*
 * Where each room's ways out lead, as pins. Facts from the US ROM's code, read in the TAS
 * replay's RAM (README, Map); the Castlevania 64 decomp's `map_loading_zone_settings` was the lead
 * (a per-map table of zone rows), but LoD's rows are shaped otherwise and found here:
 *
 * - No row leads to a story scene (0x2C, 0x2D): the ROM test checks it.
 * - Actor 0x1AF is the loading zone. Its init (0x801524B0) reads the map id (the s16 at
 *   0x801CAB90), the map's row table from the pointer table at 0x80190488 (ROM MAP_ZONE_ROWS, in
 *   the main code's data beside the drop rows' table), and takes row (fourth variable) × 20.
 * - A row, 20 bytes: u16 (0 or 1: 1 sends the zone into an extra routine), u8 the destination map,
 *   u8 the entrance there, u32 (0 to 9: a lock entry with an event flag, README Limitations; what
 *   either does on screen isn't settled), then the trigger box: s16 x, y, z of its high corner, then of its low
 *   corner. Every US entry's spawn position is its row's low corner or inside its box, but for 23
 *   entries placed elsewhere (README), so the pin goes at the box, not the entry.
 * - At each of the 36 changes of room the TAS's snapshots catch in play, but Forest of Silence's
 *   end, the player stood within 1 unit of a box of the old map whose row leads to the new one, on a zone
 *   the gate spawns for him (README, Verification; exits.test.ts).
 * - The entry passes the spawn gate as every entry does (pins.ts), so a character's own way out
 *   (map 0x13's, by character, to the Tunnel or the Underground Waterway) is hidden for the rest.
 */

/** The loading zone. */
export const LOADING_ZONE_ACTOR = 0x1af;

/* the ROM offset of RAM 0x80190488: one pointer per map (0 for none), in the main code's data */
const MAP_ZONE_ROWS = 0x110d38;
const ZONE_ROW_BYTES = 20;
const POINTER_BYTES = 4;
const BOX_AT = 8;
const CORNER_BYTES = 6;
/* every US row's first half (above): what it means isn't known */
const ROW_KINDS: ReadonlySet<number> = new Set([0, 1]);

/** A loading zone's row: the map it leads to and its trigger box, corners low then high. */
export interface ZoneRow {
    destination: number;
    low: [number, number, number];
    high: [number, number, number];
}

const hex = (n: number) => `0x${n.toString(16)}`;

/**
 * Row `index` of map `map`'s zone rows; throws when the map has none, the row is outside its
 * overlay, or isn't shaped as every US row is (a destination past the last map, a box whose high
 * corner is below its low).
 */
export function readZoneRow(rom: Rom, map: number, index: number): ZoneRow {
    const overlay = readMapOverlay(rom, map);
    const rows = rom.view.getUint32(MAP_ZONE_ROWS + map * POINTER_BYTES);
    const what = `map ${hex(map)}'s zone row ${index}`;
    if (rows === 0) throw new Error(`map ${hex(map)} has a loading zone (row ${index}) but no zone rows`);
    const at = overlayOffset(overlay, rows + index * ZONE_ROW_BYTES, ZONE_ROW_BYTES, what);
    const view = viewOf(overlay);
    const kind = view.getUint16(at);
    const destination = view.getUint8(at + 2);
    const corner = (from: number): [number, number, number] => [view.getInt16(from), view.getInt16(from + 2), view.getInt16(from + 4)];
    const high = corner(at + BOX_AT);
    const low = corner(at + BOX_AT + CORNER_BYTES);
    if (!ROW_KINDS.has(kind) || destination > MAP_MAX || high[0] < low[0] || high[1] < low[1] || high[2] < low[2])
        throw new Error(`${what} (first half ${hex(kind)}, to map ${hex(destination)}, box ${[...high, ...low].join(', ')}) isn't shaped as every US row is: past the map's rows?`);
    return { destination, low, high };
}

/** What a way to map `destination` from map `from` is called: by the stage it leads to. */
export function exitLabel(from: number, destination: number): string {
    const stage = STAGES.get(destination);
    if (stage === undefined) return `To map ${hex(destination)} (not named yet)`;
    return destination === from ? `To elsewhere in ${stage}` : `To ${stage}`;
}

/** A loading zone's pin, at the middle of its box's floor, named by where it leads. */
export function exitPin(e: SpawnEntry, row: ZoneRow, from: number, id: string): MapLandmark {
    if (e.actor !== LOADING_ZONE_ACTOR) throw new Error(`spawn entry ${id} (actor ${hex(e.actor)}) is no loading zone`);
    const hiddenWhen = hiddenWhenOf(e);
    const notes = [`Leads to map ${hex(row.destination)}.`, ...notesOf(e)];
    const middle = (k: 0 | 2) => (row.low[k] + row.high[k]) / 2;
    return {
        id,
        label: exitLabel(from, row.destination),
        world: [middle(0), row.low[1], middle(2)],
        kind: 'exit',
        category: PIN_CATEGORIES.exits,
        ...(hiddenWhen ? { hiddenWhen } : {}),
        context: notes.join(' '),
    };
}

/*
 * A map's exit pins, one for each row its zones name under each gate: some maps place a row's zone
 * twice with the same flags (The Outer Wall's 11, in two lists), which is one way out.
 */
export function exitPins(entries: readonly SpawnEntry[], rowOf: (index: number) => ZoneRow, map: number): MapLandmark[] {
    const seen = new Set<string>();
    return entries.flatMap((e, i) => {
        if (e.actor !== LOADING_ZONE_ACTOR) return [];
        const key = `${e.variables[3]}/${e.flags}/${e.variables[0]}`;
        if (seen.has(key)) return [];
        seen.add(key);
        return [exitPin(e, rowOf(e.variables[3]), map, `exit-${map.toString(16).padStart(2, '0')}-${i}`)];
    });
}
