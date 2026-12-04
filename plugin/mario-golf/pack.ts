import type { GamePack, GameState } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';
import { COURSES, GAME_ID, GOLFERS, MODES } from './data.js';

/*
 * What Mario Golf means to GameSlate in its first cut: the course, the hole and its par, the golfer
 * on the tee and their strokes (source.ts). Every condition names an id this file declares.
 */

const VARIANTS = [...new Map(MODES.map(m => [m.id, m.name])).entries()].map(([id, label]) => ({ id, label }));

function courseName(id: string): string {
    const course = COURSES.find(c => c.id === id);
    if (!course) throw new Error(`${id} is not a Mario Golf course`);
    return course.name;
}

function describeRound(state: GameState): string[] {
    const { hole, par, strokes, players } = state.counters ?? {};
    if (hole === undefined || par === undefined || strokes === undefined || players === undefined)
        throw new Error('a Mario Golf round has its hole, par, strokes and players');
    const golfer = state.inventory.find(id => id.startsWith('golfer_'));
    const name = GOLFERS.find(g => `golfer_${g.id}` === golfer)?.name;
    return [
        `playing ${courseName(state.locationId)} (${VARIANTS.find(v => v.id === state.variant)?.label ?? state.variant}), hole ${hole}, par ${par}`,
        `${name ?? 'the golfer'}${state.flags?.cpuTurn ? ' (computer)' : ''} has taken ${strokes} stroke${strokes === 1 ? '' : 's'} on this hole`,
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
        ],
        flagSets: [],
        inventoryLayouts: [
            { kind: 'counters', id: 'hole', title: 'This hole', counters: ['hole', 'par', 'strokes'] },
            { kind: 'slotGrid', id: 'golfer', title: 'Golfer', columns: 6, slots: GOLFERS.map(g => `golfer_${g.id}`) },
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
        pinRules: [],
        variants: VARIANTS,
    },
    describeState: state => (state.phase === 'in_stage' ? describeRound(state) : []),
};
