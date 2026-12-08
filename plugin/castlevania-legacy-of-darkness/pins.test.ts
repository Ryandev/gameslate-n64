import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { evaluate, type Condition, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { ADDRESSES as A, GAME_STATE_MANAGER as GSM } from './addresses.js';
import { ITEMS, OTHER_PICKUPS } from './items.js';
import { cvlodPack } from './pack.js';
import { EVENT_FLAGS_SET, eventFlagBit, gateOf, GONE_ONCE_FLAGGED, isItem, ITEM_KINDS, itemPin, itemPins, SAVE_FLAGS_SET } from './pins.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { rdramMemory } from '../rdram-memory.js';
import { MAP_COUNT, readSpawns, type SpawnEntry, type SpawnVariables } from './rooms.js';
import { cvlodSource } from './source.js';
import { console64 } from '../fake-console.js';
import { decodeItype, opName } from '../mips.js';
import { readRom } from '../rom.js';

/* ---- hand-made spawn entries: every value invented ---- */

/* the first four variables (flag, flag, unused, kind for an item), the rest 0 */
const vars = (flag: number, second: number, third: number, kind: number): SpawnVariables => [flag, second, third, kind, 0, 0, 0];
const entry = (flags: number, variables: SpawnVariables, actor = 0x27): SpawnEntry => ({ flags, actor, position: [10, 20, 30], variables, address: 0 });

/* a state in a stage with this character and these flag sets */
function stateWith(character: number, saveFlags: number, eventFlags: number[] = []): GameState {
    return {
        phase: 'in_stage',
        provenance: { source: 'ram', asOf: 0 },
        locationId: 'villa',
        position: null,
        objectives: {},
        flags: {},
        counters: { character },
        flagSets: { [EVENT_FLAGS_SET]: eventFlags, [SAVE_FLAGS_SET]: [saveFlags] },
    };
}

const REINHARDT = 0;
const CARRIE = 1;
const CORNELL = 2;
const HENRY = 3;
const EASY = 0x10;
const NORMAL = 0x20;
const HARD = 0x40;

/* whether the pin is hidden: the gate refuses the entry (undefined: no gate, never hidden) */
const hidden = (gate: Condition | undefined, state: GameState) => (gate ? evaluate(gate, state) : 'unmet');

/* the flag set as the live run's Deck Key was taken (addresses.ts `eventFlags`: byte 79, 0x08) */
const DECK_KEY_FLAG = 0x27c;

describe("Legacy of Darkness's spawn gate as pins", () => {
    it.each([
        { what: 'no gate bits', flags: 0x0080, character: REINHARDT, save: HARD, hidden: 'unmet' },
        { what: 'every character and difficulty', flags: 0x7f80, character: HENRY, save: EASY, hidden: 'unmet' },
        { what: "Cornell's entry for Cornell", flags: 0x2080, character: CORNELL, save: NORMAL, hidden: 'unmet' },
        { what: "Cornell's entry for Reinhardt", flags: 0x2080, character: REINHARDT, save: NORMAL, hidden: 'met' },
        { what: "Reinhardt's, Carrie's and Henry's entry for Carrie", flags: 0x5880, character: CARRIE, save: NORMAL, hidden: 'unmet' },
        { what: "Reinhardt's, Carrie's and Henry's entry for Cornell", flags: 0x5880, character: CORNELL, save: NORMAL, hidden: 'met' },
        { what: "Henry's entry for Henry", flags: 0x4080, character: HENRY, save: NORMAL, hidden: 'unmet' },
        { what: 'a Normal entry on Normal', flags: 0x0280, character: CORNELL, save: NORMAL, hidden: 'unmet' },
        { what: 'a Normal entry on Easy', flags: 0x0280, character: CORNELL, save: EASY, hidden: 'met' },
        { what: 'an Easy and Normal entry on Hard', flags: 0x0380, character: CORNELL, save: HARD, hidden: 'met' },
        { what: 'a Hard entry on Hard', flags: 0x0480, character: CORNELL, save: HARD, hidden: 'unmet' },
        { what: "Cornell's Easy and Normal entry, Cornell on Normal", flags: 0x2380, character: CORNELL, save: NORMAL, hidden: 'unmet' },
        { what: "Cornell's Easy and Normal entry, Cornell on Hard", flags: 0x2380, character: CORNELL, save: HARD, hidden: 'met' },
        { what: "Cornell's Easy and Normal entry, Henry on Normal", flags: 0x2380, character: HENRY, save: NORMAL, hidden: 'met' },
    ])('$what: hidden $hidden', ({ flags, character, save, hidden: expected }) => {
        expect(hidden(gateOf(flags), stateWith(character, save))).toBe(expected);
    });

    it('is unknown, not shown or hidden, when the character or the save flags are not sent', () => {
        const noSave: GameState = { ...stateWith(CORNELL, NORMAL), flagSets: {} };
        const noCharacter: GameState = { ...stateWith(CORNELL, NORMAL), counters: {} };
        const difficulty = gateOf(0x0280);
        const character = gateOf(0x2080);
        if (!difficulty || !character) throw new Error('both entries are gated');
        expect(evaluate(difficulty, noSave)).toBe('unknown');
        expect(evaluate(character, noCharacter)).toBe('unknown');
    });
});

describe("Legacy of Darkness's item pins", () => {
    it('names a kind the TAS took, files a key under keys, and is collected once its flag is set, high bit first', () => {
        const pin = itemPin(entry(0x0080, vars(0x287, 0x287, 0, 0x2b)), 'item-25-3');
        expect(pin).toEqual({
            id: 'item-25-3',
            label: 'Art Tower Key 2',
            world: [10, 20, 30],
            kind: 'poi',
            category: PIN_CATEGORIES.keys,
            collectedBy: { bit: { set: EVENT_FLAGS_SET, index: 0x50, mask: 0x01 } },
        });
        const flags = new Array<number>(A.eventFlagBytes).fill(0);
        expect(evaluate(pin.collectedBy ?? { has: 'none' }, stateWith(CORNELL, NORMAL, flags))).toBe('unmet');
        flags[0x50] = 0x01;
        expect(evaluate(pin.collectedBy ?? { has: 'none' }, stateWith(CORNELL, NORMAL, flags))).toBe('met');
    });

    it('files a named item that is no key under items', () => {
        expect(itemPin(entry(0x0080, vars(0x42, 0x42, 0, 0x16)), 'x')).toMatchObject({ label: 'Winch Lever', category: PIN_CATEGORIES.items });
    });

    /* every kind the US ROM's item entries hold, and the label its pickup's text box wrote (README, Feature checks) */
    it.each([
        [0x02, 'Red jewel(S)', PIN_CATEGORIES.items],
        [0x03, 'Red jewel(L)', PIN_CATEGORIES.items],
        [0x07, 'Roast chicken', PIN_CATEGORIES.items],
        [0x08, 'Roast beef', PIN_CATEGORIES.items],
        [0x09, 'Healing kit', PIN_CATEGORIES.items],
        [0x0a, 'Purifying', PIN_CATEGORIES.items],
        [0x0b, 'Cure ampoule', PIN_CATEGORIES.items],
        [0x0c, 'PowerUp', PIN_CATEGORIES.items],
        [0x0d, 'Holy water', PIN_CATEGORIES.items],
        [0x0e, 'Cross', PIN_CATEGORIES.items],
        [0x0f, 'Axe', PIN_CATEGORIES.items],
        [0x10, 'Knife', PIN_CATEGORIES.items],
        [0x14, 'Sun card', PIN_CATEGORIES.items],
        [0x15, 'Moon card', PIN_CATEGORIES.items],
        [0x16, 'Winch Lever', PIN_CATEGORIES.items],
        [0x1b, '500 GOLD', PIN_CATEGORIES.items],
        [0x1c, '300 GOLD', PIN_CATEGORIES.items],
        [0x1d, '100 GOLD', PIN_CATEGORIES.items],
        [0x2a, 'Art Tower Key 1', PIN_CATEGORIES.keys],
        [0x2b, 'Art Tower Key 2', PIN_CATEGORIES.keys],
        [0x2c, 'Control Room Key', PIN_CATEGORIES.keys],
        [0x30, 'Clocktower Key B', PIN_CATEGORIES.keys],
    ])('names kind %d as %s, under %s', (kind, label, category) => {
        expect(itemPin(entry(0x0080, vars(0x42, 0x42, 0, kind)), 'x')).toMatchObject({ label, category });
    });

    it("labels a kind the table lacks as an item with its kind, files it under unidentified, and says what the room's code decides", () => {
        expect(itemPin(entry(0x038c, vars(0x60, 0x60, 0, 0x40)), 'x')).toMatchObject({
            label: 'Item',
            category: PIN_CATEGORIES.unidentified,
            collectedBy: eventFlagBit(0x60),
            hiddenWhen: gateOf(0x038c),
            context: "Which item isn't known yet (item 0x40). The room decides when it appears. It appears only after something in the room has happened enough times.",
        });
    });

    /* made-up: no item in the US ROM has 0x20 (the ROM test counts them) */
    it('hides an entry behind the after-flag gate until its flag is set, as the gate reads the same flag', () => {
        const pin = itemPin(entry(0x22a0, vars(0x42, 0x42, 0, 0x16)), 'x');
        expect(pin.context).toBeUndefined();
        const flags = new Array<number>(A.eventFlagBytes).fill(0);
        const at = (character: number) => (pin.hiddenWhen ? evaluate(pin.hiddenWhen, stateWith(character, NORMAL, flags)) : 'no gate');
        expect([at(CORNELL), at(HENRY)]).toEqual(['met', 'met']);
        flags[0x42 >> 3] = 0x80 >> (0x42 & 7);
        expect([at(CORNELL), at(HENRY)]).toEqual(['unmet', 'met']);
    });

    it('pins only the interactable entries gone once flagged, and refuses to pin another entry', () => {
        const entries = [entry(0x0080, vars(0x42, 0x42, 0, 0x16)), entry(0x0000, vars(0, 0x12, 0, 1)), entry(0x0080, vars(0, 0, 0, 8)), entry(0x0080, vars(0x42, 0, 0, 0), 0x1d9)];
        expect(entries.map(isItem)).toEqual([true, false, false, false]);
        expect(itemPins(entries, 0x02).map(p => [p.id, p.label])).toEqual([['item-02-0', 'Winch Lever']]);
        expect(() => itemPin(entry(0x0080, vars(0x42, 0x42, 0, 0), 0x1d9), 'x')).toThrow(/actor 0x1d9, flags 0x80\) is no item/);
    });

    it('declares its flag sets and pin categories, and every named kind is one of the items the pack reads or another pickup', () => {
        expect(cvlodPack.catalogue.flagSets).toEqual([EVENT_FLAGS_SET, SAVE_FLAGS_SET]);
        expect(cvlodPack.catalogue.pinCategories?.map(c => c.id)).toEqual([PIN_CATEGORIES.keys, PIN_CATEGORIES.items, PIN_CATEGORIES.unidentified, PIN_CATEGORIES.exits]);
        const ids = [...cvlodPack.catalogue.items.map(i => i.id), ...OTHER_PICKUPS.map(p => p.id)];
        for (const id of ITEM_KINDS.values()) expect(ids).toContain(id);
    });
});

