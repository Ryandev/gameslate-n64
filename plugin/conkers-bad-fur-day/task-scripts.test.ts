import { describe, expect, it } from 'vitest';
import { OFFSETS as O, SIZES } from './addresses.js';
import { disassemble, spawnedRecords } from './task-scripts.js';

/* operand modes and opcodes (docs/formats/script.md) */
const FRAME = 0;
const BSS = 1;
const IMM = 4;
const RESULT = 5;
const BUILTIN = 6;
const op = { add: 1, mov: 14, jmp: 15, jz: 16, slt: 18, seq: 22, push: 24, call: 25, enter: 27, ret: 28, stx: 30 };

type Arg = [mode: number, value: number];
/** one instruction: its word, then a halfword per operand (a word for a long first immediate) */
function insn(code: number, args: readonly Arg[], long = false): number[] {
    const shifts = [13, 10, 7];
    const word = args.reduce((w, [mode], i) => w | (mode << (shifts[i] ?? 0)), code | (long ? 0x40 : 0));
    const out = [word >> 8, word & 0xff];
    let wide = long;
    for (const [mode, value] of args) {
        if (wide && (mode === IMM || mode === BUILTIN || mode === 3)) {
            wide = false;
            out.push((value >>> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff);
        } else out.push((value >> 8) & 0xff, value & 0xff);
    }
    return out;
}
const imm = (v: number): Arg => [IMM, v];
const local = (off: number): Arg => [FRAME, off];
const bss = (off: number): Arg => [BSS, off];
const spawn = (cmd: Arg) => [...insn(op.push, [cmd]), ...insn(op.call, [[BUILTIN, 3]])];
const fn = (body: number[]) => [...insn(op.enter, [imm(8)]), ...body, ...insn(op.ret, [])];

/** a task file: the 0x20-byte header, then the entries' code back to back (START first), no data */
function task(entries: { start: number[]; init?: number[]; run?: number[]; done?: number[] }): Uint8Array {
    const parts = [entries.start, fn(entries.init ?? []), fn(entries.run ?? []), fn([]), fn(entries.done ?? [])];
    const out = new Uint8Array(SIZES.IdRecord + parts.reduce((n, p) => n + p.length, 0));
    const v = new DataView(out.buffer);
    let at = SIZES.IdRecord;
    const starts: number[] = [];
    for (const p of parts) {
        starts.push(at);
        out.set(p, at);
        at += p.length;
    }
    const [, init, run, purge, done] = starts;
    v.setUint16(O['IdRecord.InitOffset'], init ?? 0);
    v.setUint16(O['IdRecord.RunOffset'], run ?? 0);
    v.setUint16(O['IdRecord.PurgeOffset'], purge ?? 0);
    v.setUint16(O['IdRecord.DoneOffset'], done ?? 0);
    return out;
}
const ids = (file: Uint8Array, level = 0) => {
    const { live, done } = spawnedRecords(file, level);
    return { live: [...live].sort((a, b) => a - b), done: [...done].sort((a, b) => a - b) };
};

describe('task scripts (task-scripts.ts)', () => {
    it('reads a long first immediate as a word and the next operand as a halfword', () => {
        const code = [...insn(op.mov, [local(-4), imm(0x12345678)], true), ...insn(op.add, [local(-8), imm(-2), imm(3)])];
        const file = task({ start: fn(code) });
        const [, mov, add] = disassemble(file);
        expect(mov?.ops).toEqual([
            { mode: FRAME, value: -4 },
            { mode: IMM, value: 0x12345678 },
        ]);
        expect([add?.pc, add?.ops.map(o => o.value)]).toEqual([SIZES.IdRecord + 4 + 8, [-8, -2, 3]]);
    });

    it('finds a record brought out by a constant, and leaves out other classes', () => {
        expect(ids(task({ start: fn([...spawn(imm(0x2005)), ...spawn(imm(0x3005))]) }))).toEqual({ live: [5], done: [] });
    });

    it('follows a loop over ids to its bound', () => {
        /* for (i = 0; i < 3; i++) start(0x2010 + i) */
        const loop = SIZES.IdRecord + 4 + 6;
        const body = [
            ...insn(op.mov, [local(-4), imm(0)]),
            ...insn(op.slt, [local(-8), local(-4), imm(3)]),
            ...insn(op.jz, [local(-8), imm(0x7fff)]),
            ...insn(op.add, [local(-12), imm(0x2010), local(-4)]),
            ...spawn(local(-12)),
            ...insn(op.add, [local(-4), local(-4), imm(1)]),
            ...insn(op.jmp, [imm(loop)]),
        ];
        const end = SIZES.IdRecord + 4 + body.length;
        const fixed = [...body];
        /* point the jz past the loop */
        const jzAt = 6 + 8 + 6 - 2;
        fixed[jzAt] = end >> 8;
        fixed[jzAt + 1] = end & 0xff;
        expect(ids(task({ start: fn(fixed) }))).toEqual({ live: [0x10, 0x11, 0x12], done: [] });
    });

    it('carries the BSS from START to RUN, zeroed first', () => {
        const file = task({ start: fn(insn(op.stx, [imm(0x2007), bss(8), imm(1)])), run: [...spawn(bss(12)), ...spawn(bss(0))] });
        /* bss[12] holds 7; bss[0] reads 0, which is no actor command */
        expect(ids(file)).toEqual({ live: [7], done: [] });
    });

    it('answers TASK_QUERY_LEVEL with the level, so a record brought out in another level is not this one', () => {
        const query = [...insn(op.push, [imm(28)]), ...insn(op.push, [imm(0x5001)]), ...insn(op.call, [[BUILTIN, 5]])];
        const ifLevel6 = [...query, ...insn(op.seq, [local(-4), [RESULT, 0], imm(6)])];
        const at = SIZES.IdRecord + 4 + ifLevel6.length;
        const skip = at + 6 + spawn(imm(0)).length;
        const file = task({ start: fn([...ifLevel6, ...insn(op.jz, [local(-4), imm(skip)]), ...spawn(imm(0x2009))]) });
        expect([ids(file, 6).live, ids(file, 7).live]).toEqual([[9], []]);
    });

    it('takes both ways of a branch on an unknown value', () => {
        const query = [...insn(op.push, [imm(0x91)]), ...insn(op.push, [imm(0x2000)]), ...insn(op.call, [[BUILTIN, 5]]), ...insn(op.mov, [local(-4), [RESULT, 0]])];
        const at = SIZES.IdRecord + 4 + query.length;
        const second = at + 6 + spawn(imm(0)).length + 4;
        const code = [...query, ...insn(op.jz, [local(-4), imm(second)]), ...spawn(imm(0x2001)), ...insn(op.jmp, [imm(second + spawn(imm(0)).length)]), ...spawn(imm(0x2002))];
        expect(ids(task({ start: fn(code) })).live).toEqual([1, 2]);
    });

    it('keeps what only the DONE entry brings out apart', () => {
        expect(ids(task({ start: fn(spawn(imm(0x2003))), done: spawn(imm(0x2004)) }))).toEqual({ live: [3], done: [4] });
    });

    it('refuses an opcode past the table', () => {
        expect(() => disassemble(task({ start: [0x00, 0x3f] }))).toThrow(/opcode 63/);
    });
});
