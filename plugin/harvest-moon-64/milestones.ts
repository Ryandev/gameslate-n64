import type { CatalogueMission } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';

/*
 * Harvest Moon 64's milestones, from lifeEventBits (gameStatus.h's "life event bits"; bit i is
 * lifeEventBits[i / 32] & 1 << i % 32, as checkLifeEventBit reads it). Each bit here is set once,
 * by setLifeEventBit in C or SET_SPECIAL_BIT in a festival's cutscene bytecode, and cleared only by
 * a new game (initialize.c): HAVE_GREENHOUSE is left out because a typhoon clears it.
 */

export type Hm64Section = 'Farm and house' | 'Family' | 'Festivals' | 'Village';

/* the house, the farm and the family are the game's story; festivals and the village are extras */
const SECTION_GROUP: Record<Hm64Section, 'main' | 'side'> = { 'Farm and house': 'main', Family: 'main', Festivals: 'side', Village: 'side' };

export interface Hm64Milestone {
    /** the life event bit */
    bit: number;
    id: string;
    title: string;
    section: Hm64Section;
}

export const HM64_MILESTONES: readonly Hm64Milestone[] = [
    { bit: C.HAVE_KITCHEN, id: 'kitchen', title: 'Add a kitchen to the house', section: 'Farm and house' },
    { bit: C.HAVE_BATHROOM, id: 'bathroom', title: 'Add a bathroom to the house', section: 'Farm and house' },
    { bit: C.HAVE_STAIRS, id: 'stairs', title: 'Add stairs to the house', section: 'Farm and house' },
    { bit: C.HAVE_LOG_TERRACE, id: 'log-terrace', title: 'Build the log terrace', section: 'Farm and house' },
    { bit: C.HAVE_BABY_BED, id: 'baby-bed', title: 'Add a baby bed', section: 'Farm and house' },
    { bit: C.HAVE_HORSE, id: 'horse', title: 'Get a horse', section: 'Farm and house' },
    { bit: C.MARRIED, id: 'married', title: 'Get married', section: 'Family' },
    { bit: C.HAVE_BABY, id: 'baby', title: 'Have a baby', section: 'Family' },
    { bit: C.WON_HORSE_RACE, id: 'won-horse-race', title: 'Win the Horse Race', section: 'Festivals' },
    { bit: C.WON_DOG_RACE, id: 'won-dog-race', title: 'Win the Dog Race', section: 'Festivals' },
    { bit: C.WON_SEA_FESTIVAL, id: 'won-sea-festival', title: 'Win the Sea Festival', section: 'Festivals' },
    /* overlayScreens.c's handleGetHorseRacePrize: prize 0 of the Horse Race medal exchange, which
     * replaces the farm's stable with a new one (a different roof), not a first stable */
    { bit: C.HAVE_STABLE, id: 'stable', title: 'Trade Horse Race medals for the new stable', section: 'Festivals' },
    { bit: C.COW_FESTIVAL_FIRST_PRIZE, id: 'cow-festival-first-prize', title: 'Take first prize at the Cow Festival', section: 'Festivals' },
    { bit: C.BRIDGE_COMPLETED, id: 'bridge', title: 'The mountain bridge is finished', section: 'Village' },
    { bit: C.HOT_SPRINGS_COMPLETED, id: 'hot-springs', title: 'The hot springs are built', section: 'Village' },
    { bit: C.SMASHED_MOUNTAIN_BOULDER, id: 'mountain-boulder', title: 'Smash the boulder on the mountain', section: 'Village' },
];

const BITS_PER_WORD = 32;

/** the flag a milestone's mission is done by */
export const milestoneFlag = (m: Hm64Milestone) => `milestone_${m.id}`;

/** Each milestone's flag, from lifeEventBits as u32 words. */
export function milestoneFlags(words: readonly number[]): Record<string, boolean> {
    return Object.fromEntries(
        HM64_MILESTONES.map(m => {
            const word = words[Math.floor(m.bit / BITS_PER_WORD)];
            if (word === undefined) throw new Error(`Harvest Moon 64 life event bit ${m.bit} is past the ${words.length} words read`);
            return [milestoneFlag(m), ((word >>> m.bit % BITS_PER_WORD) & 1) === 1];
        }),
    );
}

export const HM64_MISSIONS: CatalogueMission[] = HM64_MILESTONES.map(m => ({
    id: m.id,
    title: m.title,
    group: SECTION_GROUP[m.section],
    section: m.section,
    done: { flag: milestoneFlag(m) },
}));
