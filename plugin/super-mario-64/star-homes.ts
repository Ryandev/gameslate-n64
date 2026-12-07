/*! Derived from n64decomp/sm64 (CC0 1.0, n64decomp contributors) */
import type { Rom } from '../rom.js';

/*
 * Where a giver's code flies its star, read from the player's ROM on their PC: the home is a
 * spawn position, local tier (data-licensing.md), so the repo names only where the code keeps it
 * (a function's symbol and the offset of its call), never the numbers.
 *
 * spawn_default_star(f32 x, f32 y, f32 z) and cur_obj_spawn_star_at_y_offset(x, y, z, offsetY)
 * take x in $f12, y in $f14 and z's bits in $a2 (o32: a float after two floats goes in the third
 * integer register). IDO sets them just before the jal, and in its delay slot, from immediates
 * (lui, ori, addiu, mtc1) or from .rodata (lui of the address's high half, lwc1). So the reader
 * walks back from the call over those set-up instructions only (at most MAX_SETUP, never past the
 * segment's start or into a branch-likely's delay slot, which runs only when the branch is taken),
 * then runs them forward with the delay slot. The run is taken as straight-line code: a branch
 * earlier in the function that lands inside it starts the run at its target, since only what is
 * set from there holds on every path in; a branch from after the call back into the run isn't
 * looked for (none of these calls is in a loop).
 *
 * Each call's offset and its order among the function's calls to that callee were found in the
 * decomp's build (objdump -dr of the object, against its ld map). The reader checks that the word
 * there is a jal to the expected callee and that as many jals to it come before it from the
 * function's start as the order says, so a ROM laid out otherwise, or an offset moved onto a
 * sibling call in the same function (bhv_boo_loop's three Big Boos, bully_act_level_death's two
 * bullies), throws rather than reading another giver's home. Which call is which giver's is the
 * decomp's source order (`line`), which a test ties to the order; nothing here checks the numbers
 * the calls give.
 *
 * The code and its .rodata and .data are in the main segment, which the boot code copies to RAM
 * whole: _mainSegmentStart and _mainSegmentRomStart/RomEnd, linker-script symbols of the US build's
 * map (build/us/sm64.us.map) that the address tool doesn't read, so they are written here.
 */

export type Point = readonly [number, number, number];

export const MAIN_SEGMENT_START = 0x80246000;
export const MAIN_SEGMENT_ROM_START = 0x1000;
export const MAIN_SEGMENT_ROM_END = 0xf5580;

/** One call that spawns a star at a home its arguments give. */
export interface StarCall {
    /** for errors: the function, as the address table names it */
    name: string;
    /** the function's address (SYMBOLS) */
    fn: number;
    /** the jal's offset from it, as the decomp's build has it */
    at: number;
    /** the function it calls (SYMBOLS.spawn_default_star or cur_obj_spawn_star_at_y_offset) */
    callee: number;
    /** how many calls to the callee come before it from the function's start */
    order: number;
    /** the call's line in the decomp's source, for the test that ties `order` to it */
    line: number;
}

const hex = (n: number) => `0x${n.toString(16)}`;
const WORD = 4;
/* far more than any call here sets up: a walk this long has left the call's own set-up */
const MAX_SETUP = 16;

const OP_REGIMM = 0x01;
const OP_J = 0x02;
const OP_JAL = 0x03;
const OP_BEQ = 0x04;
const OP_BGTZ = 0x07;
const OP_BEQL = 0x14;
const OP_BGTZL = 0x17;
const COP1_BC = 0x08;
/* bc1fl/bc1tl: the "likely" bit of a COP1 branch's rt */
const BC1_LIKELY = 0x02;
/* REGIMM's branch rts (bltz, bgez, bltzl, bgezl, and the -al forms) and which are likely */
const REGIMM_BRANCHES: ReadonlySet<number> = new Set([0x00, 0x01, 0x02, 0x03, 0x10, 0x11, 0x12, 0x13]);
const REGIMM_LIKELY: ReadonlySet<number> = new Set([0x02, 0x03, 0x12, 0x13]);
const OP_ADDIU = 0x09;
const OP_ORI = 0x0d;
const OP_LUI = 0x0f;
const OP_COP1 = 0x11;
const OP_LWC1 = 0x31;
const COP1_MTC1 = 0x04;
const NOP = 0;

const REG_A2 = 6;
const FPR_X = 12;
const FPR_Y = 14;

const inMainSegment = (address: number) => {
    const at = address - MAIN_SEGMENT_START + MAIN_SEGMENT_ROM_START;
    return at >= MAIN_SEGMENT_ROM_START && at + WORD <= MAIN_SEGMENT_ROM_END;
};

/** The ROM offset of a main segment address. */
export function mainRomOffset(address: number): number {
    if (!inMainSegment(address)) throw new Error(`${hex(address)} isn't in the main segment`);
    return address - MAIN_SEGMENT_START + MAIN_SEGMENT_ROM_START;
}

export function readMainWord(rom: Rom, address: number): number {
    const at = mainRomOffset(address);
    if (at + WORD > rom.bytes.length) throw new Error(`${hex(address)} is past the ROM's end`);
    return rom.view.getUint32(at);
}

const opOf = (w: number) => w >>> 26;
const rsOf = (w: number) => (w >>> 21) & 0x1f;
const rtOf = (w: number) => (w >>> 16) & 0x1f;
const fsOf = (w: number) => (w >>> 11) & 0x1f;
const simm = (w: number) => (w << 16) >> 16;

/* the instructions IDO sets a call's float arguments up with, and nothing else */
function isSetUp(w: number): boolean {
    const op = opOf(w);
    return w === NOP || op === OP_LUI || op === OP_ORI || op === OP_ADDIU || op === OP_LWC1 || (op === OP_COP1 && rsOf(w) === COP1_MTC1);
}

