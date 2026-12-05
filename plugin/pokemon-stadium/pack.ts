import type { GamePack } from '@gameslate/sdk';
import { GAME_ID, type PlaceId } from './source.js';

/*
 * What Pokémon Stadium means to GameSlate in its first cut: the mode the player is in
 * (source.ts). Every condition names an id this file declares.
 */

/* typed by the source's place ids: a place without a name doesn't compile */
const PLACES: Readonly<Record<PlaceId, string>> = {
    intro: 'The N64 logo and intro',
    title: 'The title screen',
    'menu-select': 'The main menu',
    'area-select': 'Choosing an area',
    options: 'Options',
    gallery: 'The Gallery',
    'event-battle': 'Event Battle',
    stadium: 'Stadium (the cups)',
    'free-battle': 'Free Battle',
    'vs-mewtwo': 'VS Mewtwo',
    'kids-club': 'Kids Club',
    'victory-palace': 'Victory Palace',
    'pokemon-lab': 'Pokémon Lab',
    'gb-tower': 'GB Tower',
    'gym-leader-castle': 'Gym Leader Castle',
    'battle-now': 'Battle Now!',
};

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
