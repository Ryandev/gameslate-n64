import fs from 'node:fs';
import path from 'node:path';
import { evaluate, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { ADDRESSES as A, PLAYER_MODEL } from './addresses.js';
import { exitLabel, exitPin, exitPins, LOADING_ZONE_ACTOR, readZoneRow, type ZoneRow } from './exits.js';
import { EVENT_FLAGS_SET, SAVE_FLAGS_SET } from './pins.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { SCENES, STAGES } from './places.js';
import { MAP_COUNT, OVERLAY_VRAM, readNiFile, readSpawns, type SpawnEntry, type SpawnVariables } from './rooms.js';
import { decodeItype, opName } from '../mips.js';
import { readRom } from '../rom.js';

/* ---- hand-made loading zones and rows: every value invented ---- */

const vars = (first: number, row: number): SpawnVariables => [first, 0, 0, row, 0, 0, 0];
const zone = (flags: number, variables: SpawnVariables, actor = LOADING_ZONE_ACTOR): SpawnEntry => ({ flags, actor, position: [1, 2, 3], variables, address: 0 });
const row = (destination: number): ZoneRow => ({ destination, low: [-10, 5, 100], high: [30, 45, 140] });

const CORNELL = 2;
const HENRY = 3;
const NORMAL = 0x20;
const CORNELL_ONLY = 0x2000;
/* the spawn gate's flags (pins.ts) */
const AFTER_FLAG = 0x20;
const ROOM_CODE_DECIDES = 0x08;

function stateAs(character: number): GameState {
    return {
        phase: 'in_stage',
        provenance: { source: 'ram', asOf: 0 },
        locationId: 'villa',
        position: null,
        objectives: {},
        flags: {},
        counters: { character },
        flagSets: { [EVENT_FLAGS_SET]: [], [SAVE_FLAGS_SET]: [NORMAL] },
    };
}

describe("Legacy of Darkness's exit pins", () => {
    it.each([
        { what: 'a named stage', from: 0x02, to: 0x03, label: 'To Villa' },
        { what: 'another room of a named stage', from: 0x03, to: 0x04, label: 'To Villa' },
        { what: 'the same map', from: 0x2a, to: 0x2a, label: 'To elsewhere in The Outer Wall' },
        { what: 'a map not named', from: 0x07, to: 0x13, label: 'To map 0x13 (not named yet)' },
    ])('labels a way to $what by where it leads: $label', ({ from, to, label }) => {
        expect(exitLabel(from, to)).toBe(label);
    });

    it("pins a zone at the middle of its box's floor, as an exit, saying the map it leads to", () => {
        expect(exitPin(zone(0, vars(0, 1)), row(0x10), 0x11, 'exit-11-4')).toEqual({
            id: 'exit-11-4',
            label: 'To Foggy Lake',
            world: [10, 5, 120],
            kind: 'exit',
            category: PIN_CATEGORIES.exits,
            context: 'Leads to map 0x10.',
        });
    });

    it("hides a character's own way out from the others", () => {
        const pin = exitPin(zone(CORNELL_ONLY, vars(0, 0)), row(0x2a), 0x1a, 'x');
        if (!pin.hiddenWhen) throw new Error('a gated zone is hidden for someone');
        expect([evaluate(pin.hiddenWhen, stateAs(CORNELL)), evaluate(pin.hiddenWhen, stateAs(HENRY))]).toEqual(['unmet', 'met']);
    });

    it("says when the room's own code decides whether the zone appears", () => {
        expect(exitPin(zone(ROOM_CODE_DECIDES, vars(0, 0)), row(0x03), 0x02, 'x').context).toBe('Leads to map 0x3. The room decides when it appears.');
    });

    it('refuses another actor', () => {
        expect(() => exitPin(zone(0, vars(0, 0), 0x27), row(0), 0, 'x')).toThrow(/actor 0x27\) is no loading zone/);
    });

    it('pins each row once under each gate, skipping other actors', () => {
        const rows = [row(0x2a), row(0x19)];
        const rowOf = (i: number) => {
            const r = rows[i];
            if (!r) throw new Error(`no row ${i}`);
            return r;
        };
        const entries = [
            zone(0, vars(0, 0)),
            zone(0, vars(0, 1)),
            zone(0, vars(0, 0)),
            zone(CORNELL_ONLY, vars(0, 0)),
            zone(0, vars(0, 1), 0x1d9),
            /* shown only once flag 0x40, or 0x41, is set: the same row and flags, gated by another flag, so a pin each */
            zone(AFTER_FLAG, vars(0x40, 0)),
            zone(AFTER_FLAG, vars(0x41, 0)),
            zone(AFTER_FLAG, vars(0x40, 0)),
        ];
        expect(exitPins(entries, rowOf, 0x2a).map(p => [p.id, p.label])).toEqual([
            ['exit-2a-0', 'To elsewhere in The Outer Wall'],
            ['exit-2a-1', 'To map 0x19 (not named yet)'],
            ['exit-2a-3', 'To elsewhere in The Outer Wall'],
            ['exit-2a-5', 'To elsewhere in The Outer Wall'],
            ['exit-2a-6', 'To elsewhere in The Outer Wall'],
        ]);
    });
});

