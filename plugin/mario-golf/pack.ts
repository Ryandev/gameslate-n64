import { n64Theme } from '../n64-theme.js';
import { rawKeyName, rawValueOf } from '../table-key.js';
import type { GamePack, GameState } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';
import { CLUBS, COURSES, GAME_ID, GOLFERS, holeStrokesId, LIES, MODES, RAW_CLUB_INDEX, RAW_CLUB_SLOT, RAW_COURSE_INDEX, RAW_HOLE_INDEX } from './data.js';

/*
 * What Mario Golf means to GameSlate: the course, the hole, its par and wind, the golfer on the tee,
 * their strokes, lie and club, and their score card (source.ts). Every condition names an id this
 * file declares.
 */

const HOLE_NUMBERS = Array.from({ length: C.COURSE_HOLE_COUNT }, (_, i) => i + 1);
/* the modes whose card holds something other than strokes, which the pack doesn't read (source.ts) */
const UNTRACKED_CARDS: ReadonlyMap<string, string> = new Map([
    ['match', 'holes won'],
    ['get-character', 'holes won'],
    ['skins', 'skins'],
    ['club-slots', 'skins'],
    ['ring-shot', 'rings and stars'],
]);
const displayOf = (names: ReadonlyMap<number, string>) => Object.fromEntries([...names].map(([value, name]) => [String(value), name]));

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
    if (golfer) return golfer.name;
    /* a character past the golfers (a hacked game's) is held raw (HACKED-02) */
    const raw = inventory.map(id => rawValueOf(id, 'golfer')).find(value => value !== undefined);
    if (raw === undefined) throw new Error(`a Mario Golf round has its golfer on the tee, not ${inventory.join(', ')}`);
    return rawKeyName('golfer', raw);
}

function variantLabel(variant: string | undefined): string {
    const found = VARIANTS.find(v => v.id === variant);
    if (!found) throw new Error(`${variant ?? 'no variant'} is not a Mario Golf mode`);
    return found.label;
}

/* a Surface past the enum (a hacked game's) is named by its number (HACKED-02) */
const lieName = (lie: number): string => LIES.get(lie)?.toLowerCase() ?? rawKeyName('surface', lie);

/* a ClubType past those the decomp names (a hacked bag's) is named by its number (HACKED-02) */
const clubName = (club: number): string => CLUBS.get(club)?.toLowerCase() ?? rawKeyName('club', club);

/* the shot's lie and club (the club once the shot is set up), and the hole's wind */
function describeShot(counters: Record<string, number>): string {
    const { lie, club, wind } = counters;
    if (lie === undefined || wind === undefined) throw new Error('a Mario Golf round has its lie and wind');
    /* a bag slot or club index past the tables (a hacked game's) names the club by that key (HACKED-02) */
    const slot = counters[RAW_CLUB_SLOT];
    const index = counters[RAW_CLUB_INDEX];
    const held = club !== undefined ? clubName(club) : slot !== undefined ? rawKeyName('club slot', slot) : index !== undefined ? rawKeyName('club index', index) : undefined;
    const withClub = held === undefined ? '' : `, ${held} in hand`;
    return `the ball lies: ${lieName(lie)}${withClub}; wind ${wind} m`;
}

function describeCard(counters: Record<string, number>, variant: string | undefined): string[] {
    const untracked = variant === undefined ? undefined : UNTRACKED_CARDS.get(variant);
    if (untracked !== undefined) return [`this mode's score card (${untracked}) isn't tracked`];
    const { roundStrokes, roundToPar } = counters;
    if (roundStrokes === undefined || roundToPar === undefined) return [];
    const holes = HOLE_NUMBERS.filter(h => counters[holeStrokesId(h)] !== undefined);
    if (holes.length === 0) return ['no hole finished yet this round'];
    const toPar = roundToPar === 0 ? 'even' : roundToPar > 0 ? `${roundToPar} over par` : `${-roundToPar} under par`;
    const card = holes.map(h => `${h}: ${counters[holeStrokesId(h)]}`).join(', ');
    return [`score card (strokes by hole) ${card}; ${roundStrokes} strokes, ${toPar}`];
}

