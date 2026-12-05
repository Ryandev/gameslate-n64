import { CONSTANTS as C } from './addresses.ts';

/*
 * Mario Golf's tables, as the mariogolf64 decompilation numbers them: GameState.courseIndex's
 * courses (include/course/course.h enum Course), the golfers (include/characters/character.h enum
 * CharacterIndex) and the game modes (include/game/scene.h enum GameMode). Names are written here
 * from those identifiers; nothing is copied from the game's text.
 */

export const GAME_ID = 'mario-golf';

/** GameState.courseIndex, from 0: the six main courses, the mini-golf rounds, the driving range */
export const COURSES = [
    { id: 'toad-highlands', name: 'Toad Highlands' },
    { id: 'koopa-park', name: 'Koopa Park' },
    { id: 'shy-guy-desert', name: 'Shy Guy Desert' },
    { id: 'yoshis-island', name: "Yoshi's Island" },
    { id: 'boo-valley', name: 'Boo Valley' },
    { id: 'marios-star', name: "Mario's Star" },
    { id: 'luigis-garden-1', name: "Luigi's Garden (1)" },
    { id: 'luigis-garden-2', name: "Luigi's Garden (2)" },
    { id: 'luigis-garden-3', name: "Luigi's Garden (3)" },
    { id: 'peachs-castle-1', name: "Peach's Castle (1)" },
    { id: 'peachs-castle-2', name: "Peach's Castle (2)" },
    { id: 'peachs-castle-3', name: "Peach's Castle (3)" },
    { id: 'driving-range', name: 'Driving range' },
] as const;

/** enum CharacterIndex, by value */
export const GOLFERS = [
    { id: 'plum', name: 'Plum' },
    { id: 'charlie', name: 'Charlie' },
    { id: 'maple', name: 'Maple' },
    { id: 'baby-mario', name: 'Baby Mario' },
    { id: 'luigi', name: 'Luigi' },
    { id: 'peach', name: 'Peach' },
    { id: 'sonny', name: 'Sonny' },
    { id: 'wario', name: 'Wario' },
    { id: 'harry', name: 'Harry' },
    { id: 'mario', name: 'Mario' },
    { id: 'yoshi', name: 'Yoshi' },
    { id: 'donkey-kong', name: 'Donkey Kong' },
    { id: 'bowser', name: 'Bowser' },
    { id: 'metal-mario', name: 'Metal Mario' },
    { id: 'kid', name: 'Kid' },
    { id: 'sherry', name: 'Sherry' },
    { id: 'azalea', name: 'Azalea' },
    { id: 'joe', name: 'Joe' },
] as const;

/** the modes a player plays (enum GameMode), as GameState variants; the title's own hole is left out */
export const MODES = [
    { mode: C.GAME_MODE_STROKE, id: 'stroke', name: 'Stroke play' },
    { mode: C.GAME_MODE_UNLISTED_STROKE, id: 'stroke', name: 'Stroke play' },
    { mode: C.GAME_MODE_UNRECORDED_STROKE, id: 'stroke', name: 'Stroke play' },
    { mode: C.GAME_MODE_MATCH_GAME, id: 'match', name: 'Match game' },
    { mode: C.GAME_MODE_TRAINING, id: 'training', name: 'Training' },
    { mode: C.GAME_MODE_GET_CHARACTER, id: 'get-character', name: 'Get character' },
    { mode: C.GAME_MODE_TOURNAMENT, id: 'tournament', name: 'Tournament' },
    { mode: C.GAME_MODE_SPEED_GOLF, id: 'speed-golf', name: 'Speed golf' },
    { mode: C.GAME_MODE_RECORD_REPLAY, id: 'replay', name: 'Replay' },
    { mode: C.GAME_MODE_RING_SHOT, id: 'ring-shot', name: 'Ring shot' },
    { mode: C.GAME_MODE_SKINS_MATCH, id: 'skins', name: 'Skins match' },
    { mode: C.GAME_MODE_CLUB_SLOTS, id: 'club-slots', name: 'Club slots' },
] as const;

/* GameState.courseIndex → its CourseRecord: the main courses their own, the mini-golf rounds three to
 * a record, the driving range the last (course.h MINI_GOLF_COURSE_INDEX, DRIVING_RANGE_COURSE_INDEX) */
export function courseRecordIndex(courseIndex: number): number {
    if (courseIndex < 0 || courseIndex >= C.COURSE_INDEX_COUNT) throw new Error(`Mario Golf has no course ${courseIndex}`);
    if (courseIndex < C.MINI_GOLF_COURSE_INDEX) return courseIndex;
    if (courseIndex >= C.DRIVING_RANGE_COURSE_INDEX) return C.COURSE_RECORD_COUNT - 1;
    return C.MINI_GOLF_COURSE_INDEX + Math.floor((courseIndex - C.MINI_GOLF_COURSE_INDEX) / C.MINI_GOLF_COURSES_PER_RECORD);
}
