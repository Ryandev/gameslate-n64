import fs from 'node:fs';
import path from 'node:path';
import { AssetOutputSchema, FloorplanDrawingSchema, floorplanToSvg, LocationMetaSchema, type GameState } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { readRom } from '../rom.js';
import { classifyActors, type RawActor } from './actors.js';
import { HUD_ICON_ASSET, levelLayouts, sf64Extractor } from './assets.js';
import { validOutput } from '../valid-output.js';
import { allRangeWorld, LEVEL_MAPS, onRailsWorld, readAssetFile, readList, readObjectInits, type ObjectInit } from './level.js';
import { COLOURS, kindOf, layoutLandmarks, levelToLocation, type ModeLayout } from './map.js';
import { sf64Pack } from './pack.js';
import { LEVELS } from './data.js';
import { SF64_LEADS, sf64Rev1Source, sf64Source } from './source.js';
import { console64 } from '../fake-console.js';
import { rdramMemory } from '../rdram-memory.js';

/* US 1.0 addresses: rev1 symbols less 0xA190 (plugin/star-fox-64/source.ts) */
const PLAYER = 0x8016e0f0;
const PLAY_STATE = 0x8016d6c4;
const LEVEL_MODE = 0x8016d6f0;
const LEVEL_PHASE = 0x8016e0ec;
const ACTORS = 0x80159e50;
const BOSSES = 0x80164f80;
const ACTOR_BYTES = 0x2f4;

const file = (name: string, bytes: Uint8Array) => ({
    name,
    size: bytes.length,
    read: (offset: number, length: number) => bytes.subarray(offset, offset + length),
});

/* ObjectInit bytes (0x14 each): zPos1, zPos2, xPos, yPos, rot, id; an id of -1 ends the list */
function initBytes(inits: ReadonlyArray<Partial<ObjectInit>>, end = true): Uint8Array {
    const out = new Uint8Array((inits.length + (end ? 1 : 0)) * 0x14);
    const v = new DataView(out.buffer);
    inits.forEach((o, i) => {
        const at = i * 0x14;
        v.setFloat32(at, o.zPos1 ?? 0);
        v.setInt16(at + 4, o.zPos2 ?? 0);
        v.setInt16(at + 6, o.xPos ?? 0);
        v.setInt16(at + 8, o.yPos ?? 0);
        v.setInt16(at + 0xc, o.rotY ?? 0);
        v.setInt16(at + 0x10, o.id ?? 0);
    });
    if (end) v.setInt16(inits.length * 0x14 + 0x10, -1);
    return out;
}

const init = (o: Partial<ObjectInit>): ObjectInit => ({ zPos1: 0, zPos2: 0, xPos: 0, yPos: 0, rotY: 0, id: 0, ...o });

describe('Star Fox 64 object lists', () => {
    it('reads a list to its end', () => {
        const bytes = initBytes([{ zPos1: 100, xPos: -50, yPos: 20, id: 336 }, { zPos1: 300, zPos2: 40, id: 1043 }]);
        expect(readObjectInits(bytes, 0)).toEqual([
            init({ zPos1: 100, xPos: -50, yPos: 20, id: 336 }),
            init({ zPos1: 300, zPos2: 40, id: 1043 }),
        ]);
    });

    it('refuses a list the game could not load in order (not sorted by zPos1)', () => {
        expect(() => readObjectInits(initBytes([{ zPos1: 300 }, { zPos1: 100 }]), 0)).toThrow(/no object list/);
    });

    it('refuses a list without its end', () => {
        expect(() => readObjectInits(initBytes([{ zPos1: 100 }], false), 0)).toThrow(/runs off/);
    });

    it.each([
        ['on rails, 3000 ahead of where it loads (Object_Load)', onRailsWorld(init({ zPos1: 5000, zPos2: 200, xPos: 10, yPos: 20 })), [10, 20, -7800]],
        ['all-range, z as stored (Fortuna)', allRangeWorld(init({ zPos1: 5000, zPos2: 40, xPos: 10 }), { zSign: 1 }), [10, 0, 5000]],
        ['all-range, z negated (Bolse)', allRangeWorld(init({ zPos1: 5000, xPos: 10 }), { zSign: -1 }), [10, 0, -5000]],
        ['all-range, z negated plus zPos2 (Andross_Ve2LoadLevelObjects)', allRangeWorld(init({ zPos1: 5000, zPos2: -4035, xPos: 10 }), { zSign: -1, addsZPos2: true }), [10, 0, -9035]],
    ])('places an object %s', (_, world, expected) => {
        expect(world).toEqual(expected);
    });

    it.each([
        [0, 'scenery'],
        [162, 'scenery'],
        [176, 'enemy'],
        [292, 'boss'],
        [336, 'item'],
        [400, 'other'],
        [1043, 'enemy'],
    ])('reads ObjectId %i as %s', (id, kind) => {
        expect(kindOf(id)).toBe(kind);
    });
});

