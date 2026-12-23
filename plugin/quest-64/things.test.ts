import fs from 'node:fs';
import { evaluate, worldToMapPoint } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { console64 } from '../fake-console.js';
import { OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { CHESTS_OPENED, chestFlag, foundFlags, SPIRITS_TAKEN, spiritFlag } from './found.js';
import { COLOURS, mapToLocation } from './map.js';
import { Q64_MAPS } from './maps.js';
import { q64Pack } from './pack.js';
import { MODE, q64Source } from './source.js';
import {
    CHEST_COUNT,
    CHEST_LOADS,
    CHEST_TABLE_VRAM,
    NO_THINGS,
    readMapThings,
    SPIRIT_COUNT,
    SPIRIT_LOADS,
    SPIRIT_TABLE_VRAM,
    type SubmapThings,
} from './things.js';
import { MAP_TABLE_VRAM, readMapSubmaps, romOf, type Submap } from './walls.js';
import { readRom, type Rom } from '../rom.js';

const file = (bytes: Uint8Array) => ({ name: 'q64.z64', size: bytes.length, read: (offset: number, length: number) => bytes.subarray(offset, offset + length) });

/* ---------- hand-made bytes ---------- */

const FILE_ROM = 0x60000;
const FILE_BYTES = 0x1000;
const LOAD = 0x80200000;
const MAP = 13;
const MAP_ROW = romOf(MAP_TABLE_VRAM) + MAP * SIZES.MapData;
/* where the hand-made file keeps each list */
const AT = { chestLists: 0x100, chests: 0x200, spirits: 0x300, people: 0x400, persons: 0x500 };

/** A ROM whose map 13 has two submaps, the second holding one of each thing. */
function syntheticRom(): Rom {
    const bytes = new Uint8Array(0x80000);
    const v = new DataView(bytes.buffer);
    v.setUint32(0, 0x80371240);
    bytes.set([...'NETE'].map(c => c.charCodeAt(0)), 0x3b);
    const mapLoads = [
        { vram: 0x8000bd48, word: 0x3c0f8005 },
        { vram: 0x8000bd58, word: 0x25ef4f10 },
    ];
    for (const { vram, word } of [...mapLoads, ...CHEST_LOADS, ...SPIRIT_LOADS]) v.setUint32(romOf(vram), word);
    v.setUint32(MAP_ROW + O['MapData.rom_start'], FILE_ROM);
    v.setUint32(MAP_ROW + O['MapData.rom_end'], FILE_ROM + FILE_BYTES);
    v.setUint32(MAP_ROW + O['MapData.map_ram_ptr'], LOAD);
    v.setUint32(MAP_ROW + O['MapData.unk38'], LOAD + AT.people);
    v.setInt32(MAP_ROW + O['MapData.num_submaps'], 2);
    const f = (at: number) => FILE_ROM + at;

    /* the second row of the chest table: submap 0 has none, submap 1 has one */
    v.setInt32(romOf(CHEST_TABLE_VRAM) + 8, MAP);
    v.setUint32(romOf(CHEST_TABLE_VRAM) + 12, LOAD + AT.chestLists);
    v.setUint16(f(AT.chestLists) + 8, 1);
    v.setUint32(f(AT.chestLists) + 12, LOAD + AT.chests);
    v.setFloat32(f(AT.chests), 5);
    v.setFloat32(f(AT.chests) + 4, -6);
    v.setUint8(f(AT.chests) + 0x20, 87);

    /* the third row of the spirit table; a row of the same map's other submap comes first */
    const spiritRow = romOf(SPIRIT_TABLE_VRAM) + 24;
    v.setUint16(spiritRow - 12, MAP);
    v.setUint16(spiritRow, MAP);
    v.setUint16(spiritRow + 2, 1);
    v.setUint16(spiritRow + 4, 1);
    v.setUint32(spiritRow + 8, LOAD + AT.spirits);
    v.setFloat32(f(AT.spirits), 7);
    v.setFloat32(f(AT.spirits) + 4, 8);
    v.setUint8(f(AT.spirits) + 8, 9);

    /* one person of each kind in submap 1, and one who rests Brian in submap 0 */
    const people = [
        { submap: 1, does: 1, x: 1 },
        { submap: 1, does: 2, x: 2 },
        { submap: 1, does: 5, x: 5 },
        { submap: 1, does: 6, x: 6 },
        { submap: 0, does: 6, x: 60 },
    ];
    v.setUint16(f(AT.people), people.length);
    v.setUint32(f(AT.people) + 4, LOAD + AT.persons);
    people.forEach((p, k) => {
        const o = f(AT.persons) + k * 0x2c;
        v.setUint16(o, p.submap);
        v.setUint16(o + 2, p.does);
        v.setFloat32(o + 0x1c, p.x);
        v.setFloat32(o + 0x20, -p.x);
    });
    return readRom(file(bytes));
}

describe('what a Quest 64 map holds (things.ts)', () => {
    it("reads each submap's chests, spirits, and the people who rest Brian or give him something", () => {
        expect(readMapThings(syntheticRom(), MAP, 'Monastery')).toEqual([
            { ...NO_THINGS, inns: [{ x: 60, z: -60 }] },
            /* a spirit's z is stored negated */
            { chests: [{ number: 87, x: 5, z: -6 }], spirits: [{ number: 9, x: 7, z: -8 }], inns: [{ x: 6, z: -6 }], givers: [{ x: 2, z: -2 }] },
        ]);
    });

    it('finds nothing in a map neither table lists, with nobody in it', () => {
        const rom = syntheticRom();
        rom.view.setInt32(romOf(CHEST_TABLE_VRAM) + 8, 14);
        rom.view.setUint16(romOf(SPIRIT_TABLE_VRAM) + 24, 14);
        rom.view.setUint32(MAP_ROW + O['MapData.unk38'], 0);
        expect(readMapThings(rom, MAP, 'Monastery')).toEqual([NO_THINGS, NO_THINGS]);
    });

    it('refuses a ROM whose code loads either table from elsewhere, and a number the game has none of', () => {
        const without = (vram: number) => {
            const rom = syntheticRom();
            rom.view.setUint32(romOf(vram), 0);
            return () => readMapThings(rom, MAP, 'Monastery');
        };
        for (const { vram } of CHEST_LOADS) expect(without(vram)).toThrow(/chest table isn't at/);
        for (const { vram } of SPIRIT_LOADS) expect(without(vram)).toThrow(/spirit table isn't at/);
        const rom = syntheticRom();
        rom.view.setUint8(FILE_ROM + AT.spirits + 8, SPIRIT_COUNT);
        expect(() => readMapThings(rom, MAP, 'Monastery')).toThrow(/spirit number 98: there are 98/);
    });
});

/* ---------- the save ---------- */

describe('the chests opened and spirits taken (found.ts)', () => {
    const zeros = (n: number) => Array.from({ length: n }, () => 0);

    it('Q64MAP-02: reads each by its own bit, and no other', () => {
        for (const n of [0, 7, 8, 87]) {
            const bytes = zeros(CHESTS_OPENED.bytes);
            bytes[n >> 3] = 1 << (n & 7);
            const set = Object.entries(foundFlags(bytes, zeros(SPIRITS_TAKEN.bytes))).filter(([, on]) => on);
            expect(set).toEqual([[chestFlag(n), true]]);
        }
        const spirits = zeros(SPIRITS_TAKEN.bytes);
        spirits[12] = 0b10;
        expect(Object.entries(foundFlags(zeros(CHESTS_OPENED.bytes), spirits)).filter(([, on]) => on)).toEqual([[spiritFlag(97), true]]);
        expect(Object.keys(foundFlags(zeros(CHESTS_OPENED.bytes), spirits))).toHaveLength(CHEST_COUNT + SPIRIT_COUNT);
    });

    const playing = () => {
        const c = console64('NETE.0');
        c.write(S.gGameMode, 2, MODE.GAMEPLAY);
        return c;
    };

    it('Q64MAP-02: reads both from the console, and gives no state when either read fails', () => {
        const c = playing();
        c.write(CHESTS_OPENED.address, 1, 0b10);
        c.write(SPIRITS_TAKEN.address + 1, 1, 0b1);
        const flags = q64Source.createSession(c.memory)?.poll()?.flags ?? {};
        expect(Object.keys(flags).filter(k => /^(chest|spirit)_/.test(k) && flags[k])).toEqual([chestFlag(1), spiritFlag(8)]);
        for (const { address } of [CHESTS_OPENED, SPIRITS_TAKEN]) {
            const memory = { ...c.memory, read: (a: bigint, n: number) => (a === BigInt(address) ? null : c.memory.read(a, n)) };
            expect(q64Source.createSession(memory)?.poll()).toBeNull();
        }
    });

    it('Q64MAP-02: tracks neither at the title', () => {
        const c = console64('NETE.0');
        c.write(S.gGameMode, 2, MODE.TITLE);
        expect(q64Source.createSession(c.memory)?.poll()?.flags).toEqual({});
    });
});

/* ---------- the pins ---------- */

const ROOM: Submap = { walls: [[[60, -40], [60, 40], [-60, 40], [-60, -40], [60, -40]]], doors: [] };

describe('the pins of a Quest 64 map (map.ts)', () => {
    const things: SubmapThings = { chests: [{ number: 3, x: 1, z: 2 }], spirits: [{ number: 4, x: 3, z: 4 }], inns: [{ x: 5, z: 6 }], givers: [{ x: 7, z: 8 }] };
    const pins = (mapToLocation({ id: 'monastery', map: MAP, name: 'Monastery' }, [ROOM], [things]).location.map?.layers[0]?.landmarks ?? []).filter(l => l.kind !== 'calibration');

    it('Q64MAP-01, Q64MAP-03: pins spirits, chests, inns and givers where they stand, naming nothing they give', () => {
        expect(pins.map(p => [p.id, p.label, p.world, p.category])).toEqual([
            ['spirit-4', 'Spirit', [3, 0, 4], 'spirits'],
            ['chest-3', 'Chest', [1, 0, 2], 'chests'],
            ['inn-1', 'Rest and save', [5, 0, 6], 'inns'],
            ['giver-1', 'Someone with a gift', [7, 0, 8], 'givers'],
        ]);
        expect(q64Pack.catalogue.pinCategories?.map(c => c.id)).toEqual(['spirits', 'chests', 'inns', 'givers']);
    });

    it('Q64MAP-02: ticks a spirit and a chest by their own flags, unknown while the save is unread', () => {
        const state = { phase: 'in_stage' as const, provenance: { source: 'ram' as const, asOf: 0 }, locationId: 'monastery', position: null, inventory: [], objectives: {}, counters: {} };
        const reads = (flags: Record<string, boolean>) => pins.flatMap(p => (p.collectedBy ? [evaluate(p.collectedBy, { ...state, flags })] : []));
        expect(reads({ spirit_4: true, chest_3: false })).toEqual(['met', 'unmet']);
        expect(reads({ spirit_4: false, chest_3: true })).toEqual(['unmet', 'met']);
        expect(reads({})).toEqual(['unknown', 'unknown']);
    });
});

/* ---------- the player's ROM ---------- */

/* Against the player's own US ROM, when given: Q64_ROM=<.z64>. Positions are read from it here. */
const ROM_PATH = process.env.Q64_ROM;
/* gSaveSpawnLocationTbl: 17 places a save starts from (33D0.h), u16 map and submap first */
const SAVE_SPOTS = { vram: 0x80054048, rows: 17, bytes: 16 };

/*
 * How near Brian must come to take a spirit: 0x800123FC compares the squared distance with 400.
 * Chests, tables and counters are cut out of the drawn floor, so a pin on one is placed when
 * there is floor this near it. (A chest opens from its own spot, nearer still: 0x80011F98, 300.)
 */
const REACH = 20;
const REACH_STEPS = [0, 5, 10, 15, REACH];
const DIRECTIONS = 32;

/** Whether a drawn point is on the floor (evenodd over the floor path's loops). */
function onFloor(path: string, u: number, v: number): boolean {
    let inside = false;
    for (const loop of path.split('Z').filter(Boolean)) {
        const pts = loop.slice(1).split('L').map(p => p.split(' ').map(Number));
        pts.forEach(([x1 = NaN, y1 = NaN], i) => {
            const [x2 = NaN, y2 = NaN] = pts.at(i - 1) ?? [];
            if (y1 > v !== y2 > v && u < ((x2 - x1) * (v - y1)) / (y2 - y1) + x1) inside = !inside;
        });
    }
    return inside;
}

describe.runIf(ROM_PATH)('what a US ROM holds to find', () => {
    let maps: Array<{ map: number; id: string; name: string; submaps: Submap[]; things: SubmapThings[] }> = [];
    let rom: Rom | undefined;
    beforeAll(() => {
        const r = readRom(file(new Uint8Array(fs.readFileSync(ROM_PATH ?? ''))));
        rom = r;
        maps = [...Q64_MAPS].map(([map, [id, name]]) => ({ map, id, name, submaps: readMapSubmaps(r, map, name), things: readMapThings(r, map, name) }));
    });
    const numbers = (of: (t: SubmapThings) => Array<{ number: number }>) => maps.flatMap(m => m.things.flatMap(t => of(t).map(x => x.number))).sort((a, b) => a - b);

    /* a table misread, a row skipped or a submap out of step leaves a number out or doubles one */
    it('Q64MAP-01: finds every chest and spirit number once', () => {
        expect(numbers(t => t.chests)).toEqual(Array.from({ length: CHEST_COUNT }, (_, i) => i));
        expect(numbers(t => t.spirits)).toEqual(Array.from({ length: SPIRIT_COUNT }, (_, i) => i));
    });

    it('Q64MAP-01: stands every pin on the drawn floor, or on something Brian reaches from it', () => {
        const off: string[] = [];
        let found = 0;
        for (const m of maps) {
            const { drawings, location } = mapToLocation(m, m.submaps, m.things);
            location.map?.layers.forEach((layer, s) => {
                const floor = drawings[s]?.drawing.layers.find(l => l.fill === COLOURS.floor)?.paths[0] ?? '';
                for (const p of layer.landmarks.filter(l => l.kind === 'poi')) {
                    found++;
                    const [x, y, z] = p.world;
                    const near = REACH_STEPS.some(r =>
                        Array.from({ length: DIRECTIONS }, (_, k) => (k * 2 * Math.PI) / DIRECTIONS).some(a => {
                            const { u, v } = worldToMapPoint(layer, { x: x + r * Math.sin(a), y, z: z + r * Math.cos(a), headingDeg: 0 });
                            return onFloor(floor, u, v);
                        }),
                    );
                    if (!near) off.push(`${m.id} area ${s + 1} ${p.id}`);
                }
            });
        }
        expect(off).toEqual([]);
        expect(found).toBeGreaterThan(CHEST_COUNT + SPIRIT_COUNT);
    });

    it('Q64MAP-03: has someone to rest with wherever a save starts from', () => {
        const without: string[] = [];
        for (let i = 0; i < SAVE_SPOTS.rows; i++) {
            const o = romOf(SAVE_SPOTS.vram) + i * SAVE_SPOTS.bytes;
            const map = rom?.view.getUint16(o);
            const submap = rom?.view.getUint16(o + 2) ?? -1;
            const m = maps.find(x => x.map === map);
            if ((m?.things[submap]?.inns.length ?? 0) === 0) without.push(`${m?.id} area ${submap + 1}`);
        }
        /* one save starts in a room with nobody to rest with */
        expect(without).toEqual(['houses-brannoch area 21']);
    });
});
