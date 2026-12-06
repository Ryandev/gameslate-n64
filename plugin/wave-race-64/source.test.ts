import { describe, expect, it } from 'vitest';
import { modeOf, wr64Source, wr64State, type Wr64Raw, type Wr64Rider } from './source.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { console64 } from '../fake-console.js';
import { wr64Pack } from './pack.js';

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
        ['the title', { ...RACING, gameState: C.GAME_STATE_TITLE_SCREEN }, { phase: 'title', locationId: 'menus', counters: {} }],
        ['the attract demo', { ...RACING, gameState: C.GAME_STATE_DEMO }, { phase: 'title', locationId: 'menus' }],
        ['the demo fading out', { ...RACING, gameState: C.GAME_STATE_8 }, { phase: 'title' }],
        ['boot', { ...RACING, gameState: C.GAME_STATE_BOOT_UP }, { phase: 'loading', locationId: 'menus' }],
        ['the award ceremony', { ...RACING, gameState: C.GAME_STATE_CEREMONY }, { phase: 'cutscene', locationId: 'menus' }],
        /* seen live: the "Press START" title and the main menu are both GAME_STATE_MAIN_MENU */
        ['the main menu', { ...RACING, gameState: C.GAME_STATE_MAIN_MENU }, { phase: 'menu', locationId: 'menus' }],
        ['rider select', { ...RACING, gameState: 0x0a }, { phase: 'menu', locationId: 'menus' }],
    ])('reads %s', (_, raw, expected) => {
        expect(wr64State(raw, 0)).toMatchObject(expected);
    });

    it.each([
        ['the title', { ...RACING, gameState: C.GAME_STATE_TITLE_SCREEN }],
        ['the attract demo', { ...RACING, gameState: C.GAME_STATE_DEMO }],
        ['rider select', { ...RACING, gameState: 0x0a }],
    ])("leaves the rider out on %s, off a course (not tracked, not empty)", (_, raw) => {
        expect(wr64State(raw, 0)).not.toHaveProperty('inventory');
    });

    it('refuses an unknown rider on a course, a wrong read, and ignores it off one', () => {
        expect(() => wr64State({ ...RACING, rider: { ...RACING.rider, riderId: 4 } }, 0)).toThrow(/rider is 4, not one of the 4/);
        expect(wr64State({ ...RACING, gameState: C.GAME_STATE_TITLE_SCREEN, rider: { ...RACING.rider, riderId: 4 } }, 0)).not.toHaveProperty('inventory');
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

    it('names the rider for the AI only from an inventory that was read', () => {
        const racing = wr64State({ ...RACING, rider: { ...RACING.rider, riderId: C.RIDER_MJETER } }, 0);
        const facts = wr64Pack.describeState?.(racing) ?? [];
        expect(facts).toContain('riding as miles jeter');
        const { inventory: _, ...unread } = racing;
        expect(wr64Pack.describeState?.(unread)).toEqual(facts.filter(f => f !== 'riding as miles jeter'));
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

describe('Wave Race 64 riders on the map', () => {
    const ski = (slot: number, riderId: number, pos: [number, number, number], facing: [number, number]): Wr64Rider => ({
        slot,
        riderId,
        pos,
        facing,
    });
    const FOUR = [
        ski(0, C.RIDER_RHAYAMI, [100, 40, -200], [0, 1]),
        ski(1, C.RIDER_MJETER, [150, 41, -260], [1, 0]),
        ski(2, 1, [90, 39, -300], [0, -1]),
        ski(3, 2, [80, 38, -310], [-1, 0]),
    ];

    it.each([
        ['+z', [0, 1], 0],
        ['+x', [1, 0], 90],
        ['-z', [0, -1], 180],
        ['-x', [-1, 0], -90],
    ] as const)('heads %s as %f°', (_, facing, heading) => {
        const state = wr64State({ ...RACING, riders: [ski(0, 0, [1, 2, 3], [...facing])] }, 0);
        expect(state.position).toEqual({ x: 1, y: 2, z: 3, headingDeg: heading });
    });

    it('puts player 1 at slot 0 and the other riders as enemies, named', () => {
        const state = wr64State({ ...RACING, riders: FOUR }, 0);
        expect(state.position).toMatchObject({ x: 100, y: 40, z: -200 });
        expect(state.enemies?.map(e => [e.id, e.label])).toEqual([
            ['rider-1', 'Miles Jeter'],
            ['rider-2', 'Dave Mariner'],
            ['rider-3', 'Ayumi Stewart'],
        ]);
        expect(state.enemies?.[0]).toMatchObject({ x: 150, z: -260, headingDeg: 90 });
    });

    it("doesn't take another slot for player 1 when slot 0 couldn't be read", () => {
        const state = wr64State({ ...RACING, riders: FOUR.slice(1) }, 0);
        expect(state.position).toBeNull();
        expect(state.enemies).toHaveLength(3);
    });

    it('marks the other human in 2P VS', () => {
        const state = wr64State({ ...RACING, gameMode: C.GMODE_2P_VS, riders: FOUR.slice(0, 2) }, 0);
        expect(state.enemies?.map(e => e.label)).toEqual(['Miles Jeter (P2)']);
    });

    it('has no riders off the course, and none when they were not read', () => {
        expect(wr64State({ ...RACING, gameState: C.GAME_STATE_MAIN_MENU, riders: FOUR }, 0)).toMatchObject({ position: null });
        expect(wr64State({ ...RACING, gameState: C.GAME_STATE_MAIN_MENU, riders: FOUR }, 0)).not.toHaveProperty('enemies');
        expect(wr64State(RACING, 0)).toMatchObject({ position: null });
        expect(wr64State(RACING, 0)).not.toHaveProperty('enemies');
    });

    function racingConsole(riders: number) {
        const c = console64('NWRE.1');
        c.write(S.gGameState, 4, C.GAME_STATE_RACE);
        c.write(S.gGameModes, 4, C.GMODE_CHAMPIONSHIP);
        c.write(S.gCourseID, 4, SUNNY_BEACH);
        c.write(S.gCurrentPauseMenuOption, 2, NOT_PAUSED);
        c.write(S.D_801CE608 + O['Game_801CE608.lapCount'], 4, 3);
        c.write(S.gRiders, 4, riders);
        FOUR.forEach(r => {
            const base = S.D_80192690 + r.slot * SIZES.UnkStruct_80192690;
            r.pos.forEach((v, i) => c.writeFloat(base + O['UnkStruct_80192690.unk44'] + i * 4, v));
            c.writeFloat(base + O['UnkStruct_80192690.unk6C'], r.facing[0]);
            c.writeFloat(base + O['UnkStruct_80192690.unk74'], r.facing[1]);
            c.write(S.D_801C3C60 + r.slot * SIZES['struct UnkStruct_801C3C60'] + O['struct UnkStruct_801C3C60.unk0.currentRider'], 4, r.riderId);
        });
        return c;
    }

    it('reads each slot at its stride in the console', () => {
        const state = wr64Source.createSession(racingConsole(4).memory)?.poll();
        expect(state?.position).toMatchObject({ x: 100, y: 40, z: -200, headingDeg: 0 });
        expect(state?.enemies?.map(e => [e.label, e.x, e.z])).toEqual([
            ['Miles Jeter', 150, -260],
            ['Dave Mariner', 90, -300],
            ['Ayumi Stewart', 80, -310],
        ]);
    });

    it('reads only gRiders slots', () => {
        expect(wr64Source.createSession(racingConsole(1).memory)?.poll()?.enemies).toEqual([]);
    });

    it('reads no riders when gRiders is not a race of 1-4', () => {
        const state = wr64Source.createSession(racingConsole(0).memory)?.poll();
        expect(state?.position).toBeNull();
        expect(state).not.toHaveProperty('enemies');
    });
});
