import type { CatalogueMission, Condition, GamePack, ReferenceEntry } from '@gameslate/sdk';
import { CHAPTERS, SCENE_COUNT, taskDone, TASKS_FLAG_SET, type ConkerChapter, type ConkerScene } from './chapters.js';
import { getLevel, PLACES } from './levels.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { CASH_SENTINEL } from './progress.js';
import { GAME_ID } from './source.js';

/*
 * What Conker's Bad Fur Day means to GameSlate: where Conker is, his chocolate (health), his tails
 * (lives) and his cash as the HUD draws it; the save slot's chapters and scenes as the Chapters menu
 * lists them (chapters.ts), with a reference entry per chapter in our own words; and the map's cash
 * and context pad pins. Every condition names an id this file declares.
 */

const LOW_HEALTH = 1;
const SHOWN_FOR_SENTINEL = 1000000;

export function placeName(locationId: string): string {
    const name = PLACES[locationId];
    if (name === undefined) throw new Error(`Conker location ${locationId} is not a place`);
    return name;
}

const sceneDone = (ch: ConkerChapter): Condition[] => ch.scenes.map(s => taskDone(s.task));
/* the menu always lists the first chapter (save_updateListPage) */
const chapterReached = (ch: ConkerChapter, i: number): Condition | undefined => (i === 0 ? undefined : { any: sceneDone(ch) });

function sceneAt(ch: ConkerChapter, i: number): ConkerScene {
    const s = ch.scenes.at(i);
    if (!s) throw new Error(`Conker chapter ${ch.slug} has no scene ${i}`);
    return s;
}

const chapterMissions: CatalogueMission[] = CHAPTERS.map(ch => ({
    id: `chapter-${ch.slug}`,
    title: ch.title,
    group: 'main',
    section: 'Chapters',
    location: getLevel(sceneAt(ch, 0).level).name,
    detail: `Done once the Chapters menu lists all ${ch.scenes.length} of its scenes: a scene is listed when Conker reaches it.`,
    done: { all: sceneDone(ch) },
    steps: ch.scenes.map((s, i) => ({ id: `scene-${ch.slug}-${i + 1}`, label: `Scene ${i + 1}: ${getLevel(s.level).name}`, done: taskDone(s.task) })),
}));

/* digits in threes, by hand: the sandbox's QuickJS has no locale formatting */
function dollars(cash: number): string {
    const digits = String(cash === CASH_SENTINEL ? SHOWN_FOR_SENTINEL : cash);
    const groups: string[] = [];
    for (let end = digits.length; end > 0; end -= 3) groups.unshift(digits.slice(Math.max(0, end - 3), end));
    return `$${groups.join(',')}`;
}

/* our own words, checked against two sources each (the commit names them) */
const CHAPTER_NOTES: Readonly<Record<string, readonly string[]>> = {
    training: ['Conker comes round here after a long night, a long way from home, and learns the controls before he can leave.'],
    windy: ['The hub: most other chapters are reached from its paths. The bees, the dung beetles and Mr. Barrel are found here.'],
    'bats-tower': ['Round the river and its tower: the catfish, the cogs, a safe to open and the Boiler down in the boiler room.'],
    barn: ['Marvin the mouse, Franky the pitchfork and the bats in the barn; the haybot is fought in the barn arena.'],
    sewer: ['Inside the poo mountain, where the Great Mighty Poo is the boss; the U-bend leads on.'],
    'uga-buga': ['The cavemen\'s land, past a weasel toll: the bronto cavern, Rock Solid, the raptor nest, the lava race, and Buga the Knut in the dino arena.'],
    spooky: ['It is night from here on. Mr. Barrel clears the way for $2,110; zombies and Count Batula wait in the haunted house.'],
    war: ['Conker is drafted into the squirrels\' war on the Tediz: the harbour, the beach, the lab, the canyon, the tank and the war boss.'],
    heist: ['The bank job with Berri and Don Weaso, ending in the end arena, where Heinrich is the last boss.'],
};

function chapterNotes(slug: string): readonly string[] {
    const notes = CHAPTER_NOTES[slug];
    if (!notes) throw new Error(`Conker chapter ${slug} has no notes`);
    return notes;
}

const chapterReference: ReferenceEntry[] = CHAPTERS.map((ch, i) => {
    const when = chapterReached(ch, i);
    return {
        id: `chapter-${ch.slug}`,
        title: ch.title,
        badge: `${ch.scenes.length} scenes`,
        notes: [...chapterNotes(ch.slug)],
        rows: [
            { label: 'Places', detail: ch.levels.map(l => getLevel(l).name).join(', ') },
            { label: 'Cash from the Chapters menu', detail: `${dollars(sceneAt(ch, 0).startCash)} at its first scene, ${dollars(sceneAt(ch, -1).startCash)} at its last` },
        ],
        ...(when ? { revealWhen: when } : {}),
    };
});

export const conkerPack: GamePack = {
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
                prompt: `In Conker's Bad Fur Day I am in {location}, with {counter:cash} dollars. My save has reached {counter:chaptersReached} of ${CHAPTERS.length} chapters and {counter:scenesReached} of ${SCENE_COUNT} scenes. What's left to do in this chapter, and which cash have I likely missed? Keep it to hints.`,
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
