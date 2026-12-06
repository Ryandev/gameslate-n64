/*! Derived from sholdee/conker-decomp (MIT, Copyright (c) 2026 sholdee); see THIRD_PARTY_NOTICES.md */
import { OFFSETS as O, SIZES } from './addresses.js';

/*
 * A reader of Conker's task scripts (bank 0x14, one task per id). The ROM-gated tests use it to find
 * which task brings out which spawn record; the extractor (later-water.ts) to find which task turns
 * on and places water. live.ts doesn't import it. The instruction set is the decomp's docs/formats/script.md, from the hand-written
 * interpreter (game/Script/ScriptInterp/scriptinterp.s, script_runTask):
 * - a u16 word: bits 0-5 the opcode, bit 6 a 32-bit first immediate, bits 13-15, 10-12 and 7-9 the
 *   addressing modes of operands 1-3; gScriptOperandSlots[op] (rotatearoundy.c) is 1 + the operand
 *   count; each operand is a halfword after the word (the long immediate a word);
 * - modes: 0 a frame word (fp + off), 1 a BSS word, 2 a data address, 3/4/6 an immediate, 5 the
 *   result register;
 * - builtin calls (mode 6 target) take their arguments from the stack, args[0] the last pushed:
 *   3 `start` (class 2: script_spawnActor of the record whose unique id is the command's low 12
 *   bits), 4 `end`, 5 `query`, 6 `command`; a command word's bits 12-15 are its class.
 *
 * The run is abstract: a value is a number or unknown (null). A branch on an unknown value takes
 * both ways; a builtin returns unknown, except TASK_QUERY_LEVEL, which is the level the task runs
 * in (tasks such as the bees' bring out other records by level). The BSS starts zeroed
 * (script_allocTaskBss) and is carried from START to INIT to RUN, which runs again until its BSS
 * settles; a slot two paths leave different is unknown. DONE runs twice: on that BSS, as when the
 * task is done during play, and on a zeroed one (`loadDone`), as a level load runs it for a task
 * already done (script_getTask with reload skips START; script_runTasks runs only DONE). A call
 * reached past a branch on an unknown value is `guarded`: the run can't say it always happens. Each instruction is visited a bounded
 * number of times per entry, so a loop on an unknown bound ends.
 */

/* gScriptOperandSlots: 1 + the operand count, per opcode */
const OPERAND_SLOTS = [1, 4, 4, 4, 4, 4, 3, 3, 3, 4, 4, 4, 4, 4, 3, 2, 3, 3, 4, 4, 4, 4, 4, 4, 2, 2, 2, 2, 1, 4, 4];
const OP = {
    add: 1, sub: 2, mul: 3, div: 4, mod: 5, neg: 6, lnot: 7, not: 8, and: 9, or: 10, xor: 11, shl: 12, sar: 13, mov: 14,
    jmp: 15, jz: 16, jnz: 17, slt: 18, sgt: 19, sle: 20, sge: 21, seq: 22, sne: 23, push: 24, call: 25, retv: 26, enter: 27, ret: 28, ldx: 29, stx: 30,
} as const;
const MODE = { frame: 0, bss: 1, data: 2, result: 5, builtin: 6 } as const;
const isImmediate = (mode: number) => mode === 3 || mode === 4 || mode === 6;

/* the IdRecord header, then the START entry's code */
const DATA_OFFSET_AT = O['IdRecord.DataOffset'];
const ENTRY_AT = { init: O['IdRecord.InitOffset'], run: O['IdRecord.RunOffset'], purge: O['IdRecord.PurgeOffset'], done: O['IdRecord.DoneOffset'] } as const;
const CODE_START = SIZES.IdRecord;
export type TaskEntry = 'start' | 'init' | 'run' | 'purge' | 'done' | 'loadDone';

export const BUILTIN_START = 3;
export const BUILTIN_QUERY = 5;
export const BUILTIN_COMMAND = 6;
const CLASS_SHIFT = 12;
const ID_MASK = 0xfff;
export const CLASS_ACTOR = 2;
export const CLASS_OBJECT = 3;
export const CLASS_ZONE = 4;
const CLASS_TASK = 5;
/* enum TaskQuery (US): TASK_QUERY_LEVEL */
const TASK_QUERY_LEVEL = 28;

