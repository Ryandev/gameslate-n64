import { describe, expect, it } from 'vitest';
import { CORE_END_ROM, CORE_RAM, CORE_ROM, messageAt, MESSAGE_COUNT, MESSAGE_TABLE_ROM, readLevelTables, VEHICLE_TYPE_COUNT } from './level-tables.js';
import { flatLevel, syntheticRom, syntheticTables, type SyntheticTables } from './synthetic-rom.js';
import { readLevel } from './terrain.js';
import { readRom, type Rom } from '../rom.js';

const romOf = (bytes: Uint8Array): Rom => readRom({ name: 'bh.z64', size: bytes.length, read: (offset, length) => bytes.subarray(offset, offset + length) });
/* made-up names: no game text */
const MESSAGES = ['Nothing', 'Buggy', 'Glider'];
const NAMES = Array.from({ length: VEHICLE_TYPE_COUNT }, (_, t) => (t === 0 ? 0 : t % 2 === 1 ? 1 : 2));
const BASE: SyntheticTables = { vehicleNames: NAMES, missions: [0xa8, 0x01, 0x87, 0x87] };

function tablesOf(spec: Partial<SyntheticTables>, messages = MESSAGES) {
    const rom = romOf(syntheticRom([{ ...flatLevel(30, 14), tables: syntheticTables({ ...BASE, ...spec }) }], messages));
    return readLevelTables(rom, readLevel(rom, 1).tablesAt);
}

