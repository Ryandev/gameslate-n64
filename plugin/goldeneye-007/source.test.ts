import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { gePack } from './pack.js';
import { OBJECT, PROPDEF_WORDS, RUNTIMEBITFLAG_REMOVE } from './pickups.js';
import { getCounterView, layoutCounterIds } from '@gameslate/sdk';
import {
    bestTimeCounters,
    completedFromTimes,
    geSource,
    geState,
    hudAmmo,
    stageId,
    stageTime,
    timesFromSaves,
    type GeBond,
    type GePickups,
    type GeRaw,
} from './source.js';
import { console64 } from '../fake-console.js';

const BOND: GeBond = {
    dead: false,
    health: 0.75,
    armour: 0.5,
    watch: C.WATCH_ANIMATION_0x0,
    weapon: C.ITEM_WPPK,
    ammo: { magazine: 5, reserve: 30 },
    position: { x: 10, y: 20, z: 30, headingDeg: 90 },
};

const IN_DAM: GeRaw = {
    stageNum: C.LEVELID_DAM,
    menu: C.MENU_RUN_STAGE,
    gameMode: C.GAMEMODE_SOLO,
    selectedStage: C.LEVELID_DAM,
    difficulty: C.DIFFICULTY_SECRET,
    cameraMode: C.CAMERAMODE_FP,
    demo: false,
    completed: undefined,
    times: undefined,
    bond: BOND,
    objectives: [
        { status: C.OBJECTIVESTATUS_COMPLETE, difficulty: C.DIFFICULTY_AGENT },
        { status: C.OBJECTIVESTATUS_INCOMPLETE, difficulty: C.DIFFICULTY_SECRET },
        { status: C.OBJECTIVESTATUS_FAILED, difficulty: C.DIFFICULTY_00 },
    ],
    chrs: [],
};

const MENUS = { ...IN_DAM, stageNum: C.LEVELID_TITLE, bond: undefined, objectives: [] };

