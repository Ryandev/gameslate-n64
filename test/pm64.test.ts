import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { itemId, pm64Source, pm64State, type Pm64Player, type Pm64Raw } from '../plugin/paper-mario-64/source.js';
import { CONSTANTS as C, OFFSETS as O, SYMBOLS as S } from '../plugin/paper-mario-64/addresses.js';
import { pm64Pack } from '../plugin/paper-mario-64/pack.js';
import { PM64_ITEMS } from '../plugin/paper-mario-64/items.js';
import { PM64_STORY } from '../plugin/paper-mario-64/story.js';
import { console64 } from './console.js';

const PLAYER: Pm64Player = {
    hp: 7,
    maxHp: 10,
    fp: 3,
    maxFp: 5,
    bp: 3,
    level: 1,
    coins: 42,
    starPieces: 0,
    starPoints: 12,
    boots: 0,
    hammer: -1,
    maxStarPower: 0,
    starPower: 0,
    curPartner: C.PARTNER_GOOMBARIO,
    partners: [C.PARTNER_GOOMBARIO],
    items: [],
    keyItems: [],
    badges: [],
    equippedBadges: [],
};
const RAW: Pm64Raw = {
    step: S.state_step_world,
    demoState: 0,
    area: 0,
    map: 4,
    /* partway through the prologue */
    story: C.STORY_CH0_RETURNED_TO_TOAD_TOWN - 12,
    player: PLAYER,
    pos: [10, 0, -20],
    yawDeg: 90,
};

