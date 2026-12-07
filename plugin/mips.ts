/*
 * Just enough MIPS decoding for the gated tests to check what a piece of the game's code does
 * (its immediates, the globals it loads and stores, the routines it calls) instead of committing
 * its instruction words. Tests only: nothing in the live bundle imports it.
 */

const OP = { beq: 0x04, jal: 0x03, addiu: 0x09, slti: 0x0a, andi: 0x0c, lui: 0x0f, lb: 0x20, lbu: 0x24, lh: 0x21, lhu: 0x25, lw: 0x23, sb: 0x28, sh: 0x29, sw: 0x2b } as const;
const OP_NAMES: ReadonlyMap<number, string> = new Map(Object.entries(OP).map(([name, op]) => [op, name]));
const LOADS: readonly number[] = [OP.lb, OP.lbu, OP.lh, OP.lw];
const STORES: readonly number[] = [OP.sb, OP.sh, OP.sw];
const S16_SIGN = 0x8000;
const S16_RANGE = 0x10000;
const JUMP_FIELD = 0x03ffffff;
const SEGMENT = 0xf0000000;
const WORD = 4;

/** An I-type instruction's fields. */
export interface Itype {
    op: number;
    rs: number;
    rt: number;
    /** the signed 16-bit immediate */
    imm: number;
}

export function decodeItype(word: number): Itype {
    const raw = word & 0xffff;
    return { op: word >>> 26, rs: (word >>> 21) & 31, rt: (word >>> 16) & 31, imm: raw >= S16_SIGN ? raw - S16_RANGE : raw };
}

/** Which instruction an I-type word is, of those the tests name: `li` is addiu from register 0. */
export function itypeName(word: number): 'li' | 'addiu' | 'slti' | 'other' {
    const { op, rs } = decodeItype(word);
    if (op === OP.addiu) return rs === 0 ? 'li' : 'addiu';
    return op === OP.slti ? 'slti' : 'other';
}

/** The instruction a word is, by its opcode alone, of those named here (`addiu` from register 0 included). */
export function opName(word: number): string {
    return OP_NAMES.get(word >>> 26) ?? 'other';
}

/** What a straight run of code does with globals, up to its first unconditional branch. */
export interface CodeEffects {
    loads: number[];
    stores: number[];
    calls: number[];
    /** `li` immediates, in order */
    lis: number[];
    /** `addiu` immediates to a register other than 0, in order */
    adds: number[];
    /** `slti` immediates, in order */
    sltis: number[];
}

/**
 * Walks from `start` (a RAM address) in address order to its first `b` (beq zero, zero) past
 * `skipBranches` of them, at most `limit` instructions, `word(address)` reading the code. A global
 * is a `lui` high half plus the offset of the load or store through that register.
 */
export function codeEffects(word: (address: number) => number, start: number, limit: number, skipBranches = 0): CodeEffects {
    let branches = 0;
    const out: CodeEffects = { loads: [], stores: [], calls: [], lis: [], adds: [], sltis: [] };
    const high = new Map<number, number>();
    for (let i = 0; i < limit; i++) {
        const at = start + i * WORD;
        const w = word(at);
        const d = decodeItype(w);
        if (d.op === OP.beq && d.rs === 0 && d.rt === 0 && branches++ === skipBranches) return out;
        if (d.op === OP.jal) out.calls.push(((at & SEGMENT) | ((w & JUMP_FIELD) * WORD)) >>> 0);
        else if (d.op === OP.lui) high.set(d.rt, (d.imm & 0xffff) * S16_RANGE);
        else if (d.op === OP.slti) out.sltis.push(d.imm);
        else if (d.op === OP.addiu) (d.rs === 0 ? out.lis : out.adds).push(d.imm);
        const base = high.get(d.rs);
        if (base !== undefined && (LOADS.includes(d.op) || STORES.includes(d.op))) (LOADS.includes(d.op) ? out.loads : out.stores).push((base + d.imm) >>> 0);
        /* a load replaces the register's high half; a store keeps it */
        if (LOADS.includes(d.op) || (d.op === OP.addiu && d.rt !== 0)) high.delete(d.rt);
    }
    throw new Error(`no branch within ${limit} instructions of 0x${start.toString(16)}`);
}
