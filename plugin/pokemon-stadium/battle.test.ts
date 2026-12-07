import fs from 'node:fs';
import path from 'node:path';
import { Bytes, evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES as Z, SYMBOLS } from './addresses.js';
import { BATTLE_FRAGMENT_ID, partyMemberAt, pokemonFromBytes, readBattle, setupDone } from './battle.js';
import { speciesName, stadiumPack } from './pack.js';
import { SPECIES_NAMES } from './species.js';
import { MODES, stadiumSource, stadiumState } from './source.js';
import { console64 } from '../fake-console.js';
import { rdramMemory } from '../rdram-memory.js';

const FRAGMENT_SLOT = SYMBOLS.gFragments + BATTLE_FRAGMENT_ID * Z['struct MemoryMap'];
const LOADED_AT = 0x80123360;
/* fragment62's setup flag in the loaded overlay */
const SETUP_FLAG = LOADED_AT + (SYMBOLS.D_8438E7A0 - 0x84300000);
const PARTY = SYMBOLS.D_800AE540 + O['unk_D_800AE540.unk_0004'] + O['unk_D_800AE540_0004.unk_01C'];
const member = (trainer: number, slot: number) => PARTY + trainer * Z.unk_D_800AE540_0004 + slot * Z.unk_func_80026268_arg0;
const sidePointer = (side: number) =>
    SYMBOLS.D_800AE540 + O['unk_D_800AE540.unk_1194'] + side * Z.unk_D_800AE540_1194 + O['unk_D_800AE540_1194.unk_04'];

type Mon = { species: number; hp: number; maxHp: number; level: number };
const MAGNEMITE: Mon = { species: 81, hp: 76, maxHp: 76, level: 30 };
const CATERPIE: Mon = { species: 10, hp: 88, maxHp: 88, level: 30 };

/* a console in a battle: the overlay loaded and set up (flag 1), side 0 on trainer 0's first
 * Pokémon, side 1 on trainer 1's */
function inBattle(gameState: number, sides: [Mon | null, Mon | null], setupFlag = 1) {
    const c = console64('NPOE.0');
    c.write(SYMBOLS.gCurrentGameState, 4, gameState);
    c.write(FRAGMENT_SLOT, 4, LOADED_AT);
    c.write(SETUP_FLAG, 4, setupFlag);
    [...'FRAGMENT'].forEach((ch, i) => c.write(LOADED_AT + O['Fragment.magic'] + i, 1, ch.charCodeAt(0)));
    sides.forEach((mon, side) => {
        if (!mon) return;
        const at = member(side, 0);
        c.write(at + O['unk_func_80026268_arg0.unk_00.unk_00'], 1, mon.species);
        c.write(at + O['unk_func_80026268_arg0.unk_02'], 2, mon.hp);
        c.write(at + O['unk_func_80026268_arg0.unk_24'], 1, mon.level);
        c.write(at + O['unk_func_80026268_arg0.unk_26'], 2, mon.maxHp);
        c.write(sidePointer(side), 4, at);
    });
    return c;
}

const poll = (c: ReturnType<typeof console64>) => stadiumSource.createSession(c.memory)?.poll();