/* a ROM with gDmaTable where its build keeps it (US 1.0 0xD9A90, US 1.1 0xDE480): entry 2 names
 * the table itself (`tableAt`, to fake a wrong one), entry 18 (Corneria) a raw file */
function syntheticRom(fileBytes: Uint8Array, opts: { tableAt?: number; version?: 0 | 1 } = {}) {
    const version = opts.version ?? 0;
    const table = version === 1 ? 0xde480 : 0xd9a90;
    const rom = new Uint8Array(0x100000);
    rom.set([0x80, 0x37, 0x12, 0x40]);
    rom.set([...'NFXE'].map(c => c.charCodeAt(0)), 0x3b);
    rom[0x3f] = version;
    const v = new DataView(rom.buffer);
    const entry = (index: number, vrom: number, start: number, end: number) => {
        v.setUint32(table + index * 0x10, vrom);
        v.setUint32(table + index * 0x10 + 4, start);
        v.setUint32(table + index * 0x10 + 8, end);
    };
    entry(2, opts.tableAt ?? table, table, table + 0x400);
    entry(18, 0x200000, 0xf0000, 0xf0000 + fileBytes.length);
    rom.set(fileBytes, 0xf0000);
    return readRom(file('sf64.z64', rom));
}

describe("a level's file in the ROM", () => {
    it('is read through the DMA table', () => {
        const bytes = initBytes([{ zPos1: 100, id: 336 }]);
        expect(readAssetFile(syntheticRom(bytes), 'ast_corneria').subarray(0, bytes.length)).toEqual(bytes);
    });

    it('is refused when the DMA table is not where US 1.0 keeps it', () => {
        expect(() => readAssetFile(syntheticRom(new Uint8Array(4), { tableAt: 0x1234 }), 'ast_corneria')).toThrow(/DMA table/);
    });

    it("is read through US 1.1's DMA table at 0xDE480 (comptool.py)", () => {
        const bytes = initBytes([{ zPos1: 100, id: 336 }]);
        const rom = syntheticRom(bytes, { version: 1 });
        expect(rom.buildId).toBe('NFXE.1');
        expect(readAssetFile(rom, 'ast_corneria').subarray(0, bytes.length)).toEqual(bytes);
        expect(() => readAssetFile(syntheticRom(bytes, { version: 1, tableAt: 0xd9a90 }), 'ast_corneria')).toThrow(/NFXE\.1\) DMA table at 0xDE480/);
    });
});

const RAILS: ModeLayout = {
    mode: 0,
    placed: [init({ zPos1: 0, xPos: -1000, id: 5 }), init({ zPos1: 20000, xPos: 1000, id: 336 }), init({ zPos1: 30000, id: 292 })].map(o => ({
        init: o,
        world: onRailsWorld(o),
    })),
};
const ARENA: ModeLayout = { mode: 1, bound: 8000, placed: [{ init: init({ id: 148 }), world: [0, 0, 0] }] };

