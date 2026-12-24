import fs from 'node:fs';
import { AssetOutputSchema, LocationMetaSchema, selectMapLayer, worldToMapPoint, type AssetOutput, type FloorplanDrawingOutput } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { readRom } from '../rom.js';
import { CONSTANTS as C, SYMBOLS as S } from './addresses.js';
import { sm64Extractor } from './assets.js';
import { gasLevelAt, readCollision, staticFloorFinder, surfaceKind, waterLevelAt, type EnvironmentRegion, type Surface, type Vec3 } from './collision.js';
import { ACT_BITS, levelScripts, readLevel, type LevelScript, type Placement } from './level-script.js';
import { MAPPED_LOCATIONS, recordsTaken, roomOf, SM64_LEVELS, takenFlag } from './levels.js';
import { FALLBACK, HAZARD_COLOURS, shade, styleOf } from './floors.js';
import { placeToLocation } from './map.js';
import { lookOf, objectsLook, staticObjects } from './display-lists.js';
import { areaPlacements, macroPlacements, solidObjectOf, solidObjects, solidObjectSurfaces, specialPlacements, SINE_TABLE } from './objects.js';
import { areaPins } from './pins.js';
import { areaStars, givenStars, readStarHomes, type StarHomes } from './star-givers.js';
import { TAKEN_PRESETS } from './source.js';
import { findMacroPresets, findSpecialPresets } from './special-presets.js';
import { cannonFlag, CASTLE_STARS, courseByNum, SM64_COURSES } from './stars.js';

const file = (name: string, bytes: Uint8Array) => ({
    name,
    size: bytes.length,
    read: (offset: number, length: number) => bytes.subarray(offset, offset + length),
});

const words = (...ws: number[]) => {
    const out = new Uint8Array(ws.length * 2);
    const v = new DataView(out.buffer);
    ws.forEach((w, i) => v.setInt16(i * 2, w));
    return out;
};

/*
 * A static object (bhvStaticObject, as special_level_geo_03 places Castle Grounds' central
 * tower): special preset 0x65, drawn with model 0x16, which the synthetic level script loads
 * from the geo layout at 0x08000340 (LOAD_MODEL_FROM_GEO). Turned a quarter, its one triangle
 * lands on the square floor beside the red one, clear of the water box.
 */
const STATIC_PRESET = 0x65;
const STATIC_MODEL = 0x16;
const STATIC_GEO = 0x08000340;
/* a model level_main_scripts_entry loads for every level; the global script loads the solid
 * macro preset's as a display list on LAYER_OPAQUE (1), and solid special preset 0x08's as a geo
 * layout that draws nothing */
const COMMON_MODEL = 0x74;
const SOLID_MACRO_MODEL = 0x55;
const SOLID_MACRO_LIST = 0x080003b0;
const SOLID_PRESET_MODEL = 0x31;
/* and a model on LAYER_TRANSPARENT (5), which no object here uses */
const TRANSLUCENT_MODEL = 0x56;
const EMPTY_GEO = 0x08000210;
const STATIC_AT: Vec3 = [600, 0, -700];

/* a square floor at y 0 from (-1000, -1000) to (1000, 1000), one raised floor, one wall, one ceiling */
const VERTICES = [
    [-1000, 0, -1000],
    [1000, 0, -1000],
    [1000, 0, 1000],
    [-1000, 0, 1000],
    [0, 500, 0],
    [0, 0, 0],
    [0, 500, 500],
];
const COLLISION = words(
    0x40, VERTICES.length, ...VERTICES.flat(),
    /* SURFACE_DEFAULT: two floors (wound to face up), a wall and a ceiling */
    0x00, 4, 0, 3, 2, 0, 2, 1, 5, 4, 6, 0, 1, 2,
    /* SURFACE_FLOWING_WATER has a force word after each triangle */
    0x0e, 1, 0, 3, 2, 99,
    /* SURFACE_DEATH_PLANE, and a triangle with no area */
    0x0a, 2, 0, 3, 2, 0, 0, 0,
    0x41,
    /* special objects, one of each preset type (4 to 7 words); the preset is the word's low byte;
     * then the static object, turned a quarter (rotation 0x40) */
    0x43, 6,
    0x01, 1, 2, 3,
    0x08, 1, 2, 3, 90,
    0x14, 1, 2, 3, 90, 7,
    0x1e, 1, 2, 3, 4, 5, 6,
    0x0125, 1, 2, 3, 90,
    STATIC_PRESET, ...STATIC_AT, 0x40,
    /* environment regions: id, x1, z1, x2, z2, height: water, gas, and one no query reads */
    0x44, 3,
    0, -500, -400, 500, 600, 100,
    50, 1, 2, 3, 4, 5,
    51, 7, 7, 7, 7, 7,
    /* a surface after them is read too: SURFACE_NOT_SLIPPERY */
    0x15, 1, 0, 3, 2,
    0x42,
);

/* preset id → SPTYPE_*, as a preset table gives them */
const PRESETS: ReadonlyMap<number, number> = new Map([[0x01, 0], [0x08, 1], [0x14, 2], [0x1e, 3], [0x25, 4], [STATIC_PRESET, 1]]);

describe('Super Mario 64 collision data (surface_load.c)', () => {
    it.each([
        ['wound counter-clockwise from above (y up)', [[0, 0, 0], [0, 0, 1], [1, 0, 0]], 'floor'],
        ['the other way', [[0, 0, 0], [1, 0, 0], [0, 0, 1]], 'ceiling'],
        ['upright', [[0, 0, 0], [0, 1, 0], [1, 0, 0]], 'wall'],
        ['steep, but y of the unit normal above 0.01', [[0, 0, 0], [0, 0, 1], [1, 99, 0]], 'floor'],
        ['with no area', [[0, 0, 0], [1, 1, 1], [2, 2, 2]], null],
    ])('calls a triangle %s a %s', (_, corners, kind) => {
        const t: readonly [Vec3, Vec3, Vec3] = [
            [corners[0]?.[0] ?? 0, corners[0]?.[1] ?? 0, corners[0]?.[2] ?? 0],
            [corners[1]?.[0] ?? 0, corners[1]?.[1] ?? 0, corners[1]?.[2] ?? 0],
            [corners[2]?.[0] ?? 0, corners[2]?.[1] ?? 0, corners[2]?.[2] ?? 0],
        ];
        expect(surfaceKind(t)).toBe(kind);
    });

    it('reads vertices, surfaces by type, force words, special objects by preset type, regions, and on to the end', () => {
        const { surfaces, regions, specials } = readCollision(COLLISION, PRESETS);
        expect(surfaces.map(s => [s.type, s.kind])).toEqual([
            [0, 'floor'],
            [0, 'floor'],
            [0, 'wall'],
            [0, 'ceiling'],
            [0x0e, 'floor'],
            [0x0a, 'floor'],
            [0x15, 'floor'],
        ]);
        expect(regions).toEqual([
            { id: 0, kind: 'water', x1: -500, z1: -400, x2: 500, z2: 600, y: 100 },
            { id: 50, kind: 'gas', x1: 1, z1: 2, x2: 3, z2: 4, y: 5 },
        ]);
        expect(surfaces[0]?.corners).toEqual([[-1000, 0, -1000], [-1000, 0, 1000], [1000, 0, 1000]]);
        /* after the force word, the next section was read as a section, not as a vertex index */
        expect(surfaces[5]?.type).toBe(0x0a);
        /* types 1, 2 and 4 lead with a y rotation; 0 and 3 have none; only type 2 has params after it */
        expect(specials.map(o => [o.preset, o.position, o.rotation, o.params])).toEqual([
            [0x01, [1, 2, 3], 0, 0],
            [0x08, [1, 2, 3], 90, 0],
            [0x14, [1, 2, 3], 90, 7],
            [0x1e, [1, 2, 3], 0, 0],
            [0x25, [1, 2, 3], 90, 0],
            [STATIC_PRESET, STATIC_AT, 0x40, 0],
        ]);
    });

    it('keeps reading surfaces after a TERRAIN_LOAD_CONTINUE, as load_area_terrain does', () => {
        const { surfaces } = readCollision(words(0x40, 3, 0, 0, 0, 0, 0, 100, 100, 0, 0, 0x41, 0x15, 1, 0, 1, 2, 0x41, 0x42), PRESETS);
        expect(surfaces.map(s => [s.type, s.kind])).toEqual([[0x15, 'floor']]);
    });

    it.each([
        ['a vertex past the list', words(0x40, 1, 0, 0, 0, 0x00, 1, 0, 0, 1, 0x41), /vertex 1 of 1/],
        ['a section that is no surface type', words(0x40, 0, 0x50), /section 0x50/],
        ['surfaces before vertices', words(0x00, 1, 0, 0, 0, 0x41), /before any vertices/],
        ['data that ends early', words(0x40, 3, 0, 0), /runs past/],
        ['a special object of a preset the table lacks', words(0x43, 1, 0x7f02, 0, 0, 0, 0x42), /special object 0 has preset 0x2/],
        ['regions that end early', words(0x44, 2, 0, 1, 2, 3, 4, 5, 0, 1), /runs past/],
        ['data with no end', words(0x40, 0), /runs past/],
    ])('refuses %s', (_, bytes, error) => {
        expect(() => readCollision(bytes, PRESETS)).toThrow(error);
    });

    it('refuses a special object whose preset has a type outside 0..4', () => {
        expect(() => readCollision(words(0x43, 1, 0x02, 0, 0, 0, 0x42), new Map([[0x02, 5]]))).toThrow(/preset 0x2 has type 5, not 0..4/);
    });

    it.each([
        [0, 'water'],
        [49, 'water'],
        [50, 'gas'],
        [60, 'gas'],
        [51, null],
        [55, null],
    ])('reads region id %i as %s, as the game queries it', (id, kind) => {
        const { regions } = readCollision(words(0x44, 1, id, -1, -1, 1, 1, 0, 0x42), PRESETS);
        expect(regions.map(r => r.kind)).toEqual(kind ? [kind] : []);
    });
});

const region = (kind: EnvironmentRegion['kind'], y: number, [x1, z1, x2, z2] = [-1000, -1000, 1000, 1000]): EnvironmentRegion => ({ id: kind === 'water' ? 0 : 50, kind, x1, z1, x2, z2, y });

describe("the static floor under a point (find_floor, for DROP_TO_FLOOR)", () => {
    /* floors over (0..1000, 0..1000), wound to face up, at heights given by their first corner */
    const floorAt = (y: number, type = 0, firstY = y): Surface => ({
        type,
        kind: 'floor',
        corners: [
            [0, firstY, 0],
            [0, y, 1000],
            [1000, y, 0],
        ],
    });

    it.each([
        ['the floor under it', [floorAt(100)], 300, 100],
        ['a floor up to 78 above it', [floorAt(378)], 300, 378],
        ['no floor more than 78 above it', [floorAt(379)], 300, -11000],
        /* sorted by the first corner's height, highest first ("surface cucking"): a sloped floor
         * whose first corner is higher wins over a higher floor, and one whose first corner is
         * lower loses to a floor under it, wherever its other corners are */
        ['the first floor in partition order, not the highest', [floorAt(200), floorAt(100, 0, 250)], 300, 175],
        ['a floor under one whose first corner is lower', [floorAt(300, 0, 100), floorAt(150)], 300, 150],
        ['load order among first corners at one height', [floorAt(150), floorAt(150, 0x15)], 300, 150],
        /* an intangible floor is looked past from 200 below it */
        ['the floor under an intangible one', [floorAt(250, 0x12), floorAt(20)], 300, 20],
        ['the intangible floor when none is under it', [floorAt(250, 0x12), floorAt(200)], 300, 250],
        ['past a camera-only floor', [floorAt(250, 0x72), floorAt(100)], 300, 100],
    ])('finds %s', (_, floors, y, height) => {
        expect(staticFloorFinder(floors)(250, y, 250)).toBeCloseTo(height, 3);
    });

    it('finds nothing past the level boundary, even over a floor', () => {
        const wide: Surface = {
            type: 0,
            kind: 'floor',
            corners: [
                [-0x3000, 100, -0x3000],
                [-0x3000, 100, 0x5000],
                [0x5000, 100, -0x3000],
            ],
        };
        expect([0x1fff, 0x2000, -0x2000].map(x => staticFloorFinder([wide])(x, 300, -250))).toEqual([100, -11000, -11000]);
    });
});

