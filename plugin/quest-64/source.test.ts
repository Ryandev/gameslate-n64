import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { q64Pack } from './pack.js';
import { EMPTY_SLOT, heldCounter, Q64_ITEMS } from './items.js';
import { MODE, q64Source, q64State, type Q64Raw } from './source.js';
import fs from 'node:fs';
import { BOSSES_BEATEN, Q64_BOSSES } from './bosses.js';
import { console64 } from '../fake-console.js';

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
    expStep: 100,
    elements: [1, 1, 1, 1],
    /* live: x -26, floor height 4, z 0, facing the Abbott (+x, rot.y π/2) */
    pos: [-26, 4, 0],
    heading: Math.PI / 2,
    npcs: [],
    enemies: [],
    bossesBeaten: 0,
    /* func_80021170 fills gInventory with 0xFF for a new game */
    pouch: Array<number>(C.INVENTORY_BYTES).fill(EMPTY_SLOT),
};

const pouchWith = (...codes: number[]) => [...codes, ...Array<number>(C.INVENTORY_BYTES - codes.length).fill(EMPTY_SLOT)];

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
                enemies: [{ pos: [100, 0, 200], heading: -Math.PI, hp: 7, maxHp: 9, slot: 0, boss: false }],
            },
            0,
        );
        expect(state.npcs).toEqual([{ id: 'npc-0', label: 'Villager', x: 15, y: 30, z: -233, headingDeg: 90, roomId: 0 }]);
        expect(state.enemies).toEqual([{ id: 'monster-0', label: 'Monster', x: 100, y: 0, z: 200, headingDeg: -180, roomId: 0, health: { left: 7, full: 9 } }]);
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
            c.write(slot(i) - O['EnemyAction.battleData'] + O['EnemyAction.currHP'], 2, 1);
            c.write(slot(i) - O['EnemyAction.battleData'] + O['EnemyAction.monBaseData'], 4, 0x8020e6f0 | 0);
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

    it.each([
        ['an empty pouch', pouchWith(), []],
        /* the menu lists slots in order, so the first held comes first; a stack shows once */
        ['potions, bread and a key', pouchWith(3, 3, 1, 25), ['healing-potion', 'fresh-bread', 'dark-gaol-key']],
        /* code 0 is Spirit light, not an empty slot */
        ['Spirit light', pouchWith(0), ['spirit-light']],
        ['a gap between items', [EMPTY_SLOT, 6, EMPTY_SLOT, 6, ...pouchWith()].slice(0, C.INVENTORY_BYTES), ['mint-leaves']],
    ])('reads %s from gInventory', (_name, pouch, inventory) => {
        expect(q64State({ ...RAW, pouch }, 0).inventory).toEqual(inventory);
    });

    /* codes 26..31 point at the name table's empty strings; nothing past 31 has a name at all */
    /* HACKED-02, decided 2026-12-17: a hacked save's code past the items is sent raw, for that slot alone (fail-loud.md) */
    it.each([26, 31, 32, 0xfe])('sends pouch code %i, which names no item, raw and keeps the rest of the state', code => {
        const state = q64State({ ...RAW, pouch: pouchWith(code) }, 0);
        expect(state).not.toBeNull();
        expect(state.inventory).toContain(`item-${code}`);
        expect(state.counters).toMatchObject({ [`held_item-${code}`]: 1, hp: RAW.hp });
        expect(q64Pack.describeState?.(state)?.join(' ')).toContain(`item #${code}`);
    });

    /* the pause menu is where the player opens the pouch */
    it('shows the pouch while paused', () => {
        expect(q64State({ ...RAW, mode: MODE.PAUSED, pouch: pouchWith(3) }, 0).inventory).toEqual(['healing-potion']);
    });

    it.each([
        ['the title', { mode: MODE.TITLE }],
        /* the title's Controller Pak menu runs before a save fills the pouch */
        ['the title Controller Pak menu', { mode: MODE.PAUSED, state: 0x160, map: -1 }],
        ['a map transition', { state: 0x40 }],
    ])('reads no pouch on %s', (_name, over) => {
        /* left out (not tracked), not an empty pouch */
        expect(q64State({ ...RAW, ...over, pouch: pouchWith(3, 0xfe) }, 0)).not.toHaveProperty('inventory');
    });

    it('lists the pouch for the AI in menu order and lays every item out in the grid', () => {
        expect(q64Pack.describeState?.(q64State({ ...RAW, pouch: pouchWith(9, 4, 4) }, 0))[3]).toBe("pouch: Celine's bell, Dragon's potion ×2");
        expect(q64Pack.describeState?.(q64State(RAW, 0))[3]).toBe('the pouch is empty');
        /* an unread pouch says nothing, not "empty" */
        const { inventory: _, ...unread } = q64State(RAW, 0);
        expect(q64Pack.describeState?.(unread)).toHaveLength(3);
        const grid = q64Pack.catalogue.inventoryLayouts.find(l => l.id === 'pouch');
        expect(grid).toMatchObject({ kind: 'slotGrid', slots: Q64_ITEMS.map(i => i.id) });
        expect(new Set(Q64_ITEMS.map(i => i.id)).size).toBe(26);
    });

    it('counts how many slots hold each held item, and nothing for an item not held', () => {
        const counters = q64State({ ...RAW, pouch: pouchWith(3, 3, 1, 3) }, 0).counters ?? {};
        expect(Object.fromEntries(Object.entries(counters).filter(([k]) => k.startsWith('held_')))).toEqual({
            [heldCounter('healing-potion')]: 3,
            [heldCounter('fresh-bread')]: 1,
        });
        expect(q64Pack.catalogue.items.every(i => i.count === heldCounter(i.id))).toBe(true);
    });

    it("refuses to describe a held item whose count wasn't read", () => {
        const state = q64State({ ...RAW, pouch: pouchWith(3) }, 0);
        const { [heldCounter('healing-potion')]: _, ...counters } = state.counters ?? {};
        expect(() => q64Pack.describeState?.({ ...state, counters })).toThrow('holds healing-potion but not how many');
    });

    it("reads no counts outside a game, so a slot's count isn't a stale one", () => {
        expect(q64State({ ...RAW, mode: MODE.TITLE, pouch: pouchWith(3) }, 0).counters).toEqual({});
    });

    it('refuses to describe an item it does not know', () => {
        expect(() => q64Pack.describeState?.({ ...q64State(RAW, 0), inventory: ['moon-stone'] })).toThrow('unknown item "moon-stone"');
    });

    it('reads the pouch from the console', () => {
        const c = console64('NETE.0');
        c.write(S.gGameMode, 2, MODE.GAMEPLAY);
        for (let i = 0; i < C.INVENTORY_BYTES; i++) c.write(S.gInventory + i, 1, EMPTY_SLOT);
        c.write(S.gInventory, 1, 5);
        /* the last slot: func_80021214 calls the pouch full when it holds an item */
        c.write(S.gInventory + C.INVENTORY_BYTES - 1, 1, 5);
        expect(q64Source.createSession(c.memory)?.poll()?.inventory).toEqual(['dew-drop']);
    });

    it('gives no state when the pouch cannot be read', () => {
        const c = console64('NETE.0');
        c.write(S.gGameMode, 2, MODE.GAMEPLAY);
        const memory = { ...c.memory, read: (address: bigint, n: number) => (address === BigInt(S.gInventory) ? null : c.memory.read(address, n)) };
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

/* items.ts's names are the item-name table as the US ROM holds it: 32 pointers at 0x803A9954, in
 * the block the boot copies from ROM 0xD77380 to 0x80399AB0. Each name is 0xA0 0xC0, then letters
 * (0..25 small, 0x81 n a capital, 0x82 0x1A an apostrophe, 0x7F a space), then 0xFF. */
describe.skipIf(!romPath)('Quest 64 US ROM item names', () => {
    const BLOCK_ROM = 0xd77380;
    const BLOCK_RAM = 0x80399ab0;
    const NAMES_RAM = 0x803a9954;
    const NAME_SLOTS = 32;
    const toRom = (ram: number) => ram - BLOCK_RAM + BLOCK_ROM;
    const A = 'a'.charCodeAt(0);

    function nameAt(rom: Buffer, ram: number): string {
        let o = toRom(ram);
        expect([rom[o], rom[o + 1]]).toEqual([0xa0, 0xc0]);
        o += 2;
        let out = '';
        for (let b = rom[o]; b !== 0xff; b = rom[++o]) {
            if (b === undefined) throw new Error('name runs off the ROM');
            if (b === 0x81) out += String.fromCharCode(A + (rom[++o] ?? 0)).toUpperCase();
            else if (b === 0x82 && rom[o + 1] === 0x1a) {
                out += "'";
                o++;
            }
            else if (b === 0x7f) out += ' ';
            else if (b < 26) out += String.fromCharCode(A + b);
            else throw new Error(`unexpected text byte ${b.toString(16)}`);
        }
        return out;
    }

    it('matches the name table, then six empty names', () => {
        if (!romPath) throw new Error('Q64_ROM is not set');
        const rom = fs.readFileSync(romPath);
        const names = Array.from({ length: NAME_SLOTS }, (_, i) => nameAt(rom, rom.readUInt32BE(toRom(NAMES_RAM) + i * 4)));
        expect(names).toEqual([...Q64_ITEMS.map(i => i.label.replace("'s", "'S")), '', '', '', '', '', '']);
    });
});