describe('a level map', () => {
    const { drawings, location } = levelToLocation({ id: 'corneria', name: 'Corneria' }, [RAILS, ARENA]);
    const [rails, arena] = location.map?.layers ?? [];
    const toSvg = (affine: readonly number[], x: number, z: number) => [
        (affine[0] ?? 0) * x + (affine[1] ?? 0) * z + (affine[2] ?? 0),
        (affine[3] ?? 0) * x + (affine[4] ?? 0) * z + (affine[5] ?? 0),
    ];

    it('is a valid location with a floorplan per mode', () => {
        expect(LocationMetaSchema.safeParse(location).success).toBe(true);
        for (const d of drawings) {
            expect(AssetOutputSchema.safeParse({ kind: 'floorplan', id: d.id, drawing: d.drawing }).success).toBe(true);
            expect(floorplanToSvg(FloorplanDrawingSchema.parse(d.drawing))).toContain('<svg');
        }
        expect(drawings.map(d => d.id)).toEqual(['corneria-rails', 'corneria-all-range']);
    });

    it("picks the layer by Fox's roomId: 0 on rails, 1 all-range", () => {
        expect([rails?.rooms, arena?.rooms]).toEqual([[0], [1]]);
    });

    it('draws an on-rails level forward up the page with a filled corridor deck and readable aspect ratio', () => {
        const [, startV] = toSvg(rails?.affine ?? [], 0, -3000);
        const [, endV] = toSvg(rails?.affine ?? [], 0, -33000);
        expect(startV).toBeGreaterThan(endV ?? 0);
        expect(startV).toBeCloseTo((location.map?.viewBox[1] ?? 0) - 24, 0);
        expect(location.map?.viewBox[1]).toBeLessThanOrEqual(2200);
        const railsFills = new Set(drawings[0]?.drawing.layers.flatMap(l => (l.fill ? [l.fill] : [])));
        expect(railsFills).toContain(COLOURS.floor);
        expect(railsFills).toContain(COLOURS.centerLane);
        const arenaFills = new Set(drawings[1]?.drawing.layers.flatMap(l => (l.fill ? [l.fill] : [])));
        expect(arenaFills).toContain(COLOURS.outerFloor);
        expect(arenaFills).toContain(COLOURS.floor);
    });

    it("draws an arena's edge inside the drawing, with room for Fox's U-turn past it", () => {
        const [u1, v1] = toSvg(arena?.affine ?? [], -10000, -10000);
        const [u2] = toSvg(arena?.affine ?? [], 10000, 10000);
        expect([u1, v1, u2].map(n => Math.round(n ?? 0))).toEqual([24, 24, 976]);
    });

    it('turns the arrow against the heading: Fox at θ flies along (-sin θ, -cos θ)', () => {
        expect([rails?.headingSign, rails?.headingOffsetDeg]).toEqual([-1, 0]);
    });

    it('pins the gold ring, and pads a layer with too few pins with corners', () => {
        expect(rails?.landmarks.map(l => [l.label, l.world])).toEqual([
            ['Gold ring', [1000, 0, -23000]],
            ['Map corner', [-1000, 0, -33000]],
            ['Map corner', [1000, 0, -33000]],
        ]);
    });
});

/* every item ObjectId (include/sf64object.h: 322 up to 339) */
const EVERY_ITEM: ModeLayout = {
    mode: 0,
    placed: Array.from({ length: 339 - 322 }, (_, i) => ({ init: init({ id: 322 + i }), world: [0, 0, -1000 * i] })),
};

it("pins every item category the pack declares, and only those, so each map toggle has pins behind it", () => {
    const declared = (sf64Pack.catalogue.pinCategories ?? []).map(c => c.id).sort();
    const built = [...new Set(layoutLandmarks(EVERY_ITEM).map(p => p.category))].sort();
    expect(declared).toEqual(['checkpoints', 'rings', 'supplies']);
    expect(built).toEqual(declared);
});

const actor = (o: Partial<RawActor>): RawActor => ({ slot: 1, boss: false, id: 197, aiType: 0, eventType: 0, teamId: 0, animFrame: 0, pos: [1, 2, 3], ...o });