describe('Super Mario 64 water and gas (find_water_level, find_poison_gas_level)', () => {
    it.each([
        ['inside the box', 0, 0, 100],
        ['on its x edge, which the game leaves out', 1000, 0, null],
        ['on its z edge, likewise', 0, -1000, null],
        ['outside it', 0, 1500, null],
    ])('finds the water %s', (_, x, z, level) => {
        expect(waterLevelAt([region('water', 100)], x, z)).toBe(level);
    });

    it('takes the first box that holds the point, as the game does, and each query only its own kind', () => {
        expect(waterLevelAt([region('gas', 900), region('water', -50), region('water', 100)], 0, 0)).toBe(-50);
        expect(gasLevelAt([region('water', -50), region('gas', 900)], 0, 0)).toBe(900);
    });

    const floor = (y: number, type = 0, at = 0): Surface => ({ type, kind: 'floor', corners: [[at - 30, y, at - 30], [at - 30, y, at + 30], [at + 30, y, at + 30]] });
    it.each([
        ['ground under the water', floor(0), [region('water', 100)], 'water'],
        ['ground above it (an island)', floor(200), [region('water', 100)], 'ground'],
        ['ground at its surface', floor(100), [region('water', 100)], 'ground'],
        ['ground beside the box', floor(0, 0, 3000), [region('water', 100)], 'ground'],
        ['lava under the water', floor(0, 0x01), [region('water', 100)], 'lava'],
        ['quicksand under the water', floor(0, 0x21), [region('water', 100)], 'quicksand'],
        ['ground in the gas', floor(0), [region('gas', 100)], 'gas'],
        ['ground under water and gas', floor(0), [region('gas', 100), region('water', 100)], 'water'],
        ['ground under a lower first box and a higher second', floor(0), [region('water', -50), region('water', 100)], 'ground'],
    ])('draws %s as %s', (_, s, regions, style) => {
        expect(styleOf(s, regions)).toBe(style);
    });
});

/* A preset table laid out as sSpecialObjectPresets: null start, entries, null end. */
function presetTable(entries: ReadonlyArray<readonly [number, number, number, number?, number?]>) {
    const out = new Uint8Array((entries.length + 2) * 8);
    const v = new DataView(out.buffer);
    v.setUint8(1, 1);
    entries.forEach(([id, type, behaviour, defParam = 0, model = 0], i) => {
        v.setUint8((i + 1) * 8, id);
        v.setUint8((i + 1) * 8 + 1, type);
        v.setUint8((i + 1) * 8 + 2, defParam);
        v.setUint8((i + 1) * 8 + 3, model);
        v.setUint32((i + 1) * 8 + 4, behaviour);
    });
    v.setUint8((entries.length + 1) * 8, 0xff);
    return out;
}
/* a one-entry table whose null end has this type and behaviour */
function withEnd(type: number, behaviour: number) {
    const table = presetTable([[0x01, 0, 0x13000100]]);
    const v = new DataView(table.buffer);
    v.setUint8(16 + 1, type);
    v.setUint32(16 + 4, behaviour);
    return table;
}
/* a one-entry table whose null start has defParam set */
function withStartByte2() {
    const table = presetTable([[0x01, 0, 0x13000100]]);
    table[2] = 1;
    return table;
}
/* the type-4 preset (SPTYPE_DEF_PARAM_AND_YROT) has a defParam of its own */
const DEF_PARAM = 9;
/* each preset's behaviour (the static one's bhvStaticObject) and model: distinct, and none its defParam */
const presetBehaviour = (id: number, i: number) => (id === STATIC_PRESET ? S.bhvStaticObject : 0x13000100 + i * 0x40);
const presetModel = (id: number, i: number) => (id === STATIC_PRESET ? STATIC_MODEL : 0x30 + i);
const PRESET_TABLE = presetTable([...PRESETS].map(([id, type], i) => [id, type, presetBehaviour(id, i), type === 4 ? DEF_PARAM : 0, presetModel(id, i)] as const));


/* An MIO0 block of nothing but literals (mio0.ts reads it as any other). */
function mio0Literals(data: Uint8Array): Uint8Array {
    const flagWords = Math.ceil(data.length / 32);
    const out = new Uint8Array(16 + flagWords * 4 + data.length);
    const v = new DataView(out.buffer);
    v.setUint32(0, 0x4d494f30);
    v.setUint32(4, data.length);
    v.setUint32(8, 16 + flagWords * 4);
    v.setUint32(12, 16 + flagWords * 4);
    for (let i = 0; i < flagWords; i++) v.setUint32(16 + i * 4, 0xffffffff);
    out.set(data, 16 + flagWords * 4);
    return out;
}

const LEVEL = C.LEVEL_CASTLE_GROUNDS;
const START: Vec3 = [250, 0, -400];
const WANTED: ReadonlySet<number> = new Set(SM64_LEVELS.map(l => l.num));
/* area 2's collision, raw in segment 8: one floor of SURFACE_NOT_SLIPPERY */
const AREA_2_COLLISION = words(0x40, 3, 0, 0, 0, 0, 0, 100, 100, 0, 0, 0x15, 1, 0, 1, 2, 0x41, 0x42);
/* a solid object's model, at 0x08000100: a 200-unit square floor around its origin */
const OBJECT_MODEL = words(0x40, 4, -100, 0, -100, 100, 0, -100, 100, 0, 100, -100, 0, 100, 0x00, 2, 0, 3, 2, 0, 2, 1, 0x41, 0x42);
/* area 1's macro objects, at 0x08000180: one of the solid preset, turned a quarter, a red coin
 * over the square floor, clear of the water box, and the end */
const SOLID_MACRO = 7;
const RED_COIN_AT: Vec3 = [-800, 100, -700];
const MACRO_LIST = words((0x20 << 9) | (SOLID_MACRO + 31), -3000, 0, 0, 0, C.macro_red_coin + 31, ...RED_COIN_AT, 0, -1);
/* the behaviour segment (0x13): each special preset's script (0x13000100 + i × 0x40) and the
 * macro presets' (0x13000000) do nothing, but preset 0x08's (0x13000140) and 0x13000300 load the model */
const SOLID_BEHAVIOUR = 0x13000300;
const BEHAVIOUR_SEGMENT = new Uint8Array(0x4000);
{
    const v = new DataView(BEHAVIOUR_SEGMENT.buffer);
    for (let at = 0; at < 0x300; at += 0x40) v.setUint32(at + 4, 0x08000000);
    /* bhvRedCoin's and bhvWarpPipe's scripts, which do nothing here */
    for (const bhv of [S.bhvRedCoin, S.bhvWarpPipe, S.bhvKingBobomb]) v.setUint32((bhv & 0xffffff) + 4, 0x08000000);
    /* bhvStaticObject's: BEGIN, BREAK */
    v.setUint32((S.bhvStaticObject & 0xffffff) + 4, 0x0a000000);
    for (const at of [0x140, 0x300]) [0x00000000, 0x2a000000, 0x08000100, 0x08000000].forEach((w, i) => v.setUint32(at + i * 4, w));
}
/* sMacroObjectPresets, just before the special table: macro_count entries, one of them solid */
const MACRO_TABLE = new Uint8Array(C.macro_count * 8);
{
    const v = new DataView(MACRO_TABLE.buffer);
    for (let i = 0; i < C.macro_count; i++) v.setUint32(i * 8, i === SOLID_MACRO ? SOLID_BEHAVIOUR : i === C.macro_red_coin ? S.bhvRedCoin : 0x13000000);
    /* the solid preset's model and param */
    v.setInt16(SOLID_MACRO * 8 + 4, SOLID_MACRO_MODEL);
    v.setInt16(SOLID_MACRO * 8 + 6, 3);
}
/*
 * What area 1 looks like, in segment 8: its geo layout (0x08000200) draws one display list
 * (0x08000220), which loads a 4 × 4 RGBA16 texture of pure red (0x08000300) and draws one
 * triangle with it (vertices at 0x08000280) over the square floor, clear of the water box.
 * Area 2's layout (0x08000210) draws nothing.
 */
const RED: readonly [number, number, number] = [255, 0, 0];
const GEO_AREA_1 = [0x15010000, 0x08000220, 0x01000000];
const GEO_AREA_2 = [0x01000000];
const LOOK_LIST = [
    0xfd100000, 0x08000300,
    /* G_SETTILE tile 0, RGBA 16-bit; G_LOADBLOCK; G_SETTILESIZE 4 × 4 (10.2 fixed point) */
    0xf5100000, 0x00000000,
    0xf3000000, 0x07000000,
    0xf2000000, 0x0000c00c,
    0xbb000001, 0xffffffff,
    /* G_VTX: 3 vertices to v0, 48 bytes; G_TRI1 0, 1, 2 (× 10) */
    0x04200030, 0x08000280,
    0xbf000000, 0x00000a14,
    0xb8000000, 0,
];
const LOOK_VERTICES = words(...[[-900, 0, -900], [-900, 0, -600], [-600, 0, -600]].flatMap(p => [...p, 0, 0, 0, 0, 0]));
const RED_TEXTURE = words(...Array<number>(16).fill(0xf801 - 0x10000));

/* OBJECT_WITH_ACTS(model, x, y, z, angles in degrees, bhvParam, bhv, acts) */
const object = (acts: number, [x, y, z]: Vec3, [ax, ay, az]: Vec3, param: number, behaviour: number, model = 0) => [
    0x24180000 | (acts << 8) | model,
    ((x & 0xffff) << 16) | (y & 0xffff),
    ((z & 0xffff) << 16) | (ax & 0xffff),
    ((ay & 0xffff) << 16) | (az & 0xffff),
    param,
    behaviour,
];
/* area 1's solid object: 3000 along x, turned −12° / 180° / 12° (pitch, yaw, roll) */
const SOLID_OBJECT = object(0x1f, [3000, 300, 0], [-12, 180, 12], 0x05020000, SOLID_BEHAVIOUR);
/* a warp pipe placed with OBJECT, whose acts byte 0x1F means every act */
const PIPE_AT: Vec3 = [-600, 0, -900];
const PIPE_MODEL = 0x12;
const PIPE = object(0x1f, PIPE_AT, [0, 0, 0], 0, S.bhvWarpPipe, PIPE_MODEL);
/* the static object's model (STATIC_GEO): under GEO_CULLING_RADIUS, one display list
 * (0x08000360) of one unlit triangle in its vertices' blue (0x08000380) */
const BLUE: readonly [number, number, number] = [0, 0, 255];
const STATIC_MODEL_GEO = [0x20000834, 0x04000000, 0x15010000, 0x08000360, 0x05000000, 0x01000000];
const STATIC_MODEL_LIST = [0xb6000000, 0x00020000, 0x04200030, 0x08000380, 0xbf000000, 0x00000a14, 0xb8000000, 0];
const STATIC_MODEL_VERTICES = words(...[[0, 0, 0], [0, 0, 200], [200, 0, 200]].flatMap(p => [...p, 0, 0, 0, 0x0000, 0xffff - 0x10000]));
/* the solid macro preset's model (SOLID_MACRO_LIST): one unlit triangle in its vertices' green
 * (0x080003d0) over a corner of its square floor */
const GREEN: readonly [number, number, number] = [0, 255, 0];
const SOLID_MACRO_MODEL_LIST = [0xb6000000, 0x00020000, 0x04200030, 0x080003d0, 0xbf000000, 0x00000a14, 0xb8000000, 0];
const SOLID_MACRO_MODEL_VERTICES = words(...[[0, 0, 0], [0, 0, 100], [100, 0, 100]].flatMap(p => [...p, 0, 0, 0, 0x00ff, 0x00ff]));

type RomOptions = Partial<
    Record<
        | 'secondScriptsSegment'
        | 'terrainOutsideArea'
        | 'secondTerrain'
        | 'areaWithoutTerrain'
        | 'unfollowedJump'
        | 'levelNotExecuted'
        | 'levelTwice'
        | 'wrongLength'
        | 'unknownCommand'
        | 'noPresetTable'
        | 'secondPresetTable'
        | 'noObjects'
        | 'loadAfterTable'
        | 'modelAfterTable'
        | 'globalScriptLoadsSegment'
        | 'noSpecialObject'
        | 'starGiver',
        boolean
    >
>;

