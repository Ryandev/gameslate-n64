import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { ADDRESSES as A, kirby64Source, kirby64State, levelId, STAGES, STATE, type Kirby64Raw } from '../plugin/kirby-64/source.js';
import { ABILITY_BY_ID, comboId, K64_ABILITIES } from '../plugin/kirby-64/abilities.js';
import { kirby64Pack } from '../plugin/kirby-64/pack.js';
import { console64 } from './console.js';

/* live, 2026-11-30: a new file in Pop Star 1, the HUD showing 02 lives and six health bars */
const RAW: Kirby64Raw = {
    state: STATE.LEVEL,
    world: 0,
    level: 0,
    lives: 3,
    hp: 6,
    stars: 0,
    percent: 0,
    shards: Array.from({ length: 24 }, () => 0),
};

const withShards = (entries: Record<number, number>) =>
    RAW.shards.map((byte, i) => entries[i] ?? byte);

describe('Kirby 64', () => {
    it.each([
        ['a level', RAW, { phase: 'in_stage', locationId: 'pop-star-1' }],
        ['a boss', { ...RAW, world: 1, level: 4 }, { phase: 'in_stage', locationId: 'rock-star-boss' }],
        ['Dark Star', { ...RAW, world: 6, level: 0 }, { phase: 'in_stage', locationId: 'dark-star' }],
        ['the boss rush', { ...RAW, state: STATE.BOSS_RUSH, world: 2, level: 4 }, { phase: 'in_stage', locationId: 'aqua-star-boss' }],
        /* live: boot runs states 2 and 3, then a demo at 4 that sets lives and health */
        ['the title', { ...RAW, state: 3 }, { phase: 'title', locationId: 'menus', counters: {} }],
        ['an attract demo', { ...RAW, state: 4 }, { phase: 'title', locationId: 'menus', counters: {} }],
        ['the file select', { ...RAW, state: STATE.FILE_SELECT }, { phase: 'menu', locationId: 'menus', counters: {} }],
        ['the world map', { ...RAW, state: STATE.WORLD_MAP }, { phase: 'menu', locationId: 'menus' }],
        ['the level select', { ...RAW, state: STATE.LEVEL_SELECT }, { phase: 'menu' }],
        ['the first lessons', { ...RAW, state: STATE.INSTRUCTIONS }, { phase: 'cutscene' }],
        ['game over', { ...RAW, state: STATE.GAME_OVER_B }, { phase: 'menu' }],
        ['an ending', { ...RAW, state: STATE.ENDING_A }, { phase: 'cutscene' }],
        /* review 2026-11-30: 22-32 are overlay screens (options, theater, the boss rush's end), not loads */
        ['an overlay menu', { ...RAW, state: 26 }, { phase: 'menu', locationId: 'menus' }],
        ['an options screen from the file select', { ...RAW, state: 22 }, { phase: 'menu', counters: {} }],
        ['a state nothing sets', { ...RAW, state: 13 }, { phase: 'loading' }],
    ])('reads %s', (_, raw, expected) => {
        expect(kirby64State(raw, 0)).toMatchObject(expected);
    });

    it('shows lives as the HUD does, one less than the variable', () => {
        expect(kirby64State(RAW, 0).counters).toMatchObject({ lives: 2, hp: 6, stars: 0 });
    });

    it('counts shards per stage, world and in all, from world * 4 + stage', () => {
        /* Pop Star 1 all three, Pop Star 3 one; Rock Star 4 (slot 4 + 3) two */
        const state = kirby64State({ ...RAW, shards: withShards({ 0: 0b111, 2: 0b010, 7: 0b101 }) }, 0);
        expect(state.counters).toMatchObject({
            'shards_pop-star-1': 3,
            'shards_pop-star-2': 0,
            'shards_pop-star-3': 1,
            'shards_pop-star': 4,
            'shards_rock-star-4': 2,
            'shards_rock-star': 2,
            shards: 6,
        });
    });

    it('ignores the unused fourth slot of a three-stage world and bits above the three shards', () => {
        const state = kirby64State({ ...RAW, shards: withShards({ 3: 0b111, 4: 0b11111000 }) }, 0);
        expect(state.counters).toMatchObject({ 'shards_pop-star': 0, 'shards_rock-star-1': 0, shards: 0 });
    });

    /* review 2026-11-30: the chip and the summary were written for shard stages only */
    it('asks about shards only in a stage that has them, and names bosses', () => {
        const chip = kirby64Pack.catalogue.chips.find(c => c.id === 'shards-here');
        const boss = kirby64State({ ...RAW, world: 1, level: 4 }, 0);
        expect(chip && evaluate(chip.when ?? { all: [] }, boss)).not.toBe('met');
        expect(chip && evaluate(chip.when ?? { all: [] }, kirby64State(RAW, 0))).toBe('met');
        expect(kirby64Pack.describeState?.(boss)[0]).toMatch(/^in Rock Star boss:/);
        expect(kirby64Pack.describeState?.(kirby64State({ ...RAW, world: 6 }, 0))[0]).toMatch(/^in Dark Star:/);
    });

    it('has 22 shard stages, 66 shards, as saveCollectedAllShards counts', () => {
        expect(STAGES).toHaveLength(22);
        expect(levelId(0, 3)).toBe('pop-star-boss');
        expect(levelId(0, 4)).toBeNull();
        expect(levelId(7, 0)).toBeNull();
    });

    it("reads the console at the decomp's addresses", () => {
        const c = console64('NK4E.0');
        c.write(A.gGameState, 4, STATE.LEVEL);
        c.write(A.currentWorld, 4, 3);
        c.write(A.currentLevel, 4, 1);
        c.write(A.gKirbyLives, 4, 5);
        c.writeFloat(A.gKirbyHp, 4.5);
        c.write(A.gKirbyAbility, 4, 14); // Burning + Cutter = Flaming Sword
        c.write(A.gKirbyStars, 4, 12);
        c.write(A.savePercentComplete, 4, 40);
        c.write(A.shards + 12, 1, 0b011);
        const state = kirby64Source.createSession(c.memory)?.poll();
        expect(state).toMatchObject({
            phase: 'in_stage',
            locationId: 'neo-star-2',
            inventory: ['ability_burning-cutter'],
            counters: { lives: 4, hp: 4.5, stars: 12, ability: 14, percent: 40, 'shards_neo-star-1': 2, shards: 2 },
        });
        expect(kirby64Pack.describeState?.(state!)[0]).toContain('Flaming Sword (Burning + Cutter)');
    });
});