describe("Legacy of Darkness's reader for the pins", () => {
    const MANAGER = 0x80300000;
    const GAMEPLAY = 3;

    it("sends the save's event flags and its flags' low byte in a stage, none in a story scene", () => {
        const c = console64('ND4E.0');
        c.write(A.gameStateManager, 4, MANAGER);
        c.write(MANAGER + GSM.state, 4, GAMEPLAY);
        c.write(A.character, 2, CORNELL);
        c.write(A.eventFlags + 0x50, 1, 0x01);
        c.write(A.eventFlags + A.eventFlagBytes, 1, 0xff);
        c.write(A.saveFlags, 1, NORMAL);
        const state = cvlodSource.createSession(c.memory)?.poll();
        expect(state?.flagSets?.[SAVE_FLAGS_SET]).toEqual([NORMAL]);
        expect(state?.flagSets?.[EVENT_FLAGS_SET]).toHaveLength(A.eventFlagBytes);
        expect(state && evaluate(eventFlagBit(0x287), state)).toBe('met');
        expect(state && evaluate(eventFlagBit(0x286), state)).toBe('unmet');
        c.write(A.map, 1, 0x2c);
        c.write(A.currentMap, 1, 0x2c);
        expect(cvlodSource.createSession(c.memory)?.poll()?.flagSets).toBeUndefined();
    });

    /* the live run (2026-12-07, addresses.ts `eventFlags`): the bytes it logged, as flags */
    it.each([
        ['a mast switch', 39, 0x0a, 0x13c, 0x13d],
        ['the second mast switch', 39, 0x0e, 0x13d, 0x13f],
        ['the Deck Key taken', 79, 0x08, DECK_KEY_FLAG, DECK_KEY_FLAG + 1],
        ['the Deck Key spent at the door', 81, 0x02, 0x28e, 0x28f],
    ])('reads %s (byte %s at %s) as flag %s set, not %s', (_what, byte, value, set, unset) => {
        const c = console64('ND4E.0');
        c.write(A.gameStateManager, 4, MANAGER);
        c.write(MANAGER + GSM.state, 4, GAMEPLAY);
        c.write(A.character, 2, CORNELL);
        c.write(A.saveFlags, 1, NORMAL);
        c.write(A.map, 1, 0x10);
        c.write(A.currentMap, 1, 0x10);
        c.write(A.eventFlags + byte, 1, value);
        const state = cvlodSource.createSession(c.memory)?.poll();
        expect(state && evaluate(eventFlagBit(set), state)).toBe('met');
        expect(state && evaluate(eventFlagBit(unset), state)).toBe('unmet');
    });
});

