import { guard, guardNotNull, type Condition, type ReferenceSection } from '@gameslate/sdk';
import { bossFlag, Q64_BOSSES, type Q64Boss } from './bosses.js';
import { Q64_BACKSTORY, Q64_HOW_TO_PLAY, Q64_PEOPLE, Q64_STORY, type Q64StoryPart } from './manual-text.js';

/*
 * The Ref page read like a game's manual (the maintainer, 2026-12-21: "think of [the Ref page] a
 * little like the manuals that used to come with some games"): the backstory, the story so far,
 * the characters, how to play. The text is manual-text.ts; this file says when each entry is safe
 * to show, from the one thing the pack reads of progress: the beaten-boss bits (bosses.ts,
 * D_8007D19C, unit-tested only: README).
 *
 * Quest 64 is played in one line, a boss at a time, in gBossData's order (two guides agree, and
 * the locked gates allow no other). A boss's part tells the road to it and opens once that boss
 * and every boss before it are beaten, so a misread bit can only hold a part back. No part opens
 * on the last boss: that is the ending. At the menus the bits aren't read, and every gated entry
 * reads unknown.
 */

export const Q64_STORY_SECTION_ID = 'story_so_far';
export const storyEntryId = (part: Q64StoryPart) => `story_${part}`;

/** gBossData indexes in the order the story plays them. */
export const PLAY_ORDER: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 7];

const bossAt = (index: number): Q64Boss => {
    const boss = Q64_BOSSES.find(b => b.index === index);
    guardNotNull(boss, `Quest 64 has no boss ${index}`);
    return boss;
};

/* one gate per boss, built once: spoilerProblems compares gates as written, so every entry on a
 * boss's chain shares the same object */
const CHAINS: readonly Condition[] = PLAY_ORDER.map((_, k) => ({ all: PLAY_ORDER.slice(0, k + 1).map(i => ({ flag: bossFlag(bossAt(i)) })) }));

/** Boss `index` beaten, and every boss before it in the play order. */
export function beatenThrough(index: number): Condition {
    const k = PLAY_ORDER.indexOf(index);
    guard(k >= 0, `Quest 64 boss ${index} is not in the play order`);
    const gate = CHAINS[k];
    guardNotNull(gate, `Quest 64 boss ${index} has no chain`);
    return gate;
}

/** The boss each part's road leads to; `beyond`, what follows the second Brannoch boss, shares its gate. */
export const PART_BOSS: Readonly<Record<Exclude<Q64StoryPart, 'start'>, number>> = {
    connor: 0,
    windward: 1,
    lake: 2,
    tunnel: 3,
    'boil-hole': 4,
    castle: 5,
    throne: 6,
    beyond: 6,
};

export const STORY_ORDER: readonly Q64StoryPart[] = ['start', 'connor', 'windward', 'lake', 'tunnel', 'boil-hole', 'castle', 'throne', 'beyond'];

export function storyGate(part: Q64StoryPart): Condition | undefined {
    if (part === 'start') return undefined;
    return beatenThrough(PART_BOSS[part]);
}

const reveal = (when: Condition | undefined): { revealWhen?: Condition } => (when ? { revealWhen: when } : {});

/** The manual's sections, in the order a manual reads. */
export function manualSections(): ReferenceSection[] {
    return [
        {
            id: 'backstory',
            title: 'Backstory',
            entries: Q64_BACKSTORY.map(b => ({ id: `backstory_${b.id}`, title: b.title, summary: b.summary, ...(b.notes.length > 0 ? { notes: [...b.notes] } : {}) })),
        },
        {
            id: Q64_STORY_SECTION_ID,
            title: 'The Story So Far',
            intro: 'Each part opens once its boss, and every boss before it, is beaten.',
            entries: STORY_ORDER.map(part => {
                const t = Q64_STORY[part];
                return { id: storyEntryId(part), title: t.title, summary: t.summary, ...(t.notes.length > 0 ? { notes: [...t.notes] } : {}), ...reveal(storyGate(part)) };
            }),
        },
        {
            id: 'people',
            title: 'People',
            intro: 'Who Brian meets, each named once the part they turn up in has opened.',
            entries: Q64_PEOPLE.map(p => ({
                id: `person_${p.id}`,
                title: p.title,
                summary: p.summary,
                where: p.where,
                ...(p.notes ? { notes: [...p.notes] } : {}),
                ...reveal(storyGate(p.met)),
            })),
        },
        {
            id: 'how_to_play',
            pad: 'n64',
            title: 'How to Play',
            intro: 'Moving, the battle circle, the four elements, spells, items and saving.',
            entries: Q64_HOW_TO_PLAY.map(h => ({
                id: `how_${h.id}`,
                title: h.title,
                ...(h.summary ? { summary: h.summary } : {}),
                ...(h.rows ? { rows: h.rows.map(r => ({ ...r })) } : {}),
                ...(h.notes ? { notes: [...h.notes] } : {}),
            })),
        },
    ];
}

export const Q64_MANUAL: ReferenceSection[] = manualSections();
