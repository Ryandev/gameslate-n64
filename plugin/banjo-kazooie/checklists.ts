import type { CollectibleEntry, CollectibleSet, Condition } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';
import { PLACE_HOLDINGS } from './collectible-places.js';
import { HONEYCOMBS, honeycombFlag, JIGGIES, jiggyFlag, MUMBO_TOKEN_SET, scoreBitAt, type BkCollectible } from './collectibles.js';
import { GIVEN, UNPINNED } from './given.js';
import { BK_PLACES, getLevel, NOTE_LEVELS, type BkPlace } from './maps.js';
import { JINJO_COLOURS, jinjoCounter, NOTE_DOORS, noteDoorFlag, PUZZLES, puzzleCounter, WORLD_ENTRANCES, worldOpenFlag, type BkPuzzle } from './progress.js';
import { NOTES_PER_LEVEL, notesCounter } from './source.js';

/*
 * The checklists Items' progress counts open (design rule 12). A row is ticked by the very save
 * bit or count its counter counts (source.ts, saveCounters), and says which place it is in
 * (collectible-places.ts) and who hands it over (given.ts).
 */

const LAIR_NAME = getLevel(C.LEVEL_6_LAIR).name;

type Kind = keyof (typeof PLACE_HOLDINGS)[string];

/** The places holding a collectible: a jiggy may stand in several seasons of Click Clock Wood. */
function placesOf(kind: Kind, id: string | number): BkPlace[] {
    return BK_PLACES.filter(p => {
        const held: readonly (string | number)[] = PLACE_HOLDINGS[p.slug]?.[kind] ?? [];
        return held.includes(id);
    });
}

const PINNED = 'The Map pins it there.';
/* off on the Map until the player asks (pack.ts), so the row names the category to turn on */
const PINNED_WHEN_SHOWN = {
    jiggy: 'The Map pins it there, with Jiggies shown.',
    honeycomb: 'The Map pins it there, with Empty honeycomb pieces shown.',
    token: 'The Map pins it there, with Mumbo tokens shown.',
} as const;
const inPlaces = (places: readonly BkPlace[]) => `${places.map(p => p.name).join(' or ')}.`;

function whereOf(kind: 'jiggy' | 'honeycomb', c: BkCollectible): string {
    const loose = UNPINNED.find(u => u.kind === kind && u.id === c.id);
    if (loose) return loose.where;
    const places = placesOf(kind === 'jiggy' ? 'jiggies' : 'honeycombs', c.slug);
    if (places.length === 0) throw new Error(`Banjo-Kazooie ${kind} ${c.slug} is in no place`);
    const given = GIVEN.find(g => g.kind === kind && g.id === c.id);
    return [inPlaces(places), ...(given ? [given.how] : []), PINNED_WHEN_SHOWN[kind]].join(' ');
}

const collectibleRows = (kind: 'jiggy' | 'honeycomb', all: readonly BkCollectible[], flag: (slug: string) => string): CollectibleEntry[] =>
    all.map(c => ({
        id: flag(c.slug),
        name: c.title,
        locationName: getLevel(c.level).name,
        where: whereOf(kind, c),
        collectedBy: { flag: flag(c.slug) },
    }));

/* every token a place holds, by id; no placed token takes id 93 (README, Map: two stand on 94) */
const tokenRows: CollectibleEntry[] = Array.from({ length: C.MUMBOTOKEN_LAST }, (_, i) => i + 1).flatMap(id => {
    const places = placesOf('tokens', id);
    const [first] = places;
    if (!first) return [];
    return [
        {
            id: `token_${id}`,
            name: `Mumbo token ${id}`,
            locationName: getLevel(first.level).name,
            where: `${inPlaces(places)} ${PINNED_WHEN_SHOWN.token}`,
            collectedBy: { bit: { set: MUMBO_TOKEN_SET, ...scoreBitAt(id) } },
        },
    ];
});

/* The Jinjo item holds this visit's Jinjos, so only the world Banjo is in lists its five. */
const jinjoRows: CollectibleEntry[] = NOTE_LEVELS.flatMap(level => {
    const inWorld: Condition = { any: BK_PLACES.filter(p => p.level === level.id).map(p => ({ at: p.slug })) };
    return JINJO_COLOURS.map(j => {
        const places = placesOf('jinjos', j.slug).filter(p => p.level === level.id);
        const fromHut = level.id === C.LEVEL_1_MUMBOS_MOUNTAIN && j.slug === 'green';
        if ((places.length === 0) !== fromHut) throw new Error(`Banjo-Kazooie ${level.name}'s ${j.label}: ${places.length} places`);
        return {
            id: `jinjo_${level.slug}_${j.slug}`,
            name: j.label,
            locationName: level.name,
            /* the setup files place every Jinjo but one: a hut spawns it (code_41FB0.c, mm_resetHuts) */
            where: fromHut ? 'It comes out of a smashed hut.' : `${inPlaces(places)} ${PINNED}`,
            collectedBy: { counter: jinjoCounter(j.slug), gte: 1 },
            when: inWorld,
        };
    });
});

