import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { itemId, pm64Source, pm64State, type Pm64Player, type Pm64Raw } from './source.js';
import { CONSTANTS as C, OFFSETS as O, SYMBOLS as S } from './addresses.js';
import { pm64Pack } from './pack.js';
import { PM64_ITEMS } from './items.js';
import { PM64_STORY } from './story.js';
import { console64 } from '../fake-console.js';
import { GAME_FLAGS_SET } from './pin-categories.js';
import { itemPins } from './pins.js';
import { STAR_PIECE } from './placements.js';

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
    gameFlags: new Array<number>(0x100).fill(0),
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

    it("counts the Star Spirits freed from the save's maxStarPower, not the Star Power held or the level", () => {
        const player = { ...PLAYER, maxStarPower: 3, starPower: 0x100, level: 5 };
        expect(pm64State({ ...RAW, player }, 0)?.counters?.starSpirits).toBe(3);
    });

    /* the attract demo runs in the world and battle modes with its own story (state_demo.c) */
    it.each([
        ['world', S.state_step_world],
        ['battle', S.state_step_battle],
    ])('reads the title screen\'s demo in the %s mode as the title, with nothing of its play', (_, step) => {
        const demo = pm64State({ ...RAW, step, demoState: 1, story: 0, player: { ...PLAYER, equippedBadges: [0x80] } }, 0);
        expect(demo).toMatchObject({ phase: 'title', locationId: 'menus', counters: {}, flags: {} });
        /* the items too: left out (not tracked), so `has` reads unknown rather than "not held" */
        expect(demo).not.toHaveProperty('inventory');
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

    it.each([
        ['nothing earned', 1, 0, { expToNext: 100, expStep: 100 }],
        ['part of a level', 4, 60, { expToNext: 40, expStep: 100 }],
        ['one short of the top', 26, 99, { expToNext: 1, expStep: 100 }],
    ])('PMLEVEL-01: tells what the next level needs, with %s', (_, level, starPoints, expected) => {
        expect(pm64State({ ...RAW, player: { ...PLAYER, level, starPoints } }, 0)?.counters).toMatchObject({ level, starPoints, ...expected });
    });

    it('PMLEVEL-01: says nothing at a full 100 points, and the top at level 27', () => {
        const due = pm64State({ ...RAW, player: { ...PLAYER, level: 4, starPoints: 100 } }, 0)?.counters;
        expect(due?.starPoints).toBe(100);
        expect(due).not.toHaveProperty('expToNext');
        expect(due).not.toHaveProperty('expStep');
        const top = pm64State({ ...RAW, player: { ...PLAYER, level: 27, starPoints: 0 } }, 0)?.counters;
        expect(top?.expToNext).toBe(0);
        expect(top).not.toHaveProperty('expStep');
        expect(pm64Pack.catalogue.levelProgress).toEqual({ toNext: 'expToNext', step: 'expStep', level: 'level' });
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

    it("streams the save's game flags as set_global_flag writes them, so an item pin reads collected", () => {
        const c = console64('NMQE.0');
        c.write(S.gMainGameMode + O['GameMode.step'], 4, S.state_step_world);
        /* set_global_flag(598): globalFlags[598 / 32] |= 1 << (598 % 32) */
        c.write(S.gCurrentSaveFile + O['SaveData.globalFlags'] + Math.floor(598 / 32) * 4, 4, 1 << 598 % 32);
        const state = pm64Source.createSession(c.memory)?.poll();
        if (!state) throw new Error('no state');
        const [pin] = itemPins([{ holder: 'panel', item: STAR_PIECE, x: 0, y: 0, z: 0, flag: 598 }]);
        const [other] = itemPins([{ holder: 'panel', item: STAR_PIECE, x: 0, y: 0, z: 0, flag: 599 }]);
        if (!pin?.collectedBy || !other?.collectedBy) throw new Error('no condition');
        expect(state.flagSets?.[GAME_FLAGS_SET]).toHaveLength(0x100);
        expect(evaluate(pin.collectedBy, state)).toBe('met');
        expect(evaluate(other.collectedBy, state)).toBe('unmet');
    });

    it("leaves the game flags out at the menus and in the attract demo, so item pins read unknown there", () => {
        expect(pm64State({ ...RAW, step: S.state_step_file_select }, 0)).not.toHaveProperty('flagSets');
        expect(pm64State({ ...RAW, demoState: 1 }, 0)).not.toHaveProperty('flagSets');
        expect(pm64State(RAW, 0)?.flagSets?.[GAME_FLAGS_SET]).toEqual(RAW.gameFlags);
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

    it('reads live field NPCs and hostile overworld enemies from gWorldNpcList + gCurrentEncounter', () => {
        const c = console64('NMQE.0');
        c.write(S.gMainGameMode + O['GameMode.step'], 4, S.state_step_world);
        c.write(S.gGameStatus + O['GameStatus.context'], 1, C.CONTEXT_WORLD);
        c.write(S.gGameStatus + O['GameStatus.areaID'], 2, 0);
        c.write(S.gGameStatus + O['GameStatus.mapID'], 2, 4);
        c.writeFloat(S.gPlayerStatus + O['PlayerStatus.pos'], 12);
        c.writeFloat(S.gPlayerStatus + O['PlayerStatus.pos'] + 4, 0);
        c.writeFloat(S.gPlayerStatus + O['PlayerStatus.pos'] + 8, -34);
        c.writeFloat(S.gPlayerStatus + O['PlayerStatus.curYaw'], 90);

        /* Encounter 0: enemy 0 (npcID 1, hostile Goomba) + enemy 1 (npcID 2, ENEMY_FLAG_PASSIVE villager) */
        const encAddr = 0x80200000;
        const enemyHostile = 0x80200100;
        const enemyPassive = 0x80200200;
        c.write(S.gCurrentEncounter + O['EncounterStatus.curAreaIndex'], 1, 0);
        c.write(S.gCurrentEncounter + O['EncounterStatus.curMapIndex'], 1, 4);
        c.write(S.gCurrentEncounter + O['EncounterStatus.numEncounters'], 1, 1);
        c.write(S.gCurrentEncounter + O['EncounterStatus.encounterList'], 4, encAddr);
        c.write(encAddr + O['Encounter.count'], 4, 2);
        c.write(encAddr + O['Encounter.enemy'], 4, enemyHostile);
        c.write(encAddr + O['Encounter.enemy'] + 4, 4, enemyPassive);
        c.write(enemyHostile + O['Enemy.flags'], 4, 0);
        c.write(enemyHostile + O['Enemy.npcID'], 2, 1);
        c.write(enemyPassive + O['Enemy.flags'], 4, C.ENEMY_FLAG_PASSIVE);
        c.write(enemyPassive + O['Enemy.npcID'], 2, 2);

        /* gWorldNpcList[0]: hostile NPC (npcID 1, sprite 0x26 = Goomba), [1]: passive villager (npcID 2, exterior shroud NPC_FLAG_HIDING=0x20 still visible when hideAlpha=255), [2]: disposed y=-1000, [3]: unspawned ambush NPC_FLAG_INACTIVE */
        const npc0 = 0x80201000;
        const npc1 = 0x80201400;
        const npcDisposed = 0x80201800;
        const npcInactive = 0x80201c00;
        c.write(S.gWorldNpcList, 4, npc0);
        c.write(S.gWorldNpcList + 4, 4, npc1);
        c.write(S.gWorldNpcList + 8, 4, npcDisposed);
        c.write(S.gWorldNpcList + 12, 4, npcInactive);

        for (const [base, id, spr, x, y, z, yaw, extraFlags] of [
            [npc0, 1, 0x26, 80, 0, -40, 270, 0],
            [npc1, 2, 0x83, -30, 10, 25, 180, 0x20],
            [npcDisposed, 3, 0x26, 0, -1000, 0, 0, 0],
            [npcInactive, 1, 0x26, 40, 0, -10, 0, C.NPC_FLAG_INACTIVE],
        ] as const) {
            c.write(base + O['Npc.flags'], 4, C.NPC_FLAG_ENABLED | extraFlags);
            c.write(base + O['Npc.curAnim'], 4, spr << 16);
            c.writeFloat(base + O['Npc.pos'], x);
            c.writeFloat(base + O['Npc.pos'] + 4, y);
            c.writeFloat(base + O['Npc.pos'] + 8, z);
            c.writeFloat(base + O['Npc.yaw'], yaw);
            c.write(base + O['Npc.npcID'], 1, id);
            c.write(base + O['Npc.alpha'], 1, 255);
            c.write(base + O['Npc.hideAlpha'], 1, 255);
        }

        const polled = pm64Source.createSession(c.memory)?.poll();
        expect(polled?.enemies).toEqual([
            { id: 'npc_0', label: expect.any(String), x: 80, y: 0, z: -40, headingDeg: 270, roomId: 4 },
        ]);
        expect(polled?.npcs).toEqual([
            { id: 'npc_1', label: expect.any(String), x: -30, y: 10, z: 25, headingDeg: 180, roomId: 4 },
        ]);

        /* During CONTEXT_BATTLE, field NPCs and Mario's clobbered pos are suppressed */
        c.write(S.gGameStatus + O['GameStatus.context'], 1, C.CONTEXT_BATTLE);
        const inBattle = pm64Source.createSession(c.memory)?.poll();
        expect(inBattle?.position).toBeNull();
        expect(inBattle?.enemies).toBeUndefined();
    });

    it('tracks all 80 obtainable badges as collectibles and side-quest milestones', () => {
        expect(pm64Pack.catalogue.collectibles[0]?.entries).toHaveLength(80);
        const thirdCard = PM64_ITEMS.findIndex(i => i[0] === 'ThirdDegreeCard');
        const state = pm64State({ ...RAW, player: { ...PLAYER, keyItems: [thirdCard], boots: 1 } }, 0);
        const dojo = pm64Pack.catalogue.missions.find(m => m.id === 'dojo');
        expect(dojo?.steps?.slice(0, 3).every(step => state && evaluate(step.done, state) === 'met')).toBe(true);
        expect(dojo?.steps?.[3] && state ? evaluate(dojo.steps[3].done, state) : 'missing').toBe('unmet');
    });
});
