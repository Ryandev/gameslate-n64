import type { GamePack, GameState, StatusStripView } from '@gameslate/sdk';
import { MISSION_SETS } from './mission-sets.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { PLACES, type PlaceId } from './places.js';
import { GAME_ID } from './source.js';

/*
 * What Body Harvest means to GameSlate in its first cut: the level, what the game is doing, and
 * the hit points of Adam or the vehicle he's in (source.ts). Every condition names an id this
 * file declares.
 */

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

/** The level, and Adam's or his vehicle's hit points: only where the source reads them (in play). */
export function statusStrip(state: GameState): StatusStripView | null {
    if (state.locationId === 'frontend') return null;
    const c = state.counters ?? {};
    const place = placeName(state.locationId);
    if (c.hitPoints === undefined) return { label: place };
    const onFoot = c.onFoot === 1;
    return {
        label: place,
        detail: onFoot ? 'Adam on foot' : 'In a vehicle',
        right: `${c.hitPoints} HP`,
        /* a vehicle's full hit points differ by type and aren't known: no bar, no warning */
        ...(onFoot
            ? {
                  progressPct: Math.min(100, Math.max(0, (c.hitPoints / ADAM_FULL_HIT_POINTS) * 100)),
                  tone: c.hitPoints <= LOW_HIT_POINTS ? 'warning' : 'normal',
              }
            : {}),
    };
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
        /* the mission words (source.ts), which the mission-target pins hide by */
        flagSets: Object.values(MISSION_SETS),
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
        pinCategories: [
            { id: PIN_CATEGORIES.vehicles, label: 'Vehicles', shownByDefault: true },
            { id: PIN_CATEGORIES.signposts, label: 'Signposts', shownByDefault: true },
            /* where each mission sends Adam: a spoiler until asked for */
            { id: PIN_CATEGORIES.missionTargets, label: 'Mission targets', shownByDefault: false },
        ],
    },
    ui: { statusStrip },
    describeState: state => {
        const c = state.counters ?? {};
        const place = placeName(state.locationId);
        if (c.hitPoints === undefined) return [place];
        return [place, `${c.onFoot === 1 ? 'Adam on foot' : 'In a vehicle'}: ${c.hitPoints} hit points`];
    },
};
