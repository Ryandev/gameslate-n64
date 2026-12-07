import { OFFSETS as O, SIZES } from './addresses.js';

/* Hand-made task scripts for the tests (docs/formats/script.md), laid out by addresses.ts. */

/* operand modes and opcodes (docs/formats/script.md) */
export const FRAME = 0;
export const BSS = 1;
export const IMM = 4;
export const RESULT = 5;
export const BUILTIN = 6;
export const op = { add: 1, div: 4, mov: 14, jmp: 15, jz: 16, slt: 18, seq: 22, push: 24, call: 25, enter: 27, ret: 28, stx: 30 };

export type Arg = [mode: number, value: number];
/** one instruction: its word, then a halfword per operand (a word for a long first immediate) */
export function insn(code: number, args: readonly Arg[], long = false): number[] {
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
export const imm = (v: number): Arg => [IMM, v];
export const local = (off: number): Arg => [FRAME, off];
export const bss = (off: number): Arg => [BSS, off];
export const spawn = (cmd: Arg) => [...insn(op.push, [cmd]), ...insn(op.call, [[BUILTIN, 3]])];
export const fn = (body: number[]) => [...insn(op.enter, [imm(8)]), ...body, ...insn(op.ret, [])];

/** a task file: the 0x20-byte header, then the entries' code back to back (START first), no data */
export function task(entries: { start: number[]; init?: number[]; run?: number[]; done?: number[] }): Uint8Array {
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
/* command(cmd, opcode, a[0..]): pushed last to first, so args[0] is the command word */
export const command = (word: number, opcode: number, params: Arg[] = []) => [
    ...[...params].reverse().flatMap(p => insn(op.push, [p])),
    ...insn(op.push, [imm(opcode)]),
    ...insn(op.push, [imm(word)]),
    ...insn(op.call, [[BUILTIN, 6]]),
];