describe("who's flying", () => {
    it.each([
        ['an all-range Falco', actor({ aiType: 1 }), { side: 'npc', label: 'Falco' }],
        ['Wolf', actor({ aiType: 4 }), { side: 'enemy', label: 'Wolf' }],
        ['an all-range enemy', actor({ aiType: 23 }), { side: 'enemy', label: 'Enemy' }],
        ['the Great Fox', actor({ aiType: 100 }), { side: 'npc', label: 'Great Fox' }],
        ["Slippy in Corneria's boss fight (a team boss actor)", actor({ id: 198, aiType: 2 }), { side: 'npc', label: 'Slippy' }],
        ["Granga's homing missile", actor({ id: 190 }), { side: 'enemy', label: 'Missile' }],
        ['Corneria Garuda robot', actor({ id: 176 }), { side: 'enemy', label: 'Garuda' }],
        ['an on-rails Spy Eye event enemy', actor({ id: 200, eventType: 3 }), { side: 'enemy', label: 'Spy Eye' }],
        ['an on-rails Bill ally event', actor({ id: 200, eventType: 85 }), { side: 'npc', label: 'Bill' }],
        ['an on-rails teammate', actor({ id: 200, eventType: 43, teamId: 3 }), { side: 'npc', label: 'Peppy' }],
        ['Granga', actor({ boss: true, id: 292 }), { side: 'enemy', label: 'Granga' }],
        ['the Great Fox Sector Z defends', actor({ boss: true, id: 313 }), { side: 'npc', label: 'Great Fox' }],
        ["Katina's frontline base, which Fox defends (OBJ_BOSS_KA_FLBASE)", actor({ boss: true, id: 317 }), { side: 'npc', label: 'Cornerian base' }],
        ['the Saucerer', actor({ boss: true, id: 316 }), { side: 'enemy', label: 'Saucerer' }],
    ])('%s', (_, raw, expected) => {
        expect(classifyActors([raw], 'katina')).toEqual([expect.objectContaining(expected)]);
    });

    /* Katina_BossSpawnEnemies and its wave spawner (fox_ka.c) make allies and enemies alike as
     * all-range actors with aiType 10..29: animFrame 1 is a Cornerian fighter, 0 an enemy */
    it.each([
        ['a Cornerian fighter on Katina', 'katina', actor({ aiType: 12, animFrame: 1 }), { side: 'npc', label: 'Cornerian fighter' }],
        ['an enemy on Katina', 'katina', actor({ aiType: 23, animFrame: 0 }), { side: 'enemy', label: 'Enemy' }],
        ["an all-range enemy elsewhere, whatever its animFrame (Katina's checks alone read it as an ally)", 'bolse', actor({ aiType: 12, animFrame: 1 }), { side: 'enemy', label: 'Enemy' }],
    ])('%s', (_, levelId, raw, expected) => {
        expect(classifyActors([raw], levelId)).toEqual([expect.objectContaining(expected)]);
    });

    it.each([
        ['an event handler prop', actor({ id: 200, eventType: 40 })],
        ['non-enemy debris', actor({ id: 189 })],
        ['the all-range event handler', actor({ aiType: 1000 })],
        ['Fox himself (aiType 0)', actor({ aiType: 0 })],
    ])('leaves out %s', (_, raw) => {
        expect(classifyActors([raw], 'corneria')).toEqual([]);
    });

    it("turns an actor's heading by 180°, as the radar does", () => {
        expect(classifyActors([actor({ aiType: 1, yaw: 30 })], 'corneria')[0]?.headingDeg).toBe(210);
    });
});

/* Fox in Corneria at (100, 200, -5000) heading 30°, an all-range Falco, Granga */
function flying(c: ReturnType<typeof console64>, opts: { playState?: number; mode?: number; phase?: number; level?: number; playerState?: number }) {
    c.write(SF64_LEADS.gameState.guest, 4, 7);
    c.write(SF64_LEADS.level.guest, 4, opts.level ?? 0);
    c.write(PLAY_STATE, 4, opts.playState ?? 2);
    c.write(LEVEL_MODE, 4, opts.mode ?? 1);
    c.write(LEVEL_PHASE, 4, opts.phase ?? 0);
    c.write(PLAYER, 4, 0x80200000);
    c.writeFloat(0x80200000 + 0x74, 100);
    c.writeFloat(0x80200000 + 0x78, 200);
    c.writeFloat(0x80200000 + 0x7c, 999);
    c.writeFloat(0x80200000 + 0x138, -5000);
    c.writeFloat(0x80200000 + 0xe8, 10);
    c.writeFloat(0x80200000 + 0x114, 20);
    c.write(0x80200000 + 0x1c8, 4, opts.playerState ?? 3);
    const falco = ACTORS + 1 * ACTOR_BYTES;
    c.write(falco, 1, 2);
    c.write(falco + 2, 2, 197);
    c.write(falco + 0xe4, 2, 1);
    c.writeFloat(falco + 4, 50);
    c.write(BOSSES, 1, 2);
    c.write(BOSSES + 2, 2, 292);
}

/* US 1.1 (NFXE.1): the decomp's own symbols (linker_scripts/us/rev1/symbol_addrs*.txt) */
const REV1_SYMBOLS = {
    gameState: 0x80177834 /* gGameState */,
    level: 0x80178234 /* gCurrentLevel */,
    lives: 0x80161aa0 /* gLifeCount[0] */,
    hits: 0x80161a98 /* gHitCount */,
    bombs: 0x80177da0 /* gBombCount[0] */,
    goldRings: 0x80161a90 /* gGoldRingCount[0] */,
    laser: 0x80161aa8 /* gLaserStrength[0] */,
    falco: 0x801778b0 + 4 /* gTeamShields[1] */,
    slippy: 0x801778b0 + 8 /* gTeamShields[2] */,
    peppy: 0x801778b0 + 12 /* gTeamShields[3] */,
    expert: 0x801779f8 /* gExpertMode */,
    missionNumber: 0x80177b48 /* gMissionNumber */,
} satisfies Record<keyof typeof SF64_LEADS, number>;
const REV1_DELTA = 0xa190;

