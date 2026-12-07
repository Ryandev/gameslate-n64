import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readRom, type Rom } from '../rom.js';
import { CONSTANTS as C } from './addresses.js';
import { readStarHomes, STAR_CALLS } from './star-givers.js';
import { MAIN_SEGMENT_ROM_START, MAIN_SEGMENT_START, readStarCall, type StarCall } from './star-homes.js';

/* hand-made code where the main segment loads; every number in it is made up */
const FN = MAIN_SEGMENT_START + 0x100;
const CALLEE = MAIN_SEGMENT_START + 0x800;
/* low halves 0x7000 and 0xf000: the second is negative, so its lui is one higher */
const RODATA = MAIN_SEGMENT_START + 0x1000;
const RODATA_HIGH = MAIN_SEGMENT_START + 0x9000;
const ROM_BYTES = 0x10000;

const lui = (rt: number, imm: number) => ((0x0f << 26) | (rt << 16) | imm) >>> 0;
const ori = (rt: number, rs: number, imm: number) => ((0x0d << 26) | (rs << 21) | (rt << 16) | imm) >>> 0;
const addiu = (rt: number, rs: number, imm: number) => ((0x09 << 26) | (rs << 21) | (rt << 16) | (imm & 0xffff)) >>> 0;
const mtc1 = (rt: number, fs: number) => ((0x11 << 26) | (0x04 << 21) | (rt << 16) | (fs << 11)) >>> 0;
const lwc1 = (ft: number, offset: number, base: number) => ((0x31 << 26) | (base << 21) | (ft << 16) | (offset & 0xffff)) >>> 0;
const jal = (target: number) => ((0x03 << 26) | ((target >>> 2) & 0x3ffffff)) >>> 0;
const SW_RA = 0xafbf0014;
const NOP = 0;
const AT = 1;
const A2 = 6;
const F12 = 12;
const F14 = 14;

const bits = (f: number) => {
    const v = new DataView(new ArrayBuffer(4));
    v.setFloat32(0, f);
    return v.getUint32(0);
};
const hi = (f: number) => bits(f) >>> 16;
const lo = (f: number) => bits(f) & 0xffff;

/** A ROM whose main segment holds `code` at FN and each `data` word at its address. */
function romWith(code: readonly number[], data: ReadonlyArray<readonly [number, number]> = []): Rom {
    const bytes = new Uint8Array(ROM_BYTES);
    const view = new DataView(bytes.buffer);
    const put = (address: number, words: readonly number[]) => words.forEach((w, i) => view.setUint32(address - MAIN_SEGMENT_START + MAIN_SEGMENT_ROM_START + i * 4, w));
    put(FN, code);
    for (const [address, word] of data) put(address, [word]);
    return { buildId: 'TEST.0', bytes, view };
}
const callAt = (code: readonly number[], callee = CALLEE): StarCall => ({ name: 'test_fn', fn: FN, at: code.findIndex(w => w >>> 26 === 0x03) * 4, callee });

describe('star call arguments (star-homes.ts)', () => {
    it('reads x, y and z from immediates: lui and mtc1, lui and ori, z set in the delay slot', () => {
        /* 0.1's f32 has a low half (0xcccd): lui alone can't make it */
        const z = Math.fround(0.1);
        const code = [SW_RA, lui(AT, hi(1.5)), mtc1(AT, F12), lui(AT, hi(-2)), mtc1(AT, F14), lui(A2, hi(z)), jal(CALLEE), ori(A2, A2, lo(z))];
        expect(readStarCall(romWith(code), callAt(code))).toEqual([1.5, -2, z]);
    });

    it('reads a float from .rodata through lwc1, with a signed low half', () => {
        const code = [SW_RA, lui(AT, (RODATA_HIGH >>> 16) + 1), lwc1(F12, RODATA_HIGH & 0xffff, AT), lui(AT, RODATA >>> 16), lwc1(F14, RODATA & 0xffff, AT), jal(CALLEE), lui(A2, hi(7))];
        expect(readStarCall(romWith(code, [[RODATA, bits(-6.5)], [RODATA_HIGH, bits(9.25)]]), callAt(code))).toEqual([9.25, -6.5, 7]);
    });

    it('reads 0 from $zero: mtc1 $zero and addiu from $zero', () => {
        const code = [SW_RA, mtc1(0, F12), lui(AT, hi(4)), mtc1(AT, F14), jal(CALLEE), addiu(A2, 0, 0)];
        expect(readStarCall(romWith(code), callAt(code))).toEqual([0, 4, 0]);
    });

    it("stops its walk back at the first instruction that isn't an argument's set-up", () => {
        const code = [lui(AT, hi(1)), mtc1(AT, F12), SW_RA, NOP, lui(AT, hi(2)), mtc1(AT, F14), jal(CALLEE), lui(A2, hi(3))];
        expect(() => readStarCall(romWith(code), callAt(code))).toThrow(/doesn't set all three of x, y and z/);
    });

    it.each([
        ['a word that is no jal', [SW_RA, NOP, NOP], { name: 'test_fn', fn: FN, at: 4, callee: CALLEE }, /test_fn\+0x4 is 0x0, not a jal to/],
        ['a jal to another function', [SW_RA, jal(CALLEE + 8), NOP], { name: 'test_fn', fn: FN, at: 4, callee: CALLEE }, /not a jal to 0x80246800/],
        ['a delay slot that sets nothing up', [SW_RA, lui(AT, hi(1)), mtc1(AT, F12), jal(CALLEE), SW_RA], { name: 'test_fn', fn: FN, at: 12, callee: CALLEE }, /delay slot 0xafbf0014/],
        ['an argument read through a register the set-up never loaded', [SW_RA, lwc1(F12, 0, 3), mtc1(AT, F14), lui(A2, 0), jal(CALLEE), NOP], { name: 'test_fn', fn: FN, at: 16, callee: CALLEE }, /doesn't set all three/],
        ['a call outside the main segment', [], { name: 'test_fn', fn: MAIN_SEGMENT_START - 0x10, at: 0, callee: CALLEE }, /isn't in the main segment/],
    ])('refuses %s', (_, code, c, error) => {
        expect(() => readStarCall(romWith(code), c)).toThrow(error);
    });
});

/* the homes are the game's spawn positions: read here, never written down (data-licensing.md) */
const ROM_PATH = process.env.SM64_ROM;
describe.runIf(ROM_PATH)('star homes in a US ROM', () => {
    it("reads every giver's home, Koopa the Quick's two finishes and the slide's timed star, each a whole number as the decomp writes them", () => {
        const bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        const homes = readStarHomes(readRom({ name: 'sm64', size: bytes.length, read: (o, n) => bytes.subarray(o, o + n) }));
        const all = [
            ...[...STAR_CALLS.keys()].map(b => homes.giver(b)),
            homes.koopaRace(C.KOOPA_BP_KOOPA_THE_QUICK_BOB),
            homes.koopaRace(C.KOOPA_BP_KOOPA_THE_QUICK_THI),
            homes.pssTimed(),
        ];
        expect(all).toHaveLength(STAR_CALLS.size + 3);
        for (const at of all) expect(at?.every(Number.isInteger)).toBe(true);
        /* no two givers share a home: a call offset that slid onto a neighbour's call would */
        expect(new Set(all.map(at => at?.join())).size).toBe(all.length);
        expect(homes.koopaRace(C.KOOPA_BP_KOOPA_THE_QUICK_BASE - 1)).toBeUndefined();
    });
});