/*
 * A synthetic US ROM laid out as the game loads levels: the intro's EXIT_AND_EXECUTE into the
 * scripts segment (0x15), level_main_scripts_entry JUMP_LINKing to the level table, its
 * JUMP_IFs (one on another op, for Bob-omb Battlefield, and a menu's with a negative argument),
 * script_exec_<level>'s EXECUTE of the level's script into 0x0E, and the level's script: its
 * collision for area 1 in a MIO0 segment 7, a global JUMP_LINK (0x15) to a script that only
 * loads models, and a JUMP_LINK to its own sub-script holding area 2, whose collision is raw in
 * segment 8.
 */
function syntheticRom(opts: RomOptions = {}) {
    const bytes = new Uint8Array(0x10000);
    const v = new DataView(bytes.buffer);
    v.setUint32(0, 0x80371240);
    bytes.set([...'NSME'].map(c => c.charCodeAt(0)), 0x3b);
    const SCRIPTS = 0x1000;
    const LEVEL_SCRIPT = 0x2000;
    const OTHER_LEVEL_SCRIPT = 0x2800;
    const SEG7 = 0x3000;
    const SEG8 = 0x4000;
    const seg7 = mio0Literals(COLLISION);
    bytes.set(seg7, SEG7);
    bytes.set(AREA_2_COLLISION, SEG8);
    /* the special-object preset table, in the game code's data (4-byte aligned) */
    if (!opts.noPresetTable) bytes.set(PRESET_TABLE, 0x5000);
    bytes.set(MACRO_TABLE, 0x5000 - MACRO_TABLE.length);
    const BEHAVIOURS = 0x7000;
    bytes.set(BEHAVIOUR_SEGMENT, BEHAVIOURS);
    /* preset 0x08's script then begins its loop at once, loading nothing */
    if (opts.noSpecialObject) v.setUint32(BEHAVIOURS + 0x144, 0x08000000);
    bytes.set(OBJECT_MODEL, SEG8 + 0x100);
    bytes.set(MACRO_LIST, SEG8 + 0x180);
    const putWords = (at: number, ws: number[]) => ws.forEach((w, i) => v.setUint32(at + i * 4, w >>> 0));
    putWords(SEG8 + 0x200, GEO_AREA_1);
    putWords(SEG8 + 0x210, GEO_AREA_2);
    putWords(SEG8 + 0x220, LOOK_LIST);
    bytes.set(LOOK_VERTICES, SEG8 + 0x280);
    bytes.set(RED_TEXTURE, SEG8 + 0x300);
    putWords(SEG8 + 0x340, STATIC_MODEL_GEO);
    putWords(SEG8 + 0x360, STATIC_MODEL_LIST);
    bytes.set(STATIC_MODEL_VERTICES, SEG8 + 0x380);
    putWords(SEG8 + 0x3b0, SOLID_MACRO_MODEL_LIST);
    bytes.set(SOLID_MACRO_MODEL_VERTICES, SEG8 + 0x3d0);
    if (opts.secondPresetTable) bytes.set(PRESET_TABLE, 0x6004);
    const cmd = (at: number, ...ws: number[]) => ws.forEach((w, i) => v.setUint32(at + i * 4, w >>> 0));
    /* the intro, twice as in levels/intro/script.c */
    cmd(0x400, 0x01100015, SCRIPTS, SCRIPTS + 0x200, 0x15000000);
    cmd(0x500, 0x01100015, SCRIPTS, SCRIPTS + 0x200, 0x15000000);
    if (opts.secondScriptsSegment) cmd(0x600, 0x01100015, SCRIPTS, SCRIPTS + 0x300, 0x15000000);
    /* level_main_scripts_entry: the behaviour segment's LOAD_RAW, a common model, an EXECUTE of
     * the menu (not followed), the JUMP_LINK, EXIT */
    const lateLoad = opts.loadAfterTable ? [0x170c0005, SEG8, SEG8 + 0x200] : opts.modelAfterTable ? [0x22080000 | COMMON_MODEL, STATIC_GEO] : [];
    cmd(
        SCRIPTS,
        0x170c0013, BEHAVIOURS, BEHAVIOURS + BEHAVIOUR_SEGMENT.length,
        0x22080000 | COMMON_MODEL, STATIC_GEO,
        0x00100014, 0x8000, 0x8100, 0x14000000,
        0x06080000, 0x15000040,
        ...lateLoad,
        0x02040000,
    );
    /* script_exec_level_table: GET_OR_SET; JUMP_IF(OP_NEQ, LEVEL_BOB, a real EXECUTE), which
     * must not be read as Bob-omb Battlefield's; a menu's JUMP_IF(OP_EQ, -1, an EXIT); the
     * level's; EXIT */
    cmd(SCRIPTS + 0x40, 0x3c040103, 0x0c0c0300, C.LEVEL_BOB, 0x150000c0, 0x0c0c0200, -1, 0x150000e0);
    cmd(SCRIPTS + 0x5c, 0x0c0c0200, LEVEL, opts.levelNotExecuted ? 0x150000e0 : 0x15000080);
    cmd(SCRIPTS + 0x68, ...(opts.levelTwice ? [0x0c0c0200, LEVEL, 0x150000c0] : []), 0x02040000);
    /* script_exec_castle_grounds, another level's EXECUTE, and an EXIT */
    cmd(SCRIPTS + 0x80, 0x0010000e, LEVEL_SCRIPT, LEVEL_SCRIPT + 0x200, 0x0e000000, 0x07040000);
    cmd(SCRIPTS + 0xc0, 0x0010000e, OTHER_LEVEL_SCRIPT, OTHER_LEVEL_SCRIPT + 0x100, 0x0e000000, 0x07040000);
    cmd(SCRIPTS + 0xe0, 0x02040000);
    /* script_func_global_N: LOAD_MODEL_FROM_DL(model, list, layer) twice, LOAD_MODEL_FROM_GEO,
     * one with an id of 256 the game ignores, RETURN */
    cmd(
        SCRIPTS + 0x100,
        0x21080000 | (1 << 12) | SOLID_MACRO_MODEL, SOLID_MACRO_LIST,
        0x21080000 | (5 << 12) | TRANSLUCENT_MODEL, SOLID_MACRO_LIST,
        0x22080000 | SOLID_PRESET_MODEL, EMPTY_GEO,
        0x22080100, STATIC_GEO,
        ...(opts.globalScriptLoadsSegment ? [0x170c0005, SEG8, SEG8 + 0x200] : []),
        0x07040000,
    );
    /* level_castle_grounds_entry */
    cmd(
        LEVEL_SCRIPT,
        0x1b040000,
        0x180c0007, SEG7, SEG7 + seg7.length,
        0x170c0008, SEG8, SEG8 + 0x400,
        0x22080000 | STATIC_MODEL, STATIC_GEO,
        0x06080000, 0x15000100,
        ...(opts.terrainOutsideArea ? [0x2e080000, 0x07000000] : []),
        /* an object and a macro list outside any area, which the game ignores */
        ...object(0x1f, [0, 0, 0], [0, 0, 0], 0, SOLID_BEHAVIOUR),
        0x39080000, 0x08000180,
        0x1f080100, 0x08000200,
        ...(opts.noObjects
            ? []
            : [
                  ...SOLID_OBJECT,
                  ...PIPE,
                  ...(opts.starGiver ? object(0x1f, [0, 0, 0], [0, 0, 0], 0, S.bhvKingBobomb) : []),
                  /* placed in no act (no mask bit, or only bits 6 and 7, which no act tests), and one
                   * already killed: none spawns */
                  ...object(0x00, [0, 0, 0], [0, 0, 0], 0, SOLID_BEHAVIOUR),
                  ...object(0xc0, [0, 0, 0], [0, 0, 0], 0, SOLID_BEHAVIOUR),
                  ...object(0x1f, [0, 0, 0], [0, 0, 0], 0x0000ff00, SOLID_BEHAVIOUR),
                  0x39080000, 0x08000180,
              ]),
        0x2e080000, 0x07000000,
        ...(opts.secondTerrain ? [0x2e080000, 0x07000000] : []),
        0x20040000,
        0x06080000, 0x0e000180,
        ...(opts.unfollowedJump ? [0x05080000, 0x0e000000] : []),
        ...(opts.areaWithoutTerrain ? [0x1f080300, 0x08000210, 0x20040000] : []),
        0x2b0c0100, (180 << 16) | (START[0] & 0xffff), ((START[1] & 0xffff) << 16) | (START[2] & 0xffff),
        opts.wrongLength ? 0x02050000 : opts.unknownCommand ? 0x23040000 : 0x02040000,
    );
    /* its sub-script: area 2 */
    cmd(LEVEL_SCRIPT + 0x180, 0x1f080200, 0x08000210, 0x2e080000, 0x08000000, 0x20040000, 0x07040000);
    return bytes;
}

const romOf = (opts: RomOptions = {}) => readRom(file('sm64.z64', syntheticRom(opts)));
const scriptOf = (opts: RomOptions = {}): LevelScript => {
    const script = levelScripts(romOf(opts), WANTED).get(LEVEL);
    if (!script) throw new Error('no script');
    return script;
};

const outputsOf = (bytes: Uint8Array, id: string) => sm64Extractor().buildAsset(id, [file('sm64.z64', bytes)]);
const locationOf = (outputs: AssetOutput[]) => {
    const out = outputs.find(o => o.kind === 'location');
    if (out?.kind !== 'location') throw new Error('no location');
    return out.location;
};

