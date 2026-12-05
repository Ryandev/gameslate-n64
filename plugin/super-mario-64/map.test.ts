import fs from 'node:fs';
import { AssetOutputSchema, LocationMetaSchema, selectMapLayer, worldToMapPoint, type AssetOutput, type FloorplanDrawing } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { readRom } from '../rom.js';
import { CONSTANTS as C } from './addresses.js';
import { sm64Extractor } from './assets.js';
import { readCollision, surfaceKind, type Surface, type Vec3 } from './collision.js';
import { levelScripts, readLevel } from './level-script.js';
import { MAPPED_LOCATIONS, roomOf, SM64_LEVELS } from './levels.js';
import { placeToLocation } from './map.js';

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
    /* special objects: never read */
    0x43, 1, 0x7fff,
);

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

    it('reads vertices, surfaces by type, force words, and stops at the end of the surfaces', () => {
        const surfaces = readCollision(COLLISION);
        expect(surfaces.map(s => [s.type, s.kind])).toEqual([
            [0, 'floor'],
            [0, 'floor'],
            [0, 'wall'],
            [0, 'ceiling'],
            [0x0e, 'floor'],
            [0x0a, 'floor'],
        ]);
        expect(surfaces[0]?.corners).toEqual([[-1000, 0, -1000], [-1000, 0, 1000], [1000, 0, 1000]]);
        /* after the force word, the next section was read as a section, not as a vertex index */
        expect(surfaces[5]?.type).toBe(0x0a);
    });

    it.each([
        ['a vertex past the list', words(0x40, 1, 0, 0, 0, 0x00, 1, 0, 0, 1, 0x41), /vertex 1 of 1/],
        ['a section that is no surface type', words(0x40, 0, 0x50), /section 0x50/],
        ['surfaces before vertices', words(0x00, 1, 0, 0, 0, 0x41), /before any vertices/],
        ['data that ends early', words(0x40, 3, 0, 0), /runs past/],
    ])('refuses %s', (_, bytes, error) => {
        expect(() => readCollision(bytes)).toThrow(error);
    });
});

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

/*
 * A synthetic US ROM laid out as the game loads levels: the intro's EXIT_AND_EXECUTE into the
 * scripts segment (0x15), level_main_scripts_entry JUMP_LINKing to the level table, its
 * JUMP_IF to script_exec_<level>, that EXECUTE of the level's script into 0x0E, and the level's
 * script loading its collision (MIO0) into segment 7 for area 1.
 */
function syntheticRom(opts: { secondScriptsSegment?: boolean; terrainOutsideArea?: boolean } = {}) {
    const bytes = new Uint8Array(0x10000);
    const v = new DataView(bytes.buffer);
    v.setUint32(0, 0x80371240);
    bytes.set([...'NSME'].map(c => c.charCodeAt(0)), 0x3b);
    const SCRIPTS = 0x1000;
    const LEVEL_SCRIPT = 0x2000;
    const SEG7 = 0x3000;
    const seg7 = mio0Literals(COLLISION);
    bytes.set(seg7, SEG7);
    const cmd = (at: number, ...ws: number[]) => ws.forEach((w, i) => v.setUint32(at + i * 4, w >>> 0));
    /* the intro, twice as in levels/intro/script.c */
    cmd(0x400, 0x01100015, SCRIPTS, SCRIPTS + 0x200, 0x15000000);
    cmd(0x500, 0x01100015, SCRIPTS, SCRIPTS + 0x200, 0x15000000);
    if (opts.secondScriptsSegment) cmd(0x600, 0x01100015, SCRIPTS, SCRIPTS + 0x300, 0x15000000);
    /* level_main_scripts_entry: an EXECUTE of the menu (not followed), the JUMP_LINK, EXIT */
    cmd(SCRIPTS, 0x00100014, 0x8000, 0x8100, 0x14000000, 0x06080000, 0x15000040, 0x02040000);
    /* script_exec_level_table: GET_OR_SET, a JUMP_IF on another op, the level's JUMP_IF, EXIT */
    cmd(SCRIPTS + 0x40, 0x3c040103, 0x0c0c0300, LEVEL, 0x15000080, 0x0c0c0200, LEVEL, 0x15000080, 0x02040000);
    /* script_exec_castle_grounds */
    cmd(SCRIPTS + 0x80, 0x0010000e, LEVEL_SCRIPT, LEVEL_SCRIPT + 0x100, 0x0e000000, 0x07040000);
    /* level_castle_grounds_entry */
    const terrain = opts.terrainOutsideArea ? [0x2e080000, 0x07000000] : [];
    cmd(
        LEVEL_SCRIPT,
        0x1b040000,
        0x180c0007, SEG7, SEG7 + seg7.length,
        ...terrain,
        0x1f080100, 0x0e000080,
        0x2e080000, 0x07000000,
        0x20040000,
        0x2b0c0100, (180 << 16) | (START[0] & 0xffff), ((START[1] & 0xffff) << 16) | (START[2] & 0xffff),
        0x02040000,
    );
    return bytes;
}

