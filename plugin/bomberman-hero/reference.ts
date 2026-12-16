import type { ReferenceSection } from '@gameslate/sdk';
import { STAGE_COUNTS, STAGE_STATE } from './stages.js';

/*
 * The Ref panel, in our own words. Where each fact comes from:
 * - Clear points: the stage table's 1 to 5 (stages.ts), and the results screens of 17500, 47500
 *   and 90000, which show the medal beside the score as the stage's byte turns 5 (README).
 * - Planet names: the planet screens of TASVideos 8700S name planet 2 Primus (127500) and planet 3
 *   Kanatia (212500); the story order (Bomber, Primus, Kanatia, Mazone, Garaden, then the secret
 *   Gossick) is the published one. The stage counts are the game's area table (STAGE_COUNTS).
 * - Pickups: the pickup code (0x80022B54) switches on the touched object's type: bombs and fire
 *   each go up by one to the HUD's 4 (stored 3), a heart adds a segment up to the bar's length, a
 *   full heart fills the bar, gems add 1 or 5, and at 200 gems the count drops by 200 and the bar
 *   grows a segment, or, at its longest (8), gives a life instead; an extra life calls the same
 *   life routine (its limit, 99, is the code's: the HUD wasn't seen showing it, so the row gives no
 *   number). The replay agrees: each time
 *   the gems passed 200 (47500, 102500, 145000, 205000) the bar grew by one.
 * - Clear points and medals: the planet medal check (0x800697F0) sums a planet's clear points
 *   against four thresholds, the first of which is every stage at 5; the secret planet's check
 *   (0x800699B0) asks for all 24 gold bombs (0x800254E8) and that top medal on planets 1 to 5;
 *   that it is the check that opens Gossick is read from the published story (all the gold bombs
 *   and a perfect score on every stage), which it matches. The medal colours are the published ones.
 * No threshold below the top is given: those are gameplay values (data-licensing.md).
 */

const PLANETS = ['Planet Bomber', 'Primus Star', 'Kanatia Star', 'Mazone Star', 'Garaden Star', 'Gossick Star'] as const;
/* the secret planet, opened by the check above */
const SECRET_PLANET = 6;
/* the bar's longest (source.ts, BAR_LONGEST) and the gems that grow it (the pickup code) */
const BAR_LONGEST = 8;
const GEMS_PER_SEGMENT = 200;
const GOLD_BOMBS = 24;

function areasOf(counts: readonly number[]): string {
    return counts.length === 1 ? `one area of ${counts[0]} stages` : counts.map((n, i) => `area ${i + 1}: ${n} stages`).join(', ');
}

const planetRows = STAGE_COUNTS.map((counts, i) => {
    const name = PLANETS[i];
    if (!name) throw new Error(`planet ${i + 1} has no name`);
    const total = counts.reduce((a, b) => a + b, 0);
    const secret = i + 1 === SECRET_PLANET ? '; the secret planet (see Clear points and medals)' : '';
    return { label: `${i + 1}. ${name}`, detail: `${areasOf(counts)} (${total} in all, up to ${total * STAGE_STATE.maxPoints} clear points)${secret}` };
});

export const REFERENCE: ReferenceSection[] = [
    {
        id: 'planets',
        title: 'Planets',
        entries: [{ id: 'order', title: 'Planets in order', rows: planetRows }],
    },
    {
        id: 'scoring',
        title: 'Clear points and medals',
        entries: [
            {
                id: 'clear-points',
                title: 'Clear points',
                notes: [
                    'Finishing a stage rates it from 1 to 5 clear points. The results screen shows the rating as a medal beside the score.',
                    "A planet's screen lists each of its stages with its rating, and the planet's total.",
                ],
            },
            {
                id: 'medals',
                title: 'Planet medals',
                /* not tiers: the lower medals' totals aren't given (see above), only gold's rule */
                notes: ["Each planet's total earns one of five medals: red, blue, bronze, silver or gold."],
                needsText: 'For gold, every stage of that planet rated 5',
            },
            {
                id: 'secret-planet',
                title: 'Gossick Star, the secret planet',
                needsText: `All ${GOLD_BOMBS} gold (Adok) bombs, and a gold medal on each of the first five planets`,
            },
        ],
    },
    {
        id: 'pickups',
        title: 'Pickups',
        entries: [
            {
                id: 'effects',
                title: 'What each pickup does',
                rows: [
                    { label: 'Extra bomb', detail: 'One more bomb out at once, up to 4.' },
                    { label: 'Fire', detail: 'A longer blast, up to level 4.' },
                    { label: 'Heart', detail: "Refills one segment of the health bar, never past the bar's length." },
                    { label: 'Full heart', detail: 'Refills the whole bar.' },
                    { label: 'Extra life', detail: 'One more life.' },
                    { label: 'Gems', detail: 'Most count 1; one kind counts 5.' },
                    {
                        label: `${GEMS_PER_SEGMENT} gems`,
                        detail: `The count goes back down by ${GEMS_PER_SEGMENT} and the health bar gains a segment (it starts at 4 and stops at ${BAR_LONGEST}); once it is full length, an extra life instead.`,
                    },
                    { label: 'Gold (Adok) bomb', detail: `${GOLD_BOMBS} in the game, each found once; collected ones don't come back.` },
                ],
            },
        ],
    },
];