describe('reading levels from the ROM (level_script.c)', () => {
    it("finds the level table through the scripts segment, by OP_EQ only, and reads both areas and the start", () => {
        const rom = romOf();
        const scripts = levelScripts(rom, WANTED);
        expect([...scripts.keys()]).toEqual([LEVEL]);
        const level = readLevel(rom, scriptOf());
        expect(level.start).toEqual({ area: 1, x: START[0], y: START[1], z: START[2] });
        expect(level.areas.map(a => a.index)).toEqual([1, 2]);
        const presets = findSpecialPresets(rom);
        expect(readCollision(level.areas[0]?.collision ?? new Uint8Array(), presets.types).surfaces).toHaveLength(7);
        expect(readCollision(level.areas[1]?.collision ?? new Uint8Array(), presets.types).surfaces.map(s => s.type)).toEqual([0x15]);
    });

    it("collects an area's placed objects as the game spawns them, its macro list, and the shared segments", () => {
        const rom = romOf();
        const level = readLevel(rom, scriptOf());
        /* the one outside an area, the one in no act and the one already killed are left out */
        expect(level.areas.map(a => a.objects)).toEqual([
            /* degrees become deg × 0x8000 / 180, truncated toward zero (±2184.5 → ±2184), as an s16 */
            [
                /* OBJECT's acts 0x1F is every act, as level_cmd_place_object reads it */
                { behaviour: SOLID_BEHAVIOUR, model: 0, position: [3000, 300, 0], angles: [-2184, -0x8000, 2184], param1: 5, param2: 2, acts: ACT_BITS },
                { behaviour: S.bhvWarpPipe, model: PIPE_MODEL, position: PIPE_AT, angles: [0, 0, 0], param1: 0, param2: 0, acts: ACT_BITS },
            ],
            [],
        ]);
        expect(level.areas.map(a => a.macroObjects?.subarray(0, MACRO_LIST.length))).toEqual([MACRO_LIST, undefined]);
        expect(level.segments.get(0x13)).toEqual(BEHAVIOUR_SEGMENT);
        /* the models loaded by id: for every level, by the level, and by the global script */
        expect(level.models).toEqual(
            new Map([
                [COMMON_MODEL, { kind: 'geo', address: STATIC_GEO }],
                [STATIC_MODEL, { kind: 'geo', address: STATIC_GEO }],
                [SOLID_MACRO_MODEL, { kind: 'list', address: SOLID_MACRO_LIST, layer: 1 }],
                [TRANSLUCENT_MODEL, { kind: 'list', address: SOLID_MACRO_LIST, layer: 5 }],
                [SOLID_PRESET_MODEL, { kind: 'geo', address: EMPTY_GEO }],
            ]),
        );
        expect(findMacroPresets(rom, findSpecialPresets(rom))[SOLID_MACRO]).toEqual({ behaviour: SOLID_BEHAVIOUR, model: SOLID_MACRO_MODEL, param: 3 });
        /* the macro list given before the first AREA is dropped with it */
        const bare = readLevel(romOf({ noObjects: true }), scriptOf({ noObjects: true }));
        expect(bare.areas.map(a => [a.objects, a.macroObjects])).toEqual([
            [[], null],
            [[], null],
        ]);
    });

    it.each([
        [
            'a table that would start before the ROM',
            (bytes: Uint8Array) => {
                bytes.fill(0, 0x5000, 0x5000 + PRESET_TABLE.length);
                bytes.set(PRESET_TABLE, 0x200);
            },
            /would start before the ROM/,
        ],
        ['a behaviour outside segment 0x13', (bytes: Uint8Array) => new DataView(bytes.buffer).setUint32(0x5000 - C.macro_count * 8 + 5 * 8, 0x07000000), /macro object preset 5's behaviour 0x7000000 is not in segment 0x13/],
    ])('refuses a macro preset table with %s', (_, change, error) => {
        const bytes = syntheticRom();
        change(bytes);
        const rom = readRom(file('sm64.z64', bytes));
        expect(() => findMacroPresets(rom, findSpecialPresets(rom))).toThrow(error);
    });

    it.each([
        ['two different scripts segments', { secondScriptsSegment: true }, /found 2/],
        ["a level's JUMP_IF that EXECUTEs no level script", { levelNotExecuted: true }, /level 16's JUMP_IF does not EXECUTE/],
        ['a level in the table twice', { levelTwice: true }, /level 16 is in the level table twice/],
        ['a segment loaded after the level table', { loadAfterTable: true }, /loads a segment after the level table/],
        ['a model loaded after the level table', { modelAfterTable: true }, /loads a model after the level table/],
    ])('refuses %s', (_, opts: RomOptions, error) => {
        expect(() => levelScripts(romOf(opts), WANTED)).toThrow(error);
    });

    it.each([
        ['collision outside an area', { terrainOutsideArea: true }, /TERRAIN outside an area/],
        ['an area with two TERRAINs', { secondTerrain: true }, /area 1 has two TERRAINs/],
        ['an area with no TERRAIN', { areaWithoutTerrain: true }, /area 3 ends without a TERRAIN/],
        ["a command changing the script's flow", { unfollowedJump: true }, /command 0x5 at offset 0x[0-9a-f]+ changes the script's flow/],
        ['a command of the wrong length', { wrongLength: true }, /command 0x2 at offset 0x[0-9a-f]+ has length 5, not 4/],
        ['an unknown command', { unknownCommand: true }, /unknown command 0x23 at offset/],
        ['a global script that does more than load models', { globalScriptLoadsSegment: true }, /global script 0x15000100: command 0x17 at offset 0x20, where only model loads are read/],
    ])('refuses %s', (_, opts: RomOptions, error) => {
        const rom = romOf(opts);
        expect(() => readLevel(rom, scriptOf(opts))).toThrow(error);
    });
});

describe('the special-object preset table (special-presets.ts)', () => {
    it('reads each preset type, the null entries included, from the one table in the ROM', () => {
        expect([...findSpecialPresets(romOf()).types]).toEqual([[0, 1], ...PRESETS, [0xff, 0]]);
        /* the type-4 preset's defParam, and none for the others */
        expect([...findSpecialPresets(romOf()).defParams]).toEqual([[0, 0], ...[...PRESETS].map(([id, type]) => [id, type === 4 ? DEF_PARAM : 0]), [0xff, 0]]);
        /* and each one's behaviour, none (0) for the null entries */
        expect([...findSpecialPresets(romOf()).behaviours]).toEqual([[0, 0], ...[...PRESETS.keys()].map((id, i) => [id, presetBehaviour(id, i)]), [0xff, 0]]);
        /* and each one's model (its fourth byte), none (0) for the null entries */
        expect([...findSpecialPresets(romOf()).models]).toEqual([[0, 0], ...[...PRESETS.keys()].map((id, i) => [id, presetModel(id, i)]), [0xff, 0]]);
    });

    it('reads a table of exactly 256 entries, the nulls included', () => {
        const bytes = syntheticRom({ noPresetTable: true });
        bytes.set(presetTable(Array.from({ length: 254 }, (_, i) => [(i % 200) + 1, 0, 0x13000100] as const)), 0x5000);
        expect(findSpecialPresets(readRom(file('sm64.z64', bytes))).types.get(0xff)).toBe(0);
    });

    it('refuses a table cut off by the end of the ROM', () => {
        const bytes = syntheticRom({ noPresetTable: true });
        const unended = PRESET_TABLE.subarray(0, PRESET_TABLE.length - 8);
        bytes.set(unended, bytes.length - unended.length);
        expect(() => findSpecialPresets(readRom(file('sm64.z64', bytes)))).toThrow(/found 0/);
    });

    it('keeps the first entry for a preset id, as the game finds it', () => {
        const bytes = syntheticRom({ noPresetTable: true });
        bytes.set(presetTable([[0x01, 2, 0x13000100], [0x01, 0, 0x13000140]]), 0x5000);
        const table = findSpecialPresets(readRom(file('sm64.z64', bytes)));
        expect([table.types.get(0x01), table.behaviours.get(0x01)]).toEqual([2, 0x13000100]);
    });

    it.each([
        ['no table', { noPresetTable: true }, null, /found 0/],
        ['two tables', { secondPresetTable: true }, null, /found 2/],
        ['an entry of an unknown type', { noPresetTable: true }, presetTable([[0x01, 5, 0x13000100]]), /found 0/],
        ['an entry with no behaviour', { noPresetTable: true }, presetTable([[0x01, 0, 0]]), /found 0/],
        ['no entry between the nulls', { noPresetTable: true }, presetTable([]), /found 0/],
        ['a null start with its third byte set', { noPresetTable: true }, withStartByte2(), /found 0/],
        ['more than 256 entries', { noPresetTable: true }, presetTable(Array.from({ length: 255 }, (_, i) => [(i % 200) + 1, 0, 0x13000100] as const)), /found 0/],
        ['a null end with a behaviour', { noPresetTable: true }, withEnd(0, 0x13000100), /found 0/],
        ['a null end with a type', { noPresetTable: true }, withEnd(1, 0), /found 0/],
    ])('refuses a ROM with %s', (_, opts: RomOptions, table, error) => {
        const bytes = syntheticRom(opts);
        if (table) bytes.set(table, 0x5000);
        expect(() => findSpecialPresets(readRom(file('sm64.z64', bytes)))).toThrow(error);
    });
});

describe('the Super Mario 64 extractor', () => {
    it('lists every place the reader can report a level for, the star names and the HUD icons', () => {
        const list = sm64Extractor().listAssets([file('sm64.z64', syntheticRom())], 'files');
        expect(list.assets.map(a => a.id)).toEqual([...MAPPED_LOCATIONS, 'star-names', 'hud-icons']);
        expect(list.assets).toHaveLength(29);
    });

    it('says why it has nothing to build without the US ROM', () => {
        const jp = syntheticRom();
        jp[0x3e] = 'J'.charCodeAt(0);
        expect(sm64Extractor().listAssets([file('sm64 (J).z64', jp)], 'files').notes).toEqual([
            'sm64 (J).z64 is Super Mario 64 NSMJ.0; maps are built from the US ROM (NSME.0) only.',
        ]);
    });

    it('builds schema-valid floorplans and a location, a layer per area chosen by the room the reader reports', () => {
        const outputs = outputsOf(syntheticRom(), 'castle-grounds');
        for (const o of outputs) expect(AssetOutputSchema.safeParse(o).success).toBe(true);
        const location = locationOf(outputs);
        expect(LocationMetaSchema.safeParse(location).success).toBe(true);
        const map = location.map;
        if (!map) throw new Error('no map');
        expect(map.layers.map(l => [l.id, l.rooms])).toEqual([
            ['castle-grounds-area-1', [roomOf(LEVEL, 1)]],
            ['castle-grounds-area-2', [roomOf(LEVEL, 2)]],
        ]);
        expect(map.layers.map(l => l.landmarks.some(p => p.id === 'start'))).toEqual([true, false]);
        /* area 1's macro red coin, pinned with the flag the reader sets for it in its room */
        const [x, y, z] = RED_COIN_AT;
        expect(map.layers[0]?.landmarks.filter(p => p.category === 'red-coins')).toEqual([
            expect.objectContaining({ id: 'red-coins-1', world: RED_COIN_AT, collectedBy: { flag: takenFlag(roomOf(LEVEL, 1), x, y, z) } }),
        ]);
        expect(map.layers[0]?.landmarks.find(p => p.category === 'red-coins')).not.toHaveProperty('hiddenWhen');
        /* OBJECT's 0x1F is every act, the sixth included: shown in all of them */
        const pipe = map.layers[0]?.landmarks.find(p => p.category === 'pipes');
        expect(pipe).toMatchObject({ world: PIPE_AT });
        expect(pipe).not.toHaveProperty('hiddenWhen');
        /* area 1's water box covers the low floors: the extractor passes the regions to the drawing */
        const area1 = outputs.find(o => o.kind === 'floorplan' && o.id === 'castle-grounds-area-1');
        const fills = area1?.kind === 'floorplan' ? area1.drawing.layers.map(l => l.fill) : [];
        expect(fills).toContain(HAZARD_COLOURS.water);
        /* the triangle the geo layout draws over the floor, in its texture's colour, shaded for the floor's band */
        expect(fills.filter(f => [0, 1, 2, 3, 4, 5].some(band => shade(RED, band) === f))).toHaveLength(1);
        /* and the static special object's model, where it stands, in its own colour */
        expect(fills.filter(f => [0, 1, 2, 3, 4, 5].some(band => shade(BLUE, band) === f))).toHaveLength(1);
        expect([1, 2].map(area => selectMapLayer(map, { x: 0, y: 0, z: 0, headingDeg: 0, roomId: roomOf(LEVEL, area) }, null, 0).layerId)).toEqual([
            'castle-grounds-area-1',
            'castle-grounds-area-2',
        ]);
    });

    const area1Layers = (bytes: Uint8Array) => {
        const area1 = outputsOf(bytes, 'castle-grounds').find(o => o.kind === 'floorplan' && o.id === 'castle-grounds-area-1');
        if (area1?.kind !== 'floorplan') throw new Error('no area 1');
        return area1.drawing.layers.filter(l => l.fill);
    };

    it("draws the area's solid objects with its own surfaces: the special, macro and placed objects", () => {
        const floorPaths = (bytes: Uint8Array) => area1Layers(bytes).flatMap(l => l.paths).length;
        /* the placed objects' two floors, and the macro object's two and its model's triangle */
        expect(floorPaths(syntheticRom()) - floorPaths(syntheticRom({ noObjects: true }))).toBe(5);
        expect(floorPaths(syntheticRom({ noObjects: true })) - floorPaths(syntheticRom({ noObjects: true, noSpecialObject: true }))).toBe(2);
    });

    it("colours a solid object's floor with its model, loaded by a global script, where the object spawns", () => {
        const greens = (bytes: Uint8Array) => area1Layers(bytes).filter(l => [0, 1, 2, 3, 4, 5].some(band => shade(GREEN, band) === l.fill));
        const paths = greens(syntheticRom()).flatMap(l => l.paths);
        expect(paths).toHaveLength(1);
        /* where the object spawns: its model's (0, 0, 0), (0, 0, 100), (100, 0, 100) turned a
         * quarter, (x, z) to (z, -x), and moved to (-3000, 0, 0) */
        const layer = locationOf(outputsOf(syntheticRom(), 'castle-grounds')).map?.layers.find(l => l.id === 'castle-grounds-area-1');
        if (!layer) throw new Error('no area 1 layer');
        const spawned: Vec3[] = [[-3000, 0, 0], [-2900, 0, 0], [-2900, 0, -100]];
        const drawn = [...(paths[0] ?? '').matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])]);
        expect(drawn).toHaveLength(3);
        for (const [x, y, z] of spawned) {
            const p = worldToMapPoint(layer, { x, y, z, headingDeg: 0 });
            expect(drawn.some(([u = NaN, v = NaN]) => Math.abs(u - p.u) < 0.1 && Math.abs(v - p.v) < 0.1)).toBe(true);
        }
        expect(greens(syntheticRom({ noObjects: true }))).toEqual([]);
    });

    /* the ROM holds no code where King Bob-omb's call is: his home can't be read */
    it("fails the area's build when a giver's star home can't be read", () => {
        expect(() => outputsOf(syntheticRom({ starGiver: true }), 'castle-grounds')).toThrow(/king_bobomb_act_7\+0x8c/);
    });

    it('refuses a place whose level the ROM has no script for', () => {
        expect(() => outputsOf(syntheticRom(), 'bob')).toThrow(/no level 9/);
    });
});