/* writes to the game's globals land 0xA190 higher in US 1.1; the heap (Fox's Player at 0x80200000) doesn't move */
const HEAP = 0x80200000;
const asRev1 = (c: ReturnType<typeof console64>): ReturnType<typeof console64> => ({
    ...c,
    write: (guest, size, value) => c.write(guest < HEAP ? guest + REV1_DELTA : guest, size, value),
    writeFloat: (guest, value) => c.writeFloat(guest < HEAP ? guest + REV1_DELTA : guest, value),
});

describe('Star Fox 64 US 1.1 (NFXE.1)', () => {
    it.each(Object.entries(REV1_SYMBOLS))("puts the %s lead on its rev1 symbol, 0xA190 above US 1.0's", (key, symbol) => {
        const lead = Object.entries(SF64_LEADS).find(([k]) => k === key)?.[1];
        expect((lead?.guest ?? 0) + REV1_DELTA).toBe(symbol);
    });

    it("flies Fox at US 1.1's addresses, which US 1.0's source doesn't read", () => {
        const c = console64('NFXE.1');
        flying(asRev1(c), {});
        expect(sf64Rev1Source.createSession(c.memory)?.poll()?.position).toEqual({ x: 100, y: 200, z: -5000, headingDeg: 30, roomId: 1 });
        expect(sf64Rev1Source.supportedBuildIds.has('NFXE.1')).toBe(true);
        expect(sf64Source.createSession(c.memory)?.poll()?.position).toBeNull();
    });

    /* rev1 symbols: gSaveFile 0x80178870, gMissionMedal 0x80177BB0, gPlayer 0x80178280, gLifeCount 0x80161AA0 */
    it("reads the save, the run's medals, lives, actors and Fox's shield at US 1.1's symbols", () => {
        const c = console64('NFXE.1');
        flying(asRev1(c), {});
        c.write(0x80178870 + 9, 1, 0x03);
        c.write(REV1_SYMBOLS.missionNumber, 4, 1);
        c.write(0x80177bb0, 4, 1);
        c.write(REV1_SYMBOLS.lives, 2, 4);
        c.write(0x80200000 + 0x264, 4, 180);
        expect(sf64Rev1Source.createSession(c.memory)?.poll()).toMatchObject({
            flags: { sf_corneria_normalMedal: true },
            counters: { lives: 4, shields: 180, stage: 2, runMedals: 1, medals: 1 },
            npcs: [expect.objectContaining({ label: 'Falco' })],
            enemies: [expect.objectContaining({ label: 'Granga' })],
        });
    });

    it('lists maps for a US 1.1 ROM and refuses another revision', () => {
        const bytes = initBytes([{ zPos1: 100, id: 336 }]);
        const rev1 = syntheticRom(bytes, { version: 1 });
        expect(sf64Extractor().listAssets([file('sf64-1.1.z64', rev1.bytes)], 'files').assets.length).toBeGreaterThan(0);
        const rev2 = new Uint8Array(rev1.bytes);
        rev2[0x3f] = 2;
        const listed = sf64Extractor().listAssets([file('sf64-1.2.z64', rev2)], 'files');
        expect(listed.assets).toEqual([]);
        expect(listed.notes[0]).toMatch(/US 1\.0 or 1\.1/);
    });
});