const outputsOf = (bytes: Uint8Array, id: string) => sm64Extractor().buildAsset(id, [file('sm64.z64', bytes)]);
const locationOf = (outputs: AssetOutput[]) => {
    const out = outputs.find(o => o.kind === 'location');
    if (out?.kind !== 'location') throw new Error('no location');
    return out.location;
};

describe('reading levels from the ROM (level_script.c)', () => {
    it('finds the level table through the scripts segment and reads an area and the start', () => {
        const rom = readRom(file('sm64.z64', syntheticRom()));
        const scripts = levelScripts(rom);
        expect([...scripts.keys()]).toEqual([LEVEL]);
        const script = scripts.get(LEVEL);
        if (!script) throw new Error('no script');
        const level = readLevel(rom, script);
        expect(level.start).toEqual({ area: 1, x: START[0], y: START[1], z: START[2] });
        expect(level.areas.map(a => a.index)).toEqual([1]);
        expect(readCollision(level.areas[0]?.collision ?? new Uint8Array())).toHaveLength(6);
    });

    it('refuses two different scripts segments', () => {
        expect(() => levelScripts(readRom(file('sm64.z64', syntheticRom({ secondScriptsSegment: true }))))).toThrow(/found 2/);
    });

    it('refuses collision outside an area', () => {
        const rom = readRom(file('sm64.z64', syntheticRom({ terrainOutsideArea: true })));
        const script = levelScripts(rom).get(LEVEL);
        if (!script) throw new Error('no script');
        expect(() => readLevel(rom, script)).toThrow(/TERRAIN outside an area/);
    });
});

describe('the Super Mario 64 extractor', () => {
    it('lists every place the reader can report a level for', () => {
        const list = sm64Extractor().listAssets([file('sm64.z64', syntheticRom())], 'files');
        expect(list.assets.map(a => a.id)).toEqual(MAPPED_LOCATIONS);
        expect(list.assets).toHaveLength(27);
    });

    it('says why it has nothing to build without the US ROM', () => {
        const jp = syntheticRom();
        jp[0x3e] = 'J'.charCodeAt(0);
        expect(sm64Extractor().listAssets([file('sm64 (J).z64', jp)], 'files').notes).toEqual([
            'sm64 (J).z64 is Super Mario 64 NSMJ.0; maps are built from the US ROM (NSME.0) only.',
        ]);
    });

    it('builds a schema-valid floorplan and location, its layer chosen by the room the reader reports', () => {
        const outputs = outputsOf(syntheticRom(), 'castle-grounds');
        for (const o of outputs) expect(AssetOutputSchema.safeParse(o).success).toBe(true);
        const location = locationOf(outputs);
        expect(LocationMetaSchema.safeParse(location).success).toBe(true);
        const map = location.map;
        if (!map) throw new Error('no map');
        expect(map.layers.map(l => [l.id, l.rooms])).toEqual([['castle-grounds-area-1', [roomOf(LEVEL, 1)]]]);
        const chosen = selectMapLayer(map, { x: 0, y: 0, z: 0, headingDeg: 0, roomId: roomOf(LEVEL, 1) }, null, 0);
        expect(chosen.layerId).toBe('castle-grounds-area-1');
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
    const build = (surfaces: Surface[], start: Vec3 | null = null) =>
        placeToLocation({ id: 'bob', name: 'Bob-omb Battlefield' }, [{ level, area: 1, surfaces, start }]);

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
        const drawing: FloorplanDrawing | undefined = drawings[0]?.drawing;
        expect(drawing?.layers.flatMap(l => l.paths)).toEqual(['M24 24L24 976L976 976Z', 'M24 24L976 976L976 24Z']);
    });

    it('draws higher floors later, and lava and quicksand in their own colours', () => {
        const { drawings } = build([...square(800), ...square(-200, 0x01), ...square(300, 0x21), ...square(0)]);
        const fills = drawings[0]?.drawing.layers.map(l => l.fill);
        /* two floors a band: lava lowest, then ground, quicksand, the raised floor */
        expect(fills).toEqual(['#d9542b', '#3b5443', '#c9a35a', '#628869']);
    });

    it('draws walls as lines over the floors', () => {
        const { drawings } = build([...square(0), { type: 0, kind: 'wall', corners: [[0, 0, 0], [0, 500, 0], [0, 0, 500]] }]);
        expect(drawings[0]?.drawing.layers.at(-1)).toMatchObject({ stroke: '#dde4ec', paths: ['M500 500L500 500L500 738Z'] });
    });

    it('names areas by number, or by the names a level gives them', () => {
        const castle = SM64_LEVELS.find(l => l.num === C.LEVEL_CASTLE);
        if (!castle) throw new Error('no castle');
        const { location } = placeToLocation({ id: 'castle-inside', name: 'Inside the Castle' }, [
            { level: castle, area: 1, surfaces: square(0), start: null },
            { level: castle, area: 3, surfaces: square(-1000), start: null },
        ]);
        expect(location.map?.layers.map(l => [l.id, l.name])).toEqual([
            ['castle-inside-area-1', 'Ground floor'],
            ['castle-inside-area-3', 'Basement'],
        ]);
        const two = placeToLocation({ id: 'bob', name: 'Bob-omb Battlefield' }, [
            { level, area: 1, surfaces: square(0), start: null },
            { level, area: 2, surfaces: square(0), start: null },
        ]);
        expect(two.location.map?.layers.map(l => l.name)).toEqual(['Bob-omb Battlefield, area 1', 'Bob-omb Battlefield, area 2']);
    });

    it('refuses an area with nothing to draw', () => {
        expect(() => build([{ type: 0x0a, kind: 'floor', corners: [[0, 0, 0], [0, 0, 1], [1, 0, 0]] }])).toThrow(/nothing to draw/);
    });
});