/* ---- against the player's own ROM and the TAS replay's snapshots, when given (map.test.ts) ---- */

const ROM_PATH = process.env.CVLOD_ROM;
const SNAPSHOTS = process.env.CVLOD_SNAPSHOTS;
const romFile = (bytes: Uint8Array) => ({ name: 'cvlod.z64', size: bytes.length, read: (offset: number, length: number) => bytes.subarray(offset, offset + length) });

/* the US ROM's item entries (2026-12-07): a new count means a reading to check */
const ITEM_ENTRIES = 131;
const ITEM_ENTRIES_NAMED = 131;
/* entries gone once flagged whose flag is 0 (no flag, pins.ts), and items behind the after-flag gate */
const FLAGGED_WITHOUT_FLAG = 0;
const ITEMS_AFTER_FLAG = 0;

/*
 * The TAS's pickups from a spawn entry (README, Verification): the frame the count rose, the map,
 * the item, its entry's flag, and the snapshot after, with the flag set.
 */
const PICKUPS = [
    { frame: '024467', after: '024550', map: 0x02, item: 'winch-lever', flag: 0x42 },
    { frame: '033928', after: '033988', map: 0x03, item: 'roast-beef', flag: 0x60 },
    { frame: '048034', after: '048094', map: 0x25, item: 'art-tower-key-2', flag: 0x287 },
    { frame: '074635', after: '074695', map: 0x22, item: 'control-room-key', flag: 0x288 },
    { frame: '101324', after: '101451', map: 0x17, item: 'clocktower-key-b', flag: 0x28a },
];
/* world units from where he stands to the entry he picks up */
const PICKUP_REACH = 16;
/*
 * The US ROM's spawn gate (0x801420A8) as the replay's RAM holds it, decoded (no instruction word
 * committed): the instructions that test its bits, by their opcode and immediate (an `andi`'s
 * mask, a load's offset, its 16 bits).
 */
