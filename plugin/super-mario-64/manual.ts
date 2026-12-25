import type { Condition, ReferenceEntry, ReferenceSection } from '@gameslate/sdk';
import { SM64_BACKSTORY, SM64_CAPS, SM64_ENEMIES, SM64_HOW_TO_PLAY, SM64_PEOPLE, SM64_STORY, type Sm64Person, type Sm64StoryStage } from './manual-text.js';
import { doorById } from './doors.js';
import type { Sm64SaveFlag } from './source.js';
import { SM64_COURSES, starFlag } from './stars.js';

/*
 * The Ref page read like a game's manual (the maintainer, 2026-12-21: "think of [the Ref page] a
 * little like the manuals that used to come with some games"): the backstory, the story so far,
 * the characters, how to play and the enemies. The text is manual-text.ts; this file says when
 * each entry is safe to show, from the save being played (source.ts): a part of the story, and the
 * people and enemies first met in it, once the door or key that opens it has been used; each cap
 * once its switch is pressed.
 */

/** The story's parts, in the order a first play usually reaches them (each stands alone). */
export const SM64_STORY_ORDER: readonly Sm64StoryStage[] = ['castle', 'wf', 'jrb', 'ccm', 'bitdw', 'bbh', 'basement', 'ddd', 'upstairs', 'third-floor', 'sky'];

const flag = (id: Sm64SaveFlag): Condition => ({ flag: id });
const starsSaved = (n: number): Condition => ({ counter: 'savedStars', gte: n });
const keyHeld = (key: Sm64SaveFlag, unlocked: Sm64SaveFlag): Condition => ({ any: [flag(key), flag(unlocked)] });

/*
 * A door's flag (interact_door sets it as the door opens) taken with the star count the door asks
 * (doors.ts): the stars are the save's own star bits, read in the 2026-12-03 run, while the
 * door and key bits come from the decomp's constants and no run has yet seen one set, so a misread
 * bit can open a part only for a player who already holds the stars that door needs.
 */
function doorOpened(id: string): Condition {
    const door = doorById(id);
    /* every door but the endless stairs keeps a flag (doors.ts): a miss is a bug */
    if (door.flag === undefined) throw new Error(`Super Mario 64: star door ${id} keeps no flag`);
    return { all: [flag(door.flag), starsSaved(door.stars)] };
}

/* Big Boo's Haunt keeps no door flag (a Boo in the courtyard carries Mario in): its part opens on
 * any of its own stars */
const BBH_SLUG = 'bbh';
const bbh = SM64_COURSES.find(c => c.slug === BBH_SLUG);
/* stars.ts lists Big Boo's Haunt (pack.test.ts): a miss is a typo */
if (bbh === undefined) throw new Error(`Super Mario 64: no course ${BBH_SLUG}`);
const BBH_ANY_STAR: Condition = { any: bbh.stars.map((_, bit) => ({ flag: starFlag(bbh.slug, bit) })) };

/**
 * When each part of the story is safe to tell: the castle from the start, each other part once its
 * door or key has been used (with the stars that door asks), the haunted house on its first star,
 * and the last climb once the stairs' stars are saved with the upstairs key.
 */
export const SM64_STORY_REACH: ReadonlyMap<Sm64StoryStage, Condition | undefined> = new Map<Sm64StoryStage, Condition | undefined>([
    ['castle', undefined],
    ['wf', doorOpened('wf')],
    ['jrb', doorOpened('jrb')],
    ['ccm', doorOpened('ccm')],
    ['bitdw', doorOpened('bitdw')],
    ['bbh', BBH_ANY_STAR],
    /* the basement key comes from the Bowser behind the 8-star door, the upstairs key from the one
     * behind the 30-star door */
    ['basement', { all: [keyHeld('basementKey', 'basementUnlocked'), starsSaved(doorById('bitdw').stars)] }],
    ['ddd', doorOpened('bitfs')],
    ['upstairs', { all: [keyHeld('upstairsKey', 'upstairsUnlocked'), starsSaved(doorById('bitfs').stars)] }],
    ['third-floor', doorOpened('third-floor')],
    ['sky', { all: [keyHeld('upstairsKey', 'upstairsUnlocked'), starsSaved(doorById('endless-stairs').stars)] }],
]);

function reachOf(stage: Sm64StoryStage): Condition | undefined {
    /* SM64_STORY_REACH holds every stage (manual.test.ts): a miss is a bug */
    if (!SM64_STORY_REACH.has(stage)) throw new Error(`Super Mario 64: no reach for ${stage}`);
    return SM64_STORY_REACH.get(stage);
}

const withReveal = (c: Condition | undefined) => (c ? { revealWhen: c } : {});

export const SM64_STORY_SECTION_ID = 'story_so_far';
export const storyEntryId = (stage: Sm64StoryStage) => `story_${stage}`;

/** The one character the HUD's own pictures show (hud-icons.ts, built from the player's ROM). */
export const PERSON_ICONS: ReadonlyMap<string, string> = new Map([['mario', 'mario_head']]);

function personEntry(prefix: string, p: Sm64Person): ReferenceEntry {
    const icon = PERSON_ICONS.get(p.id);
    return {
        id: `${prefix}_${p.id}`,
        title: p.title,
        summary: p.summary,
        where: p.where,
        ...(icon ? { icon } : {}),
        ...(p.notes ? { notes: [...p.notes] } : {}),
        ...withReveal(reachOf(p.metIn)),
    };
}

/** The manual's sections, in the order a manual reads. */
export function manualSections(): ReferenceSection[] {
    const story: ReferenceEntry[] = SM64_STORY_ORDER.map(stage => {
        const t = SM64_STORY[stage];
        return { id: storyEntryId(stage), title: t.title, summary: t.summary, notes: [...t.notes], ...withReveal(reachOf(stage)) };
    });
    const caps: ReferenceEntry[] = Object.entries(SM64_CAPS).map(([item, c]) => ({
        id: `how_${item}`,
        title: c.title,
        item,
        summary: c.summary,
        where: c.where,
        rows: c.rows.map(r => ({ ...r })),
        revealWhen: { has: item },
    }));
    return [
        {
            id: 'backstory',
            title: 'Backstory',
            entries: SM64_BACKSTORY.map(b => ({ id: `backstory_${b.id}`, title: b.title, summary: b.summary, notes: [...b.notes] })),
        },
        {
            id: SM64_STORY_SECTION_ID,
            title: 'The Story So Far',
            intro: 'Each part opens as the story reaches it: once Mario has opened its door with enough stars.',
            entries: story,
        },
        { id: 'people', title: 'Characters', intro: 'Each is named once the story reaches where they are first met.', entries: SM64_PEOPLE.map(p => personEntry('person', p)) },
        {
            id: 'how_to_play',
            pad: 'n64',
            title: 'How to Play',
            intro: 'The Nintendo 64 controller and Mario’s moves, all his from the start. Each cap is told once its switch is pressed.',
            entries: [
                ...SM64_HOW_TO_PLAY.map(h => ({
                    id: `how_${h.id}`,
                    title: h.title,
                    ...(h.summary ? { summary: h.summary } : {}),
                    ...(h.rows ? { rows: h.rows.map(r => ({ ...r })) } : {}),
                    ...(h.notes ? { notes: [...h.notes] } : {}),
                })),
                ...caps,
            ],
        },
        { id: 'enemies', title: 'Enemies', intro: 'Each is named once the part it is first met in is reached.', entries: SM64_ENEMIES.map(e => personEntry('enemy', e)) },
    ];
}

export const SM64_MANUAL: ReferenceSection[] = manualSections();