/* ---- a made-up ROM laid out at the US ROM's table addresses (rooms.ts, exits.ts); every value invented ---- */

const OVERLAYS = 0xb39e8;
const OVERLAY_VRAMS = 0xb3858;
const MAP_DATA = 0x10d150;
const MAP_ZONE_ROWS = 0x110d38;
const OVERLAY_AT = 0x111000;
const ROWS_AT = 0x100;
const ROW_BYTES = 20;

/* map 0's overlay holds two zone rows; row 2 is no row (a destination past the last map) */
function syntheticRom(): Uint8Array {
    const bytes = new Uint8Array(0x112000);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, 0x80371240);
    'ND4E'.split('').forEach((c, i) => view.setUint8(0x3b + i, c.charCodeAt(0)));
    const ovl = 0x200;
    view.setUint32(OVERLAYS, OVERLAY_AT);
    view.setUint32(OVERLAYS + 4, OVERLAY_AT + ovl);
    view.setUint32(OVERLAY_VRAMS, OVERLAY_VRAM);
    view.setUint32(OVERLAY_VRAMS + 4, OVERLAY_VRAM + ovl);
    view.setUint32(MAP_DATA, OVERLAY_VRAM);
    view.setUint32(MAP_ZONE_ROWS, OVERLAY_VRAM + ROWS_AT);
    const rows: Array<[number, number, number[]]> = [
        [1, 0x03, [30, 45, 140, -10, 5, 100]],
        [0, 0x2a, [0, 0, 0, 0, 0, 0]],
        [0, 0x2f, [1, 1, 1, 0, 0, 0]],
    ];
    rows.forEach(([kind, destination, box], i) => {
        const at = OVERLAY_AT + ROWS_AT + i * ROW_BYTES;
        view.setUint16(at, kind);
        view.setUint8(at + 2, destination);
        view.setUint8(at + 3, 4);
        box.forEach((v, k) => view.setInt16(at + 8 + 2 * k, v));
    });
    return bytes;
}
const romFile = (bytes: Uint8Array) => ({ name: 'cvlod.z64', size: bytes.length, read: (offset: number, length: number) => bytes.subarray(offset, offset + length) });