/* a branch whose delay slot runs only when it is taken */
function isBranchLikely(w: number): boolean {
    const op = opOf(w);
    if (op >= OP_BEQL && op <= OP_BGTZL) return true;
    if (op === OP_REGIMM) return REGIMM_LIKELY.has(rtOf(w));
    return op === OP_COP1 && rsOf(w) === COP1_BC && (rtOf(w) & BC1_LIKELY) !== 0;
}

/** Where a branch or jump at `pc` can go; undefined for any other instruction. */
function branchTarget(w: number, pc: number): number | undefined {
    const op = opOf(w);
    const relative = (pc + WORD + simm(w) * WORD) >>> 0;
    if ((op >= OP_BEQ && op <= OP_BGTZ) || (op >= OP_BEQL && op <= OP_BGTZL)) return relative;
    if (op === OP_REGIMM && REGIMM_BRANCHES.has(rtOf(w))) return relative;
    if (op === OP_COP1 && rsOf(w) === COP1_BC) return relative;
    if (op === OP_J) return (((pc + WORD) & 0xf0000000) | ((w & 0x3ffffff) << 2)) >>> 0;
    return undefined;
}

interface Registers {
    gpr: Map<number, number>;
    fpr: Map<number, number>;
}

function setOrForget(regs: Map<number, number>, reg: number, value: number | undefined): void {
    if (value === undefined) regs.delete(reg);
    else regs.set(reg, value >>> 0);
}

function run(rom: Rom, w: number, { gpr, fpr }: Registers): void {
    const rs = gpr.get(rsOf(w));
    const rt = rtOf(w);
    if (w === NOP) return;
    switch (opOf(w)) {
        case OP_LUI:
            return setOrForget(gpr, rt, (w & 0xffff) << 16);
        case OP_ORI:
            return setOrForget(gpr, rt, rs === undefined ? undefined : rs | (w & 0xffff));
        case OP_ADDIU:
            return setOrForget(gpr, rt, rs === undefined ? undefined : rs + simm(w));
        case OP_LWC1: {
            /* a load from outside the segment (a register the run didn't build) is left unknown:
             * if the call needs it, the missing argument throws */
            const address = rs === undefined ? undefined : (rs + simm(w)) >>> 0;
            return setOrForget(fpr, rt, address === undefined || !inMainSegment(address) ? undefined : readMainWord(rom, address));
        }
        case OP_COP1:
            return setOrForget(fpr, fsOf(w), gpr.get(rt));
        default:
            throw new Error(`unread instruction ${hex(w)}`);
    }
}

const f32 = (bits: number) => {
    const v = new DataView(new ArrayBuffer(WORD));
    v.setUint32(0, bits);
    return v.getFloat32(0);
};

/* how many jals to the callee come before the call, from the function's start */
function callsBefore(rom: Rom, call: StarCall): number {
    const jal = ((OP_JAL << 26) | ((call.callee >>> 2) & 0x3ffffff)) >>> 0;
    let n = 0;
    for (let at = call.fn; at < call.fn + call.at; at += WORD) if (readMainWord(rom, at) === jal) n++;
    return n;
}

/* where the call's set-up starts: the walk back, cut at the last branch target inside it */
function runStart(rom: Rom, fn: number, address: number): number {
    let start = address;
    while (address - start < MAX_SETUP * WORD && start - WORD >= MAIN_SEGMENT_START) {
        const w = readMainWord(rom, start - WORD);
        if (!isSetUp(w)) break;
        /* w is a branch-likely's delay slot: it runs only on the branch, never into the call */
        if (start - 2 * WORD >= MAIN_SEGMENT_START && isBranchLikely(readMainWord(rom, start - 2 * WORD))) break;
        start -= WORD;
    }
    for (let pc = fn; pc < start; pc += WORD) {
        const target = branchTarget(readMainWord(rom, pc), pc);
        if (target !== undefined && target > start && target <= address) start = target;
    }
    return start;
}

/** The home a star call's first three float arguments give, read from the code at the call. */
export function readStarCall(rom: Rom, call: StarCall): Point {
    const address = call.fn + call.at;
    if (mainRomOffset(address) + 2 * WORD > rom.bytes.length) throw new Error(`${call.name}+${hex(call.at)} is past the ROM's end`);
    const jal = readMainWord(rom, address);
    const target = ((address & 0xf0000000) | ((jal & 0x3ffffff) << 2)) >>> 0;
    if (opOf(jal) !== OP_JAL || target !== call.callee) throw new Error(`${call.name}+${hex(call.at)} is ${hex(jal)}, not a jal to ${hex(call.callee)}`);
    const before = callsBefore(rom, call);
    if (before !== call.order) throw new Error(`${call.name}+${hex(call.at)} is call ${before} to ${hex(call.callee)} in the function, not call ${call.order}`);
    const start = runStart(rom, call.fn, address);
    const regs: Registers = { gpr: new Map([[0, 0]]), fpr: new Map() };
    for (let at = start; at < address; at += WORD) run(rom, readMainWord(rom, at), regs);
    const delay = readMainWord(rom, address + WORD);
    if (!isSetUp(delay)) throw new Error(`${call.name}+${hex(call.at)}: the delay slot ${hex(delay)} isn't an argument's set-up`);
    run(rom, delay, regs);
    const [x, y, z] = [regs.fpr.get(FPR_X), regs.fpr.get(FPR_Y), regs.gpr.get(REG_A2)];
    if (x === undefined || y === undefined || z === undefined) throw new Error(`${call.name}+${hex(call.at)}: the code before the call doesn't set all three of x, y and z`);
    return [f32(x), f32(y), f32(z)];
}