describe('Paper Mario', () => {
    it.each([
        ['the field', S.state_step_world, { phase: 'in_stage', variant: 'field', locationId: 'goomba-region' }],
        ['a battle', S.state_step_battle, { phase: 'in_stage', variant: 'battle' }],
        ['the pause menu', S.state_step_pause, { phase: 'paused', locationId: 'goomba-region' }],
        ['a map change', S.state_step_change_map, { phase: 'loading', locationId: 'menus' }],
        ['the file select', S.state_step_file_select, { phase: 'menu', locationId: 'menus', counters: {} }],
        ['the title', S.state_step_title_screen, { phase: 'title' }],
        ['the opening', S.state_step_intro, { phase: 'cutscene' }],
    ])('reads %s from the running mode', (_, step, expected) => {
        expect(pm64State({ ...RAW, step }, 0)).toMatchObject(expected);
    });

    /* the attract demo runs in the world and battle modes with its own story (state_demo.c) */
    it.each([
        ['world', S.state_step_world],
        ['battle', S.state_step_battle],
    ])('reads the title screen\'s demo in the %s mode as the title, with nothing of its play', (_, step) => {
        const demo = pm64State({ ...RAW, step, demoState: 1, story: 0, player: { ...PLAYER, equippedBadges: [0x80] } }, 0);
        expect(demo).toMatchObject({ phase: 'title', locationId: 'menus', inventory: [], counters: {}, flags: {} });
    });

    it("reports no state for a mode it doesn't know, rather than guess", () => {
        expect(pm64State({ ...RAW, step: 0x80000000 }, 0)).toBeNull();
    });

    it('counts HP, FP, coins and gear, and names the partner out', () => {
        const state = pm64State(RAW, 0);
        expect(state?.counters).toMatchObject({ hp: 7, maxHp: 10, fp: 3, coins: 42, boots: 0, hammer: -1 });
        expect(state?.equipped).toBe('partner_goombario');
        expect(state?.position).toMatchObject({ x: 10, z: -20, headingDeg: 90, roomId: 4 });
    });

    it('lists partners, items, key items and badges by their table ids', () => {
        /* 0x80 Fire Flower is in the decomp's item table at that index */
        const fire = itemId(0x80);
        const state = pm64State({ ...RAW, player: { ...PLAYER, items: [0x80], equippedBadges: [] } }, 0);
        expect(fire).toMatch(/^item_/);
        expect(state?.inventory).toEqual(['partner_goombario', fire]);
        expect(itemId(0)).toBeUndefined();
        expect(itemId(99999)).toBeUndefined();
    });

    it('adds up the BP the equipped badges cost', () => {
        /* Power Jump (1 BP) and Multibounce (1 BP) */
        const ids = ['PowerJump', 'Multibounce'].map(n => PM64_ITEMS.findIndex(i => i[0] === n));
        const state = pm64State({ ...RAW, player: { ...PLAYER, equippedBadges: ids } }, 0);
        expect(state?.counters).toMatchObject({ bpUsed: 2 });
        expect(state?.flags).toMatchObject({ wearing_item_PowerJump: true });
    });

    it('counts how far through each chapter the story is, without naming steps', () => {
        const prologue = PM64_STORY[0] ?? [];
        const story = prologue[4] ?? 0;
        const counters = pm64State({ ...RAW, story }, 0)?.counters ?? {};
        expect(counters).toMatchObject({ chapter0: 5, chapter1: 0 });
        const done = pm64State({ ...RAW, story: C.STORY_EPILOGUE }, 0)?.counters ?? {};
        expect(done.chapter0).toBe(prologue.length);
        expect(done.chapter8).toBe(PM64_STORY[8]?.length);
    });

    it.each([
        ['before the prologue ends', C.STORY_CH0_RETURNED_TO_TOAD_TOWN - 1, 'unmet', 'unmet'],
        ['as the prologue ends', C.STORY_CH0_RETURNED_TO_TOAD_TOWN, 'met', 'unmet'],
        ['after chapter 1', C.STORY_CH1_STAR_SPIRIT_RESCUED, 'met', 'met'],
    ])('marks the story done %s', (_, story, prologue, chapter1) => {
        const state = pm64State({ ...RAW, story }, 0);
        const missions = pm64Pack.catalogue.missions;
        const done = (id: string) => {
            const m = missions.find(x => x.id === id);
            return m && state ? evaluate(m.done, state) : 'missing';
        };
        expect([done('prologue'), done('chapter-1')]).toEqual([prologue, chapter1]);
    });

    it('reads the console at the decomp\'s addresses', () => {
        const c = console64('NMQE.0');
        c.write(S.gMainGameMode + O['GameMode.step'], 4, S.state_step_world);
        c.write(S.gGameStatus + O['GameStatus.areaID'], 2, 1);
        c.write(S.gPlayerData + O['PlayerData.curHP'], 1, 9);
        c.write(S.gPlayerData + O['PlayerData.coins'], 2, 123);
        c.write(S.gPlayerData + O['PlayerData.partners'] + 8 * C.PARTNER_KOOPER, 1, 1);
        c.write(S.gCurrentSaveFile + O['SaveData.globalBytes'], 1, C.STORY_CH1_STAR_SPIRIT_RESCUED);
        expect(pm64Source.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'in_stage',
            locationId: 'toad-town',
            inventory: ['partner_kooper'],
            counters: { hp: 9, coins: 123, story: C.STORY_CH1_STAR_SPIRIT_RESCUED },
        });
    });

    it('treats kmr_21..kmr_24, kmr_30, end and gv overlays as cutscene/menu (even when paused), and nulls battle position', () => {
        expect(pm64Source.capabilities).toContain('map_2d');
        /* btl_save_world_cameras overwrites gPlayerStatus.pos with (0, -1000, 0) during battle */
        expect(pm64State({ ...RAW, step: S.state_step_battle, pos: [0, -1000, 0] }, 0)).toMatchObject({
            phase: 'in_stage',
            variant: 'battle',
            position: null,
        });
        expect(pm64State({ ...RAW, area: 0, map: 13 }, 0)).toMatchObject({
            phase: 'cutscene',
            locationId: 'menus',
            position: null,
        });
        expect(pm64State({ ...RAW, step: S.state_step_pause, area: 0, map: 15 }, 0)).toMatchObject({
            phase: 'menu',
            locationId: 'menus',
            position: null,
        });
        expect(pm64State({ ...RAW, area: 0, map: 16 }, 0)).toMatchObject({
            phase: 'cutscene',
            locationId: 'menus',
            position: null,
        });
        expect(pm64State({ ...RAW, area: 24, map: 0 }, 0)).toMatchObject({
            phase: 'cutscene',
            locationId: 'menus',
            position: null,
        });
        expect(pm64State({ ...RAW, area: 26, map: 0 }, 0)).toMatchObject({
            phase: 'cutscene',
            locationId: 'menus',
            position: null,
        });
    });
});
