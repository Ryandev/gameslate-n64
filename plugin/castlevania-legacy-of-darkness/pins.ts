import type { Condition, MapLandmark } from '@gameslate/sdk';
import { ITEMS, OTHER_PICKUPS } from './items.js';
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
 *   its fourth variable naming the item (`ITEM_KINDS`), and each flag was set as the item was taken.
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
 * The item each fourth variable (the kind) names, from the game's own pickup code (US ROM, read in
 * the replay's RAM; no instruction word committed, `pins.test.ts` checks the words that matter):
 * the interactable holds kind - 1 at its +0x38, and when taken (0x80187C78) reads that row of a
 * table of 0x14-byte rows at 0x80196778, whose u16 at +2 is the game's item id; the pickup routine
 * (0x8008F860) then adds item id i to the item count at `items` + i - 4, except ids 2 and 3
 * (red jewels), 0x0C (the power-up's own count, 0x801CAE22), 0x0D to 0x10 (sub-weapon i - 0x0C)
 * and 0x2E to 0x30 (gold); what each red jewel and gold pickup adds is the game's, read off the
 * screen only (the pins' labels). The rows aren't in item order: kinds 0x0D to 0x10 give holy water,
 * the cross, the axe, then the knife, and kinds 0x1B to 0x1D the gold, so a kind sits 4 above its
 * count's byte up to the Moon card and 7 above from the keys on.
 * Every kind here was also seen taken (README, Feature checks): the TAS's own five pickups
 * (2026-12-07), and each other kind put on the TAS's Winch Lever (or Art Tower Key 2) by holding
 * the actor's +0x38 (2026-12-08, `verify/castlevania-legacy-of-darkness-pickup-*.pokes`): its text
 * box named it and its count, jewels, gold or sub-weapon rose.
 */
export const ITEM_KINDS: ReadonlyMap<number, string> = new Map([
    [0x02, 'red-jewel-s'],
    [0x03, 'red-jewel-l'],
    /* the Hard twin of the TAS's roast beef (33928, map 0x03) */
    [0x07, 'roast-chicken'],
    /* 33928, map 0x03: the entry with flags 0x380 (Easy and Normal) */
    [0x08, 'roast-beef'],
    [0x09, 'healing-kit'],
    [0x0a, 'purifying'],
    [0x0b, 'cure-ampoule'],
    [0x0c, 'powerup'],
    [0x0d, 'holy-water'],
    [0x0e, 'cross'],
    [0x0f, 'axe'],
    [0x10, 'knife'],
    [0x14, 'sun-card'],
    [0x15, 'moon-card'],
    /* 24467, map 0x02: Cornell's entry (flags 0x2780) */
    [0x16, 'winch-lever'],
    /* this and the rest from 0x19 to 0x2F not marked otherwise: only breakables drop them, each seen taken in a drop poke run (drops.ts) */
    [0x19, 'crest-half-b'],
    [0x1a, 'rose-brooch'],
    /* 0x1B to 0x1D: spawn entries place them too; seen taken in pickup poke runs (`pickup-gold-*.pokes`), not drop ones */
    [0x1b, 'gold-500'],
    [0x1c, 'gold-300'],
    [0x1d, 'gold-100'],
    [0x1e, 'archives-key'],
    [0x1f, 'left-tower-key'],
    [0x20, 'storeroom-key'],
    [0x22, 'copper-key'],
    /* the live run's Deck Key (Foggy Lake, map 0x10): the breakable whose row sets flag 0x27C (drops.ts) */
    [0x25, 'deck-key'],
    [0x26, 'rose-garden-key'],
    [0x28, 'clocktower-key-c'],
    /* 105493, map 0x28: from a breakable (drops.ts) */
    [0x29, 'clocktower-key-d'],
    /* spawn entries place it too; seen taken in a pickup poke run and a drop poke run */
    [0x2a, 'art-tower-key-1'],
    /* 48034, map 0x25 */
    [0x2b, 'art-tower-key-2'],
    /* 74635, map 0x22 */
    [0x2c, 'control-room-key'],
    [0x2d, 'wall-key'],
    /* 107145, map 0x29: from a breakable (drops.ts) */
    [0x2e, 'clocktower-key-e'],
    [0x2f, 'clocktower-key-a'],
    /* 101324, map 0x17 */
    [0x30, 'clocktower-key-b'],
]);

/** Every pickup a kind can name: the item panel's rows and the rest. */
export const PICKUPS = [...ITEMS, ...OTHER_PICKUPS];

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

/** Hidden where the gate refuses the entry, behind 0x20 until its flag is set, and when `also` is met; undefined when never. */
export function hiddenWhenOf(e: SpawnEntry, also?: Condition): Condition | undefined {
    const beforeFlag: Condition | undefined = e.flags & AFTER_FLAG ? { not: eventFlagBit(e.variables[0]) } : undefined;
    const hidden = [gateOf(e.flags), beforeFlag, also].filter((c): c is Condition => c !== undefined);
    if (hidden.length <= 1) return hidden[0];
    return { any: hidden };
}

/** What the pin can't show: gates the room's code or a count decides. */
export function notesOf(e: SpawnEntry): string[] {
    return [
        ...(e.flags & ROOM_CODE_DECIDES ? ['The room decides when it appears.'] : []),
        ...(e.flags & COUNT_DECIDES ? ['It appears only after something in the room has happened enough times.'] : []),
    ];
}

/** The pin's category: keys and other items; a kind the table lacks is neither. */
export function categoryOf(known: { category: string } | undefined): Pick<MapLandmark, 'category'> {
    if (!known) return { category: PIN_CATEGORIES.unidentified };
    return known.category === 'key' ? { category: PIN_CATEGORIES.keys } : { category: PIN_CATEGORIES.items };
}

/** An item entry's pin: named when its kind is known, gone once taken, hidden where the gate refuses it. */
export function itemPin(e: SpawnEntry, id: string): MapLandmark {
    const [flag, , , kind] = e.variables;
    if (!isItem(e)) throw new Error(`spawn entry ${id} (actor ${hex(e.actor)}, flags ${hex(e.flags)}) is no item`);
    const known = PICKUPS.find(pickup => pickup.id === ITEM_KINDS.get(kind));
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
