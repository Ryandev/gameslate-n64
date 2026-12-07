import type { Rom } from '../rom.js';
import { readMainfsFile, type MainfsLayout } from '../hudson-mainfs.js';
import type { Vec3 } from '../topdown.js';

/*
 * Mario Party's board spaces, read from the player's US ROM (`CLBE.0`) the way `LoadBoardSpaces`
 * (`src/engine/spaces.c`) loads them: `DataRead((0xA << 16) | file)`, then six u16s (the space
 * count, two chain counts, and the offsets of the space records and of the two chain tables),
 * 16-byte space records (u16 flags, u16 type, x, y, z as f32) and chain tables of u16 offsets
 * from the table's own start to a u16 length and that many u16 space indices. The game multiplies
 * each coordinate by 5, and `func_8004CB70` copies the result into `player_obj->coords`.
 */

/* boot's `DataInit(0x31C7E0)` (the `lui a0,0x32; addiu a0,a0,-0x3820` before `jal DataInit` at ROM 0x3C014) */
export const MP1_MAINFS: MainfsLayout = { romOffset: 0x31c7e0, dirCount: 73 };
/* `LoadBoardSpaces(0xA, file)` in func_80056A08 */
const BOARD_DIR = 0xa;
const WORLD_PER_RAW = 5;
const HEADER_BYTES = 12;
const SPACE_BYTES = 16;
/* the boards hold 35..134 spaces and 1..21 chains; the counts are u16, so a wrong read is huge */
const MAX_SPACES = 512;
const MAX_CHAINS = 128;
/* raw coordinates span about ±640 on every board */
const MAX_RAW_COORD = 4096;

/** `enum SpaceTypes` (`include/spaces.h`). */
export const SPACE_TYPE = {
    invisible: 0,
    blue: 1,
    red: 2,
    minigame: 3,
    happening: 4,
    star: 5,
    chance: 6,
    start: 7,
    mushroom: 8,
    bowser: 9,
} as const;
const SPACE_TYPE_TOTAL = 10;

/** The flag set the source streams on a board: each space's type now (`BoardSpace.spaceType & 0xF`), by space index. */
export const LIVE_SPACE_TYPES = 'spaceTypes';

export interface Mp1Space {
    /** the record's first u16 (`BoardSpace.unk2`); nothing the decomp names reads it */
    flags: number;
    type: number;
    /** world units, as the game holds them after `LoadBoardSpaces` scales the record by 5 */
    pos: Vec3;
}

export interface Mp1BoardSpaces {
    spaces: Mp1Space[];
    /** the first chain table (`D_800D810C`): empty on every board of the US ROM */
    spareChains: number[][];
    /** the chains `GetAbsSpaceIndexFromChainSpaceIndex` walks (`D_800D8110`) */
    chains: number[][];
}

function readChains(v: DataView, tableOff: number, count: number, spaceCount: number, label: string): number[][] {
    if (count > MAX_CHAINS || tableOff + count * 2 > v.byteLength) throw new Error(`${label}: bad chain table (${count} at ${tableOff})`);
    return Array.from({ length: count }, (_, c) => {
        const at = tableOff + v.getUint16(tableOff + c * 2);
        if (at + 2 > v.byteLength) throw new Error(`${label}: chain ${c} past end`);
        const len = v.getUint16(at);
        if (len === 0 || at + 2 + len * 2 > v.byteLength) throw new Error(`${label}: chain ${c} has bad length ${len}`);
        return Array.from({ length: len }, (_, k) => {
            const index = v.getUint16(at + 2 + k * 2);
            if (index >= spaceCount) throw new Error(`${label}: chain ${c}[${k}] is space ${index} of ${spaceCount}`);
            return index;
        });
    });
}

/** A decoded board-spaces file, parsed; throws on anything out of shape. */
export function parseBoardSpaces(bytes: Uint8Array, label: string): Mp1BoardSpaces {
    if (bytes.length < HEADER_BYTES) throw new Error(`${label}: board header too short`);
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = v.getUint16(0);
    const spacesOff = v.getUint16(6);
    if (count === 0 || count > MAX_SPACES || spacesOff + count * SPACE_BYTES > bytes.length)
        throw new Error(`${label}: bad space count ${count}`);
    const spaces = Array.from({ length: count }, (_, i): Mp1Space => {
        const at = spacesOff + i * SPACE_BYTES;
        const type = v.getUint16(at + 2);
        if (type >= SPACE_TYPE_TOTAL) throw new Error(`${label}: space ${i} has type ${type}, past SPACE_TYPE_TOTAL`);
        const pos: Vec3 = [v.getFloat32(at + 4), v.getFloat32(at + 8), v.getFloat32(at + 12)];
        if (!pos.every(c => Number.isFinite(c) && Math.abs(c) <= MAX_RAW_COORD)) throw new Error(`${label}: space ${i} coordinate out of range`);
        return { flags: v.getUint16(at), type, pos: [pos[0] * WORLD_PER_RAW, pos[1] * WORLD_PER_RAW, pos[2] * WORLD_PER_RAW] };
    });
    const chains = readChains(v, v.getUint16(10), v.getUint16(4), count, label);
    if (chains.length === 0) throw new Error(`${label}: no chains`);
    return { spaces, spareChains: readChains(v, v.getUint16(8), v.getUint16(2), count, label), chains };
}

/** A board's spaces from the player's ROM; `file` is the one its overlay passes to `LoadBoardSpaces`. */
export function readBoardSpaces(rom: Rom, file: number, label: string): Mp1BoardSpaces {
    return parseBoardSpaces(readMainfsFile(rom, MP1_MAINFS, BOARD_DIR, file, label), label);
}
