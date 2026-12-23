import { guardNotNull, type Condition, type ReferenceEntry, type ReferenceSection } from '@gameslate/sdk';
import { HM64_BACHELORETTES, HM64_BACKSTORY, HM64_HOW_TO_PLAY, HM64_STORY, HM64_TOWNSFOLK, type Hm64ManualText } from './manual-text.js';
import { HM64_MILESTONES, milestoneFlag } from './milestones.js';

/*
 * The Ref page read like a game's manual (the maintainer, 2026-12-21: "think of [the Ref page] a
 * little like the manuals that used to come with some games"): the backstory, the story so far,
 * the people, how to play. The text is manual-text.ts; this file says when each entry is safe.
 *
 * The game has no plot past its opening, and the village and its farming are all there from day
 * one, so Backstory, People and How to Play show from the start. The story so far is the
 * player's own life: a part opens on the life event bit the pack already reads for its mission
 * (milestones.ts), each set once and cleared only by a new game, and read in the game only (at
 * the title and its demos the flags are absent, so a part reads unknown there). The pack doesn't
 * read whom the player married, so no part names her.
 */

export const STORY_SECTION_ID = 'story_so_far';
export const PEOPLE_SECTION_ID = 'people';

/** The milestone a story part opens on (milestones.ts ids; manual.test.ts writes the flags out apart). */
const STORY_MILESTONE: Readonly<Record<keyof typeof HM64_STORY, string>> = { wedded: 'married', child: 'baby' };

/** The part's gate: its milestone's flag, which a new game alone clears. */
export function storyOpens(part: keyof typeof HM64_STORY): Condition {
    const milestone = HM64_MILESTONES.find(m => m.id === STORY_MILESTONE[part]);
    guardNotNull(milestone, `Harvest Moon 64 has no milestone ${STORY_MILESTONE[part]}`);
    return { flag: milestoneFlag(milestone) };
}

const STORY_ORDER: ReadonlyArray<keyof typeof HM64_STORY> = ['wedded', 'child'];

function entryOf(prefix: string, t: Hm64ManualText, revealWhen?: Condition): ReferenceEntry {
    return {
        id: `${prefix}_${t.id}`,
        title: t.title,
        summary: t.summary,
        ...(t.where !== undefined ? { where: t.where } : {}),
        ...(t.rows ? { rows: t.rows.map(r => ({ ...r })) } : {}),
        ...(t.notes ? { notes: [...t.notes] } : {}),
        ...(revealWhen ? { revealWhen } : {}),
    };
}

/** The manual's sections, in the order a manual reads. */
export function manualSections(): ReferenceSection[] {
    return [
        { id: 'backstory', title: 'Backstory', entries: HM64_BACKSTORY.map(t => entryOf('backstory', t)) },
        {
            id: STORY_SECTION_ID,
            title: 'The Story So Far',
            intro: 'Your own life on the farm, told as it happens.',
            entries: STORY_ORDER.map(p => entryOf('story', HM64_STORY[p], storyOpens(p))),
        },
        {
            id: PEOPLE_SECTION_ID,
            title: 'People',
            defaultOpen: true,
            intro: 'The five you might marry, then the rest of the village.',
            entries: [...HM64_BACHELORETTES, ...HM64_TOWNSFOLK].map(t => entryOf('person', t)),
        },
        {
            id: 'how_to_play',
            title: 'How to Play',
            intro: 'The buttons, the day, crops, animals, tools, shipping, marriage, festivals and saving.',
            entries: HM64_HOW_TO_PLAY.map(t => entryOf('how', t)),
        },
    ];
}

export const HM64_MANUAL: ReferenceSection[] = manualSections();
