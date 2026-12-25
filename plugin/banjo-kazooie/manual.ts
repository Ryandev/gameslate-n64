import type { Condition, ReferenceEntry, ReferenceSection } from '@gameslate/sdk';
import { BK_BACKSTORY, BK_ENEMIES, BK_FORMS, BK_HOW_TO_PLAY, BK_MOVES, BK_PEOPLE, BK_STORY, type BkPerson, type BkStoryStage } from './manual-text.js';
import { DOOR_OF_GRUNTY_OPEN, NOTE_DOORS, noteDoorFlag, WORLD_ENTRANCES, worldOpenFlag } from './progress.js';
import { MOVES } from './source.js';

/*
 * The Ref page read like a game's manual (the maintainer, 2026-12-21: "think of [the Ref page] a
 * little like the manuals that used to come with some games"): the backstory, the story so far,
 * the characters, how to play and the enemies. The text is manual-text.ts; this file says when
 * each entry is safe to show, from the save's own progress bits (progress.ts): a world's part of
 * the story, and the people, enemies and transformations first met there, once its entrance is
 * open; each move once Banjo has learnt it.
 */

/** The story's parts, in order: Spiral Mountain, the nine worlds, the quiz, the climb. */
export const BK_STORY_ORDER: readonly BkStoryStage[] = [
    'spiral-mountain',
    ...WORLD_ENTRANCES.map(w => storyStage(w.slug)),
    'furnace-fun',
    'last-climb',
];

function isStoryStage(s: string): s is BkStoryStage {
    return Object.hasOwn(BK_STORY, s);
}

function storyStage(slug: string): BkStoryStage {
    /* every world entrance has a part of the story: a miss is a typo */
    if (!isStoryStage(slug)) throw new Error(`banjo-kazooie: no story part for world ${slug}`);
    return slug;
}

const flag = (id: string): Condition => ({ flag: id });
const QUIZ_DOOR_NOTES = 765;
const quizDoor = NOTE_DOORS.find(d => d.notes === QUIZ_DOOR_NOTES);
/* note_door_cost_data has a 765 door (progress.test.ts): a miss is a bug */
if (quizDoor === undefined) throw new Error(`banjo-kazooie: no ${QUIZ_DOOR_NOTES} note door`);
const EVERY_WORLD: Condition = { all: WORLD_ENTRANCES.map(w => flag(worldOpenFlag(w.slug))) };

/**
 * When each part of the story is safe to tell: Spiral Mountain from the start, each world once
 * its entrance opens (the bit its lobby sets with the picture finished, seen set in the TAS run),
 * the quiz once the 765 note door is open and the climb once the Door of Grunty is. Those two bits
 * haven't been seen set in a run (README), so each also waits for every world's entrance: a
 * misread bit can hold the part back, never show it early.
 */
export const BK_STORY_REACH: ReadonlyMap<BkStoryStage, Condition | undefined> = new Map<BkStoryStage, Condition | undefined>([
    ['spiral-mountain', undefined],
    ...WORLD_ENTRANCES.map(w => [storyStage(w.slug), flag(worldOpenFlag(w.slug))] as const),
    ['furnace-fun', { all: [EVERY_WORLD, flag(noteDoorFlag(quizDoor))] }],
    ['last-climb', { all: [EVERY_WORLD, flag(DOOR_OF_GRUNTY_OPEN)] }],
]);

function reachOf(stage: BkStoryStage): Condition | undefined {
    /* BK_STORY_REACH holds every stage (manual.test.ts): a miss is a bug */
    if (!BK_STORY_REACH.has(stage)) throw new Error(`banjo-kazooie: no reach for ${stage}`);
    return BK_STORY_REACH.get(stage);
}

const withReveal = (c: Condition | undefined) => (c ? { revealWhen: c } : {});

export const BK_STORY_SECTION_ID = 'story_so_far';
export const storyEntryId = (stage: BkStoryStage) => `story_${stage}`;

/** The characters the HUD's own pictures show, Banjo and Kazooie's head and the Jinjo
 * (hud-icons.ts, built from the player's ROM): the rest have none (README). */
export const PERSON_ICONS: ReadonlyMap<string, string> = new Map([
    ['banjo', 'banjo'],
    ['jinjos', 'jinjo'],
]);

function personEntry(prefix: string, p: BkPerson): ReferenceEntry {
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
    const story: ReferenceEntry[] = BK_STORY_ORDER.map(stage => {
        const t = BK_STORY[stage];
        return { id: storyEntryId(stage), title: t.title, summary: t.summary, notes: [...t.notes], ...withReveal(reachOf(stage)) };
    });
    const moves: ReferenceEntry[] = MOVES.map(m => {
        const t = BK_MOVES[m.id];
        /* BK_MOVES holds every move (manual.test.ts): a miss is a bug */
        if (!t) throw new Error(`banjo-kazooie: no manual text for ${m.id}`);
        return {
            id: `how_${m.id}`,
            title: m.label,
            item: m.id,
            summary: t.summary,
            where: t.where,
            rows: t.rows.map(r => ({ ...r })),
            revealWhen: { has: m.id },
        };
    });
    const forms: ReferenceEntry[] = Object.entries(BK_FORMS).map(([slug, f]) => ({
        id: `form_${slug}`,
        title: f.title,
        summary: f.summary,
        where: f.where,
        ...(f.notes ? { notes: [...f.notes] } : {}),
        ...withReveal(reachOf(f.metIn)),
    }));
    return [
        {
            id: 'backstory',
            title: 'Backstory',
            entries: BK_BACKSTORY.map(b => ({ id: `backstory_${b.id}`, title: b.title, summary: b.summary, notes: [...b.notes] })),
        },
        {
            id: BK_STORY_SECTION_ID,
            title: 'The Story So Far',
            intro: 'Each part opens as the story reaches it: a world once its entrance in the lair is open.',
            entries: story,
        },
        { id: 'people', title: 'Characters', intro: 'Each is named once the story reaches where they are first met.', entries: BK_PEOPLE.map(p => personEntry('person', p)) },
        {
            id: 'how_to_play',
            pad: 'n64',
            title: 'How to Play',
            intro: 'The Nintendo 64 controller. Each move is told once Banjo and Kazooie have learnt it, and each of Mumbo’s spells once its world is open.',
            entries: [
                ...BK_HOW_TO_PLAY.map(h => ({
                    id: `how_${h.id}`,
                    title: h.title,
                    ...(h.summary ? { summary: h.summary } : {}),
                    ...(h.rows ? { rows: h.rows.map(r => ({ ...r })) } : {}),
                    ...(h.notes ? { notes: [...h.notes] } : {}),
                })),
                ...moves,
                ...forms,
            ],
        },
        { id: 'enemies', title: 'Enemies', intro: 'Each is named once the world it is first met in is open.', entries: BK_ENEMIES.map(e => personEntry('enemy', e)) },
    ];
}

export const BK_MANUAL: ReferenceSection[] = manualSections();