describe('Fox on the map, read live', () => {
    const poll = (c: ReturnType<typeof console64>): GameState | null => sf64Source.createSession(c.memory)?.poll() ?? null;

    it('reads x, y and trueZpos (pos.z runs along the path on rails), the radar heading and the mode', () => {
        const c = console64('NFXE.0');
        flying(c, {});
        const state = poll(c);
        expect(state?.position).toEqual({ x: 100, y: 200, z: -5000, headingDeg: 30, roomId: 1 });
        expect(state?.npcs).toEqual([expect.objectContaining({ label: 'Falco', x: 50, roomId: 1 })]);
        expect(state?.enemies).toEqual([expect.objectContaining({ label: 'Granga', id: 'boss-0' })]);
    });

    /* TAS 7190, 2026-12-01: at every stage start gPlayState read PLAY_STANDBY while gPlayer and
     * gLevelMode still held the last level's Fox (Meteo started with Corneria's all-range mode) */
    it('shows no position until the level has started (gPlayState is not PLAY_UPDATE)', () => {
        const c = console64('NFXE.0');
        flying(c, { playState: 0 });
        expect(poll(c)?.position).toBeNull();
        expect(poll(c)?.enemies).toBeUndefined();
    });

    /* TAS 7190: Venom's escape (LEVEL_COMPLETE) flew Fox to z 43012, far off the arena */
    it.each([
        ['flying the level', 3, true],
        ['shot down', 4, true],
        ['in the level-complete cutscene', 7, false],
        ['entering a warp zone', 8, false],
    ])('shows Fox %s: %s', (_, playerState, shown) => {
        const c = console64('NFXE.0');
        flying(c, { playerState });
        expect(poll(c)?.position !== null).toBe(shown);
    });

    it("puts Fox on Meteo's warp-zone layer in its warp zone (gLevelPhase 1)", () => {
        const c = console64('NFXE.0');
        flying(c, { level: 1, mode: 0, phase: 1 });
        expect(poll(c)?.position?.roomId).toBe(2);
    });

    it('keeps phase 1 on its mode where the level has no warp zone (Andross)', () => {
        const c = console64('NFXE.0');
        flying(c, { level: 9, mode: 1, phase: 1 });
        expect(poll(c)?.position?.roomId).toBe(1);
    });

    it('wraps the heading into 0..360', () => {
        const c = console64('NFXE.0');
        flying(c, {});
        c.writeFloat(0x80200000 + 0xe8, -100);
        expect(poll(c)?.position?.headingDeg).toBe(280);
    });

    it("reads an all-range actor's animFrame (0xB6): Katina's Cornerian fighters are on Fox's side", () => {
        const c = console64('NFXE.0');
        flying(c, { level: LEVELS.findIndex(l => l.id === 'katina') });
        const ally = ACTORS + 10 * ACTOR_BYTES;
        c.write(ally, 1, 2);
        c.write(ally + 2, 2, 197);
        c.write(ally + 0xe4, 2, 10);
        c.write(ally + 0xb6, 2, 1);
        expect(poll(c)?.npcs?.map(a => a.label)).toEqual(['Falco', 'Cornerian fighter']);
    });

    /*
     * Every gLevelMode a level can be flown in (sonicdcer/sf64): Play_Init starts the levels before
     * Fortuna on rails and the rest all-range (and Andross's hard-route phase 1 all-range);
     * Cutscene_AllRangeMode's gChangeTo360 turns Corneria, Sector Y, Training and Andross all-range
     * (Play_Setup360_*); Andross's escape is on rails again. gLevelPhase 1 is Meteo's and Sector X's
     * warp zones, Andross's hard route and Venom 2 reached from it: each mode is tried in both
     * phases. (LEVELMODE_TURRET is never set.)
     */
    const CHANGE_TO_360: ReadonlySet<string> = new Set(['corneria', 'sector-y', 'training', 'venom-andross']);
    const FIRST_ALL_RANGE = LEVELS.findIndex(l => l.id === 'fortuna');
    it.each(Object.keys(LEVEL_MAPS))('%s: every roomId the reader can give Fox has a map layer', levelId => {
        const level = LEVELS.findIndex(l => l.id === levelId);
        const facts = LEVEL_MAPS[levelId];
        if (level < 0 || !facts) throw new Error(`${levelId} is not a level`);
        const modes = level >= FIRST_ALL_RANGE ? [1] : CHANGE_TO_360.has(levelId) ? [0, 1] : [0];
        const layouts = levelLayouts(facts, () => [init({ id: 5 })]);
        const rooms = levelToLocation({ id: levelId, name: '' }, layouts).location.map?.layers.flatMap(l => l.rooms);
        for (const mode of modes)
            for (const phase of [0, 1]) {
                const c = console64('NFXE.0');
                flying(c, { level, mode, phase });
                expect(rooms, `gLevelMode ${mode}, gLevelPhase ${phase}`).toContain(poll(c)?.position?.roomId);
            }
    });
});

/*
 * Against the player's own ROMs and a replay's snapshots, when given: SF64_ROM=<US 1.0 .z64>,
 * SF64_SNAPSHOTS=<a `gameslate drive tas` or `drive attract` snapshot folder of it>, and for US 1.1
 * SF64_REV1_ROM and SF64_REV1_SNAPSHOTS. Nothing from any of them is committed. Every level's map
 * builds from the ROM, and Fox, read from each snapshot taken mid-level by the build's own reader,
 * lands on his level's map within reach of the objects it draws.
 */
