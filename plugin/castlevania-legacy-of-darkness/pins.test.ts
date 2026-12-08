import fs from 'node:fs';
import path from 'node:path';
import { evaluate, type Condition, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { ADDRESSES as A, GAME_STATE_MANAGER as GSM } from './addresses.js';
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

    it("labels a kind the TAS never took as an item with its kind, files it under unidentified, and says what the room's code decides", () => {
        expect(itemPin(entry(0x038c, vars(0x60, 0x60, 0, 0x1b)), 'x')).toMatchObject({
            label: 'Item',
            category: PIN_CATEGORIES.unidentified,
            collectedBy: eventFlagBit(0x60),
            hiddenWhen: gateOf(0x038c),
            context: "Which item isn't known yet (item 0x1b). The room decides when it appears. It appears only after something in the room has happened enough times.",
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

    it('declares its flag sets and pin categories, and every named kind is one of the items the pack reads', () => {
        expect(cvlodPack.catalogue.flagSets).toEqual([EVENT_FLAGS_SET, SAVE_FLAGS_SET]);
        expect(cvlodPack.catalogue.pinCategories?.map(c => c.id)).toEqual([PIN_CATEGORIES.keys, PIN_CATEGORIES.items, PIN_CATEGORIES.unidentified]);
        for (const id of ITEM_KINDS.values()) expect(cvlodPack.catalogue.items.map(i => i.id)).toContain(id);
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
const ITEM_ENTRIES_NAMED = 20;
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

describe.runIf(ROM_PATH)('the item pins on a Legacy of Darkness US ROM', () => {
    it('pins the item entries across every map, and names the kinds the TAS took', () => {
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
});

