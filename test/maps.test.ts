import fs from 'node:fs';
import { AssetOutputSchema, floorplanToSvg, LocationMetaSchema } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { mio0Decode } from '../plugin/mio0.js';
import { mk64Extractor } from '../plugin/mk64-assets.js';
import { sf64Extractor } from '../plugin/sf64-assets.js';
import { collideList, COURSE_COUNT, normalY, readCourse, readSections, sectionKeeps, unpackDisplayLists, type CourseShape, type Triangle, type Vec3 } from '../plugin/mk64-course.js';
import { courseToLocation } from '../plugin/mk64-map.js';
import { headerBuildId, peekBuildId, readRom, romOrder, toBigEndian } from '../plugin/rom.js';

const file = (name: string, bytes: Uint8Array) => ({
    name,
    size: bytes.length,
    read: (offset: number, length: number) => bytes.subarray(offset, offset + length),
});

describe('MIO0', () => {
    it('copies literals and back-references', () => {
        /* "abc", then 6 bytes from 3 back, then "d": layout bits 1 1 1 0 1 */
        const block = new Uint8Array([
            ...[0x4d, 0x49, 0x4f, 0x30], ...[0, 0, 0, 10], ...[0, 0, 0, 20], ...[0, 0, 0, 22],
            ...[0xe8, 0, 0, 0],
            ...[0x30, 0x02],
            ...'abcd'.split('').map(c => c.charCodeAt(0)),
        ]);
        expect(new TextDecoder().decode(mio0Decode(block))).toBe('abcabcabcd');
    });

    it('refuses a block without its magic', () => {
        expect(() => mio0Decode(new Uint8Array(16))).toThrow(/no MIO0 block/);
    });
});

describe('N64 ROM byte orders', () => {
    /* the first word, and the header's game code and version at 0x3B..0x3F */
    const z64 = new Uint8Array(0x40);
    z64.set([0x80, 0x37, 0x12, 0x40]);
    z64.set([...'NKTE'].map(c => c.charCodeAt(0)), 0x3b);
    const swap = (b: Uint8Array, step: number) => toBigEndian(b, step === 2 ? 'v64' : 'n64');

    it.each([
        ['z64', z64],
        ['v64', swap(z64, 2)],
        ['n64', swap(z64, 4)],
    ])('reads the build id from a .%s dump', (order, bytes) => {
        expect(romOrder(bytes)).toBe(order);
        expect(peekBuildId(file('rom', bytes))).toBe('NKTE.0');
        expect(headerBuildId(readRom(file('rom', bytes)).bytes)).toBe('NKTE.0');
    });

    it('is not fooled by a file that is not a ROM', () => {
        expect(peekBuildId(file('notes.txt', new Uint8Array(0x40).fill(0x20)))).toBeNull();
    });
});

describe('packed display lists', () => {
    /* lights (3 Gfx), then at Gfx 3: load 3 vertices, two triangles, end; at Gfx 6: call Gfx 3 */
    const packed = new Uint8Array([
        0x00,
        0x35, 0x00, 0x00,
        0x29, 0x20, 0x08,
        0x2a,
        0x2b, 0x03, 0x00,
        0x2a,
        0xff,
    ]);

    it('unpacks to one command per Gfx, so offsets match the game\'s segment 7', () => {
        const commands = unpackDisplayLists(packed, 0);
        expect(commands.map(c => c.op)).toEqual(['other', 'other', 'other', 'vtx', 'tri', 'end', 'dl', 'end']);
        expect(commands[3]).toEqual({ op: 'vtx', index: 0, count: 3, dest: 0 });
        /* 0x20, 0x08: indices 0, 1, 2 */
        expect(commands[4]).toEqual({ op: 'tri', tris: [[0, 1, 2]] });
    });

    const vertex = (at: Vec3, flag = 0) => ({ at, flag });

    it('collides a list through the lists it calls', () => {
        const commands = unpackDisplayLists(packed, 0);
        const vertices = [vertex([0, 0, 0]), vertex([10, 0, 0]), vertex([0, 0, 10])];
        expect(collideList(commands, vertices, 6, 2)).toEqual([
            { points: [[0, 0, 0], [10, 0, 0], [0, 0, 10]], surface: 2 },
        ]);
    });

    it('leaves out a triangle whose vertices are all flagged 4, as the game does', () => {
        const commands = unpackDisplayLists(packed, 0);
        const vertices = [vertex([0, 0, 0], 4), vertex([10, 0, 0], 4), vertex([0, 0, 10], 4)];
        expect(collideList(commands, vertices, 3, 1)).toEqual([]);
    });
});