describe("Body Harvest's level tables", () => {
    it('reads the used vehicle starts, signposts and buildings where the loader puts them', () => {
        const t = tablesOf({
            vehicles: [
                [0, -21, -31, 0, 0, 0],
                [1, -106, 10, 1, 80, 0],
                /* an empty slot between: skipped, the slot numbers kept */
                [3, 100, 24, 2, 1, 4],
                /* flag 0x400: it drives a path from load; other flag bits don't */
                [4, 7, 8, 1, 50, 0, 0x0401],
                [5, 7, 8, 1, 50, 0, 0x7bff],
            ],
            signposts: [
                [0, -36, -41],
                [2, 5, 0],
                [3, 0, -7],
            ],
            buildings: [[254, 1000, 96, -2000]],
        });
        expect(t.vehicleStarts).toEqual([
            { slot: 0, column: -21, row: -31, type: 0, fuelPercent: 0, lockCategory: 0, followsPath: false },
            { slot: 1, column: -106, row: 10, type: 1, fuelPercent: 80, lockCategory: 0, followsPath: false },
            { slot: 3, column: 100, row: 24, type: 2, fuelPercent: 1, lockCategory: 4, followsPath: false },
            { slot: 4, column: 7, row: 8, type: 1, fuelPercent: 50, lockCategory: 0, followsPath: true },
            { slot: 5, column: 7, row: 8, type: 1, fuelPercent: 50, lockCategory: 0, followsPath: false },
        ]);
        expect(t.signposts).toEqual([
            { slot: 0, column: -36, row: -41 },
            { slot: 2, column: 5, row: 0 },
            { slot: 3, column: 0, row: -7 },
        ]);
        expect(t.buildings).toHaveLength(255);
        expect(t.buildings[254]).toEqual({ x: 1000, y: 96, z: -2000 });
        expect(t.vehicleNames.slice(0, 3)).toEqual(['Nothing', 'Buggy', 'Glider']);
        expect(t.missions.slice(0, 4)).toEqual(new Uint8Array([0xa8, 0x01, 0x87, 0x87]));
        expect(t.missions).toHaveLength(0x800);
    });

    it("refuses tables that fail the loader's own checks", () => {
        expect(() => tablesOf({ missions: [0x87] })).toThrow(/doesn't start a mission file/);
        expect(tablesOf({ missions: [0x90, 0x41, 0xb7, 0xb3, 0x84, 0x87] }).missions[0]).toBe(0x90);
        expect(tablesOf({ missions: [0xb0] }).missions[0]).toBe(0xb0);
        expect(() => tablesOf({ vehicleTypeCheck: 0x3038 })).toThrow(/LandVehicles table .* fails the loader's check/);
        expect(() => tablesOf({ packedSizes: [0x30000, 0x1800, 0xa000, 0x100] })).toThrow(/skyBackDropCMAP .* unpacks to 256 bytes, not 512/);
    });

    it('refuses tables that run past the end of the ROM', () => {
        const short = (at: number) => syntheticTables(BASE)(at).subarray(0, -1);
        const rom = romOf(syntheticRom([{ ...flatLevel(30, 14), tables: short }], MESSAGES));
        expect(() => readLevelTables(rom, readLevel(rom, 1).tablesAt)).toThrow(/level tables run past the ROM/);
        const whole = romOf(syntheticRom([{ ...flatLevel(30, 14), tables: syntheticTables(BASE) }], MESSAGES));
        expect(readLevelTables(whole, readLevel(whole, 1).tablesAt).signposts).toEqual([]);
    });

    it('refuses a vehicle type past the table, a high type byte, or a lock category the game has no case for', () => {
        expect(() => tablesOf({ vehicles: [[5, 0, 0, 21, 0, 0]] })).toThrow(/vehicle 5 has type 21/);
        expect(() => tablesOf({ vehicles: [[5, 0, 0, -1, 0, 0]] })).toThrow(/vehicle 5 has type -1/);
        expect(() => tablesOf({ vehicles: [[5, 0, 0, 0x101, 0, 0]] })).toThrow(/vehicle 5 has type 257/);
        expect(() => tablesOf({ vehicles: [[5, 0, 0, 1, 0, 18]] })).toThrow(/lock category 18/);
        expect(() => tablesOf({ vehicles: [[5, 0, 0, 1, 0, -1]] })).toThrow(/lock category -1/);
        expect(tablesOf({ vehicles: [[5, 0, 0, 1, 0, 0]] }).vehicleStarts.at(-1)?.lockCategory).toBe(0);
        expect(tablesOf({ vehicles: [[5, 0, 0, 1, 0, 17]] }).vehicleStarts.at(-1)?.lockCategory).toBe(17);
    });

    it("refuses a vehicle name past the message table or pointing outside the core", () => {
        expect(() => tablesOf({ vehicleNames: [...NAMES.slice(0, 20), MESSAGE_COUNT] })).toThrow(/message 242 is past/);
        expect(() => tablesOf({ vehicleNames: [...NAMES.slice(0, 20), -1] })).toThrow(/message -1 is past/);
        const rom = romOf(syntheticRom([flatLevel(30, 14)], MESSAGES));
        expect(messageAt(rom, 2)).toBe('Glider');
        /* entry 3 was never written: a null pointer */
        expect(() => messageAt(rom, 3)).toThrow(/message 3 points at 0x0, outside the core/);
    });

    it('refuses a name pointer past the core, or a name with no terminator in 64 bytes or in the core', () => {
        const bytes = syntheticRom([flatLevel(30, 14)], [...MESSAGES, 'L'.repeat(64), 'L'.repeat(65), 'repointed', 'repointed', 'repointed', '', 'Tab\there', '~ !']);
        const view = new DataView(bytes.buffer);
        const point = (index: number, rom: number) => view.setUint32(MESSAGE_TABLE_ROM + index * 8 + 4, rom - CORE_ROM + CORE_RAM);
        /* entry 5 runs right up to the core's end, its terminator the first byte past it */
        point(5, CORE_END_ROM - 4);
        bytes.set([0x41, 0x42, 0x43, 0x44, 0], CORE_END_ROM - 4);
        point(6, CORE_END_ROM - 8);
        bytes.set([0x45, 0x46, 0], CORE_END_ROM - 8);
        point(7, CORE_END_ROM);
        const rom = romOf(bytes);
        expect(messageAt(rom, 3)).toBe('L'.repeat(64));
        expect(() => messageAt(rom, 4)).toThrow(/message 4 isn't a string of at most 64 bytes/);
        expect(() => messageAt(rom, 5)).toThrow(/message 5 isn't a string .* ending in the core/);
        expect(messageAt(rom, 6)).toBe('EF');
        expect(() => messageAt(rom, 7)).toThrow(/message 7 points at 0x[0-9a-f]+, outside the core/);
        expect(() => messageAt(rom, 8)).toThrow(/message 8 is empty/);
        expect(() => messageAt(rom, 9)).toThrow(/message 9 isn't printable text/);
        /* the printable range's two ends */
        expect(messageAt(rom, 10)).toBe('~ !');
    });
});
