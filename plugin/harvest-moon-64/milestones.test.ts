import { describe, expect, it } from 'vitest';
import { CONSTANTS as C } from './addresses.js';
import { HM64_MILESTONES, HM64_MISSIONS, milestoneFlags } from './milestones.js';

const WORDS = C.LIFE_EVENT_BYTES / 4;

/** lifeEventBits words with one bit set, bit i in word i / 32 as checkLifeEventBit reads it */
function wordsWith(bit: number): number[] {
    const words = Array<number>(WORDS).fill(0);
    words[Math.floor(bit / 32)] = (1 << bit % 32) >>> 0;
    return words;
}

describe('Harvest Moon 64 milestones', () => {
    /* each row by its gameStatus.h name, written apart from milestones.ts so a swapped bit fails */
    it.each([
        ['kitchen', C.HAVE_KITCHEN, 'main'],
        ['bathroom', C.HAVE_BATHROOM, 'main'],
        ['stairs', C.HAVE_STAIRS, 'main'],
        ['log-terrace', C.HAVE_LOG_TERRACE, 'main'],
        ['baby-bed', C.HAVE_BABY_BED, 'main'],
        ['horse', C.HAVE_HORSE, 'main'],
        ['married', C.MARRIED, 'main'],
        ['baby', C.HAVE_BABY, 'main'],
        ['won-horse-race', C.WON_HORSE_RACE, 'side'],
        ['won-dog-race', C.WON_DOG_RACE, 'side'],
        ['won-sea-festival', C.WON_SEA_FESTIVAL, 'side'],
        ['stable', C.HAVE_STABLE, 'side'],
        ['cow-festival-first-prize', C.COW_FESTIVAL_FIRST_PRIZE, 'side'],
        ['bridge', C.BRIDGE_COMPLETED, 'side'],
        ['hot-springs', C.HOT_SPRINGS_COMPLETED, 'side'],
        ['mountain-boulder', C.SMASHED_MOUNTAIN_BOULDER, 'side'],
    ])('%s is done by life event bit %i alone, as a %s mission', (id, bit, group) => {
        const met = Object.entries(milestoneFlags(wordsWith(bit))).filter(([, on]) => on).map(([flag]) => flag);
        expect(met).toEqual([`milestone_${id}`]);
        expect(HM64_MISSIONS.find(m => m.id === id)?.group).toBe(group);
    });

    it('has a row above for every milestone', () => {
        expect(HM64_MILESTONES).toHaveLength(16);
    });

    /* cowFestival.cutscene: SET_SPECIAL_BIT 16, lifeEventBits[1]; dogRace.cutscene: 21, [2] */
    it('reads the words as the cutscene bytecode sets them', () => {
        const words = Array<number>(WORDS).fill(0);
        words[1] = 1 << 16;
        words[2] = 1 << 21;
        expect(Object.entries(milestoneFlags(words)).filter(([, on]) => on).map(([flag]) => flag)).toEqual([
            'milestone_won-dog-race',
            'milestone_cow-festival-first-prize',
        ]);
    });

    it('refuses a milestone past the words read', () => {
        expect(() => milestoneFlags([0, 0])).toThrow(/past the 2 words read/);
    });
});
