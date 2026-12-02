/*
 * Wave Race 64's tables, as the triage-Wave-Race-64 decompilation numbers them: courses
 * (include/course.h Course), riders (include/rider.h RiderId), difficulties (include/game.h
 * Difficulty) and modes (GameMode). Names are written here from those identifiers; nothing is
 * copied from the game's text.
 */

/** Course, by value (RIDER_SELECTION, 9, is a menu scene, not a course) */
export const COURSES = [
    { id: 'dolphin-park', name: 'Dolphin Park' },
    { id: 'sunny-beach', name: 'Sunny Beach' },
    { id: 'sunset-bay', name: 'Sunset Bay' },
    { id: 'marine-fortress', name: 'Marine Fortress' },
    { id: 'drake-lake', name: 'Drake Lake' },
    { id: 'port-blue', name: 'Port Blue' },
    { id: 'twilight-city', name: 'Twilight City' },
    { id: 'glacier-coast', name: 'Glacier Coast' },
    { id: 'southern-island', name: 'Southern Island' },
] as const;

/** RiderId, by value */
export const RIDERS = [
    { id: 'ryota_hayami', name: 'Ryota Hayami' },
    { id: 'dave_mariner', name: 'Dave Mariner' },
    { id: 'ayumi_stewart', name: 'Ayumi Stewart' },
    { id: 'miles_jeter', name: 'Miles Jeter' },
] as const;

/** Difficulty, by value */
export const DIFFICULTIES = [
    { id: 'normal', name: 'Normal' },
    { id: 'hard', name: 'Hard' },
    { id: 'expert', name: 'Expert' },
] as const;

/** the modes as GameState variants; warm-up is Dolphin Park outside Stunt Mode (func_8009345C) */
export const MODES = [
    { id: 'championship', name: 'Championship' },
    { id: 'time_trial', name: 'Time Trials' },
    { id: 'stunt', name: 'Stunt Mode' },
    { id: 'vs', name: '2P VS' },
    { id: 'warm_up', name: 'Warm-up' },
] as const;

export type ModeId = (typeof MODES)[number]['id'];
