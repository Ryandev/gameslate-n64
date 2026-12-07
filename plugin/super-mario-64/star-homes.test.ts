import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readRom, type Rom } from '../rom.js';
import { CONSTANTS as C, OFFSETS as O, SIZES as Z, SYMBOLS as S } from './addresses.js';
import { PSS_TIMED_STAR_CALL, readStarHomes, STAR_CALLS } from './star-givers.js';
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
/* beq $zero, $zero and beql $zero, $zero, `words` past the delay slot */
const beq = (words: number) => ((0x04 << 26) | (words & 0xffff)) >>> 0;
const beql = (words: number) => ((0x14 << 26) | (words & 0xffff)) >>> 0;
const SW_RA = 0xafbf0014;
const NOP = 0;
const AT = 1;
const A2 = 6;
const T0 = 8;
const F4 = 4;
const F12 = 12;
const F14 = 14;

const bits = (f: number) => {
    const v = new DataView(new ArrayBuffer(4));
    v.setFloat32(0, f);
    return v.getUint32(0);
};
const hi = (f: number) => bits(f) >>> 16;
const lo = (f: number) => bits(f) & 0xffff;

/** A ROM whose main segment holds `code` at `fn` and each `data` word at its address. */
function romWith(code: readonly number[], data: ReadonlyArray<readonly [number, number]> = [], fn = FN): Rom {
    const bytes = new Uint8Array(ROM_BYTES);
    const view = new DataView(bytes.buffer);
    const put = (address: number, words: readonly number[]) => words.forEach((w, i) => view.setUint32(address - MAIN_SEGMENT_START + MAIN_SEGMENT_ROM_START + i * 4, w));
    put(fn, code);
    for (const [address, word] of data) put(address, [word]);
    return { buildId: 'TEST.0', bytes, view };
}
/* the call at the last jal in the code */
const callAt = (code: readonly number[], over: Partial<StarCall> = {}): StarCall => ({
    name: 'test_fn',
    fn: FN,
    at: code.reduce((last, w, i) => (w >>> 26 === 0x03 ? i : last), -1) * 4,
    callee: CALLEE,
    order: 0,
    line: 1,
    ...over,
});

