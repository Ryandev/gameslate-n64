import { evaluate, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { GAME_FLAGS_SET, PIN_CATEGORIES } from './pin-categories.js';
import { itemPinId, itemPins, placementLabel } from './pins.js';
import { gameFlagBit, pm64ItemIndex, STAR_PIECE, type Pm64Placement } from './placements.js';

const at = (item: number, flag: number | null, holder: Pm64Placement['holder'] = 'field', x = 0): Pm64Placement => ({ holder, item, x, y: 0, z: 0, flag });
const item = pm64ItemIndex;

const state = (flagSets?: GameState['flagSets']): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 0 },
    locationId: 'toad-town',
    position: null,
    objectives: {},
    flags: {},
    ...(flagSets ? { flagSets } : {}),
});

describe('Paper Mario item pins', () => {
    it('pins a badge with its BP cost, collected by the game flag that keeps it from spawning again', () => {
        const bit = gameFlagBit(598);
        expect(itemPins([at(item('PowerBounce'), 598, 'hidden-block')])).toEqual([
            {
                id: 'badge-gf598',
                label: 'Power Bounce (in a hidden block)',
                world: [0, 0, 0],
                kind: 'poi',
                category: PIN_CATEGORIES.badges,
                context: 'A badge (2 BP).',
                collectedBy: { bit: { set: GAME_FLAGS_SET, index: bit.index, mask: bit.mask } },
            },
        ]);
    });

    it.each([
        ['a Star Piece under a hidden panel', at(STAR_PIECE, 40, 'panel'), PIN_CATEGORIES.starPieces, 'star-piece-gf40', 'Star Piece (under a hidden panel)'],
        ['a loose Star Piece', at(STAR_PIECE, 41), PIN_CATEGORIES.starPieces, 'star-piece-gf41', 'Star Piece'],
        ['a consumable in a block', at(item('Mushroom'), 53, 'block'), PIN_CATEGORIES.items, 'item-gf53', 'Mushroom (in a block)'],
        ['a consumable in a crate', at(item('SuperShroom'), 965, 'crate'), PIN_CATEGORIES.items, 'item-gf965', 'Super Shroom (in a crate)'],
        ['a key item in a chest', at(item('MysticalKey'), 900, 'chest'), PIN_CATEGORIES.keyItems, 'key-item-gf900', 'Mystical Key (in a chest)'],
        ['gear in a chest', at(item('SuperHammer'), 901, 'chest'), PIN_CATEGORIES.keyItems, 'key-item-gf901', 'Super Hammer (in a chest)'],
        ['a quest item', at(item('UltraStone'), 902), PIN_CATEGORIES.keyItems, 'key-item-gf902', 'Ultra Stone'],
        ['a Star Piece a tree drops', at(STAR_PIECE, 302, 'tree'), PIN_CATEGORIES.starPieces, 'star-piece-gf302', 'Star Piece (in a tree)'],
        ['a key item a bush drops', at(item('KootGlasses'), 611, 'bush'), PIN_CATEGORIES.keyItems, 'key-item-gf611', 'Koot Glasses (in a bush)'],
    ])('pins %s', (_, placement, category, id, label) => {
        expect(itemPins([placement])).toMatchObject([{ id, label, category }]);
    });

    it.each([
        ['an item no flag records (it respawns, or is a prop)', at(item('Mushroom'), null, 'block')],
        ['a coin', at(item('Coin'), 73)],
        ['a heart', at(item('Heart'), 74)],
        ['a cake-baking prop (a DUMMY item)', at(item('CakeBowl'), 75)],
    ])('leaves out %s', (_, placement) => {
        expect(itemPins([placement])).toEqual([]);
    });

    it('pins one item per flag, where the scripts first place it', () => {
        expect(itemPins([at(item('FlowerSaverB'), 1392, 'field', -35), at(item('FlowerSaverB'), 1392, 'field', -83)]).map(p => p.world)).toEqual([[-35, 0, 0]]);
    });

    it('refuses two different items on one flag, since the pin could name only one', () => {
        expect(() => itemPins([at(item('Mushroom'), 53), at(item('SuperShroom'), 53)])).toThrow(/game flag 53 records both/);
        /* a coin and a badge too, though the coin gets no pin */
        expect(() => itemPins([at(item('Coin'), 54), at(item('PowerBounce'), 54)])).toThrow(/game flag 54 records both/);
    });

    it('names a pin by its item and holder, and refuses a pin id for an item that gets no pin', () => {
        expect(placementLabel(STAR_PIECE, 'bush')).toBe('Star Piece (in a bush)');
        expect(itemPinId(STAR_PIECE, 7)).toBe('star-piece-gf7');
        expect(() => itemPinId(item('Coin'), 7)).toThrow(/gets no pin/);
    });

    it('refuses an item id the table lacks', () => {
        expect(() => itemPins([at(0x7fff, 1)])).toThrow(/not in the item table/);
    });

    it("reads collected once the save's flag is set, not collected while it's clear, and unknown when the flags aren't streamed", () => {
        const [pin] = itemPins([at(STAR_PIECE, 598, 'panel')]);
        if (!pin?.collectedBy) throw new Error('no condition');
        const flags = new Array<number>(0x100).fill(0);
        expect(evaluate(pin.collectedBy, state({ [GAME_FLAGS_SET]: flags }))).toBe('unmet');
        flags[0x49] = 0x40;
        expect(evaluate(pin.collectedBy, state({ [GAME_FLAGS_SET]: flags }))).toBe('met');
        expect(evaluate(pin.collectedBy, state())).toBe('unknown');
    });
});