const GATE_CODE: ReadonlyArray<readonly [number, string, number, string]> = [
    [0x801420d4, 'andi', 0x7800, 'the character bits'],
    [0x801420dc, 'andi', 0x0700, 'the difficulty bits'],
    [0x801420e0, 'lh', 0xab34, 'the character'],
    [0x80142164, 'lw', 0xab18, "the save's flags"],
    [0x801421c4, 'andi', 0x0020, 'only after the flag'],
    [0x801421ec, 'lhu', 18, "the entry's first variable, the flag the after-flag test reads"],
    [0x8014222c, 'andi', 0x0080, 'gone once flagged'],
    [0x80142238, 'lhu', 18, "the entry's first variable, the flag the gone-once test reads"],
];
/* gated entries over the replay's play snapshots: those it spawned, and those the pins hide (never spawned) */
const GATED_SPAWNED = 1074;
const GATED_REFUSED = 2675;
/* an entry the game spawned has this bit in its state halfword (+2) */
const SPAWNED = 0x8000;

/*
 * The pickup code (pins.ts `ITEM_KINDS`) as the replay's RAM holds it, decoded as the gate's is: the
 * settings row read for the interactable's +0x38, and the pickup routine's cases.
 */
/* an immediate of undefined checks the opcode alone: what the case adds is the game's value, not committed */
const PICKUP_CODE: ReadonlyArray<readonly [number, string, number | undefined, string]> = [
    [0x80187c84, 'lhu', 0x38, "the interactable's settings row (kind - 1)"],
    [0x80187c8c, 'lui', 0x8019, 'the settings table, high half'],
    [0x80187cb0, 'lhu', 0x677a, "the row's item id, at the table (0x80196778) + 2"],
    [0x8008f8f4, 'addiu', 2, 'the case for item 2 (red jewels)'],
    [0x8008f900, 'addiu', undefined, "item 2's jewels"],
    [0x8008f90c, 'addiu', 3, 'the case for item 3 (red jewels)'],
    [0x8008f914, 'addiu', undefined, "item 3's jewels"],
    [0x8008f994, 'addiu', 0x0c, 'item 0x0C: the power-up, a level of its own (no item count)'],
    [0x8008fa3c, 'addiu', 0xfff4, 'items 0x0D to 0x10: sub-weapon item - 0x0C'],
    [0x8008fb80, 'addiu', 0x2e, 'the case for item 0x2E (gold)'],
    [0x8008fb8c, 'addiu', 0x2f, 'the case for item 0x2F (gold)'],
    [0x8008fb98, 'addiu', 0x30, 'the case for item 0x30 (gold)'],
    [0x8008fbe0, 'addiu', undefined, "item 0x2E's gold"],
    [0x8008fbcc, 'addiu', undefined, "item 0x2F's gold"],
    [0x8008fbb8, 'addiu', undefined, "item 0x30's gold"],
    [0x8008fc50, 'lb', 0x2883, 'any other item i: the count at `items` + i - 4 (0x801C82C0 + 0x2883 + i)'],
];
const SETTINGS_TABLE = 0x80196778;
const SETTINGS_ROW_BYTES = 0x14;
/* a row's type (+0): 1 an item, 2 a text spot */
const SETTINGS_ITEM = 1;
const SUB_WEAPON_PICKUPS = ['knife', 'holy-water', 'cross', 'axe'];
const GOLD_PICKUPS: Readonly<Record<number, string>> = { 0x2e: 'gold-500', 0x2f: 'gold-300', 0x30: 'gold-100' };
const POWER_UP_ITEM = 0x0c;
const FIRST_SUB_WEAPON_ITEM = 0x0d;
const ITEM_BYTE_BELOW_ID = 4;