describe('Legacy of Darkness zone rows from a ROM', () => {
    it('reads the destination and the box, low corner then high', () => {
        const rom = readRom(romFile(syntheticRom()));
        expect(readZoneRow(rom, 0, 0)).toEqual({ destination: 0x03, low: [-10, 5, 100], high: [30, 45, 140] });
        expect(readZoneRow(rom, 0, 1)).toEqual({ destination: 0x2a, low: [0, 0, 0], high: [0, 0, 0] });
    });

    const REFUSALS: Array<{ what: string; corrupt: (rom: DataView) => void; index: number; error: RegExp }> = [
        { what: 'a destination past the last map', corrupt: () => undefined, index: 2, error: /zone row 2 \(first half 0x0, to map 0x2f.*isn't shaped/ },
        { what: 'a high corner below the low', corrupt: r => r.setInt16(OVERLAY_AT + ROWS_AT + 8 + 2, 4), index: 0, error: /zone row 0 .*box 30, 4, 140, -10, 5, 100\) isn't shaped/ },
        { what: 'a first half of 2', corrupt: r => r.setUint16(OVERLAY_AT + ROWS_AT, 2), index: 0, error: /first half 0x2/ },
        { what: 'a row outside the overlay', corrupt: () => undefined, index: 30, error: /zone row 30 is .*outside the map's overlay/ },
        { what: 'a map without rows', corrupt: r => r.setUint32(MAP_ZONE_ROWS, 0), index: 0, error: /map 0x0 has a loading zone \(row 0\) but no zone rows/ },
    ];
    it.each(REFUSALS)('refuses $what', ({ corrupt, index, error }) => {
        const bytes = syntheticRom();
        corrupt(new DataView(bytes.buffer));
        expect(() => readZoneRow(readRom(romFile(bytes)), 0, index)).toThrow(error);
    });
});

/* ---- against the player's own ROM and the TAS replay's snapshots, when given (map.test.ts) ---- */

const ROM_PATH = process.env.CVLOD_ROM;
const SNAPSHOTS = process.env.CVLOD_SNAPSHOTS;

/* the US ROM's loading zones (2026-12-08): a new count means a reading to check */
const ZONES = 142;
const EXIT_PINS = 131;

/* the title card: actor 0x219F; its code is NI file 353, loaded at segment 0x0F */
const CARD_ACTOR = 0x219f;
const CARD_FILE = 353;
const SEGMENT_F = 0x0f000000;
const CARD_ROWS = 0x0f000844;
const CARD_ROW_BYTES = 12;
const CARD_NAMES = 0x0f000670;
/* the card's code, decoded (no instruction word committed): its reads of the row and the names */
const CARD_CODE: ReadonlyArray<readonly [number, string, number, string]> = [
    [0x0f000094, 'lhu', 0x18, "the entry's fourth variable, the row"],
    [0x0f0000a0, 'addiu', CARD_ROWS & 0xffff, 'the rows (12 bytes: the index times 3, times 4)'],
    [0x0f000124, 'addiu', CARD_ROWS & 0xffff, 'the rows again, for the message'],
    [0x0f000138, 'lh', 0x2, "the row's message"],
    [0x0f0003b0, 'addiu', CARD_NAMES & 0xffff, 'the name pool the message is taken from'],
];
/* the card maps the TAS saw (addresses.ts `map`): each card named its stage as the row does */
const CARDS_SEEN = [0x00, 0x02, 0x03, 0x10, 0x14, 0x17, 0x1b, 0x1d, 0x1e, 0x21, 0x23, 0x25, 0x27, 0x2a];
const CARD_MAPS = 23;
const CARD_ENTRIES = 23;

/* a message of the name pool: u16 characters, the ASCII code less 0x20, 0xB700 a space, 0xFFFF the end */
const SPACE = 0xb700;
const END = 0xffff;
const ASCII_OFFSET = 0x20;
function message(file: Uint8Array, pool: number, index: number): string {
    const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
    let at = pool;
    for (let i = 0; i < index; i++) {
        while (view.getUint16(at) !== END) at += 2;
        at += 2;
    }
    let text = '';
    for (let c = view.getUint16(at); c !== END; at += 2, c = view.getUint16(at)) text += c === SPACE ? ' ' : String.fromCharCode(c + ASCII_OFFSET);
    return text;
}

/*
 * Maps without a card whose zones join them to two stages, named from the TAS and the GameShark
 * list instead (places.ts), and the stages the zones reach.
 */
const NAMED_BY_THE_TAS: ReadonlyMap<number, { reaches: string[]; why: string }> = new Map([
    [0x11, { reaches: ['Foggy Lake', 'Forest of Silence'], why: 'walked into from Foggy Lake; the boat leaves for the Forest from 0x12' }],
    [0x12, { reaches: ['Foggy Lake', 'Forest of Silence'], why: 'as 0x11' }],
    [0x28, { reaches: ['Castle Keep', 'Clock Tower'], why: 'walked into from the Clock Tower; 0x29 leads on to Castle Keep' }],
    [0x29, { reaches: ['Castle Keep', 'Clock Tower'], why: 'as 0x28' }],
    [0x2e, { reaches: [], why: 'the final battle: no zone, entered by a scene from Castle Keep' }],
]);
/* maps left unnamed, and the stages their zones reach: several, or none */
const NOT_NAMED: ReadonlyMap<number, string[]> = new Map([
    [0x13, ['Art Tower', 'Castle Center', 'The Outer Wall', 'Tunnel', 'Underground Waterway']],
    [0x16, []],
    [0x18, []],
    [0x19, ['Art Tower', 'Castle Center', 'The Outer Wall', 'Tunnel', 'Underground Waterway']],
    [0x1c, []],
    [0x2b, []],
]);

/* the loading zone's init in the TAS's RAM, decoded: the map id, the row, the table (exits.ts) */
const ZONE_CODE: ReadonlyArray<readonly [number, string, number, string]> = [
    [0x801524c0, 'lh', 0xab90, 'the map id (0x801CAB90)'],
    [0x801524c4, 'lhu', 0x18, "the entry's fourth variable, the row"],
    [0x801524d4, 'lw', 0x0488, "the map's row table (0x80190488), the ROM's MAP_ZONE_ROWS"],
];

/*
 * The TAS's changes of room (a snapshot where `map` has moved on and `currentMap` hasn't) not made
 * by a loading zone, and why. Every other change has the player within ZONE_REACH of a box of the
 * old map that leads to the new one, on a zone the gate spawns for Cornell.
 */
const NOT_BY_A_ZONE: ReadonlyMap<string, string> = new Map([
    ['000157', 'boot to the opening (the game state, not play)'],
    ['000309', 'the opening'],
    ['000434', 'the opening'],
    ['000674', 'the opening'],
    ['000788', 'the opening'],
    ['000965', 'the opening'],
    ['001035', "the opening to Foggy Lake: Cornell's start"],
    ['020080', "Forest of Silence's end: 63 units short of the zone at the gate (actors 0x1DB, 0x1DC), the screen already black: what moved him on isn't known"],
    ['045343', 'the second snapshot of the change at 45315 (which a zone made): no model while the room loads'],
    ['117785', 'Castle Keep to the final battle: no zone in 0x15, a scene'],
    ['127812', 'the final battle to the ending'],
    ['149089', 'the ending to its end card'],
]);
const ZONE_REACH = 1;
/* the TAS's changes of room a zone made (two snapshotted twice, counted once), 2026-12-08 */
const ZONE_CHANGES = 36;

const distanceToBox = (p: readonly number[], r: ZoneRow) => Math.max(...[0, 1, 2].map(k => Math.max(0, (r.low[k] ?? 0) - (p[k] ?? 0), (p[k] ?? 0) - (r.high[k] ?? 0))));

describe.runIf(ROM_PATH)('the exit pins and title cards on a Legacy of Darkness US ROM', () => {
    const rom = () => readRom(romFile(new Uint8Array(fs.readFileSync(ROM_PATH ?? ''))));

    it('reads a row for every loading zone, and pins each row once under each gate', () => {
        const r = rom();
        const maps = Array.from({ length: MAP_COUNT }, (_, map) => ({ map, entries: readSpawns(r, map) }));
        const zones = maps.flatMap(({ map, entries }) => entries.filter(e => e.actor === LOADING_ZONE_ACTOR).map(e => readZoneRow(r, map, e.variables[3])));
        expect(zones).toHaveLength(ZONES);
        expect(maps.flatMap(({ map, entries }) => exitPins(entries, i => readZoneRow(r, map, i), map))).toHaveLength(EXIT_PINS);
    });

    it('leads to no story scene', () => {
        const r = rom();
        const destinations = Array.from({ length: MAP_COUNT }, (_, map) => map).flatMap(map => readSpawns(r, map).filter(e => e.actor === LOADING_ZONE_ACTOR).map(e => readZoneRow(r, map, e.variables[3]).destination));
        expect(destinations.filter(d => SCENES.has(d))).toEqual([]);
    });

    it('names each map without a card by the one stage its zones join it to, through maps without one', () => {
        const r = rom();
        const cardMaps = new Set(Array.from({ length: MAP_COUNT }, (_, map) => map).filter(map => readSpawns(r, map).some(e => e.actor === CARD_ACTOR)));
        const links = new Map<number, Set<number>>();
        const link = (a: number, b: number) => links.set(a, new Set([...(links.get(a) ?? []), b]));
        for (let map = 0; map < MAP_COUNT; map++)
            for (const e of readSpawns(r, map).filter(s => s.actor === LOADING_ZONE_ACTOR)) {
                const to = readZoneRow(r, map, e.variables[3]).destination;
                link(map, to);
                link(to, map);
            }
        /* the card stages a map's zones reach, walking on only through maps without a card */
        const reached = (start: number) => {
            const stages = new Set<string>();
            const seen = new Set([start]);
            const queue = [start];
            for (let m = queue.shift(); m !== undefined; m = queue.shift())
                for (const next of links.get(m) ?? []) {
                    if (seen.has(next)) continue;
                    seen.add(next);
                    const stage = cardMaps.has(next) ? STAGES.get(next) : undefined;
                    if (stage !== undefined) stages.add(stage);
                    else queue.push(next);
                }
            return [...stages].sort();
        };
        const notCards = Array.from({ length: MAP_COUNT }, (_, map) => map).filter(map => !cardMaps.has(map) && !SCENES.has(map));
        expect(notCards.map(map => [map, reached(map)])).toEqual(
            notCards.map(map => {
                const exception = NAMED_BY_THE_TAS.get(map);
                if (exception) return [map, exception.reaches];
                const stage = STAGES.get(map);
                return [map, stage === undefined ? (NOT_NAMED.get(map) ?? ['no entry in NOT_NAMED']) : [stage]];
            }),
        );
    });

    it("names each card map as its card's row does, and the TAS's cards among them", () => {
        const r = rom();
        const file = readNiFile(r, CARD_FILE);
        const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
        for (const [address, op, imm, what] of CARD_CODE) {
            const word = view.getUint32(address - SEGMENT_F);
            expect([opName(word), decodeItype(word).imm & 0xffff], what).toEqual([op, imm]);
        }
        const cards = Array.from({ length: MAP_COUNT }, (_, map) => map).flatMap(map =>
            readSpawns(r, map)
                .filter(s => s.actor === CARD_ACTOR)
                .map((e): [number, string] => [map, message(file, CARD_NAMES - SEGMENT_F, view.getInt16(CARD_ROWS - SEGMENT_F + e.variables[3] * CARD_ROW_BYTES + 2))]),
        );
        expect(cards).toHaveLength(CARD_ENTRIES);
        expect(new Set(cards.map(([map]) => map)).size).toBe(CARD_MAPS);
        expect(cards.map(([map]) => [map, STAGES.get(map)])).toEqual(cards);
        for (const map of CARDS_SEEN) expect(cards.some(([m]) => m === map), `map ${map}`).toBe(true);
    });

    it.runIf(SNAPSHOTS)("finds the zone's code reading the table, and each change of room in the TAS at a zone that leads there", () => {
        const r = rom();
        const ramAt = (frame: string) => new DataView(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin')).buffer);
        const frames = fs
            .readdirSync(SNAPSHOTS ?? '')
            .filter(f => fs.existsSync(path.join(SNAPSHOTS ?? '', f, 'rdram.bin')))
            .sort();
        const code = ramAt(frames[frames.length - 1] ?? '');
        for (const [address, op, imm, what] of ZONE_CODE) {
            const word = code.getUint32(address & 0x7fffff);
            expect([opName(word), decodeItype(word).imm & 0xffff], what).toEqual([op, imm]);
        }
        const cornell = stateAs(CORNELL);
        const notAtAZone: string[] = [];
        const byAZone = new Set<string>();
        let last = '';
        for (const frame of frames) {
            const ram = ramAt(frame);
            const [to, from] = [ram.getUint8(A.map & 0x7fffff), ram.getUint8(A.currentMap & 0x7fffff)];
            /* a change snapshotted twice in a row is one change */
            const change = to === from ? '' : last.endsWith(`/${from}>${to}`) ? last : `${frame}/${from}>${to}`;
            last = change;
            if (to === from) continue;
            const model = ram.getUint32(A.playerModel & 0x7fffff);
            const at = model >>> 23 === 0x100 ? [0, 4, 8].map(k => ram.getFloat32((model & 0x7fffff) + PLAYER_MODEL.position + k)) : null;
            const zones = from >= MAP_COUNT ? [] : readSpawns(r, from).filter(e => e.actor === LOADING_ZONE_ACTOR);
            const leading = zones.flatMap(e => {
                const z = readZoneRow(r, from, e.variables[3]);
                const pin = exitPin(e, z, from, 'x');
                return z.destination === to && !(pin.hiddenWhen && evaluate(pin.hiddenWhen, cornell) === 'met') ? [z] : [];
            });
            if (at && leading.some(z => distanceToBox(at, z) <= ZONE_REACH)) byAZone.add(change);
            else notAtAZone.push(frame);
        }
        expect(notAtAZone).toEqual([...NOT_BY_A_ZONE.keys()]);
        expect(byAZone.size).toBe(ZONE_CHANGES);
    });
});
