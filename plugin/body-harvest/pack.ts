import { n64Theme } from '../n64-theme.js';
import { noLabelsContext, type GamePack, type GameState, type PackViewContext, type StatusStripView } from '@gameslate/sdk';
import { CARRIED_GRID_SLOTS, CARRIED_ITEMS, carriedItemId, FUEL_REFILL, LEVEL_WEAPON_ITEMS } from './carried.js';
import { LEVEL_MISSIONS, MISSION_COUNTS, missionId } from './level-missions.js';
import { MISSION_SETS, missionsSet, type MissionSet } from './mission-sets.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { REFERENCE } from './reference.js';
import { isLevelId, PLACES, type PlaceId } from './places.js';
import { FUEL_GAUGE_FULL, GAME_ID, LOW_FUEL } from './source.js';

/*
 * What Body Harvest means to GameSlate: the level, what the game is doing, the hit points of Adam
 * or the vehicle he's in and the vehicle's fuel, and what Adam carries (source.ts, carried.ts).
 * Every condition names an id this file declares.
 */

/* Adam at full health, as the decomp measured (VehicleInstance.hitPoints) */
const ADAM_FULL_HIT_POINTS = 600;
const LOW_HIT_POINTS = ADAM_FULL_HIT_POINTS / 4;

/* the fuel as the HUD's gauge shows it: a share of FUEL_GAUGE_FULL */
const fuelPct = (fuel: number) => Math.round((fuel / FUEL_GAUGE_FULL) * 100);

/* the carried items' names, in the list's order: a level's own weapon said to be the level's */
function carriedLabels(inventory: readonly string[]): string[] {
    return CARRIED_ITEMS.filter(item => inventory.includes(item.id)).map(item => (LEVEL_WEAPON_ITEMS.has(item.id) ? `${item.label} (the level's alien weapon)` : item.label));
}

/* what Adam carries, for the AI: nothing said where the list isn't read (the frontend) */
function carriedFacts(inventory: readonly string[] | undefined): string[] {
    if (inventory === undefined) return [];
    const carried = carriedLabels(inventory);
    return [
        ...(carried.length === 0 ? [] : [`Carrying: ${carried.join(', ')}`]),
        /* the game's own answer to low fuel, when he has it */
        ...(inventory.includes(carriedItemId(FUEL_REFILL)) ? ["A Fuel refill is carried: the vehicle menu's refuel entry uses it to fill the tank"] : []),
    ];
}

/* the level's missions by state, for the AI, by the titles the panel shows: nothing while the words aren't read */
function missionFacts(state: GameState, context: PackViewContext): string[] {
    const level = state.locationId;
    if (!isLevelId(level)) return [];
    const completed = missionsSet(state.flagSets, MISSION_SETS.completed, MISSION_COUNTS[level]) ?? [];
    /* done wins, as on the panel: the level's end sets every completion bit, a failed one's too */
    const shown = (set: MissionSet, m: number) => set !== MISSION_SETS.failed || !completed.includes(m);
    const line = (what: string, set: MissionSet): string[] => {
        const missions = missionsSet(state.flagSets, set, MISSION_COUNTS[level])?.filter(m => shown(set, m));
        if (missions === undefined || missions.length === 0) return [];
        return [`${what}: ${missions.map(m => context.missionTitle(missionId(level, m))).join(', ')}`];
    };
    return [...line('Missions under way', MISSION_SETS.active), ...line('Missions completed', MISSION_SETS.completed), ...line('Missions failed', MISSION_SETS.failed)];
}

function isPlaceId(id: string): id is PlaceId {
    return Object.hasOwn(PLACES, id);
}

export function placeName(id: string): string {
    if (!isPlaceId(id)) throw new Error(`${id} is not a Body Harvest place`);
    return PLACES[id];
}

