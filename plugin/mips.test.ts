import { describe, expect, it } from 'vitest';
import { codeEffects, decodeItype, itypeName, opName } from './mips.js';

/* hand-encoded MIPS, made-up code: the fields as the ISA lays them out */
const itype = (op: number, rs: number, rt: number, imm: number) => ((op << 26) | (rs << 21) | (rt << 16) | (imm & 0xffff)) >>> 0;
const [AT, T0, T1, A0] = [1, 8, 9, 4];
const lui = (rt: number, imm: number) => itype(0x0f, 0, rt, imm);
const li = (rt: number, imm: number) => itype(0x09, 0, rt, imm);
const addiu = (rt: number, rs: number, imm: number) => itype(0x09, rs, rt, imm);
const slti = (rt: number, rs: number, imm: number) => itype(0x0a, rs, rt, imm);
const lb = (rt: number, base: number, imm: number) => itype(0x20, base, rt, imm);
const sb = (rt: number, base: number, imm: number) => itype(0x28, base, rt, imm);
const jal = (target: number) => ((0x03 << 26) | ((target & 0x0fffffff) >>> 2)) >>> 0;
const B = itype(0x04, 0, 0, 2);
const START = 0x80001000;

function code(words: number[]): (address: number) => number {
    return address => {
        const w = words[(address - START) / 4];
        if (w === undefined) throw new Error(`no code at 0x${address.toString(16)}`);
        return w;
    };
}

describe('the MIPS decoder', () => {
    it.each<[string, number, string, number]>([
        ['slti at, t0, 200', slti(AT, T0, 200), 'slti', 200],
        ['li t0, 8', li(T0, 8), 'li', 8],
        ['addiu t0, t1, -1', addiu(T0, T1, -1), 'addiu', -1],
        ['lui at, 0x8016', lui(AT, 0x8016), 'other', -0x7fea],
    ])('decodes %s', (_, word, name, imm) => {
        expect([itypeName(word), decodeItype(word).imm]).toEqual([name, imm]);
    });

    it.each<[string, number, string, number]>([
        ['andi t0, t1, 0x7800', itype(0x0c, T1, T0, 0x7800), 'andi', 0x7800],
        ['lhu t0, 18(a0)', itype(0x25, A0, T0, 18), 'lhu', 18],
        ['lh t0, -0x10(at)', itype(0x21, AT, T0, -0x10), 'lh', -0x10],
        ['lw t0, 0(at)', itype(0x23, AT, T0, 0), 'lw', 0],
        ['slti at, t0, 200', slti(AT, T0, 200), 'slti', 200],
        ['an R-type word (special)', 0x00851021, 'other', 0x1021],
    ])('names %s by its opcode', (_, word, name, imm) => {
        expect([opName(word), decodeItype(word).imm]).toEqual([name, imm]);
    });

    it('reads the globals a run loads and stores, its calls and immediates, up to its branch', () => {
        const words = [lui(T0, 0x8016), lb(T0, T0, 0x5241), slti(AT, T0, 200), addiu(T1, T0, 1), lui(AT, 0x8016), sb(T1, AT, -0x10), jal(0x80088248), li(A0, 1), B, sb(T1, AT, 0)];
        expect(codeEffects(code(words), START, words.length)).toEqual({ loads: [0x80165241], stores: [0x8015fff0], calls: [0x80088248], lis: [1], adds: [1], sltis: [200] });
    });

    it('walks past the branches it is told to, and fails without one', () => {
        const words = [li(T0, 1), B, li(T0, 5), B, li(T0, 9)];
        expect(codeEffects(code(words), START, words.length, 1).lis).toEqual([1, 5]);
        expect(() => codeEffects(code([li(T0, 1), li(T0, 2)]), START, 2)).toThrow(/no branch within 2 instructions of 0x80001000/);
    });

    it('forgets a high half once its register is loaded over', () => {
        const words = [lui(T0, 0x8016), lb(T0, T0, 4), sb(T1, T0, 8), B];
        expect(codeEffects(code(words), START, words.length)).toMatchObject({ loads: [0x80160004], stores: [] });
    });
});
