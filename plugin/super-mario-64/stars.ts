/*
 * Super Mario 64's 120 Power Stars as the save file holds them (src/game/save_file.c,
 * save_file_get_star_flags): course c's stars are bits of courseStars[c - 1] (bit 6 is a main
 * course's 100-coin star), and the castle's five secret stars are bits 24..28 of the file's flags
 * (SAVE_FLAG_COLLECTED_TOAD_STAR_1 on). Course c's cannon is open when bit 7 of courseStars[c],
 * the next course's byte, is set (save_file_is_cannon_unlocked).
 *
 * Course numbers and order are levels/course_defines.h. The stars are numbered, not named: the
 * act names are the game's text, which isn't committed (data-licensing.md); the map's star pins
 * and the act stars' mission labels take them from the player's ROM (act-names.ts).
 */

export interface Sm64Course {
    /** gCurrCourseNum */
    num: number;
    slug: string;
    name: string;
    /** one numbered title per star bit, from bit 0 */
    stars: readonly string[];
}

const HUNDRED_COINS = '100 coins';
export const ACTS_PER_COURSE = 6;
/** courses 1..15 have acts; 16 on are the bonus courses */
export const MAIN_COURSE_COUNT = 15;

/* a numbered title per star: a main course's six acts, then its 100-coin star */
const numbered = (count: number) => Array.from({ length: count }, (_, i) => `Star ${i + 1}`);

const main = (num: number, slug: string, name: string): Sm64Course => ({ num, slug, name, stars: [...numbered(ACTS_PER_COURSE), HUNDRED_COINS] });
const bonus = (num: number, slug: string, name: string, stars: number): Sm64Course => ({ num, slug, name, stars: numbered(stars) });

export const SM64_COURSES: readonly Sm64Course[] = [
    main(1, 'bob', 'Bob-omb Battlefield'),
    main(2, 'wf', "Whomp's Fortress"),
    main(3, 'jrb', 'Jolly Roger Bay'),
    main(4, 'ccm', 'Cool, Cool Mountain'),
    main(5, 'bbh', "Big Boo's Haunt"),
    main(6, 'hmc', 'Hazy Maze Cave'),
    main(7, 'lll', 'Lethal Lava Land'),
    main(8, 'ssl', 'Shifting Sand Land'),
    main(9, 'ddd', 'Dire, Dire Docks'),
    main(10, 'sl', "Snowman's Land"),
    main(11, 'wdw', 'Wet-Dry World'),
    main(12, 'ttm', 'Tall, Tall Mountain'),
    main(13, 'thi', 'Tiny-Huge Island'),
    main(14, 'ttc', 'Tick Tock Clock'),
    main(15, 'rr', 'Rainbow Ride'),
    bonus(16, 'bitdw', 'Bowser in the Dark World', 1),
    bonus(17, 'bitfs', 'Bowser in the Fire Sea', 1),
    bonus(18, 'bits', 'Bowser in the Sky', 1),
    /* bit 0 is the star in the box at the bottom, bit 1 the one for sliding down fast enough */
    bonus(19, 'pss', "The Princess's Secret Slide", 2),
    bonus(20, 'cotmc', 'Cavern of the Metal Cap', 1),
    bonus(21, 'totwc', 'Tower of the Wing Cap', 1),
    bonus(22, 'vcutm', 'Vanish Cap under the Moat', 1),
    bonus(23, 'wmotr', 'Wing Mario over the Rainbow', 1),
    bonus(24, 'sa', 'The Secret Aquarium', 1),
];

/** The castle's secret stars: bits 0..4 of the save flags' star byte (SAVE_FLAG_TO_STAR_FLAG). */
export const CASTLE_STARS: readonly string[] = Array.from({ length: 5 }, (_, i) => `Castle secret star ${i + 1}`);

/** The course for gCurrCourseNum, or undefined for the castle (0) and the cake ending (25). */
export const courseByNum = (num: number) => SM64_COURSES.find(c => c.num === num);

export const starFlag = (courseSlug: string, bit: number) => `star_${courseSlug}_${bit + 1}`;
export const castleStarFlag = (bit: number) => `star_castle_${bit + 1}`;
/** Set once the course's Bob-omb Buddy has opened its cannons (save_file_set_cannon_unlocked). */
export const cannonFlag = (courseSlug: string) => `cannon_${courseSlug}`;

export const TOTAL_STARS = SM64_COURSES.reduce((n, c) => n + c.stars.length, 0) + CASTLE_STARS.length;

/** A main course's act star by its act name, as the map's pins and the mission labels title it. */
export const actStarTitle = (bit: number, actName: string) => `Star ${bit + 1}: ${actName}`;

/**
 * The mission labels for the main courses' act stars, from the act names read from the player's
 * ROM (act-names.ts, by course index then act), keyed by the catalogue's own mission ids. The
 * 100-coin stars, the bonus courses' and the castle's have no act name and keep their numbered
 * titles; so does an act whose name is blank.
 */
export function actStarLabels(actNames: readonly (readonly string[])[]): Record<string, string> {
    return Object.fromEntries(
        SM64_COURSES.filter(c => c.num <= MAIN_COURSE_COUNT).flatMap(course => {
            const names = actNames[course.num - 1];
            if (names?.length !== ACTS_PER_COURSE) throw new Error(`no ${ACTS_PER_COURSE} act names for course ${course.num}`);
            return names.flatMap((name, bit) => (name.trim() === '' ? [] : [[starFlag(course.slug, bit), actStarTitle(bit, name.trim())]]));
        }),
    );
}
