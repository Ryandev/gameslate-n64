import type { GamePack } from '@gameslate/sdk';
import { PLACES } from './levels.js';
import { GAME_ID } from './source.js';

/*
 * What Conker's Bad Fur Day means to GameSlate: where Conker is, his chocolate (health), his tails
 * (lives) and his cash (the score, as the HUD reads it outside its cutscene and Heist counts). Every condition names an id this file declares.
 */

const LOW_HEALTH = 1;


export function placeName(locationId: string): string {
    const name = PLACES[locationId];
    if (name === undefined) throw new Error(`Conker location ${locationId} is not a place`);
    return name;
}

export const conkerPack: GamePack = {
    id: GAME_ID,
    title: "Conker's Bad Fur Day",
    /* raw game units, as every N64 pack: no map scales them yet */
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [],
        counters: [
            { id: 'health', label: 'Chocolate', role: 'health' },
            { id: 'tails', label: 'Squirrel tails' },
            { id: 'cash', label: 'Cash' },
        ],
        flagSets: [],
        inventoryLayouts: [{ kind: 'counters', id: 'conker', title: 'Conker', counters: ['health', 'tails', 'cash'] }],
        missions: [],
        collectibles: [],
        reference: [],
        chips: [
            {
                id: 'stuck',
                label: 'Where do I go next?',
                prompt: "In Conker's Bad Fur Day I am in {location}. What should I be doing here? Keep it to hints.",
                when: { counter: 'tails', gte: 0 },
            },
            {
                id: 'low-health',
                label: 'Low on chocolate',
                prompt: "In Conker's Bad Fur Day I am in {location} with {counter:health} chocolate left. Where can I find more nearby?",
                when: { counter: 'health', lte: LOW_HEALTH },
            },
        ],
        pinRules: [],
        variants: [{ id: 'multiplayer', label: 'Multiplayer' }],
    },
    describeState: state => {
        const c = state.counters ?? {};
        const place = placeName(state.locationId);
        if (c.health === undefined) return [place];
        /* the source sends tails with health, and cash too outside multiplayer */
        if (c.tails === undefined) throw new Error("Conker's state has health but no tails");
        return [place, `${c.health} chocolate, ${c.tails} tails${c.cash === undefined ? '' : `, $${c.cash}`}`];
    },
};