export interface Operand {
    mode: number;
    value: number;
}
export interface Insn {
    pc: number;
    op: number;
    ops: Operand[];
}

/** The instructions of a task file, from 0x20 to its data (or its end). */
export function disassemble(file: Uint8Array): Insn[] {
    const v = new DataView(file.buffer, file.byteOffset, file.byteLength);
    const end = v.getUint16(DATA_OFFSET_AT) || file.length;
    const out: Insn[] = [];
    for (let pc: number = CODE_START; pc < end; ) {
        const word = v.getUint16(pc);
        const op = word & 0x3f;
        const slots = OPERAND_SLOTS[op];
        if (slots === undefined || op === 0) throw new Error(`task script: opcode ${op} at 0x${pc.toString(16)}`);
        let long = (word & 0x40) !== 0;
        let at = pc + 2;
        const ops = [13, 10, 7].slice(0, slots - 1).map((shift): Operand => {
            const mode = (word >> shift) & 7;
            if (isImmediate(mode) && long) {
                long = false;
                at += 4;
                return { mode, value: v.getInt32(at - 4) };
            }
            at += 2;
            return { mode, value: v.getInt16(at - 2) };
        });
        if (at > end) throw new Error(`task script: the instruction at 0x${pc.toString(16)} runs past 0x${end.toString(16)}`);
        out.push({ pc, op, ops });
        pc = at;
    }
    return out;
}

type Value = number | null;
type Bss = Map<number, Value>;

export interface ScriptCall {
    builtin: number;
    /** args[0] is the last word pushed */
    args: Value[];
    entry: TaskEntry;
    /** reached past a branch on an unknown value */
    guarded: boolean;
}

const STACK_TOP = 0x17fc;
const VISITS_PER_INSN = 64;
const STEPS_PER_ENTRY = 200_000;
const RUN_PASSES = 4;
const ARGS_SEEN = 8;

interface Frame {
    pc: number;
    fp: number;
    sp: number;
    result: Value;
    stack: Map<number, Value>;
    bss: Bss;
    /* sp before each script call's pushes, to restore on return */
    calls: number[];
    guarded: boolean;
}

const bssRead = (bss: Bss, at: number): Value => (bss.has(at) ? (bss.get(at) ?? null) : 0);

function join(a: Bss, b: Bss): Bss {
    const out: Bss = new Map();
    for (const k of new Set([...a.keys(), ...b.keys()])) {
        const x = bssRead(a, k);
        out.set(k, x === bssRead(b, k) ? x : null);
    }
    return out;
}
const sameBss = (a: Bss, b: Bss) => [...new Set([...a.keys(), ...b.keys()])].every(k => bssRead(a, k) === bssRead(b, k));

const binary: Partial<Record<number, (a: number, b: number) => number>> = {
    [OP.add]: (a, b) => a + b,
    [OP.sub]: (a, b) => a - b,
    [OP.mul]: (a, b) => Math.imul(a, b),
    [OP.div]: (a, b) => (b === 0 ? 0 : Math.trunc(a / b)),
    [OP.mod]: (a, b) => (b === 0 ? 0 : a % b),
    [OP.and]: (a, b) => a & b,
    [OP.or]: (a, b) => a | b,
    [OP.xor]: (a, b) => a ^ b,
    [OP.shl]: (a, b) => a << b,
    [OP.sar]: (a, b) => a >> b,
    [OP.slt]: (a, b) => +(a < b),
    [OP.sgt]: (a, b) => +(a > b),
    [OP.sle]: (a, b) => +(a <= b),
    [OP.sge]: (a, b) => +(a >= b),
    [OP.seq]: (a, b) => +(a === b),
    [OP.sne]: (a, b) => +(a !== b),
};