const square = (y: number, type = 0): Surface[] => [
    { type, kind: 'floor', corners: [[-1000, y, -1000], [-1000, y, 1000], [1000, y, 1000]] },
    { type, kind: 'floor', corners: [[-1000, y, -1000], [1000, y, 1000], [1000, y, -1000]] },
];
const level = SM64_LEVELS.find(l => l.num === C.LEVEL_BOB);

describe('the Super Mario 64 map (map.ts)', () => {
    if (!level) throw new Error('no Bob-omb Battlefield');
    const build = (surfaces: Surface[], start: Vec3 | null = null, regions: EnvironmentRegion[] = []) =>
        placeToLocation({ id: 'bob', name: 'Bob-omb Battlefield' }, [{ level, area: 1, surfaces, regions, start, pins: [], look: [] }]);

    it('draws the start where the affine puts it, and faces heading 0 down the drawing (+z)', () => {
        const { location } = build(square(0), [500, 0, -500]);
        const layer = location.map?.layers[0];
        if (!layer) throw new Error('no layer');
        expect(layer.landmarks[0]).toMatchObject({ id: 'start', world: [500, 0, -500] });
        /* the 2000-unit square fits 952 px, centred in 1000 */
        const p = worldToMapPoint(layer, { x: 500, y: 0, z: -500, headingDeg: 0 });
        expect(p.u).toBeCloseTo(500 + 500 * 0.476);
        expect(p.v).toBeCloseTo(500 - 500 * 0.476);
        expect(p.screenHeadingDeg).toBe(180);
        /* faceAngle 0x4000 walks along +x: right */
        expect(worldToMapPoint(layer, { x: 0, y: 0, z: 0, headingDeg: 90 }).screenHeadingDeg).toBe(90);
    });

    it('leaves the death plane and ceilings out of the drawing and its fit', () => {
        const { drawings } = build([
            ...square(0),
            { type: 0x0a, kind: 'floor', corners: [[-9000, -5000, -9000], [-9000, -5000, 9000], [9000, -5000, 9000]] },
            { type: 0, kind: 'ceiling', corners: [[-9000, 900, -9000], [9000, 900, 9000], [-9000, 900, 9000]] },
        ]);
        const drawing: FloorplanDrawingOutput | undefined = drawings[0]?.drawing;
        expect(drawing?.layers.flatMap(l => l.paths)).toEqual(['M24 24L24 976L976 976Z', 'M24 24L976 976L976 24Z']);
    });

    it('draws higher floors later, and lava and quicksand in their own colours', () => {
        const { drawings } = build([...square(800), ...square(-200, 0x01), ...square(300, 0x21), ...square(0)]);
        const fills = drawings[0]?.drawing.layers.map(l => l.fill);
        /* eight floors in six bands by height: the lava pair in band 0, the ground pair over bands 1
         * and 2, the quicksand pair in band 3, the raised pair over 4 and 5. Nothing is drawn on
         * them, so the ground is the fallback, shaded by band. */
        expect(fills).toEqual([HAZARD_COLOURS.lava, shade(FALLBACK, 1), shade(FALLBACK, 2), HAZARD_COLOURS.quicksand, shade(FALLBACK, 4), shade(FALLBACK, 5)]);
    });

    it('never paints lower lava over a higher floor in its height band', () => {
        const tri = (y: number, type = 0): Surface => ({ type, kind: 'floor', corners: [[-1000, y, -1000], [-1000, y, 1000], [1000, y, 1000]] });
        /* eight floors in six bands: band 0 holds lava at y 0 and a platform at y 50 */
        const { drawings } = build([tri(50), tri(0, 0x01), ...[100, 200, 300, 400, 500, 600].map(y => tri(y))]);
        expect(drawings[0]?.drawing.layers.map(l => l.fill)).toEqual([HAZARD_COLOURS.lava, ...[0, 1, 2, 3, 4, 5].map(band => shade(FALLBACK, band))]);
    });

    it('draws floors under the water as water, in height order with the rest', () => {
        const { drawings } = build([...square(-500), ...square(800)], null, [{ id: 0, kind: 'water', x1: -2000, z1: -2000, x2: 2000, z2: 2000, y: 0 }]);
        /* the sunken pair in water (bands 0 and 1), the raised pair in bands 3 and 4 */
        expect(drawings[0]?.drawing.layers.map(l => l.fill)).toEqual([HAZARD_COLOURS.water, HAZARD_COLOURS.water, shade(FALLBACK, 3), shade(FALLBACK, 4)]);
    });

    it('draws walls as lines over the floors', () => {
        const { drawings } = build([...square(0), { type: 0, kind: 'wall', corners: [[0, 0, 0], [0, 500, 0], [0, 0, 500]] }]);
        expect(drawings[0]?.drawing.layers.at(-1)).toMatchObject({ stroke: '#dde4ec', paths: ['M500 500L500 500L500 738Z'] });
    });

    it('names areas by number, or by the names a level gives them', () => {
        const castle = SM64_LEVELS.find(l => l.num === C.LEVEL_CASTLE);
        if (!castle) throw new Error('no castle');
        const { location } = placeToLocation({ id: 'castle-inside', name: 'Inside the Castle' }, [
            { level: castle, area: 1, surfaces: square(0), regions: [], start: null, pins: [], look: [] },
            { level: castle, area: 3, surfaces: square(-1000), regions: [], start: null, pins: [], look: [] },
        ]);
        expect(location.map?.layers.map(l => [l.id, l.name])).toEqual([
            ['castle-inside-area-1', 'Ground floor'],
            ['castle-inside-area-3', 'Basement'],
        ]);
        const two = placeToLocation({ id: 'bob', name: 'Bob-omb Battlefield' }, [
            { level, area: 1, surfaces: square(0), regions: [], start: null, pins: [], look: [] },
            { level, area: 2, surfaces: square(0), regions: [], start: null, pins: [], look: [] },
        ]);
        expect(two.location.map?.layers.map(l => l.name)).toEqual(['Bob-omb Battlefield, area 1', 'Bob-omb Battlefield, area 2']);
    });

    it("picks each castle area's own layer by the reader's room", () => {
        const castle = SM64_LEVELS.find(l => l.num === C.LEVEL_CASTLE);
        if (!castle) throw new Error('no castle');
        const { location } = placeToLocation({ id: 'castle-inside', name: 'Inside the Castle' }, [
            { level: castle, area: 1, surfaces: square(0), regions: [], start: null, pins: [], look: [] },
            { level: castle, area: 3, surfaces: square(-1000), regions: [], start: null, pins: [], look: [] },
        ]);
        const map = location.map;
        if (!map) throw new Error('no map');
        const pick = (area: number) => selectMapLayer(map, { x: 0, y: 0, z: 0, headingDeg: 0, roomId: roomOf(C.LEVEL_CASTLE, area) }, null, 0).layerId;
        expect([pick(3), pick(1)]).toEqual(['castle-inside-area-3', 'castle-inside-area-1']);
    });

    it("gives a Bowser stage and its arena their own layers, the arena's picked by its level's room", () => {
        const [stage, arena] = [17, 30].map(num => SM64_LEVELS.find(l => l.num === num));
        if (!stage || !arena) throw new Error('no Bowser in the Dark World');
        const { location } = placeToLocation({ id: 'bitdw', name: 'Bowser in the Dark World' }, [
            { level: stage, area: 1, surfaces: square(0), regions: [], start: null, pins: [], look: [] },
            { level: arena, area: 1, surfaces: square(0), regions: [], start: null, pins: [], look: [] },
        ]);
        const map = location.map;
        if (!map) throw new Error('no map');
        expect(map.layers.map(l => [l.id, l.name])).toEqual([
            ['bitdw-area-1', 'Bowser in the Dark World'],
            ['bitdw-arena-area-1', 'Bowser arena'],
        ]);
        expect(selectMapLayer(map, { x: 0, y: 0, z: 0, headingDeg: 0, roomId: 30 * 8 + 1 }, null, 0).layerId).toBe('bitdw-arena-area-1');
        expect(selectMapLayer(map, { x: 0, y: 0, z: 0, headingDeg: 0, roomId: 17 * 8 + 1 }, null, 0).layerId).toBe('bitdw-area-1');
    });

    it('refuses an area with nothing to draw', () => {
        expect(() => build([{ type: 0x0a, kind: 'floor', corners: [[0, 0, 0], [0, 0, 1], [1, 0, 0]] }])).toThrow(/nothing to draw/);
    });
});

/*
 * Against the player's own ROM, when one is given (SM64_ROM=<path to the US .z64, .v64 or
 * .n64>): nothing from it is committed, so without it these don't run.
 */
