import type { Condition, MapLandmark } from '@gameslate/sdk';
import { ITEMS } from './items.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import type { SpawnEntry } from './rooms.js';

/*
 * The items a map's spawn lists place, as pins. Facts from the US ROM's code and the TAS replay
 * (README, Map; nothing from a decomp):
 *
 * - The spawn gate (US ROM code at 0x801420A8, read in the replay's RAM) decides whether an entry
 *   spawns. Its flags: 0x7800 set means only for the characters whose bit is set (0x800 << the
 *   save's character id, compared with the character halfword); 0x700 set means only on the
 *   difficulties whose bit is set (0x100, 0x200, 0x400 against the save's flags bits 0x10, 0x20,
 *   0x40); 0x80 means gone once the event flag the first variable names is set; 0x20 means only
 *   once that same flag is set (the code reads the first variable for both tests, so an entry
 *   with both never spawns); 0x08 means a function of the room's own code (the last two
 *   variables) decides; 0x04 means a count the second and third variables keep decides. A first
 *   variable of 0 is no flag: the gate tests a flag only when the variable isn't 0 (it skips the
 *   call), and no 0x80 entry in the US ROM has 0 (the ROM test counts them).
 * - Actor 0x27 is what the player picks up, reads or saves at (the interactable). Its entries
 *   with 0x80 and a flag are the items: the TAS's five pickups from a spawn entry were each one,
 *   its fourth variable naming the item, and each flag was set as the item was taken (`ITEM_KINDS`).
 * - The event flags are the save's bit array (addresses.ts `eventFlags`), flag f at byte f >> 3,
 *   bit 0x80 >> (f & 7).
 */

/** The interactable: items, and what is read or saved at. */
export const ITEM_ACTOR = 0x27;

/* the spawn gate's flags (above) */
export const GONE_ONCE_FLAGGED = 0x80;
const AFTER_FLAG = 0x20;
const ROOM_CODE_DECIDES = 0x08;
const COUNT_DECIDES = 0x04;
const CHARACTER_BITS = 0x7800;
const FIRST_CHARACTER_BIT = 0x800;
const DIFFICULTY_BITS = 0x700;
const FIRST_DIFFICULTY_BIT = 0x100;
/* the save's flags' difficulty bits, in the order of the spawn flags' */
const SAVE_DIFFICULTY_BITS = [0x10, 0x20, 0x40];
const CHARACTERS = 4;

/** The flag set holding the save's event flags, a byte each (source.ts). */
export const EVENT_FLAGS_SET = 'event-flags';
/** The flag set holding the low byte of the save's flags, with its difficulty bits (source.ts). */
export const SAVE_FLAGS_SET = 'save-flags';

/*
 * The item each fourth variable names, as the TAS took it (2026-12-07): the count of the item
 * rose as the player stood by the entry (6 to 14 units) and its flag was set 60 frames later.
 * The other values aren't named: the TAS never took one.
 */
export const ITEM_KINDS: ReadonlyMap<number, string> = new Map([
    /* 33928, map 0x03: the entry with flags 0x380 (Easy and Normal); its Hard twin holds 0x07 */
    [0x08, 'roast-beef'],
    /* 24467, map 0x02: Cornell's entry (flags 0x2780) */
    [0x16, 'winch-lever'],
    /* 48034, map 0x25 */
    [0x2b, 'art-tower-key-2'],
    /* 74635, map 0x22 */
    [0x2c, 'control-room-key'],
    /* 101324, map 0x17 */
    [0x30, 'clocktower-key-b'],
]);

const hex = (n: number) => `0x${n.toString(16)}`;

/** Whether a spawn entry is an item: the interactable, gone once its flag is set. */
export const isItem = (e: SpawnEntry): boolean => e.actor === ITEM_ACTOR && (e.flags & GONE_ONCE_FLAGGED) !== 0 && e.variables[0] !== 0;