/** Every builtin call a task's entries can make running in `level`, with the arguments the run knows. */
export function traceTask(file: Uint8Array, level: number, onCall: (call: ScriptCall) => void): void {
    const insns = disassemble(file);
    const byPc = new Map(insns.map((insn, i) => [insn.pc, { insn, next: insns[i + 1]?.pc ?? -1 }]));
    const v = new DataView(file.buffer, file.byteOffset, file.byteLength);
    const run = (entry: TaskEntry, start: number, bss: Bss): Bss => {
        const exits: Bss[] = [];
        const visits = new Map<number, number>();
        let steps = 0;
        const work: Frame[] = [{ pc: start, fp: STACK_TOP, sp: STACK_TOP, result: null, stack: new Map(), bss: new Map(bss), calls: [], guarded: false }];
        for (let s = work.pop(); s; s = work.pop()) {
            for (;;) {
                const at = byPc.get(s.pc);
                if (!at) throw new Error(`task script: no instruction at 0x${s.pc.toString(16)}`);
                const seen = (visits.get(s.pc) ?? 0) + 1;
                visits.set(s.pc, seen);
                if (seen > VISITS_PER_INSN || ++steps > STEPS_PER_ENTRY) break;
                const next = step(s, at.insn, at.next, entry);
                if (next === 'exit') {
                    exits.push(s.bss);
                    break;
                }
                if (next === 'stop') break;
                if (next) work.push(next);
            }
        }
        return exits.reduce(join, exits[0] ?? bss);
    };
    const step = (s: Frame, insn: Insn, next: number, entry: TaskEntry): 'exit' | 'stop' | Frame | null => {
        const [d, a, b] = insn.ops;
        const slot = (o: Operand): { kind: 'stack' | 'bss'; at: number } | null =>
            o.mode === MODE.frame ? { kind: 'stack', at: s.fp + o.value } : o.mode === MODE.bss ? { kind: 'bss', at: o.value } : null;
        const read = (o: Operand | undefined): Value => {
            if (!o) throw new Error(`task script: a missing operand at 0x${insn.pc.toString(16)}`);
            if (o.mode === MODE.result) return s.result;
            if (o.mode === MODE.data) return null;
            const at = slot(o);
            if (!at) return o.value;
            return at.kind === 'bss' ? bssRead(s.bss, at.at) : (s.stack.get(at.at) ?? null);
        };
        const write = (o: Operand | undefined, value: Value) => {
            if (!o) throw new Error(`task script: a missing operand at 0x${insn.pc.toString(16)}`);
            if (o.mode === MODE.result) s.result = value;
            const at = slot(o);
            if (at?.kind === 'bss') s.bss.set(at.at, value);
            else if (at) s.stack.set(at.at, value);
        };
        /* a word index into a frame or BSS array: unknown index, unknown word (and a store forgets the whole BSS) */
        const indexed = (base: Operand | undefined, index: Value): Operand | null =>
            base && index !== null && (base.mode === MODE.frame || base.mode === MODE.bss) ? { mode: base.mode, value: base.value + 4 * index } : null;
        s.pc = next;
        const fn = binary[insn.op];
        if (fn) {
            const [x, y] = [read(a), read(b)];
            write(d, x === null || y === null ? null : fn(x, y) | 0);
            return null;
        }
        switch (insn.op) {
            case OP.neg:
            case OP.lnot:
            case OP.not: {
                const x = read(a);
                write(d, x === null ? null : insn.op === OP.neg ? -x : insn.op === OP.not ? ~x : +(x === 0));
                return null;
            }
            case OP.mov:
                write(d, read(a));
                return null;
            case OP.ldx: {
                const from = indexed(a, read(b));
                write(d, from ? read(from) : null);
                return null;
            }
            case OP.stx: {
                const to = indexed(a, read(b));
                if (to) write(to, read(d));
                else if (a?.mode === MODE.bss) for (const k of s.bss.keys()) s.bss.set(k, null);
                return null;
            }
            case OP.push:
                s.sp -= 4;
                s.stack.set(s.sp, read(d));
                return null;
            case OP.jmp: {
                const to = read(d);
                if (to === null) return 'stop';
                s.pc = to;
                return null;
            }
            case OP.jz:
            case OP.jnz: {
                const [c, to] = [read(d), read(a)];
                if (to === null) return 'stop';
                if (c === null) {
                    s.guarded = true;
                    return { ...s, pc: to, stack: new Map(s.stack), bss: new Map(s.bss), calls: [...s.calls] };
                }
                if ((c === 0) === (insn.op === OP.jz)) s.pc = to;
                return null;
            }
            case OP.call: {
                if (!d) throw new Error(`task script: a call with no target at 0x${insn.pc.toString(16)}`);
                if (d.mode === MODE.builtin) {
                    const args = Array.from({ length: ARGS_SEEN }, (_, i) => (s.sp + 4 * i < STACK_TOP ? (s.stack.get(s.sp + 4 * i) ?? null) : null));
                    onCall({ builtin: d.value, args, entry, guarded: s.guarded });
                    const [cmd, opcode] = args;
                    s.result = d.value === BUILTIN_QUERY && cmd !== null && cmd !== undefined && cmd >> CLASS_SHIFT === CLASS_TASK && opcode === TASK_QUERY_LEVEL ? level : null;
                    return null;
                }
                s.calls = [...s.calls, s.sp];
                s.sp -= 4;
                s.stack.set(s.sp, next);
                s.pc = d.value;
                return null;
            }
            case OP.enter:
                s.sp -= 4;
                s.stack.set(s.sp, s.fp);
                s.fp = s.sp;
                s.sp -= read(d) ?? 0;
                return null;
            case OP.retv:
                s.result = read(d);
                return ret(s);
            case OP.ret:
                return ret(s);
            default:
                throw new Error(`task script: opcode ${insn.op} at 0x${insn.pc.toString(16)}`);
        }
    };
    const ret = (s: Frame): 'exit' | 'stop' | null => {
        s.sp = s.fp;
        const fp = s.stack.get(s.sp);
        s.sp += 4;
        if (s.calls.length === 0) return 'exit';
        const pc = s.stack.get(s.sp);
        if (fp === null || fp === undefined || pc === null || pc === undefined) return 'stop';
        s.fp = fp;
        s.pc = pc;
        s.sp = s.calls[s.calls.length - 1] ?? STACK_TOP;
        s.calls = s.calls.slice(0, -1);
        return null;
    };
    const entryAt = (e: keyof typeof ENTRY_AT) => v.getUint16(ENTRY_AT[e]);
    const afterStart = run('start', CODE_START, new Map());
    let bss = run('init', entryAt('init'), afterStart);
    for (let pass = 0; pass < RUN_PASSES; pass++) {
        const after = join(bss, run('run', entryAt('run'), bss));
        if (sameBss(after, bss)) break;
        bss = after;
    }
    run('purge', entryAt('purge'), bss);
    run('done', entryAt('done'), bss);
    run('loadDone', entryAt('done'), new Map());
}

