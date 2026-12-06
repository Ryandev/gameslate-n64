import type { GamePack, GameState } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';
import { COURSES, GAME_ID, GOLFERS, MODES } from './data.js';

/*
 * What Mario Golf means to GameSlate in its first cut: the course, the hole and its par, the golfer
 * on the tee and their strokes (source.ts). Every condition names an id this file declares.
 */

/*
 * A hole with more than one cup position pins each as "Cup position N" (map.ts); the round plays one,
 * the counter cupPosition, so the others are hidden. Without the counter (unknown), every pin shows.
 */
const CUP_PIN_RULES = Array.from({ length: C.CUP_POSITION_COUNT }, (_, i) => ({
    id: `cup-position-${i + 1}`,
    match: { label: `Cup position ${i + 1}` },
    hiddenWhen: { not: { counter: 'cupPosition', gte: i + 1, lte: i + 1 } },
}));

const VARIANTS = [...new Map(MODES.map(m => [m.id, m.name])).entries()].map(([id, label]) => ({ id, label }));

function courseName(id: string): string {
    const course = COURSES.find(c => c.id === id);
    if (!course) throw new Error(`${id} is not a Mario Golf course`);
    return course.name;
}

function golferName(state: GameState): string {
    /* a round always reads whose turn it is (source.ts) */
    if (!state.inventory) throw new Error('a Mario Golf round has its golfer on the tee read');
    const inventory = state.inventory;
    const golfer = GOLFERS.find(g => inventory.includes(`golfer_${g.id}`));
    if (!golfer) throw new Error(`a Mario Golf round has its golfer on the tee, not ${inventory.join(', ')}`);
    return golfer.name;
}

function variantLabel(variant: string | undefined): string {
    const found = VARIANTS.find(v => v.id === variant);
    if (!found) throw new Error(`${variant ?? 'no variant'} is not a Mario Golf mode`);
    return found.label;
}

function describeRound(state: GameState): string[] {
    const { hole, par, strokes, players } = state.counters ?? {};
    if (strokes === undefined || players === undefined) throw new Error('a Mario Golf round has its strokes and players');
    /* the driving range has no hole, so no hole or par (source.ts) */
    const where = hole === undefined || par === undefined ? '' : `, hole ${hole}, par ${par}`;
    return [
        `playing ${courseName(state.locationId)} (${variantLabel(state.variant)})${where}`,
        `${golferName(state)}${state.flags?.cpuTurn ? ' (computer)' : ''} has taken ${strokes} stroke${strokes === 1 ? '' : 's'} on this hole`,
        ...(players > 1 ? [`${players} golfers in the round`] : []),
    ];
}

export const mgPack: GamePack = {
    id: GAME_ID,
    title: 'Mario Golf',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: GOLFERS.map(g => ({ id: `golfer_${g.id}`, label: g.name, category: 'Golfer' })),
        counters: [
            { id: 'hole', label: 'Hole', max: C.COURSE_HOLE_COUNT },
            { id: 'par', label: 'Par' },
            { id: 'strokes', label: 'Strokes' },
            { id: 'players', label: 'Golfers', max: C.PLAYER_COUNT_MAX },
            { id: 'cupPosition', label: 'Cup position', max: C.CUP_POSITION_COUNT },
        ],
        flagSets: [],
        inventoryLayouts: [
            { kind: 'counters', id: 'hole', title: 'This hole', counters: ['hole', 'par', 'strokes'] },
            { kind: 'slotGrid', id: 'golfer', title: 'On the tee', columns: 6, slots: GOLFERS.map(g => `golfer_${g.id}`) },
        ],
        missions: [],
        collectibles: [],
        reference: [
            {
                id: 'courses',
                title: 'Courses',
                entries: [{ id: 'courses', title: 'Courses', notes: COURSES.map(c => c.name) }],
            },
        ],
        chips: [
            {
                id: 'hole-tips',
                label: 'How do I play this hole?',
                prompt: 'In Mario Golf I am on hole {counter:hole} (par {counter:par}) of {location}. How should I play it: club choice, wind and hazards?',
                when: { counter: 'hole', gte: 1 },
            },
        ],
        pinRules: CUP_PIN_RULES,
        variants: VARIANTS,
    },
    describeState: state => (state.phase === 'in_stage' ? describeRound(state) : []),
};
