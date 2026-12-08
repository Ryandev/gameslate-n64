import fs from 'node:fs';
import path from 'node:path';
import { evaluate, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { BREAKABLE_ACTOR, dropPin, dropPins, readDropRow, type DropRow } from './drops.js';
import { EVENT_FLAGS_SET, eventFlagBit, ITEM_KINDS, SAVE_FLAGS_SET } from './pins.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { rdramMemory } from '../rdram-memory.js';
import { MAP_COUNT, readSpawns, type SpawnEntry, type SpawnVariables } from './rooms.js';
import { cvlodSource } from './source.js';
import { decodeItype, opName } from '../mips.js';
import { readRom } from '../rom.js';

/* ---- hand-made breakables and rows: every value invented ---- */

const vars = (first: number, row: number): SpawnVariables => [first, 0, 0, row, 0, 0, 0];
const breakable = (flags: number, variables: SpawnVariables, actor = BREAKABLE_ACTOR): SpawnEntry => ({ flags, actor, position: [1, 2, 3], variables, address: 0 });

const CORNELL = 2;
const NORMAL = 0x20;
const HARD = 0x40;

/* the save's event flag bytes, all clear but those given */
const EVENT_FLAG_BYTES = 0x80;

function stateWith(saveFlags: number, eventFlags: number[] = new Array<number>(EVENT_FLAG_BYTES).fill(0)): GameState {
    return {
        phase: 'in_stage',
        provenance: { source: 'ram', asOf: 0 },
        locationId: 'villa',
        position: null,
        objectives: {},
        flags: {},
        counters: { character: CORNELL },
        flagSets: { [EVENT_FLAGS_SET]: eventFlags, [SAVE_FLAGS_SET]: [saveFlags] },
    };
}

/* the event flag bytes with flag f set */
function withFlag(flag: number): number[] {
    const bytes = new Array<number>(EVENT_FLAG_BYTES).fill(0);
    bytes[flag >> 3] = 0x80 >> (flag & 7);
    return bytes;
}

const KEY_KIND = 0x29;
const JEWEL_KIND = 0x02;
const UNKNOWN_KIND = 0x7e;

describe("Legacy of Darkness's breakables as pins", () => {
    it.each([
        { what: 'a key', row: { kind: KEY_KIND, flag: 0x123 }, label: 'Clocktower Key D', category: PIN_CATEGORIES.keys },
        { what: 'a red jewel', row: { kind: JEWEL_KIND, flag: 0x124 }, label: 'Red jewel(S)', category: PIN_CATEGORIES.items },
    ])('names $what by its kind', ({ row, label, category }) => {
        const pin = dropPin(breakable(0, vars(0, 1)), row, 'drop-28-29');
        expect([pin.label, pin.category, pin.world]).toEqual([label, category, [1, 2, 3]]);
        expect(pin.context).toContain('In a candle, crate or lamp');
    });

    it('refuses a kind the table lacks: every US row drops a named one', () => {
        expect(() => dropPin(breakable(0, vars(0, 1)), { kind: UNKNOWN_KIND, flag: 1 }, 'x')).toThrow(/drops kind 0x7e, which no pickup names/);
    });

    it("is taken once its row's flag is set", () => {
        const pin = dropPin(breakable(0, vars(0, 1)), { kind: KEY_KIND, flag: 0x28c }, 'x');
        expect(pin.collectedBy).toEqual(eventFlagBit(0x28c));
        expect(pin.collectedBy && evaluate(pin.collectedBy, stateWith(NORMAL, withFlag(0x28c)))).toBe('met');
        expect(pin.collectedBy && evaluate(pin.collectedBy, stateWith(NORMAL))).toBe('unmet');
    });

    it('with flag 0, is never taken and says it drops again', () => {
        const pin = dropPin(breakable(0, vars(0, 1)), { kind: JEWEL_KIND, flag: 0 }, 'x');
        expect(pin.collectedBy).toBeUndefined();
        expect(pin.context).toContain('drops again each time');
    });

    it.each([
        { what: 'no gate', flags: 0x0000, first: 0, state: stateWith(HARD), hidden: undefined },
        { what: 'a Normal breakable on Normal', flags: 0x0200, first: 0, state: stateWith(NORMAL), hidden: 'unmet' },
        { what: 'a Normal breakable on Hard', flags: 0x0200, first: 0, state: stateWith(HARD), hidden: 'met' },
        { what: 'gone once flagged with first variable 0: no flag, never hidden', flags: 0x0080, first: 0, state: stateWith(NORMAL, withFlag(0)), hidden: undefined },
        { what: 'gone once flagged, the flag unset', flags: 0x0080, first: 0x17d, state: stateWith(NORMAL), hidden: 'unmet' },
        { what: 'gone once flagged, the flag set', flags: 0x0080, first: 0x17d, state: stateWith(NORMAL, withFlag(0x17d)), hidden: 'met' },
        { what: "gone once flagged by the row's own flag: taken, not hidden", flags: 0x0080, first: 0x28d, state: stateWith(NORMAL, withFlag(0x28d)), hidden: undefined },
        { what: 'gone once flagged on Hard, Easy only', flags: 0x0180, first: 0x17d, state: stateWith(HARD), hidden: 'met' },
    ])('$what: hidden $hidden', ({ flags, first, state, hidden }) => {
        const pin = dropPin(breakable(flags, vars(first, 1)), { kind: KEY_KIND, flag: 0x28d }, 'x');
        expect(pin.hiddenWhen && evaluate(pin.hiddenWhen, state)).toBe(hidden);
    });

    it("pins only breakables whose row drops something, each by its fourth variable's row, by its place in the list", () => {
        /* rows differ from places, so reading a place's row instead would pin Key D at place 1 */
        const rows: DropRow[] = [
            { kind: 0, flag: 0 },
            { kind: KEY_KIND, flag: 0x28c },
            { kind: JEWEL_KIND, flag: 0x28d },
        ];
        const rowOf = (i: number) => {
            const row = rows[i];
            if (!row) throw new Error(`no row ${i}`);
            return row;
        };
        const entries = [breakable(0, vars(0, 2)), breakable(0, vars(0, 0)), breakable(0, vars(0, 1), 0x27)];
        expect(dropPins(entries, rowOf, 0x28).map(p => [p.id, p.label])).toEqual([['drop-28-0', 'Red jewel(S)']]);
    });

    it('refuses another actor, and a row that drops nothing', () => {
        expect(() => dropPin(breakable(0, vars(0, 1), 0x27), { kind: KEY_KIND, flag: 1 }, 'x')).toThrow(/actor 0x27\) is no breakable/);
        expect(() => dropPin(breakable(0, vars(0, 1)), { kind: 0, flag: 1 }, 'x')).toThrow(/drops nothing/);
    });
});

