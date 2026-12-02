import { describe, expect, it } from 'vitest';
import { fighterName, ssbSource, ssbState, stageId, type SsbPlayer, type SsbRaw } from '../plugin/smash-bros-64/source.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from '../plugin/smash-bros-64/addresses.js';
import { console64 } from './console.js';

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
        [25, 'Polygon Ness'],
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
});
