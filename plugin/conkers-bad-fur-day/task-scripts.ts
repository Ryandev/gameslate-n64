/*! Derived from sholdee/conker-decomp (MIT, Copyright (c) 2026 sholdee); see THIRD_PARTY_NOTICES.md */
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';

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
 * The run is abstract: a value is a number or unknown (null), and unknown is never read as known.
 * A branch on an unknown value takes both ways; a builtin returns unknown, except TASK_QUERY_LEVEL,
 * which is the level the task runs in (tasks such as the bees' bring out other records by level).
 * The BSS starts zeroed (script_allocTaskBss) and is carried from START to INIT to RUN, which runs
 * again until its BSS settles (else the BSS is unknown); a slot two paths leave different is
 * unknown, and a store at an unknown index makes the whole region unknown. DONE runs twice: on that
 * BSS, as when the task is done during play, and on a zeroed one (`loadDone`), as a level load runs
 * it for a task already done (script_getTask with reload skips START; script_runTasks runs only
 * DONE). A call reached past a branch on an unknown value is `guarded`: the run can't say it always
 * happens.
 *
 * The interpreter leaves a builtin's arguments on the stack (`ret` resets sp); nothing reads them
 * after the call, so the run pops them, as it pops a script function's arguments on its return,
 * and a loop's frame stays put. A builtin gets only the words pushed for it (gScriptPushCount).
 *
 * Each instruction is first followed exactly, path by path, up to EXACT_VISITS times an entry (a
 * loop over known ids runs to its bound); past that, the states reaching it in one call context
 * are joined, and a path that brings nothing new ends there, so a loop on an unknown bound ends. A
 * path the run can't follow (a jump, call or return to an unknown place, or past the step cap)
 * marks its entry `cut`: what that entry does is then not all known.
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

/** A BSS: known words, and what every other word reads (0 until a store at an unknown index). */
interface Bss {
    words: Map<number, Value>;
    rest: 0 | null;
}
const zeroedBss = (): Bss => ({ words: new Map(), rest: 0 });
const unknownBss = (): Bss => ({ words: new Map(), rest: null });
const copyBss = (b: Bss): Bss => ({ words: new Map(b.words), rest: b.rest });
const bssRead = (bss: Bss, at: number): Value => (bss.words.has(at) ? (bss.words.get(at) ?? null) : bss.rest);

function join(a: Bss, b: Bss): Bss {
    const out: Bss = { words: new Map(), rest: a.rest === b.rest ? a.rest : null };
    for (const k of new Set([...a.words.keys(), ...b.words.keys()])) {
        const x = bssRead(a, k);
        out.words.set(k, x === bssRead(b, k) ? x : null);
    }
    return out;
}
const sameBss = (a: Bss, b: Bss) => a.rest === b.rest && [...new Set([...a.words.keys(), ...b.words.keys()])].every(k => bssRead(a, k) === bssRead(b, k));

export interface ScriptCall {
    builtin: number;
    /** the words pushed for the call (gScriptCmdWordCount of them), args[0] the last */
    args: Value[];
    entry: TaskEntry;
    /** reached past a branch on an unknown value */
    guarded: boolean;
}

/** What a trace found: the entries a path of which it couldn't follow, each with the first reason. */
export interface TraceResult {
    cut: ReadonlyMap<TaskEntry, string>;
}

const STACK_TOP = 0x17fc;
const EXACT_VISITS = 64;
const STEPS_PER_ENTRY = 200_000;
const RUN_PASSES = 8;

interface Frame {
    pc: number;
    fp: number;
    sp: number;
    result: Value;
    stack: Map<number, Value>;
    bss: Bss;
    /* each script-to-script call in progress: sp before its argument pushes, which the callee's return puts back, and the pc it returns to */
    calls: { sp: number; to: number }[];
    /* words pushed since the last call (gScriptPushCount) */
    pushes: number;
    guarded: boolean;
}

const copyFrame = (s: Frame): Frame => ({ ...s, stack: new Map(s.stack), bss: copyBss(s.bss), calls: [...s.calls] });

/** Two frames of one call context joined; `changed` says whether `b` brought anything `a` lacked. */
function joinFrames(a: Frame, b: Frame): { frame: Frame; changed: boolean } {
    const stack = new Map<number, Value>();
    for (const [k, x] of a.stack) if (b.stack.get(k) === x) stack.set(k, x);
    const bss = join(a.bss, b.bss);
    const result = a.result === b.result ? a.result : null;
    const guarded = a.guarded || b.guarded;
    const changed = stack.size !== a.stack.size || !sameBss(bss, a.bss) || result !== a.result || guarded !== a.guarded;
    return { frame: { ...a, stack, bss, result, guarded, calls: [...a.calls] }, changed };
}

/** A command or query word's class: bits 12-15 of its low half. */
export const commandClass = (cmd: number) => (cmd & 0xffff) >> CLASS_SHIFT;

const binary: Partial<Record<number, (a: number, b: number) => Value>> = {
    [OP.add]: (a, b) => a + b,
    [OP.sub]: (a, b) => a - b,
    [OP.mul]: (a, b) => Math.imul(a, b),
    /* the interpreter's divide by zero isn't read: unknown */
    [OP.div]: (a, b) => (b === 0 ? null : Math.trunc(a / b)),
    [OP.mod]: (a, b) => (b === 0 ? null : a % b),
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
export function traceTask(file: Uint8Array, level: number, onCall: (call: ScriptCall) => void): TraceResult {
    const insns = disassemble(file);
    const byPc = new Map(insns.map((insn, i) => [insn.pc, { insn, next: insns[i + 1]?.pc ?? -1 }]));
    const v = new DataView(file.buffer, file.byteOffset, file.byteLength);
    const cut = new Map<TaskEntry, string>();
    const cutAt = (entry: TaskEntry, why: string) => {
        if (!cut.has(entry)) cut.set(entry, why);
    };
    const run = (entry: TaskEntry, start: number, bss: Bss): Bss => {
        const exits: Bss[] = [];
        const visits = new Map<number, number>();
        const joined = new Map<string, Frame>();
        let steps = 0;
        const work: Frame[] = [{ pc: start, fp: STACK_TOP, sp: STACK_TOP, result: null, stack: new Map(), bss: copyBss(bss), calls: [], pushes: 0, guarded: false }];
        for (let s = work.pop(); s; s = work.pop()) {
            for (;;) {
                const at = byPc.get(s.pc);
                if (!at) throw new Error(`task script: no instruction at 0x${s.pc.toString(16)}`);
                if (++steps > STEPS_PER_ENTRY) {
                    cutAt(entry, `past ${STEPS_PER_ENTRY} steps`);
                    break;
                }
                const seen = (visits.get(s.pc) ?? 0) + 1;
                visits.set(s.pc, seen);
                if (seen > EXACT_VISITS) {
                    const key = `${s.pc}:${s.fp}:${s.sp}:${s.pushes}:${s.calls.map(c => `${c.sp}/${c.to}`).join(',')}`;
                    const before = joined.get(key);
                    if (before) {
                        const { frame, changed } = joinFrames(before, s);
                        if (!changed) break;
                        s = frame;
                    }
                    joined.set(key, copyFrame(s));
                }
                const pc = s.pc;
                const next = step(s, at.insn, at.next, entry);
                if (next === 'exit') {
                    exits.push(s.bss);
                    break;
                }
                if (next === 'stop') {
                    cutAt(entry, `an unknown jump, call or return at 0x${pc.toString(16)}`);
                    break;
                }
                if (next) work.push(next);
            }
        }
        /* no path reached the end: nothing is known after it */
        const [first, ...rest] = exits;
        return first ? rest.reduce(join, first) : unknownBss();
    };
    const step = (s: Frame, insn: Insn, next: number, entry: TaskEntry): 'exit' | 'stop' | Frame | null => {
        const [d, a, b] = insn.ops;
        const where = `at 0x${insn.pc.toString(16)}`;
        const slot = (o: Operand): { kind: 'stack' | 'bss'; at: number } | null =>
            o.mode === MODE.frame ? { kind: 'stack', at: s.fp + o.value } : o.mode === MODE.bss ? { kind: 'bss', at: o.value } : null;
        const read = (o: Operand | undefined): Value => {
            if (!o) throw new Error(`task script: a missing operand ${where}`);
            if (o.mode === MODE.result) return s.result;
            if (o.mode === MODE.data) return null;
            const at = slot(o);
            if (!at) return o.value;
            return at.kind === 'bss' ? bssRead(s.bss, at.at) : (s.stack.get(at.at) ?? null);
        };
        const write = (o: Operand | undefined, value: Value) => {
            if (!o) throw new Error(`task script: a missing operand ${where}`);
            if (o.mode === MODE.result) s.result = value;
            const at = slot(o);
            if (at?.kind === 'bss') s.bss.words.set(at.at, value);
            else if (at) s.stack.set(at.at, value);
        };
        /* a word index into a frame or BSS array */
        const indexed = (base: Operand | undefined, index: Value): Operand | null =>
            base && index !== null && (base.mode === MODE.frame || base.mode === MODE.bss) ? { mode: base.mode, value: base.value + 4 * index } : null;
        s.pc = next;
        const fn = binary[insn.op];
        if (fn) {
            const [x, y] = [read(a), read(b)];
            const r = x === null || y === null ? null : fn(x, y);
            write(d, r === null ? null : r | 0);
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
                /* a store at an unknown index could land on any word of the region: the BSS, or a local array, any of the frame's locals (under fp, over the saved fp and return pc) */
                else if (a?.mode === MODE.bss) s.bss = unknownBss();
                else if (a?.mode === MODE.frame && a.value < 0) {
                    for (const k of [...s.stack.keys()]) if (k < s.fp) s.stack.set(k, null);
                } else if (a?.mode === MODE.frame) s.stack.clear();
                return null;
            }
            case OP.push:
                s.sp -= 4;
                s.pushes += 1;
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
                    return { ...copyFrame(s), pc: to };
                }
                if ((c === 0) === (insn.op === OP.jz)) s.pc = to;
                return null;
            }
            case OP.call: {
                if (!d) throw new Error(`task script: a call with no target ${where}`);
                if (d.mode === MODE.builtin) {
                    const args = Array.from({ length: s.pushes }, (_, i) => s.stack.get(s.sp + 4 * i) ?? null);
                    onCall({ builtin: d.value, args, entry, guarded: s.guarded });
                    s.sp += 4 * s.pushes;
                    s.pushes = 0;
                    const [cmd, opcode] = args;
                    s.result = d.value === BUILTIN_QUERY && cmd !== null && cmd !== undefined && commandClass(cmd) === CLASS_TASK && opcode === C.TASK_QUERY_LEVEL ? level : null;
                    return null;
                }
                const to = read(d);
                if (to === null) return 'stop';
                s.calls = [...s.calls, { sp: s.sp + 4 * s.pushes, to: next }];
                s.pushes = 0;
                s.sp -= 4;
                s.stack.set(s.sp, next);
                s.pc = to;
                return null;
            }
            case OP.enter: {
                const size = read(d);
                if (size === null) throw new Error(`task script: a frame of unknown size ${where}`);
                s.sp -= 4;
                s.stack.set(s.sp, s.fp);
                s.fp = s.sp;
                s.sp -= size;
                return null;
            }
            case OP.retv:
                s.result = read(d);
                return ret(s);
            case OP.ret:
                return ret(s);
            default:
                throw new Error(`task script: opcode ${insn.op} ${where}`);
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
        s.sp = s.calls[s.calls.length - 1]?.sp ?? STACK_TOP;
        s.pushes = 0;
        s.calls = s.calls.slice(0, -1);
        return null;
    };
    const entryAt = (e: keyof typeof ENTRY_AT) => v.getUint16(ENTRY_AT[e]);
    const afterStart = run('start', CODE_START, zeroedBss());
    let bss = run('init', entryAt('init'), afterStart);
    let settled = false;
    for (let pass = 0; pass < RUN_PASSES && !settled; pass++) {
        const after = join(bss, run('run', entryAt('run'), bss));
        settled = sameBss(after, bss);
        bss = after;
    }
    /* still changing: no word of it is known */
    if (!settled) bss = unknownBss();
    run('purge', entryAt('purge'), bss);
    run('done', entryAt('done'), bss);
    run('loadDone', entryAt('done'), zeroedBss());
    return { cut };
}