/* the lists the look leaves out, by area, model and why (see the test using it) */
const LEFT_OUT: Record<string, string[]> = {
    'castle-inside-1': ['model 0x1d x2: 10 transformed', 'model 0x22 x1: 7 transformed', 'model 0x23 x2: 14 transformed', 'model 0x24 x2: 14 transformed', 'model 0x25 x4: 28 transformed', 'model 0x26 x2: 10 transformed', 'model 0x27 x1: 5 transformed'],
    'castle-inside-2': ['model 0x1d x1: 5 transformed', 'model 0x22 x3: 21 transformed', 'model 0x25 x2: 14 transformed'],
    'castle-inside-3': ['model 0x1d x3: 15 transformed', 'model 0x22 x1: 7 transformed', 'model 0x25 x2: 14 transformed', 'model 0x29 x1: 5 transformed'],
    'castle-grounds-1': ['model 0x26 x2: 10 transformed', 'model 0x29 x1: 5 transformed', 'model 0x89 x1: 4 switched'],
    'castle-courtyard-1': ['model 0x27 x1: 5 transformed'],
    'bbh-1': ['model 0x1d x25: 125 transformed', 'model 0x81 x2: 4 switched', 'model 0x89 x5: 20 switched'],
    'ccm-1': ['model 0x27 x1: 5 transformed', 'model 0x89 x2: 8 switched'],
    'ccm-2': ['model 0x27 x1: 5 transformed', 'model 0x89 x1: 4 switched'],
    'hmc-1': ['model 0x1d x4: 20 transformed', 'model 0x1f x6: 30 transformed', 'model 0x20 x2: 10 transformed', 'model 0x68 x1: 19 transformed', 'model 0x81 x5: 10 switched', 'model 0x89 x7: 28 switched'],
    'ssl-1': ['model 0x81 x2: 4 switched', 'model 0x89 x5: 20 switched'],
    'ssl-2': ['model 0x4 x3: 3 distant', 'model 0x89 x2: 8 switched'],
    'bob-1': ['model 0x81 x3: 6 switched', 'model 0x89 x4: 16 switched'],
    'sl-1': ['model 0x57 x1: 15 transformed', 'model 0x89 x3: 12 switched'],
    'sl-2': ['model 0x89 x3: 12 switched'],
    'wdw-1': ['model 0x81 x12: 24 switched', 'model 0x89 x7: 28 switched'],
    'wdw-2': ['model 0x81 x12: 24 switched', 'model 0x89 x4: 16 switched'],
    'jrb-1': ['model 0x81 x10: 20 switched', 'model 0x89 x5: 20 switched'],
    'jrb-2': ['model 0x89 x1: 4 switched'],
    'thi-1': ['model 0x89 x3: 12 switched'],
    'thi-2': ['model 0x81 x30: 60 switched', 'model 0x89 x2: 8 switched'],
    'ttc-1': ['model 0x89 x13: 52 switched'],
    'rr-1': ['model 0x81 x1: 2 switched', 'model 0x89 x4: 16 switched'],
    'bitdw-1': ['model 0x81 x4: 8 switched', 'model 0x89 x4: 16 switched'],
    'vcutm-1': ['model 0x55 x1: 4 switched', 'model 0x89 x4: 16 switched'],
    'bitfs-1': ['model 0x89 x4: 16 switched'],
    'bits-1': ['model 0x67 x1: 14 transformed', 'model 0x89 x1: 4 switched'],
    'lll-1': ['model 0x89 x2: 8 switched'],
    'ddd-2': ['model 0x81 x14: 28 switched', 'model 0x89 x2: 8 switched'],
    'wf-1': ['model 0x3 x1: 1 distant', 'model 0x4 x1: 1 distant', 'model 0x8 x1: 1 distant', 'model 0xa x1: 1 distant', 'model 0xe x1: 1 distant', 'model 0x67 x3: 42 transformed', 'model 0x89 x1: 4 switched', 'model 0xae x2: 2 distant', 'model 0xaf x1: 1 distant'],
    'pss-1': ['model 0x89 x1: 4 switched'],
    'cotmc-1': ['model 0x55 x1: 4 switched', 'model 0x89 x3: 12 switched'],
    'totwc-1': ['model 0x3 x22: 22 billboarded', 'model 0x55 x1: 4 switched', 'model 0x89 x1: 4 switched'],
    'wmotr-1': ['model 0x89 x7: 28 switched'],
    'ttm-1': ['model 0x81 x2: 4 switched', 'model 0x89 x1: 4 switched'],
    'ttm-2': ['model 0x37 x1: 1 billboarded', 'model 0x38 x1: 1 billboarded', 'model 0x39 x1: 1 billboarded', 'model 0x3a x1: 1 billboarded'],
    'ttm-3': ['model 0x37 x2: 2 billboarded', 'model 0x38 x1: 1 billboarded', 'model 0x39 x1: 1 billboarded', 'model 0x3a x2: 2 billboarded'],
    'ttm-4': ['model 0x38 x1: 1 billboarded', 'model 0x39 x1: 1 billboarded', 'model 0x3a x1: 1 billboarded'],
    'bitdw-arena-1': ['model 0x3 x16: 16 billboarded'],
};
const ROM_PATH = process.env.SM64_ROM;
describe.runIf(ROM_PATH)('a US ROM', () => {
    let bytes = new Uint8Array();
    let built = new Map<string, AssetOutput[]>();
    beforeAll(() => {
        bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        const extractor = sm64Extractor();
        built = new Map(MAPPED_LOCATIONS.map(id => [id, extractor.buildAsset(id, [file('sm64', bytes)])]));
    });

    /* building walks every object every area spawns: an unread native or a pose the reader
     * can't follow in a solid object throws in beforeAll */
    it('builds every place, schema-valid', () => {
        expect(built.size).toBe(27);
        for (const outputs of built.values()) for (const o of outputs) expect(AssetOutputSchema.safeParse(o).success).toBe(true);
    });

    /* every level has a layer for each of its areas, on its own place, and no room is listed twice */
    it("lists each level's areas as rooms on its own place", () => {
        const rooms = [...built.entries()].flatMap(([id, outputs]) => (locationOf(outputs).map?.layers ?? []).flatMap(l => l.rooms.map(r => [id, r] as const)));
        expect(new Set(rooms.map(([, r]) => r)).size).toBe(rooms.length);
        for (const l of SM64_LEVELS) {
            const own = rooms.filter(([, r]) => Math.floor(r / 8) === l.num);
            expect(own.length).toBeGreaterThan(0);
            expect(own.every(([id]) => id === l.location)).toBe(true);
        }
        expect(rooms).toHaveLength(45);
    });

    /*
     * The preset table is right only if every area's special objects take exactly the words their
     * types say: one wrong length and the read lands mid-record and throws, or misses the end.
     */
    it("finds the one preset table and reads every area's collision data to its end", () => {
        const rom = readRom(file('sm64', bytes));
        const presets = findSpecialPresets(rom);
        expect([presets.types.get(0), presets.types.get(0xff)]).toEqual([1, 0]);
        expect([...presets.types.values()].every(t => t >= 0 && t <= 4)).toBe(true);
        const scripts = levelScripts(rom, WANTED);
        for (const l of SM64_LEVELS) {
            const script = scripts.get(l.num);
            if (!script) throw new Error(`no level ${l.num}`);
            for (const a of readLevel(rom, script).areas) expect(() => readCollision(a.collision, presets.types)).not.toThrow();
        }
    });

    /* known-wet places draw water (the moat, the bays, the docks) and Hazy Maze Cave its gas */
    it.each([
        ['castle-grounds', '#2f6f9f'],
        ['jrb', '#2f6f9f'],
        ['ddd', '#2f6f9f'],
        ['wdw', '#2f6f9f'],
        ['hmc', '#9bb53a'],
    ])('draws %s with %s floors', (id, fill) => {
        const fills = (built.get(id) ?? []).flatMap(o => (o.kind === 'floorplan' ? o.drawing.layers.map(l => l.fill) : []));
        expect(fills).toContain(fill);
    });

    /* Bob-omb Battlefield in the game's own colours: its grass green, its paths and the fortress
     * brown, its bridges and slopes stone grey, not shades of one colour */
    it("draws Bob-omb Battlefield in its grass, dirt and stone", () => {
        const area1 = (built.get('bob') ?? []).find(o => o.kind === 'floorplan' && o.id === 'bob-area-1');
        if (area1?.kind !== 'floorplan') throw new Error('no area 1');
        const rgbs = area1.drawing.layers.flatMap(l => (l.fill ? [[1, 3, 5].map(i => parseInt(l.fill?.slice(i, i + 2) ?? '', 16))] : []));
        const kinds = new Set(
            rgbs.map(([r = 0, g = 0, b = 0]) => (g > r * 1.2 && g > b * 1.2 ? 'green' : r > g * 1.15 && g > b ? 'brown' : Math.max(r, g, b) - Math.min(r, g, b) < 30 ? 'grey' : 'other')),
        );
        expect([kinds.has('green'), kinds.has('brown'), kinds.has('grey')]).toEqual([true, true, true]);
    });

    it("names the castle's areas by their floors' heights", () => {
        const layers = locationOf(built.get('castle-inside') ?? []).map?.layers ?? [];
        expect(layers.map(l => l.name)).toEqual(['Ground floor', 'Upper floors', 'Basement']);
    });

    /*
     * The live run of 2026-12-03 (README, Verification) read file A's start in the castle
     * grounds as exactly the level script's MARIO_POS, in area 1. Read from the ROM (spawn points
     * aren't committed), it must land on the drawing of the layer the reader's room picks, over
     * a floor triangle at Mario's height.
     */
    it("puts the castle grounds' start, where the live run read Mario, on a drawn floor of the layer its room picks", () => {
        const rom = readRom(file('sm64', bytes));
        const script = levelScripts(rom, new Set([C.LEVEL_CASTLE_GROUNDS])).get(C.LEVEL_CASTLE_GROUNDS);
        if (!script) throw new Error('no castle grounds');
        const level = readLevel(rom, script);
        if (level.start?.area !== 1) throw new Error('the castle grounds start Mario outside area 1');
        const { x, y, z } = level.start;
        const outputs = built.get('castle-grounds') ?? [];
        const map = locationOf(outputs).map;
        if (!map) throw new Error('no map');
        const { layerId } = selectMapLayer(map, { x, y, z, headingDeg: 0, roomId: roomOf(C.LEVEL_CASTLE_GROUNDS, 1) }, null, 0);
        const layer = map.layers.find(l => l.id === layerId);
        if (!layer) throw new Error(`no layer ${layerId}`);
        expect(layer.landmarks[0]).toMatchObject({ id: 'start', world: [x, y, z] });
        const p = worldToMapPoint(layer, { x, y, z, headingDeg: 0 });
        expect([p.u > 0 && p.u < map.viewBox[0], p.v > 0 && p.v < map.viewBox[1]]).toEqual([true, true]);
        const floors = readCollision(level.areas[0]?.collision ?? new Uint8Array(), findSpecialPresets(rom).types).surfaces.filter(s => s.kind === 'floor');
        const side = (a: Vec3, b: Vec3) => (b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0]);
        const under = floors.filter(({ corners: [a, b, c] }) => {
            const s = [side(a, b), side(b, c), side(c, a)];
            return s.every(n => n >= 0) || s.every(n => n <= 0);
        });
        expect(under.some(f => f.corners.every(v => Math.abs(v[1] - y) <= 50))).toBe(true);
    });

    /*
     * The castle's roof showed in the fallback grey round its central tower (seen on the phone,
     * 2026-12-06), for two reasons. The tower and its own roofs are no part of the area's geo
     * layout: the grounds place them as a static object (special_level_geo_03, bhvStaticObject)
     * drawn with a model the level loads, while their floors are in the area's collision. And the
     * flat roof under the tower is two large drawn triangles whose centres lie under the tower,
     * 1500 units above them, so they found no floor of their own. At the centre of each floor of
     * the roof and tower (above y 3150, within 2000 of the castle's middle in x), the fill the
     * drawing shows there, its topmost layer's, must be a colour the game draws, not the fallback
     * in any band, and most of them the roofs' red. The tower's own colours show only with its
     * model drawn: without it, the flat roof's red shows through at its ledges too, which the game
     * draws in light stone.
     */
    const fallback = new Set([0, 1, 2, 3, 4, 5].map(band => shade(FALLBACK, band)));
    /* the fill seen from above at each world point, on a place's layer: the last layer drawn
     * over it; undefined where nothing is drawn */
    const fillsSeen = (place: string, layerId: string, points: readonly Vec3[]) => {
        const outputs = built.get(place) ?? [];
        const layer = locationOf(outputs).map?.layers.find(l => l.id === layerId);
        const drawing = outputs.find(o => o.kind === 'floorplan' && o.id === layerId);
        if (!layer || drawing?.kind !== 'floorplan') throw new Error(`no ${layerId} drawing`);
        /* topmost first: the last layer drawn is the one seen */
        const triangles = [...drawing.drawing.layers].reverse().flatMap(l =>
            l.fill ? l.paths.map(path => ({ fill: l.fill, corners: [...path.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])] as const) })) : [],
        );
        const inside = ([u, v]: readonly [number, number], [a, b, c]: ReadonlyArray<readonly [number, number]>) => {
            if (!a || !b || !c) throw new Error('a floor path that is not a triangle');
            const side = (p: readonly [number, number], q: readonly [number, number]) => (q[0] - p[0]) * (v - p[1]) - (q[1] - p[1]) * (u - p[0]);
            const s = [side(a, b), side(b, c), side(c, a)];
            return s.every(n => n >= 0) || s.every(n => n <= 0);
        };
        return points.map(([x, y, z]) => {
            const p = worldToMapPoint(layer, { x, y, z, headingDeg: 0 });
            return triangles.find(t => inside([p.u, p.v], t.corners))?.fill;
        });
    };
    const centre = ([a, b, c]: readonly [Vec3, Vec3, Vec3]): Vec3 => [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];

    /*
     * Solid objects are drawn with their models where they spawn: Rainbow Ride's rotating bridge,
     * swings and elevator and the Bowser stage's moving squares no longer show the fallback grey.
     * Every floor of a solid object whose model draws something, and leaves no case to the
     * object's state, is seen in a game colour from above. The exclamation and breakable boxes,
     * whose colour their state picks, are left out.
     */
    /*
     * What the map leaves out of the look, pinned for every area: the area layout's billboards,
     * and each model an object is drawn with that leaves lists out, with how many objects and
     * lists, and why (transformed: animated parts and the moves above them; switched: cases the
     * object's state picks; distant: far stand-ins; billboarded: sprites). The extractor has no
     * log, so a new omission shows here.
     */
    it('leaves out of the look exactly these lists, by area, model and why', () => {
        const rom = readRom(file('sm64', bytes));
        const presets = findSpecialPresets(rom);
        const macros = findMacroPresets(rom, presets);
        const scripts = levelScripts(rom, new Set(SM64_LEVELS.map(l => l.num)));
        const reasons = ['transformed', 'switched', 'distant', 'billboarded'] as const;
        const leftOut: Record<string, string[]> = {};
        for (const level of SM64_LEVELS) {
            const script = scripts.get(level.num);
            if (!script) throw new Error(`no script for ${level.key}`);
            const data = readLevel(rom, script);
            for (const area of data.areas) {
                const { surfaces, specials } = readCollision(area.collision, presets.types);
                const placements = areaPlacements(area, specials, presets, macros);
                const rows: string[] = [];
                const own = lookOf(data.segments, area.geo);
                if (own.billboarded > 0) rows.push(`layout: ${own.billboarded} billboarded`);
                const byModel = new Map<number, { objects: number; counts: Record<(typeof reasons)[number], number> }>();
                for (const o of [...staticObjects(placements), ...solidObjects(placements, data.segments, staticFloorFinder(surfaces))]) {
                    const look = objectsLook([o], data.models, data.segments);
                    if (reasons.every(r => look[r] === 0)) continue;
                    const seen = byModel.get(o.model) ?? { objects: 0, counts: { transformed: 0, switched: 0, distant: 0, billboarded: 0 } };
                    seen.objects++;
                    for (const r of reasons) seen.counts[r] += look[r];
                    byModel.set(o.model, seen);
                }
                for (const [model, { objects, counts }] of [...byModel].sort(([a], [b]) => a - b))
                    rows.push(`model 0x${model.toString(16)} x${objects}: ${reasons.filter(r => counts[r] > 0).map(r => `${counts[r]} ${r}`).join(', ')}`);
                if (rows.length > 0) leftOut[`${level.key}-${area.index}`] = rows;
            }
        }
        expect(leftOut).toEqual(LEFT_OUT);
    });

    /* MODEL_EXCLAMATION_BOX and MODEL_BREAKABLE_BOX (include/model_ids.h) */
    const EXCLAMATION_BOX = 0x89;
    const BREAKABLE_BOX = 0x81;
    it.each([
        ['rr', 'rr-area-1', 7, [EXCLAMATION_BOX, EXCLAMATION_BOX, EXCLAMATION_BOX, EXCLAMATION_BOX, BREAKABLE_BOX]],
        ['bitdw', 'bitdw-area-1', 10, [EXCLAMATION_BOX, EXCLAMATION_BOX, EXCLAMATION_BOX, EXCLAMATION_BOX, BREAKABLE_BOX, BREAKABLE_BOX, BREAKABLE_BOX, BREAKABLE_BOX]],
    ])("colours the floors of %s's solid objects with their models", (key, layerId, drawn, boxes) => {
        const level = SM64_LEVELS.find(l => l.key === key);
        if (!level) throw new Error(`no ${key}`);
        const rom = readRom(file('sm64', bytes));
        const presets = findSpecialPresets(rom);
        const script = levelScripts(rom, new Set([level.num])).get(level.num);
        if (!script) throw new Error(`no script for ${key}`);
        const data = readLevel(rom, script);
        const area = data.areas.find(a => a.index === 1);
        if (!area) throw new Error('no area 1');
        const { surfaces, specials } = readCollision(area.collision, presets.types);
        const solids = solidObjects(areaPlacements(area, specials, presets, findMacroPresets(rom, presets)), data.segments, staticFloorFinder(surfaces));
        const floorsOf = (solid: (typeof solids)[number]) => solidObjectSurfaces([solid], data.segments).filter(f => f.kind === 'floor').map(f => centre(f.corners));
        const looks = solids.map(solid => ({ solid, look: objectsLook([solid], data.models, data.segments) }));
        const shown = looks.filter(({ look }) => look.triangles.length > 0 && look.switched === 0);
        expect(shown).toHaveLength(drawn);
        const points = shown.flatMap(({ solid }) => floorsOf(solid));
        expect(points.length).toBeGreaterThan(drawn);
        expect(fillsSeen(level.location, layerId, points).filter(fill => fill === undefined || fallback.has(fill))).toEqual([]);
        expect(looks.filter(({ look }) => look.switched > 0).map(({ solid }) => solid.model).sort((a, b) => a - b)).toEqual([...boxes].sort((a, b) => a - b));
    });

    it("colours the castle's roof and central tower as the game draws them: red roofs, no fallback grey", () => {
        const rom = readRom(file('sm64', bytes));
        const script = levelScripts(rom, new Set([C.LEVEL_CASTLE_GROUNDS])).get(C.LEVEL_CASTLE_GROUNDS);
        if (!script) throw new Error('no castle grounds');
        const collision = readLevel(rom, script).areas.find(a => a.index === 1)?.collision;
        if (!collision) throw new Error('no area 1');
        const roof = readCollision(collision, findSpecialPresets(rom).types)
            .surfaces.filter(s => s.kind === 'floor')
            .map(s => centre(s.corners))
            .filter(([x, y]) => y > 3150 && Math.abs(x) < 2000);
        expect(roof.length).toBeGreaterThan(60);
        const seen = fillsSeen('castle-grounds', 'castle-grounds-area-1', roof);
        const shown = roof.map(([, y], i) => ({ y, fill: seen[i] }));
        expect(shown.filter(({ fill }) => fill === undefined || fallback.has(fill))).toEqual([]);
        const kindOf = (fill: string | undefined) => {
            const [r = 0, g = 0, b = 0] = [1, 3, 5].map(i => parseInt(fill?.slice(i, i + 2) ?? '', 16));
            return r > 2 * g ? 'red' : Math.max(r, g, b) - Math.min(r, g, b) < 30 ? 'stone' : 'other';
        };
        expect(shown.filter(({ fill }) => kindOf(fill) === 'red').length).toBeGreaterThan(roof.length / 2);
        /* the tower: all above y 4500, over the main roof */
        expect(new Set(shown.filter(({ y }) => y > 4500).map(({ fill }) => kindOf(fill)))).toEqual(new Set(['red', 'stone']));
    });

    /*
     * The objects' floors, counted: every object an area spawns that has no collision of its own
     * (coins, stars, enemies, spawners) is "on a floor" when a drawn floor lies under it, from 100
     * below it to 10 above. Solid objects raise the count, and the counts are pinned exactly from
     * the US ROM: a yaw of the wrong sign, a lost native init or a lost macro rotation each moves
     * them (to 1091, 1091 and 1093). Objects of every act are counted together, so a point can sit
     * where another act's object stands (Jolly Roger Bay's act 6 star, in the act 1 ship's place).
     */
    it('stands more of the spawned objects on a floor once solid objects are drawn', () => {
        const rom = readRom(file('sm64', bytes));
        const presets = findSpecialPresets(rom);
        const macros = findMacroPresets(rom, presets);
        const scripts = levelScripts(rom, WANTED);
        const counts = new Map<string, [number, number]>();
        for (const l of SM64_LEVELS) {
            const script = scripts.get(l.num);
            if (!script) throw new Error(`no level ${l.num}`);
            const data = readLevel(rom, script);
            const behaviours = data.segments.get(0x13) ?? new Uint8Array();
            for (const a of data.areas) {
                const collision = readCollision(a.collision, presets.types);
                const placements = areaPlacements(a, collision.specials, presets, macros);
                const floor = staticFloorFinder(collision.surfaces);
                const points = placements.filter(p => solidObjectOf(behaviours, p, floor) === null).map(p => p.position);
                const floors = (surfaces: Surface[]) => surfaces.filter(f => f.kind === 'floor' && !UNDRAWN_TYPES.has(f.type));
                const staticFloors = floors(collision.surfaces);
                const withObjects = [...staticFloors, ...floors(solidObjectSurfaces(solidObjects(placements, data.segments, floor), data.segments))];
                const [before, after] = counts.get(l.key) ?? [0, 0];
                counts.set(l.key, [before + onFloor(points, staticFloors), after + onFloor(points, withObjects)]);
            }
        }
        const total = [...counts.values()].reduce(([b, a], [cb, ca]) => [b + cb, a + ca], [0, 0]);
        expect(total).toEqual([1062, 1090]);
        /* Whomp's Fortress, the Fire Sea's arena (its tilting floor), Lethal Lava Land and Jolly Roger Bay */
        expect([counts.get('wf'), counts.get('bitfs-arena'), counts.get('lll'), counts.get('jrb')]).toEqual([
            [39, 40],
            [0, 1],
            [85, 93],
            [32, 38],
        ]);
    });

    /*
     * The pins, counted: every red coin (8 in each of 23 areas), star, secret (5 in each of four
     * areas), 1-up, box, cannon, pipe and star door the extractor pins, each in the drawing. Each
     * lies over a drawn floor in plan but the 15 named, which hang where nothing is drawn: the
     * Tower of the Wing Cap's red coins in the sky, the coins over the Vanish Cap's and the
     * Bowser stages' platforms (objects the map doesn't draw yet), and a coin and a 1-up in the
     * rainbow's open air.
     */
    it('pins what a player hunts, each over a drawn floor or one of the 15 named', () => {
        const byCategory = new Map<string, number>();
        const taken: string[] = [];
        const boxes: string[] = [];
        for (const outputs of built.values()) {
            const map = locationOf(outputs).map;
            if (!map) throw new Error('no map');
            for (const layer of map.layers)
                for (const pin of layer.landmarks) {
                    /* the start and the fit's corners have no category */
                    if (!pin.category) continue;
                    byCategory.set(pin.category, (byCategory.get(pin.category) ?? 0) + 1);
                    const p = worldToMapPoint(layer, { x: pin.world[0], y: pin.world[1], z: pin.world[2], headingDeg: 0 });
                    expect([p.u >= 0 && p.u <= map.viewBox[0], p.v >= 0 && p.v <= map.viewBox[1]], `${layer.id} ${pin.id}`).toEqual([true, true]);
                    /* a Bowser-key 1-up's flag is under an `all` with its key */
                    const flags = !pin.collectedBy ? [] : 'all' in pin.collectedBy ? pin.collectedBy.all : [pin.collectedBy];
                    for (const c of flags) if ('flag' in c && c.flag.startsWith('taken_')) taken.push(c.flag);
                    if (pin.category === 'boxes') boxes.push(`${pin.label}: ${pin.collectedBy ? 'tracked' : 'untracked'}`);
                }
        }
        expect(Object.fromEntries(byCategory)).toEqual({
            'red-coins': 184,
            stars: 105,
            secrets: 20,
            'one-ups': 111,
            boxes: 65,
            cannons: 19,
            pipes: 8,
            'star-doors': 8,
        });
        /* each red coin and secret (204), 1-up (46: 40, the 5 Bowser-key ones and Whomp's Fortress's
         * OBJECT one), 1-up box (29) and Koopa shell or coin box (27) has its own flag; the 36
         * sliding and hidden 1-ups and the 38 cap boxes have none */
        expect([taken.length, new Set(taken).size]).toEqual([306, 306]);
        /* the other boxes: every Koopa shell and coin box tracked (none is a special object), no cap box */
        expect(Object.fromEntries([...new Set(boxes)].sort().map(kind => [kind, boxes.filter(b => b === kind).length]))).toEqual({
            '10-coin box: tracked': 10,
            '3-coin box: tracked': 14,
            'Koopa shell box: tracked': 3,
            'Metal Cap box: untracked': 14,
            'Vanish Cap box: untracked': 9,
            'Wing Cap box: untracked': 15,
        });

        const rom = readRom(file('sm64', bytes));
        const presets = findSpecialPresets(rom);
        const macros = findMacroPresets(rom, presets);
        /* the reader keeps the macro list's entries by preset: exactly the presets whose objects record being taken */
        const keeps = macros.flatMap((m, id) => (recordsTaken(m.behaviour, m.param & 0xff) ? [id] : []));
        expect(keeps).toEqual([...TAKEN_PRESETS].sort((a, b) => a - b));
        expect([macros[C.macro_red_coin]?.behaviour, macros[C.macro_hidden_star_trigger]?.behaviour, macros[C.macro_1up]?.behaviour]).toEqual([S.bhvRedCoin, S.bhvHiddenStarTrigger, S.bhv1Up]);
        const scripts = levelScripts(rom, WANTED);
        /* the names themselves come from the ROM and aren't checked: only where the census needs some */
        const actNames = ['', '', '', '', '', ''];
        const homes = readStarHomes(rom);
        const overNothing: string[] = [];
        let pins = 0;
        /* every macro entry whose object records being taken, by its params as spawn_macro_objects
         * makes them (a box's contents can come from the entry): the reader must keep its preset */
        const takenEntries: number[] = [];
        const presetsMissed: string[] = [];
        const checkTakenPresets = (key: string, list: Uint8Array) => {
            const view = new DataView(list.buffer, list.byteOffset, list.byteLength);
            for (let at = 0; at + 10 <= list.length && view.getInt16(at) !== -1; at += 10) {
                const id = (view.getInt16(at) & 0x1ff) - 31;
                const preset = macros[id];
                if (id < 0 || !preset) break;
                const raw = view.getInt16(at + 8);
                const param2 = (preset.param !== 0 ? preset.param : raw) & 0xff;
                if (!recordsTaken(preset.behaviour, param2)) continue;
                takenEntries.push(id);
                if (!TAKEN_PRESETS.has(id)) presetsMissed.push(`${key} preset ${id}`);
            }
        };
        for (const l of SM64_LEVELS) {
            const script = scripts.get(l.num);
            if (!script) throw new Error(`no level ${l.num}`);
            const data = readLevel(rom, script);
            for (const a of data.areas) {
                const collision = readCollision(a.collision, presets.types);
                if (a.macroObjects) checkTakenPresets(`${l.key} ${a.index}`, a.macroObjects);
                const placed = { specials: specialPlacements(collision.specials, presets), macros: a.macroObjects ? macroPlacements(a.macroObjects, macros) : [], objects: a.objects };
                const floor = staticFloorFinder(collision.surfaces);
                const surfaces = [...collision.surfaces, ...solidObjectSurfaces(solidObjects([...placed.specials, ...placed.macros, ...placed.objects], data.segments, floor), data.segments)];
                const floors = surfaces.filter(f => f.kind === 'floor' && !UNDRAWN_TYPES.has(f.type));
                for (const pin of areaPins(placed, { course: courseByNum(l.course), room: roomOf(l.num, a.index), actNames, homes })) {
                    pins++;
                    const [x, , z] = pin.world;
                    if (!floors.some(f => inPlan(f.corners, x, z))) overNothing.push(`${l.key} ${a.index} ${pin.id}`);
                }
            }
        }
        expect(pins).toBe(520);
        /* 304: every taken flag but Whomp's Fortress's OBJECT 1-up and Lethal Lava Land's OBJECT Koopa shell box */
        expect([takenEntries.length, presetsMissed]).toEqual([304, []]);
        expect(overNothing).toEqual([
            'bitdw 1 red-coins-2',
            'vcutm 1 red-coins-5',
            'vcutm 1 red-coins-6',
            'vcutm 1 red-coins-7',
            'bits 1 red-coins-2',
            ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => `totwc 1 red-coins-${n}`),
            'wmotr 1 red-coins-2',
            'wmotr 1 one-ups-3',
        ]);
    });

    /* every star by the save bit it collects: one pin per star, on its own bit, but the 100-coin
     * stars (bit 7 of a main course), which appear wherever Mario takes the 100th coin */
    it("pins each star but the 100-coin stars once each, on the bits the save gives them", () => {
        const byCourse: Record<string, string[]> = {};
        const contexts = new Map<string, string>();
        const labels: Array<[string, string]> = [];
        for (const outputs of built.values())
            for (const layer of locationOf(outputs).map?.layers ?? [])
                for (const pin of layer.landmarks)
                    if (pin.category === 'stars' && pin.collectedBy && 'flag' in pin.collectedBy) {
                        const [, slug = '', n = ''] = pin.collectedBy.flag.split('_');
                        (byCourse[slug] ??= []).push(n);
                        contexts.set(pin.collectedBy.flag, pin.context ?? '');
                        labels.push([slug, pin.label]);
                    }
        /* a main course's stars carry the act name the ROM gives (not checked here: not committed),
         * the bonus stars none, the castle's their numbered titles */
        for (const [slug, label] of labels) {
            const main = (courseBySlug(slug)?.num ?? 99) <= C.COURSE_STAGES_MAX;
            expect(label, slug).toMatch(slug === 'castle' ? /^Castle secret star [1-5]$/ : main ? /^Star [1-6]: \S/ : /^Star [12]$/);
        }
        /* no star twice in a course */
        for (const [slug, ns] of Object.entries(byCourse)) expect(new Set(ns).size, slug).toBe(ns.length);
        const bits = Object.fromEntries(Object.entries(byCourse).map(([slug, ns]) => [slug, ns.sort().join('')]));
        const acts = '123456';
        expect(bits).toEqual({
            bob: acts, wf: acts, jrb: acts, ccm: acts, bbh: acts, hmc: acts, lll: acts, ssl: acts,
            ddd: acts, sl: acts, wdw: acts, ttm: acts, thi: acts, ttc: acts, rr: acts,
            bitdw: '1', bitfs: '1', bits: '1', pss: '12', cotmc: '1', totwc: '1', vcutm: '1', wmotr: '1', sa: '1',
            castle: '12345',
        });
        expect(Object.values(byCourse).flat()).toHaveLength(SM64_COURSES.reduce((n, c) => n + c.stars.length, 0) - C.COURSE_STAGES_MAX + CASTLE_STARS.length);
        /* Bob-omb Battlefield's red-coin star is its fourth, the secrets star its fifth */
        expect([contexts.get('star_bob_4'), contexts.get('star_bob_5')]).toEqual([
            expect.stringContaining('all 8 red coins'),
            expect.stringContaining('all 5 secrets'),
        ]);
    });

    /*
     * The stars givers give (star-givers.ts): the bits they cover in each course, which the placed
     * stars leave (above), and where each appears, from the givers the ROM's level scripts place:
     * every one over a floor of its giver's area at most GIVEN_STAR_ABOVE_FLOOR below it (find_floor
     * from 200 above, the solid objects' floors included), or under water there (the eel's star, and
     * Dire, Dire Docks' chests and manta ray). The five fire piranha plants give one star.
     */
    it('pins each given star, over a floor of its own area or under water there, on the bits the placed stars leave', () => {
        const rom = readRom(file('sm64', bytes));
        const presets = findSpecialPresets(rom);
        const macros = findMacroPresets(rom, presets);
        const scripts = levelScripts(rom, WANTED);
        const homes = readStarHomes(rom);
        const byCourse: Record<string, Set<number>> = {};
        const misplaced: string[] = [];
        const farFromGiver: string[] = [];
        let piranhas = 0;
        for (const l of SM64_LEVELS) {
            const script = scripts.get(l.num);
            if (!script) throw new Error(`no level ${l.num}`);
            const data = readLevel(rom, script);
            for (const a of data.areas) {
                const collision = readCollision(a.collision, presets.types);
                const placements = areaPlacements(a, collision.specials, presets, macros);
                const surfaces = [...collision.surfaces, ...solidObjectSurfaces(solidObjects(placements, data.segments, staticFloorFinder(collision.surfaces)), data.segments)];
                const floorAt = staticFloorFinder(surfaces);
                const given = [
                    ...placements.flatMap(p => (givenStars(p, homes) ?? []).map(g => ({ ...g, at: g.at ?? p.position, fromPiranha: p.behaviour === S.bhvFirePiranhaPlant }))),
                    ...areaStars(roomOf(l.num, a.index), homes).map(g => ({ ...g, fromPiranha: false })),
                ];
                farFromGiver.push(...homesNearerAnotherGiver(placements, homes).map(name => `${l.key} ${a.index} ${name}`));
                for (const g of given) {
                    const slug = g.castle ? 'castle' : (courseByNum(l.course)?.slug ?? `level ${l.num}`);
                    (byCourse[slug] ??= new Set()).add(g.index + 1);
                    if (g.fromPiranha) piranhas++;
                    const [x, y, z] = g.at;
                    const above = y - floorAt(x, y + 200, z);
                    const water = waterLevelAt(collision.regions, x, z);
                    if (!(above >= 0 && above <= GIVEN_STAR_ABOVE_FLOOR) && !(water !== null && y < water)) misplaced.push(`${l.key} ${a.index} ${slug} ${g.index + 1}`);
                }
            }
        }
        const bits = Object.fromEntries(Object.entries(byCourse).map(([slug, ns]) => [slug, [...ns].sort().join('')]));
        expect(bits).toEqual({ bob: '12', wf: '1', jrb: '23', ccm: '1235', bbh: '1256', lll: '12', ssl: '14', ddd: '245', sl: '2', ttm: '2', thi: '136', pss: '2', castle: '12345' });
        expect([misplaced, piranhas]).toEqual([[], 5]);
        /* three givers fly their star far from where they are placed, nearer another giver: Koopa
         * the Quick to the race's end on the summit, by King Bob-omb; the courtyard's Big Boo and the
         * manta ray to stars beside other givers of their areas. Every other homed giver's star is
         * nearer its own placement than any other giver's. */
        expect(farFromGiver).toEqual(['bbh 1 bhvGhostHuntBigBoo', 'bob 1 bhvKoopa', 'ddd 1 bhvMantaRay']);
    });

    /* save_file_is_cannon_unlocked reads the bit of the course being played: each closed cannon's
     * pin reads its own course's bit (the castle grounds' cannon is placed open and has no pin) */
    it("opens each closed cannon by its own course's cannon bit", () => {
        const byFlag: Record<string, number> = {};
        for (const [id, outputs] of built.entries())
            for (const layer of locationOf(outputs).map?.layers ?? [])
                for (const pin of layer.landmarks)
                    if (pin.category === 'cannons') {
                        const flag = pin.collectedBy && 'flag' in pin.collectedBy ? pin.collectedBy.flag : 'none';
                        expect(flag, `${id} ${pin.id}`).toBe(cannonFlag(id));
                        byFlag[flag] = (byFlag[flag] ?? 0) + 1;
                    }
        expect(byFlag).toEqual({
            cannon_bob: 6, cannon_wf: 1, cannon_jrb: 1, cannon_ccm: 3, cannon_ssl: 1, cannon_sl: 1,
            cannon_wdw: 1, cannon_ttm: 1, cannon_thi: 1, cannon_rr: 1, cannon_wmotr: 2,
        });
    });

    it("holds the game's sine table: the ROM has its 5120 f32s", () => {
        const table = new Uint8Array(SINE_TABLE.length * 4);
        const v = new DataView(table.buffer);
        SINE_TABLE.forEach((s, i) => v.setFloat32(i * 4, s));
        /* in the game's own byte order: a .v64 or .n64 dump is swapped on disk */
        const rom = readRom(file('sm64.z64', bytes));
        expect(Buffer.from(rom.bytes).indexOf(Buffer.from(table))).toBeGreaterThan(0);
    });
});

