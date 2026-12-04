import type { GamePack, GameState } from '@gameslate/sdk';
import { STAGES } from './places.js';
import { GAME_ID, HEALTH_MAX, stageId } from './source.js';

/*
 * What Castlevania: Legacy of Darkness means to GameSlate in its first cut: the stage, health and
 * red jewels (source.ts). Every condition names an id this file declares.
 */

const NAMES: ReadonlyMap<string, string> = new Map([...STAGES.values()].map(name => [stageId(name), name]));

export function placeName(id: string): string {
    if (id === 'scene') return 'A story scene';
    if (id === 'menus') return 'Menus';
    const name = NAMES.get(id);
    if (name !== undefined) return name;
    const area = /^area-(0x[0-9a-f]{2})$/.exec(id);
    if (area?.[1]) return `An area not named yet (map ${area[1]})`;
    throw new Error(`${id} is not a Legacy of Darkness place`);
}

/* the chip's threshold: a third of the bar */
const LOW_HEALTH = Math.floor(HEALTH_MAX / 3);

function describeVitals(state: GameState): string {
    const { health, jewels } = state.counters ?? {};
    if (health === undefined || jewels === undefined) throw new Error('a stage has health and jewels');
    return `health ${Math.round((health / HEALTH_MAX) * 100)}%, ${jewels} red jewels`;
}

export const cvlodPack: GamePack = {
    id: GAME_ID,
    title: 'Castlevania: Legacy of Darkness',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [],
        counters: [
            { id: 'health', label: 'Health', role: 'health', max: HEALTH_MAX, format: 'percent' },
            { id: 'jewels', label: 'Red jewels' },
        ],
        flagSets: [],
        inventoryLayouts: [{ kind: 'counters', id: 'vitals', title: 'Vitals', counters: ['health', 'jewels'] }],
        missions: [],
        collectibles: [],
        reference: [
            {
                id: 'stages',
                title: 'Stages',
                entries: [
                    {
                        id: 'names',
                        title: 'Stages GameSlate names',
                        notes: [...new Set(STAGES.values())],
                    },
                ],
            },
        ],
        chips: [
            {
                id: 'low-health',
                label: 'Healing nearby?',
                prompt: 'In Castlevania: Legacy of Darkness I am low on health in {location}. Where can I heal or buy healing items?',
                when: { counter: 'health', lte: LOW_HEALTH },
            },
        ],
        pinRules: [],
    },
    describeState: state => {
        if (state.phase !== 'in_stage') return [placeName(state.locationId)];
        return [placeName(state.locationId), describeVitals(state)];
    },
};
