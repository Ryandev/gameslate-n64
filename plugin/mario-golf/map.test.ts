import fs from 'node:fs';
import path from 'node:path';
import { AssetOutputSchema, LocationMetaSchema } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SYMBOLS as S } from './addresses.js';
import { FACE_ICON_ASSET, mgExtractor, readCourseHoles } from './assets.js';
import { COURSES } from './data.js';
import { readAsset, readHolePoints, TERRAIN_CODES, UNDRAWN_KIND, type Hole, type HoleTriangle, type Vec3 } from './hole.js';
import {
    affineOf,
    codeOutline,
    courseToLocation,
    frameOf,
    HEADING_OFFSET_DEG,
    HEADING_SIGN,
    holeDrawing,
    loopPath,
    MAIN_GROUND,
    MINI_GOLF_GROUND,
    TERRAIN_COLOURS,
    windowOf,
    worldOf,
    type Frame,
    type Ground,
    type Window,
} from './map.js';
import { decodeLz } from './lz.js';
import { readRom } from '../rom.js';

const COLS = C.CODE_GRID_COLUMN_COUNT;
const ROWS = C.CODE_GRID_ROW_COUNT;

/* a code map of out of bounds with rectangles [c0, r0, c1, r1) painted in */
function codeMap(...rects: Array<[number, Window]>): Uint8Array {
    const codes = new Uint8Array(COLS * ROWS).fill(C.TERRAIN_CODE_OUT_OF_BOUNDS);
    for (const [code, [c0, r0, c1, r1]] of rects) for (let r = r0; r < r1; r++) codes.fill(code, r * COLS + c0, r * COLS + c1);
    return codes;
}

const OUT_OF_BOUNDS = '#34412f';

const texelCentre = (g: Ground, c: number, r: number): Vec3 => [(c + 0.5 + g.shift) * g.texelX, -100000, (r + 0.5 + g.shift) * g.texelZ];
const project = (f: Frame, p: Vec3): [number, number] => {
    const [a, b, tx, c, d, ty] = affineOf(f);
    const [x, , z] = worldOf(p);
    return [a * x + b * z + tx, c * x + d * z + ty];
};
/* the texel the drawing shows under a drawing point: the inverse of the outline's corners */
const texelUnder = (f: Frame, [u, v]: [number, number]): [number, number] => [
    Math.floor(f.window[2] - u / (f.ground.texelX * f.scale)),
    Math.floor(f.window[1] + v / (f.ground.texelZ * f.scale)),
];
/* the texel the game reads under a course point (GetSurface / GetMiniGolfSurface) */
const texelRead = (g: Ground, p: Vec3): [number, number] => [Math.floor(p[0] / g.texelX - g.shift), Math.floor(p[2] / g.texelZ - g.shift)];

const triangle = (kind: number, ...corners: [Vec3, Vec3, Vec3]): HoleTriangle => ({ kind, corners });

/* a fairway 20 x 60 texels with a green at its top and a pond on its side */
function syntheticHole(g: Ground): Hole {
    return {
        codes: codeMap([C.TERRAIN_CODE_FAIRWAY, [100, 200, 120, 260]], [C.TERRAIN_CODE_GREEN, [105, 205, 115, 212]]),
        triangles: [
            triangle(C.HOLE_TRIANGLE_KIND_FLAT, texelCentre(g, 121, 230), texelCentre(g, 125, 230), texelCentre(g, 121, 240)),
            triangle(C.HOLE_TRIANGLE_KIND_SHADED, texelCentre(g, 100, 200), texelCentre(g, 100, 200), texelCentre(g, 100, 259)),
            triangle(UNDRAWN_KIND, texelCentre(g, 101, 250), texelCentre(g, 103, 250), texelCentre(g, 101, 252)),
        ],
        tee: texelCentre(g, 110, 255),
        cups: [texelCentre(g, 110, 208)],
    };
}

/* even-odd area of a loop of texel corners */
const area = (loop: ReadonlyArray<[number, number]>) =>
    Math.abs(loop.reduce((sum, [x, y], i) => {
        const [nx, ny] = loop[(i + 1) % loop.length] ?? [x, y];
        return sum + x * ny - nx * y;
    }, 0)) / 2;

