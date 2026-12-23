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
        expect(pm64Pack.catalogue.collectibles.map(c => c.id)).toEqual(['badges', 'star_pieces', 'star_spirits']);
        expect(pm64Pack.catalogue.collectibles[1]?.entries).toEqual(entries);
        expect(entries).toHaveLength(PM64_FLAGGED_STAR_PIECES.length);
        expect(new Set(entries.map(e => e.id)).size).toBe(entries.length);
        for (const e of entries) expect(CollectibleEntrySchema.safeParse(e).success).toBe(true);
    });

    it('DESIGN-01: names a row for the thing, numbered in its area, with the spot in Where and no room code anywhere', () => {
        const tree = entries.find(e => e.id === 'star_piece_gf302');
        const [pin] = itemPins([{ holder: 'tree', item: STAR_PIECE, x: 0, y: 0, z: 0, flag: 302 }]);
        /* Toad Town's third: mac_00's panel (295) and field piece (301) come before it */
        expect(tree).toMatchObject({ name: 'Star Piece 3', where: 'In a tree', icon: 'star_piece', locationId: 'toad-town', locationName: 'Toad Town', pinId: pin?.id });
        expect(tree?.collectedBy).toEqual(pin?.collectedBy);
        expect(entries.find(e => e.id === 'star_piece_gf86')).toMatchObject({ name: 'Star Piece 1', where: 'Under a hidden panel', locationName: 'Goomba Region' });
        for (const e of entries) expect(`${e.name} ${e.where ?? ''}`).not.toMatch(/[a-z]{3}_\d\d/);
        expect(entries.filter(e => e.locationId === 'shy-guys-toy-box').map(e => e.name)).toEqual(
            Array.from({ length: 7 }, (_, i) => `Star Piece ${i + 1}`),
        );
    });

    it("DESIGN-02: names the checklist apart from the Items tab's counter, and says how many of the game's it lists", () => {
        const set = pm64Pack.catalogue.collectibles.find(c => c.id === 'star_pieces');
        expect(set?.title).toBe('Star Pieces found (63 of 160 tracked)');
        expect(pm64Pack.catalogue.counters.find(c => c.id === 'starPieces')?.label).toBe('Star Pieces held');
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