/**
 * The homed givers whose star's home is no nearer one of their own placements than another homed
 * giver's, in an area with two or more kinds of them: a call read for the wrong giver would put
 * its star by the other. Named by behaviour.
 */
function homesNearerAnotherGiver(placements: readonly Placement[], homes: StarHomes): string[] {
    const homed = placements.flatMap(p => (givenStars(p, homes) ?? []).flatMap(g => (g.at ? [{ p, at: g.at }] : [])));
    if (new Set(homed.map(h => h.p.behaviour)).size < 2) return [];
    const nearest = (at: readonly [number, number, number], keep: (q: Placement) => boolean) =>
        Math.min(...homed.filter(h => keep(h.p)).map(h => Math.hypot(h.p.position[0] - at[0], h.p.position[1] - at[1], h.p.position[2] - at[2])));
    const nameOf = (behaviour: number) => Object.entries(S).find(([, v]) => v === behaviour)?.[0] ?? behaviour.toString(16);
    return homed.filter(({ p, at }) => nearest(at, q => q.behaviour === p.behaviour) >= nearest(at, q => q.behaviour !== p.behaviour)).map(({ p }) => nameOf(p.behaviour));
}

/* a given star hovers over its floor: the highest in the US ROM, Cool, Cool Mountain's snowman's, is 415 above */
const GIVEN_STAR_ABOVE_FLOOR = 450;
/* the surface types map.ts leaves out: the death plane, intangible and camera-boundary surfaces */
const UNDRAWN_TYPES: ReadonlySet<number> = new Set([0x0a, 0x12, 0x72]);
const FLOOR_BELOW = 100;
const FLOOR_ABOVE = 10;

