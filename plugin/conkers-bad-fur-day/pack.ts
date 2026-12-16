import { n64Theme } from '../n64-theme.js';
import type { CatalogueMission, Condition, GamePack, ReferenceEntry } from '@gameslate/sdk';
import { CHAPTERS, SCENE_COUNT, taskDone, TASKS_FLAG_SET, type ChapterSlug, type ConkerChapter } from './chapters.js';
import { getLevel, PLACES } from './levels.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { GAME_ID } from './source.js';

/*
 * What Conker's Bad Fur Day means to GameSlate: where Conker is, his chocolate (health), his tails
 * (lives) and his cash as the HUD draws it; the save slot's chapters and scenes as the Chapters menu
 * lists them (chapters.ts), with a reference entry per chapter in our own words; and the map's cash
 * and context pad pins. Every condition names an id this file declares.
 */

const LOW_HEALTH = 1;

export function placeName(locationId: string): string {
    const name = PLACES[locationId];
    if (name === undefined) throw new Error(`Conker location ${locationId} is not a place`);
    return name;
}

const sceneDone = (ch: ConkerChapter): Condition[] => ch.scenes.map(s => taskDone(s.task));
/* the menu always lists the first chapter (save_updateListPage) */
const chapterReached = (ch: ConkerChapter, i: number): Condition | undefined => (i === 0 ? undefined : { any: sceneDone(ch) });

/* a chapter's title is held back as its Ref entry is, until the menu lists one of its scenes */
const chapterReveal = (ch: ConkerChapter, i: number): { revealWhen?: Condition } => {
    const when = chapterReached(ch, i);
    return when ? { revealWhen: when } : {};
};

/*
 * Where a chapter's scenes start: its own level first (the war's first scene starts back at the
 * windmill, but the war is the harbour's), then the others in scene order, each once. A step only
 * says which scene to reach (design rule 10); the map's Scene starts pins say where each one is.
 */
function chapterWhere(ch: ConkerChapter): string {
    const own = ch.levels[0];
    if (own === undefined) throw new Error(`Conker chapter ${ch.slug} has no level`);
    const levels = [own, ...ch.scenes.map(s => s.level)];
    return [...new Set(levels)].map(l => getLevel(l).name).join(', ');
}

const chapterMissions: CatalogueMission[] = CHAPTERS.map((ch, i) => ({
    id: `chapter-${ch.slug}`,
    title: ch.title,
    group: 'main',
    section: 'Chapters',
    where: chapterWhere(ch),
    detail: `${ch.scenes.length} scenes.`,
    done: { all: sceneDone(ch) },
    steps: ch.scenes.map((s, i) => ({ id: `scene-${ch.slug}-${i + 1}`, label: `Reach scene ${i + 1}`, done: taskDone(s.task) })),
    ...chapterReveal(ch, i),
}));

/* our own words, checked against two sources each (the commit names them) */
const CHAPTER_NOTES: Readonly<Record<ChapterSlug, readonly string[]>> = {
    training: ['Conker comes round here after a long night, a long way from home, and learns the controls before he can leave.'],
    windy: ['The hub: most other chapters are reached from its paths. The bees, the dung beetles and Mr. Barrel are found here.'],
    'bats-tower': ['Round the river and its tower: the catfish, the cogs, a safe to open and the Boiler down in the boiler room.'],
    barn: ['Marvin the mouse, Franky the pitchfork and the bats in the barn; the haybot is fought in the barn arena.'],
    sewer: ['Inside the poo mountain, where the Great Mighty Poo is the boss; the U-bend leads on.'],
    'uga-buga': ['The cavemen\'s land, past a weasel toll: the bronto cavern, Rock Solid, the raptor nest, the lava race, and Buga the Knut in the dino arena.'],
    spooky: ['It is night from here on. Mr. Barrel clears the way, for a fee; zombies and Count Batula wait in the haunted house.'],
    war: ['Conker is drafted into the squirrels\' war on the Tediz: the harbour, the beach, the lab, the canyon, the tank and the war boss.'],
    heist: ['The bank job with Berri and Don Weaso, ending in the end arena, where Heinrich is the last boss.'],
};

const chapterReference: ReferenceEntry[] = CHAPTERS.map((ch, i) => ({
    id: `chapter-${ch.slug}`,
    title: ch.title,
    badge: `${ch.scenes.length} scenes`,
    notes: [...CHAPTER_NOTES[ch.slug]],
    rows: [
        { label: 'Places', detail: ch.levels.map(l => getLevel(l).name).join(', ') },
    ],
    ...chapterReveal(ch, i),
}));

