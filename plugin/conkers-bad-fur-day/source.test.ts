import { describe, expect, it } from 'vitest';
import { conkerSource, conkerState, type ConkerRaw } from './source.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { getLevel, LEVELS } from './levels.js';
import { conkerPack, placeName } from './pack.js';
import { console64 } from '../fake-console.js';

/* Conker in the windmill with 4 chocolate, 3 tails on the HUD (4 stored) and $200 */
const RAW: ConkerRaw = {
    playerMask: 1,
    level: C.LEVEL_THE_WINDMILL,
    levelChange: 0,
    frontEndState: 0,
    cutsceneState: 0,
    paused: false,
    multiplayer: false,
    lives: 4,
    score: 200,
    energy: 4,
    position: { x: 120, y: -40, z: 900 },
    facing: 0x4000,
    saveSlot: -1,
    taskBits: new Array<number>(0x1b).fill(0),
    seenText: new Array<number>(9).fill(0),
    cutsceneCashOffset: -1,
    raceCashScale: null,
    actors: null,
};

describe("Conker's Bad Fur Day", () => {
    it('lists all 69 levels of enum LevelId, each once', () => {
        expect(LEVELS).toHaveLength(C.LEVEL_COUNT);
        expect(new Set(LEVELS.map(l => l.id)).size).toBe(C.LEVEL_COUNT);
        expect(new Set(LEVELS.map(l => l.slug)).size).toBe(C.LEVEL_COUNT);
        expect(() => getLevel(C.LEVEL_COUNT)).toThrow(/not in enum LevelId/);
    });

    it("places Conker in play, facing by his binary angle, with the HUD's counts", () => {
        expect(conkerState(RAW, 0)).toMatchObject({
            phase: 'in_stage',
            locationId: 'the-windmill',
            position: { x: 120, y: -40, z: 900, headingDeg: 90 },
            counters: { health: 4, tails: 3, cash: 200 },
        });
    });

    it.each([
        ['before the first match (BSS reads level 0)', { playerMask: 0 }, null],
        ["boot's own level request, before the first match", { playerMask: 0, levelChange: 5 }, null],
        /* review: player_clearMatch zeroes the mask before game_startMatch sets it again */
        ['a level change that has cleared the match', { playerMask: 0, levelChange: 2 }, { phase: 'loading', locationId: 'the-windmill', position: null }],
        ['a level change', { levelChange: 3 }, { phase: 'loading', locationId: 'the-windmill', position: null, counters: {} }],
        ['the front end', { level: C.LEVEL_FRONTEND }, { phase: 'menu', locationId: 'menus', position: null }],
        ['the attract demo', { frontEndState: 2 }, { phase: 'menu', locationId: 'menus', position: null, counters: {} }],
        ['a cutscene level', { level: C.LEVEL_GENERIC_CUTSCENES }, { phase: 'cutscene', locationId: 'cutscene', position: null }],
        ['a cutscene in the level', { cutsceneState: 1 }, { phase: 'cutscene', locationId: 'the-windmill' }],
        ['the pause menu', { paused: true }, { phase: 'paused', locationId: 'the-windmill' }],
        /* review: the multiplayer overlay draws the lives as stored */
        ['a multiplayer map', { level: C.LEVEL_WMP_BEACH, multiplayer: true }, { variant: 'multiplayer', locationId: 'mp-beach', counters: { health: 4, tails: 4 } }],
        /* review: only gFrontEndState 0 is play; the rest of its modes are screens over the level */
        ['the end screen', { frontEndState: 4 }, { phase: 'menu', locationId: 'menus', position: null, counters: {} }],
        ['the results', { frontEndState: 6, level: C.LEVEL_WMP_BEACH, multiplayer: true }, { phase: 'menu', locationId: 'menus', position: null, counters: {} }],
        ['the credits', { frontEndState: 8 }, { phase: 'cutscene', locationId: 'cutscene', position: null, counters: {} }],
        ['the startup scene', { frontEndState: 11, level: C.LEVEL_GENERIC_CUTSCENES }, { phase: 'title', locationId: 'cutscene', position: null }],
    ])('reads %s', (_, change, expected) => {
        const state = conkerState({ ...RAW, ...change }, 0);
        if (expected === null) expect(state).toBeNull();
        else expect(state).toMatchObject(expected);
        /* the pack reads no item list anywhere: inventory is left out (not tracked), not "holds nothing" */
        if (state) expect(state).not.toHaveProperty('inventory');
    });

    it('sends the actors in play and none on a menu screen over the level', () => {
        const actors = [{ slot: 4, type: 2, model: C.MODEL_TEDIZ, playerNumber: 0xff, spawnRecord: 7, attachedTo: 0, lifting: 0, x: 1, y: 2, z: 3, facing: 0 }];
        expect(conkerState({ ...RAW, actors }, 0)).toMatchObject({ enemies: [{ id: 'actor-4-7', label: 'Tediz', x: 1, y: 2, z: 3 }], npcs: [] });
        const menu = conkerState({ ...RAW, frontEndState: 6, actors }, 0);
        expect(menu).not.toHaveProperty('enemies');
        expect(menu).not.toHaveProperty('npcs');
    });

    it('shows no cash in multiplayer, where the score is kills and points', () => {
        expect(conkerState({ ...RAW, level: C.LEVEL_WMP_BEACH, multiplayer: true }, 0)?.counters).not.toHaveProperty('cash');
    });

    it('refuses a front-end mode past its 12 handlers, as the read is wrong', () => {
        expect(() => conkerState({ ...RAW, frontEndState: 12 }, 0)).toThrow(/gFrontEndState 12/);
    });

    it('shows the tails and cash the US HUD does: lives less the one in use, 0x7D00 as 1000000', () => {
        expect(conkerState({ ...RAW, lives: 0 }, 0)?.counters?.tails).toBe(0);
        expect(conkerState({ ...RAW, lives: 1 }, 0)?.counters?.tails).toBe(0);
        expect(conkerState({ ...RAW, lives: 120 }, 0)?.counters?.tails).toBe(99);
        expect(conkerState({ ...RAW, score: 0x7d00 }, 0)?.counters?.cash).toBe(1000000);
    });

    it('refuses a level past the enum, as the read is wrong', () => {
        expect(() => conkerState({ ...RAW, level: 200 }, 0)).toThrow(/level 200/);
    });

    it('names every place the source can emit, and describes it for the AI', () => {
        for (const l of LEVELS) {
            const state = conkerState({ ...RAW, level: l.id }, 0);
            if (!state) throw new Error('no state');
            expect(placeName(state.locationId)).toBeTruthy();
        }
        expect(() => placeName('nowhere')).toThrow(/not a place/);
        const state = conkerState(RAW, 0);
        if (!state) throw new Error('no state');
        expect(conkerPack.describeState?.(state)).toEqual(['the windmill', '4 chocolate, 3 tails, $200']);
        expect(() => conkerPack.describeState?.({ ...state, counters: { health: 4 } })).toThrow(/no tails/);
    });

    it("reads the console at the decomp's addresses", () => {
        const c = console64('NFUE.0');
        c.write(S.gMatchState + O['MatchState.playerMask'], 2, 1);
        c.write(S.level, 4, C.LEVEL_W1_BARN_OUTSIDE);
        const p1 = S.gMatchState + O['MatchState.players'];
        c.write(p1 + O['PlayerStats.lives'], 1, 6);
        c.write(p1 + O['PlayerStats.score'], 4, 1250);
        c.write(S.movement_obj + O['Actor.energy'], 1, 5);
        c.writeFloat(S.movement_obj + O['Actor.xpos'], -300);
        c.writeFloat(S.movement_obj + O['Actor.ypos'], 25);
        c.writeFloat(S.movement_obj + O['Actor.zpos'], 1400);
        c.write(S.movement_obj + O['Actor.langle'], 2, -0x8000);
        c.write(S.gPaused, 1, 1);
        /* save slot 1, with the bank's first scene (task 0x2A) reached; a cutscene's offset set but none playing */
        c.write(S.gCurrentSaveSlot, 1, 1);
        c.write(S.gTaskDoneBits, 4, 0x80300000 | 0);
        c.write(0x80300000 + 5, 1, 0x04);
        /* the text that lists the bank's last scene, seen */
        c.write(S.gSeenTextBits + 8, 1, 0x20);
        c.write(S.gCutsceneCashOffset, 2, 50);
        expect(conkerSource.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'paused',
            locationId: 'barn-outside',
            position: { x: -300, y: 25, z: 1400, headingDeg: 180 },
            counters: { health: 5, tails: 5, cash: 1250, chaptersReached: 2, scenesReached: 2 },
            flagSets: { tasks: [0, 0, 0, 0, 0, 0x04, ...new Array<number>(21).fill(0)], seenText: [0, 0, 0, 0, 0, 0, 0, 0, 0x20] },
        });
        /* the cutscene's offset counts once one plays */
        c.write(S.gCutsceneStates, 1, 1);
        expect(conkerSource.createSession(c.memory)?.poll()?.counters?.cash).toBe(1200);
    });

    it("polls the lava race's cash scaled by task 0x83's thirds, found in the working set", () => {
        const c = console64('NFUE.0');
        c.write(S.gMatchState + O['MatchState.playerMask'], 2, 1);
        c.write(S.level, 4, C.LEVEL_W1_VOLCANO_RACE);
        const p1 = S.gMatchState + O['MatchState.players'];
        c.write(p1 + O['PlayerStats.lives'], 1, 3);
        c.write(p1 + O['PlayerStats.score'], 4, 1200);
        c.write(S.movement_obj + O['Actor.energy'], 1, 5);
        c.write(S.gCurrentSaveSlot, 1, 0);
        c.write(S.gTaskDoneBits, 4, 0x80300000 | 0);
        /* task 0x82 done, 0x83 not */
        c.write(0x80300000 + (C.TASK_82 >> 3), 1, 1 << (C.TASK_82 & 7));
        const node = 0x80310000;
        c.write(S.gTaskWorkingSet + O['IdRecordList.count'], 2, 1);
        c.write(S.gTaskWorkingSet + O['IdRecordList.head'], 4, node | 0);
        c.write(node + O['IdRecord.TaskID'], 2, C.TASK_83);
        c.write(node + O['IdRecord.BssOffset'], 2, SIZES.IdRecord);
        c.write(node + SIZES.IdRecord + O['Struct1509B570.unk64'], 4, 1);
        expect(conkerSource.createSession(c.memory)?.poll()?.counters?.cash).toBe(400);
    });

    it('sends no cash where the HUD draws none, and tells the AI none', () => {
        const state = conkerState({ ...RAW, score: 0 }, 0);
        expect(state?.counters).not.toHaveProperty('cash');
        if (!state) throw new Error('no state');
        expect(conkerPack.describeState?.(state)).toEqual(['the windmill', '4 chocolate, 3 tails']);
    });

    it("sends a slot's progress in play, loads and cutscenes included, and none without a slot or in the menus", () => {
        const bits = new Array<number>(0x1b).fill(0);
        bits[1] = 0x04; /* task 0x0A: Windy's first scene */
        const withSlot = { ...RAW, saveSlot: 0, taskBits: bits };
        const progress = { chaptersReached: 2, scenesReached: 1 };
        expect(conkerState(withSlot, 0)).toMatchObject({ counters: progress, flagSets: { tasks: bits, seenText: RAW.seenText } });
        expect(conkerState({ ...withSlot, levelChange: 3 }, 0)).toMatchObject({ phase: 'loading', counters: progress });
        expect(conkerState({ ...withSlot, cutsceneState: 1 }, 0)).toMatchObject({ phase: 'cutscene', counters: { ...progress, cash: 200 } });
        expect(conkerState({ ...withSlot, level: C.LEVEL_GENERIC_CUTSCENES }, 0)).toMatchObject({ phase: 'cutscene', counters: progress });
        /* a game started from the Chapters menu, or the menus' scanned bits: no progress */
        for (const state of [conkerState({ ...withSlot, saveSlot: -1 }, 0), conkerState({ ...withSlot, frontEndState: 3, taskBits: null }, 0), conkerState({ ...withSlot, frontEndState: 3 }, 0)]) {
            expect(state).not.toHaveProperty('flagSets');
            expect(state?.counters).not.toHaveProperty('scenesReached');
        }
    });

    it('refuses Conker placed without the task bits the HUD reads', () => {
        expect(() => conkerState({ ...RAW, taskBits: null }, 0)).toThrow(/task bits/);
    });

    it('reads no state from a console still at its zeros', () => {
        expect(conkerSource.createSession(console64('NFUE.0').memory)?.poll()).toBeNull();
    });
});