/** The spawn record ids (unique_id) a task brings out with `start` in `level`, apart by whether only its DONE entry does. */
export function spawnedRecords(file: Uint8Array, level: number): { live: Set<number>; done: Set<number> } {
    const live = new Set<number>();
    const done = new Set<number>();
    traceTask(file, level, ({ builtin, args: [cmd], entry }) => {
        if (builtin !== BUILTIN_START || cmd === null || cmd === undefined || (cmd & 0xffff) >> CLASS_SHIFT !== CLASS_ACTOR) return;
        (entry === 'done' || entry === 'loadDone' ? done : live).add(cmd & ID_MASK);
    });
    return { live, done };
}

/** A command a task gives an object (by unique_id) or a zone (by index). */
export interface TargetCommand {
    entry: TaskEntry;
    target: 'object' | 'zone';
    id: number;
    opcode: number;
    /** the command's parameters (cmd->a[0..]), unknown as null */
    params: Value[];
    guarded: boolean;
}

/** The commands a task's entries give objects and zones in `level`, each once. */
export function targetCommands(file: Uint8Array, level: number): TargetCommand[] {
    const seen = new Map<string, TargetCommand>();
    traceTask(file, level, ({ builtin, args: [cmd, opcode, ...params], entry, guarded }) => {
        if (builtin !== BUILTIN_COMMAND || cmd === null || cmd === undefined || opcode === null || opcode === undefined) return;
        const cls = (cmd & 0xffff) >> CLASS_SHIFT;
        if (cls !== CLASS_OBJECT && cls !== CLASS_ZONE) return;
        const command: TargetCommand = { entry, target: cls === CLASS_OBJECT ? 'object' : 'zone', id: cmd & ID_MASK, opcode, params, guarded };
        const key = JSON.stringify(command);
        if (!seen.has(key)) seen.set(key, command);
    });
    return [...seen.values()];
}
