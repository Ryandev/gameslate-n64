import { evaluate, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { ssvExtractor } from './assets.js';
import { CONSTANTS as C, SIZES } from './decomp.js';
import { CELL_SLOTS, cellFingerprint } from './flag-sets.js';
import { parsePlacements, PLACEMENT_SECTION, TERRAIN_SECTION, type Placement } from './level.js';
import { placementsToPins } from './pins.js';
import { levelFile, romFile, syntheticRom, terrainBytes } from './synthetic-rom.js';

const CELL: Placement = { index: 3, id: C.OBJECT_POWERCELL_2, x: 1200, z: 3400, y: 250 };
const PLACED: Placement[] = [
    { index: 0, id: C.OBJECT_ENTRANCE_TELEPORTER, x: 500, z: 600, y: 100 },
    { index: 1, id: C.OBJECT_EXIT_TELEPORTER, x: 700, z: 800, y: 120 },
    { index: 2, id: 1, x: 900, z: 1000, y: 0 },
    CELL,
];

/** Placement records as section 0 stores them: an s16 count, then struct090s. */
function placementBytes(placements: readonly Placement[]): Uint8Array {
    const out = new Uint8Array(2 + placements.length * SIZES.struct090);
    const v = new DataView(out.buffer);
    v.setInt16(0, placements.length);
    placements.forEach((p, i) => {
        const at = 2 + i * SIZES.struct090;
        v.setUint16(at, p.id);
        v.setInt16(at + 2, p.x);
        v.setInt16(at + 4, p.z);
        v.setInt16(at + 6, p.y);
    });
    return out;
}

const state = (cells?: number[]): GameState => ({
    phase: 'in_stage',
    locationId: 'level-02',
    provenance: { source: 'ram', asOf: 0 },
    position: null,
    objectives: {},
    flags: {},
    counters: {},
    ...(cells ? { flagSets: { 'cells-level-02': cells } } : {}),
});
const cellsWith = (byte: number) => Array.from({ length: CELL_SLOTS }, (_, i) => (i === CELL.index ? byte : 0));

describe('Space Station Silicon Valley pins', () => {
    const pins = placementsToPins(2, PLACED, 'level-02');

    it('pins the power cells and the teleporters a level places, and nothing else', () => {
        expect(pins.map(p => [p.id, p.label, p.kind, p.category, p.world])).toEqual([
            ['level-02.entrance-0', 'Entrance teleporter', 'entry', 'teleporters', [500, 100, 600]],
            ['level-02.exit-1', 'Exit teleporter', 'exit', 'teleporters', [700, 120, 800]],
            ['level-02.power-cell-3', 'Power cell', 'poi', 'power-cells', [1200, 250, 3400]],
        ]);
    });

    it.each([
        ['still in its slot', cellsWith(cellFingerprint(CELL.x, CELL.z)), 'unmet'],
        ['taken: its slot is empty', cellsWith(0), 'met'],
        ['taken: a script cell spawned into its freed slot', cellsWith(cellFingerprint(CELL.x + 64, CELL.z)), 'met'],
        ['taken: a byte with one bit more', cellsWith(cellFingerprint(CELL.x, CELL.z) | 0x80 | 0x01), 'met'],
        ['not tracked outside the running level', undefined, 'unknown'],
    ])('reads a cell %s', (_, cells, expected) => {
        const cell = pins.find(p => p.category === 'power-cells');
        if (!cell?.collectedBy) throw new Error('the cell pin has a condition');
        if (cells && cellFingerprint(CELL.x, CELL.z) === cells[CELL.index] && expected === 'met') throw new Error('the case must differ');
        expect(evaluate(cell.collectedBy, state(cells))).toBe(expected);
    });

    it("tests each cell with one byte condition on its level's set, at its placement, equal to its fingerprint", () => {
        const placed: Placement[] = [CELL, { ...CELL, index: 40, x: -700, z: 25 }];
        expect(placementsToPins(5, placed, 'level-05').map(p => p.collectedBy)).toEqual([
            { not: { byte: { set: 'cells-level-05', index: 3, eq: cellFingerprint(1200, 3400) } } },
            { not: { byte: { set: 'cells-level-05', index: 40, eq: cellFingerprint(-700, 25) } } },
        ]);
    });

    it('reads a cell unknown while its byte lies past the streamed set', () => {
        const cell = pins.find(p => p.category === 'power-cells');
        if (!cell?.collectedBy) throw new Error('the cell pin has a condition');
        expect(evaluate(cell.collectedBy, state(cellsWith(0).slice(0, CELL.index)))).toBe('unknown');
    });

    it('matches every fingerprint value exactly', () => {
        const cell: Placement = { ...CELL, index: 0 };
        for (let x = 0; x < 255; x++) {
            const [pin] = placementsToPins(2, [{ ...cell, x }], 'level-02');
            if (!pin?.collectedBy) throw new Error('a cell pin');
            const fp = cellFingerprint(x, cell.z);
            const at = (byte: number) => evaluate(pin.collectedBy ?? { flag: 'none' }, state([byte, ...Array<number>(CELL_SLOTS - 1).fill(0)]));
            expect([x, at(fp), at(fp === 255 ? 1 : fp + 1), at(fp - 1)]).toEqual([x, 'unmet', 'met', 'met']);
        }
    });

    it('refuses a cell placed past the object pool', () => {
        expect(() => placementsToPins(2, [{ ...CELL, index: C.MAX_OBJECTS + 1 }], 'level-02')).toThrow(/no object slot/);
    });

    it('reads placements from section 0, and refuses one whose size disagrees with its count', () => {
        expect(parsePlacements(placementBytes(PLACED))).toEqual(PLACED);
        const short = placementBytes(PLACED).subarray(0, 20);
        expect(() => parsePlacements(short)).toThrow(/20 bytes for 4 objects/);
        expect(() => parsePlacements(new Uint8Array(1))).toThrow(/no count/);
        expect(() => parsePlacements(Uint8Array.of(0xff, 0xff))).toThrow(/-1 objects/);
        expect(parsePlacements(new Uint8Array(2))).toEqual([]);
    });

    it("builds a level's location with its pins, and refuses a level file without placements (every US level has them)", () => {
        const ground = terrainBytes({ floor: 10 });
        const rom = syntheticRom(
            new Map([
                [2, levelFile([[PLACEMENT_SECTION, placementBytes(PLACED)], [TERRAIN_SECTION, ground]])],
                [3, levelFile([[TERRAIN_SECTION, ground]])],
            ]),
        );
        const location = (id: string) => {
            const out = ssvExtractor().buildAsset(id, [romFile(rom)]).find(o => o.kind === 'location');
            if (out?.kind !== 'location') throw new Error('a location');
            return out.location.map?.layers[0]?.landmarks.map(l => l.id);
        };
        expect(location('level-02')).toEqual(['level-02.entrance-0', 'level-02.exit-1', 'level-02.power-cell-3']);
        expect(() => location('level-03')).toThrow(/level 3 has no placement section/);
    });
});
