import { n64Theme } from '../n64-theme.js';
import { rawKeyName } from '../table-key.js';
import type { CatalogueMission, GamePack } from '@gameslate/sdk';
import { BK_CHECKLISTS, JINJOS_CHECKLIST, NOTES_CHECKLIST, puzzleDone, PUZZLES_CHECKLIST } from './checklists.js';
import { HONEYCOMBS, JIGGIES, MUMBO_TOKEN_SET } from './collectibles.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { JINJO_ICONS, type HudSprite, type JinjoIcon } from './hud-icons.js';
import { CAULDRON_MISSIONS, LAIR, LAIR_ROUTE_MISSIONS } from './lair-missions.js';
import { BK_MANUAL } from './manual.js';
import { BK_PLACES, getLevel, NOTE_LEVELS } from './maps.js';
import {
    capacityCounter,
    CHEATO_CODES,
    cheatoEnteredFlag,
    cheatoFlag,
    DOOR_OF_GRUNTY_OPEN,
    formFlag,
    RAW_FORM_COUNTER,
    FORMS,
    isTransformed,
    JINJO_COLOURS,
    jinjoCounter,
    NOTE_DOORS,
    noteDoorFlag,
    PUZZLES,
    puzzleCounter,
    WORLD_ENTRANCES,
    worldOpenFlag,
} from './progress.js';
import type { BkCheatoCode } from './progress.js';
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
 * its world, each world's 100 notes, the lair's note doors, puzzles, world entrances, switches,
 * grates and warp cauldrons, Cheato's codes, the moves learned, and what Banjo carries and which
 * form he is in. Every condition names an id this file or source.ts declares.
 */

/* nine worlds of 100 notes */
const NOTE_TOTAL = NOTES_PER_LEVEL * NOTE_LEVELS.length;
/* health is 5 units plus one per six honeycomb pieces, up to 8, or 16 with the double-health
 * cheat (func_8034789C and item_adjustByDiffWithHud, code_BEF20.c) */
const PIECES_PER_HEALTH = 6;
const HEALTH_BASE = 5;
const HEALTH_MAX = 8;
const HEALTH_CHEAT_MAX = 16;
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

const noteDoorMissions: CatalogueMission[] = NOTE_DOORS.map(d => ({
    id: noteDoorFlag(d),
    title: `Note door ${d.notes}`,
    group: 'main',
    section: LAIR,
    done: { flag: noteDoorFlag(d) },
    progress: { counter: 'notes', target: d.notes },
}));

const puzzleMissions: CatalogueMission[] = PUZZLES.map(p => ({
    id: puzzleCounter(p),
    title: `${p.name} puzzle (${p.pieces} ${p.pieces === 1 ? 'jiggy' : 'jiggies'})`,
    group: p.bonus ? 'side' : 'main',
    section: LAIR,
    done: puzzleDone(p),
    progress: { counter: puzzleCounter(p), target: p.pieces },
}));

const cheatoMissions: CatalogueMission[] = CHEATO_CODES.map(c => ({
    id: cheatoFlag(c.slug),
    title: `Cheato's code ${c.slug.slice(-1)} (${c.effect})`,
    group: 'side',
    section: LAIR,
    done: { flag: cheatoEnteredFlag(c.slug) },
    steps: [
        { id: 'given', label: 'Given by Cheato', done: { flag: cheatoFlag(c.slug) } },
        { id: 'entered', label: "Entered at Treasure Trove Cove's sandcastle", done: { flag: cheatoEnteredFlag(c.slug) } },
    ],
}));

const worldName = (slug: string) => {
    const puzzle = PUZZLES.find(p => p.slug === slug);
    if (!puzzle) throw new Error(`Banjo-Kazooie world ${slug} has no puzzle`);
    return puzzle.name;
};

const lairMissions: CatalogueMission[] = [
    {
        id: 'worlds_open',
        title: `Open the ${WORLD_ENTRANCES.length} worlds`,
        group: 'main',
        section: LAIR,
        done: { all: WORLD_ENTRANCES.map(w => ({ flag: worldOpenFlag(w.slug) })) },
        progress: { counter: 'worldsOpen', target: WORLD_ENTRANCES.length },
        steps: WORLD_ENTRANCES.map(w => ({ id: w.slug, label: worldName(w.slug), done: { flag: worldOpenFlag(w.slug) } })),
    },
    { id: DOOR_OF_GRUNTY_OPEN, title: 'Door of Grunty open', group: 'main', section: LAIR, done: { flag: DOOR_OF_GRUNTY_OPEN } },
    ...LAIR_ROUTE_MISSIONS,
    ...CAULDRON_MISSIONS,
];