describe("Mario Golf's hole maps", () => {
    it("outlines a code's texels as closed loops, holes in a region as loops of their own", () => {
        const ring = codeMap([C.TERRAIN_CODE_FAIRWAY, [10, 10, 13, 13]], [C.TERRAIN_CODE_GREEN, [11, 11, 12, 12]]);
        const loops = codeOutline(ring, C.TERRAIN_CODE_FAIRWAY, [0, 0, COLS, ROWS]);
        expect(loops.map(area).sort()).toEqual([1, 9]);
        /* two squares touching at a corner close as well */
        const touching = codeMap([C.TERRAIN_CODE_BUNKER, [0, 0, 1, 1]], [C.TERRAIN_CODE_BUNKER, [1, 1, 2, 2]]);
        expect(codeOutline(touching, C.TERRAIN_CODE_BUNKER, [0, 0, COLS, ROWS]).map(area).reduce((a, b) => a + b, 0)).toBe(2);
        /* only the window's texels */
        expect(codeOutline(ring, C.TERRAIN_CODE_FAIRWAY, [0, 0, 12, 12]).map(area).reduce((a, b) => a + b, 0)).toBe(4 - 1);
    });

    /* texels (11, 21), (11, 22) and (12, 22) in a window from column 10, row 20 to 14, 24: on a main
     * course a texel is 4 drawing units, column c at x (14 - c) * 4 and row r at y (r - 20) * 4 */
    const SQUARE: Window = [11, 21, 12, 22];
    const L_SHAPE: Array<[number, Window]> = [
        [C.TERRAIN_CODE_FAIRWAY, [11, 21, 12, 23]],
        [C.TERRAIN_CODE_FAIRWAY, [12, 22, 13, 23]],
    ];
    it.each([
        ['one texel', [[C.TERRAIN_CODE_FAIRWAY, SQUARE]] as Array<[number, Window]>, 'M12 4H8V8H12V4Z', 'M16 0H0V16H16V0ZM8 4H12V8H8V4Z'],
        /* the bottom and left runs, two texels long, are one H and one V */
        ['an L of three texels', L_SHAPE, 'M12 4H8V8H4V12H12V4Z', 'M16 0H0V16H16V0ZM8 4H12V12H4V8H8V4Z'],
    ])('outlines %s with exact corners, a straight run as one command', (_, rects, d, outOfBounds) => {
        const f = frameOf(MAIN_GROUND, [10, 20, 14, 24]);
        const codes = codeMap(...rects);
        const [loop, ...more] = codeOutline(codes, C.TERRAIN_CODE_FAIRWAY, f.window);
        expect(more).toEqual([]);
        expect(loopPath(f, loop ?? [])).toBe(d);
        const drawing = holeDrawing(f, { codes, triangles: [], tee: texelCentre(MAIN_GROUND, 11, 21), cups: [] });
        expect(drawing.layers.filter(l => l.fill !== OUT_OF_BOUNDS).map(l => [l.fill, l.paths])).toEqual([['#6cc25a', [d]]]);
        /* MAP-08: out of bounds fills the whole window around the course, under it */
        expect(drawing.layers[0]).toMatchObject({ fill: OUT_OF_BOUNDS, paths: [outOfBounds] });
    });

    it('draws a texel where the game reads it: the middle of the drawn square is texel (11, 21)', () => {
        const f = frameOf(MAIN_GROUND, [10, 20, 14, 24]);
        /* M12 4H8V8H12V4Z spans x 8..12 and y 4..8 */
        expect(texelUnder(f, [10, 6])).toEqual([11, 21]);
        expect(texelUnder(f, [8.01, 4.01])).toEqual([11, 21]);
        expect(texelUnder(f, [11.99, 7.99])).toEqual([11, 21]);
    });

    it.each([
        /* GetSurface: column = x / GROUND_TEXEL_SIZE (16384), row = z / 16384 */
        ['GetSurface, on a main course', MAIN_GROUND, [100000, 0, 300000], [6, 18]],
        /* GetMiniGolfSurface (terrain.c): x - 4096 / 2 = 97952, / 4096 → 23; z - 2048 / 2 = 298976, / 2048 → 145 */
        ['GetMiniGolfSurface, on mini golf', MINI_GOLF_GROUND, [100000, 0, 300000], [23, 145]],
    ] as const)('reads the texel %s reads', (_, g, p, texel) => {
        const f = frameOf(g, [0, 0, COLS, ROWS]);
        expect(texelRead(g, [...p])).toEqual(texel);
        expect(texelUnder(f, project(f, [...p]))).toEqual(texel);
    });

    it.each([
        ['a main course', MAIN_GROUND],
        ['mini golf, its texels twice as wide as long and read half a texel back', MINI_GOLF_GROUND],
    ])('draws a point on the texel the game reads under it, on %s', (_, g) => {
        const f = frameOf(g, windowOf(g, [syntheticHole(g)]));
        for (const [dx, dz] of [
            [0.01, 0.01],
            [0.99, 0.5],
            [0.5, 0.99],
        ] as const) {
            const p: Vec3 = [(107 + dx + g.shift) * g.texelX, 0, (209 + dz + g.shift) * g.texelZ];
            expect(texelUnder(f, project(f, p))).toEqual(texelRead(g, p));
            expect(texelRead(g, p)).toEqual([107, 209]);
        }
    });

    it('mirrors x, so +x is on the left looking down the hole from the tee', () => {
        const f = frameOf(MAIN_GROUND, windowOf(MAIN_GROUND, [syntheticHole(MAIN_GROUND)]));
        expect(project(f, [2000000, 0, 0])[0]).toBeLessThan(project(f, [1000000, 0, 0])[0]);
        expect(project(f, [0, 0, 2000000])[1]).toBeGreaterThan(project(f, [0, 0, 1000000])[1]);
    });

    it.each([0, 0x2000, 0x4000, 0x9000, 0xc000, 0xf000])("turns the arrow along the shot's way on the drawing (binary angle %i)", angle => {
        const f = frameOf(MAIN_GROUND, windowOf(MAIN_GROUND, [syntheticHole(MAIN_GROUND)]));
        const theta = (angle / C.BINARY_ANGLE_TURN) * 2 * Math.PI;
        /* StartPlayerShot: the shot heads along (cos θ, sin θ) in course x and z */
        const from: Vec3 = [1800000, 0, 3500000];
        const to: Vec3 = [from[0] + 100000 * Math.cos(theta), 0, from[2] + 100000 * Math.sin(theta)];
        const [u0, v0] = project(f, from);
        const [u1, v1] = project(f, to);
        /* the web turns an up-pointing arrow clockwise by sign × heading + offset */
        const turn = ((HEADING_SIGN * (angle * 360) / C.BINARY_ANGLE_TURN + HEADING_OFFSET_DEG) * Math.PI) / 180;
        const length = Math.hypot(u1 - u0, v1 - v0);
        expect((u1 - u0) / length).toBeCloseTo(Math.sin(turn), 6);
        expect((v1 - v0) / length).toBeCloseTo(-Math.cos(turn), 6);
    });

    it('frames what the holes use, leaving out triangles with no footprint and rings', () => {
        const hole = syntheticHole(MAIN_GROUND);
        const base = windowOf(MAIN_GROUND, [hole]);
        expect(base).toEqual([100 - 6, 200 - 6, 126 + 6, 260 + 6]);
        const dot = triangle(C.HOLE_TRIANGLE_KIND_SHADED, [0, 0, 0], [0, -50000, 0], [0, -90000, 0]);
        const ring = triangle(C.HOLE_TRIANGLE_KIND_RING, texelCentre(MAIN_GROUND, 10, 10), texelCentre(MAIN_GROUND, 12, 10), texelCentre(MAIN_GROUND, 10, 12));
        expect(windowOf(MAIN_GROUND, [{ ...hole, triangles: [...hole.triangles, dot, ring] }])).toEqual(base);
        expect(() => windowOf(MAIN_GROUND, [])).toThrow(/no ground/);
    });

    /* MAP-08: with no backdrop, a code the parser accepts but no layer colours would be blank page */
    it('colours every terrain code the parser accepts, and no other', () => {
        expect(TERRAIN_COLOURS.map(([code]) => code).sort((x, y) => x - y)).toEqual([...TERRAIN_CODES].sort((x, y) => x - y));
    });

    it('draws the terrain, the water (flat and undrawn triangles), and the walls', () => {
        const f = frameOf(MAIN_GROUND, windowOf(MAIN_GROUND, [syntheticHole(MAIN_GROUND)]));
        const drawing = holeDrawing(f, syntheticHole(MAIN_GROUND));
        expect(AssetOutputSchema.safeParse({ kind: 'floorplan', id: 'toad-highlands.hole-01', drawing }).success).toBe(true);
        const water = drawing.layers.find(l => l.fill === '#3a7bd5');
        expect(water?.paths).toHaveLength(2);
        const walls = drawing.layers.find(l => l.stroke === '#5a3d2b');
        expect(walls?.paths).toHaveLength(1);
        /* MAP-08: out of bounds is drawn, lowest, as a layer (the core paints no backdrop), with the course cut out of it;
         * then the fairway's outline and the green cut out of it, then the green's own */
        expect(drawing.layers[0]?.fill).toBe(OUT_OF_BOUNDS);
        expect(drawing.layers.filter(l => l.fillRule === 'evenodd').map(l => l.paths.map(d => d.match(/M/g)?.length))).toEqual([[2], [2], [1]]);
    });

    it('gives each hole a layer for its room, with pins at the tee and cups, padded to three with calibration corners', () => {
        const one = syntheticHole(MAIN_GROUND);
        const two: Hole = { ...one, cups: [texelCentre(MAIN_GROUND, 108, 207), texelCentre(MAIN_GROUND, 112, 209)] };
        const { drawings, location } = courseToLocation({ id: 'koopa-park', name: 'Koopa Park', ground: MAIN_GROUND }, [one, two]);
        expect(() => LocationMetaSchema.parse(location)).not.toThrow();
        expect(drawings.map(d => d.id)).toEqual(['koopa-park.hole-01', 'koopa-park.hole-02']);
        const layers = location.map?.layers ?? [];
        expect(layers.map(l => [l.rooms, l.svg])).toEqual([
            [[0], 'maps/koopa-park.hole-01.svg'],
            [[1], 'maps/koopa-park.hole-02.svg'],
        ]);
        expect(layers[0]?.landmarks.map(l => [l.label, l.kind])).toEqual([
            ['Tee', 'entry'],
            ['Cup', 'poi'],
            ['Map corner', 'calibration'],
        ]);
        expect(layers[1]?.landmarks.map(l => l.label)).toEqual(['Tee', 'Cup position 1', 'Cup position 2']);
        /* the corner pin lands on the drawing's corner */
        const f = frameOf(MAIN_GROUND, windowOf(MAIN_GROUND, [one, two]));
        const corner = layers[0]?.landmarks[2]?.world;
        if (!corner) throw new Error('no corner pin');
        expect(project(f, [corner[0], -corner[1], corner[2]])).toEqual([0, 0]);
        /* texel (110, 208)'s centre, 16384 course units a texel, y turned upward */
        expect(layers[0]?.landmarks[1]?.world).toEqual([110.5 * 16384, 100000, 208.5 * 16384]);
    });
});

