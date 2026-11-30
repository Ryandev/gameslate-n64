/*
 * Mario Kart 64's tables, as the n64decomp/mk64 decompilation defines them: course ids
 * (include/course.h COURSES), the cups (src/menus.c gCupCourseOrder), items (include/defines.h
 * ITEMS), drivers (include/defines.h, MARIO 0 … BOWSER 7) and classes. Names and short descriptions
 * are written here; nothing is copied from the game's text.
 */

/** COURSES, by id */
export const COURSES = [
    { id: 'mario_raceway', name: 'Mario Raceway' },
    { id: 'choco_mountain', name: 'Choco Mountain' },
    { id: 'bowsers_castle', name: "Bowser's Castle" },
    { id: 'banshee_boardwalk', name: 'Banshee Boardwalk' },
    { id: 'yoshi_valley', name: 'Yoshi Valley' },
    { id: 'frappe_snowland', name: 'Frappe Snowland' },
    { id: 'koopa_troopa_beach', name: 'Koopa Troopa Beach' },
    { id: 'royal_raceway', name: 'Royal Raceway' },
    { id: 'luigi_raceway', name: 'Luigi Raceway' },
    { id: 'moo_moo_farm', name: 'Moo Moo Farm' },
    { id: 'toads_turnpike', name: "Toad's Turnpike" },
    { id: 'kalimari_desert', name: 'Kalimari Desert' },
    { id: 'sherbet_land', name: 'Sherbet Land' },
    { id: 'rainbow_road', name: 'Rainbow Road' },
    { id: 'wario_stadium', name: 'Wario Stadium' },
    { id: 'block_fort', name: 'Block Fort' },
    { id: 'skyscraper', name: 'Skyscraper' },
    { id: 'double_deck', name: 'Double Deck' },
    { id: 'dks_jungle_parkway', name: "D.K.'s Jungle Parkway" },
    { id: 'big_donut', name: 'Big Donut' },
    { id: 'award_ceremony', name: 'Award ceremony' },
] as const;

/** gCupCourseOrder: each cup's four course ids, in race order */
export const CUPS = [
    { id: 'mushroom', name: 'Mushroom Cup', courses: [8, 9, 6, 11] },
    { id: 'flower', name: 'Flower Cup', courses: [10, 5, 1, 0] },
    { id: 'star', name: 'Star Cup', courses: [14, 12, 7, 2] },
    { id: 'special', name: 'Special Cup', courses: [18, 4, 3, 13] },
] as const;

/** gCCSelection, and the grandPrixPoints byte for each */
export const CLASSES = [
    { id: '50cc', name: '50cc' },
    { id: '100cc', name: '100cc' },
    { id: '150cc', name: '150cc' },
    { id: 'extra', name: 'Extra' },
] as const;

/** a cup's grandPrixPoints dibit: 3 for 1st place overall */
export const TROPHIES = [
    { id: 'bronze', name: 'Bronze', points: 1 },
    { id: 'silver', name: 'Silver', points: 2 },
    { id: 'gold', name: 'Gold', points: 3 },
] as const;

/** drivers, by character id */
export const DRIVERS = [
    { id: 'mario', name: 'Mario' },
    { id: 'luigi', name: 'Luigi' },
    { id: 'yoshi', name: 'Yoshi' },
    { id: 'toad', name: 'Toad' },
    { id: 'dk', name: 'Donkey Kong' },
    { id: 'wario', name: 'Wario' },
    { id: 'peach', name: 'Peach' },
    { id: 'bowser', name: 'Bowser' },
] as const;

/** ITEMS, by id (0 is none) */
export const ITEMS = [
    null,
    { id: 'banana', name: 'Banana', does: 'Drop it behind you or throw it ahead; a kart that hits it spins out.' },
    { id: 'banana_bunch', name: 'Banana Bunch', does: 'Five bananas trail behind you; release them one at a time.' },
    { id: 'green_shell', name: 'Green Shell', does: 'Fires in a straight line and bounces off walls.' },
    { id: 'triple_green_shell', name: 'Triple Green Shells', does: 'Three green shells circle your kart, to fire or to block.' },
    { id: 'red_shell', name: 'Red Shell', does: 'Homes in on the kart ahead of you.' },
    { id: 'triple_red_shell', name: 'Triple Red Shells', does: 'Three homing shells circle your kart.' },
    { id: 'spiny_shell', name: 'Spiny Shell', does: 'Races along the track to the leader and knocks them over.' },
    { id: 'lightning', name: 'Lightning', does: 'Shrinks every other racer for a while; small karts are slow and easy to flatten.' },
    { id: 'fake_item_box', name: 'Fake Item Box', does: 'Looks like an item box; a kart that drives into it spins out.' },
    { id: 'star', name: 'Star', does: 'A few seconds of invincibility and extra speed; karts you touch spin out.' },
    { id: 'boo', name: 'Boo', does: "Turns you invisible and steals another racer's item." },
    { id: 'mushroom', name: 'Mushroom', does: 'A short burst of speed, also good for cutting across rough ground.' },
    { id: 'double_mushroom', name: 'Double Mushroom', does: 'Two speed boosts.' },
    { id: 'triple_mushroom', name: 'Triple Mushroom', does: 'Three speed boosts.' },
    { id: 'golden_mushroom', name: 'Golden Mushroom', does: 'As many speed boosts as you can trigger for a short time.' },
] as const;

/** gModeSelection */
export const MODES = ['grand_prix', 'time_trials', 'versus', 'battle'] as const;