function describeRound(state: GameState): string[] {
    const counters = state.counters ?? {};
    const { hole, par, strokes, players } = counters;
    if (strokes === undefined || players === undefined) throw new Error('a Mario Golf round has its strokes and players');
    /* the driving range has no hole, so no hole or par; a hole or course index past the tables is told raw (source.ts) */
    const rawHole = counters[RAW_HOLE_INDEX];
    const rawCourse = counters[RAW_COURSE_INDEX];
    const offTable = rawHole !== undefined ? rawKeyName('hole index', rawHole) : rawCourse !== undefined ? rawKeyName('course index', rawCourse) : undefined;
    const where = hole !== undefined && par !== undefined ? `, hole ${hole}, par ${par}` : offTable !== undefined ? `, on a hole past the course's tables (${offTable})` : '';
    return [
        `playing ${courseName(state.locationId)} (${variantLabel(state.variant)})${where}`,
        `${golferName(state)}${state.flags?.cpuTurn ? ' (computer)' : ''} has taken ${strokes} stroke${strokes === 1 ? '' : 's'} on this hole`,
        describeShot(counters),
        ...describeCard(counters, state.variant),
        ...(players > 1 ? [`${players} golfers in the round`] : []),
    ];
}

export const mgPack: GamePack = {
    /* the course's dark green and its bright sky; a green page would read as done */
    theme: {
        ...n64Theme({ base: '#071a06', accent: '#ffd23f', page: ['#b8ecff', '#5cc4ec'] }),
        tabIcons: { inventory: 'golfer_mario' },
    },
    id: GAME_ID,
    title: 'Mario Golf',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: GOLFERS.map(g => ({ id: `golfer_${g.id}`, label: g.name, category: 'Golfer', icon: `golfer_${g.id}` })),
        counters: [
            /* where the player stands now, not progress toward a whole: there is nothing to list (design rule 12) */
            { id: 'hole', label: 'Hole', max: C.COURSE_HOLE_COUNT, amount: true },
            { id: 'par', label: 'Par' },
            { id: 'strokes', label: 'Strokes' },
            { id: 'players', label: 'Golfers', max: C.PLAYER_COUNT_MAX },
            { id: 'cupPosition', label: 'Cup position', max: C.CUP_POSITION_COUNT },
            { id: 'wind', label: 'Wind (m)' },
            { id: 'lie', label: 'Lie', display: displayOf(LIES) },
            { id: 'club', label: 'Club', display: displayOf(CLUBS) },
            { id: RAW_HOLE_INDEX, label: 'Hole index' },
            { id: RAW_COURSE_INDEX, label: 'Course index' },
            { id: RAW_CLUB_SLOT, label: 'Club slot' },
            { id: RAW_CLUB_INDEX, label: 'Club index' },
            { id: 'roundStrokes', label: 'Total strokes' },
            { id: 'roundToPar', label: 'To par' },
            ...HOLE_NUMBERS.map(h => ({ id: holeStrokesId(h), label: `Hole ${h}` })),
        ],
        flagSets: [],
        inventoryLayouts: [
            /* a hole or course index past the tables (a hacked game's) shows raw where the hole would (HACKED-02) */
            { kind: 'counters', id: 'hole', title: 'This hole', counters: ['hole', 'par', RAW_HOLE_INDEX, RAW_COURSE_INDEX, 'strokes', 'wind'], hideMissing: true },
            { kind: 'counters', id: 'shot', title: 'This shot', counters: ['lie', 'club', RAW_CLUB_SLOT, RAW_CLUB_INDEX], hideMissing: true },
            {
                kind: 'counters',
                id: 'card',
                title: 'Score card',
                counters: ['roundStrokes', 'roundToPar', ...HOLE_NUMBERS.map(holeStrokesId)],
                hideMissing: true,
            },
            /* who's on the tee, not a roster: no count, the others not greyed (the core's ITEMS-19) */
            {
                kind: 'slotGrid',
                id: 'golfer',
                title: 'On the tee',
                columns: 6,
                slots: GOLFERS.map(g => `golfer_${g.id}`),
                pick: 'one',
            },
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
