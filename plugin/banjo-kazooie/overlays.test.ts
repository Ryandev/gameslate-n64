import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { SYMBOLS as S } from './addresses.js';
import { overlayReader } from './overlays.js';

/*
 * Hand-made ROMs with a CC overlay where the US 1.0 ROM keeps it: the layout (two packed streams
 * back to back from boot_CC_rzip_ROM_START) is the game's, every byte in them made up.
 */
const START = S.boot_CC_rzip_ROM_START;
const END = S.boot_CC_rzip_ROM_END;
const CODE = Uint8Array.from({ length: 600 }, (_, i) => (i * 167 + 13) & 0xff);

const packed = (bytes: Uint8Array, size = bytes.length, magic = 0x1172) => {
    const header = new Uint8Array(6);
    new DataView(header.buffer).setUint16(0, magic);
    new DataView(header.buffer).setUint32(2, size);
    return [...header, ...deflateRawSync(bytes)];
};
const dataOf = (floats: number[], bytes: number[] = []) => {
    const data = new Uint8Array(floats.length * 4 + bytes.length);
    floats.forEach((f, i) => new DataView(data.buffer).setFloat32(i * 4, f));
    data.set(bytes, floats.length * 4);
    return data;
};
const romWith = (overlay: number[], length: number = END) => {
    const rom = new Uint8Array(length);
    rom.set(overlay.slice(0, length - START), START);
    return rom;
};
const DATA = dataOf([1.5, -2, 300], [0x1b]);
const ROM = romWith([...packed(CODE), ...packed(DATA)]);

describe("Banjo-Kazooie's overlays", () => {
    it("reads an overlay's data by address, from its data's start, past the code's stream", () => {
        const r = overlayReader(ROM);
        expect([0, 4, 8].map(d => r.readF32('CC', S.CC_dataStart + d))).toEqual([1.5, -2, 300]);
        expect(r.readU8('CC', S.CC_dataStart + 12)).toBe(0x1b);
    });

    it("reads an f64 in an overlay's data", () => {
        const rom = romWith([...packed(CODE), ...packed(dataOf([], [0x40, 0x23, 0, 0, 0, 0, 0, 0]))]);
        expect(overlayReader(rom).readF64('CC', S.CC_dataStart)).toBe(9.5);
    });

    /* Mumbo's Mountain's overlay, the one whose code is read, with made-up code */
    it("reads an instruction word from an overlay's code, by its distance from the code's start", () => {
        const code = new Uint8Array(16);
        new DataView(code.buffer).setUint32(8, 0x24af0007);
        const rom = new Uint8Array(S.boot_MM_rzip_ROM_END);
        rom.set([...packed(code), ...packed(DATA)], S.boot_MM_rzip_ROM_START);
        const r = overlayReader(rom);
        expect(r.readCodeWord('MM', S.spawnJiggy + 8)).toBe(0x24af0007);
        expect(() => r.readCodeWord('MM', S.spawnJiggy + 16)).toThrow(/is outside the MM overlay's code/);
        expect(() => r.readCodeWord('MM', S.spawnJiggy + 2)).toThrow(/isn't an instruction's address/);
    });

    it("refuses to read code of an overlay whose code start isn't known", () => {
        expect(() => overlayReader(ROM).readCodeWord('CC', S.CC_dataStart)).toThrow(/no code start is known for the CC overlay/);
    });

    it.each([
        ['before its data', S.CC_dataStart - 4],
        ['past its data', S.CC_dataStart + 12],
    ])('refuses an address %s', (_, address) => {
        expect(() => overlayReader(ROM).readF32('CC', address)).toThrow(/is outside the CC overlay's data/);
    });

    it.each([
        ["the code's magic", romWith([...packed(CODE, CODE.length, 0x1173), ...packed(DATA)]), /the CC overlay's code doesn't start with the compression magic/],
        ["the data's size", romWith([...packed(CODE), ...packed(DATA, DATA.length + 1)]), /the CC overlay's data unpacks to 13 bytes, its header says 14/],
        ['a ROM that ends before the overlay', romWith([...packed(CODE), ...packed(DATA)], END - 1), /the CC overlay ends at \d+, past the ROM/],
    ])('checks %s', (_, rom, error) => {
        expect(() => overlayReader(rom).readU8('CC', S.CC_dataStart)).toThrow(error);
    });
});
