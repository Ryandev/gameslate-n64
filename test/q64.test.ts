import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SYMBOLS as S } from '../plugin/quest-64/addresses.js';
import { q64Pack } from '../plugin/quest-64/pack.js';
import { MODE, q64Source, q64State, type Q64Raw } from '../plugin/quest-64/source.js';
import { console64 } from './console.js';

/* live, 2026-11-30: a new game in the Abbott's chamber; the status screen showed HP 50/50,
 * MP 15/15, Def 4, Agi 5 */
const RAW: Q64Raw = {
    mode: MODE.GAMEPLAY,
    state: 0,
    map: C.MAP_MONASTERY,
    submap: C.SUBMAP_ABBOTS_CHAMBER,
    day: 1,
    hp: 50,
    maxHp: 50,
    mp: 15,
    maxMp: 15,
    agility: 5,
    defense: 4,
    exp: 0,
    elements: [1, 1, 1, 1],
    pos: [-26, 0, 4],
};

describe('Quest 64', () => {
    it.each([
        /* route 2026-12-01: the daemon keeps a room only inside position (types.ts Position3D) */
        [
            'play',
            RAW,
            { phase: 'in_stage', locationId: 'monastery', position: { x: -26, y: 0, z: 4, roomId: 17 }, flags: { messageBox: false } },
        ],
        /* live: gGameState read 2 while the Abbott spoke; item-found messages set it too */
        ['a conversation', { ...RAW, state: 2 }, { phase: 'in_stage', flags: { messageBox: true } }],
        ['the pause menu', { ...RAW, mode: MODE.PAUSED }, { phase: 'paused', locationId: 'monastery' }],
        /* live: boot reads mode 4 (the intro) with the Abbott's chamber already set */
        ['the intro', { ...RAW, mode: MODE.SPLASH }, { phase: 'title', locationId: 'menus', counters: {} }],
        ['the title', { ...RAW, mode: MODE.TITLE }, { phase: 'title', locationId: 'menus', counters: {} }],
        ['the credits', { ...RAW, mode: MODE.CREDITS }, { phase: 'cutscene', locationId: 'menus' }],
        ['before the first mode is set', { ...RAW, mode: 0 }, { phase: 'loading' }],
        ['the last map', { ...RAW, map: C.MAP_NEPTY }, { locationId: 'nepty' }],
        ['a map past the table', { ...RAW, map: 99 }, { locationId: 'map-99' }],
    ])('reads %s', (_, raw, expected) => {
        expect(q64State(raw, 0)).toMatchObject(expected);
    });

    it('counts the status screen and the spirit total', () => {
        expect(q64State({ ...RAW, elements: [3, 1, 2, 1] }, 0).counters).toMatchObject({
            hp: 50,
            maxHp: 50,
            mp: 15,
            maxMp: 15,
            agility: 5,
            defense: 4,
            exp: 0,
            spirits: 7,
        });
    });

    it('describes the place by name', () => {
        expect(q64Pack.describeState?.(q64State(RAW, 0))[0]).toBe('at Monastery, day 1');
    });

    it("reads the console at the decomp's addresses", () => {
        const c = console64('NETE.0');
        const p = S.gPlayerMainData;
        c.write(S.gGameMode, 2, MODE.GAMEPLAY);
        c.write(S.gCurrentMap, 4, 2);
        c.write(S.gCurrentSubmap, 4, 3);
        c.write(p + O['PlayerMainData.currHP'], 2, 41);
        c.write(p + O['PlayerMainData.maxHP'], 2, 62);
        c.write(p + O['PlayerMainData.exp'], 4, 1234);
        c.write(p + O['PlayerMainData.elements'], 4, 0x02010301);
        c.writeFloat(S.gPlayerData1 + O['PlayerPosData.posrot'], 1.5);
        expect(q64Source.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'in_stage',
            locationId: 'holy-plain',
            position: { x: 1.5, roomId: 3 },
            counters: { hp: 41, maxHp: 62, exp: 1234, spirits: 7 },
        });
    });
});