/** The spawn record ids (unique_id) a task brings out with `start` in `level`, apart by whether only its DONE entry does, and whether it pays score and sets its own done bit in a running entry. */
export function spawnedRecords(file: Uint8Array, level: number): { live: Set<number>; done: Set<number>; paysAndSetsDone: boolean } {
    const live = new Set<number>();
    const done = new Set<number>();
    let pays = false;
    let setsDone = false;
    const { cut } = traceTask(file, level, ({ builtin, args: [cmd, opcode], entry }) => {
        if (cmd === null || cmd === undefined) return;
        const running = entry !== 'done' && entry !== 'loadDone';
        if (builtin === BUILTIN_START && commandClass(cmd) === CLASS_ACTOR) (running ? live : done).add(cmd & ID_MASK);
        if (builtin === BUILTIN_COMMAND && running && commandClass(cmd) === CLASS_ACTOR && (opcode === C.ACTOR_CMD_ADD_SCORE || opcode === C.ACTOR_CMD_SET_SCORE)) pays = true;
        if (builtin === BUILTIN_COMMAND && running && commandClass(cmd) === CLASS_TASK && opcode === C.TASK_CMD_SET_DONE) setsDone = true;
    });
    if (cut.size > 0) throw new Error(`task script: the run couldn't follow every path of ${[...cut].map(([e, why]) => `${e} (${why})`).join(', ')}`);
    return { live, done, paysAndSetsDone: pays && setsDone };
}

