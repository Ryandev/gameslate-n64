import { describe, expect, it } from 'vitest';
import { CONSTANTS as C } from './addresses.js';
import {
    capacityCounter,
    CAULDRON_PAIRS,
    CHEATO_CODES,
    FORMS,
    getForm,
    JINJO_COLOURS,
    LAIR_ROUTES,
    NOTE_DOORS,
    progressBit,
    progressBits,
    PUZZLES,
    puzzlePiecesPlaced,
    WORLD_ENTRANCES,
} from './progress.js';

const PROGRESS_BYTES = 0x25;

function withProgress(indexes: readonly number[]): Uint8Array {
    const bytes = new Uint8Array(PROGRESS_BYTES);
    for (const i of indexes) bytes[i >>> 3] = (bytes[i >>> 3] ?? 0) | (1 << (i & 7));
    return bytes;
}

describe('Banjo-Kazooie progress bits', () => {
    it.each([
        [0, 0, 0],
        [7, 0, 7],
        [8, 1, 0],
        [C.FILEPROG_3A_NOTE_DOOR_50_OPEN, 7, 2],
        [C.FILEPROG_45_NOTE_DOOR_882_OPEN, 8, 5],
        [0x127, 0x24, 7],
    ])('reads bit %i from byte %i, bit %i, as bitfieldarray_getBit does', (index, byte, bit) => {
        const bytes = new Uint8Array(PROGRESS_BYTES);
        bytes[byte] = 1 << bit;
        expect(progressBit(bytes, index)).toBe(true);
        expect(progressBit(new Uint8Array(PROGRESS_BYTES), index)).toBe(false);
    });

    it('refuses a bit past the array', () => {
        expect(() => progressBit(new Uint8Array(PROGRESS_BYTES), 0x128)).toThrow(/progress bit 296 is past 37 bytes/);
    });

    it.each([
        ['its first bit lowest', [0x60, 0x62], 0x60, 3, 5],
        ['across a byte boundary', [0x66, 0x69], 0x66, 4, 9],
        ['only its own width', [0x63, 0x66], 0x63, 3, 1],
    ])('reads a field %s', (_, set, index, width, expected) => {
        expect(progressBits(withProgress(set), index, width)).toBe(expected);
    });
});

describe('Banjo-Kazooie lair tables', () => {
    it('opens the twelve note doors in cost order, each with the next bit', () => {
        expect(NOTE_DOORS.map(d => d.notes)).toEqual([50, 180, 260, 350, 450, 640, 765, 810, 828, 846, 864, 882]);
        expect(NOTE_DOORS.map(d => d.progressFlag)).toEqual(NOTE_DOORS.map((_, i) => C.FILEPROG_3A_NOTE_DOOR_50_OPEN + i));
    });

    it("lays the puzzles' fields end to end, from MM's bit to the one before FILEPROG_82, each wide enough", () => {
        let next = C.FILEPROG_5D_MM_PUZZLE_PIECES_PLACED;
        for (const p of PUZZLES) {
            expect(p.progressFlag).toBe(next);
            expect(2 ** p.widthBits).toBeGreaterThan(p.pieces);
            next += p.widthBits;
        }
        expect(next).toBe(0x82);
        expect(PUZZLES.map(p => p.pieces)).toEqual([1, 2, 5, 7, 8, 9, 10, 12, 15, 25, 4]);
    });

    it('reads pieces placed, and refuses more than a picture takes', () => {
        const cc = PUZZLES.find(p => p.slug === 'cc');
        if (!cc) throw new Error('no CC puzzle');
        expect(puzzlePiecesPlaced(withProgress([0x60, 0x62]), cc)).toBe(5);
        expect(() => puzzlePiecesPlaced(withProgress([0x61, 0x62]), cc)).toThrow(/Clanker's Cavern puzzle holds 6 of 5 pieces/);
    });

    it("opens each world's entrance with the bit after the last, in its picture's order", () => {
        expect(WORLD_ENTRANCES.map(w => w.slug)).toEqual(PUZZLES.slice(0, 9).map(p => p.slug));
        expect(WORLD_ENTRANCES.map(w => w.progressFlag)).toEqual(WORLD_ENTRANCES.map((_, i) => C.FILEPROG_31_MM_OPEN + i));
        expect(C.FILEPROG_39_CCW_OPEN + 1).toBe(C.FILEPROG_3A_NOTE_DOOR_50_OPEN);
    });

    it("enters Cheato's codes at FILEPROG_BE on, doubling 100 eggs, 50 red and 10 gold feathers", () => {
        expect(CHEATO_CODES.map(c => c.enteredFlag)).toEqual([C.FILEPROG_BE_CHEATO_BLUEEGGS, C.FILEPROG_BE_CHEATO_BLUEEGGS + 1, C.FILEPROG_BE_CHEATO_BLUEEGGS + 2]);
        expect(CHEATO_CODES.map(c => [capacityCounter(c), c.capacity])).toEqual([
            ['eggsMax', 100],
            ['redFeathersMax', 50],
            ['goldFeathersMax', 10],
        ]);
    });

    it('pairs each warp cauldron with its partner (selector - 1, xor 1), less the never-placed fifth pair', () => {
        expect(CAULDRON_PAIRS.map(p => p.progressFlags)).toEqual([
            [0x49, 0x4a],
            [0x4b, 0x4c],
            [0x4d, 0x4e],
            [0x51, 0x52],
        ]);
    });

    it('gives each lair route its own bit and id', () => {
        expect(new Set(LAIR_ROUTES.map(r => r.progressFlag)).size).toBe(LAIR_ROUTES.length);
        expect(new Set(LAIR_ROUTES.map(r => r.slug)).size).toBe(LAIR_ROUTES.length);
    });

    /* the actors are jinjo.c's ActorInfo pairs (chJinjoBlue's ACTOR_60 with MARKER_5A, and the rest), as numbers */
    it("gives each Jinjo colour the bit the game's shift lands on, and the actor its ActorInfo names", () => {
        expect(JINJO_COLOURS.map(j => [j.slug, j.bit, j.actor])).toEqual([
            ['blue', 0, 0x60],
            ['green', 1, 0x62],
            ['orange', 2, 0x5f],
            ['pink', 3, 0x61],
            ['yellow', 4, 0x5e],
        ]);
    });

    it('names every transformation, and refuses one past them', () => {
        expect(FORMS.map(f => f.id)).toEqual([1, 2, 3, 4, 5, 6, 7]);
        expect(getForm(C.TRANSFORM_3_PUMPKIN).slug).toBe('pumpkin');
        expect(() => getForm(0)).toThrow(/transformation 0 is not a form/);
        expect(() => getForm(8)).toThrow(/transformation 8 is not a form/);
    });
});