/* ---- against the player's own ROM and the TAS replay's snapshots, when given (map.test.ts) ---- */

const ROM_PATH = process.env.CVLOD_ROM;
const SNAPSHOTS = process.env.CVLOD_SNAPSHOTS;
const romFile = (bytes: Uint8Array) => ({ name: 'cvlod.z64', size: bytes.length, read: (offset: number, length: number) => bytes.subarray(offset, offset + length) });

/* the US ROM's breakables (2026-12-08): a new count means a reading to check */
const BREAKABLES = 594;
const DROPPING = 576;
const DROPPING_WITHOUT_FLAG = 2;
/* rows of a row's shape past the last a map's breakables name (drops.ts), across the maps */
const SPARE_ROWS = 3;
/* breakables with 0x80 whose own flag isn't their row's: hidden once it is set; all name Castle Keep's room event (drops.ts) */
const GONE_BY_OWN_FLAG = 6;
const GONE_BY_FLAG = 0x17d;
/* the spawn gate's flags that set or clear an entry's first-variable flag as it spawns (0x8014233C, 0x8014236C) */
const SETS_FLAG = 0x10;
const CLEARS_FLAG = 0x40;

/* the TAS's (and the live run's) items from breakables: map, entry, kind, the row's flag; the frame the count rose, and one with the flag set */
const DROPS = [
    { map: 0x28, entry: 29, item: 'clocktower-key-d', flag: 0x28c, taken: '105493', flagged: '106329' },
    { map: 0x29, entry: 85, item: 'clocktower-key-e', flag: 0x28d, taken: '107145', flagged: '107826' },
] as const;
/* the live run's Deck Key set flag 0x27C on Foggy Lake (README): the one breakable whose row names it */
const DECK_KEY = { map: 0x10, entry: 125, item: 'deck-key', flag: 0x27c };

