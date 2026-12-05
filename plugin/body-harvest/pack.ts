import type { GamePack } from '@gameslate/sdk';
import { GAME_ID, type PlaceId } from './source.js';

/*
 * What Body Harvest means to GameSlate in its first cut: the level, what the game is doing, and
 * the hit points of Adam or the vehicle he's in (source.ts). Every condition names an id this
 * file declares.
 */

/* typed by the source's place ids: a place without a name doesn't compile */
const PLACES: Readonly<Record<PlaceId, string>> = {
    frontend: 'The title and file select',
    greece: 'Greece, 1916',
    java: 'Java, 1941',
    america: 'America, 1966',
    siberia: 'Siberia, 1991',
    comet: 'The Comet',
};

/* Adam at full health, as the decomp measured (VehicleInstance.hitPoints) */
const ADAM_FULL_HIT_POINTS = 600;
const LOW_HIT_POINTS = ADAM_FULL_HIT_POINTS / 4;

function isPlaceId(id: string): id is PlaceId {
    return Object.hasOwn(PLACES, id);
}

export function placeName(id: string): string {
    if (!isPlaceId(id)) throw new Error(`${id} is not a Body Harvest place`);
    return PLACES[id];
}

export const bodyHarvestPack: GamePack = {
    id: GAME_ID,
    title: 'Body Harvest',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [],
        counters: [
            { id: 'hitPoints', label: 'Hit points', role: 'health' },
            { id: 'onFoot', label: 'On foot', display: { '0': 'In a vehicle', '1': 'On foot' } },
        ],
        flagSets: [],
        inventoryLayouts: [{ kind: 'counters', id: 'adam', title: 'Adam', counters: ['onFoot', 'hitPoints'], hideMissing: true }],
        missions: [],
        collectibles: [],
        reference: [],
        chips: [
            {
                id: 'where-next',
                label: 'Where do I go next?',
                prompt: 'In Body Harvest I am in {location}. What should I be doing here? Keep it to hints.',
                /* hit points are read only in a level, with Adam or a vehicle in play: known, at any value */
                when: { counter: 'hitPoints' },
            },
            {
                id: 'low-hit-points',
                label: 'Low on health',
                prompt: 'In Body Harvest I am in {location} with {counter:hitPoints} hit points. Where can I heal or find a vehicle?',
                /* Adam only: a vehicle's full hit points differ by type, and none is known */
                when: { all: [{ counter: 'onFoot', gte: 1 }, { counter: 'hitPoints', lte: LOW_HIT_POINTS }] },
            },
        ],
        pinRules: [],
    },
    describeState: state => {
        const c = state.counters ?? {};
        const place = placeName(state.locationId);
        if (c.hitPoints === undefined) return [place];
        return [place, `${c.onFoot === 1 ? 'Adam on foot' : 'In a vehicle'}: ${c.hitPoints} hit points`];
    },
};