/** How many of the points have a floor under them, within FLOOR_BELOW below to FLOOR_ABOVE above. */
const courseBySlug = (slug: string) => SM64_COURSES.find(c => c.slug === slug);

function inPlan([a, b, c]: readonly [Vec3, Vec3, Vec3], x: number, z: number): boolean {
    const side = (p: Vec3, q: Vec3) => (q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0]);
    const s = [side(a, b), side(b, c), side(c, a)];
    return s.every(n => n >= 0) || s.every(n => n <= 0);
}

function onFloor(points: readonly Vec3[], floors: readonly Surface[]): number {
    return points.filter(([x, y, z]) =>
        floors.some(({ corners: [a, b, c] }) => {
            const side = (p: Vec3, q: Vec3) => (q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0]);
            const s = [side(a, b), side(b, c), side(c, a)];
            if (!(s.every(n => n >= 0) || s.every(n => n <= 0))) return false;
            /* the plane's height at (x, z), from its normal */
            const nx = (b[1] - a[1]) * (c[2] - b[2]) - (b[2] - a[2]) * (c[1] - b[1]);
            const ny = (b[2] - a[2]) * (c[0] - b[0]) - (b[0] - a[0]) * (c[2] - b[2]);
            const nz = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
            const h = a[1] - (nx * (x - a[0]) + nz * (z - a[2])) / ny;
            return h >= y - FLOOR_BELOW && h <= y + FLOOR_ABOVE;
        }),
    ).length;
}
