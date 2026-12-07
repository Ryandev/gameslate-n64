import type { GamePack, GameState } from '@gameslate/sdk';
import { PLACES, type PlaceId } from './places.js';
import { GAME_ID, SIDE_PREFIXES } from './source.js';
import { SPECIES_DISPLAY } from './species.js';

/*
 * What Pokémon Stadium means to GameSlate: the mode the player is in, and in a battle each side's
 * Pokémon out now (source.ts, battle.ts). Every condition names an id this file declares.
 */

const SIDE_TITLES = { p1: 'Player 1', p2: 'Opponent' } as const;

function isPlaceId(id: string): id is PlaceId {
    return Object.hasOwn(PLACES, id);
}

export function placeName(id: string): string {
    if (!isPlaceId(id)) throw new Error(`${id} is not a Pokémon Stadium place`);
    return PLACES[id];
}

export function speciesName(dex: number): string {
    const name = SPECIES_DISPLAY[String(dex)];
    if (!name) throw new Error(`${dex} is not a Pokémon Stadium species`);
    return name;
}

/** A side's Pokémon for the AI: "Player 1: Magnemite, level 30, 76/76 HP". */
function describeSide(state: GameState, prefix: (typeof SIDE_PREFIXES)[number]): string[] {
    const c = state.counters ?? {};
    const species = c[`${prefix}Species`];
    if (species === undefined) return [];
    return [`${SIDE_TITLES[prefix]}: ${speciesName(species)}, level ${c[`${prefix}Level`]}, ${c[`${prefix}Hp`]}/${c[`${prefix}MaxHp`]} HP`];
}

export const stadiumPack: GamePack = {
    id: GAME_ID,
    title: 'Pokémon Stadium',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [],
        counters: SIDE_PREFIXES.flatMap(p => [
            { id: `${p}Species`, label: 'Pokémon', display: SPECIES_DISPLAY },
            { id: `${p}Level`, label: 'Level' },
            { id: `${p}Hp`, label: 'HP', max: `${p}MaxHp` },
            { id: `${p}MaxHp`, label: 'Max HP' },
        ]),
        flagSets: [],
        /* the side's Pokémon out now; left out outside a battle, where it doesn't apply */
        inventoryLayouts: SIDE_PREFIXES.map(p => ({
            kind: 'counters' as const,
            id: p,
            title: SIDE_TITLES[p],
            counters: [`${p}Species`, `${p}Level`, `${p}Hp`],
            hideMissing: true,
        })),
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
    describeState: state => [
        state.flags['inBattle'] ? `${placeName(state.locationId)}, in a battle` : placeName(state.locationId),
        ...SIDE_PREFIXES.flatMap(p => describeSide(state, p)),
    ],
};