describe('star call arguments (star-homes.ts)', () => {
    it('reads x, y and z from immediates: lui and mtc1, lui and ori, z set in the delay slot', () => {
        /* 0.1's f32 has a low half (0xcccd): lui alone can't make it */
        const z = Math.fround(0.1);
        const code = [SW_RA, lui(AT, hi(1.5)), mtc1(AT, F12), lui(AT, hi(-2)), mtc1(AT, F14), lui(A2, hi(z)), jal(CALLEE), ori(A2, A2, lo(z))];
        expect(readStarCall(romWith(code), callAt(code))).toEqual([1.5, -2, z]);
    });

    it('reads a value built by lui and addiu on that register, the low half negative', () => {
        const z = Math.fround(0.1);
        const code = [SW_RA, lui(AT, hi(1)), mtc1(AT, F12), lui(AT, hi(2)), mtc1(AT, F14), lui(A2, hi(z) + 1), jal(CALLEE), addiu(A2, A2, lo(z))];
        expect(readStarCall(romWith(code), callAt(code))).toEqual([1, 2, z]);
    });

    it('reads a float from .rodata through lwc1, with a signed low half', () => {
        const code = [SW_RA, lui(AT, (RODATA_HIGH >>> 16) + 1), lwc1(F12, RODATA_HIGH & 0xffff, AT), lui(AT, RODATA >>> 16), lwc1(F14, RODATA & 0xffff, AT), jal(CALLEE), lui(A2, hi(7))];
        expect(readStarCall(romWith(code, [[RODATA, bits(-6.5)], [RODATA_HIGH, bits(9.25)]]), callAt(code))).toEqual([9.25, -6.5, 7]);
    });

    it('reads 0 from $zero: mtc1 $zero and addiu from $zero', () => {
        const code = [SW_RA, mtc1(0, F12), lui(AT, hi(4)), mtc1(AT, F14), jal(CALLEE), addiu(A2, 0, 0)];
        expect(readStarCall(romWith(code), callAt(code))).toEqual([0, 4, 0]);
    });

    it("leaves a register an lwc1 loads from outside the segment unknown, and reads the call when it isn't an argument", () => {
        const code = [SW_RA, lui(T0, 0x1000), lwc1(F4, 0, T0), lui(AT, hi(1)), mtc1(AT, F12), lui(AT, hi(2)), mtc1(AT, F14), jal(CALLEE), lui(A2, hi(3))];
        expect(readStarCall(romWith(code), callAt(code))).toEqual([1, 2, 3]);
        const needed = [SW_RA, lui(T0, 0x1000), lwc1(F12, 0, T0), lui(AT, hi(2)), mtc1(AT, F14), jal(CALLEE), lui(A2, hi(3))];
        expect(() => readStarCall(romWith(needed), callAt(needed))).toThrow(/doesn't set all three/);
    });

    it("stops its walk back at the segment's start", () => {
        const code = [lui(AT, hi(1)), mtc1(AT, F12), lui(AT, hi(2)), mtc1(AT, F14), jal(CALLEE), lui(A2, hi(3))];
        expect(readStarCall(romWith(code, [], MAIN_SEGMENT_START), callAt(code, { fn: MAIN_SEGMENT_START }))).toEqual([1, 2, 3]);
    });

    it("tells the function's calls to the callee apart by their order", () => {
        const first = [lui(AT, hi(1)), mtc1(AT, F12), lui(AT, hi(2)), mtc1(AT, F14), jal(CALLEE), lui(A2, hi(3))];
        const code = [SW_RA, ...first, SW_RA, lui(AT, hi(4)), mtc1(AT, F12), lui(AT, hi(5)), mtc1(AT, F14), jal(CALLEE), lui(A2, hi(6))];
        expect(readStarCall(romWith(code), callAt(code, { order: 1 }))).toEqual([4, 5, 6]);
        expect(() => readStarCall(romWith(code), callAt(code, { order: 0 }))).toThrow(/is call 1 to 0x80246800 in the function, not call 0/);
        /* a jal to another function doesn't count */
        const other = [SW_RA, jal(CALLEE + 8), NOP, ...first];
        expect(readStarCall(romWith(other), callAt(other))).toEqual([1, 2, 3]);
    });

    it("stops its walk back at the first instruction that isn't an argument's set-up", () => {
        const code = [lui(AT, hi(1)), mtc1(AT, F12), SW_RA, NOP, lui(AT, hi(2)), mtc1(AT, F14), jal(CALLEE), lui(A2, hi(3))];
        expect(() => readStarCall(romWith(code), callAt(code))).toThrow(/doesn't set all three of x, y and z/);
    });

    it('walks back no more than 16 set-up instructions', () => {
        const code = [SW_RA, lui(AT, hi(1)), mtc1(AT, F12), ...Array<number>(14).fill(NOP), lui(AT, hi(2)), mtc1(AT, F14), jal(CALLEE), lui(A2, hi(3))];
        expect(() => readStarCall(romWith(code), callAt(code))).toThrow(/doesn't set all three/);
        const within = [SW_RA, lui(AT, hi(1)), mtc1(AT, F12), ...Array<number>(12).fill(NOP), lui(AT, hi(2)), mtc1(AT, F14), jal(CALLEE), lui(A2, hi(3))];
        expect(readStarCall(romWith(within), callAt(within))).toEqual([1, 2, 3]);
    });

    it("doesn't walk into a branch-likely's delay slot, which runs only when the branch is taken", () => {
        const code = [SW_RA, beql(0x40), lui(AT, hi(2)), mtc1(AT, F14), lui(AT, hi(1)), mtc1(AT, F12), jal(CALLEE), lui(A2, hi(3))];
        expect(() => readStarCall(romWith(code), callAt(code))).toThrow(/doesn't set all three/);
        /* the same after a plain branch, whose delay slot runs on the way in too: read */
        const plain = [SW_RA, beq(0x40), lui(AT, hi(2)), mtc1(AT, F14), lui(AT, hi(1)), mtc1(AT, F12), jal(CALLEE), lui(A2, hi(3))];
        expect(readStarCall(romWith(plain), callAt(plain))).toEqual([1, 2, 3]);
    });

    it('starts the run at a branch target inside it: only what is set from there holds on every path', () => {
        /* beq at 0 lands on word 5, after x is set */
        const code = [beq(4), NOP, SW_RA, lui(AT, hi(1)), mtc1(AT, F12), lui(AT, hi(2)), mtc1(AT, F14), jal(CALLEE), lui(A2, hi(3))];
        expect(() => readStarCall(romWith(code), callAt(code))).toThrow(/doesn't set all three/);
        /* landing where the set-up starts cuts nothing */
        const atStart = [beq(1), NOP, SW_RA, lui(AT, hi(1)), mtc1(AT, F12), lui(AT, hi(2)), mtc1(AT, F14), jal(CALLEE), lui(A2, hi(3))];
        expect(readStarCall(romWith(atStart), callAt(atStart))).toEqual([1, 2, 3]);
    });

    it.each([
        ['a word that is no jal', [SW_RA, NOP, NOP], { at: 4 }, /test_fn\+0x4 is 0x0, not a jal to/],
        ['a jal to another function', [SW_RA, jal(CALLEE + 8), NOP], { at: 4 }, /not a jal to 0x80246800/],
        ['a delay slot that sets nothing up', [SW_RA, lui(AT, hi(1)), mtc1(AT, F12), jal(CALLEE), SW_RA], { at: 12 }, /delay slot 0xafbf0014/],
        ['an argument read through a register the set-up never loaded', [SW_RA, lwc1(F12, 0, 3), mtc1(AT, F14), lui(A2, 0), jal(CALLEE), NOP], { at: 16 }, /doesn't set all three/],
        ['an ori on a register the set-up never loaded', [SW_RA, lui(AT, hi(1)), mtc1(AT, F12), lui(AT, hi(2)), mtc1(AT, F14), jal(CALLEE), ori(A2, 7, 5)], { at: 20 }, /doesn't set all three/],
        ['a call outside the main segment', [], { fn: MAIN_SEGMENT_START - 0x10, at: 0 }, /isn't in the main segment/],
    ])('refuses %s', (_, code, over: Partial<StarCall>, error) => {
        expect(() => readStarCall(romWith(code), callAt(code, over))).toThrow(error);
    });
});

/* the calls one function holds are told apart by their order there, which follows the source */
describe('the star calls (star-givers.ts STAR_CALLS)', () => {
    it("numbers each function's calls in the order of their offsets and of their lines in the source", () => {
        const byFn = new Map<number, StarCall[]>();
        for (const c of [...STAR_CALLS.values(), PSS_TIMED_STAR_CALL]) byFn.set(c.fn, [...(byFn.get(c.fn) ?? []), c]);
        const shared = [...byFn.values()].filter(cs => cs.length > 1);
        /* bhv_boo_loop's three Big Boos, bully_act_level_death's two bullies */
        expect(shared.map(cs => [cs[0]?.name, cs.length])).toEqual([
            ['bhv_boo_loop', 3],
            ['bully_act_level_death', 2],
        ]);
        for (const cs of shared) {
            const byOffset = [...cs].sort((a, b) => a.at - b.at);
            expect(byOffset.map(c => c.order)).toEqual(byOffset.map((_, i) => i));
            expect(byOffset.map(c => c.line)).toEqual([...byOffset.map(c => c.line)].sort((a, b) => a - b));
        }
    });
});

/* Koopa the Quick's table, hand-made where the address table puts it, with made-up numbers */
describe("Koopa the Quick's finishes (star-givers.ts readStarHomes)", () => {
    const TABLE = S.sKoopaTheQuickProperties - MAIN_SEGMENT_START + MAIN_SEGMENT_ROM_START;
    const STRIDE = Z['struct KoopaTheQuickProperties'];
    const STAR_POS = O['struct KoopaTheQuickProperties.starPos'];
    const RACES: ReadonlyArray<readonly [number, number, number]> = [
        [11, -12, 13],
        [21, 22, -23],
    ];
    const romOfSize = (size: number): Rom => {
        const bytes = new Uint8Array(size);
        const view = new DataView(bytes.buffer);
        RACES.forEach((race, i) => {
            const row = TABLE + i * STRIDE;
            /* the dialogs and the path before starPos: junk the read must skip */
            for (let b = 0; b < STAR_POS && row + b < size; b++) bytes[row + b] = 0x70 + i;
            race.forEach((n, j) => row + STAR_POS + j * 2 + 2 <= size && view.setInt16(row + STAR_POS + j * 2, n));
        });
        return { buildId: 'TEST.0', bytes, view };
    };

    it('reads each race by its 2nd byte, less KOOPA_BP_KOOPA_THE_QUICK_BASE, and no other', () => {
        const homes = readStarHomes(romOfSize(TABLE + 2 * STRIDE));
        const base = C.KOOPA_BP_KOOPA_THE_QUICK_BASE;
        expect([base - 1, base, base + 1, base + 2].map(p => homes.koopaRace(p))).toEqual([undefined, RACES[0], RACES[1], undefined]);
    });

    it("refuses a race past the ROM's end", () => {
        const homes = readStarHomes(romOfSize(TABLE + STRIDE + STAR_POS + 4));
        expect(homes.koopaRace(C.KOOPA_BP_KOOPA_THE_QUICK_BASE)).toEqual(RACES[0]);
        expect(() => homes.koopaRace(C.KOOPA_BP_KOOPA_THE_QUICK_BASE + 1)).toThrow(/race 1 is past the ROM's end/);
    });
});

/* the homes are the game's spawn positions: read here, never written down (data-licensing.md) */
const ROM_PATH = process.env.SM64_ROM;
describe.runIf(ROM_PATH)('star homes in a US ROM', () => {
    it("reads every giver's home, Koopa the Quick's two finishes and the slide's timed star", () => {
        const bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        const homes = readStarHomes(readRom({ name: 'sm64', size: bytes.length, read: (o, n) => bytes.subarray(o, o + n) }));
        const fromCalls = [...[...STAR_CALLS.keys()].map(b => homes.giver(b)), homes.pssTimed()];
        const races = [homes.koopaRace(C.KOOPA_BP_KOOPA_THE_QUICK_BOB), homes.koopaRace(C.KOOPA_BP_KOOPA_THE_QUICK_THI)];
        expect([fromCalls.length, races.every(r => r !== undefined)]).toEqual([STAR_CALLS.size + 1, true]);
        /* the decomp writes every call's home in whole units: an f32 read from the wrong bits
         * (a lost low half, the wrong register) rarely is (the table's s16s are whole anyway) */
        for (const at of fromCalls) expect(at.every(Number.isInteger)).toBe(true);
        /* each giver's call is its own: two that read one call would share a home */
        const all = [...fromCalls, ...races];
        expect(new Set(all.map(at => at?.join())).size).toBe(all.length);
    });
});
