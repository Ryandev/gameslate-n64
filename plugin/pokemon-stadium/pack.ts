import { n64Theme } from '../n64-theme.js';
import { rawKeyName } from '../table-key.js';
import type { GamePack, GameState } from '@gameslate/sdk';
import { PLACES, type PlaceId } from './places.js';
import { STADIUM_REFERENCE } from './reference.js';
import { GAME_ID, SIDE_PREFIXES, type SidePrefix } from './source.js';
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

/** A species by dex number; one past the 151 names (a hacked party's) by its number (HACKED-02). */
export const speciesName = (dex: number): string => SPECIES_DISPLAY[String(dex)] ?? rawKeyName('species', dex);

/** A side's Pokémon for the AI: "Player 1: Magnemite, level 30, 76/76 HP". */
function describeSide(state: GameState, prefix: SidePrefix): string[] {
    const c = state.counters ?? {};
    if (c[`${prefix}Level`] === undefined) return [];
    /* the source sends a side's four counters together, or none */
    const get = (id: string) => {
        const value = c[`${prefix}${id}`];
        if (value === undefined) throw new Error(`Pokémon Stadium: ${prefix}Level without ${prefix}${id}`);
        return value;
    };
    return [`${SIDE_TITLES[prefix]}: ${speciesName(get('Species'))}, level ${get('Level')}, ${get('Hp')}/${get('MaxHp')} HP`];
}

export const stadiumPack: GamePack = {
    /* the title's blue, sky and logo yellow */
    theme: n64Theme({ base: '#031a3d', accent: '#f3d205', page: ['#ccf6fc', '#6f95d1'] }),
    id: GAME_ID,
    title: 'Pokémon Stadium',
    world: { unitsPerMeter: 1 },
    /* battles happen on one fixed arena: no space a map would help with (README, Map) */
    panels: { map: false },
    catalogue: {
        items: [],
        counters: SIDE_PREFIXES.flatMap(p => [
            { id: `${p}Species`, label: 'Pokémon', display: SPECIES_DISPLAY },
            { id: `${p}Level`, label: 'Level' },
            /* a quantity held (health, ammo, money, a level), not progress toward a whole (design rule 12) */
            { id: `${p}Hp`, label: 'HP', max: `${p}MaxHp`, amount: true as const },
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
        reference: STADIUM_REFERENCE,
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
