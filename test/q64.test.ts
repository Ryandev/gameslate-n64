import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from '../plugin/quest-64/addresses.js';
import { q64Pack } from '../plugin/quest-64/pack.js';
import { MODE, q64Source, q64State, type Q64Raw } from '../plugin/quest-64/source.js';
import fs from 'node:fs';
import { BOSSES_BEATEN, Q64_BOSSES } from '../plugin/quest-64/bosses.js';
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
    /* live: x -26, floor height 4, z 0, facing the Abbott (+x, rot.y π/2) */
    pos: [-26, 4, 0],
    heading: Math.PI / 2,
    npcs: [],
    enemies: [],
    bossesBeaten: 0,
};

describe('Quest 64', () => {
    it.each([
        /* route 2026-12-01: the daemon keeps a room only inside position (types.ts Position3D) */
        [
            'play',
            RAW,
            {
                phase: 'in_stage',
                locationId: 'monastery',
                position: { x: -26, y: 4, z: 0, headingDeg: 90, roomId: 17 },
                flags: { messageBox: false },
            },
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
        /* Title Screen Load/Delete menu sets gGameMode = 2 (PAUSED) with gGameState = 0x160 (0x40 set) and gNextMap = -1 */
        ['the title Controller Pak menu', { ...RAW, mode: MODE.PAUSED, state: 0x160, map: -1 }, { phase: 'menu', locationId: 'menus', position: null }],
        /* Door/warp transitions set gGameState |= 0x40 until map DMA, posrot, NPCs and enemies all finish */
        ['a map transition in flight', { ...RAW, mode: MODE.GAMEPLAY, state: 0x40 }, { phase: 'loading', locationId: 'menus', position: null }],
    ])('reads %s', (_, raw, expected) => {
        expect(q64State(raw, 0)).toMatchObject(expected);
    });

    it('declares map_2d capability on the live source', () => {
        expect(q64Source.capabilities).toContain('map_2d');
    });

    /* live, 2026-12-01, Melrode (map 0, submap 0): villagers stood in its streets */
    it("puts the submap's people and a battle's monsters in the room Brian is in", () => {
        const state = q64State(
            {
                ...RAW,
                map: 0,
                submap: 0,
                npcs: [{ pos: [15, 30, -233], heading: Math.PI / 2 }],
                enemies: [{ pos: [100, 0, 200], heading: -Math.PI }],
            },
            0,
        );
        expect(state.npcs).toEqual([{ id: 'npc-0', label: 'Villager', x: 15, y: 30, z: -233, headingDeg: 90, roomId: 0 }]);
        expect(state.enemies).toEqual([{ id: 'monster-0', label: 'Monster', x: 100, y: 0, z: 200, headingDeg: -180, roomId: 0 }]);
    });

    it('shows nobody on the title', () => {
        const state = q64State({ ...RAW, mode: MODE.TITLE, npcs: [{ pos: [1, 2, 3], heading: 0 }] }, 0);
        expect(state.npcs).toBeUndefined();
        expect(state.enemies).toBeUndefined();
        expect(state.position).toBeNull();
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
        /* 0x80084EE4 / 0x80084EE8 (named gNextMap / gNextSubmap in symbol_addrs.txt) hold the active
         * loaded map/submap; 0x80084EEC / 0x80084EF0 get overwritten to 0 after resting at an inn */
        c.write(0x80084ee4, 4, 2);
        c.write(0x80084ee8, 4, 3);
        c.write(0x80084eec, 4, 0);
        c.write(0x80084ef0, 4, 0);
        c.write(p + O['PlayerMainData.currHP'], 2, 41);
        c.write(p + O['PlayerMainData.maxHP'], 2, 62);
        c.write(p + O['PlayerMainData.exp'], 4, 1234);
        c.write(p + O['PlayerMainData.elements'], 4, 0x02010301);
        c.writeFloat(S.gPlayerData1 + O['PlayerPosData.posrot'], 1.5);
        c.writeFloat(S.gPlayerData1 + O['PlayerPosData.posrot.rot.y'], Math.PI);
        c.write(BOSSES_BEATEN, 1, 0b1000_0101);
        expect(q64Source.createSession(c.memory)?.poll()).toMatchObject({
            flags: { boss0Beaten: true, boss1Beaten: false, boss2Beaten: true, boss6Beaten: false, boss7Beaten: true },
            phase: 'in_stage',
            locationId: 'holy-plain',
            position: { x: 1.5, headingDeg: expect.closeTo(180, 3), roomId: 3 },
            counters: { hp: 41, maxHp: 62, exp: 1234, spirits: 7 },
            npcs: [],
            enemies: [],
        });
    });

    /* gNPCData's slots (0x84 each, PosRot at +0x14) as func_800080E8 fills them, counted by D_8007BCE4 */
    it('reads as many people as the game counts', () => {
        const c = console64('NETE.0');
        c.write(S.gGameMode, 2, MODE.GAMEPLAY);
        c.write(0x8007bce4, 4, 2);
        for (const [i, x] of [[0, 15], [1, 31], [2, 99]] as const) {
            c.writeFloat(S.gNPCData + i * 0x84 + 0x14, x);
            c.writeFloat(S.gNPCData + i * 0x84 + 0x1c, -233);
            c.writeFloat(S.gNPCData + i * 0x84 + 0x24, Math.PI / 2);
        }
        expect(q64Source.createSession(c.memory)?.poll()?.npcs?.map(n => [n.x, n.z, Math.round(n.headingDeg ?? NaN)])).toEqual([
            [15, -233, 90],
            [31, -233, 90],
        ]);
    });

    /* D_8007C998: six EnemyAction slots; func_80008C20 runs D_8007C990 live ones, skipping slots
     * whose battleData.monster_id is -1 */
    it('reads the live monsters, skipping empty slots', () => {
        const c = console64('NETE.0');
        c.write(S.gGameMode, 2, MODE.GAMEPLAY);
        const slot = (i: number) => 0x8007c998 + i * SIZES.EnemyAction + O['EnemyAction.battleData'];
        for (let i = 0; i < 6; i++) c.write(slot(i) + O['MonsterBattleData.monster_id'], 2, -1);
        c.write(0x8007c990, 4, 2);
        for (const [i, x] of [[1, 10], [3, 30], [4, 40]] as const) {
            c.write(slot(i) + O['MonsterBattleData.monster_id'], 2, 5);
            c.writeFloat(slot(i) + O['MonsterBattleData.posrot'], x);
        }
        expect(q64Source.createSession(c.memory)?.poll()?.enemies?.map(e => e.x)).toEqual([10, 30]);
    });

    it('refuses a count bigger than the slots', () => {
        const c = console64('NETE.0');
        c.write(0x8007c990, 4, 7);
        expect(() => q64Source.createSession(c.memory)?.poll()).toThrow(/7 monsters in 6 slots/);
    });

    it('turns each beaten-boss bit into its mission, named by its map', () => {
        const state = q64State({ ...RAW, bossesBeaten: 0b0010_0001 }, 0);
        const done = q64Pack.catalogue.missions.filter(m => m.done && evaluate(m.done, state) === 'met');
        expect(done.map(m => m.title)).toEqual(['Beat the boss of Connor Fortress', 'Beat the first boss of Brannoch Castle']);
        expect(q64Pack.catalogue.missions.map(m => m.title)).toContain('Beat the second boss of Brannoch Castle');
        expect(q64Pack.describeState?.(state)[1]).toBe('2 of 8 bosses beaten');
    });

    it('gives no state when the beaten-boss byte cannot be read', () => {
        const c = console64('NETE.0');
        c.write(S.gGameMode, 2, MODE.GAMEPLAY);
        const memory = { ...c.memory, read: (address: bigint, n: number) => (address === BigInt(BOSSES_BEATEN) ? null : c.memory.read(address, n)) };
        expect(q64Source.createSession(memory)?.poll()).toBeNull();
    });

    it('has no boss flags outside play', () => {
        expect(q64State({ ...RAW, mode: MODE.TITLE, bossesBeaten: 0xff }, 0).flags).toEqual({});
    });
});

const romPath = process.env['Q64_ROM'];

/* the boss table in bosses.ts is gBossData as the US ROM holds it (0xD873A0: u16 map, u16 submap, u16 bossNumber, 0x18 bytes each), and D_8004D740 (ROM 0x4E340) gives boss i bit 1 << i */
describe.skipIf(!romPath)('Quest 64 US ROM boss table', () => {
    it('matches gBossData and the bit masks', () => {
        if (!romPath) throw new Error('Q64_ROM is not set');
        const rom = fs.readFileSync(romPath);
        const GBOSSDATA_ROM = 0xd873a0;
        const BOSS_BYTES = 0x18;
        expect(Q64_BOSSES.map(b => [rom.readUInt16BE(GBOSSDATA_ROM + b.index * BOSS_BYTES), rom.readUInt16BE(GBOSSDATA_ROM + b.index * BOSS_BYTES + 2)])).toEqual(
            Q64_BOSSES.map(b => [b.map, b.submap]),
        );
        expect([...rom.subarray(0x4e340, 0x4e348)]).toEqual(Q64_BOSSES.map(b => 1 << b.index));
    });
});
