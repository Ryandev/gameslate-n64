import { describe, expect, it } from 'vitest';
import { SIZES } from './addresses.js';
import { BUILTIN, FRAME, IMM, RESULT, bss, command, fn, imm, insn, local, op, spawn, task, type Arg } from './script-bytes.js';
import { commandClass, disassemble, spawnedRecords, targetCommands, traceTask } from './task-scripts.js';

/** START's code with labels: a byte, or a string marking a place; `at(name)` is its offset in the file (START's body starts after its 4-byte enter) */
function startCode(build: (at: (label: string) => number) => (number | string)[]): number[] {
    const pass = (labels: ReadonlyMap<string, number>) => {
        const out: number[] = [];
        const found = new Map<string, number>();
        for (const piece of build(l => labels.get(l) ?? 0)) {
            if (typeof piece === 'string') found.set(piece, SIZES.IdRecord + 4 + out.length);
            else out.push(piece);
        }
        return { out, found };
    };
    return pass(pass(new Map()).found).out;
}
/* a query the run can't answer */
const unknownInto = (to: Arg) => [...insn(op.push, [imm(0x91)]), ...insn(op.push, [imm(0x2000)]), ...insn(op.call, [[BUILTIN, 5]]), ...insn(op.mov, [to, [RESULT, 0]])];
const cutOf = (file: Uint8Array) => [...traceTask(file, 0, () => {}).cut.keys()];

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


    it('reads the commands objects and zones are given, with their parameters, and no other class', () => {
        const done = [...command(0x30f4, 2, [imm(0x7fff), imm(1234), local(-4)]), ...command(0x4024, 0), ...command(0x2005, 0)];
        /* each gets only the words pushed for it */
        const read = targetCommands(task({ start: fn([]), done }), 0).commands.filter(c => c.entry === 'loadDone');
        expect(read).toEqual([
            { entry: 'loadDone', target: 'object', id: 0xf4, opcode: 2, params: [0x7fff, 1234, null], guarded: false },
            { entry: 'loadDone', target: 'zone', id: 0x24, opcode: 0, params: [], guarded: false },
        ]);
    });

    it('runs DONE again on a zeroed BSS, as a level load runs it for a task already done', () => {
        /* INIT leaves 0x30f4 in bss[0]; DONE gives that word a command */
        const file = task({ start: fn([]), init: insn(op.mov, [bss(0), imm(0x30f4)]), done: [...insn(op.push, [imm(0)]), ...insn(op.push, [bss(0)]), ...insn(op.call, [[BUILTIN, 6]])] });
        const byEntry = targetCommands(file, 0).commands.map(c => [c.entry, c.id]);
        expect(byEntry).toEqual([['done', 0xf4]]);
    });

    it('marks a command past a branch on an unknown value guarded, and one past a known branch not', () => {
        const query = [...insn(op.push, [imm(0x91)]), ...insn(op.push, [imm(0x2000)]), ...insn(op.call, [[BUILTIN, 5]]), ...insn(op.mov, [local(-4), [RESULT, 0]])];
        const first = command(0x30f4, 0);
        const at = SIZES.IdRecord + 4 + first.length + query.length;
        const after = at + 6;
        const code = [...first, ...query, ...insn(op.jz, [local(-4), imm(after)]), ...command(0x30f5, 0)];
        expect(targetCommands(task({ start: fn(code) }), 0).commands.map(c => [c.id, c.guarded])).toEqual([
            [0xf4, false],
            [0xf5, true],
        ]);
        const known = [...insn(op.mov, [local(-4), imm(1)]), ...insn(op.jz, [local(-4), imm(0x7fff)]), ...command(0x30f6, 0)];
        expect(targetCommands(task({ start: fn(known) }), 0).commands.map(c => [c.id, c.guarded])).toEqual([[0xf6, false]]);
    });

    it('follows a call to a script function and back, its argument read in its frame and popped on return', () => {
        const code = startCode(at => [
            ...insn(op.call, [[3, at('f')]]),
            ...insn(op.push, [imm(0x2009)]),
            ...insn(op.call, [[3, at('g')]]),
            ...spawn(imm(0x2008)),
            ...insn(op.ret, []),
            'f',
            ...fn(spawn(imm(0x2007))),
            'g',
            /* fp + 8: the word pushed last before the call */
            ...insn(op.enter, [imm(0)]),
            ...spawn(local(8)),
            ...insn(op.ret, []),
        ]);
        const file = task({ start: [...insn(op.enter, [imm(8)]), ...code] });
        expect([ids(file), cutOf(file)]).toEqual([{ live: [7, 8, 9], done: [] }, []]);
    });

    it('makes a BSS word two paths leave different unknown', () => {
        const start = startCode(at => [...unknownInto(local(-4)), ...insn(op.jz, [local(-4), imm(at('skip'))]), ...insn(op.mov, [bss(0), imm(0x2005)]), 'skip', ...insn(op.ret, [])]);
        expect(ids(task({ start: [...insn(op.enter, [imm(8)]), ...start], run: spawn(bss(0)) })).live).toEqual([]);
    });

    it("makes a counter RUN keeps raising unknown, not the value of a pass", () => {
        const file = task({ start: fn([]), run: insn(op.add, [bss(0), bss(0), imm(1)]), done: [...insn(op.add, [local(-4), bss(0), imm(0x2005)]), ...spawn(local(-4))] });
        /* the DONE that follows RUN can't know it; the load's DONE starts from 0 */
        expect(ids(file)).toEqual({ live: [], done: [5] });
    });

    it('makes all of the BSS unknown when RUN is still changing it after its passes', () => {
        /* each pass moves the change one word on: word 9 still reads 0 after 8 passes */
        const chain = Array.from({ length: 9 }, (_, i) => insn(op.mov, [bss(4 * (9 - i)), bss(4 * (8 - i))])).flat();
        const run = [...chain, ...insn(op.add, [bss(0), bss(0), imm(1)])];
        const read = targetCommands(task({ start: fn([]), run, done: command(0x30f4, 2, [bss(36)]) }), 0).commands;
        /* the DONE that follows RUN can't know it; the load's DONE starts from 0 */
        expect(read.map(c => [c.entry, c.params])).toEqual([
            ['done', [null]],
            ['loadDone', [0]],
        ]);
    });

    it('ends a loop on an unknown bound without cutting it', () => {
        const start = startCode(at => [
            ...unknownInto(local(-8)),
            ...insn(op.mov, [local(-4), imm(0)]),
            'loop',
            ...insn(op.slt, [local(-12), local(-4), local(-8)]),
            ...insn(op.jz, [local(-12), imm(at('end'))]),
            ...spawn(imm(0x2010)),
            ...insn(op.add, [local(-4), local(-4), imm(1)]),
            ...insn(op.jmp, [imm(at('loop'))]),
            'end',
            ...insn(op.ret, []),
        ]);
        const file = task({ start: [...insn(op.enter, [imm(16)]), ...start] });
        expect([ids(file), cutOf(file)]).toEqual([{ live: [0x10], done: [] }, []]);
    });

    it('makes the whole BSS unknown after a store at an unknown index, words never written included', () => {
        const init = [...unknownInto(local(-4)), ...insn(op.stx, [imm(1), bss(0), local(-4)])];
        const run = [...insn(op.add, [local(-4), bss(8), imm(0x2005)]), ...spawn(local(-4))];
        expect(ids(task({ start: fn([]), init, run })).live).toEqual([]);
        expect(ids(task({ start: fn([]), run })).live).toEqual([5]);
    });

    it("makes a frame's locals unknown after a store at an unknown index, but still returns", () => {
        const code = startCode(at => [
            ...insn(op.mov, [local(-8), imm(0x2006)]),
            ...insn(op.call, [[3, at('f')]]),
            ...insn(op.add, [local(-4), local(-8), imm(0)]),
            ...spawn(local(-4)),
            ...spawn(imm(0x2009)),
            ...insn(op.ret, []),
            'f',
            ...fn([...unknownInto(local(-4)), ...insn(op.stx, [imm(1), local(-8), local(-4)])]),
        ]);
        const file = task({ start: [...insn(op.enter, [imm(8)]), ...code] });
        expect([ids(file).live, cutOf(file)]).toEqual([[6, 9], []]);
        const own = startCode(() => [...insn(op.mov, [local(-8), imm(0x2006)]), ...unknownInto(local(-4)), ...insn(op.stx, [imm(1), local(-8), local(-4)]), ...spawn(local(-8)), ...insn(op.ret, [])]);
        expect(ids(task({ start: [...insn(op.enter, [imm(8)]), ...own] })).live).toEqual([]);
    });

    it('takes an entry no path leaves as leaving nothing known', () => {
        const start = startCode(at => ['spin', ...insn(op.jmp, [imm(at('spin'))])]);
        const run = [...insn(op.add, [local(-4), bss(8), imm(0x2005)]), ...spawn(local(-4))];
        expect(ids(task({ start: [...insn(op.enter, [imm(8)]), ...start], run })).live).toEqual([]);
    });

    it('cuts an entry at a jump or call to an unknown place, and spawnedRecords refuses it', () => {
        const jump = task({ start: fn([...unknownInto(local(-4)), ...insn(op.jmp, [local(-4)])]) });
        expect(cutOf(jump)).toEqual(['start']);
        expect(() => spawnedRecords(jump, 0)).toThrow(/couldn't follow every path of start \(an unknown jump, call or return at 0x/);
        /* START's enter is 4 bytes and the query 18: the call is at 0x36 */
        const call = task({ start: fn([...unknownInto(local(-4)), ...insn(op.call, [local(-4)])]) });
        expect(traceTask(call, 0, () => {}).cut).toEqual(new Map([['start', 'an unknown jump, call or return at 0x36']]));
    });

    it('refuses a frame of unknown size, and reads a division by zero as unknown', () => {
        expect(() => cutOf(task({ start: fn([]), run: [...unknownInto(local(-4)), ...insn(op.enter, [local(-4)])] }))).toThrow(/a frame of unknown size/);
        const div = [...insn(op.div, [local(-4), imm(5), imm(0)]), ...insn(op.add, [local(-4), local(-4), imm(0x2005)]), ...spawn(local(-4))];
        expect(ids(task({ start: fn(div) })).live).toEqual([]);
    });

    it("reads a command's class from its low half only", () => {
        /* a sign-extended word: a long immediate with the high half set */
        expect([commandClass(0x30f4), commandClass(0xffff40f4), commandClass(0x12005)]).toEqual([3, 4, 2]);
    });

    it('refuses an opcode past the table', () => {
        expect(() => disassemble(task({ start: [0x00, 0x3f] }))).toThrow(/opcode 63/);
    });
});