/*
 * On the player's own ROM (MG64_ROM=<the US .z64>): every course builds. With MG64_SNAPSHOTS (a
 * blank-movie boot), the projection check: the title's hole has its own assets (0x3F0 on), but its
 * terrain codes are Toad Highlands' 10th's byte for byte, so the cup the game holds in RAM must land
 * on that hole's drawn green and the first golfer's ball on its drawn tee ground.
 */
const ROM = process.env['MG64_ROM'];
/* ASSET_TITLE_HOLE_ATTRIBUTES (src/course/hole_builder.c), which BuildHole loads in GAME_MODE_TITLE_HOLE */
const TITLE_HOLE_ATTRIBUTES = 0x3f6;
/* ASSET_TITLE_HOLE_POINTS: the title hole's own tee and cups */
const TITLE_HOLE_POINTS = 0x3f4;
const SNAPSHOTS = process.env['MG64_SNAPSHOTS'];
const ROUND_SNAPSHOTS = process.env['MG64_ROUND_SNAPSHOTS'];

describe.skipIf(!ROM)("Mario Golf's hole maps, from the player's ROM", () => {
    let bytes: Uint8Array;
    const file = () => ({ name: 'Mario Golf (US).z64', size: bytes.length, read: (o: number, n: number) => bytes.subarray(o, o + n) });
    beforeAll(() => {
        bytes = new Uint8Array(fs.readFileSync(ROM ?? ''));
    });

    it('builds every course, schema-valid, one floorplan a hole', () => {
        const extractor = mgExtractor();
        const listed = extractor.listAssets([file()], 'files').assets.filter(a => a.id !== FACE_ICON_ASSET);
        expect(listed.map(a => a.id)).toEqual(COURSES.map(c => c.id));
        for (const { id } of listed) {
            const outputs = extractor.buildAsset(id, [file()]).map(o => AssetOutputSchema.parse(o));
            expect(outputs.filter(o => o.kind === 'floorplan').length).toBe(id === COURSES.at(-1)?.id ? 1 : C.COURSE_HOLE_COUNT);
        }
    }, 120000);

    it.skipIf(!SNAPSHOTS)("puts the title hole's cup on the drawn green, at the cup position it plays, and the ball on the drawn tee", () => {
        const rom = readRom(file());
        const holes = readCourseHoles(rom, 0);
        const f = frameOf(MAIN_GROUND, windowOf(MAIN_GROUND, holes));
        const hole = holes[9];
        if (!hole) throw new Error('no 10th hole');
        expect(decodeLz(readAsset(rom, TITLE_HOLE_ATTRIBUTES))).toEqual(hole.codes);
        const titleCups = readHolePoints(readAsset(rom, TITLE_HOLE_POINTS), false).cups;
        const dirs = fs.readdirSync(SNAPSHOTS ?? '').filter(d => fs.existsSync(path.join(SNAPSHOTS ?? '', d, 'rdram.bin')));
        let checked = 0;
        for (const dir of dirs) {
            const ram = new DataView(new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', dir, 'rdram.bin'))).buffer);
            const point = (address: number): Vec3 => [0, 4, 8].map(i => ram.getInt32((address & 0x1fffffff) + i)) as Vec3;
            /* the boot logos come before SetUpTitleHole */
            if (ram.getInt32((S.g_GameState & 0x1fffffff) + O['GameState.gameMode']) !== C.GAME_MODE_TITLE_HOLE) continue;
            const cup = point(S.g_HoleSetup + O['HoleSetup.cupPosition']);
            const ball = point(S.g_Players + O['Player.ballPosition']);
            const codeUnder = (p: Vec3) => {
                const [c, r] = texelUnder(f, project(f, p));
                return hole.codes[r * COLS + c];
            };
            expect(codeUnder(cup), dir).toBe(C.TERRAIN_CODE_GREEN);
            expect(codeUnder(ball), dir).toBe(C.TERRAIN_CODE_TEE_GROUND);
            expect([ball[0], ball[2]], dir).toEqual([hole.tee[0], hole.tee[2]]);
            /* the cup position the counter names (the slot before nextCupIndex) is the cup in RAM */
            const next = ram.getInt8((S.g_HoleSetup & 0x1fffffff) + O['HoleSetup.nextCupIndex']);
            expect(titleCups[(next + C.CUP_POSITION_COUNT - 1) % C.CUP_POSITION_COUNT], dir).toEqual(cup);
            checked++;
        }
        expect(checked).toBeGreaterThan(0);
    });

    /*
     * The tournament run (MG64_ROUND_SNAPSHOTS, source.test.ts): Plum's ball lands on the drawn code its
     * lie names, on Toad Highlands' 1st and 2nd, and the round's cup on a drawn green.
     */
    it.skipIf(!ROUND_SNAPSHOTS).each([
        ['002760', 0, C.TERRAIN_CODE_TEE_GROUND],
        ['005040', 0, C.TERRAIN_CODE_ROUGH],
        ['010920', 0, C.TERRAIN_CODE_DEEP_ROUGH],
        ['012513', 0, C.TERRAIN_CODE_DEEP_ROUGH],
        ['014400', 1, C.TERRAIN_CODE_ROUGH],
    ])("puts the tournament's ball at frame %s on hole %i's drawn code %i, and the cup on its green", (frame, holeIndex, code) => {
        const holes = readCourseHoles(readRom(file()), 0);
        const f = frameOf(MAIN_GROUND, windowOf(MAIN_GROUND, holes));
        const hole = holes[holeIndex];
        if (!hole) throw new Error(`no hole ${holeIndex + 1}`);
        const ram = new DataView(new Uint8Array(fs.readFileSync(path.join(ROUND_SNAPSHOTS ?? '', frame, 'rdram.bin'))).buffer);
        const point = (address: number): Vec3 => [0, 4, 8].map(i => ram.getInt32((address & 0x1fffffff) + i)) as Vec3;
        const codeUnder = (p: Vec3) => {
            const [c, r] = texelUnder(f, project(f, p));
            return hole.codes[r * COLS + c];
        };
        expect(ram.getInt32((S.g_GameState & 0x1fffffff) + O['GameState.holeIndex'])).toBe(holeIndex);
        expect(codeUnder(point(S.g_Players + O['Player.ballPosition']))).toBe(code);
        expect(codeUnder(point(S.g_HoleSetup + O['HoleSetup.cupPosition']))).toBe(C.TERRAIN_CODE_GREEN);
    });
});
