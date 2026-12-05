/*
 * F-Zero X's tables, as the fzerox decompilation numbers them: courses (include/fzx_course.h
 * Courses), cups (include/fzx_game.h Cup; a cup is six courses in id order, gCourseIndex % 6 its
 * race), classes (Difficulty) and pilots (Character), each pilot's machine from
 * sMachineLoadTexturesFuncs in src/game/racer.c (indexed by Character). Names are written here
 * from those identifiers; nothing is copied from the game's text.
 */

/** Courses 0-23: the four cups' courses, by id */
export const COURSES = [
    { id: 'mute-city', name: 'Mute City' },
    { id: 'silence', name: 'Silence' },
    { id: 'sand-ocean', name: 'Sand Ocean' },
    { id: 'devils-forest', name: "Devil's Forest" },
    { id: 'big-blue', name: 'Big Blue' },
    { id: 'port-town', name: 'Port Town' },
    { id: 'sector-alpha', name: 'Sector Alpha' },
    { id: 'red-canyon', name: 'Red Canyon' },
    { id: 'devils-forest-2', name: "Devil's Forest 2" },
    { id: 'mute-city-2', name: 'Mute City 2' },
    { id: 'big-blue-2', name: 'Big Blue 2' },
    { id: 'white-land', name: 'White Land' },
    { id: 'fire-field', name: 'Fire Field' },
    { id: 'silence-2', name: 'Silence 2' },
    { id: 'sector-beta', name: 'Sector Beta' },
    { id: 'red-canyon-2', name: 'Red Canyon 2' },
    { id: 'white-land-2', name: 'White Land 2' },
    { id: 'mute-city-3', name: 'Mute City 3' },
    { id: 'rainbow-road', name: 'Rainbow Road' },
    { id: 'devils-forest-3', name: "Devil's Forest 3" },
    { id: 'space-plant', name: 'Space Plant' },
    { id: 'sand-ocean-2', name: 'Sand Ocean 2' },
    { id: 'port-town-2', name: 'Port Town 2' },
    { id: 'big-hand', name: 'Big Hand' },
] as const;

/** RACES_PER_CUP courses per cup, in course-id order */
export const RACES_PER_CUP = 6;

/** Cup: Jack to Joker hold courses 0-23; the X Cup's are generated per run (COURSE_X_1..6) */
export const CUPS = [
    { id: 'jack', name: 'Jack Cup' },
    { id: 'queen', name: 'Queen Cup' },
    { id: 'king', name: 'King Cup' },
    { id: 'joker', name: 'Joker Cup' },
] as const;

/** Difficulty, by value */
export const CLASSES = [
    { id: 'novice', name: 'Novice' },
    { id: 'standard', name: 'Standard' },
    { id: 'expert', name: 'Expert' },
    { id: 'master', name: 'Master' },
] as const;

/** Character, by value, with the machine sMachineLoadTexturesFuncs gives it */
export const PILOTS = [
    { id: 'captain_falcon', name: 'Captain Falcon', machine: 'Blue Falcon' },
    { id: 'dr_stewart', name: 'Dr. Stewart', machine: 'Golden Fox' },
    { id: 'pico', name: 'Pico', machine: 'Wild Goose' },
    { id: 'samurai_goroh', name: 'Samurai Goroh', machine: 'Fire Stingray' },
    { id: 'jody_summer', name: 'Jody Summer', machine: 'White Cat' },
    { id: 'mighty_gazelle', name: 'Mighty Gazelle', machine: 'Red Gazelle' },
    { id: 'mr_ead', name: 'Mr. EAD', machine: 'Great Star' },
    { id: 'baba', name: 'Baba', machine: 'Iron Tiger' },
    { id: 'octoman', name: 'Octoman', machine: 'Deep Claw' },
    { id: 'gomar_and_shioh', name: 'Gomar & Shioh', machine: 'Twin Noritta' },
    { id: 'kate_alen', name: 'Kate Alen', machine: 'Super Piranha' },
    { id: 'roger_buster', name: 'Roger Buster', machine: 'Mighty Hurricane' },
    { id: 'james_mccloud', name: 'James McCloud', machine: 'Little Wyvern' },
    { id: 'leon', name: 'Leon', machine: 'Space Angler' },
    { id: 'antonio_guster', name: 'Antonio Guster', machine: 'Green Panther' },
    { id: 'black_shadow', name: 'Black Shadow', machine: 'Black Bull' },
    { id: 'michael_chain', name: 'Michael Chain', machine: 'Wild Boar' },
    { id: 'jack_levin', name: 'Jack Levin', machine: 'Astro Robin' },
    { id: 'super_arrow', name: 'Super Arrow', machine: 'King Meteor' },
    { id: 'mrs_arrow', name: 'Mrs. Arrow', machine: 'Queen Meteor' },
    { id: 'john_tanaka', name: 'John Tanaka', machine: 'Wonder Wasp' },
    { id: 'beastman', name: 'Beastman', machine: 'Hyper Speeder' },
    { id: 'zoda', name: 'Zoda', machine: 'Death Anchor' },
    { id: 'dr_clash', name: 'Dr. Clash', machine: 'Crazy Bear' },
    { id: 'silver_neelsen', name: 'Silver Neelsen', machine: 'Night Thunder' },
    { id: 'bio_rex', name: 'Bio Rex', machine: 'Big Fang' },
    { id: 'draq', name: 'Draq', machine: 'Mighty Typhoon' },
    { id: 'billy', name: 'Billy', machine: 'Mad Wolf' },
    { id: 'the_skull', name: 'The Skull', machine: 'Sonic Phantom' },
    { id: 'blood_falcon', name: 'Blood Falcon', machine: 'Blood Hawk' },
] as const;

/** the custom "super" machines (CustomMachineType 2-4), drawn in place of the pilot's own */
export const SUPER_MACHINES = [
    { id: 'super_falcon', name: 'Super Falcon' },
    { id: 'super_stingray', name: 'Super Stingray' },
    { id: 'super_cat', name: 'Super Cat' },
] as const;

/** the race modes as GameState variants */
export const MODES = [
    { id: 'grand_prix', name: 'Grand Prix' },
    { id: 'practice', name: 'Practice' },
    { id: 'time_attack', name: 'Time Attack' },
    { id: 'death_race', name: 'Death Race' },
    { id: 'vs', name: 'VS Battle' },
] as const;
