import { describe, expect, it } from 'vitest';
import { fighterName, ssbSource, ssbState, stageId, stageRoom, type SsbPlayer, type SsbRaw } from './source.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { console64 } from '../fake-console.js';

const MARIO: SsbPlayer = { pkind: 0, fkind: 0, stocks: 2, falls: 0, kos: 1, damage: 42 };
const CPU_FOX: SsbPlayer = { pkind: 1, fkind: 1, stocks: 1, falls: 1, kos: 0, damage: 120 };
const EMPTY: SsbPlayer = { pkind: 2, fkind: 0, stocks: -1, falls: 0, kos: 0, damage: 0 };
const BATTLE = { gkind: 0, rules: 0x2, timeLimit: 3, timeRemain: 0, players: [MARIO, CPU_FOX, EMPTY, EMPTY] };
const VS: SsbRaw = { scene: C.nSCKindVSBattle, scenePrev: C.nSCKindModeSelect, battlePointer: S.gSCManagerVSBattleState, battle: BATTLE, player: 0 };

describe('Super Smash Bros.', () => {
    it.each([
        ['a VS battle', VS, { phase: 'in_stage', locationId: 'peachs-castle', variant: 'vs' }],
        ['the 1P game', { ...VS, scene: C.nSCKind1PGame }, { phase: 'in_stage', variant: '1p' }],
        ['the title', { ...VS, scene: C.nSCKindTitle }, { phase: 'title', locationId: 'menus', counters: {} }],
        /* the opening movies point the battle state at their own staged fights */
        ['an opening movie', { ...VS, scene: C.nSCKindOpeningRoom + 3 }, { phase: 'title', counters: {} }],
        ['the auto-demo', { ...VS, scene: C.nSCKindAutoDemo }, { phase: 'title', counters: {} }],
        ['the mode select', { ...VS, scene: C.nSCKindModeSelect }, { phase: 'menu' }],
        ['the ending', { ...VS, scene: C.nSCKindEnding }, { phase: 'cutscene' }],
        /* the 1P battle runs with scene Title after the intro (sc1pintro.c); live 2026-11-30 */
        [
            'a 1P Game battle (scene Title, after the intro)',
            { ...VS, scene: C.nSCKindTitle, scenePrev: C.nSCKind1PIntro, battlePointer: S.gSCManager1PGameBattleState },
            { phase: 'in_stage', variant: '1p', locationId: 'peachs-castle' },
        ],
        [
            'the real title, with the 1P state left behind',
            { ...VS, scene: C.nSCKindTitle, scenePrev: C.nSCKindOpeningNewcomers, battlePointer: S.gSCManager1PGameBattleState },
            { phase: 'title', counters: {} },
        ],
    ])('reads %s', (_, raw, expected) => {
        expect(ssbState(raw, 0)).toMatchObject(expected);
        /* the pack reads no item list anywhere: inventory is left out (not tracked), not "holds nothing" */
        expect(ssbState(raw, 0)).not.toHaveProperty('inventory');
    });

    /* review, 2026-11-30: each of these was wrong before (sc1pchallenger.c, sc1pmanager.c, ifcommon.c) */
    const ONE_P = { ...VS, scene: C.nSCKindTitle, scenePrev: C.nSCKind1PIntro, battlePointer: S.gSCManager1PGameBattleState };
    it('reads a challenger fight as a 1P battle', () => {
        expect(ssbState({ ...ONE_P, scenePrev: C.nSCKind1PChallenger }, 0)).toMatchObject({ phase: 'in_stage', variant: '1p' });
    });

    it.each([
        ['out of stocks', { ...ONE_P, battle: { ...BATTLE, players: [{ ...MARIO, stocks: -1 }, CPU_FOX, EMPTY, EMPTY] } }],
        ['out of time', { ...ONE_P, battle: { ...BATTLE, rules: 0x9, timeLimit: 3, timeRemain: 0 } }],
    ])("reads the Continue screen after a lost 1P stage (%s) as a menu, not the battle", (_, raw) => {
        expect(ssbState(raw, 0)).toMatchObject({ phase: 'menu', counters: {} });
    });

    it('shows no time left when the time limit is infinite', () => {
        const endless = { ...ONE_P, battle: { ...BATTLE, rules: 0x9, timeLimit: C.SCBATTLE_TIMELIMIT_INFINITE, timeRemain: 360000 } };
        expect(ssbState(endless, 0).counters).not.toHaveProperty('timeLeft');
    });

    it('shows no stocks in a timed match, where they never go down', () => {
        const timed = { ...VS, battle: { ...BATTLE, rules: 0x1, timeLimit: 3, timeRemain: 3600 } };
        expect(ssbState(timed, 0).counters).not.toHaveProperty('p1Stocks');
        expect(ssbState(timed, 0).counters).toMatchObject({ p1Damage: 42, timeLeft: 60 });
    });

    it.each([
        [12, 'Master Hand'],
        [13, 'Metal Mario'],
        [14, 'Polygon Mario'],
        [23, 'Polygon Pikachu'],
        /* the secret four's polygons fight before they're unlocked (the polygon team): unnamed (SSBREF-04) */
        [18, 'Fighting Polygon'],
        [21, 'Fighting Polygon'],
        [24, 'Fighting Polygon'],
        [25, 'Fighting Polygon'],
        [26, 'Giant Donkey Kong'],
        [99, undefined],
    ])('names fighter kind %i', (kind, name) => {
        expect(fighterName(kind)).toBe(name);
    });

    it('counts each port in the battle and leaves empty ports out', () => {
        const counters = ssbState(VS, 0).counters ?? {};
        expect(counters).toMatchObject({ p1Fighter: 0, p1Damage: 42, p1Stocks: 3, p1Kos: 1, p2Fighter: 1, p2Damage: 120 });
        expect(counters).not.toHaveProperty('p3Damage');
        expect(counters).not.toHaveProperty('timeLeft');
        expect(ssbState(VS, 0).flags).toMatchObject({ p1Cpu: false, p2Cpu: true });
    });

    it('shows the time left in a timed battle, in seconds', () => {
        const timed = { ...VS, battle: { ...BATTLE, rules: 0x1, timeLimit: 3, timeRemain: 60 * 90 + 1 } };
        expect(ssbState(timed, 0).counters).toMatchObject({ timeLeft: 91 });
    });

    it.each([
        [8, 'mushroom-kingdom'],
        [16, 'final-destination'],
        [17, 'break-the-targets'],
        [29, 'board-the-platforms'],
        [99, 'stage-99'],
    ])('names stage %i', (gkind, id) => {
        expect(stageId(gkind)).toBe(id);
    });

    it("reads the battle through gSCManagerBattleState's pointer", () => {
        const c = console64('NALE.0');
        const battle = 0x80200000;
        c.write(S.gSCManagerSceneData + O['SCCommonData.scene_curr'], 1, C.nSCKindVSBattle);
        c.write(S.gSCManagerBattleState, 4, battle);
        c.write(battle + O['SCBattleState.gkind'], 1, 6);
        const p2 = battle + O['SCBattleState.players'] + SIZES.SCPlayerData;
        c.write(p2 + O['SCPlayerData.pkind'], 1, 0);
        c.write(p2 + O['SCPlayerData.fkind'], 1, 8);
        c.write(p2 + O['SCPlayerData.stock_damage_all'], 4, 77);
        expect(ssbSource.createSession(c.memory)?.poll()).toMatchObject({
            locationId: 'dream-land',
            counters: { p2Fighter: 8, p2Damage: 77 },
        });
    });

    describe('stage map', () => {
        const ON = { ...MARIO, body: { x: 120, y: 300, lr: -1 } };
        const FOX_ON = { ...CPU_FOX, body: { x: -400, y: 0, lr: 1 } };
        const MAPPED: SsbRaw = { ...VS, battle: { ...BATTLE, players: [ON, FOX_ON, EMPTY, EMPTY] } };

        it("follows the human port and shows the others as fighters on the map (+y up, so z is -y)", () => {
            expect(ssbState(MAPPED, 0)).toMatchObject({
                position: { x: 120, y: 300, z: -300, headingDeg: 270, roomId: 0 },
                enemies: [{ id: 'p2', label: 'P2 Fox', x: -400, y: 0, z: -0, headingDeg: 90, roomId: 0 }],
            });
        });

        it("follows the 1P game's own port, not the first human", () => {
            const raw = { ...MAPPED, scene: C.nSCKind1PGame, player: 1 };
            expect(ssbState(raw, 0)).toMatchObject({ position: { x: -400 }, enemies: [{ id: 'p1', label: 'P1 Mario' }] });
        });

        it.each([
            [0, 0],
            [16, 0],
            [17, 0],
            [20, 3],
            [29, 0],
            [40, 11],
        ])('draws stage %i on map room %i (a bonus stage has a room per fighter)', (gkind, room) => {
            expect(stageRoom(gkind)).toBe(room);
        });

        it('shows items by name, drops a kind outside ITKind, and has no position outside a battle', () => {
            const raw = { ...MAPPED, items: [{ kind: 4, gobj: 0x80310000, x: 10, y: 20, lr: 1 }, { kind: 99, gobj: 0x80320000, x: 0, y: 0, lr: 1 }] };
            expect(ssbState(raw, 0).npcs).toEqual([
                { id: 'item-80310000', label: 'Maxim Tomato', x: 10, y: 20, z: -20, headingDeg: 90, roomId: 0 },
            ]);
            expect(ssbState({ ...raw, scene: C.nSCKindModeSelect }, 0)).toMatchObject({ position: null });
            expect(ssbState({ ...raw, scene: C.nSCKindModeSelect }, 0)).not.toHaveProperty('npcs');
        });
    });

    it('reads unlocks once the save has loaded, and leaves them untracked before', () => {
        /* Luigi (bit 0) and Item Switch (bit 6), LBBackupUnlock in lbdef.h */
        const flags = ssbState({ ...VS, scene: C.nSCKindModeSelect, unlockMask: 0x41 }, 0).flags;
        expect(flags).toMatchObject({ unlock_luigi: true, unlock_ness: false, unlock_item_switch: true });
        expect(ssbState({ ...VS, scene: C.nSCKindModeSelect }, 0).flags).not.toHaveProperty('unlock_luigi');
    });

    /* review 2026-12-04: the save's records sit beside a battle's counters, not in place of them */
    const KIRBY_RECORDS = Array.from({ length: 12 }, (_, i) => (i === 8 ? { complete: true, targets: 4, platforms: 0 } : { complete: false, targets: 0, platforms: 0 }));
    it('keeps the 1P records during a battle, beside the battle counters', () => {
        expect(ssbState({ ...VS, records: KIRBY_RECORDS }, 0)).toMatchObject({
            flags: { cleared1p_kirby: true, p2Cpu: true },
            counters: { targets_kirby: 4, p1Damage: 42 },
        });
    });

    it('shows no battle counters off the stage, only the records', () => {
        const counters = ssbState({ ...VS, scene: C.nSCKindModeSelect, records: KIRBY_RECORDS }, 0).counters;
        expect(counters).toHaveProperty('targets_kirby', 4);
        expect(Object.keys(counters ?? {}).filter(k => /^p\d|^timeLeft$/.test(k))).toEqual([]);
    });

    it("reads each fighter's 1P record from the save, and none before it has loaded", () => {
        const c = console64('NALE.0');
        c.write(S.gSCManagerSceneData + O['SCCommonData.scene_curr'], 1, C.nSCKindModeSelect);
        c.write(S.gSCManagerBattleState, 4, 0);
        const poll = () => ssbSource.createSession(c.memory)?.poll();
        expect(poll()?.flags).not.toHaveProperty('cleared1p_kirby');
        expect(poll()?.counters).not.toHaveProperty('targets_kirby');
        c.write(S.gSCManagerBackupData + O['LBBackupData.signature'], 2, 666);
        const record = (i: number) => S.gSCManagerBackupData + O['LBBackupData.spgame_records'] + i * SIZES.LBBackup1PRecord;
        /* Kirby (8) cleared, 4 targets, 9 platforms; Fox (1) 10 targets only */
        c.write(record(8) + O['LBBackup1PRecord.is_spgame_complete'], 1, 1);
        c.write(record(8) + O['LBBackup1PRecord.bonus1_task_count'], 1, 4);
        c.write(record(8) + O['LBBackup1PRecord.bonus2_task_count'], 1, 9);
        c.write(record(1) + O['LBBackup1PRecord.bonus1_task_count'], 1, 10);
        expect(poll()).toMatchObject({
            flags: { cleared1p_kirby: true, cleared1p_fox: false },
            counters: { targets_kirby: 4, platforms_kirby: 9, targets_fox: 10, platforms_fox: 0 },
        });
    });

    /* review 2026-12-04: a save whose signature reads but whose records don't is a bad mapping, not "not loaded" */
    it("throws when the save's signature reads but its 1P records don't", () => {
        const c = console64('NALE.0');
        c.write(S.gSCManagerBackupData + O['LBBackupData.signature'], 2, 666);
        const records = BigInt(S.gSCManagerBackupData + O['LBBackupData.spgame_records']);
        const memory = { ...c.memory, read: (address: bigint, n: number) => (address === records ? null : c.memory.read(address, n)) };
        expect(() => ssbSource.createSession(memory)?.poll()).toThrow(/signature read but its 1P records did not/);
    });

    it('reads fighters, items and unlocks from memory', () => {
        const c = console64('NALE.0');
        const battle = 0x80200000;
        c.write(S.gSCManagerSceneData + O['SCCommonData.scene_curr'], 1, C.nSCKindVSBattle);
        c.write(S.gSCManagerBattleState, 4, battle);
        const p1 = battle + O['SCBattleState.players'];
        c.write(p1 + O['SCPlayerData.pkind'], 1, 0);
        for (let i = 1; i < 4; i++) c.write(p1 + i * SIZES.SCPlayerData + O['SCPlayerData.pkind'], 1, 2);
        /* fighter: SCPlayerData.fighter_gobj -> GObj.obj (DObj) and GObj.user_data (FTStruct) */
        const [gobj, dobj, fighter] = [0x80300000, 0x80301000, 0x80302000];
        c.write(p1 + O['SCPlayerData.fighter_gobj'], 4, gobj);
        c.write(gobj + O['GObj.obj'], 4, dobj);
        c.write(gobj + O['GObj.user_data'], 4, fighter);
        c.writeFloat(dobj + O['DObj.translate.vec.f'], -250.5);
        c.writeFloat(dobj + O['DObj.translate.vec.f'] + 4, 640);
        c.write(fighter + O['FTStruct.lr'], 4, -1);
        /* two items on the item link list; the second is hidden */
        const [item1, item2] = [0x80310000, 0x80320000];
        c.write(S.gGCCommonLinks + C.nGCCommonLinkIDItem * 4, 4, item1);
        for (const [g, kind, next, hidden] of [[item1, 7, item2, 0], [item2, 6, 0, C.GOBJ_FLAG_HIDDEN]] as const) {
            c.write(g + O['GObj.obj'], 4, g + 0x1000);
            c.write(g + O['GObj.user_data'], 4, g + 0x2000);
            c.write(g + O['GObj.link_next'], 4, next);
            c.write(g + O['GObj.flags'], 4, hidden);
            c.write(g + 0x2000 + O['ITStruct.kind'], 4, kind);
            c.writeFloat(g + 0x1000 + O['DObj.translate.vec.f'], 32);
        }
        c.write(S.gSCManagerBackupData + O['LBBackupData.signature'], 2, 666);
        c.write(S.gSCManagerBackupData + O['LBBackupData.unlock_mask'], 1, 0b1000);
        expect(ssbSource.createSession(c.memory)?.poll()).toMatchObject({
            position: { x: -250.5, y: 640, z: -640, headingDeg: 270 },
            npcs: [{ id: 'item-80310000', label: 'Beam Sword', x: 32 }],
            flags: { unlock_jigglypuff: true, unlock_luigi: false },
        });
    });
});
