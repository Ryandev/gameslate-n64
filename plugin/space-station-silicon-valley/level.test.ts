import { describe, expect, it } from 'vitest';
import { CELL_UNITS, GRID_X0, GRID_Z0, groundHeight, LEVEL_TABLE_ROM, levelRange, levelSections, parseTerrain, pointAt, POINTS_Z, readTerrain, TERRAIN_SECTION } from './level.js';
import { levelFile, rnc, syntheticRom, terrainBytes, terrainLevel } from './synthetic-rom.js';

/* cell (2, 3)'s corners: sw 0, se 64, nw 128, ne 0 world units (floor steps of 8) */
const CORNERS = (flip: boolean) => (i: number, j: number) => {
    if (i === 2 && j === 3) return { floor: 0, flip };
    if (i === 3 && j === 3) return { floor: 8 };
    if (i === 2 && j === 4) return { floor: 16 };
    if (i === 3 && j === 4) return { floor: 0 };
    return undefined;
};
const terrain = (flip: boolean) => parseTerrain(terrainBytes({ floor: 5 }, CORNERS(flip)));
/* a world point at (fx, fz) inside cell (2, 3) */
const at = (fx: number, fz: number): [number, number] => [(GRID_X0 + 2) * CELL_UNITS + fx, (GRID_Z0 + 3) * CELL_UNITS + fz];

describe("a Space Station Silicon Valley level's terrain", () => {
    it('reads each point x-major, eight bytes a point', () => {
        const t = parseTerrain(terrainBytes({}, (i, j) => (i === 7 && j === 9 ? { floor: 1, upper: 2, structure: 3, flip: true, edges: 0x50, water: 6 } : undefined)));
        expect(pointAt(t, 7, 9)).toEqual({ floor: 1, upper: 2, structure: 3, flip: true, edges: 0x50, water: 6 });
        expect(t.points[7 * POINTS_Z + 9]).toBe(pointAt(t, 7, 9));
        expect(pointAt(t, 9, 7).floor).toBe(0);
        expect(() => pointAt(t, 65, 0)).toThrow(/no terrain point/);
        expect(() => parseTerrain(new Uint8Array(8))).toThrow(/8 bytes/);
        /* only bit 0 of byte 4 flips the cell */
        const bytes = terrainBytes({});
        bytes[4] = 0x03;
        bytes[8 + 4] = 0x02;
        const flags = parseTerrain(bytes);
        expect([pointAt(flags, 0, 0).flip, pointAt(flags, 0, 1).flip]).toEqual([true, false]);
    });

    it.each([
        ['the lower triangle', false, 10, 20, 10 + 2 * 20],
        ['the upper triangle', false, 40, 30, 2 * (64 - 40) + (64 - 30)],
        ['a flipped cell, west of its diagonal', true, 10, 30, 2 * (30 - 10)],
        ['a flipped cell, east of its diagonal', true, 30, 10, 30 - 10],
        ['a corner', false, 0, 0, 0],
    ])('interpolates the ground in %s as the game does', (_, flip, fx, fz, expected) => {
        expect(groundHeight(terrain(flip), ...at(fx, fz))).toBeCloseTo(expected, 6);
    });

    it.each([
        [GRID_X0 * CELL_UNITS - 1, GRID_Z0 * CELL_UNITS],
        [GRID_X0 * CELL_UNITS, GRID_Z0 * CELL_UNITS - 1],
        [(GRID_X0 + 64) * CELL_UNITS, GRID_Z0 * CELL_UNITS],
        [GRID_X0 * CELL_UNITS, (GRID_Z0 + 96) * CELL_UNITS],
    ])('refuses a point (%s, %s) outside the terrain', (x, z) => {
        expect(() => groundHeight(terrain(false), x, z)).toThrow(/outside the level's terrain/);
        expect(groundHeight(terrain(false), GRID_X0 * CELL_UNITS, GRID_Z0 * CELL_UNITS)).toBe(40);
    });

    it("reads a level's terrain section from the ROM's level table", () => {
        const rom = syntheticRom(new Map([[2, terrainLevel(terrainBytes({ floor: 9 }))], [5, levelFile([[4, Uint8Array.of(1, 2)], [TERRAIN_SECTION, terrainBytes({ water: 3 })]])]]));
        expect(pointAt(readTerrain(rom, 2), 10, 10).floor).toBe(9);
        expect(pointAt(readTerrain(rom, 5), 10, 10).water).toBe(3);
        expect(() => readTerrain(rom, 1)).toThrow(/level 1 has no terrain section/);
    });

    it('checks the level table', () => {
        const rom = syntheticRom(new Map());
        expect(() => levelRange(rom, 0)).toThrow(/no level 0/);
        expect(() => levelRange(rom, 37)).toThrow(/no level 37/);
        expect(() => levelRange(rom.subarray(0, LEVEL_TABLE_ROM + 4), 1)).toThrow(/too short/);
        const gap = rom.slice();
        new DataView(gap.buffer).setUint32(LEVEL_TABLE_ROM + 8, levelRange(rom, 2).start + 1);
        expect(() => levelRange(gap, 2)).toThrow(/level 2 doesn't start where level 1 ends/);
        const past = rom.slice();
        new DataView(past.buffer).setUint32(LEVEL_TABLE_ROM + 35 * 8 + 4, rom.length + 1);
        expect(() => levelRange(past, 36)).toThrow(/isn't in the ROM/);
    });

    it('reads every section, and refuses a level file without a terminator or with a section twice', () => {
        const sections = levelSections(levelFile([[12, Uint8Array.of(1)], [0, Uint8Array.of(2, 3)]]));
        expect([...sections].map(([type, bytes]) => [type, [...bytes]])).toEqual([[12, [1]], [0, [2, 3]]]);
        expect(() => levelSections(levelFile([[12, Uint8Array.of(1)]], false))).toThrow(/without its terminator/);
        expect(() => levelSections(levelFile([[12, Uint8Array.of(1)], [12, Uint8Array.of(2)]]))).toThrow(/two type-12 sections/);
        expect(() => levelSections(rnc(Uint8Array.of(12, 0x52, 0x4e)))).toThrow();
    });
});
