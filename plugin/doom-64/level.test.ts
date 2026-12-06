import { describe, expect, it } from 'vitest';
import { lineActions, readLevel } from './level.js';
import { buildWad, roomLevel, rows } from './synthetic-wad.js';
import { readWad } from './wad.js';

const level = () => readLevel(readWad(buildWad(roomLevel()), 'test'), 'MAP01');

describe('a Doom 64 level', () => {
    it('reads fixed-point vertices, 32-bit line flags and sectors', () => {
        const l = level();
        expect(l.vertices[2]).toEqual({ x: 256, y: 0 });
        expect(l.lines[5]).toEqual({ v1: 5, v2: 0, flags: 0x81, special: 0, tag: 0, front: 0, back: -1 });
        expect(l.lines[6]).toMatchObject({ front: 1, back: 0 });
        expect(l.sectors.map(s => [s.floor, s.ceiling, s.flags])).toEqual([
            [0, 128, 0],
            [24, 128, 0x20],
        ]);
        expect(l.sideSectors).toEqual([0, 1]);
    });

    it('gives each subsector its leaf outline and its first seg\'s sector, by the seg\'s side', () => {
        expect(level().leafs).toEqual([
            { vertices: [0, 1, 4, 5], sector: 0 },
            { vertices: [1, 2, 3, 4], sector: 1 },
        ]);
    });

    it('reads things and macros, without the end mark', () => {
        const l = level();
        expect(l.things[1]).toEqual({ x: 192, y: 64, z: 0, angle: 0, type: 5, options: 4, tid: 0 });
        expect(l.things[3]).toEqual({ x: 200, y: 100, z: 0, angle: 0, type: 2012, options: 0x103, tid: 5 });
        expect(l.macros).toEqual([[20, 124, 220]]);
    });

    it('lists the sector tags whose flags an action can overwrite, from macros and lines', () => {
        expect(level().flagCopyTags).toEqual([9]);
        const lines = roomLevel().find(l => l.name === 'LINEDEFS')?.data.slice();
        if (!lines) throw new Error('no LINEDEFS');
        /* line 1 runs Modify Sector Flags itself, on tag 4 (special at +8, tag at +10) */
        new DataView(lines.buffer).setInt16(16 + 8, 220, true);
        new DataView(lines.buffer).setInt16(16 + 10, 4, true);
        const withLine = roomLevel().map(l => (l.name === 'LINEDEFS' ? { ...l, data: lines } : l));
        expect(readLevel(readWad(buildWad(withLine), 'test'), 'MAP01').flagCopyTags).toEqual([4, 9]);
        /* the key-lock and use bits above the action don't change it */
        new DataView(lines.buffer).setInt16(16 + 8, 0x400 | 220, true);
        const locked = roomLevel().map(l => (l.name === 'LINEDEFS' ? { ...l, data: lines } : l));
        expect(readLevel(readWad(buildWad(locked), 'test'), 'MAP01').flagCopyTags).toEqual([4, 9]);
    });

    it('runs a line\'s own action or its macro\'s', () => {
        const l = level();
        expect(lineActions(l, l.lines[3]!)).toEqual([52]);
        expect(lineActions(l, l.lines[0]!)).toEqual([20, 124, 220]);
        expect(lineActions(l, l.lines[1]!)).toEqual([]);
        /* the key-lock and use bits above the action don't change it */
        expect(lineActions(l, { ...l.lines[3]!, special: 0x4000 | 0x400 | 52 })).toEqual([52]);
        expect(() => lineActions(l, { ...l.lines[3]!, special: 257 })).toThrow(/macro 1, of 1/);
    });

    it('refuses lumps out of order, a record cut short, and an index past its table', () => {
        const swapped = roomLevel();
        [swapped[1], swapped[2]] = [swapped[2]!, swapped[1]!];
        expect(() => readLevel(readWad(buildWad(swapped), 'test'), 'MAP01')).toThrow(/lump 1 is LINEDEFS, not THINGS/);
        const short = roomLevel().map(l => (l.name === 'VERTEXES' ? { ...l, data: l.data.subarray(0, 44) } : l));
        expect(() => readLevel(readWad(buildWad(short), 'test'), 'MAP01')).toThrow(/VERTEXES: 44 bytes/);
        const farSide = roomLevel().map(l => (l.name === 'SIDEDEFS' ? { ...l, data: rows([[2, 0], [2, 0], [2, 0], [2, 0], [2, 0], [2, 9]]) } : l));
        expect(() => readLevel(readWad(buildWad(farSide), 'test'), 'MAP01')).toThrow(/sidedef sector 9/);
        const fewLeafs = roomLevel().map(l => (l.name === 'LEAFS' ? { ...l, data: l.data.subarray(0, 18) } : l));
        expect(() => readLevel(readWad(buildWad(fewLeafs), 'test'), 'MAP01')).toThrow(/1 leafs for 2 subsectors/);
    });

    const withLump = (name: string, data: Uint8Array) => roomLevel().map(l => (l.name === name ? { ...l, data } : l));
    const read = (name: string, data: Uint8Array) => () => readLevel(readWad(buildWad(withLump(name, data)), 'test'), 'MAP01');
    const s = (n: number): [2, number] => [2, n];

    it('refuses a seg on a side other than front or back', () => {
        expect(read('SEGS', rows([s(4), s(1), s(0), s(6), s(2), s(0)], [s(1), s(2), s(0), s(1), s(0), s(0)]))).toThrow(/seg side 2/);
    });

    it('refuses a two-sided line with no back sidedef', () => {
        const lines = roomLevel().find(l => l.name === 'LINEDEFS')?.data.slice();
        if (!lines) throw new Error('no LINEDEFS');
        /* line 6, the split, loses its back side */
        new DataView(lines.buffer).setInt16(6 * 16 + 14, -1, true);
        expect(read('LINEDEFS', lines)).toThrow(/two-sided line 6 has no back sidedef/);
    });

    it.each([
        ['a negative macro count', rows([s(-1), s(0)]), /-1 macros/],
        ['a negative total', rows([s(1), s(-2)]), /of -2 actions/],
        ['a macro of negative actions', rows([s(1), s(0), s(-1)]), /macro 0 has -1 actions/],
        ['bytes left after the macros', rows([s(1), s(2), s(2)], [s(1), s(0), s(20)], [s(1), s(33), s(124)], [s(0), s(0), s(0)], [s(9)]), /2 bytes left/],
        ['a total that isn\'t the macros\' actions', rows([s(1), s(3), s(2)], [s(1), s(0), s(20)], [s(1), s(33), s(124)], [s(0), s(0), s(0)]), /says 3 actions, the macros hold 2/],
    ])('refuses MACROS with %s', (_, data, message) => {
        expect(read('MACROS', data)).toThrow(message);
    });

    it('reads MACROS with no macros', () => {
        expect(readLevel(readWad(buildWad(withLump('MACROS', rows([s(0), s(0)]))), 'test'), 'MAP01').macros).toEqual([]);
    });
});