describe('Kirby 64 copy abilities', () => {
    /* D_80126EF8 rows 1..7, columns 0..7, as dumped from the US ROM at 0xAF968 (rows 0x90 apart) */
    const MATRIX = [
        [1, 8, 9, 10, 11, 12, 13, 14],
        [2, 9, 15, 16, 17, 18, 19, 20],
        [3, 10, 16, 21, 22, 23, 24, 25],
        [4, 11, 17, 22, 26, 27, 28, 29],
        [5, 12, 18, 23, 27, 30, 31, 32],
        [6, 13, 19, 24, 28, 31, 33, 34],
        [7, 14, 20, 25, 29, 32, 34, 35],
    ];

    it("numbers every combo as the ROM's combo matrix does", () => {
        MATRIX.forEach((row, i) => row.slice(1).forEach((id, j) => expect(comboId(i + 1, j + 1)).toBe(id)));
    });

    it('names all 35 abilities once, in the base order seen on screen in the TAS', () => {
        expect(K64_ABILITIES.map(a => a.id)).toEqual(Array.from({ length: 35 }, (_, i) => i + 1));
        /* the HUD's ability box after each pickup (TASVideos 7288M) */
        expect(ABILITY_BY_ID.get(1)?.name).toBe('Burning');
        expect(ABILITY_BY_ID.get(3)?.name).toBe('Ice');
        expect(ABILITY_BY_ID.get(16)?.recipe).toBe('Stone + Ice');
        expect(ABILITY_BY_ID.get(35)?.recipe).toBe('Cutter + Cutter');
    });
});
