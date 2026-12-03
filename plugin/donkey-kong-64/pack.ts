import type { GamePack } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';
import { PLACES } from './maps.js';
import { GAME_ID } from './source.js';

/*
 * What Donkey Kong 64 means to GameSlate: where the kong is, which kong, the melons (health) and
 * the HUD's counts: coins, ammo, oranges, crystal coconuts, film and the golden bananas. Every
 * condition names an id this file declares.
 */

const LOW_HEALTH = 1;

const KONG_NAMES: Readonly<Record<string, string>> = {
    [C.CHARACTER_DONKEY]: 'Donkey Kong',
    [C.CHARACTER_DIDDY]: 'Diddy Kong',
    [C.CHARACTER_LANKY]: 'Lanky Kong',
    [C.CHARACTER_TINY]: 'Tiny Kong',
    [C.CHARACTER_CHUNKY]: 'Chunky Kong',
    [C.CHARACTER_KRUSHA]: 'Krusha',
    [C.CHARACTER_RAMBI]: 'Rambi',
    [C.CHARACTER_ENGUARDE]: 'Enguarde',
};

export function placeName(locationId: string): string {
    const name = PLACES[locationId];
    if (name === undefined) throw new Error(`DK64 location ${locationId} is not a place`);
    return name;
}

export function kongName(character: number): string {
    const name = KONG_NAMES[String(character)];
    if (name === undefined) throw new Error(`DK64 character ${character} has no name`);
    return name;
}

export const dk64Pack: GamePack = {
    id: GAME_ID,
    title: 'Donkey Kong 64',
    /* raw game units, as every N64 pack: no map scales them yet */
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [],
        counters: [
            { id: 'kong', label: 'Kong', display: KONG_NAMES },
            { id: 'health', label: 'Health', role: 'health', max: 'healthMax' },
            { id: 'healthMax', label: 'Most health' },
            { id: 'melons', label: 'Melons' },
            { id: 'coins', label: 'Coins' },
            { id: 'ammo', label: 'Ammo' },
            { id: 'oranges', label: 'Oranges' },
            { id: 'crystals', label: 'Crystal coconuts' },
            { id: 'film', label: 'Film' },
            { id: 'goldenBananas', label: 'Golden bananas' },
        ],
        flagSets: [],
        inventoryLayouts: [
            { kind: 'counters', id: 'kong', title: 'Kong', counters: ['kong', 'health', 'melons', 'coins'] },
            { kind: 'counters', id: 'supplies', title: 'Supplies', counters: ['ammo', 'oranges', 'crystals', 'film'] },
            { kind: 'counters', id: 'progress', title: 'Progress', counters: ['goldenBananas'] },
        ],
        missions: [],
        collectibles: [],
        reference: [],
        chips: [
            {
                id: 'stuck',
                label: 'Where do I go next?',
                prompt: 'In Donkey Kong 64 I am in {location} with {counter:goldenBananas} golden bananas. What should I be doing here? Keep it to hints.',
                when: { counter: 'goldenBananas', gte: 0 },
            },
            {
                id: 'low-health',
                label: 'Low on melons',
                prompt: 'In Donkey Kong 64 I am in {location} with {counter:health} health left. Where can I find watermelon nearby?',
                when: { counter: 'health', lte: LOW_HEALTH },
            },
        ],
        pinRules: [],
        variants: [{ id: 'multiplayer', label: 'Multiplayer' }],
    },
    describeState: state => {
        const c = state.counters ?? {};
        const place = placeName(state.locationId);
        if (c.kong === undefined) return [place];
        if (c.health === undefined || c.healthMax === undefined || c.goldenBananas === undefined) {
            throw new Error("DK64's state has a kong but not its health and golden bananas");
        }
        return [
            place,
            `${kongName(c.kong)}: ${c.health}/${c.healthMax} health${c.coins === undefined ? '' : `, ${c.coins} coins`}, ${c.goldenBananas} golden bananas`,
        ];
    },
};