/*
 * Against the player's own ROM, when one is given (SM64_ROM=<path to the US .z64, .v64 or
 * .n64>): nothing from it is committed, so without it these don't run.
 */
const ROM_PATH = process.env.SM64_ROM;
describe.runIf(ROM_PATH)('a US ROM', () => {
    let bytes = new Uint8Array();
    let built = new Map<string, AssetOutput[]>();
    beforeAll(() => {
        bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        const extractor = sm64Extractor();
        built = new Map(MAPPED_LOCATIONS.map(id => [id, extractor.buildAsset(id, [file('sm64', bytes)])]));
    });

    it('builds every place, schema-valid', () => {
        expect(built.size).toBe(27);
        for (const outputs of built.values()) for (const o of outputs) expect(AssetOutputSchema.safeParse(o).success).toBe(true);
    });

    /* every level the reader can be in has a layer for each of its areas, and only there */
    it('lists each level\'s areas as rooms on its own place', () => {
        const rooms = [...built.entries()].flatMap(([id, outputs]) => (locationOf(outputs).map?.layers ?? []).flatMap(l => l.rooms.map(r => [id, r] as const)));
        expect(new Set(rooms.map(([, r]) => r)).size).toBe(rooms.length);
        for (const l of SM64_LEVELS) expect(rooms.filter(([, r]) => Math.floor(r / 8) === l.num).every(([id]) => id === l.location)).toBe(true);
        expect(rooms).toHaveLength(45);
    });

    it("names the castle's areas by their floors' heights", () => {
        const layers = locationOf(built.get('castle-inside') ?? []).map?.layers ?? [];
        expect(layers.map(l => l.name)).toEqual(['Ground floor', 'Upper floors', 'Basement']);
    });

    /*
     * The live run of 2026-12-03 (README, Verification): file A's start in the castle grounds read
     * (-1328, 260, 4664) in area 1. The layer the reader's room picks must put it on the drawing,
     * over a floor triangle at Mario's height.
     */
    it('puts the live start in the castle grounds on a drawn floor of the layer its room picks', () => {
        const [x, y, z] = [-1328, 260, 4664];
        const outputs = built.get('castle-grounds') ?? [];
        const map = locationOf(outputs).map;
        if (!map) throw new Error('no map');
        const { layerId } = selectMapLayer(map, { x, y, z, headingDeg: 0, roomId: roomOf(C.LEVEL_CASTLE_GROUNDS, 1) }, null, 0);
        const layer = map.layers.find(l => l.id === layerId);
        if (!layer) throw new Error(`no layer ${layerId}`);
        /* the level script's MARIO_POS, which the live read matched exactly */
        expect(layer.landmarks[0]).toMatchObject({ id: 'start', world: [x, y, z] });
        const p = worldToMapPoint(layer, { x, y, z, headingDeg: 0 });
        expect([p.u > 0 && p.u < map.viewBox[0], p.v > 0 && p.v < map.viewBox[1]]).toEqual([true, true]);
        const rom = readRom(file('sm64', bytes));
        const script = levelScripts(rom).get(C.LEVEL_CASTLE_GROUNDS);
        if (!script) throw new Error('no castle grounds');
        const floors = readCollision(readLevel(rom, script).areas[0]?.collision ?? new Uint8Array()).filter(s => s.kind === 'floor');
        const side = (a: Vec3, b: Vec3) => (b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0]);
        const under = floors.filter(({ corners: [a, b, c] }) => {
            const s = [side(a, b), side(b, c), side(c, a)];
            return s.every(n => n >= 0) || s.every(n => n <= 0);
        });
        expect(under.some(f => f.corners.every(v => Math.abs(v[1] - y) <= 50))).toBe(true);
    });
});