/** The bit condition for event flag `flag`. */
export function eventFlagBit(flag: number): Condition {
    return { bit: { set: EVENT_FLAGS_SET, index: flag >> 3, mask: 0x80 >> (flag & 7) } };
}

const characterIs = (id: number): Condition => ({ counter: 'character', gte: id, lte: id });

/* hidden for the characters and difficulties the gate refuses; undefined when it refuses none */
export function gateOf(flags: number): Condition | undefined {
    const hidden: Condition[] = [];
    const characters = flags & CHARACTER_BITS;
    if (characters !== 0 && characters !== CHARACTER_BITS) {
        const allowed = Array.from({ length: CHARACTERS }, (_, id) => id).filter(id => characters & (FIRST_CHARACTER_BIT << id));
        hidden.push({ not: { any: allowed.map(characterIs) } });
    }
    const difficulties = flags & DIFFICULTY_BITS;
    if (difficulties !== 0 && difficulties !== DIFFICULTY_BITS) {
        const refused = SAVE_DIFFICULTY_BITS.filter((_, i) => !(difficulties & (FIRST_DIFFICULTY_BIT << i)));
        hidden.push({ any: refused.map(mask => ({ bit: { set: SAVE_FLAGS_SET, index: 0, mask } })) });
    }
    if (hidden.length === 0) return undefined;
    return hidden.length === 1 ? hidden[0] : { any: hidden };
}

/* hidden where the gate refuses it, and, behind 0x20, until its flag is set; undefined when never */
function hiddenWhenOf(e: SpawnEntry): Condition | undefined {
    const gate = gateOf(e.flags);
    const beforeFlag: Condition | undefined = e.flags & AFTER_FLAG ? { not: eventFlagBit(e.variables[0]) } : undefined;
    if (gate && beforeFlag) return { any: [gate, beforeFlag] };
    return gate ?? beforeFlag;
}

/* what the pin can't show: gates the room's code or a count decides */
function notesOf(e: SpawnEntry): string[] {
    return [
        ...(e.flags & ROOM_CODE_DECIDES ? ['The room decides when it appears.'] : []),
        ...(e.flags & COUNT_DECIDES ? ['It appears only after something in the room has happened enough times.'] : []),
    ];
}

/* the pin's category: keys and other items as the TAS named them; a kind it never took is neither */
function categoryOf(known: { category: string } | undefined): Pick<MapLandmark, 'category'> {
    if (!known) return { category: PIN_CATEGORIES.unidentified };
    return known.category === 'key' ? { category: PIN_CATEGORIES.keys } : { category: PIN_CATEGORIES.items };
}

/** An item entry's pin: named when the TAS took one, gone once taken, hidden where the gate refuses it. */
export function itemPin(e: SpawnEntry, id: string): MapLandmark {
    const [flag, , , kind] = e.variables;
    if (!isItem(e)) throw new Error(`spawn entry ${id} (actor ${hex(e.actor)}, flags ${hex(e.flags)}) is no item`);
    const known = ITEMS.find(item => item.id === ITEM_KINDS.get(kind));
    const hiddenWhen = hiddenWhenOf(e);
    const notes = [...(known ? [] : [`Which item isn't known yet (item ${hex(kind)}).`]), ...notesOf(e)];
    return {
        id,
        label: known?.label ?? 'Item',
        world: e.position,
        kind: 'poi',
        ...categoryOf(known),
        collectedBy: eventFlagBit(flag),
        ...(hiddenWhen ? { hiddenWhen } : {}),
        ...(notes.length ? { context: notes.join(' ') } : {}),
    };
}

/** A map's item pins, by the entry's place among the map's spawn entries. */
export function itemPins(entries: readonly SpawnEntry[], map: number): MapLandmark[] {
    return entries.flatMap((e, i) => (isItem(e) ? [itemPin(e, `item-${map.toString(16).padStart(2, '0')}-${i}`)] : []));
}
