import type { Condition, ReferenceSection } from '@gameslate/sdk';
import { DKR_BACKSTORY, DKR_HOW_TO_PLAY, DKR_PEOPLE, DKR_STORY, type DkrStoryPart } from './manual-text.js';
import { AMULET_PIECES, bossFlag, FIRST_PLACE, raceFlag, rematchFlag, silverFlag, trophyCounter } from './source.js';
import { DKR_RACES, DOOR_WORLDS, type DkrWorld } from './tracks.js';

/*
 * The Ref page read like a game's manual (the maintainer, 2026-12-21: "think of [the Ref page] a
 * little like the manuals that used to come with some games"): the backstory, the story so far,
 * the characters, how to play. The text is manual-text.ts; this file says when each part of the
 * story is safe to show, from what the pack already reads of the adventure's file: each track's
 * win and silver coins, the boss bits, the Wizpig amulet pieces, the trophies.
 *
 * Those bits are read from the decomp's Settings, not yet proven on a played file (README), so
 * each part opens on the whole chain the game asks for before it, not on its own bit alone: a
 * misread bit can then only hold a part back. The four worlds can be played in any order, so a
 * world's parts chain only within that world. Outside an adventure's level (the menus, Tracks
 * mode) the file isn't read and every gated part reads unknown.
 */

export const DKR_STORY_SECTION_ID = 'story_so_far';
export const storyEntryId = (part: DkrStoryPart) => `story_${part}`;

const worldRaces = (world: DkrWorld) => DKR_RACES.filter(r => r.world === world);

/** The world's boss beaten the first time, with the four races that open the boss's door. */
export const bossBeaten = (world: DkrWorld): Condition => ({
    all: [...worldRaces(world).map(r => ({ flag: raceFlag(r.slug) })), { flag: bossFlag(world) }],
});

/** The world's boss beaten again, after the four silver coin challenges that open the rematch. */
export const rematchBeaten = (world: DkrWorld): Condition => ({
    all: [bossBeaten(world), ...worldRaces(world).map(r => ({ flag: silverFlag(r.slug) })), { flag: rematchFlag(world) }],
});

/** Every boss beaten twice and the Wizpig amulet whole: the way to Wizpig is open. */
export const amuletWhole: Condition = { all: [...DOOR_WORLDS.map(rematchBeaten), { counter: 'wizpigAmulet', gte: AMULET_PIECES }] };

/** Wizpig's first race won. */
export const wizpigBeaten: Condition = { all: [amuletWhole, { flag: 'wizpig_1' }] };

/* a Future Fun Land race won: the player has been there, not only earned the way */
const futureRaces = DKR_RACES.filter(r => r.world === 'future');

/** Gold in the four trophy races and a race won in Future Fun Land. */
export const futureReached: Condition = {
    all: [
        wizpigBeaten,
        ...DOOR_WORLDS.map(w => ({ counter: trophyCounter(w), gte: FIRST_PLACE })),
        { any: futureRaces.map(r => ({ flag: raceFlag(r.slug) })) },
    ],
};

/** When each part opens: the first from the start. */
export function storyGate(part: DkrStoryPart): Condition | undefined {
    if (part === 'start') return undefined;
    if (part === 'wizpig_door') return amuletWhole;
    if (part === 'wizpig_lost') return wizpigBeaten;
    if (part === 'future') return futureReached;
    for (const world of DOOR_WORLDS) {
        if (part === `boss_${world}`) return bossBeaten(world);
        if (part === `rematch_${world}`) return rematchBeaten(world);
    }
    throw new Error(`Diddy Kong Racing story part ${part} has no gate`);
}

/** The order the parts are listed in: the worlds as both guides play them, then Wizpig. */
export const STORY_ORDER: readonly DkrStoryPart[] = [
    'start',
    ...(['dino', 'snowflake', 'sherbet', 'dragon'] as const).flatMap(w => [`boss_${w}`, `rematch_${w}`] as const),
    'wizpig_door',
    'wizpig_lost',
    'future',
];

const gate = (part: DkrStoryPart): { revealWhen?: Condition } => {
    const when = storyGate(part);
    return when ? { revealWhen: when } : {};
};

/** The manual's sections, in the order a manual reads. */
export function manualSections(): ReferenceSection[] {
    return [
        {
            id: 'backstory',
            title: 'Backstory',
            entries: DKR_BACKSTORY.map(b => ({ id: `backstory_${b.id}`, title: b.title, summary: b.summary, ...(b.notes.length > 0 ? { notes: [...b.notes] } : {}) })),
        },
        {
            id: DKR_STORY_SECTION_ID,
            title: 'The Story So Far',
            intro: 'Each part opens once the adventure file has got that far. The worlds can be taken in any order.',
            entries: STORY_ORDER.map(part => {
                const t = DKR_STORY[part];
                return { id: storyEntryId(part), title: t.title, summary: t.summary, ...(t.notes.length > 0 ? { notes: [...t.notes] } : {}), ...gate(part) };
            }),
        },
        {
            id: 'people',
            title: 'Characters',
            intro: 'The racers, their helpers and the ones in their way.',
            entries: DKR_PEOPLE.map(p => ({ id: `person_${p.id}`, title: p.title, summary: p.summary, where: p.where, ...(p.notes ? { notes: [...p.notes] } : {}) })),
        },
        {
            id: 'how_to_play',
            pad: 'n64',
            title: 'How to Play',
            intro: 'The controller, the three vehicles, balloons, bananas and zippers, and how the adventure opens up.',
            entries: DKR_HOW_TO_PLAY.map(h => ({
                id: `how_${h.id}`,
                title: h.title,
                ...(h.summary ? { summary: h.summary } : {}),
                ...(h.rows ? { rows: h.rows.map(r => ({ ...r })) } : {}),
                ...(h.notes ? { notes: [...h.notes] } : {}),
            })),
        },
    ];
}

export const DKR_MANUAL: ReferenceSection[] = manualSections();
