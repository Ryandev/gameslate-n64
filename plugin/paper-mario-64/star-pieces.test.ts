import { CollectibleEntrySchema, evaluate, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { pm64Pack } from './pack.js';
import { GAME_FLAGS_SET } from './pin-categories.js';
import { itemPins } from './pins.js';
import { gameFlagBit, STAR_PIECE } from './placements.js';
import { getAreaOfRoom, PM64_FLAGGED_STAR_PIECES, starPieceCollectibles } from './star-pieces.js';

const state = (flagSets?: GameState['flagSets']): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 0 },
    locationId: 'toad-town',
    position: null,
    objectives: {},
    flags: {},
    ...(flagSets ? { flagSets } : {}),
});

describe('Paper Mario Star Pieces checklist', () => {
    const entries = starPieceCollectibles();

    it('lists each flagged Star Piece once, next to the badges', () => {
        expect(pm64Pack.catalogue.collectibles.map(c => c.id)).toEqual(['badges', 'star_pieces']);
        expect(pm64Pack.catalogue.collectibles[1]?.entries).toEqual(entries);
        expect(entries).toHaveLength(PM64_FLAGGED_STAR_PIECES.length);
        expect(new Set(entries.map(e => e.id)).size).toBe(entries.length);
        for (const e of entries) expect(CollectibleEntrySchema.safeParse(e).success).toBe(true);
    });

    it('names an entry by its room and holder, groups it by area, and links it to the pin the map draws for its flag', () => {
        const tree = entries.find(e => e.id === 'star_piece_gf302');
        const [pin] = itemPins([{ holder: 'tree', item: STAR_PIECE, x: 0, y: 0, z: 0, flag: 302 }]);
        expect(tree).toMatchObject({ name: 'mac_01: Star Piece (in a tree)', locationId: 'toad-town', locationName: 'Toad Town', pinId: pin?.id });
        expect(tree?.collectedBy).toEqual(pin?.collectedBy);
    });

    it('numbers two Star Pieces in one spot of one room (omo_04 has two in the open)', () => {
        expect(entries.filter(e => e.name.startsWith('omo_04:')).map(e => e.name)).toEqual(['omo_04: Star Piece (1 of 2)', 'omo_04: Star Piece (2 of 2)']);
    });

    it("reads collected once the save's flag is set, not while it's clear, and unknown when the flags aren't streamed", () => {
        const entry = entries.find(e => e.id === 'star_piece_gf302');
        if (!entry?.collectedBy) throw new Error('no condition');
        const flags = new Array<number>(0x100).fill(0);
        expect(evaluate(entry.collectedBy, state({ [GAME_FLAGS_SET]: flags }))).toBe('unmet');
        const bit = gameFlagBit(302);
        flags[bit.index] = bit.mask;
        expect(evaluate(entry.collectedBy, state({ [GAME_FLAGS_SET]: flags }))).toBe('met');
        expect(evaluate(entry.collectedBy, state())).toBe('unknown');
    });

    it("finds a room's area by the code it starts with, and refuses a room of no area", () => {
        expect(getAreaOfRoom('kmr_11')).toMatchObject({ id: 'goomba-region' });
        expect(() => getAreaOfRoom('xyz_00')).toThrow(/no Paper Mario area for room xyz_00/);
    });
});