export const conkerPack: GamePack = {
    /* the intro's brown wood and Conker's orange */
    theme: n64Theme({ base: '#1a0a03', accent: '#ff9a2e', page: ['#e8b87a', '#c08040'] }),
    id: GAME_ID,
    title: "Conker's Bad Fur Day",
    /* raw game units, as every N64 pack: no map scales them yet */
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [],
        counters: [
            { id: 'health', label: 'Chocolate', role: 'health' },
            { id: 'tails', label: 'Squirrel tails' },
            { id: 'cash', label: 'Cash' },
            { id: 'chaptersReached', label: 'Chapters reached', max: CHAPTERS.length },
            { id: 'scenesReached', label: 'Scenes reached', max: SCENE_COUNT },
        ],
        flagSets: [TASKS_FLAG_SET],
        inventoryLayouts: [
            { kind: 'counters', id: 'conker', title: 'Conker', counters: ['health', 'tails', 'cash'] },
            { kind: 'counters', id: 'progress', title: 'Save slot', counters: ['chaptersReached', 'scenesReached'], hideMissing: true },
        ],
        missions: chapterMissions,
        /* true of every chapter: said once, under the section's title; each lists its scenes */
        missionSections: [
            {
                section: 'Chapters',
                /* the README's Caveats: no run has had a save slot in play */
                note: 'A chapter is done once the Chapters menu lists all its scenes: a scene is listed when Conker reaches it. Untested: not yet seen against the game\'s own menu.',
            },
        ],
        collectibles: [],
        reference: [{ id: 'chapters', title: 'Chapters', entries: chapterReference }],
        chips: [
            {
                id: 'stuck',
                label: 'Where do I go next?',
                prompt: "In Conker's Bad Fur Day I am in {location}. What should I be doing here? Keep it to hints.",
                when: { counter: 'tails', gte: 0 },
            },
            {
                id: 'chapter-left',
                label: "What's left in my chapters?",
                prompt: `In Conker's Bad Fur Day I am in {location}. My save has reached {counter:chaptersReached} of ${CHAPTERS.length} chapters and {counter:scenesReached} of ${SCENE_COUNT} scenes. What's left to do in this chapter, and which cash have I likely missed? Keep it to hints.`,
                when: { counter: 'scenesReached', gte: 0 },
            },
            {
                id: 'context-pads',
                label: 'What do the B pads here do?',
                prompt: "In Conker's Bad Fur Day I am in {location}. Where are the context-sensitive B pads here and what does each one let me do? Keep it to hints.",
                when: { counter: 'health', gte: 1 },
            },
            {
                id: 'low-health',
                label: 'Low on chocolate',
                prompt: "In Conker's Bad Fur Day I am in {location} with {counter:health} chocolate left. Where can I find more nearby?",
                when: { counter: 'health', lte: LOW_HEALTH },
            },
        ],
        pinRules: [],
        pinCategories: [
            { id: PIN_CATEGORIES.cash, label: 'Cash', shownByDefault: true, icon: 'bonus' },
            { id: PIN_CATEGORIES.contextPads, label: 'Context pads', shownByDefault: true, icon: 'switch' },
            /* where later scenes of the story start: off until the player asks */
            { id: PIN_CATEGORIES.sceneStarts, label: 'Scene starts', shownByDefault: false, icon: 'start' },
            { id: PIN_CATEGORIES.laterWater, label: 'Water, later', shownByDefault: true, icon: 'switch' },
        ],
        variants: [{ id: 'multiplayer', label: 'Multiplayer' }],
    },
    describeState: state => {
        const c = state.counters ?? {};
        const place = placeName(state.locationId);
        if ((c.scenesReached === undefined) !== (c.chaptersReached === undefined)) throw new Error("Conker's state has one save progress counter without the other");
        const progress = c.scenesReached === undefined ? [] : [`save slot: ${c.chaptersReached} of ${CHAPTERS.length} chapters, ${c.scenesReached} of ${SCENE_COUNT} scenes reached`];
        if (c.health === undefined) return [place, ...progress];
        /* the source sends tails with health, and cash too outside multiplayer */
        if (c.tails === undefined) throw new Error("Conker's state has health but no tails");
        return [place, `${c.health} chocolate, ${c.tails} tails${c.cash === undefined ? '' : `, $${c.cash}`}`, ...progress];
    },
};