const ROMS = [
    { build: 'US 1.0', buildId: 'NFXE.0', romPath: process.env.SF64_ROM, snapshots: process.env.SF64_SNAPSHOTS, source: sf64Source },
    { build: 'US 1.1', buildId: 'NFXE.1', romPath: process.env.SF64_REV1_ROM, snapshots: process.env.SF64_REV1_SNAPSHOTS, source: sf64Rev1Source },
] as const;
/* how near a placed object Fox must be: the game spawns on-rails objects 3000 units ahead */
const NEAR_OBJECT = 3000;

const romFile = (romPath: string) => file('sf64.z64', new Uint8Array(fs.readFileSync(romPath)));

/* every asset the extractor builds from a ROM, by asset id: its outputs as built */
function buildAll(romPath: string) {
    const extractor = sf64Extractor();
    const rom = romFile(romPath);
    const assets = extractor.listAssets([rom], 'files').assets;
    return new Map(assets.map(a => [a.id, extractor.buildAsset(a.id, [rom])]));
}

for (const { build, buildId, romPath, snapshots, source } of ROMS) {
    describe.runIf(romPath)(`a Star Fox 64 ${build} ROM`, () => {
        let rom: ReturnType<typeof readRom> | null = null;
        beforeAll(() => {
            rom = readRom(romFile(romPath ?? ''));
        });

        it('builds the chart, every level and the icons', () => {
            const built = buildAll(romPath ?? '');
            /* the chart, every level and the icons */
            expect(built.size).toBe(2 + Object.keys(LEVEL_MAPS).length);
            expect([...built.keys()]).toContain(HUD_ICON_ASSET);
            for (const outputs of built.values())
                for (const output of outputs) expect([output.id, validOutput(output)]).toEqual([output.id, true]);
        });

        it.runIf(snapshots)('puts Fox on his level, near what it draws, in every snapshot taken mid-level', () => {
            const romRead = rom;
            if (!romRead) throw new Error('no ROM read');
            const frames = fs.readdirSync(snapshots ?? '').filter(f => fs.existsSync(path.join(snapshots ?? '', f, 'rdram.bin')));
            const landed: string[] = [];
            let bossChases = 0;
            for (const frame of frames) {
                const ram = new Uint8Array(fs.readFileSync(path.join(snapshots ?? '', frame, 'rdram.bin')));
                const state = source.createSession(rdramMemory(ram, buildId))?.poll();
                const pos = state?.position;
                const facts = state ? LEVEL_MAPS[state.locationId] : undefined;
                if (!state || !pos || !facts) continue;
                const layouts = levelLayouts(facts, list => readList(romRead, list));
                const layout = layouts.find(l => l.mode === pos.roomId);
                const map = levelToLocation({ id: state.locationId, name: '' }, layouts).location.map;
                const layer = map?.layers.find(l => l.rooms.includes(pos.roomId ?? -1));
                if (!layout || !layer || !map) throw new Error(`${frame}: no layer for room ${pos.roomId}`);
                const label = `${frame} (${state.locationId}, room ${pos.roomId})`;
                /* An on-rails boss fight keeps the path running past the level's last object (Area 6's
                 * Gorgon at z -567176, the list ending near -274000): Fox leaves the strip's top, and
                 * only the boss he's fighting is there to show it. */
                const end = Math.min(...layout.placed.map(o => o.world[2]));
                if (layout.bound === undefined && pos.z < end - NEAR_OBJECT) {
                    expect(state.enemies?.some(e => e.id.startsWith('boss-')), `${label}: past the end without a boss`).toBe(true);
                    bossChases++;
                    continue;
                }
                const [a, b, tx, c, d, ty] = layer.affine;
                const [u, v] = [a * pos.x + b * pos.z + tx, c * pos.x + d * pos.z + ty];
                expect(u, `${label} across`).toBeGreaterThanOrEqual(0);
                expect(u, `${label} across`).toBeLessThanOrEqual(map.viewBox[0]);
                expect(v, `${label} down`).toBeGreaterThanOrEqual(0);
                expect(v, `${label} down`).toBeLessThanOrEqual(map.viewBox[1]);
                /* on rails, objects line the way every few hundred units; an all-range arena is open */
                if (layout.bound === undefined) {
                    const nearest = Math.min(...layout.placed.map(o => Math.hypot(o.world[0] - pos.x, o.world[2] - pos.z)));
                    expect(nearest, label).toBeLessThan(NEAR_OBJECT);
                }
                landed.push(label);
            }
            console.log(`${build}: landed on the map: ${landed.join(', ')}; on-rails boss chases past the strip: ${bossChases}`);
            expect(landed.length).toBeGreaterThan(0);
        });
    });
}