/* a 100 × 50 square course with a racing line down its middle and one row of two item boxes */
const SQUARE: CourseShape = {
    triangles: [
        /* wound to face up, as the game's floors are */
        { points: [[0, 0, 0], [100, 0, 50], [100, 0, 0]], surface: 1 },
        { points: [[0, 0, 0], [0, 0, 50], [100, 0, 50]], surface: 8 },
        { points: [[0, 0, 0], [0, 20, 0], [0, 0, 50]], surface: 1 },
    ],
    paths: [[[10, 0, 25], [90, 0, 25]]],
    itemBoxes: [{ at: [40, 0, 20], row: 0 }, { at: [60, 0, 30], row: 0 }],
};

describe('course maps', () => {
    const { drawing, location } = courseToLocation(SQUARE, { id: 'square', name: 'Square', act: 'Test Cup' });
    const layer = location.map?.layers[0];

    it('is a valid floorplan and location', () => {
        expect(AssetOutputSchema.safeParse({ kind: 'floorplan', id: 'square', drawing }).success).toBe(true);
        expect(LocationMetaSchema.safeParse(location).success).toBe(true);
        expect(floorplanToSvg(drawing)).toContain('<svg');
    });

    it('maps world x/z onto the drawing the way it draws them', () => {
        const [a, b, tx, c, d, ty] = layer?.affine ?? [0, 0, 0, 0, 0, 0];
        const svg = (x: number, z: number) => [a * x + b * z + tx, c * x + d * z + ty];
        expect(svg(0, 0)).toEqual([24, 24]);
        const [right, bottom] = svg(100, 50);
        expect(right).toBeCloseTo(drawing.width - 24);
        expect(bottom).toBeCloseTo(drawing.height - 24, 0);
    });

    it('fills floors by surface and draws a wall as a line', () => {
        const fills = drawing.layers.filter(l => l.fill).map(l => l.fill);
        expect(fills).toHaveLength(2);
        const wall = drawing.layers.find(l => l.stroke === '#94a3b8');
        expect(wall?.paths).toEqual(['M24 24L24 500']);
    });

    it('colours an out-of-bounds floor (surface 0xFD, a u8) as cliff, not road', () => {
        const island: Triangle = { points: [[0, 0, 0], [0, 0, 50], [100, 0, 50]], surface: 0xfd };
        const out = courseToLocation({ ...SQUARE, triangles: [island] }, { id: 'island', name: 'Island' });
        expect(out.drawing.layers.flatMap(l => (l.fill ? [l.fill] : []))).toEqual(['#323946']);
    });

    it('leaves out a triangle facing down (a ceiling), as the game does', () => {
        const ceiling: Triangle = { points: [[0, 30, 0], [100, 30, 0], [100, 30, 50]], surface: 1 };
        const out = courseToLocation({ ...SQUARE, triangles: [...SQUARE.triangles, ceiling] }, { id: 'c', name: 'C' });
        expect(out.drawing.layers.filter(l => l.fill)).toEqual(drawing.layers.filter(l => l.fill));
    });

    it('pins the start line and each row of item boxes', () => {
        expect(layer?.landmarks.map(l => [l.id, l.kind, l.world])).toEqual([
            ['start', 'entry', [10, 0, 25]],
            ['item_boxes_0', 'poi', [50, 0, 25]],
            ['corner_0', 'calibration', [0, 0, 0]],
        ]);
    });

    it('draws the arrow along the kart\'s heading: yaw 180° points up the drawing', () => {
        expect([layer?.headingSign, layer?.headingOffsetDeg]).toEqual([1, 180]);
    });

    it('refuses a course with nothing to draw', () => {
        expect(() => courseToLocation({ ...SQUARE, triangles: [] }, { id: 'x', name: 'X' })).toThrow(/no collision/);
    });
});

const FLAT: Triangle = { points: [[0, 0, 0], [0, 0, 10], [10, 0, 0]], surface: 1 };
const UPRIGHT: Triangle = { points: [[0, 0, 0], [0, 10, 0], [10, 0, 0]], surface: 1 };
const SLOPE: Triangle = { points: [[0, 0, 0], [0, 10, 10], [10, 0, 0]], surface: 1 };

describe('TrackSections', () => {
    it('reads the surface unsigned, the list as a Gfx index, and the flags', () => {
        const bytes = new Uint8Array([
            ...[0x07, 0x00, 0x01, 0x00, 0xfd, 0x03, 0x80, 0x00],
            ...[0x07, 0x00, 0x00, 0x08, 0x01, 0x04, 0x00, 0x00],
            ...[0, 0, 0, 0, 0, 0, 0, 0],
        ]);
        expect(readSections(new DataView(bytes.buffer), 0)).toEqual([
            { list: 0x20, surface: 0xfd, flags: 0x8000 },
            { list: 1, surface: 1, flags: 0 },
        ]);
    });
});

