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
 * (lui, ori, mtc1) or from .rodata (lui of the address's high half, lwc1). So the reader walks back
 * from the call over those set-up instructions only, then runs them forward with the delay slot.
 * Each call's offset was found in the decomp's build (objdump -dr of the object, against its ld
 * map), and the reader checks the word there is a jal to the expected function, so a ROM laid out
 * otherwise throws rather than reading the wrong numbers.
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
}

const hex = (n: number) => `0x${n.toString(16)}`;
const WORD = 4;
/* far more than any call here sets up: a walk this long has left the call's own set-up */
const MAX_SETUP = 16;

const OP_JAL = 0x03;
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

/** The ROM offset of a main segment address. */
export function mainRomOffset(address: number): number {
    const at = address - MAIN_SEGMENT_START + MAIN_SEGMENT_ROM_START;
    if (at < MAIN_SEGMENT_ROM_START || at + WORD > MAIN_SEGMENT_ROM_END) throw new Error(`${hex(address)} isn't in the main segment`);
    return at;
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
        case OP_LWC1:
            return setOrForget(fpr, rt, rs === undefined ? undefined : readMainWord(rom, (rs + simm(w)) >>> 0));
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

/** The home a star call's first three float arguments give, read from the code at the call. */
export function readStarCall(rom: Rom, call: StarCall): Point {
    const address = call.fn + call.at;
    const jal = readMainWord(rom, address);
    const target = ((address & 0xf0000000) | ((jal & 0x3ffffff) << 2)) >>> 0;
    if (opOf(jal) !== OP_JAL || target !== call.callee) throw new Error(`${call.name}+${hex(call.at)} is ${hex(jal)}, not a jal to ${hex(call.callee)}`);
    let start = address;
    while (address - start < MAX_SETUP * WORD && isSetUp(readMainWord(rom, start - WORD))) start -= WORD;
    const regs: Registers = { gpr: new Map([[0, 0]]), fpr: new Map() };
    for (let at = start; at < address; at += WORD) run(rom, readMainWord(rom, at), regs);
    const delay = readMainWord(rom, address + WORD);
    if (!isSetUp(delay)) throw new Error(`${call.name}+${hex(call.at)}: the delay slot ${hex(delay)} isn't an argument's set-up`);
    run(rom, delay, regs);
    const [x, y, z] = [regs.fpr.get(FPR_X), regs.fpr.get(FPR_Y), regs.gpr.get(REG_A2)];
    if (x === undefined || y === undefined || z === undefined) throw new Error(`${call.name}+${hex(call.at)}: the code before the call doesn't set all three of x, y and z`);
    return [f32(x), f32(y), f32(z)];
}
