import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { courseId, fzxSource, fzxState, machineId, type FzxRaw } from '../plugin/f-zero-x.js';
import { CONSTANTS as C, OFFSETS as O, SYMBOLS as S } from '../plugin/fzx-addresses.js';
import { fzxPack } from '../plugin/fzx-pack.js';
import { console64 } from './console.js';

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
    },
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
        ['an attract race', { ...RACING, titleDemo: 1, difficulty: C.MASTER }, { phase: 'title', locationId: 'menus', inventory: [] }],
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

    /* lap is 0 before the line is first crossed and gTotalLapCount + 1 at the finish (racer.c) */
    it.each([
        [0, 1],
        [3, 3],
        [4, 3],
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

    it('lists the pilot and machine while racing, and nothing in the menus', () => {
        expect(fzxState(racer({ character: C.BLOOD_FALCON }), 0).inventory).toEqual([
            'pilot_blood_falcon',
            'machine_blood_falcon',
        ]);
        expect(fzxState({ ...RACING, gameMode: 8 }, 0).inventory).toEqual([]);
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
        expect(fzxSource.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'in_stage',
            locationId: 'fire-field',
            variant: 'grand_prix',
            difficulty: 'master',
            inventory: ['pilot_jody_summer', 'machine_jody_summer'],
            counters: { place: 3, lap: 2, energy: 43, maxEnergy: 100, raceTime: 95.5, cleared_king: 2 },
        });
    });
});