/*
 * The breakable's code as the replay's RAM holds it, decoded (no instruction word committed): its
 * init's read of the map's row table and the fourth variable, and its break's flag and kind tests.
 */
const DROP_CODE: ReadonlyArray<readonly [number, string, number, string]> = [
    [0x80142330, 'andi', 0x10, "the spawn gate: an entry's 0x10"],
    [0x8014233c, 'addiu', 0x48c4, 'the flag set (0x800048C4) it calls for one'],
    [0x80142340, 'lhu', 0x12, "on the entry's first variable"],
    [0x80160940, 'lh', 0xab90, 'the map id'],
    [0x80160948, 'lhu', 0x18, "the entry's fourth variable, the row"],
    [0x80160958, 'lw', 0x197c, "the map's row table (0x8019197C), the ROM's MAP_DROP_ROWS"],
    [0x801609cc, 'lhu', 0x2, "the row's kind"],
    [0x80161284, 'lw', 0x4, "at the break, the row's flag"],
    [0x801612c4, 'lhu', 0x2, "at the break, the row's kind (0: nothing)"],
    [0x801613b8, 'lhu', 0x2, 'the kind handed to the interactable it makes'],
];

/* the breakable's init to its break routine's return, and the event flag routines it could call */
const BREAKABLE_CODE = 0x80160928;
const BREAKABLE_CODE_END = 0x80161420;
const FLAG_TEST = 0x800048a0;
const FLAG_SET = 0x800048c4;