/*
 * SF64_ATTRACT_SNAPSHOTS / SF64_REV1_ATTRACT_SNAPSHOTS=<a `gameslate drive attract` folder of that ROM,
 * no input>: the attract loop (boot logo, opening, title, ranking) has no gameplay demo, so every
 * snapshot reads as the title with no position, and gGameState, at the build's own address, holds
 * the decomp's boot states (GSTATE_BOOT 100 to GSTATE_SHOW_LOGO 105 behind "Nintendo presents"),
 * GSTATE_INIT (1) or GSTATE_TITLE (2). On 2026-12-13 both builds read the same at frames 300-12000
 * (every 300) and at each gGameState change (frames 28/29-175).
 */
const ATTRACT_RUNS = [
    { ...ROMS[0], snapshots: process.env.SF64_ATTRACT_SNAPSHOTS, delta: 0 },
    { ...ROMS[1], snapshots: process.env.SF64_REV1_ATTRACT_SNAPSHOTS, delta: REV1_DELTA },
];
const NOT_PLAYING = [1, 2, 100, 101, 102, 103, 104, 105];
for (const { build, buildId, snapshots, source, delta } of ATTRACT_RUNS)
    describe.runIf(snapshots)(`Star Fox 64 ${build}'s attract loop`, () => {
        it('reads as the title, with Fox nowhere, and gGameState at its own address', () => {
            const frames = fs.readdirSync(snapshots ?? '').filter(f => fs.existsSync(path.join(snapshots ?? '', f, 'rdram.bin')));
            expect(frames.length).toBeGreaterThan(0);
            const gameStates = new Set<number>();
            for (const frame of frames) {
                const ram = new Uint8Array(fs.readFileSync(path.join(snapshots ?? '', frame, 'rdram.bin')));
                const state = source.createSession(rdramMemory(ram, buildId))?.poll();
                const gameState = new DataView(ram.buffer).getInt32((SF64_LEADS.gameState.guest + delta) & 0x1fffffff);
                expect([frame, state?.phase, state?.position, NOT_PLAYING.includes(gameState)]).toEqual([frame, 'title', null, true]);
                gameStates.add(gameState);
            }
            expect(gameStates.has(2)).toBe(true);
        });
    });

/*
 * US 1.1 is read at rev1's DMA table (0xDE480) but lists the same files in the same order: its maps
 * are 1.0's, output for output, but for Venom 1, where the revision itself moved three objects
 * (ObjectInit ids 1097-1099: zPos1 about 145620 in US 1.0, 144210.5 in US 1.1; both lists 1664
 * long, sorted and terminated). Found on the two ROMs on 2026-12-13.
 */
const MOVED_IN_REV1: Readonly<Record<string, readonly number[]>> = { 'venom-1': [1097, 1098, 1099] };

describe.runIf(ROMS.every(r => r.romPath))('Star Fox 64 US 1.1 and US 1.0 ROMs side by side', () => {
    it('build the same maps, chart and icons, but for the objects the revision moved', () => {
        const [v10, v11] = ROMS.map(r => buildAll(r.romPath ?? ''));
        expect([...(v11?.keys() ?? [])]).toEqual([...(v10?.keys() ?? [])]);
        for (const [id, outputs] of v10 ?? []) if (!MOVED_IN_REV1[id]) expect(v11?.get(id), id).toEqual(outputs);
    });

    it('read the same object lists, but for the objects the revision moved', () => {
        const [r10, r11] = ROMS.map(r => readRom(romFile(r.romPath ?? '')));
        if (!r10 || !r11) throw new Error('no ROMs read');
        for (const [id, facts] of Object.entries(LEVEL_MAPS))
            for (const list of [facts.onRails, facts.warpZone, facts.allRange?.list]) {
                if (!list) continue;
                const [a, b] = [readList(r10, list), readList(r11, list)];
                expect(b.length, id).toBe(a.length);
                const inA = new Set(a.map(o => JSON.stringify(o)));
                const moved = b.filter(o => !inA.has(JSON.stringify(o))).map(o => o.id);
                expect(moved.sort((x, y) => x - y), id).toEqual(MOVED_IN_REV1[id] ?? []);
            }
    });
});