/* what the pickup routine gives for a game item id, by the cases PICKUP_CODE pins */
function pickupOfGameItem(item: number): string | undefined {
    if (item === 2) return 'red-jewel-s';
    if (item === 3) return 'red-jewel-l';
    if (item === POWER_UP_ITEM) return 'powerup';
    if (item >= FIRST_SUB_WEAPON_ITEM && item < FIRST_SUB_WEAPON_ITEM + SUB_WEAPON_PICKUPS.length) return SUB_WEAPON_PICKUPS[item - FIRST_SUB_WEAPON_ITEM];
    return GOLD_PICKUPS[item] ?? ITEMS.find(i => i.address === A.items + item - ITEM_BYTE_BELOW_ID)?.id;
}

describe.runIf(ROM_PATH)('the item pins on a Legacy of Darkness US ROM', () => {
    it('pins the item entries across every map, and names every kind they hold', () => {
        const rom = readRom(romFile(new Uint8Array(fs.readFileSync(ROM_PATH ?? ''))));
        const pins = Array.from({ length: MAP_COUNT }, (_, map) => itemPins(readSpawns(rom, map), map)).flat();
        expect(pins).toHaveLength(ITEM_ENTRIES);
        expect(pins.filter(p => p.label !== 'Item')).toHaveLength(ITEM_ENTRIES_NAMED);
        const entries = Array.from({ length: MAP_COUNT }, (_, map) => readSpawns(rom, map)).flat();
        expect(entries.filter(e => e.flags & GONE_ONCE_FLAGGED && e.variables[0] === 0)).toHaveLength(FLAGGED_WITHOUT_FLAG);
        expect(entries.filter(e => isItem(e) && e.flags & 0x20)).toHaveLength(ITEMS_AFTER_FLAG);
        /* the live run's Deck Key came from no spawn entry: none names its flag, so no pin is it */
        expect(entries.filter(e => e.variables.includes(DECK_KEY_FLAG))).toEqual([]);
    });

    it.runIf(SNAPSHOTS)("finds each pickup on its entry, the flag set after it, and the gate's refusals never spawned", () => {
        const rom = readRom(romFile(new Uint8Array(fs.readFileSync(ROM_PATH ?? ''))));
        const ramAt = (frame: string) => new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin')));
        const word = (ram: Uint8Array, address: number) => new DataView(ram.buffer).getUint32(address & 0x7fffff);
        for (const pickup of PICKUPS) {
            const ram = ramAt(pickup.frame);
            const state = cvlodSource.createSession(rdramMemory(ram, 'ND4E.0'))?.poll();
            const p = state?.position;
            if (!state || !p) throw new Error(`${pickup.frame}: no position`);
            expect(p.roomId, pickup.frame).toBe(pickup.map);
            const near = readSpawns(rom, pickup.map).filter(e => isItem(e) && Math.hypot(e.position[0] - p.x, e.position[1] - p.y, e.position[2] - p.z) <= PICKUP_REACH);
            const taken = near.filter(e => hidden(gateOf(e.flags), state) !== 'met');
            expect(taken.map(e => [e.variables[0], ITEM_KINDS.get(e.variables[3])]), pickup.frame).toEqual([[pickup.flag, pickup.item]]);
            expect(evaluate(eventFlagBit(pickup.flag), state), pickup.frame).toBe('unmet');
            const after = cvlodSource.createSession(rdramMemory(ramAt(pickup.after), 'ND4E.0'))?.poll();
            expect(after && evaluate(eventFlagBit(pickup.flag), after), pickup.after).toBe('met');
        }
        const frames = fs
            .readdirSync(SNAPSHOTS ?? '')
            .filter(f => fs.existsSync(path.join(SNAPSHOTS ?? '', f, 'rdram.bin')))
            .sort();
        const last = ramAt(frames[frames.length - 1] ?? '');
        for (const [address, op, imm, what] of GATE_CODE) expect([opName(word(last, address)), decodeItype(word(last, address)).imm & 0xffff], what).toEqual([op, imm]);
        let spawned = 0;
        let refused = 0;
        for (const frame of frames) {
            const ram = ramAt(frame);
            const state = cvlodSource.createSession(rdramMemory(ram, 'ND4E.0'))?.poll();
            const room = state?.position?.roomId;
            if (state?.phase !== 'in_stage' || room === undefined) continue;
            for (const e of readSpawns(rom, room)) {
                const gate = gateOf(e.flags);
                if (!gate) continue;
                const isSpawned = (new DataView(ram.buffer).getUint16((e.address & 0x7fffff) + 2) & SPAWNED) !== 0;
                if (evaluate(gate, state) === 'met') {
                    refused++;
                    expect(isSpawned, `${frame}: map ${room} entry at 0x${e.address.toString(16)} (flags 0x${e.flags.toString(16)})`).toBe(false);
                } else if (isSpawned) spawned++;
            }
        }
        /* gated entries the replay spawned, and refused ones it never did, over its play snapshots */
        expect([spawned, refused]).toEqual([GATED_SPAWNED, GATED_REFUSED]);
    });

    it.runIf(SNAPSHOTS)("names each kind as the game's pickup code and its settings table in the replay's RAM do", () => {
        const ram = new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', PICKUPS[0]?.frame ?? '', 'rdram.bin')));
        const view = new DataView(ram.buffer);
        const word = (address: number) => view.getUint32(address & 0x7fffff);
        for (const [address, op, imm, what] of PICKUP_CODE) {
            expect(opName(word(address)), what).toBe(op);
            if (imm !== undefined) expect(decodeItype(word(address)).imm & 0xffff, what).toBe(imm);
        }
        const fromCode = [...ITEM_KINDS.keys()].map(kind => {
            const row = (SETTINGS_TABLE + (kind - 1) * SETTINGS_ROW_BYTES) & 0x7fffff;
            expect(view.getUint16(row), `kind 0x${kind.toString(16)}'s row type`).toBe(SETTINGS_ITEM);
            return [kind, pickupOfGameItem(view.getUint16(row + 2))];
        });
        expect(fromCode).toEqual([...ITEM_KINDS]);
    });
});


