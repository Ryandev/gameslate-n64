import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from '../plugin/goldeneye-007/addresses.js';
import { gePack } from '../plugin/goldeneye-007/pack.js';
import {
    completedFromSaves,
    geSource,
    geState,
    hudAmmo,
    stageId,
    stageTime,
    type GeBond,
    type GeRaw,
} from '../plugin/goldeneye-007/source.js';
import { console64 } from './console.js';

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
        ['the next stage loading under a stale camera', { ...IN_DAM, bond: { ...BOND, position: undefined } }, { phase: 'loading', locationId: 'dam', counters: {}, inventory: [], objectives: {} }],
        ['the next stage loading under a stale exit cinema', { ...IN_DAM, cameraMode: C.CAMERAMODE_POSEND, bond: { ...BOND, position: undefined } }, { phase: 'loading' }],
        ['the cast roll after the credits', { ...MENUS, menu: C.MENU_DISPLAY_CAST, selectedStage: C.LEVELID_CUBA }, { phase: 'cutscene', locationId: 'credits' }],
        /* the attract demo replays a real stage with its own save and difficulty */
        ['the attract demo', { ...IN_DAM, demo: true, completed: [7] }, { phase: 'title', locationId: 'menus', inventory: [], counters: {}, objectives: {} }],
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
        [C.DIFFICULTY_AGENT, { objective_a: 'complete' }],
        [C.DIFFICULTY_SECRET, { objective_a: 'complete', objective_b: 'incomplete' }],
        [C.DIFFICULTY_00, { objective_a: 'complete', objective_b: 'incomplete', objective_c: 'failed' }],
    ])('letters the objectives difficulty %i lists', (difficulty, objectives) => {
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
        const completed = completedFromSaves(byte, 1);
        expect(completed?.slice(0, 3)).toEqual([1 << C.DIFFICULTY_AGENT, 1 << C.DIFFICULTY_SECRET, 0]);
        expect(completed).toHaveLength(20);
    });

    it.each([
        ['a folder with no save', 2],
        ['no folder', -1],
        /* the attract demo's save sits in the sixth slot under folder 100 */
        ['the demo folder', C.RAMROM_FOLDERNUM],
    ])('reads no save for %s', (_, folder) => {
        const byte = saveBlock([{ slot: 0, flags: 1, times: packTimes([]) }]);
        expect(completedFromSaves(byte, folder)).toBeUndefined();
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
        expect(geSource.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'in_stage',
            locationId: 'facility',
            difficulty: '00_agent',
            equipped: 'item_klobb',
            inventory: ['item_klobb', 'item_knife'],
            flags: { dualWield: true },
            counters: { health: 100, armour: 25, ammo: 20, ammoReserve: 100 },
            position: { x: 100, y: -50, z: 25, headingDeg: 180 },
            objectives: { objective_a: 'complete' },
            flagSets: { completed: expect.arrayContaining([1 << C.DIFFICULTY_AGENT]) },
        });
    });

    it('reads the stage as loading while g_CurrentPlayer points outside RAM', () => {
        const c = console64('NGEE.0');
        c.write(S.g_StageNum, 4, C.LEVELID_DAM);
        c.write(S.current_menu, 4, C.MENU_RUN_STAGE);
        c.write(S.g_CameraMode, 4, C.CAMERAMODE_FP);
        c.write(S.selected_folder_num, 4, -1);
        expect(geSource.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'loading',
            locationId: 'dam',
            counters: {},
            position: null,
            inventory: [],
        });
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
        expect(geSource.createSession(c.memory)?.poll()).toMatchObject({ phase: 'loading', locationId: 'facility', counters: {}, equipped: null });
    });
});