const noteRows: CollectibleEntry[] = NOTE_LEVELS.map(l => ({
    id: `all_${notesCounter(l.slug)}`,
    name: `All ${NOTES_PER_LEVEL} notes`,
    locationName: l.name,
    where: 'All in one visit: the save keeps the best count a visit reached, not which notes.',
    collectedBy: { counter: notesCounter(l.slug), gte: NOTES_PER_LEVEL },
}));

const noteDoorRows: CollectibleEntry[] = NOTE_DOORS.map(d => ({
    id: noteDoorFlag(d),
    name: `Note door ${d.notes}`,
    locationName: LAIR_NAME,
    needs: [[`${d.notes} notes, each world's best added up`]],
    collectedBy: { flag: noteDoorFlag(d) },
}));

const jiggies = (n: number) => `${n} ${n === 1 ? 'jiggy' : 'jiggies'}`;

/** A picture finished: exactly its pieces, as the game tests it (jigsawPicture_isJigsawPictureComplete's `==`, HACKED-01). */
export const puzzleDone = (p: BkPuzzle): Condition => ({ counter: puzzleCounter(p), gte: p.pieces, lte: p.pieces });

const puzzleRows: CollectibleEntry[] = PUZZLES.map(p => ({
    id: puzzleCounter(p),
    name: `${p.name} puzzle`,
    locationName: LAIR_NAME,
    needs: [[`${jiggies(p.pieces)} placed`]],
    collectedBy: puzzleDone(p),
}));

const worldRows: CollectibleEntry[] = WORLD_ENTRANCES.map(w => {
    const puzzle = PUZZLES.find(p => p.slug === w.slug);
    if (!puzzle) throw new Error(`Banjo-Kazooie world ${w.slug} has no puzzle`);
    return {
        id: worldOpenFlag(w.slug),
        name: puzzle.name,
        locationName: LAIR_NAME,
        needs: [[`Its puzzle finished: ${jiggies(puzzle.pieces)}`]],
        collectedBy: { flag: worldOpenFlag(w.slug) },
    };
});

/** The checklists that a count of another kind than their rows opens (`opens`): the notes and each puzzle's pieces. */
export const NOTES_CHECKLIST = 'notes-by-world';
export const PUZZLES_CHECKLIST = 'puzzles';
export const JINJOS_CHECKLIST = 'jinjos-here';

export const BK_CHECKLISTS: CollectibleSet[] = [
    { id: 'jiggies', title: 'Jiggies', noun: 'jiggy', counter: 'jiggies', entries: collectibleRows('jiggy', JIGGIES, jiggyFlag) },
    { id: 'honeycombs', title: 'Empty honeycomb pieces', noun: 'empty honeycomb piece', counter: 'honeycombs', icon: 'empty_honeycomb', entries: collectibleRows('honeycomb', HONEYCOMBS, honeycombFlag) },
    /* over a hundred numbered rows: only what's left, counted by world (ITEMS-44) */
    { id: 'mumbo-tokens', title: 'Mumbo tokens', noun: 'Mumbo token', counter: 'mumboTokensFound', icon: 'mumbo_token', rows: 'left', entries: tokenRows },
    { id: JINJOS_CHECKLIST, title: 'Jinjos in this world', noun: 'Jinjo', counter: 'jinjos', icon: 'jinjo', entries: jinjoRows },
    /* no `counter`: its rows are worlds, the count is notes, and the sheet would head nine rows "137/900" */
    { id: NOTES_CHECKLIST, title: 'Notes by world', noun: "world's notes", icon: 'note', entries: noteRows },
    { id: 'note-doors', title: 'Note doors', noun: 'note door', counter: 'noteDoorsOpen', entries: noteDoorRows },
    { id: PUZZLES_CHECKLIST, title: 'Puzzles', noun: 'puzzle', counter: 'puzzlesDone', entries: puzzleRows },
    { id: 'worlds', title: 'Worlds', noun: 'world', counter: 'worldsOpen', entries: worldRows },
];
