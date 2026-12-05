import type { CatalogueMission, GamePack } from '@gameslate/sdk';
import { HONEYCOMBS, JIGGIES } from './collectibles.js';
import { BK_PLACES, getLevel, NOTE_LEVELS } from './maps.js';
import {
    GAME_ID,
    HONEYCOMB_COUNT,
    honeycombFlag,
    JIGGY_COUNT,
    jiggyFlag,
    MOVES,
    MUMBO_TOKEN_COUNT,
    NOTES_PER_LEVEL,
    notesCounter,
} from './source.js';

/*
 * What Banjo-Kazooie means to GameSlate: every jiggy and empty honeycomb piece as a mission under
 * its world, each world's 100 notes, the moves learned, and what Banjo carries. Every condition
 * names an id this file or source.ts declares.
 */

/* nine worlds of 100 notes */
const NOTE_TOTAL = NOTES_PER_LEVEL * NOTE_LEVELS.length;
/* health is 5 units plus one per six honeycomb pieces, up to 8, or 16 with the double-health
 * cheat (func_8034789C and item_adjustByDiffWithHud, code_BEF20.c) */
const PIECES_PER_HEALTH = 6;
const HEALTH_BASE = 5;
const HEALTH_MAX = 8;
const HEALTH_CHEAT_MAX = 16;
/* the most each can be carried, with Cheato's doubling (item_adjustByDiffWithHud) */
const EGGS_MAX = 200;
const RED_FEATHERS_MAX = 100;
const GOLD_FEATHERS_MAX = 20;
const JINJOS_PER_LEVEL = 5;
const LOW_HEALTH = 2;

const jiggyMissions: CatalogueMission[] = JIGGIES.map(j => ({
    id: jiggyFlag(j.slug),
    title: j.title,
    group: 'main',
    section: getLevel(j.level).name,
    done: { flag: jiggyFlag(j.slug) },
}));

const honeycombMissions: CatalogueMission[] = HONEYCOMBS.map(h => ({
    id: honeycombFlag(h.slug),
    title: `Honeycomb piece: ${h.title}`,
    group: 'side',
    section: getLevel(h.level).name,
    done: { flag: honeycombFlag(h.slug) },
}));

const noteMissions: CatalogueMission[] = NOTE_LEVELS.map(l => ({
    id: notesCounter(l.slug),
    title: `All ${NOTES_PER_LEVEL} notes`,
    group: 'side',
    section: l.name,
    done: { counter: notesCounter(l.slug), gte: NOTES_PER_LEVEL },
}));

const LOCATIONS: Readonly<Record<string, string>> = {
    menus: 'the menus',
    cutscene: 'a cutscene',
    ...Object.fromEntries(
        BK_PLACES.map(p => {
            const level = getLevel(p.level).name;
            return [p.slug, p.name === level || p.name.startsWith(level) ? p.name : `${p.name}, ${level}`];
        }),
    ),
};

export function placeName(locationId: string): string {
    const name = LOCATIONS[locationId];
    if (name === undefined) throw new Error(`Banjo-Kazooie location ${locationId} is not a place`);
    return name;
}

export const bkPack: GamePack = {
    id: GAME_ID,
    title: 'Banjo-Kazooie',
    /* raw game units, as every N64 pack: no map scales them yet */
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: MOVES.map(m => ({ id: m.id, label: m.label, category: 'moves', short: m.label.split(' ')[0] })),
        counters: [
            { id: 'jiggies', label: 'Jiggies', max: JIGGY_COUNT },
            { id: 'notes', label: 'Notes (best per world)', max: NOTE_TOTAL },
            { id: 'honeycombs', label: 'Empty honeycomb pieces', max: HONEYCOMB_COUNT },
            { id: 'mumboTokensFound', label: 'Mumbo tokens found', max: MUMBO_TOKEN_COUNT },
            ...NOTE_LEVELS.map(l => ({ id: notesCounter(l.slug), label: `${l.name} notes`, max: NOTES_PER_LEVEL })),
            { id: 'levelNotes', label: 'Notes this visit', max: NOTES_PER_LEVEL },
            { id: 'health', label: 'Honeycombs', role: 'health', max: 'healthMax' },
            { id: 'healthMax', label: 'Honeycomb health', max: HEALTH_CHEAT_MAX },
            { id: 'lives', label: 'Lives' },
            { id: 'eggs', label: 'Eggs', max: EGGS_MAX },
            { id: 'redFeathers', label: 'Red feathers', max: RED_FEATHERS_MAX },
            { id: 'goldFeathers', label: 'Gold feathers', max: GOLD_FEATHERS_MAX },
            { id: 'jinjos', label: 'Jinjos', max: JINJOS_PER_LEVEL },
            { id: 'air', label: 'Air' },
            { id: 'mumboTokens', label: 'Mumbo tokens held' },
        ],
        flagSets: [],
        inventoryLayouts: [
            { kind: 'counters', id: 'banjo', title: 'Banjo', counters: ['health', 'lives', 'eggs', 'redFeathers', 'goldFeathers', 'mumboTokens'] },
            { kind: 'counters', id: 'world', title: 'This world', counters: ['levelNotes', 'jinjos'] },
            { kind: 'counters', id: 'progress', title: 'Progress', counters: ['jiggies', 'notes', 'honeycombs', 'mumboTokensFound'] },
            { kind: 'slotGrid', id: 'moves', title: 'Moves', columns: 6, slots: MOVES.map(m => m.id) },
        ],
        missions: [...jiggyMissions, ...honeycombMissions, ...noteMissions],
        collectibles: [],
        reference: [
            {
                id: 'honeycombs',
                title: 'Empty honeycombs',
                entries: [
                    {
                        id: 'health',
                        title: `${PIECES_PER_HEALTH} pieces`,
                        notes: [`Each six add a unit of health to the ${HEALTH_BASE} Banjo starts with, up to ${HEALTH_MAX}.`],
                    },
                    { id: 'all', title: `${HONEYCOMB_COUNT} pieces`, notes: ['Six are in Spiral Mountain, two in each world.'] },
                ],
            },
        ],
        chips: [
            {
                id: 'jiggy-hint',
                label: 'Jiggies left here?',
                prompt: 'In Banjo-Kazooie I am in {location}. Which jiggies are in this world, and how do I get them? Keep it to hints.',
                when: { counter: 'levelNotes', gte: 0 },
            },
            {
                id: 'low-health',
                label: 'Low on health',
                prompt: 'In Banjo-Kazooie I am in {location} with {counter:health} honeycombs of health left. Where can I refill nearby?',
                when: { counter: 'health', lte: LOW_HEALTH },
            },
        ],
        pinRules: [],
    },
    describeState: state => {
        const c = state.counters ?? {};
        return [
            placeName(state.locationId),
            ...(c.jiggies !== undefined ? [`${c.jiggies} of ${JIGGY_COUNT} jiggies, ${c.notes ?? '?'} of ${NOTE_TOTAL} notes`] : []),
            ...(c.health !== undefined ? [`${c.health} of ${c.healthMax ?? '?'} honeycombs of health, ${c.lives ?? '?'} lives`] : []),
            ...(c.levelNotes !== undefined ? [`${c.levelNotes} notes this visit`] : []),
        ];
    },
};