describe('GoldenEye 007', () => {
    it.each([
        ['play', IN_DAM, { phase: 'in_stage', locationId: 'dam', difficulty: 'secret_agent' }],
        /* the stage runs in each of these camera modes: the opening, the cuts, death, the exit */
        ['the intro', { ...IN_DAM, cameraMode: C.CAMERAMODE_INTRO }, { phase: 'cutscene', locationId: 'dam' }],
        ['the intro fade', { ...IN_DAM, cameraMode: C.CAMERAMODE_FADESWIRL }, { phase: 'cutscene', locationId: 'dam' }],
        ['the swirl into Bond', { ...IN_DAM, cameraMode: C.CAMERAMODE_SWIRL }, { phase: 'cutscene', locationId: 'dam' }],
        ['an exit cinema', { ...IN_DAM, cameraMode: C.CAMERAMODE_POSEND }, { phase: 'cutscene', locationId: 'dam' }],
        ['the frame back to Bond', { ...IN_DAM, cameraMode: C.CAMERAMODE_FP_NOINPUT }, { phase: 'in_stage', locationId: 'dam' }],
        [
            'the death camera',
            { ...IN_DAM, cameraMode: C.CAMERAMODE_DEATH_CAM_SP, bond: { ...BOND, dead: true } },
            { phase: 'cutscene', locationId: 'dam', flags: { dead: true, debrief: false } },
        ],
        ['the other death camera', { ...IN_DAM, cameraMode: C.CAMERAMODE_DEATH_CAM_MP }, { phase: 'cutscene' }],
        ['a stage before its camera is set', { ...IN_DAM, cameraMode: C.CAMERAMODE_NONE }, { phase: 'loading', locationId: 'dam' }],
        ['the watch opening', { ...IN_DAM, bond: { ...BOND, watch: 1 } }, { phase: 'paused', locationId: 'dam' }],
        ['the watch open', { ...IN_DAM, bond: { ...BOND, watch: 5 } }, { phase: 'paused', locationId: 'dam' }],
        ['the credits', { ...IN_DAM, stageNum: C.LEVELID_CUBA }, { phase: 'cutscene', locationId: 'credits' }],
        /* review: g_CameraMode keeps the last stage's mode while the next one loads; the new
         * player has no prop until the intro setup gives it one and sets the camera */
        ['the next stage loading under a stale camera', { ...IN_DAM, bond: { ...BOND, position: undefined } }, { phase: 'loading', locationId: 'dam', counters: {}, objectives: {} }],
        ['the next stage loading under a stale exit cinema', { ...IN_DAM, cameraMode: C.CAMERAMODE_POSEND, bond: { ...BOND, position: undefined } }, { phase: 'loading' }],
        ['the cast roll after the credits', { ...MENUS, menu: C.MENU_DISPLAY_CAST, selectedStage: C.LEVELID_CUBA }, { phase: 'cutscene', locationId: 'credits' }],
        /* the attract demo replays a real stage with its own save and difficulty */
        ['the attract demo', { ...IN_DAM, demo: true, completed: [7] }, { phase: 'title', locationId: 'menus', counters: {}, objectives: {} }],
        ['the title', { ...MENUS, menu: C.MENU_GOLDENEYE_LOGO }, { phase: 'title', locationId: 'menus' }],
        ['the gun barrel', { ...MENUS, menu: C.MENU_EYE_INTRO }, { phase: 'title' }],
        ['the cast roll', { ...MENUS, menu: C.MENU_DISPLAY_CAST }, { phase: 'title' }],
        ['the legal screen', { ...MENUS, menu: C.MENU_LEGAL_SCREEN }, { phase: 'title' }],
        ['the folders', { ...MENUS, menu: C.MENU_FILE_SELECT }, { phase: 'menu', locationId: 'menus', flags: {} }],
        ['mission select', { ...MENUS, menu: C.MENU_MISSION_SELECT }, { phase: 'menu', locationId: 'menus' }],
        ['the briefing', { ...MENUS, menu: C.MENU_BRIEFING }, { phase: 'menu', locationId: 'menus' }],
        ['between screens', { ...MENUS, menu: C.MENU_SWITCH_SCREENS }, { phase: 'menu', locationId: 'menus' }],
        ['the stage handing back to the menus', { ...MENUS, menu: C.MENU_RUN_STAGE }, { phase: 'loading', locationId: 'menus' }],
        [
            'the debrief',
            { ...MENUS, menu: C.MENU_MISSION_FAILED },
            { phase: 'menu', locationId: 'dam', difficulty: 'secret_agent', flags: { debrief: true }, counters: {} },
        ],
        ['the debrief times', { ...MENUS, menu: C.MENU_MISSION_COMPLETE }, { phase: 'menu', locationId: 'dam' }],
        [
            'multiplayer',
            { ...IN_DAM, gameMode: C.GAMEMODE_MULTI, bond: undefined, objectives: [] },
            { phase: 'in_stage', locationId: 'multiplayer', counters: {}, objectives: {} },
        ],
    ])('reads %s', (_, raw, expected) => {
        expect(geState(raw, 0)).toMatchObject(expected);
    });

    it.each([
        ['the next stage loading', { ...IN_DAM, bond: { ...BOND, position: undefined } }],
        ['the attract demo', { ...IN_DAM, demo: true, completed: [7] }],
        ['the folders', { ...MENUS, menu: C.MENU_FILE_SELECT }],
    ])("leaves what Bond holds out on %s, where he isn't read (not tracked, not empty)", (_, raw) => {
        expect(geState(raw, 0)).not.toHaveProperty('inventory');
    });

    it('reads Bond while he plays', () => {
        expect(geState(IN_DAM, 0)).toMatchObject({
            counters: { health: 75, armour: 50, ammo: 5, ammoReserve: 30 },
            inventory: ['item_pp7'],
            equipped: 'item_pp7',
            position: { x: 10, y: 20, z: 30, headingDeg: 90 },
            flags: { dead: false },
        });
    });

    /* review: generate_ammo_total_microcode draws one count for items without clip reloads */
    it.each([
        ['a gun', { type: 1, flags: 0 }, 93, 7, undefined, { magazine: 7, reserve: 93 }],
        ['no ammo type', { type: 0, flags: 0 }, 0, 0, undefined, undefined],
        ['a hidden count', { type: 1, flags: C.WEAPONSTATBITFLAG_HIDE_AMMO_DISPLAY }, 5, 1, undefined, undefined],
        ['grenades', { type: 2, flags: C.WEAPONSTATBITFLAG_NO_CLIP_RELOADS }, 9, 1, undefined, { reserve: 10 }],
        ['throwing knives in both hands', { type: 3, flags: C.WEAPONSTATBITFLAG_NO_CLIP_RELOADS }, 8, 1, 1, { reserve: 10 }],
    ])('shows the HUD count for %s', (_, stats, held, right, left, shown) => {
        expect(hudAmmo(stats, held, right, left)).toEqual(shown);
    });

    it('gives one ammo count for an item without clip reloads', () => {
        expect(geState({ ...IN_DAM, bond: { ...BOND, ammo: { reserve: 10 } } }, 0).counters).toEqual({ health: 75, armour: 50, ammoReserve: 10 });
    });

    it('leaves ammo out for an item without any', () => {
        const state = geState({ ...IN_DAM, bond: { ...BOND, weapon: C.ITEM_UNARMED, ammo: undefined } }, 0);
        expect(state.counters).toEqual({ health: 75, armour: 50 });
        expect(state.equipped).toBe('item_unarmed');
    });

    it('tracks dual-wielded weapons across both hands without treating unarmed left hand as dual-wield', () => {
        const single = geState({ ...IN_DAM, bond: { ...BOND, weapon: C.ITEM_WPPK, leftWeapon: undefined } }, 0);
        expect(single.inventory).toEqual(['item_pp7']);
        expect(single.flags.dualWield).toBeUndefined();

        const mixed = geState({ ...IN_DAM, bond: { ...BOND, weapon: C.ITEM_FNP90, leftWeapon: C.ITEM_MP5K } }, 0);
        expect(mixed.inventory).toEqual(['item_rcp90', 'item_d5k']);
        expect(mixed.equipped).toBe('item_rcp90');
        expect(mixed.flags.dualWield).toBe(true);
        expect(gePack.describeState?.(mixed)).toContain('dual-wielding rcp90 + d5k');
        /* an unread inventory names no other hand: the flag and the right hand still say what's known */
        const { inventory: _, ...unread } = mixed;
        expect(gePack.describeState?.(unread)).toContain('dual-wielding rcp90');

        const twin = geState({ ...IN_DAM, bond: { ...BOND, weapon: C.ITEM_FNP90, leftWeapon: C.ITEM_FNP90 } }, 0);
        expect(twin.inventory).toEqual(['item_rcp90']);
        expect(twin.flags.dualWield).toBe(true);
        expect(gePack.describeState?.(twin)).toContain('dual-wielding rcp90');
    });

    it('lists nothing in hand for an item it has no name for', () => {
        expect(geState({ ...IN_DAM, bond: { ...BOND, weapon: C.ITEM_IDS_MAX - 1 } }, 0)).toMatchObject({
            inventory: [],
            equipped: null,
        });
    });

    it.each([
        ['-1', -1],
        ['past ITEM_IDS', C.ITEM_IDS_MAX],
    ])("leaves what Bond holds out while his hands aren't set up (weapon %s)", (_, weapon) => {
        const state = geState({ ...IN_DAM, bond: { ...BOND, weapon } }, 0);
        expect(state).not.toHaveProperty('inventory');
        expect(state).not.toHaveProperty('equipped');
    });

    it.each([
        [C.DIFFICULTY_AGENT, { objective_33_0: 'complete' }],
        [C.DIFFICULTY_SECRET, { objective_33_0: 'complete', objective_33_1: 'incomplete' }],
        [C.DIFFICULTY_00, { objective_33_0: 'complete', objective_33_1: 'incomplete', objective_33_2: 'failed' }],
    ])('lists the objectives difficulty %i lists, each under its stage and menu', (difficulty, objectives) => {
        expect(geState({ ...IN_DAM, difficulty }, 0).objectives).toEqual(objectives);
    });

    it('leaves an objective with an unknown status untracked', () => {
        const raw = { ...IN_DAM, objectives: [{ status: 7, difficulty: 0 }] };
        expect(geState(raw, 0).objectives).toEqual({});
    });

    it('gives the save as a flag set, and none when no folder is selected', () => {
        expect(geState({ ...MENUS, menu: C.MENU_MISSION_SELECT, completed: [1, 3] }, 0).flagSets).toEqual({ completed: [1, 3] });
        expect(geState({ ...MENUS, menu: C.MENU_MISSION_SELECT }, 0)).not.toHaveProperty('flagSets');
    });

    it.each([
        [C.LEVELID_DAM, 'dam'],
        [C.LEVELID_SURFACE2, 'surface-2'],
        [C.LEVELID_EGYPT, 'egypt'],
        [99, 'level-99'],
    ])('names stage %i %s', (level, id) => {
        expect(stageId(level)).toBe(id);
    });

    /* fileSetDifficultyStageTime packs 10 bits per (difficulty × 20 + mission), big-endian */
    const packTimes = (entries: ReadonlyArray<[sp: number, difficulty: number, seconds: number]>) => {
        const bytes = new Uint8Array(C.SAVE_TIMES_BYTES);
        for (const [sp, d, t] of entries) {
            const bit = (d * C.SP_LEVEL_MAX + sp) * 10;
            for (let b = 0; b < 10; b++) {
                if ((t >> (9 - b)) & 1) bytes[(bit + b) >> 3]! |= 0x80 >> ((bit + b) & 7);
            }
        }
        return bytes;
    };

    it.each([
        [C.SP_LEVEL_DAM, C.DIFFICULTY_AGENT, 0x3ff],
        [C.SP_LEVEL_FACILITY, C.DIFFICULTY_AGENT, 0x123],
        [C.SP_LEVEL_RUNWAY, C.DIFFICULTY_SECRET, 0x2aa],
        [C.SP_LEVEL_SURFACE1, C.DIFFICULTY_00, 0x155],
        [C.SP_LEVEL_EGYPT, C.DIFFICULTY_00, 0x201],
    ])('unpacks mission %i difficulty %i time %i, at each bit alignment', (sp, d, t) => {
        const bytes = packTimes([
            [sp, d, t],
            /* neighbours on both sides must not leak in */
            ...(sp > 0 ? [[sp - 1, d, 0x3ff] as [number, number, number]] : []),
            ...(sp < 19 ? [[sp + 1, d, 0x3ff] as [number, number, number]] : []),
        ]);
        expect(stageTime(i => bytes[i] ?? 0, sp, d)).toBe(t);
    });

    const saveBlock = (slots: ReadonlyArray<{ slot: number; flags: number; times: Uint8Array }>) => {
        const bytes = new Uint8Array(C.SAVESLOTMAX * SIZES.save_data);
        for (const s of slots) {
            const base = s.slot * SIZES.save_data;
            bytes[base + O['save_data.completion_bitflags']] = s.flags;
            bytes.set(s.times, base + O['save_data.times']);
        }
        return (i: number) => bytes[i] ?? 0;
    };

    it("reads the selected folder's save, skipping one marked for reset", () => {
        const byte = saveBlock([
            /* folder 1 in slot 0, marked for reset: not the save */
            { slot: 0, flags: C.SAVEFLAG_DORESET | 1, times: packTimes([[C.SP_LEVEL_DAM, C.DIFFICULTY_00, 9]]) },
            { slot: 2, flags: 1, times: packTimes([[C.SP_LEVEL_DAM, C.DIFFICULTY_AGENT, 60], [C.SP_LEVEL_FACILITY, C.DIFFICULTY_SECRET, 90]]) },
        ]);
        const times = timesFromSaves(byte, 1);
        expect(times).toHaveLength(20);
        expect(times?.[C.SP_LEVEL_DAM]?.map(t => [t.difficulty.id, t.seconds])).toEqual([['agent', 60], ['secret_agent', 0], ['00_agent', 0]]);
        const completed = completedFromTimes(times ?? []);
        expect(completed.slice(0, 3)).toEqual([1 << C.DIFFICULTY_AGENT, 1 << C.DIFFICULTY_SECRET, 0]);
        expect(completed).toHaveLength(20);
    });

    it.each([
        ['a folder with no save', 2],
        ['no folder', -1],
        /* the attract demo's save sits in the sixth slot under folder 100 */
        ['the demo folder', C.RAMROM_FOLDERNUM],
    ])('GE-07: reads no save, so no best time, for %s', (_, folder) => {
        const byte = saveBlock([{ slot: 0, flags: 1, times: packTimes([]) }]);
        expect(timesFromSaves(byte, folder)).toBeUndefined();
    });

    /* a folder with a time on two difficulties, each mission and difficulty its own, one field 0
     * (not completed) and one 0x3FF (completed by a harder difficulty, no time kept) */
    const TIMED = saveBlock([
        {
            slot: 0,
            flags: 1,
            times: packTimes([
                [C.SP_LEVEL_DAM, C.DIFFICULTY_AGENT, 134],
                [C.SP_LEVEL_DAM, C.DIFFICULTY_SECRET, 201],
                /* before Facility's rows only when the layout goes mission by mission */
                [C.SP_LEVEL_DAM, C.DIFFICULTY_00, 455],
                [C.SP_LEVEL_FACILITY, C.DIFFICULTY_AGENT, 0x3ff],
                [C.SP_LEVEL_FACILITY, C.DIFFICULTY_SECRET, 317],
                [C.SP_LEVEL_EGYPT, C.DIFFICULTY_00, 1022],
            ]),
        },
    ]);

    it('GE-06: shows each best time the save keeps, in ms, and none for a mission not completed or completed with no time kept', () => {
        const times = timesFromSaves(TIMED, 1);
        expect(times).toBeDefined();
        expect(bestTimeCounters(times ?? [])).toEqual({
            best_dam_agent: 134_000,
            best_dam_secret_agent: 201_000,
            best_dam_00_agent: 455_000,
            best_facility_secret_agent: 317_000,
            best_egypt_00_agent: 1_022_000,
        });
        /* Facility on Agent is completed, as the game counts it, with no time to show */
        expect(completedFromTimes(times ?? [])[C.SP_LEVEL_FACILITY]).toBe((1 << C.DIFFICULTY_AGENT) | (1 << C.DIFFICULTY_SECRET));
    });

    it("GE-06: the Items tab's Best times lists the folder's times as the debrief reads them, and only those", () => {
        const times = timesFromSaves(TIMED, 1);
        const state = geState({ ...MENUS, menu: C.MENU_MISSION_SELECT, completed: completedFromTimes(times ?? []), times }, 0);
        const layout = gePack.catalogue.inventoryLayouts.find(l => l.id === 'best_times');
        expect(layout?.kind).toBe('counters');
        if (layout?.kind !== 'counters') return;
        const shown = layoutCounterIds(layout, state).map(id => {
            const counter = gePack.catalogue.counters.find(c => c.id === id);
            return counter ? [counter.label, getCounterView(counter, state)?.text] : [id, undefined];
        });
        expect(shown).toEqual([
            ['Dam best time (Agent)', `2'14"000`],
            ['Dam best time (Secret Agent)', `3'21"000`],
            ['Dam best time (00 Agent)', `7'35"000`],
            ['Facility best time (Secret Agent)', `5'17"000`],
            ['Egypt best time (00 Agent)', `17'02"000`],
        ]);
        /* every mission on every saved difficulty has a counter there, and no 007 one */
        expect(layout.counters).toHaveLength(60);
        expect(layout.counters.filter(id => id.endsWith('_007'))).toEqual([]);
    });

    it('GE-06: a read missing a mission fails the sample rather than drop its times', () => {
        const times = timesFromSaves(TIMED, 1) ?? [];
        expect(times).toHaveLength(20);
        expect(() => bestTimeCounters(times.slice(0, 19))).toThrow('read times for 19 missions, not 20');
    });

    it('GE-07: shows no best time without a folder, or in the attract demo', () => {
        const times = timesFromSaves(TIMED, 1);
        /* the save has times, but no folder (-1) or the demo's own folder reads none of them */
        for (const folder of [-1, C.RAMROM_FOLDERNUM]) {
            const none = timesFromSaves(TIMED, folder);
            expect(none).toBeUndefined();
            expect(geState({ ...MENUS, menu: C.MENU_MISSION_SELECT, times: none }, 0).counters).toEqual({});
        }
        expect(geState({ ...IN_DAM, demo: true, completed: completedFromTimes(times ?? []), times }, 0).counters).toEqual({});
    });

    it("reads the console at the decomp's addresses, through g_CurrentPlayer", () => {
        const c = console64('NGEE.0');
        const player = 0x80200000;
        const prop = 0x80210000;
        const stats = 0x80220000;
        const objective = 0x80230000;
        const AMMO_9MM = 1;
        c.write(S.g_StageNum, 4, C.LEVELID_FACILITY);
        c.write(S.current_menu, 4, C.MENU_RUN_STAGE);
        c.write(S.gamemode, 4, C.GAMEMODE_SOLO);
        c.write(S.selected_stage, 4, C.LEVELID_FACILITY);
        c.write(S.selected_folder_num, 4, 0);
        c.write(S.g_SelectedDifficulty, 4, C.DIFFICULTY_00);
        c.write(S.g_CameraMode, 4, C.CAMERAMODE_FP);
        c.write(S.g_CurrentPlayer, 4, player);
        c.write(player + O['struct player.prop'], 4, prop);
        c.writeFloat(prop + O['PropRecord.pos'], 100);
        c.writeFloat(prop + O['PropRecord.pos'] + 4, -50);
        c.writeFloat(prop + O['PropRecord.pos'] + 8, 25);
        c.writeFloat(player + O['struct player.vv_theta'], 180);
        c.writeFloat(player + O['struct player.bondhealth'], 1);
        c.writeFloat(player + O['struct player.bondarmour'], 0.25);
        c.write(player + O['struct player.hands[0].weaponnum'], 4, C.ITEM_SKORPION);
        c.write(player + O['struct player.hands[0].weapon_ammo_in_magazine'], 4, 20);
        /* the left hand (one struct hand on) must not be read as the right */
        c.write(player + O['struct player.hands[0].weaponnum'] + SIZES['struct hand'], 4, C.ITEM_KNIFE);
        c.write(player + O['struct player.ammoheldarr'] + AMMO_9MM * 4, 4, 100);
        const item = S.gitem_structs + C.ITEM_SKORPION * SIZES.GunModelFileRecord;
        c.write(item + O['GunModelFileRecord.item_weapon_stats'], 4, stats);
        c.write(stats + O['WeaponStats.AmmoType'], 4, AMMO_9MM);
        c.write(S.objective_count, 4, 0);
        c.write(S.objective_ptrs, 4, objective);
        c.write(objective + O['struct objective_entry.difficulty'], 1, C.DIFFICULTY_AGENT);
        c.write(S.objectiveStatuses, 4, C.OBJECTIVESTATUS_COMPLETE);
        c.write(S.saves + O['save_data.completion_bitflags'], 1, 0);
        c.write(S.saves + O['save_data.times'], 1, 0xff);
        /* Dam on Agent: 0x3FF, its first 10 bits (no time kept); Facility on Agent, the next 10: 97 s */
        c.write(S.saves + O['save_data.times'] + 1, 1, 0xc0 | (97 >> 4));
        c.write(S.saves + O['save_data.times'] + 2, 1, (97 & 0xf) << 4);
        expect(geSource.createSession(c.memory)?.poll()?.counters).toEqual({ health: 100, armour: 25, ammo: 20, ammoReserve: 100, best_facility_agent: 97_000 });
        expect(geSource.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'in_stage',
            locationId: 'facility',
            difficulty: '00_agent',
            equipped: 'item_klobb',
            inventory: ['item_klobb', 'item_knife'],
            flags: { dualWield: true, objective_34_0_complete: true },
            counters: { health: 100, armour: 25, ammo: 20, ammoReserve: 100 },
            position: { x: 100, y: -50, z: 25, headingDeg: 180 },
            objectives: { objective_34_0: 'complete' },
            flagSets: { completed: expect.arrayContaining([1 << C.DIFFICULTY_AGENT]) },
        });
    });

    it('reads the stage as loading while g_CurrentPlayer points outside RAM', () => {
        const c = console64('NGEE.0');
        c.write(S.g_StageNum, 4, C.LEVELID_DAM);
        c.write(S.current_menu, 4, C.MENU_RUN_STAGE);
        c.write(S.g_CameraMode, 4, C.CAMERAMODE_FP);
        c.write(S.selected_folder_num, 4, -1);
        const state = geSource.createSession(c.memory)?.poll();
        expect(state).toMatchObject({ phase: 'loading', locationId: 'dam', counters: {}, position: null });
        /* Bond isn't read while it loads: what he holds is left out (not tracked), not empty */
        expect(state).not.toHaveProperty('inventory');
    });

    it('reads the next stage as loading while its player has no prop, under a stale camera', () => {
        const c = console64('NGEE.0');
        const player = 0x80200000;
        c.write(S.g_StageNum, 4, C.LEVELID_FACILITY);
        c.write(S.current_menu, 4, C.MENU_RUN_STAGE);
        c.write(S.g_CameraMode, 4, C.CAMERAMODE_FP);
        c.write(S.selected_folder_num, 4, -1);
        c.write(S.g_CurrentPlayer, 4, player);
        c.writeFloat(player + O['struct player.bondhealth'], 1);
        /* a garbage weapon must not sink the poll */
        c.write(player + O['struct player.hands[0].weaponnum'], 4, 7);
        const state = geSource.createSession(c.memory)?.poll();
        expect(state).toMatchObject({ phase: 'loading', locationId: 'facility', counters: {} });
        /* Bond isn't read while it loads: what he holds is left out with his inventory */
        expect(state).not.toHaveProperty('equipped');
    });

    describe('placed pickups', () => {
        const BOND_PROP = 0x80210000;
        const PICKUPS: GePickups = {
            bondProp: BOND_PROP,
            objects: [
                { index: 4, flags2: 0, prop: 0, model: 0x80250000, runtimeBitflags: 0, reused: false },
                { index: 6, flags2: 0, prop: 0x80240000, model: 0x80260000, runtimeBitflags: 0, parent: 0, reused: false },
            ],
            latched: new Set(),
        };
        const TAKEN = { taken_33_4: true, taken_33_6: false };

        it.each([
            ['play', { ...IN_DAM, pickups: PICKUPS }, TAKEN],
            ['the intro', { ...IN_DAM, cameraMode: C.CAMERAMODE_INTRO, pickups: PICKUPS }, TAKEN],
        ])('reports each taken in %s', (_, raw, flags) => {
            expect(geState(raw, 0).flags).toMatchObject(flags);
        });

        it.each([
            ['the attract demo', { ...IN_DAM, demo: true, pickups: PICKUPS }],
            ['a stage loading', { ...IN_DAM, bond: { ...BOND, position: undefined }, pickups: PICKUPS }],
            ['the debrief', { ...MENUS, menu: C.MENU_MISSION_COMPLETE, pickups: PICKUPS }],
            ['the menus', { ...MENUS, pickups: PICKUPS }],
            ['multiplayer', { ...IN_DAM, gameMode: C.GAMEMODE_MULTI, pickups: PICKUPS }],
        ])('reports none in %s', (_, raw) => {
            expect(Object.keys(geState(raw, 0).flags).filter(f => f.startsWith('taken_'))).toEqual([]);
        });

        /* a stage at Secret Agent: Bond in Dam with a Klobb, and the setup's propdefs at `base` */
        const inDam = () => {
            const c = console64('NGEE.0');
            const player = 0x80200000;
            const stats = 0x80220000;
            c.write(S.g_StageNum, 4, C.LEVELID_DAM);
            c.write(S.current_menu, 4, C.MENU_RUN_STAGE);
            c.write(S.gamemode, 4, C.GAMEMODE_SOLO);
            c.write(S.selected_folder_num, 4, -1);
            c.write(S.g_SelectedDifficulty, 4, C.DIFFICULTY_SECRET);
            c.write(S.g_CameraMode, 4, C.CAMERAMODE_FP);
            c.write(S.g_CurrentPlayer, 4, player);
            c.write(player + O['struct player.prop'], 4, BOND_PROP);
            c.writeFloat(player + O['struct player.bondhealth'], 1);
            c.write(player + O['struct player.hands[0].weaponnum'], 4, C.ITEM_SKORPION);
            c.write(S.gitem_structs + C.ITEM_SKORPION * SIZES.GunModelFileRecord + O['GunModelFileRecord.item_weapon_stats'], 4, stats);
            return c;
        };
        const base = 0x80300000;
        const PROPS = { inWorld: 0x80310000, held: 0x80311000, inCrate: 0x80312000 };
        /* any set-up object has a model; a record's default */
        const MODEL = 0x80400000;
        /* the records in order, each at the offset its predecessors' sizes give */
        const layout = (types: number[], listAt = base) => {
            let off = 0;
            return types.map(type => {
                const at = listAt + off;
                off += (PROPDEF_WORDS[type] ?? 0) * 4;
                return { at, type };
            });
        };
        interface Rec {
            type: number;
            obj?: number;
            pad?: number;
            flags2?: number;
            prop?: number;
            model?: number;
            rb?: number;
            parent?: number;
        }
        const writeRecord = (c: ReturnType<typeof console64>, at: number, r: Rec) => {
            c.write(at + OBJECT.obj, 2, r.obj ?? 0);
            c.write(at + OBJECT.pad, 2, r.pad ?? 0);
            c.write(at + OBJECT.flags2, 4, r.flags2 ?? 0);
            c.write(at + OBJECT.prop, 4, r.prop ?? 0);
            c.write(at + OBJECT.model, 4, r.model ?? MODEL);
            c.write(at + OBJECT.runtimeBitflags, 4, r.rb ?? 0);
            if (r.prop) c.write(r.prop + O['PropRecord.parent'], 4, r.parent ?? 0);
        };
        const writeList = (c: ReturnType<typeof console64>, records: Rec[], listAt = base) => {
            const placed = layout([...records.map(r => r.type), C.PROPDEF_END], listAt);
            placed.forEach(({ at, type }, i) => {
                c.write(at + O['PropDefHeaderRecord.type'], 1, type);
                const r = records[i];
                if (r) writeRecord(c, at, r);
            });
            c.write(S.g_CurrentSetup + O['stagesetup.propDefs'], 4, listAt);
            return placed.map(p => p.at);
        };
        const takenOf = (flags: Record<string, unknown> | undefined) =>
            Object.fromEntries(Object.entries(flags ?? {}).filter(([f]) => f.startsWith('taken_')));

        it("reads each pickup's record through g_CurrentSetup.propDefs", () => {
            const c = inDam();
            const placed = writeList(c, [
                { type: C.PROPDEF_GUARD },
                { type: C.PROPDEF_ARMOUR },
                { type: C.PROPDEF_COLLECTABLE, prop: PROPS.inWorld },
                { type: C.PROPDEF_KEY, prop: PROPS.held, parent: BOND_PROP },
                { type: C.PROPDEF_ARMOUR, flags2: C.PROPFLAG2_DONT_LOAD_SECRET },
                { type: C.PROPDEF_COLLECTABLE, prop: PROPS.inCrate, parent: 0x80313000 },
                { type: C.PROPDEF_COLLECTABLE, rb: RUNTIMEBITFLAG_REMOVE },
                { type: C.PROPDEF_PROP },
                /* never set up: domakedefaultobj found no floor for it */
                { type: C.PROPDEF_ARMOUR, model: 0 },
            ]);
            const session = geSource.createSession(c.memory);
            const taken = () => takenOf(session?.poll()?.flags);
            expect(taken()).toEqual({ taken_33_1: true, taken_33_2: false, taken_33_3: true, taken_33_5: false, taken_33_6: false });
            /* Bond takes the weapon: the next poll reads it, through the walk kept from the first */
            c.write((placed[2] ?? 0) + OBJECT.prop, 4, 0);
            c.write((placed[1] ?? 0) + O['PropDefHeaderRecord.type'], 1, 0);
            expect(taken()).toMatchObject({ taken_33_2: true });
        });

        /* weaponCreate out of slots: setupFindObjForReuse hands it a COLLECTABLE record, and
         * create_new_item_instance_of_model writes a blank weapon over it */
        const reuse = (c: ReturnType<typeof console64>, at: number) =>
            writeRecord(c, at, { type: C.PROPDEF_COLLECTABLE, obj: 0x99, pad: 1, prop: 0x80320000, model: 0x80420000, parent: 0 });
        const AK = { type: C.PROPDEF_COLLECTABLE, obj: 0x5a, pad: 7, prop: PROPS.inWorld, parent: 0 };

        it('keeps a pickup Bond took taken when its record is reused for another weapon', () => {
            const c = inDam();
            const [ak = 0] = writeList(c, [AK]);
            const session = geSource.createSession(c.memory);
            expect(takenOf(session?.poll()?.flags)).toEqual({ taken_33_0: false });
            c.write(ak + OBJECT.prop, 4, 0);
            expect(takenOf(session?.poll()?.flags)).toEqual({ taken_33_0: true });
            reuse(c, ak);
            expect(takenOf(session?.poll()?.flags)).toEqual({ taken_33_0: true });
        });

        it.each([
            ["Bond's player record", (c: ReturnType<typeof console64>) => c.write(S.g_CurrentPlayer, 4, 0x807fff00)],
            ["Bond's position", (c: ReturnType<typeof console64>) => c.write(0x80200000 + O['struct player.prop'], 4, 0x807ffffc)],
        ])("keeps a reused pickup taken through a poll that can't read %s", (_, fail) => {
            const c = inDam();
            const [ak = 0] = writeList(c, [AK]);
            const session = geSource.createSession(c.memory);
            c.write(ak + OBJECT.prop, 4, 0);
            expect(takenOf(session?.poll()?.flags)).toEqual({ taken_33_0: true });
            reuse(c, ak);
            fail(c);
            expect(session?.poll()).toBeNull();
            c.write(S.g_CurrentPlayer, 4, 0x80200000);
            c.write(0x80200000 + O['struct player.prop'], 4, BOND_PROP);
            expect(takenOf(session?.poll()?.flags)).toEqual({ taken_33_0: true });
        });

        it("reads no flag for a record reused before Bond was seen taking it", () => {
            const c = inDam();
            const [ak = 0] = writeList(c, [AK]);
            const session = geSource.createSession(c.memory);
            expect(takenOf(session?.poll()?.flags)).toEqual({ taken_33_0: false });
            reuse(c, ak);
            expect(takenOf(session?.poll()?.flags)).toEqual({});
        });

        it('forgets what was taken once the stage is left, so a replay starts untaken', () => {
            const c = inDam();
            const [ak = 0] = writeList(c, [{ ...AK, prop: 0 }]);
            const session = geSource.createSession(c.memory);
            expect(takenOf(session?.poll()?.flags)).toEqual({ taken_33_0: true });
            c.write(S.current_menu, 4, C.MENU_MISSION_COMPLETE);
            session?.poll();
            /* the same stage reloads into the same place, the AK lying there again */
            c.write(S.current_menu, 4, C.MENU_RUN_STAGE);
            writeRecord(c, ak, AK);
            expect(takenOf(session?.poll()?.flags)).toEqual({ taken_33_0: false });
        });

        it.each([
            ['another stage loaded at the same place', base],
            ['another stage loaded elsewhere', 0x80500000],
        ])('walks the list again for %s', (_, facilityAt) => {
            const c = inDam();
            writeList(c, [{ type: C.PROPDEF_GUARD }, { ...AK, prop: 0 }]);
            const session = geSource.createSession(c.memory);
            expect(takenOf(session?.poll()?.flags)).toEqual({ taken_33_1: true });
            c.write(S.g_StageNum, 4, C.LEVELID_FACILITY);
            writeList(c, [AK, { type: C.PROPDEF_ARMOUR }, { type: C.PROPDEF_ARMOUR, prop: 0 }], facilityAt);
            expect(takenOf(session?.poll()?.flags)).toEqual({ taken_34_0: false, taken_34_1: true, taken_34_2: true });
        });

        it('reads a list that ends near the top of RAM', () => {
            const c = inDam();
            const listAt = 0x80800000 - 0x100;
            writeList(c, [{ ...AK, prop: 0 }], listAt);
            expect(takenOf(geSource.createSession(c.memory)?.poll()?.flags)).toEqual({ taken_33_0: true });
        });

        it.each([
            ['no player yet', (c: ReturnType<typeof console64>) => c.write(S.g_CurrentPlayer, 4, 0)],
            ['Bond without his prop yet', (c: ReturnType<typeof console64>) => c.write(0x80200000 + O['struct player.prop'], 4, 0)],
        ])('reads no taken flags with %s', (_, unset) => {
            const c = inDam();
            writeList(c, [{ ...AK, prop: 0 }]);
            unset(c);
            expect(takenOf(geSource.createSession(c.memory)?.poll()?.flags)).toEqual({});
        });

        it.each([
            ['outside RAM (a KSEG1 mirror)', 0xa0310000],
            ['past the end of RAM', 0x807ffff0],
        ])("refuses the poll for a pickup's prop %s", (_, prop) => {
            const c = inDam();
            writeList(c, [{ ...AK, prop: 0 }]);
            c.write(base + OBJECT.prop, 4, prop);
            expect(geSource.createSession(c.memory)?.poll()).toBeNull();
        });

        it('reads none while the setup pointer is outside RAM', () => {
            const c = inDam();
            writeList(c, [{ type: C.PROPDEF_ARMOUR }]);
            c.write(S.g_CurrentSetup + O['stagesetup.propDefs'], 4, 0);
            const flags = geSource.createSession(c.memory)?.poll()?.flags;
            expect(flags).toMatchObject({ dead: false });
            expect(Object.keys(flags ?? {}).filter(f => f.startsWith('taken_'))).toEqual([]);
        });

        it('refuses a propdef list with a record it has no size for', () => {
            const c = inDam();
            writeList(c, [{ type: C.PROPDEF_ARMOUR }]);
            c.write(base + O['PropDefHeaderRecord.type'], 1, 0);
            expect(() => geSource.createSession(c.memory)?.poll()).toThrow(/unknown type 0/);
        });
    });
});