describe("Pokémon Stadium's battles", () => {
    it('finds the battle overlay in its FRAGMENT_ID slot: fragment62 links at 0x84300000', () => {
        expect(BATTLE_FRAGMENT_ID).toBe(0x33);
    });

    it("reads each side's Pokémon out now as counters, and the battle as in_stage", () => {
        const state = poll(inBattle(C.STATE_GYM_LEADER_CASTLE, [MAGNEMITE, CATERPIE]));
        expect(state?.phase).toBe('in_stage');
        expect(state?.locationId).toBe('gym-leader-castle');
        expect(state?.flags).toEqual({ inBattle: true });
        expect(state?.counters).toEqual({
            p1Species: 81,
            p1Hp: 76,
            p1MaxHp: 76,
            p1Level: 30,
            p2Species: 10,
            p2Hp: 88,
            p2MaxHp: 88,
            p2Level: 30,
        });
    });

    it("tells a battle mode's menus from its battles", () => {
        const c = inBattle(C.STATE_FREE_BATTLE, [MAGNEMITE, CATERPIE]);
        expect(poll(c)?.phase).toBe('in_stage');
        /* the overlay freed: team picking or the results */
        c.write(FRAGMENT_SLOT, 4, 0);
        const menus = poll(c);
        expect(menus?.phase).toBe('menu');
        expect(menus?.flags).toEqual({ inBattle: false });
        expect(menus).not.toHaveProperty('counters');
    });

    it("reads the title screen's demo battle as the title, with its Pokémon", () => {
        const state = poll(inBattle(C.STATE_TITLE_SCREEN, [MAGNEMITE, CATERPIE]));
        expect([state?.phase, state?.locationId, state?.counters?.['p1Species']]).toEqual(['title', 'title', 81]);
        expect(state?.flags).toEqual({ inBattle: true });
        if (!state) throw new Error('the demo polls a state');
        expect(stadiumPack.describeState?.(state)).toEqual([
            'The title screen, in a battle',
            'Player 1: Magnemite, level 30, 76/76 HP',
            'Opponent: Caterpie, level 30, 88/88 HP',
        ]);
    });

    it.each([
        ['cleared after relocation', 0],
        ['still a relocation entry (R_MIPS_26), as the demo read at frame 3585', 0x84000000 | 0x1234],
    ])("leaves both sides out until fragment62 has set the battle up: flag %s", (_, flag) => {
        /* from a mode's second battle on, the side pointers still name the last battle's Pokémon */
        const state = poll(inBattle(C.STATE_GYM_LEADER_CASTLE, [MAGNEMITE, CATERPIE], flag));
        expect([state?.phase, state?.flags, state?.counters]).toEqual(['in_stage', { inBattle: true }, {}]);
    });

    it('reads the sides once set up, and through every round of faints the flag can count', () => {
        expect(setupDone(1)).toBe(true);
        expect(setupDone(25)).toBe(true);
        expect(poll(inBattle(C.STATE_GYM_LEADER_CASTLE, [MAGNEMITE, CATERPIE], 4))?.counters?.['p2Species']).toBe(10);
    });

    it.each([26, 0x100, -1, 0x7f000000])('refuses a setup flag fragment62 never writes: %d', flag => {
        expect(() => poll(inBattle(C.STATE_GYM_LEADER_CASTLE, [MAGNEMITE, CATERPIE], flag))).toThrow(/setup flag reads/);
    });

    it.each([...MODES.keys()].map(s => [s]))('reads a battle in state %d only if its handler loads the overlay', gameState => {
        const battleStates: readonly number[] = [
            C.STATE_TITLE_SCREEN,
            C.STATE_BATTLE_FROM_EVENT,
            C.STATE_STADIUM_MENU,
            C.STATE_FREE_BATTLE,
            C.STATE_VS_MEWTWO,
            C.STATE_GYM_LEADER_CASTLE,
            C.STATE_BATTLE_NOW_1P,
            C.STATE_BATTLE_NOW_2P,
        ];
        const read = () => poll(inBattle(gameState, [MAGNEMITE, CATERPIE]));
        if (battleStates.includes(gameState)) expect(read()?.flags).toEqual({ inBattle: true });
        else expect(read).toThrow(/never battles/);
    });

    it("throws when gCurrentGameState reads but the battle's memory doesn't (unlike an unreadable state, which polls nothing)", () => {
        const c = inBattle(C.STATE_GYM_LEADER_CASTLE, [MAGNEMITE, CATERPIE]);
        const unreadable = (address: number) => ({
            ...c.memory,
            read: (at: bigint, n: number) => (at === BigInt(address) ? null : c.memory.read(at, n)),
        });
        for (const address of [FRAGMENT_SLOT, SETUP_FLAG, sidePointer(0)]) {
            expect(() => stadiumSource.createSession(unreadable(address))?.poll()).toThrow(/can't read/);
        }
    });

    it('leaves a side out before it has sent a Pokémon (a null pointer)', () => {
        expect(poll(inBattle(C.STATE_TITLE_SCREEN, [null, null]))?.counters).toEqual({});
        expect(Object.keys(poll(inBattle(C.STATE_STADIUM_MENU, [MAGNEMITE, null]))?.counters ?? {})).toEqual([
            'p1Species',
            'p1Hp',
            'p1MaxHp',
            'p1Level',
        ]);
    });

    it('refuses a battle in a state that never battles', () => {
        expect(() => poll(inBattle(C.STATE_KIDS_CLUB, [MAGNEMITE, CATERPIE]))).toThrow(/state 0x23, which never battles/);
        /* the event battle's own state only loads it (fragment38): its battle runs in BATTLE_FROM_EVENT */
        expect(() => poll(inBattle(C.STATE_EVENT_BATTLE, [MAGNEMITE, CATERPIE]))).toThrow(/never battles/);
        expect(poll(inBattle(C.STATE_BATTLE_FROM_EVENT, [MAGNEMITE, CATERPIE]))?.locationId).toBe('event-battle');
    });

    it("refuses an overlay slot that doesn't point at a fragment", () => {
        const c = inBattle(C.STATE_GYM_LEADER_CASTLE, [MAGNEMITE, CATERPIE]);
        c.write(LOADED_AT + O['Fragment.magic'], 1, 0);
        expect(() => poll(c)).toThrow(/isn't a fragment/);
    });

    it("refuses a side's pointer that isn't on a party member", () => {
        expect(partyMemberAt(member(3, 5))).toEqual({ trainer: 3, slot: 5 });
        expect(() => partyMemberAt(member(0, 0) + 2)).toThrow(/isn't a party member/);
        expect(() => partyMemberAt(member(0, 6))).toThrow(/isn't a party member/);
        expect(() => partyMemberAt(member(4, 0))).toThrow(/isn't a party member/);
        expect(() => partyMemberAt(PARTY - Z.unk_func_80026268_arg0)).toThrow(/isn't a party member/);
        const c = inBattle(C.STATE_GYM_LEADER_CASTLE, [MAGNEMITE, CATERPIE]);
        c.write(sidePointer(1), 4, 0x80400000);
        expect(() => poll(c)).toThrow(/0x80400000 isn't a party member/);
    });

    it.each([
        ['species', { ...MAGNEMITE, species: 0 }],
        ['species', { ...MAGNEMITE, species: 152 }],
        ['level', { ...MAGNEMITE, level: 0 }],
        ['level', { ...MAGNEMITE, level: 101 }],
        ['maximum HP', { ...MAGNEMITE, maxHp: 0 }],
        ['maximum HP', { ...MAGNEMITE, maxHp: 1000 }],
        ['HP', { ...MAGNEMITE, hp: 77 }],
    ])('bounds %s by what the game holds', (what, mon) => {
        expect(() => poll(inBattle(C.STATE_GYM_LEADER_CASTLE, [mon, CATERPIE]))).toThrow(new RegExp(`'s ${what} is`));
    });

    it('reads a fainted Pokémon (0 HP) and the limits themselves', () => {
        const bytes = new Uint8Array(Z.unk_func_80026268_arg0);
        const v = new DataView(bytes.buffer);
        v.setUint8(O['unk_func_80026268_arg0.unk_00.unk_00'], 151);
        v.setUint16(O['unk_func_80026268_arg0.unk_02'], 0);
        v.setUint8(O['unk_func_80026268_arg0.unk_24'], 100);
        v.setUint16(O['unk_func_80026268_arg0.unk_26'], 999);
        expect(pokemonFromBytes(new Bytes(bytes))).toEqual({ species: 151, hp: 0, maxHp: 999, level: 100 });
    });

    it('names the species by dex number, and every species the counter can hold', () => {
        expect(SPECIES_NAMES).toHaveLength(151);
        expect([1, 10, 50, 81, 151].map(speciesName)).toEqual(['Bulbasaur', 'Caterpie', 'Diglett', 'Magnemite', 'Mew']);
        expect(() => speciesName(152)).toThrow(/not a Pokémon Stadium species/);
    });

    it("tells the AI each side's Pokémon", () => {
        const state = stadiumState(C.STATE_GYM_LEADER_CASTLE, 0, [MAGNEMITE, CATERPIE]);
        expect(stadiumPack.describeState?.(state)).toEqual([
            'Gym Leader Castle, in a battle',
            'Player 1: Magnemite, level 30, 76/76 HP',
            'Opponent: Caterpie, level 30, 88/88 HP',
        ]);
        expect(evaluate({ flag: 'inBattle' }, state)).toBe('met');
        expect(evaluate({ flag: 'inBattle' }, stadiumState(C.STATE_GYM_LEADER_CASTLE, 0))).toBe('unmet');
    });

    it('shows each side in its own panel layout, by the counters the state carries', () => {
        const ids = new Set(stadiumPack.catalogue.counters.map(c => c.id));
        const counters = stadiumState(C.STATE_GYM_LEADER_CASTLE, 0, [MAGNEMITE, CATERPIE]).counters ?? {};
        for (const layout of stadiumPack.catalogue.inventoryLayouts) {
            if (layout.kind !== 'counters') throw new Error(`${layout.id} is a counters layout`);
            for (const id of layout.counters) {
                expect(ids.has(id), id).toBe(true);
                expect(counters[id], id).toBeTypeOf('number');
            }
        }
        for (const counter of stadiumPack.catalogue.counters) expect(counters[counter.id], counter.id).toBeTypeOf('number');
    });
});

/*
 * Against BizHawk snapshots of the US ROM (nothing from them is committed):
 * PKS_TAS_SNAPSHOTS=<`gameslate drive tas` folder of TASVideos' 5014S, interpreter + GLideN64>,
 * PKS_ATTRACT_SNAPSHOTS=<`gameslate drive attract <rom> 9000 --every 300 --watch
 * 0x800a5a88:4,0x80075668:4 --video angrylion` folder>.
 */
const TAS = process.env.PKS_TAS_SNAPSHOTS;
const ATTRACT = process.env.PKS_ATTRACT_SNAPSHOTS;
const snapshot = (dir: string, frame: number) =>
    rdramMemory(new Uint8Array(fs.readFileSync(path.join(dir, String(frame).padStart(6, '0'), 'rdram.bin'))), 'NPOE.0');

describe("Pokémon Stadium's battles in snapshots", () => {
    it.runIf(ATTRACT)("reads the title screen's demo battle: none on the title, Magnemite against Caterpie once it starts", () => {
        const dir = ATTRACT ?? '';
        /* 3300: the title screen, no battle loaded */
        expect(readBattle(snapshot(dir, 3300))).toBeNull();
        /* 3585: the overlay's slot set while it is still being relocated (its setup flag reads a relocation entry) */
        expect(readBattle(snapshot(dir, 3585))).toEqual([null, null]);
        /* 3600 on: Magnemite on screen (frames 4200, 6600, 9000) */
        for (const frame of [3600, 4200, 6600, 9000]) {
            expect(readBattle(snapshot(dir, frame)), String(frame)).toEqual([MAGNEMITE, CATERPIE]);
        }
    });

    it.runIf(TAS)("reads 5014S's Gym Leader Castle: the castle's menus, then the first battle's Pokémon", () => {
        const dir = TAS ?? '';
        expect(stadiumSource.createSession(snapshot(dir, 900))?.poll()?.phase).toBe('menu');
        const battle = stadiumSource.createSession(snapshot(dir, 3000))?.poll();
        expect([battle?.phase, battle?.locationId]).toEqual(['in_stage', 'gym-leader-castle']);
        /* Diglett against Weedle, both level 50, full HP: maximum HP matches CalculateStatValue's formula on the base stats */
        expect(battle?.counters).toEqual({
            p1Species: 50,
            p1Hp: 93,
            p1MaxHp: 93,
            p1Level: 50,
            p2Species: 13,
            p2Hp: 146,
            p2MaxHp: 146,
            p2Level: 50,
        });
    });
});