/*
 * The pickup poke runs of 2026-12-08 (nothing from them is committed): CVLOD_PICKUP_POKE_SNAPSHOTS=<the
 * folders of TAS 10360S replayed in BizHawk 2.9.1 by `gameslate drive tas --poke-file`, each run's
 * file `verify/castlevania-legacy-of-darkness-pickup-<name>.pokes` (its plan in the header), split by
 * the path delimiter, in the order of PICKUP_POKE_RUNS (18, the plain `-powerup.pokes` run last)>. These frames are poked on purpose: the
 * interactable the TAS takes was given another kind just before it did, and the label is the
 * pickup's text box on BizHawk's screenshot at the seen frame.
 */
const PICKUP_POKED = process.env.CVLOD_PICKUP_POKE_SNAPSHOTS;

/* a pickup the runs gave another kind: the frames before the poke and with the text box up, and its interactable's +0x38 */
interface PickupSite {
    frames: [before: string, seen: string];
    kindIndex: number;
}
/* the Winch Lever's pickup (24467, Forest of Silence, interactable 0x80323B80), and Art Tower Key 2's (48034, 0x80324E60) */
const WINCH: PickupSite = { frames: ['024451', '024520'], kindIndex: 0x80323bb8 };
const ART_TOWER: PickupSite = { frames: ['048001', '048094'], kindIndex: 0x80324e98 };
/* counters that run on by themselves between the frames */
const RUNNING = ['health', 'hour', 'minute'];
/* the power-up pickup's own count, an s16 the pack doesn't send (pins.ts `ITEM_KINDS`); the runs read it from RAM */
const POWER_UP_COUNT = 0x801cae22;
/* an 8 MB rdram.bin */
const RDRAM_BYTES = 0x800000;