/** The level, and Adam's or his vehicle's hit points: only where the source reads them (in play). */
export function statusStrip(state: GameState): StatusStripView | null {
    if (state.locationId === 'frontend') return null;
    const c = state.counters ?? {};
    const place = placeName(state.locationId);
    if (c.hitPoints === undefined) return { label: place };
    const onFoot = c.onFoot === 1;
    const fuel = c.fuel === undefined ? '' : `, fuel ${fuelPct(c.fuel)}%`;
    return {
        label: place,
        detail: onFoot ? 'Adam on foot' : `In a vehicle${fuel}`,
        right: `${c.hitPoints} HP`,
        /* a vehicle's full hit points differ by type and aren't known: no bar, no warning */
        ...(onFoot
            ? {
                  progressPct: Math.min(100, Math.max(0, (c.hitPoints / ADAM_FULL_HIT_POINTS) * 100)),
                  tone: c.hitPoints <= LOW_HIT_POINTS ? 'warning' : 'normal',
              }
            : /* the HUD flashes its fuel gauge here */
              c.fuel !== undefined && c.fuel <= LOW_FUEL
              ? { tone: 'warning' }
              : {}),
    };
}

export const bodyHarvestPack: GamePack = {
    /* the intro's Earth orbit; steel pages, the logo's blue */
    theme: n64Theme({ base: '#08101c', accent: '#4aa8ff', page: ['#b8c4d4', '#7d8ca3'] }),
    id: GAME_ID,
    title: 'Body Harvest',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: CARRIED_ITEMS,
        counters: [
            { id: 'hitPoints', label: 'Hit points', role: 'health' },
            { id: 'onFoot', label: 'On foot', display: { '0': 'In a vehicle', '1': 'On foot' } },
            /* a vehicle's, as a share of the HUD's gauge */
            /* a quantity held (health, ammo, money, a level), not progress toward a whole (design rule 12) */
            { id: 'fuel', label: 'Fuel', max: FUEL_GAUGE_FULL, format: 'percent', amount: true },
        ],
        /* the mission words (source.ts): the missions' status, and what the mission-target pins hide by */
        flagSets: Object.values(MISSION_SETS),
        inventoryLayouts: [
            /* fuel only in a vehicle with a gauge: on foot it doesn't apply */
            { kind: 'counters', id: 'adam', title: 'Adam', counters: ['onFoot', 'hitPoints', 'fuel'], hideMissing: true },
            /* the HUD picker's list: in a vehicle with weapons of its own, those replace Adam's (set aside);
             * id 10's cell is the level's own weapon, drawn in that level only */
            { kind: 'slotGrid', id: 'carried', title: 'Weapons ready', columns: 6, slots: CARRIED_GRID_SLOTS },
        ],
        /* each level's, once started there (level-missions.ts) */
        missions: LEVEL_MISSIONS,
        collectibles: [],
        /* levels, vehicles and fuel, and fighting the harvest (reference.ts) */
        reference: REFERENCE,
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
            {
                id: 'low-fuel',
                label: 'Low on fuel',
                prompt: 'In Body Harvest I am in {location} and my vehicle is low on fuel ({counter:fuel} of the gauge). How can I refuel, or where can I find another vehicle?',
                /* where the HUD flashes the gauge; fuel is read only in a vehicle with one */
                when: { counter: 'fuel', lte: LOW_FUEL },
            },
        ],
        pinRules: [],
        pinCategories: [
            { id: PIN_CATEGORIES.vehicles, label: 'Vehicles', shownByDefault: true },
            { id: PIN_CATEGORIES.signposts, label: 'Signposts', shownByDefault: true },
            /* where each mission sends Adam: a spoiler until asked for */
            { id: PIN_CATEGORIES.missionTargets, label: 'Mission targets', shownByDefault: false },
        ],
    },
    ui: { statusStrip },
    describeState: (state, context = noLabelsContext(bodyHarvestPack.catalogue)) => {
        const c = state.counters ?? {};
        const place = placeName(state.locationId);
        return [
            place,
            ...(c.hitPoints === undefined ? [] : [`${c.onFoot === 1 ? 'Adam on foot' : 'In a vehicle'}: ${c.hitPoints} hit points`]),
            ...(c.fuel === undefined ? [] : [`Fuel: ${fuelPct(c.fuel)}% of the gauge`]),
            ...carriedFacts(state.inventory),
            ...missionFacts(state, context),
        ];
    },
};