const transformed = { any: FORMS.filter(isTransformed).map(f => ({ flag: formFlag(f.slug) })) };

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

/* each Cheato capacity's HUD picture (hud-icons.ts) */
const CHEATO_ICONS: Record<BkCheatoCode['counter'], HudSprite> = { eggs: 'blue_egg', redFeathers: 'red_feather', goldFeathers: 'gold_feather' };

function getJinjoIcon(bit: number): JinjoIcon {
    const icon = JINJO_ICONS[bit];
    if (!icon) throw new Error(`no Jinjo head for bit ${bit}`);
    return icon;
}

export const bkPack: GamePack = {
    /* Spiral Mountain greens; the Jiggy and honeycomb gold */
    theme: {
        ...n64Theme({ base: '#0c1a0a', accent: '#f2b632', page: ['#f6c955', '#c98f1d'] }),
        /* the HUD's own pictures (hud-icons.ts); the app's stand in until the player's assets are built */
        tabIcons: { inventory: 'banjo', missions: 'empty_honeycomb' },
    },
    id: GAME_ID,
    title: 'Banjo-Kazooie',
    /* raw game units, as every N64 pack: no map scales them yet */
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: MOVES.map(m => ({ id: m.id, label: m.label, category: 'moves', short: m.short })),
        counters: [
            { id: 'jiggies', label: 'Jiggies', max: JIGGY_COUNT },
            { id: 'notes', label: 'Notes (best per world)', max: NOTE_TOTAL, icon: 'note', opens: { checklist: NOTES_CHECKLIST } },
            { id: 'honeycombs', label: 'Empty honeycomb pieces', max: HONEYCOMB_COUNT, icon: 'empty_honeycomb' },
            { id: 'mumboTokensFound', label: 'Mumbo tokens found', max: MUMBO_TOKEN_COUNT, icon: 'mumbo_token' },
            { id: 'noteDoorsOpen', label: 'Note doors open', max: NOTE_DOORS.length },
            { id: 'puzzlesDone', label: 'Puzzles finished', max: PUZZLES.length },
            { id: 'worldsOpen', label: 'Worlds open', max: WORLD_ENTRANCES.length },
            ...PUZZLES.map(p => ({ id: puzzleCounter(p), label: `${p.name} puzzle`, max: p.pieces, opens: { checklist: PUZZLES_CHECKLIST } })),
            ...NOTE_LEVELS.map(l => ({ id: notesCounter(l.slug), label: `${l.name} notes`, max: NOTES_PER_LEVEL })),
            { id: 'levelNotes', label: 'Notes this visit', max: NOTES_PER_LEVEL, icon: 'note', opens: { checklist: NOTES_CHECKLIST } },
            { id: 'health', label: 'Honeycombs', role: 'health', max: 'healthMax', icon: 'honeycomb' },
            { id: 'healthMax', label: 'Honeycomb health', max: HEALTH_CHEAT_MAX },
            { id: 'lives', label: 'Lives', icon: 'banjo' },
            ...CHEATO_CODES.flatMap(c => [
                /* a quantity held (health, ammo, money, a level), not progress toward a whole (design rule 12) */
                { id: c.counter, label: c.label, max: capacityCounter(c), icon: CHEATO_ICONS[c.counter], amount: true as const },
                { id: capacityCounter(c), label: c.capacityLabel },
            ]),
            { id: 'jinjos', label: 'Jinjos', max: JINJOS_PER_LEVEL, icon: 'jinjo' },
            /* each colour's head as the HUD colours it, by its bit in the Jinjo item (hud-icons.ts) */
            ...JINJO_COLOURS.map(j => ({ id: jinjoCounter(j.slug), label: j.label, max: 1, icon: getJinjoIcon(j.bit), opens: { checklist: JINJOS_CHECKLIST } })),
            { id: 'air', label: 'Air' },
            { id: 'mumboTokens', label: 'Mumbo tokens held', icon: 'mumbo_token' },
        ],
        flagSets: [MUMBO_TOKEN_SET],
        inventoryLayouts: [
            { kind: 'counters', id: 'banjo', title: 'Banjo', counters: ['health', 'lives', 'eggs', 'redFeathers', 'goldFeathers', 'mumboTokens'] },
            { kind: 'counters', id: 'world', title: 'This world', counters: ['levelNotes', 'jinjos'] },
            { kind: 'counters', id: 'jinjos', title: 'Jinjos found here', counters: JINJO_COLOURS.map(j => jinjoCounter(j.slug)) },
            { kind: 'counters', id: 'progress', title: 'Progress', counters: ['jiggies', 'notes', 'honeycombs', 'mumboTokensFound'] },
            { kind: 'counters', id: 'lair', title: 'Lair', counters: ['noteDoorsOpen', 'puzzlesDone', 'worldsOpen'] },
            { kind: 'counters', id: 'puzzles', title: 'Puzzle pieces placed', counters: PUZZLES.map(puzzleCounter) },
            { kind: 'slotGrid', id: 'moves', title: 'Moves', columns: 6, slots: MOVES.map(m => m.id) },
        ],
        missions: [...jiggyMissions, ...honeycombMissions, ...noteMissions, ...noteDoorMissions, ...puzzleMissions, ...lairMissions, ...cheatoMissions],
        collectibles: BK_CHECKLISTS,
        reference: [
            {
                id: 'honeycombs',
                title: 'Empty honeycombs',
                entries: [
                    /* a tier each six pieces, the health it brings Banjo to (design rule 10) */
                    {
                        id: 'health',
                        title: 'Health',
                        reward: Array.from({ length: HEALTH_MAX - HEALTH_BASE }, (_, i) => ({
                            count: PIECES_PER_HEALTH * (i + 1),
                            text: `A unit of health more: ${HEALTH_BASE + i + 1}${HEALTH_BASE + i + 1 === HEALTH_MAX ? ', the most' : ''}`,
                        })),
                        notes: [`Banjo starts with ${HEALTH_BASE}.`],
                    },
                    { id: 'all', title: `${HONEYCOMB_COUNT} pieces`, where: 'Six in Spiral Mountain, two in each world' },
                ],
            },
            ...BK_MANUAL,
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
            {
                id: 'transformed',
                label: 'What can I do in this form?',
                prompt: 'In Banjo-Kazooie Mumbo has transformed me, and I am in {location}. What can this form do here, and where do I turn back?',
                when: transformed,
            },
        ],
        pinRules: [],
        /* the jiggies, honeycomb pieces and tokens are what the worlds hide, and the notes are a
         * hundred a world: shown when the player asks. Jinjos call out to be found, and the lair's
         * switches, barriers and cauldrons are the way through it. */
        pinCategories: [
            { id: PIN_CATEGORIES.jinjos, label: 'Jinjos', shownByDefault: true, icon: 'npc' },
            { id: PIN_CATEGORIES.jiggies, label: 'Jiggies', shownByDefault: false, icon: 'item' },
            { id: PIN_CATEGORIES.honeycombs, label: 'Empty honeycomb pieces', shownByDefault: false, icon: 'health' },
            { id: PIN_CATEGORIES.mumboTokens, label: 'Mumbo tokens', shownByDefault: false, icon: 'bonus' },
            { id: PIN_CATEGORIES.notes, label: 'Notes', shownByDefault: false, icon: 'bonus' },
            { id: PIN_CATEGORIES.lairSwitches, label: 'Lair switches', shownByDefault: true, icon: 'switch' },
            { id: PIN_CATEGORIES.lairBarriers, label: 'Lair grates and barriers', shownByDefault: true, icon: 'door' },
            { id: PIN_CATEGORIES.warpCauldrons, label: 'Warp cauldrons', shownByDefault: true, icon: 'exit' },
        ],
    },
    describeState: state => {
        const c = state.counters ?? {};
        return [
            placeName(state.locationId),
            ...(c.jiggies !== undefined ? [`${c.jiggies} of ${JIGGY_COUNT} jiggies, ${c.notes ?? '?'} of ${NOTE_TOTAL} notes`] : []),
            ...(c.health !== undefined ? [`${c.health} of ${c.healthMax ?? '?'} honeycombs of health, ${c.lives ?? '?'} lives`] : []),
            ...(c.levelNotes !== undefined ? [`${c.levelNotes} notes this visit`] : []),
            ...(c.noteDoorsOpen !== undefined
                ? [`${c.noteDoorsOpen} of ${NOTE_DOORS.length} note doors open, ${c.puzzlesDone ?? '?'} of ${PUZZLES.length} puzzles finished, ${c.worldsOpen ?? '?'} of ${WORLD_ENTRANCES.length} worlds open`]
                : []),
            ...FORMS.filter(f => isTransformed(f) && state.flags?.[formFlag(f.slug)] === true).map(f => `Banjo is ${f.label}`),
            ...(c[RAW_FORM_COUNTER] !== undefined ? [`Banjo is in ${rawKeyName('form', c[RAW_FORM_COUNTER])}`] : []),
        ];
    },
};
