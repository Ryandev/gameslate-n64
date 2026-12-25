import type { ReferenceEntry, ReferenceSection } from '@gameslate/sdk';
import { chapterReveal, PLAY_ORDER, type ChapterSlug } from './chapters.js';
import { CONKER_BACKSTORY, CONKER_HOW_TO_PLAY, CONKER_PEOPLE, CONKER_STORY, type ConkerPerson } from './manual-text.js';

/*
 * The Ref page read like a game's manual (the maintainer, 2026-12-21: "think of [the Ref page] a
 * little like the manuals that used to come with some games"): the backstory, the story so far,
 * the characters, how to play. The text is manual-text.ts; this file says when each entry is safe
 * to show, from the one thing the pack reads of the save: which scenes the Chapters menu lists
 * (chapters.ts). A chapter's part, and the people first met in it, open with chapterOpen: that
 * chapter and every one before it in the play order listed, the gate its mission and its Chapters
 * entry share. With no save slot in play (the menus, the Chapters replays) every gated part reads
 * unknown.
 */

export const CONKER_STORY_SECTION_ID = 'story_so_far';
export const storyEntryId = (slug: ChapterSlug) => `story_${slug}`;

function personEntry(p: ConkerPerson): ReferenceEntry {
    return {
        id: `person_${p.id}`,
        title: p.title,
        summary: p.summary,
        where: p.where,
        ...(p.notes ? { notes: [...p.notes] } : {}),
        ...chapterReveal(p.metIn),
    };
}

/** The manual's sections, in the order a manual reads. */
export function manualSections(): ReferenceSection[] {
    return [
        {
            id: 'backstory',
            title: 'Backstory',
            entries: CONKER_BACKSTORY.map(b => ({ id: `backstory_${b.id}`, title: b.title, summary: b.summary, ...(b.notes.length > 0 ? { notes: [...b.notes] } : {}) })),
        },
        {
            id: CONKER_STORY_SECTION_ID,
            title: 'The Story So Far',
            intro: 'Each part opens once the save slot reaches its chapter, in the order the story is played.',
            entries: PLAY_ORDER.map(slug => {
                const t = CONKER_STORY[slug];
                return { id: storyEntryId(slug), title: t.title, summary: t.summary, notes: [...t.notes], ...chapterReveal(slug) };
            }),
        },
        {
            id: 'people',
            title: 'Characters',
            intro: 'Who Conker runs into, each named once the chapter they turn up in is reached.',
            entries: CONKER_PEOPLE.map(personEntry),
        },
        {
            id: 'how_to_play',
            pad: 'n64',
            title: 'How to Play',
            intro: 'The Nintendo 64 controller, the B pads, chocolate, tails and cash.',
            entries: CONKER_HOW_TO_PLAY.map(h => ({
                id: `how_${h.id}`,
                title: h.title,
                ...(h.summary ? { summary: h.summary } : {}),
                ...(h.rows ? { rows: h.rows.map(r => ({ ...r })) } : {}),
                ...(h.notes ? { notes: [...h.notes] } : {}),
            })),
        },
    ];
}

export const CONKER_MANUAL: ReferenceSection[] = manualSections();
