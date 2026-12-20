import { CONSTANTS as C } from './addresses.ts';

/*
 * Mario Golf's tables, as the mariogolf64 decompilation numbers them: GameState.courseIndex's
 * courses (include/course/course.h enum Course), the golfers (include/characters/character.h enum
 * CharacterIndex) and the game modes (include/game/scene.h enum GameMode). Names are written here
 * from those identifiers; nothing is copied from the game's text.
 */

export const GAME_ID = 'mario-golf';

/** the score card's counter for a hole, from 1 */
export const holeStrokesId = (hole: number): string => `hole${hole}Strokes`;
/** the counters holding the hole index or course index that is past the game's tables (a hacked save's), raw */
export const RAW_HOLE_INDEX = 'rawHoleIndex';
export const RAW_COURSE_INDEX = 'rawCourseIndex';
/** the counters holding a bag slot (CurrentShot.clubSlot) or club index (Player.clubs) past the game's tables, raw */
export const RAW_CLUB_SLOT = 'rawClubSlot';
export const RAW_CLUB_INDEX = 'rawClubIndex';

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

/*
 * Player.ballSurface (include/course/surface.h enum Surface) → the lie, named from the identifiers.
 * The FAIR_LIE and POOR_LIE surfaces are the ball sitting worse in that surface (their kinds' comments:
 * a tuft, a divot, half or mostly buried); SURFACE_UNNAMED_ROCK is a rock, and BUNKER_UNUSED_LIE, which
 * no decompiled code gives a ball, a bunker.
 */
export const LIES: ReadonlyMap<number, string> = new Map([
    [C.SURFACE_OUT_OF_BOUNDS, 'Out of bounds'],
    [C.SURFACE_FAIRWAY, 'Fairway'],
    [C.SURFACE_ROUGH, 'Rough'],
    [C.SURFACE_BUNKER, 'Bunker'],
    [C.SURFACE_GREEN, 'Green'],
    [C.SURFACE_WATER_HAZARD, 'Water hazard'],
    [C.SURFACE_CART_WAY, 'Cart way'],
    [C.SURFACE_TEE_GROUND, 'Tee ground'],
    [C.SURFACE_ROCK, 'Rock'],
    [C.SURFACE_GREEN_EDGE, 'Green edge'],
    [C.SURFACE_SEMI_ROUGH, 'Semi rough'],
    [C.SURFACE_BARE_GROUND, 'Bare ground'],
    [C.SURFACE_DEEP_ROUGH, 'Deep rough'],
    [C.SURFACE_NO_DROP_GROUND, 'No drop ground'],
    [C.SURFACE_WASTE_AREA, 'Waste area'],
    [C.SURFACE_UNNAMED_ROCK, 'Rock'],
    [C.SURFACE_BUNKER_FAIR_LIE, 'Bunker (half buried)'],
    [C.SURFACE_BUNKER_POOR_LIE, 'Bunker (mostly buried)'],
    [C.SURFACE_BUNKER_UNUSED_LIE, 'Bunker'],
    [C.SURFACE_FAIRWAY_FAIR_LIE, 'Fairway (in a tuft)'],
    [C.SURFACE_FAIRWAY_POOR_LIE, 'Fairway (in a divot)'],
    [C.SURFACE_ROUGH_POOR_LIE, 'Rough (deep in the grass)'],
    [C.SURFACE_OUT_OF_COURSE, 'Out of course'],
    [C.SURFACE_TEE_UP, 'Teed up'],
    [C.SURFACE_MINI_GOLF_GREEN, 'Green'],
    [C.SURFACE_MINI_GOLF_FAIRWAY, 'Fairway'],
    [C.SURFACE_MINI_GOLF_CART_WAY, 'Cart way'],
]);

/* Club.type (include/shot/club.h enum ClubType) → the club, named from the identifiers */
export const CLUBS: ReadonlyMap<number, string> = new Map([
    [C.CLUB_TYPE_DRIVER, 'Driver'],
    [C.CLUB_TYPE_THREE_WOOD, '3 wood'],
    [C.CLUB_TYPE_FOUR_WOOD, '4 wood'],
    [C.CLUB_TYPE_TWO_IRON, '2 iron'],
    [C.CLUB_TYPE_THREE_IRON, '3 iron'],
    [C.CLUB_TYPE_FOUR_IRON, '4 iron'],
    [C.CLUB_TYPE_FIVE_IRON, '5 iron'],
    [C.CLUB_TYPE_SIX_IRON, '6 iron'],
    [C.CLUB_TYPE_SEVEN_IRON, '7 iron'],
    [C.CLUB_TYPE_EIGHT_IRON, '8 iron'],
    [C.CLUB_TYPE_NINE_IRON, '9 iron'],
    [C.CLUB_TYPE_PITCHING_WEDGE, 'Pitching wedge'],
    [C.CLUB_TYPE_SAND_WEDGE, 'Sand wedge'],
    [C.CLUB_TYPE_PUTTER, 'Putter'],
]);
