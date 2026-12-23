import type { Condition, ReferenceEntry, ReferenceSection } from '@gameslate/sdk';
import { CVLOD_BACKSTORY, CVLOD_HOW_TO_PLAY, CVLOD_LATER_PEOPLE, CVLOD_PEOPLE, type CvlodManualText } from './manual-text.js';

/*
 * The Ref page read like a game's manual (the maintainer, 2026-12-21: "think of [the Ref page] a
 * little like the manuals that used to come with some games"): the backstory, the people, how to
 * play. The text is manual-text.ts; this file says when each entry is safe to show.
 *
 * The pack reads no story progress: no stage cleared, no boss beaten, no character unlocked
 * (README, Limitations). So there is no story so far, and the booklet's cast (Cornell, Ada,
 * Ortega, Dracula, Renon) is told at the booklet's depth from the start. The three a finished
 * quest opens are told only while the loaded save is theirs: the save's character byte (the
 * `character` counter, read in play only) can't name a character the game hasn't opened, and a
 * save keeps its character for good, so an entry once shown is shown at every later read in play
 * of that save. Off play (the menus, game over, a load) the byte isn't read, and all three read
 * unknown.
 */

export const PEOPLE_SECTION_ID = 'people';

/** The save's character id of each later character (source.ts CHARACTERS; manual.test.ts's OPENS writes them out apart, so a drift fails). */
const LATER_CHARACTER_ID: Readonly<Record<keyof typeof CVLOD_LATER_PEOPLE, number>> = { reinhardt: 0, carrie: 1, henry: 3 };

/** Playing a save of this character. */
export function playingAs(person: keyof typeof CVLOD_LATER_PEOPLE): Condition {
    const id = LATER_CHARACTER_ID[person];
    return { counter: 'character', gte: id, lte: id };
}

/* in the order the game opens them: Henry's quest first, then Reinhardt's and Carrie's */
const LATER_ORDER: ReadonlyArray<keyof typeof CVLOD_LATER_PEOPLE> = ['henry', 'reinhardt', 'carrie'];

function entryOf(prefix: string, t: CvlodManualText, revealWhen?: Condition): ReferenceEntry {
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
        { id: 'backstory', title: 'Backstory', entries: CVLOD_BACKSTORY.map(t => entryOf('backstory', t)) },
        {
            id: PEOPLE_SECTION_ID,
            title: 'People',
            intro: 'Who Cornell knows, and who he will deal with. More are told once you play their quest.',
            entries: [...CVLOD_PEOPLE.map(t => entryOf('person', t)), ...LATER_ORDER.map(p => entryOf('person', CVLOD_LATER_PEOPLE[p], playingAs(p)))],
        },
        {
            id: 'how_to_play',
            title: 'How to Play',
            intro: 'The buttons, harm and healing, jewels and sub-weapons, the clock, Renon and saving.',
            entries: CVLOD_HOW_TO_PLAY.map(t => entryOf('how', t)),
        },
    ];
}

export const CVLOD_MANUAL: ReferenceSection[] = manualSections();