interface PickupPokeRun {
    name: string;
    kind: number;
    site: PickupSite;
    /* the text box's label at the seen frame; null: no text box showed */
    label: string | null;
    /* every counter that changed, but those that run on */
    changed: Record<string, [number, number]>;
    /* the power-up's own count: as the run left it before the pickup (its poke, else its RAM), and at the seen frame */
    powerUpCount?: [number, number];
}

const run = (name: string, kind: number, site: PickupSite, label: string | null, changed: PickupPokeRun['changed'], powerUpCount?: [number, number]): PickupPokeRun => ({
    name,
    kind,
    site,
    label,
    changed,
    ...(powerUpCount ? { powerUpCount } : {}),
});

/* per run, in the order of CVLOD_PICKUP_POKE_SNAPSHOTS */
const PICKUP_POKE_RUNS: PickupPokeRun[] = [
    run('gold-100', 0x1d, WINCH, '100 GOLD', { gold: [0, 100] }),
    run('knife', 0x10, WINCH, 'Knife', { subWeapon: [4, 1], powerUp: [2, 1] }),
    run('art-tower-key-1', 0x2a, ART_TOWER, 'Art Tower Key 1', { 'art-tower-key-1-count': [0, 1] }),
    run('red-jewel-s', 0x02, WINCH, 'Red jewel(S)', { jewels: [55, 60] }),
    run('red-jewel-l', 0x03, WINCH, 'Red jewel(L)', { jewels: [55, 65] }),
    run('roast-chicken', 0x07, WINCH, 'Roast chicken', { 'roast-chicken-count': [0, 1] }),
    run('healing-kit', 0x09, WINCH, 'Healing kit', { 'healing-kit-count': [0, 1] }),
    run('purifying', 0x0a, WINCH, 'Purifying', { 'purifying-count': [0, 1] }),
    run('cure-ampoule', 0x0b, WINCH, 'Cure ampoule', { 'cure-ampoule-count': [0, 1] }),
    /* the power-up's own count poked to 0 first: the text box, and the count up by one */
    run('powerup-from-0', 0x0c, WINCH, 'PowerUp', {}, [0, 1]),
    run('holy-water', 0x0d, WINCH, 'Holy water', { subWeapon: [4, 2], powerUp: [2, 1] }),
    run('cross', 0x0e, WINCH, 'Cross', { subWeapon: [4, 3], powerUp: [2, 1] }),
    /* the axe already in the box: the pickup powers it up */
    run('axe', 0x0f, WINCH, 'Axe', { powerUp: [2, 3] }),
    run('sun-card', 0x14, WINCH, 'Sun card', { 'sun-card-count': [2, 3] }),
    run('moon-card', 0x15, WINCH, 'Moon card', { 'moon-card-count': [2, 3] }),
    run('gold-500', 0x1b, WINCH, '500 GOLD', { gold: [0, 500] }),
    run('gold-300', 0x1c, WINCH, '300 GOLD', { gold: [0, 300] }),
    /* the power-up's own count at its cap, as the TAS holds it: no text box, nothing changed */
    run('powerup', 0x0c, WINCH, null, {}, [2, 2]),
];

const POKE_LINE = /^(\d+):(u8|u16|u32)@(0x[0-9a-f]+)=(0x[0-9a-f]+|\d+)(:hold)?/;

interface FiledPoke {
    frame: number;
    type: string;
    address: string;
    value: number;
    hold: boolean;
}

