import { describe, expect, it } from 'vitest';
import { flatLevel, packBlock, syntheticRom } from './synthetic-rom.js';
import { cellAt, GRID_CELLS, heightAt, LEVEL_DATA_TABLE_ROM, packedBlockHeader, readLevelGround, readPackedBlock } from './terrain.js';
import { readRom, type Rom } from '../rom.js';

const romOf = (bytes: Uint8Array): Rom => readRom({ name: 'bh.z64', size: bytes.length, read: (offset, length) => bytes.subarray(offset, offset + length) });

describe("Body Harvest's ground", () => {
    it('unpacks a block under its packed-size header, back-references and literals both', () => {
        /* "abcabcabcd" needs a back-reference, so the streams' offsets must both be right */
        const data = new Uint8Array(Array.from('abcabcabcdxyz', c => c.charCodeAt(0)));
        const block = packBlock(data);
        const rom = new Uint8Array(8 + block.length + 4);
        rom.set(block, 8);
        const { data: out, next } = readPackedBlock(rom, 8);
        expect(Array.from(out)).toEqual(Array.from(data));
        /* the next block starts at the packed size rounded up to a word */
        expect(next).toBe(8 + Math.ceil(block.length / 4) * 4);
        expect(() => readPackedBlock(rom, 0)).toThrow(/no packed block at ROM 0x0/);
    });

    it('refuses a block whose header points past itself', () => {
        const block = packBlock(new Uint8Array([1, 2, 3, 4]));
        new DataView(block.buffer).setUint32(16, block.length + 4);
        expect(() => readPackedBlock(block, 0)).toThrow(/doesn't fit its own header/);
    });

    it("refuses a header whose packed size is shorter than itself or runs past the ROM, for readers that only step over it", () => {
        const block = packBlock(new Uint8Array([1, 2, 3, 4]));
        const view = new DataView(block.buffer);
        expect(packedBlockHeader(block, 0).packed).toBe(block.length);
        view.setUint32(4, block.length + 1);
        expect(() => packedBlockHeader(block, 0)).toThrow(/packed block at ROM 0x0 doesn't fit its own header/);
        view.setUint32(4, 0x13);
        expect(() => packedBlockHeader(block, 0)).toThrow(/doesn't fit its own header/);
        view.setUint32(4, 0x14);
        expect(packedBlockHeader(block, 0).next).toBe(0x14);
    });

    it("reads each level's cells and water table through the level table", () => {
        /* cell words: a terrain object of height 9 at column 3, row 200; height 30 elsewhere */
        const greece = flatLevel(30, 14, [[3, 200, 0x8000 | 9]]);
        const java = flatLevel(12, 10, [[255, 0, 63]]);
        const rom = romOf(syntheticRom([greece, java]));
        const g = readLevelGround(rom, 1);
        expect(g.waterHeight).toBe(14);
        expect(g.cells[200 * GRID_CELLS + 3]).toBe(0x8009);
        expect(heightAt(g, 3, 200)).toBe(9);
        expect(heightAt(g, 4, 200)).toBe(30);
        const j = readLevelGround(rom, 2);
        expect([j.waterHeight, heightAt(j, 255, 0), heightAt(j, 0, 255)]).toEqual([10, 63, 12]);
    });

    it('refuses a level the table has no packed data for, or a block of the wrong size', () => {
        const bytes = syntheticRom([flatLevel(30, 14)]);
        expect(() => readLevelGround(romOf(bytes), 2)).toThrow(/level 2's data address 0x0 isn't a packed block/);
        expect(() => readLevelGround(romOf(bytes), 6)).toThrow(/no level 6/);
        const short = syntheticRom([{ ...flatLevel(30, 14), otherSizes: [0x800, 0x4000, 0x400, 0x800, 0x1000] }]);
        expect(() => readLevelGround(romOf(short), 1)).toThrow(/texBlockMap unpacks to 2048 bytes, not 4096/);
        const tooMuchTree = syntheticRom([{ ...flatLevel(30, 14), otherSizes: [0x1000, 0x4000, 0x400, 0x2004, 0x1000] }]);
        expect(() => readLevelGround(romOf(tooMuchTree), 1)).toThrow(/treeStructs unpacks to 8196 bytes/);
        const flooded = syntheticRom([flatLevel(30, 64)]);
        expect(() => readLevelGround(romOf(flooded), 1)).toThrow(/water table height 64/);
        /* the table sits at D_80031BC4_327C4's ROM offset */
        expect(new DataView(bytes.buffer).getUint32(LEVEL_DATA_TABLE_ROM + 4)).toBeGreaterThan(0);
    });

    it.each([
        [0, 0, [128, 128]],
        [255, 255, [128, 128]],
        [256, -1, [129, 127]],
        [-32768, 32767, [0, 255]],
    ])('puts world %s, %s on cell %j, as terrainHeightmap[z >> 8][x >> 8] from [0x80][0x80]', (x, z, cell) => {
        expect(cellAt(x, z)).toEqual(cell);
    });
});
