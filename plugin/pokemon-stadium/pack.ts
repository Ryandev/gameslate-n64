import type { GamePack } from '@gameslate/sdk';
import { PLACES, type PlaceId } from './places.js';
import { GAME_ID } from './source.js';

/*
 * What Pokémon Stadium means to GameSlate in its first cut: the mode the player is in
 * (source.ts). Every condition names an id this file declares.
 */

function isPlaceId(id: string): id is PlaceId {
    return Object.hasOwn(PLACES, id);
}

export function placeName(id: string): string {
    if (!isPlaceId(id)) throw new Error(`${id} is not a Pokémon Stadium place`);
    return PLACES[id];
}

export const stadiumPack: GamePack = {
    id: GAME_ID,
    title: 'Pokémon Stadium',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [],
        counters: [],
        flagSets: [],
        inventoryLayouts: [],
        missions: [],
        collectibles: [],
        reference: [],
        chips: [
            {
                id: 'gym-leader-tips',
                label: 'Gym leader tips?',
                prompt: 'In Pokémon Stadium I am in Gym Leader Castle. Which of my rental or transferred Pokémon should I bring against each gym leader, and in what order?',
                when: { at: 'gym-leader-castle' },
            },
            {
                id: 'mewtwo-tips',
                label: 'Beating Mewtwo?',
                prompt: 'In Pokémon Stadium I am about to fight Mewtwo. What team and moves beat it?',
                when: { at: 'vs-mewtwo' },
            },
        ],
        pinRules: [],
    },
    describeState: state => [placeName(state.locationId)],
};
