import { describe, expect, it } from 'vitest';
import plugin from './live.js';

/* Grids of who's playing are choices, not collections: the core draws a pick-one grid with no
 * count and the others in full colour (the core's ITEMS-19; the maintainer, 2026-12-11, "agreed") */
const WHO_IS_PLAYING = [
    ['mario-golf', 'golfer'],
    ['f-zero-x', 'pilot'],
] as const;

describe("who's-playing grids", () => {
    it.each(WHO_IS_PLAYING)('%s: the %s grid is pick-one', (gameId, layoutId) => {
        const pack = plugin.packs.find(p => p.id === gameId);
        const grid = pack?.catalogue.inventoryLayouts.find(l => l.id === layoutId);
        expect(grid?.kind === 'slotGrid' ? grid.pick : undefined).toBe('one');
    });
});
