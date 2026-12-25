import { manualEntry } from '../manual-entry.js';
import { guardNotNull, type Condition, type ReferenceSection } from '@gameslate/sdk';
import { SSV_BACKSTORY, SSV_CREATURES, SSV_HOW_TO_PLAY, SSV_PEOPLE, SSV_STORY, type SsvRegion, type SsvStoryPart } from './manual-text.js';
import { levelOpen, PROGRESS_COMPLETED } from './missions.js';
import { progressBit } from './flag-sets.js';

/*
 * The Ref page read like a game's manual (the maintainer, 2026-12-21: "think of [the Ref page] a
 * little like the manuals that used to come with some games"): the backstory, the story so far,
 * the people and creatures, how to play. The text is manual-text.ts; this file says when each
 * entry is safe to show, from what the pack already reads of the save: each level's completed
 * bit (the Progress byte's 0x02, set once as Evo leaves by the exit and never cleared but by a
 * new bank) and each level's open byte (D_803F7DE0, which determine_available_levels rebuilds from
 * those bits). Both are read only while a level runs, so at the intro and bank select every gated
 * entry reads unknown.
 *
 * A region's part opens once every one of its zones is completed: in the game a zone opens only
 * when the one before it is completed (determine_available_levels), so its last zone's bit alone
 * would do, but the whole chain means a misread bit can only hold a part back. The regions
 * overlap (three zones of one open the next), so each part stands alone. The last part opens on
 * all thirty zones before the parade (the four suit pieces come from each region's last zone,
 * func_8039BBB8_7AD268); the parade's own bit opens nothing: it is the ending.
 *
 * A region's animals are named once its first zone is open.
 */

export const STORY_SECTION_ID = 'story_so_far';
export const PEOPLE_SECTION_ID = 'people';

/** Each region's zones by level byte (levels.ts), in play order. */
export const REGION_LEVELS: Readonly<Record<SsvRegion, readonly number[]>> = {
    euro: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    arctic: [11, 12, 13, 14, 15, 16, 17],
    jungle: [18, 19, 20, 21, 22, 23],
    desert: [24, 25, 26, 27, 28, 29, 30],
};

const REGIONS: readonly SsvRegion[] = ['euro', 'arctic', 'jungle', 'desert'];

const completedAll = (levels: readonly number[]): Condition => ({ all: levels.map(l => progressBit(l, PROGRESS_COMPLETED)) });

/* one gate object per part: spoilerProblems compares gates as written */
const REGION_DONE: Readonly<Record<SsvRegion, Condition>> = {
    euro: completedAll(REGION_LEVELS.euro),
    arctic: completedAll(REGION_LEVELS.arctic),
    jungle: completedAll(REGION_LEVELS.jungle),
    desert: completedAll(REGION_LEVELS.desert),
};
const ALL_DONE: Condition = completedAll(REGIONS.flatMap(r => REGION_LEVELS[r]));

/** The part's gate, or none for the start. */
export function storyGate(part: SsvStoryPart): Condition | undefined {
    if (part === 'start') return undefined;
    if (part === 'whole') return ALL_DONE;
    return REGION_DONE[part];
}

/* one per region; Euro Eden's first zone is open from a new bank */
const REGION_OPEN: Readonly<Record<SsvRegion, Condition | undefined>> = {
    euro: undefined,
    arctic: levelOpen(firstLevel('arctic')),
    jungle: levelOpen(firstLevel('jungle')),
    desert: levelOpen(firstLevel('desert')),
};

function firstLevel(region: SsvRegion): number {
    const level = REGION_LEVELS[region][0];
    guardNotNull(level, `region ${region} has no zones`);
    return level;
}

/** A region's animals' gate: its first zone open, none for Euro Eden. */
export const creatureGate = (region: SsvRegion): Condition | undefined => REGION_OPEN[region];

export const STORY_ORDER: readonly SsvStoryPart[] = ['start', 'euro', 'arctic', 'jungle', 'desert', 'whole'];

/** The manual's sections, in the order a manual reads. */
export function manualSections(): ReferenceSection[] {
    return [
        { id: 'backstory', title: 'Backstory', entries: SSV_BACKSTORY.map(t => manualEntry('backstory', t)) },
        {
            id: STORY_SECTION_ID,
            title: 'The Story So Far',
            intro: 'A region’s part opens once every zone in it is completed.',
            entries: STORY_ORDER.map(p => manualEntry('story', SSV_STORY[p], storyGate(p))),
        },
        {
            id: PEOPLE_SECTION_ID,
            title: 'People and Creatures',
            intro: 'Evo and Dan, then the animals by region, each region’s once its first zone opens.',
            entries: [...SSV_PEOPLE.map(t => manualEntry('person', t)), ...SSV_CREATURES.map(t => manualEntry('animal', t, creatureGate(t.region)))],
        },
        {
            id: 'how_to_play',
            pad: 'n64',
            title: 'How to Play',
            intro: 'The buttons, taking over animals, energy, a zone’s goals, opening the station and saving.',
            entries: SSV_HOW_TO_PLAY.map(t => manualEntry('how', t)),
        },
    ];
}

export const SSV_MANUAL: ReferenceSection[] = manualSections();
