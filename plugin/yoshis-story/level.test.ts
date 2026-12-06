import { describe, expect, it } from 'vitest';
import { classifyPlacedFeature, readPlacedFeatures, type PlacementGrid, type RomReaderContext } from './level.js';

/* A hand-made ROM, every segment based at 0: a grid word, a cell header, then 12-byte entries. */
const GRID = 0x10;
const CELL = 0x20;
const ENTRIES = 0x40;

function romWith(entries: Array<[number, number, number]>, opts: { count?: number; size?: number; cellAt?: number } = {}) {
    const cellAt = opts.cellAt ?? CELL;
    const bytes = new Uint8Array(opts.size ?? ENTRIES + entries.length * 12);
    const view = new DataView(bytes.buffer);
    view.setUint32(GRID, cellAt);
    if (cellAt + 8 <= bytes.length) {
        view.setUint16(cellAt, opts.count ?? entries.length);
        view.setUint32(cellAt + 4, ENTRIES);
    }
    entries.forEach(([castId, x, y], k) => {
        view.setUint16(ENTRIES + k * 12, castId);
        view.setFloat32(ENTRIES + k * 12 + 4, x);
        view.setFloat32(ENTRIES + k * 12 + 8, y);
    });
    const ctx: RomReaderContext = { rom: { buildId: 'NYSE.0', bytes, view }, segBases: new Array<number>(16).fill(0), castDb: new Map() };
    return ctx;
}

const ONE_CELL: PlacementGrid = { width: 1, height: 1, seg: GRID };
const MELON = 0x4034;
const NOT_A_FEATURE = 0x4199;

describe("Yoshi's Story placement list", () => {
    it('numbers each feature by its place in the list, past entries that are no feature and ones off the map', () => {
        const ctx = romWith([
            [NOT_A_FEATURE, 10, 20],
            [MELON, Number.NaN, 30],
            [MELON, 96, 48],
        ]);
        expect(readPlacedFeatures(ctx, 7, ONE_CELL).features).toEqual([{ kind: 'melon', label: 'Melon', x: 96, y: 48, entryIndex: 2 }]);
    });

    it.each([
        ['a grid of more than one cell', romWith([[MELON, 1, 2]]), { ...ONE_CELL, width: 2 }, /area 7: a 2x1 placement grid/],
        ['a count longer than the data', romWith([[MELON, 1, 2]], { count: 2 }), ONE_CELL, /area 7: placement list 0x40 of 2 entries runs past/],
        ['a cell header cut short', romWith([], { size: 0x26, cellAt: 0x20 }), ONE_CELL, /area 7: placement cell 0x20 is under 8 bytes/],
    ])('refuses %s', (_, ctx, grid, message) => {
        expect(() => readPlacedFeatures(ctx, 7, grid)).toThrow(message);
    });
});

describe("Yoshi's Story melons held by another placement", () => {
    it.each([
        /* a melon placed as one */
        ['0x4034', 0x4034, { kind: 'melon', label: 'Melon' }],
        ['0x41d5', 0x41d5, { kind: 'held-melon', label: 'Melon (bubble)', record: 'none' }],
        ['0x452e', 0x452e, { kind: 'held-melon', label: 'Melon (held)', record: 'none' }],
        ['0x46ac', 0x46ac, { kind: 'held-melon', label: 'Melon (held)', record: 'none' }],
        ['0x419c', 0x419c, { kind: 'held-melon', label: 'Melon (carried)', record: 'none' }],
        ['0x4186', 0x4186, { kind: 'held-melon', label: 'Melon (carried)', record: 'none' }],
        ['0x4581', 0x4581, { kind: 'held-melon', label: 'Melon (carried)', record: 'none' }],
        ['0x4728', 0x4728, { kind: 'held-melon', label: 'Melon (from object)', record: 'entry' }],
        ['0x40b5', 0x40b5, { kind: 'held-melon', label: 'Melon (from object)', record: 'entry' }],
        ['0x4603', 0x4603, { kind: 'held-melon', label: 'Melon (from object)', record: 'none' }],
        ['0x414f', 0x414f, { kind: 'held-melon', label: 'Hidden Melon', record: 'none' }],
        /* their neighbours carry other fruit: 0x419B grapes, 0x41D4 a grapes Shy Guy, 0x4187 a Heart Fruit */
        ['0x419b', 0x419b, null],
        ['0x41d4', 0x41d4, null],
        ['0x4187', 0x4187, null],
        /* gives the Lucky Fruit, a melon only when that is one (Limitations) */
        ['0x46a8', 0x46a8, null],
    ])('reads cast %s', (_, castId, expected) => {
        expect(classifyPlacedFeature(castId, 0)).toEqual(expected);
    });

    it('numbers a held melon by its place in the list like any feature', () => {
        const ctx = romWith([
            [MELON, 96, 48],
            [0x4728, 120, 64],
        ]);
        expect(readPlacedFeatures(ctx, 7, ONE_CELL).features).toEqual([
            { kind: 'melon', label: 'Melon', x: 96, y: 48, entryIndex: 0 },
            { kind: 'held-melon', label: 'Melon (from object)', record: 'entry', x: 120, y: 64, entryIndex: 1 },
        ]);
    });
});