/** A command a task gives an object (by unique_id) or a zone (by index). */
export interface TargetCommand {
    entry: TaskEntry;
    target: 'object' | 'zone';
    id: number;
    opcode: number;
    /** the command's parameters (cmd->a[0..]), as many as were pushed, unknown as null */
    params: Value[];
    guarded: boolean;
}

/** The commands a task's entries give objects and zones in `level`, each once, with the entries the run couldn't follow all of. */
export function targetCommands(file: Uint8Array, level: number): { commands: TargetCommand[]; cut: ReadonlyMap<TaskEntry, string> } {
    const seen = new Map<string, TargetCommand>();
    const { cut } = traceTask(file, level, ({ builtin, args: [cmd, opcode, ...rest], entry, guarded }) => {
        if (builtin !== BUILTIN_COMMAND || cmd === null || cmd === undefined || opcode === null || opcode === undefined) return;
        const cls = commandClass(cmd);
        const target = cls === CLASS_OBJECT ? 'object' : cls === CLASS_ZONE ? 'zone' : null;
        if (!target) return;
        const command: TargetCommand = { entry, target, id: cmd & ID_MASK, opcode, params: rest, guarded };
        const key = JSON.stringify(command);
        if (!seen.has(key)) seen.set(key, command);
    });
    return { commands: [...seen.values()], cut };
}
