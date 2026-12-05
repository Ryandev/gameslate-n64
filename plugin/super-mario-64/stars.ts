/*
 * Super Mario 64's 120 Power Stars as the save file holds them (src/game/save_file.c,
 * save_file_get_star_flags): course c's stars are bits of courseStars[c - 1] (bit 6 is a main
 * course's 100-coin star; bit 7 of courseStars[c], the next course's byte, is course c's cannon), and the castle's five
 * secret stars are bits 24..28 of the file's flags (SAVE_FLAG_COLLECTED_TOAD_STAR_1 on).
 *
 * Course numbers and order are levels/course_defines.h; the star names are the act names the
 * game shows (text/us/courses.h), and the bonus courses' are named for how each star is earned.
 */

export interface Sm64Course {
    /** gCurrCourseNum */
    num: number;
    slug: string;
    name: string;
    /** one name per star bit, from bit 0 */
    stars: readonly string[];
}

const HUNDRED_COINS = '100 coins';

const main = (num: number, slug: string, name: string, acts: readonly string[]): Sm64Course => ({
    num,
    slug,
    name,
    stars: [...acts, HUNDRED_COINS],
});

export const SM64_COURSES: readonly Sm64Course[] = [
    main(1, 'bob', 'Bob-omb Battlefield', ['Big Bob-omb on the Summit', 'Footrace with Koopa the Quick', 'Shoot to the Island in the Sky', 'Find the 8 Red Coins', 'Mario Wings to the Sky', "Behind Chain Chomp's Gate"]),
    main(2, 'wf', "Whomp's Fortress", ["Chip off Whomp's Block", 'To the Top of the Fortress', 'Shoot into the Wild Blue', 'Red Coins on the Floating Isle', 'Fall onto the Caged Island', 'Blast Away the Wall']),
    main(3, 'jrb', 'Jolly Roger Bay', ['Plunder in the Sunken Ship', 'Can the Eel Come Out to Play?', 'Treasure of the Ocean Cave', 'Red Coins on the Ship Afloat', 'Blast to the Stone Pillar', 'Through the Jet Stream']),
    main(4, 'ccm', 'Cool, Cool Mountain', ["Slip Slidin' Away", "Li'l Penguin Lost", 'Big Penguin Race', 'Frosty Slide for 8 Red Coins', "Snowman's Lost His Head", 'Wall Kicks Will Work']),
    main(5, 'bbh', "Big Boo's Haunt", ['Go on a Ghost Hunt', "Ride Big Boo's Merry-Go-Round", 'Secret of the Haunted Books', 'Seek the 8 Red Coins', "Big Boo's Balcony", 'Eye to Eye in the Secret Room']),
    main(6, 'hmc', 'Hazy Maze Cave', ['Swimming Beast in the Cavern', 'Elevate for 8 Red Coins', 'Metal-Head Mario Can Move!', 'Navigating the Toxic Maze', 'A-Maze-ing Emergency Exit', 'Watch for Rolling Rocks']),
    main(7, 'lll', 'Lethal Lava Land', ['Boil the Big Bully', 'Bully the Bullies', '8-Coin Puzzle with 15 Pieces', 'Red-Hot Log Rolling', 'Hot-Foot-It into the Volcano', 'Elevator Tour in the Volcano']),
    main(8, 'ssl', 'Shifting Sand Land', ['In the Talons of the Big Bird', 'Shining atop the Pyramid', 'Inside the Ancient Pyramid', 'Stand Tall on the Four Pillars', 'Free Flying for 8 Red Coins', 'Pyramid Puzzle']),
    main(9, 'ddd', 'Dire, Dire Docks', ["Board Bowser's Sub", 'Chests in the Current', 'Pole-Jumping for Red Coins', 'Through the Jet Stream', "The Manta Ray's Reward", 'Collect the Caps...']),
    main(10, 'sl', "Snowman's Land", ["Snowman's Big Head", 'Chill with the Bully', 'In the Deep Freeze', 'Whirl from the Freezing Pond', "Shell Shreddin' for Red Coins", 'Into the Igloo']),
    main(11, 'wdw', 'Wet-Dry World', ['Shocking Arrow Lifts!', "Top o' the Town", 'Secrets in the Shallows & Sky', 'Express Elevator--Hurry Up!', 'Go to Town for Red Coins', 'Quick Race through Downtown!']),
    main(12, 'ttm', 'Tall, Tall Mountain', ['Scale the Mountain', 'Mystery of the Monkey Cage', "Scary 'Shrooms, Red Coins", 'Mysterious Mountainside', 'Breathtaking View from Bridge', 'Blast to the Lonely Mushroom']),
    main(13, 'thi', 'Tiny-Huge Island', ['Pluck the Piranha Flower', 'The Tip Top of the Huge Island', 'Rematch with Koopa the Quick', 'Five Itty Bitty Secrets', "Wiggler's Red Coins", 'Make Wiggler Squirm']),
    main(14, 'ttc', 'Tick Tock Clock', ['Roll into the Cage', 'The Pit and the Pendulums', 'Get a Hand', 'Stomp on the Thwomp', 'Timed Jumps on Moving Bars', 'Stop Time for Red Coins']),
    main(15, 'rr', 'Rainbow Ride', ['Cruiser Crossing the Rainbow', 'The Big House in the Sky', 'Coins Amassed in a Maze', "Swingin' in the Breeze", 'Tricky Triangles!', 'Somewhere over the Rainbow']),
    { num: 16, slug: 'bitdw', name: 'Bowser in the Dark World', stars: ['Red coins'] },
    { num: 17, slug: 'bitfs', name: 'Bowser in the Fire Sea', stars: ['Red coins'] },
    { num: 18, slug: 'bits', name: 'Bowser in the Sky', stars: ['Red coins'] },
    /* bit 0 is the star in the box at the bottom, bit 1 the one for finishing in under 21 s */
    { num: 19, slug: 'pss', name: "The Princess's Secret Slide", stars: ['Star in the box', 'Under 21 seconds'] },
    { num: 20, slug: 'cotmc', name: 'Cavern of the Metal Cap', stars: ['Red coins'] },
    { num: 21, slug: 'totwc', name: 'Tower of the Wing Cap', stars: ['Red coins'] },
    { num: 22, slug: 'vcutm', name: 'Vanish Cap under the Moat', stars: ['Red coins'] },
    { num: 23, slug: 'wmotr', name: 'Wing Mario over the Rainbow', stars: ['Red coins'] },
    { num: 24, slug: 'sa', name: 'The Secret Aquarium', stars: ['Red coins'] },
];

/** The castle's secret stars: bits 0..4 of the save flags' star byte (SAVE_FLAG_TO_STAR_FLAG). */
export const CASTLE_STARS: readonly string[] = ["Toad's first star", "Toad's second star", "Toad's third star", 'MIPS (first catch)', 'MIPS (second catch)'];

/** The course for gCurrCourseNum, or undefined for the castle (0) and the cake ending (25). */
export const courseByNum = (num: number) => SM64_COURSES.find(c => c.num === num);

export const starFlag = (courseSlug: string, bit: number) => `star_${courseSlug}_${bit + 1}`;
export const castleStarFlag = (bit: number) => `star_castle_${bit + 1}`;

export const TOTAL_STARS = SM64_COURSES.reduce((n, c) => n + c.stars.length, 0) + CASTLE_STARS.length;
