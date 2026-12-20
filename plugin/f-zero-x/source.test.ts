import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { courseId, fzxSource, fzxState, headingOf, machineId, type FzxRaw, type FzxRival } from './source.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { fzxPack } from './pack.js';
import { console64 } from '../fake-console.js';

/* gGameMode carries the microcode in its high bits (fzx_game.h GAMEMODE_F3DFLX) */
const FLX = 0x8000;

const RACING: FzxRaw = {
    gameMode: C.GAMEMODE_GP_RACE,
    changeState: C.GAMEMODE_UPDATE,
    titleDemo: C.TITLE_DEMO_INACTIVE,
    paused: 0,
    difficulty: 1,
    totalLaps: 3,
    course: 0,
    cupsCleared: [0, 0, 0, 0],
    racer: {
        stateFlags: 0,
        energy: 87.6,
        maxEnergy: 100,
        raceTimeMs: 61_234,
        lap: 2,
        position: 5,
        character: 0,
        customType: 0,
        pos: [1970, 12, -1830],
        forward: [0, 0, -1],
    },
    players: 1,
    rivals: [],
};
const racer = (r: Partial<FzxRaw['racer']>): FzxRaw => ({ ...RACING, racer: { ...RACING.racer, ...r } });

describe('F-Zero X', () => {
    it.each([
        ['a Grand Prix race', RACING, { phase: 'in_stage', locationId: 'mute-city', variant: 'grand_prix', difficulty: 'standard' }],
        ['Practice', { ...RACING, gameMode: C.GAMEMODE_PRACTICE, course: 23 }, { locationId: 'big-hand', variant: 'practice' }],
        ['Time Attack', { ...RACING, gameMode: C.GAMEMODE_TIME_ATTACK }, { variant: 'time_attack' }],
        ['Death Race', { ...RACING, gameMode: C.GAMEMODE_DEATH_RACE, course: C.COURSE_DEATH_RACE }, { locationId: 'death-race', variant: 'death_race' }],
        ['3-player VS', { ...RACING, gameMode: C.GAMEMODE_VS_3P }, { variant: 'vs' }],
        ['an X Cup race', { ...RACING, course: C.COURSE_X_1 + 2 }, { locationId: 'x-cup-3' }],
        ['the pause menu', { ...RACING, paused: 1 }, { phase: 'paused', locationId: 'mute-city' }],
        ['the results after finishing', racer({ stateFlags: C.RACER_STATE_FINISHED }), { phase: 'menu', locationId: 'mute-city', flags: { finished: true, retired: false } }],
        ['retiring with no energy', racer({ stateFlags: C.RACER_STATE_RETIRED }), { phase: 'menu', flags: { finished: false, retired: true } }],
        ['the title (with its microcode bits)', { ...RACING, gameMode: C.GAMEMODE_TITLE | FLX }, { phase: 'title', locationId: 'menus', counters: { cleared_jack: 0 } }],
        ['a menu (machine select)', { ...RACING, gameMode: 8 | FLX }, { phase: 'menu', locationId: 'menus' }],
        ['the cup ending', { ...RACING, gameMode: C.GAMEMODE_GP_END_CS }, { phase: 'cutscene', locationId: 'menus' }],
        ['the credits', { ...RACING, gameMode: C.GAMEMODE_SKIPPABLE_CREDITS | FLX }, { phase: 'cutscene' }],
        ['a mode change', { ...RACING, changeState: 2 }, { phase: 'loading', locationId: 'menus' }],
        ['boot (gGameMode -1)', { ...RACING, gameMode: -1 }, { phase: 'loading' }],
        /* the attract races run in the race modes with gTitleDemoState set (game.c) */
        ['an attract race', { ...RACING, titleDemo: 1, difficulty: C.MASTER }, { phase: 'title', locationId: 'menus' }],
    ])('reads %s', (_, raw, expected) => {
        expect(fzxState(raw, 0)).toMatchObject(expected);
    });

    it('counts place, lap, energy and race time while racing', () => {
        expect(fzxState(RACING, 0).counters).toMatchObject({
            place: 5,
            lap: 2,
            laps: 3,
            energy: 88,
            maxEnergy: 100,
            raceTime: 61.234,
        });
    });

    /* lap is 0 before the line is first crossed and gTotalLapCount + 1 at the finish (racer.c);
     * anything else, a hacked save's 7 or -2 too, is shown as the game holds it */
    it.each([
        [0, 1],
        [3, 3],
        [4, 3],
        [7, 7],
        [-2, -2],
    ])('shows lap %i as %i', (lap, shown) => {
        expect(fzxState(racer({ lap }), 0).counters).toMatchObject({ lap: shown });
    });

    it('leaves laps out of Death Race, whose lap count wraps', () => {
        const counters = fzxState({ ...RACING, gameMode: C.GAMEMODE_DEATH_RACE }, 0).counters;
        expect(counters).not.toHaveProperty('lap');
        expect(counters).toHaveProperty('energy');
    });

    it('gives the class only in the Grand Prix', () => {
        expect(fzxState({ ...RACING, gameMode: C.GAMEMODE_TIME_ATTACK }, 0)).not.toHaveProperty('difficulty');
    });

    it('HACKED-02: shows a character past the pilots in a race raw (a hacked save), and ignores it in the menus', () => {
        const state = fzxState(racer({ character: 30 }), 0);
        expect(state).not.toBeNull();
        expect(state.inventory).toEqual(['pilot-30']);
        expect(fzxPack.describeState?.(state)).toContain('piloting as pilot #30');
        expect(state.counters).toMatchObject({ place: 5, lap: 2 });
        expect(state.position).not.toBeNull();
        expect(fzxState({ ...RACING, gameMode: 8, racer: { ...RACING.racer, character: 30 } }, 0)).not.toHaveProperty('inventory');
    });

    it('names the pilot for the AI only from an inventory that was read', () => {
        const racing = fzxState(racer({ character: C.BLOOD_FALCON }), 0);
        const facts = fzxPack.describeState?.(racing) ?? [];
        expect(facts).toContain('piloting as blood falcon');
        const { inventory: _, ...unread } = racing;
        expect(fzxPack.describeState?.(unread)).toEqual(facts.filter(f => f !== 'piloting as blood falcon'));
    });

    it('lists the pilot and machine while racing, and nothing in the menus', () => {
        expect(fzxState(racer({ character: C.BLOOD_FALCON }), 0).inventory).toEqual([
            'pilot_blood_falcon',
            'machine_blood_falcon',
        ]);
        /* the menus don't read the racer: left out (not tracked), not empty */
        expect(fzxState({ ...RACING, gameMode: 8 }, 0)).not.toHaveProperty('inventory');
        /* nor an attract race's racer, which isn't the player's */
        expect(fzxState({ ...RACING, titleDemo: 1 }, 0)).not.toHaveProperty('inventory');
    });

    it.each([
        [0, 0, 'captain_falcon'],
        [0, 1, 'captain_falcon'],
        [0, C.CUSTOM_MACHINE_SUPER_FALCON, 'super_falcon'],
        [3, C.CUSTOM_MACHINE_SUPER_STINGRAY, 'super_stingray'],
        [4, C.CUSTOM_MACHINE_SUPER_CAT, 'super_cat'],
    ])('names character %i with custom type %i as machine %s', (character, customType, id) => {
        expect(machineId(character, customType)).toBe(id);
    });

    it.each([
        [0, 'mute-city'],
        [9, 'mute-city-2'],
        [C.COURSE_EDIT_1, 'edit-course-1'],
        [C.COURSE_X_6, 'x-cup-6'],
        [C.COURSE_DEATH_RACE, 'death-race'],
        [40, 'course-40'],
    ])('names course %i %s', (course, id) => {
        expect(courseId(course)).toBe(id);
    });

    it('ticks each cup by the hardest class won', () => {
        /* Jack none, Queen Novice, King Expert, Joker Master */
        const state = fzxState({ ...RACING, cupsCleared: [0, 1, 3, 4] }, 0);
        const mission = (id: string) => fzxPack.catalogue.missions.find(m => m.id === id);
        const steps = (id: string) => mission(id)?.steps?.map(s => evaluate(s.done, state) === 'met');
        expect(steps('gp_jack')).toEqual([false, false, false, false]);
        expect(steps('gp_queen')).toEqual([true, false, false, false]);
        expect(steps('gp_king')).toEqual([true, true, true, false]);
        const joker = mission('gp_joker');
        expect(joker && evaluate(joker.done, state)).toBe('met');
        const king = mission('gp_king');
        expect(king && evaluate(king.done, state)).toBe('unmet');
    });

    it('places player 1 at its world position, facing along trueBasis.x', () => {
        expect(fzxState(racer({ pos: [100, 20, -300], forward: [1, 0, 0] }), 0).position).toEqual({
            x: 100,
            y: 20,
            z: -300,
            headingDeg: 90,
        });
    });

    /* the map draws x right and z down, and turns the arrow clockwise from up */
    it.each([
        [[0, 0, -1], 0],
        [[1, 0, 0], 90],
        [[0, 0, 1], 180],
        [[-1, 0, 0], -90],
        [[0.6, 0.6, -0.6], 45],
    ] as const)('faces %j at %i°', (forward, deg) => {
        expect(headingOf([...forward])).toBeCloseTo(deg);
    });

    const rival = (r: Partial<FzxRival>): FzxRival => ({
        slot: 1,
        character: 1,
        stateFlags: 0,
        pos: [10, 0, 20],
        forward: [0, 0, -1],
        ...r,
    });

    it('shows the other machines by pilot, a person in VS as (P2), and leaves out the ones out of the race', () => {
        const state = fzxState(
            {
                ...RACING,
                players: 2,
                rivals: [
                    rival({ slot: 1, character: 4 }),
                    rival({ slot: 2, character: 1, forward: [1, 0, 0] }),
                    rival({ slot: 3, stateFlags: C.RACER_STATE_CRASHED }),
                    rival({ slot: 4, stateFlags: C.RACER_STATE_RETIRED }),
                ],
            },
            0,
        );
        expect(state.enemies).toEqual([
            { id: 'racer-1', label: 'Jody Summer (P2)', x: 10, y: 0, z: 20, headingDeg: 0 },
            { id: 'racer-2', label: 'Dr. Stewart', x: 10, y: 0, z: 20, headingDeg: 90 },
        ]);
    });

    it('HACKED-02: holds a class past the four raw, named by number, and a rival past the pilots by number', () => {
        const state = fzxState({ ...RACING, difficulty: 4, rivals: [rival({ slot: 1, character: 30 })] }, 0);
        expect(state).toMatchObject({ phase: 'in_stage', locationId: 'mute-city', variant: 'grand_prix', difficulty: 'class-4' });
        expect(state.enemies?.map(e => e.label)).toEqual(['pilot #30']);
        expect(fzxPack.describeState?.(state)?.[0]).toBe('racing mute-city (grand_prix, class #4)');
    });

    it('has no position or machines outside a race', () => {
        const state = fzxState({ ...RACING, gameMode: 8, rivals: [rival({})] }, 0);
        expect(state.position).toBeNull();
        expect(state).not.toHaveProperty('enemies');
        /* the attract races run in the race modes: not the player's race */
        expect(fzxState({ ...RACING, titleDemo: 1 }, 0).position).toBeNull();
    });

    it("reads the console at the decomp's addresses", () => {
        const c = console64('CFZE.0');
        const p1 = S.gRacers;
        c.write(S.gGameMode, 4, C.GAMEMODE_GP_RACE);
        c.write(S.gDifficulty, 4, C.MASTER);
        c.write(S.gTotalLapCount, 4, 3);
        c.write(S.gCourseIndex, 4, 12);
        c.write(S.gCupNumDifficultiesCleared + 2, 1, 2);
        c.write(p1 + O['Racer.position'], 4, 3);
        c.write(p1 + O['Racer.lap'], 2, 2);
        c.writeFloat(p1 + O['Racer.energy'], 42.5);
        c.writeFloat(p1 + O['Racer.maxEnergy'], 100);
        c.write(p1 + O['Racer.raceTime'], 4, 95_500);
        c.write(p1 + O['Racer.character'], 1, 4);
        const vec = (address: number, v: readonly number[]) => v.forEach((n, i) => c.writeFloat(address + i * 4, n));
        vec(p1 + O['Racer.segmentPositionInfo.pos'], [-5105, 40, 4205]);
        vec(p1 + O['Racer.trueBasis.x'], [0, 0, 1]);
        c.write(S.gNumPlayers, 4, 1);
        /* three machines race: gRacers[1] and [2] are rivals, [3] is left over from another race */
        c.write(S.gTotalRacers, 4, 3);
        const racerAt = (slot: number) => S.gRacers + slot * SIZES.Racer;
        for (const slot of [1, 2, 3]) {
            c.write(racerAt(slot) + O['Racer.character'], 1, slot + 10);
            vec(racerAt(slot) + O['Racer.segmentPositionInfo.pos'], [slot * 100, 0, 0]);
            vec(racerAt(slot) + O['Racer.trueBasis.x'], [-1, 0, 0]);
        }
        expect(fzxSource.createSession(c.memory)?.poll()).toMatchObject({
            position: { x: -5105, y: 40, z: 4205, headingDeg: 180 },
            enemies: [
                { id: 'racer-1', label: 'Roger Buster', x: 100, z: 0, headingDeg: -90 },
                { id: 'racer-2', label: 'James McCloud', x: 200, z: 0, headingDeg: -90 },
            ],
            phase: 'in_stage',
            locationId: 'fire-field',
            variant: 'grand_prix',
            difficulty: 'master',
            inventory: ['pilot_jody_summer', 'machine_jody_summer'],
            counters: { place: 3, lap: 2, energy: 43, maxEnergy: 100, raceTime: 95.5, cleared_king: 2 },
        });
    });

    it("reads each course's Time Attack record from gCourseInfos once the save has loaded", () => {
        const c = console64('CFZE.0');
        c.write(S.gGameMode, 4, C.GAMEMODE_TITLE);
        const poll = () => fzxSource.createSession(c.memory)?.poll();
        /* the bss before Save_Load: no records yet */
        expect(poll()?.counters).not.toHaveProperty('records_set');
        const course = (i: number) => S.gCourseInfos + i * SIZES.CourseInfo;
        for (let i = 0; i < 24; i++) {
            for (let k = 0; k < 5; k++) c.write(course(i) + O['CourseInfo.timeRecord'] + k * 4, 4, C.MAX_TIMER);
            c.write(course(i) + O['CourseInfo.bestTime'], 4, C.MAX_TIMER);
        }
        /* Big Blue (4): a record of 1'02"345 and a best lap of 20"500 */
        c.write(course(4) + O['CourseInfo.timeRecord'], 4, 62_345);
        c.write(course(4) + O['CourseInfo.bestTime'], 4, 20_500);
        const counters = poll()?.counters;
        expect(counters).toMatchObject({ records_set: 1, 'record_big-blue': 62_345, 'best_lap_big-blue': 20_500 });
        expect(counters).not.toHaveProperty('record_silence');
    });

    it('reads no records while Save_Load is part way through copying them', () => {
        const c = console64('CFZE.0');
        c.write(S.gGameMode, 4, C.GAMEMODE_TITLE);
        for (let i = 0; i < 12; i++) {
            c.write(S.gCourseInfos + i * SIZES.CourseInfo + O['CourseInfo.timeRecord'], 4, C.MAX_TIMER);
            c.write(S.gCourseInfos + i * SIZES.CourseInfo + O['CourseInfo.bestTime'], 4, C.MAX_TIMER);
        }
        const state = fzxSource.createSession(c.memory)?.poll();
        expect(state?.phase).toBe('title');
        expect(state?.counters).not.toHaveProperty('records_set');
    });
});
