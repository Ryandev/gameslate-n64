import { describe, expect, it } from 'vitest';
import { modeOf, wr64Source, wr64State, type Wr64Raw } from '../plugin/wave-race-64.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from '../plugin/wr64-addresses.js';
import { console64 } from './console.js';

const SUNNY_BEACH = 1;
const NOT_PAUSED = -1;

const RACING: Wr64Raw = {
    gameState: C.GAME_STATE_RACE,
    gameMode: C.GMODE_CHAMPIONSHIP,
    difficulty: C.DIFFICULTY_HARD,
    course: SUNNY_BEACH,
    pauseOption: NOT_PAUSED,
    totalLaps: 3,
    rider: { lap: 2, position: 1, riderId: C.RIDER_RHAYAMI },
};

describe('Wave Race 64', () => {
    /* review: crossing the line (0x29), a 2P finish or retire (0x2A, 0x2C), a quit (0x2B) and 0x2D
     * keep the rider on course until the results; the final place mustn't drop out */
    it.each([C.GAME_STATE_29, C.GAME_STATE_2A, C.GAME_STATE_2B, C.GAME_STATE_2C, C.GAME_STATE_2D])(
        'reads the race after the line (state %i) as the race',
        gameState => {
            expect(wr64State({ ...RACING, gameState }, 0)).toMatchObject({
                phase: 'in_stage',
                locationId: 'sunny-beach',
                variant: 'championship',
                counters: { place: 2 },
            });
        },
    );

    it.each([
        [
            'a Championship race',
            RACING,
            { phase: 'in_stage', locationId: 'sunny-beach', variant: 'championship', difficulty: 'hard' },
        ],
        ['Time Trials', { ...RACING, gameMode: C.GMODE_TIME_TRIALS }, { variant: 'time_trial' }],
        ['2P VS', { ...RACING, gameMode: C.GMODE_2P_VS }, { variant: 'vs' }],
        ['Stunt Mode', { ...RACING, gameMode: C.GMODE_STUNT }, { variant: 'stunt' }],
        ['Stunt Mode at Dolphin Park', { ...RACING, gameMode: C.GMODE_STUNT, course: C.DOLPHIN_PARK }, { locationId: 'dolphin-park', variant: 'stunt' }],
        ['the warm-up', { ...RACING, course: C.DOLPHIN_PARK }, { locationId: 'dolphin-park', variant: 'warm_up' }],
        ['the pause menu', { ...RACING, pauseOption: 0 }, { phase: 'paused', locationId: 'sunny-beach' }],
        ['the race results', { ...RACING, gameState: C.GAME_STATE_RACE_RESULTS }, { phase: 'menu', locationId: 'sunny-beach', flags: { results: true } }],
        ['the stunt results', { ...RACING, gameMode: C.GMODE_STUNT, gameState: C.GAME_STATE_STUNT_MODE_RESULTS }, { phase: 'menu', variant: 'stunt' }],
        ['the time trial results', { ...RACING, gameMode: C.GMODE_TIME_TRIALS, gameState: C.GAME_STATE_TIME_TRIALS_RESULTS }, { phase: 'menu', variant: 'time_trial' }],
        ['the title', { ...RACING, gameState: C.GAME_STATE_TITLE_SCREEN }, { phase: 'title', locationId: 'menus', inventory: [], counters: {} }],
        ['the attract demo', { ...RACING, gameState: C.GAME_STATE_DEMO }, { phase: 'title', locationId: 'menus', inventory: [] }],
        ['the demo fading out', { ...RACING, gameState: C.GAME_STATE_8 }, { phase: 'title' }],
        ['boot', { ...RACING, gameState: C.GAME_STATE_BOOT_UP }, { phase: 'loading', locationId: 'menus' }],
        ['the award ceremony', { ...RACING, gameState: C.GAME_STATE_CEREMONY }, { phase: 'cutscene', locationId: 'menus' }],
        /* seen live: the "Press START" title and the main menu are both GAME_STATE_MAIN_MENU */
        ['the main menu', { ...RACING, gameState: C.GAME_STATE_MAIN_MENU }, { phase: 'menu', locationId: 'menus' }],
        ['rider select', { ...RACING, gameState: 0x0a }, { phase: 'menu', locationId: 'menus', inventory: [] }],
    ])('reads %s', (_, raw, expected) => {
        expect(wr64State(raw, 0)).toMatchObject(expected);
    });

    it('counts place and lap in a Championship race', () => {
        expect(wr64State(RACING, 0).counters).toEqual({ place: 2, lap: 2, laps: 3 });
    });

    it('gives place only against other riders', () => {
        expect(wr64State({ ...RACING, gameMode: C.GMODE_2P_VS }, 0).counters).toHaveProperty('place', 2);
        expect(wr64State({ ...RACING, gameMode: C.GMODE_TIME_TRIALS }, 0).counters).toEqual({ lap: 2, laps: 3 });
    });

    it('leaves laps and place out of Stunt Mode and the warm-up', () => {
        expect(wr64State({ ...RACING, gameMode: C.GMODE_STUNT }, 0).counters).toEqual({});
        expect(wr64State({ ...RACING, course: C.DOLPHIN_PARK }, 0).counters).toEqual({});
    });

    it.each([
        [0, 1],
        [3, 3],
        [4, 3],
    ])('shows lap %i as %i', (lap, shown) => {
        expect(wr64State({ ...RACING, rider: { ...RACING.rider, lap } }, 0).counters).toMatchObject({ lap: shown });
    });

    it('gives the difficulty only in the Championship', () => {
        expect(wr64State({ ...RACING, gameMode: C.GMODE_TIME_TRIALS }, 0)).not.toHaveProperty('difficulty');
        expect(wr64State({ ...RACING, course: C.DOLPHIN_PARK }, 0)).not.toHaveProperty('difficulty');
    });

    it.each([
        [C.RIDER_RHAYAMI, 'rider_ryota_hayami'],
        [C.RIDER_MJETER, 'rider_miles_jeter'],
    ])('lists rider %i as %s while racing', (riderId, item) => {
        expect(wr64State({ ...RACING, rider: { ...RACING.rider, riderId } }, 0).inventory).toEqual([item]);
    });

    it.each([
        [C.GMODE_CHAMPIONSHIP, C.DOLPHIN_PARK, 'warm_up'],
        [C.GMODE_TIME_TRIALS, C.DOLPHIN_PARK, 'warm_up'],
        [C.GMODE_STUNT, C.DOLPHIN_PARK, 'stunt'],
        [C.GMODE_CHAMPIONSHIP, C.SOUTHERN_ISLAND, 'championship'],
        [7, SUNNY_BEACH, undefined],
    ])('reads mode %i on course %i as %s', (gameMode, course, mode) => {
        expect(modeOf(gameMode, course)).toBe(mode);
    });

    it("reads the console at the decomp's addresses", () => {
        const c = console64('NWRE.1');
        c.write(S.gGameState, 4, C.GAME_STATE_RACE);
        c.write(S.gGameModes, 4, C.GMODE_CHAMPIONSHIP);
        c.write(S.gDifficulty, 4, C.DIFFICULTY_EXPERT);
        c.write(S.gCourseID, 4, C.SOUTHERN_ISLAND);
        c.write(S.gCurrentPauseMenuOption, 2, NOT_PAUSED);
        c.write(S.D_801CE608 + O['Game_801CE608.lapCount'], 4, 3);
        c.write(S.D_801C2938 + O['RiderStruct.lapCount'], 4, 2);
        c.write(S.D_801C2938 + O['RiderStruct.racePosition'], 4, 0);
        /* slot 1 (an AI rider) must not be read as player 1 */
        c.write(S.D_801C2938 + SIZES.RiderStruct + O['RiderStruct.racePosition'], 4, 3);
        c.write(S.D_801C3C60 + O['struct UnkStruct_801C3C60.unk0.currentRider'], 4, C.RIDER_MJETER);
        expect(wr64Source.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'in_stage',
            locationId: 'southern-island',
            variant: 'championship',
            difficulty: 'expert',
            inventory: ['rider_miles_jeter'],
            counters: { place: 1, lap: 2, laps: 3 },
        });
    });
});