describe.runIf(ROM_PATH)('the drop pins on a Legacy of Darkness US ROM', () => {
    const rom = () => readRom(romFile(new Uint8Array(fs.readFileSync(ROM_PATH ?? ''))));

    it('reads a row for every breakable, and pins those that drop something', () => {
        const r = rom();
        const maps = Array.from({ length: MAP_COUNT }, (_, map) => ({ map, entries: readSpawns(r, map) }));
        const breakables = maps.flatMap(({ map, entries }) => entries.filter(e => e.actor === BREAKABLE_ACTOR).map(e => ({ e, row: readDropRow(r, map, e.variables[3]) })));
        const pins = maps.flatMap(({ map, entries }) => dropPins(entries, i => readDropRow(r, map, i), map));
        expect(breakables).toHaveLength(BREAKABLES);
        expect(pins).toHaveLength(DROPPING);
        expect(pins.filter(p => !p.collectedBy)).toHaveLength(DROPPING_WITHOUT_FLAG);
        const goneByOwn = breakables.filter(({ e, row }) => row.kind !== 0 && e.flags & 0x80 && e.variables[0] !== 0 && e.variables[0] !== row.flag);
        expect(goneByOwn.map(({ e }) => e.variables[0])).toEqual(new Array<number>(GONE_BY_OWN_FLAG).fill(GONE_BY_FLAG));
        /* no breakable has its flag set or cleared by the gate as it spawns */
        expect(breakables.filter(({ e }) => e.flags & (SETS_FLAG | CLEARS_FLAG))).toEqual([]);
    });

    it("finds each map's rows from row 0 to the last its breakables name, then data no row is shaped as", () => {
        const r = rom();
        let spare = 0;
        for (let map = 0; map < MAP_COUNT; map++) {
            const used = readSpawns(r, map).filter(e => e.actor === BREAKABLE_ACTOR).map(e => e.variables[3]);
            if (used.length === 0) continue;
            let rows = 0;
            for (; ; rows++) {
                try {
                    readDropRow(r, map, rows);
                } catch {
                    break;
                }
            }
            expect(rows, `map ${map}`).toBeGreaterThan(Math.max(...used));
            expect(() => readDropRow(r, map, rows), `map ${map}`).toThrow(/isn't shaped as every US row is/);
            spare += rows - Math.max(...used) - 1;
        }
        expect(spare).toBe(SPARE_ROWS);
    });

    it("finds the TAS's two keys and the live run's Deck Key on their breakables", () => {
        const r = rom();
        for (const d of [...DROPS, DECK_KEY]) {
            const e = readSpawns(r, d.map)[d.entry];
            if (!e) throw new Error(`map ${d.map} has no entry ${d.entry}`);
            expect(e.actor).toBe(BREAKABLE_ACTOR);
            const row = readDropRow(r, d.map, e.variables[3]);
            expect([ITEM_KINDS.get(row.kind), row.flag], `map ${d.map} entry ${d.entry}`).toEqual([d.item, d.flag]);
        }
    });

    it.runIf(SNAPSHOTS)("finds each key's count up from its breakable, the flag set after, and the code that reads the rows", () => {
        const ramAt = (frame: string) => new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin')));
        const stateAt = (frame: string) => cvlodSource.createSession(rdramMemory(ramAt(frame), 'ND4E.0'))?.poll();
        for (const d of DROPS) {
            const taken = stateAt(d.taken);
            expect([taken?.position?.roomId, taken?.counters?.[`${d.item}-count`]], d.taken).toEqual([d.map, 1]);
            const flagged = stateAt(d.flagged);
            expect(flagged && evaluate(eventFlagBit(d.flag), flagged), d.flagged).toBe('met');
        }
        const view = new DataView(ramAt(DROPS[0].taken).buffer);
        for (const [address, op, imm, what] of DROP_CODE) {
            const word = view.getUint32(address & 0x7fffff);
            expect([opName(word), decodeItype(word).imm & 0xffff], what).toEqual([op, imm]);
        }
        /* the breakable's code loads the flag test's address, never the flag set's */
        const loads = Array.from({ length: (BREAKABLE_CODE_END - BREAKABLE_CODE) / 4 }, (_, i) => view.getUint32((BREAKABLE_CODE & 0x7fffff) + 4 * i)).filter(w => opName(w) === 'addiu').map(w => decodeItype(w).imm & 0xffff);
        expect([loads.includes(FLAG_TEST & 0xffff), loads.includes(FLAG_SET & 0xffff)]).toEqual([true, false]);
    });
});

/*
 * The drop poke runs of 2026-12-08 (nothing from them is committed): CVLOD_DROP_POKE_SNAPSHOTS=<the
 * folders of TAS 10360S replayed in BizHawk 2.9.1 from 105000 by `gameslate drive tas --poke-file`,
 * each run's file `verify/castlevania-legacy-of-darkness-drop-<name>.pokes` (its plan in the
 * header), split by the path delimiter, in the order of DROP_POKE_RUNS>. Each held the kind of the
 * row the TAS's Clocktower Key D breakable reads; what it gave instead is read at the seen frame.
 */
const DROP_POKED = process.env.CVLOD_DROP_POKE_SNAPSHOTS;
/* row 1 of map 0x28's drop rows: its kind */
const KEY_D_ROW_KIND = 0x802e430e;
/* before the TAS breaks it, and with the pickup's text box up (BizHawk's screenshot) */
const BEFORE = '105030';
const SEEN = '105510';
/* the row's flag: set as the poked drop is taken, whatever its kind */
const KEY_D_ROW_FLAG = 0x28c;

const DROP_POKE_RUNS = [
    { name: 'art-tower-key-1', kind: 0x2a, label: 'Art Tower Key 1', changed: { 'art-tower-key-1-count': [0, 1] } },
    { name: 'healing-kit', kind: 0x09, label: 'Healing kit', changed: { 'healing-kit-count': [0, 1] } },
    { name: 'red-jewel-l', kind: 0x03, label: 'Red jewel(L)', changed: { jewels: [27, 37] } },
    { name: 'archives-key', kind: 0x1e, label: 'Archives key', changed: { 'archives-key-count': [0, 1] } },
    { name: 'left-tower-key', kind: 0x1f, label: 'Left Tower Key', changed: { 'left-tower-key-count': [0, 1] } },
    { name: 'storeroom-key', kind: 0x20, label: 'Storeroom Key', changed: { 'storeroom-key-count': [0, 1] } },
    { name: 'copper-key', kind: 0x22, label: 'Copper Key', changed: { 'copper-key-count': [0, 1] } },
    { name: 'rose-garden-key', kind: 0x26, label: 'Rose Garden key', changed: { 'rose-garden-key-count': [0, 1] } },
    { name: 'clocktower-key-c', kind: 0x28, label: 'Clocktower Key C', changed: { 'clocktower-key-c-count': [0, 1] } },
    { name: 'wall-key', kind: 0x2d, label: 'Wall Key', changed: { 'wall-key-count': [0, 1] } },
    { name: 'clocktower-key-a', kind: 0x2f, label: 'Clocktower Key A', changed: { 'clocktower-key-a-count': [0, 1] } },
    { name: 'crest-half-b', kind: 0x19, label: 'Crest Half B', changed: { 'crest-half-b-count': [0, 1] } },
    { name: 'rose-brooch', kind: 0x1a, label: 'Rose Brooch', changed: { 'rose-brooch-count': [0, 1] } },
] as const;

const POKE_LINE = /^(\d+):u16@(0x[0-9A-Fa-f]+)=(0x[0-9a-f]+):hold/;
const heldKinds = (name: string) =>
    fs
        .readFileSync(new URL(`../../verify/castlevania-legacy-of-darkness-drop-${name}.pokes`, import.meta.url), 'utf8')
        .split('\n')
        .flatMap(line => {
            const m = POKE_LINE.exec(line);
            return m && Number(m[2]) === KEY_D_ROW_KIND ? [Number(m[3])] : [];
        });

describe('the drop poke runs, as their files plan them', () => {
    it.each(DROP_POKE_RUNS.map(r => [r.name, r] as const))("%s holds its kind on Key D's row, and the pin names the kind as the run's text box did", (_name, r) => {
        expect(heldKinds(r.name)).toEqual([r.kind]);
        expect(dropPin(breakable(0, vars(0, 1)), { kind: r.kind, flag: KEY_D_ROW_FLAG }, 'x').label).toBe(r.label);
    });
});

describe.runIf(DROP_POKED)('the drop poke runs, against their snapshots', () => {
    const folders = (DROP_POKED ?? '').split(path.delimiter);
    const stateAt = (folder: string, frame: string) => {
        const state = cvlodSource.createSession(rdramMemory(new Uint8Array(fs.readFileSync(path.join(folder, frame, 'rdram.bin'))), 'ND4E.0'))?.poll();
        if (!state || state.phase !== 'in_stage' || !state.counters) throw new Error(`${folder} ${frame}: no stage read`);
        return { state, counters: state.counters };
    };

    it('has a folder per run, each poked by its own file', () => {
        expect(folders).toHaveLength(DROP_POKE_RUNS.length);
        DROP_POKE_RUNS.forEach(({ name, kind }, i) => {
            const filed: unknown = JSON.parse(fs.readFileSync(path.join(folders[i] ?? '', 'pokes.json'), 'utf8'));
            expect(filed, name).toMatchObject({ pokes: [{ frame: 105001, type: 'u16', address: '0x802e430e', value: kind, hold: true }] });
        });
    });

    it.each(DROP_POKE_RUNS.map((r, i) => ({ ...r, folder: folders[i] ?? '' })))('$name: the breakable dropped the held kind, not Clocktower Key D', r => {
        const [from, to] = [stateAt(r.folder, BEFORE), stateAt(r.folder, SEEN)];
        const moved = Object.fromEntries(Object.keys(to.counters).filter(k => !['health', 'hour', 'minute'].includes(k) && from.counters[k] !== to.counters[k]).map(k => [k, [from.counters[k], to.counters[k]]]));
        expect(moved).toEqual(r.changed);
        expect([evaluate(eventFlagBit(KEY_D_ROW_FLAG), from.state), evaluate(eventFlagBit(KEY_D_ROW_FLAG), to.state)]).toEqual(['unmet', 'met']);
    });
});