describe("a section's flags (add_collision_triangle)", () => {
    it.each([
        ['no flags keep a flat triangle', 0, FLAT, true],
        ['0x8000 drops a flat one', 0x8000, FLAT, false],
        ['0x8000 keeps an upright one', 0x8000, UPRIGHT, true],
        ['0x2000 drops an upright one', 0x2000, UPRIGHT, false],
        ['0x2000 keeps a flat one', 0x2000, FLAT, true],
        ['both keep a slope', 0xa000, SLOPE, true],
    ])('%s', (_, flags, t, kept) => {
        expect(sectionKeeps(flags, t)).toBe(kept);
    });
});

describe('the Mario Kart 64 extractor', () => {
    it('says why it has nothing to build without the US ROM', () => {
        const pal = new Uint8Array(0x40);
        pal.set([0x80, 0x37, 0x12, 0x40]);
        pal.set([...'NKTP'].map(c => c.charCodeAt(0)), 0x3b);
        expect(mk64Extractor().listAssets([file('mk64 (E).z64', pal)], 'files')).toEqual({
            assets: [],
            notes: ['mk64 (E).z64 is Mario Kart 64 NKTP.0; maps are built from the US ROM (NKTE.0) only.'],
        });
    });
});

/*
 * Against the player's own ROM, when one is given (MK64_ROM=<path to the US .z64>): nothing from
 * it is committed, so without it these don't run. Run them after changing the decoder.
 */
const ROM_PATH = process.env.MK64_ROM;
describe.runIf(ROM_PATH)('a US ROM', () => {
    /* read only when the block runs: describe bodies run at collection, ROM or not */
    let bytes = new Uint8Array();
    let rom: ReturnType<typeof readRom> | null = null;
    beforeAll(() => {
        bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        rom = readRom(file('mk64.z64', bytes));
    });

    it('builds every course', () => {
        const extractor = mk64Extractor();
        const list = extractor.listAssets([file('mk64.z64', bytes)], 'files');
        expect(list.assets).toHaveLength(COURSE_COUNT);
        for (const asset of list.assets)
            for (const output of extractor.buildAsset(asset.id, [file('mk64.z64', bytes)]))
                expect(AssetOutputSchema.safeParse(output).success).toBe(true);
    });

    /* Player 1's position read live in Gopher64 on 2026-11-30, racing Luigi Raceway's first straight */
    it.each([
        [-159.0, -32.6],
        [-159.1, -409.4],
        [-159.1, -858.9],
        [-188.5, -1259.8],
    ])('puts the kart at (%f, %f) on a floor of Luigi Raceway', (x, z) => {
        /* floors as the map draws them: facing up */
        if (!rom) throw new Error('no ROM read');
        const floors = readCourse(rom, 8).triangles.filter(t => normalY(t.points) >= 0.3);
        const inside = floors.some(({ points: [a, b, c] }) => {
            const side = (p: Vec3, q: Vec3) => (q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0]);
            const s = [side(a, b), side(b, c), side(c, a)];
            return s.every(v => v >= 0) || s.every(v => v <= 0);
        });
        expect(inside).toBe(true);
    });
});

describe('the Lylat route chart', () => {
    const sf64 = new Uint8Array(0x40);
    sf64.set([0x80, 0x37, 0x12, 0x40]);
    sf64.set([...'NFXE'].map(c => c.charCodeAt(0)), 0x3b);
    const outputs = sf64Extractor().buildAsset('lylat', [file('sf64.z64', sf64)]);
    const locations = outputs.flatMap(o => (o.kind === 'location' ? [o] : []));

    it('is valid, and every level the reader reports shows it', () => {
        for (const o of outputs) expect(AssetOutputSchema.safeParse(o).success).toBe(true);
        expect(locations.map(l => l.id)).toEqual(expect.arrayContaining(['map', 'corneria', 'venom-andross', 'sector-x']));
        expect(locations.map(l => l.id)).not.toContain('level-4');
    });

    it("counts a planet's pin collected once its medal is saved", () => {
        const pins = locations[0]?.location.map?.layers[0]?.landmarks ?? [];
        const pin = (id: string) => pins.find(p => p.id === id);
        expect(pin('sector-x')?.collectedBy).toEqual({ flag: 'sf_sector-x_normalMedal' });
        expect(pin('venom')?.collectedBy).toEqual({
            any: [{ flag: 'sf_venom-bolse_normalMedal' }, { flag: 'sf_venom-area-6_normalMedal' }],
        });
        expect(pins).toHaveLength(15);
    });

    it('draws every route between planets it places', () => {
        expect(() => sf64Extractor().buildAsset('lylat', [file('sf64.z64', sf64)])).not.toThrow();
        expect(sf64Extractor().listAssets([file('notes.txt', new Uint8Array(64))], 'files').assets).toEqual([]);
    });
});