/* the pokes a verify file writes, as `drive tas` files them in pokes.json */
function pokesOf(name: string): FiledPoke[] {
    const text = fs.readFileSync(new URL(`../../verify/castlevania-legacy-of-darkness-pickup-${name}.pokes`, import.meta.url), 'utf8');
    return text.split('\n').flatMap(line => {
        const m = POKE_LINE.exec(line);
        return m ? [{ frame: Number(m[1]), type: m[2] ?? '', address: m[3] ?? '', value: Number(m[4]), hold: m[5] !== undefined }] : [];
    });
}

const hexAddress = (address: number) => `0x${address.toString(16)}`;

/* the pokes that hold an interactable's settings row (kind - 1): a held u16 at its +0x38 */
const heldKindPokes = (pokes: readonly FiledPoke[], site: PickupSite, kind: number) =>
    pokes.filter(p => p.type === 'u16' && p.address === hexAddress(site.kindIndex) && p.value === kind - 1 && p.hold);

/* the counters the reader sends from a run's frame; a frame it reads no stage from is a wrong folder or frame */
function countersAt(folder: string, frame: string): Record<string, number> {
    const ram = new Uint8Array(fs.readFileSync(path.join(folder, frame, 'rdram.bin')));
    const state = cvlodSource.createSession(rdramMemory(ram, 'ND4E.0'))?.poll();
    if (!state || state.phase !== 'in_stage' || !state.counters) throw new Error(`${folder} ${frame}: no stage read (phase ${state?.phase ?? 'none'})`);
    return state.counters;
}

describe('the pickup poke runs, as their files plan them', () => {
    it.each(PICKUP_POKE_RUNS.map(r => [r.name, r] as const))('%s holds its kind on its pickup', (_name, r) => {
        expect(heldKindPokes(pokesOf(r.name), r.site, r.kind)).toHaveLength(1);
    });

    it('takes only a held u16 at the interactable\'s +0x38 as the held kind', () => {
        const held: FiledPoke = { frame: 24451, type: 'u16', address: '0x80323bb8', value: 0x1c, hold: true };
        expect(heldKindPokes([held], WINCH, 0x1d)).toEqual([held]);
        expect(heldKindPokes([{ ...held, type: 'u8' }, { ...held, address: '0x80324e98' }, { ...held, hold: false }], WINCH, 0x1d)).toEqual([]);
    });

    it('refuses a frame it reads no stage from, naming the folder and frame', () => {
        const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'cvlod-pickup-'));
        fs.mkdirSync(path.join(folder, '000001'));
        fs.writeFileSync(path.join(folder, '000001', 'rdram.bin'), new Uint8Array(RDRAM_BYTES));
        expect(() => countersAt(folder, '000001')).toThrow(`${folder} 000001: no stage read`);
        fs.rmSync(folder, { recursive: true });
    });
});

describe.runIf(PICKUP_POKED)('the pickup poke runs, against their snapshots', () => {
    const runs = (PICKUP_POKED ?? '').split(path.delimiter);

    it('has a folder per run, each poked by its own file', () => {
        expect(runs).toHaveLength(PICKUP_POKE_RUNS.length);
        PICKUP_POKE_RUNS.forEach(({ name }, i) => {
            const filed: unknown = JSON.parse(fs.readFileSync(path.join(runs[i] ?? '', 'pokes.json'), 'utf8'));
            expect(filed, name).toMatchObject({ pokes: pokesOf(name) });
        });
    });

    it.each(PICKUP_POKE_RUNS.map((r, i) => ({ ...r, folder: runs[i] ?? '' })))('$name: the pin names what the pickup gave', r => {
        const [before, seen] = r.site.frames;
        const [from, to] = [countersAt(r.folder, before), countersAt(r.folder, seen)];
        const moved = Object.fromEntries(Object.keys(to).filter(k => !RUNNING.includes(k) && from[k] !== to[k]).map(k => [k, [from[k], to[k]]]));
        expect(moved).toEqual(r.changed);
        if (r.powerUpCount) {
            const countAt = (frame: string) => new DataView(new Uint8Array(fs.readFileSync(path.join(r.folder, frame, 'rdram.bin'))).buffer).getUint16(POWER_UP_COUNT & 0x7fffff);
            const poked = pokesOf(r.name).find(p => p.address === hexAddress(POWER_UP_COUNT));
            expect([poked ? poked.value : countAt(before), countAt(seen)], 'the power-up count').toEqual(r.powerUpCount);
        }
        if (r.label !== null) expect(itemPin(entry(0x0080, vars(0x42, 0x42, 0, r.kind)), 'x').label).toBe(r.label);
    });
});
