import { describe, expect, it } from 'vitest';
import { SYMBOLS as S } from './addresses.js';
import { geoDisplayLists, lookOf, staticObjectsLook, textureColour } from './display-lists.js';
import type { Placement } from './level-script.js';

/* a segment 8 of 0x400 bytes, with these words written at these offsets */
function segment8(...blocks: Array<[number, number[]]>): Map<number, Uint8Array> {
    const bytes = new Uint8Array(0x400);
    const v = new DataView(bytes.buffer);
    for (const [at, words] of blocks) words.forEach((w, i) => v.setUint32(at + i * 4, w >>> 0));
    return new Map([[8, bytes]]);
}
/* n vertices of 16 bytes: x, y, z, flag, s, t, then a colour */
function vertexWords(...vs: Array<[number, number, number, number]>): number[] {
    return vs.flatMap(([x, y, z, rgba]) => [((x & 0xffff) << 16) | (y & 0xffff), (z & 0xffff) << 16, 0, rgba]);
}
const UP: Array<[number, number, number, number]> = [
    [0, 0, 0, 0xff000000],
    [0, 0, 100, 0x00ff0000],
    [100, 0, 100, 0x0000ff00],
];
/* G_VTX of 3 vertices to v0 from 0x08000300; G_TRI1 0, 1, 2; G_ENDDL */
const DRAW = [0x04200030, 0x08000300, 0xbf000000, 0x00000a14, 0xb8000000, 0];

const list = (address: number, scale = 1, layer = 1) => ({ address, scale, layer });

describe('the geo layout (geo_layout.c)', () => {
    it('lists the display lists it draws in place, through calls, and counts the ones a node moves', () => {
        const segments = segment8(
            [
                0,
                [
                    0x15010000, 0x08000100,
                    /* GEO_BRANCH_AND_LINK to 0x80 */
                    0x00000000, 0x08000080,
                    /* GEO_TRANSLATE_NODE, its children open: the list under it is moved */
                    0x11000000, 0x00000000, 0x04000000, 0x15010000, 0x08000108, 0x05000000,
                    /* the same node carrying its own list (flag 0x80) */
                    0x11800000, 0x00000000, 0x08000120,
                    /* GEO_ANIMATED_PART (0x13, 12 bytes) always carries a moved list */
                    0x13000000, 0x00000000, 0x08000128,
                    /* after the close, in place again, on layer 4 */
                    0x15040000, 0x08000110,
                    0x01000000,
                ],
            ],
            [0x80, [0x15010000, 0x08000118, 0x03000000]],
        );
        expect(geoDisplayLists(segments, 0x08000000)).toEqual({ lists: [list(0x08000100), list(0x08000118), list(0x08000110, 1, 4)], transformed: 3, billboarded: 0 });
    });

    it('hangs what a reopened depth holds under the node opened there before, not the last list drawn', () => {
        const segments = segment8([
            0,
            [
                /* GEO_TRANSLATE_NODE; open: a moved list; close; open again: still under the node */
                0x11000000, 0, 0x04000000, 0x15010000, 0x08000100, 0x05000000, 0x04000000, 0x15010000, 0x08000108, 0x05000000,
                0x01000000,
            ],
        ]);
        expect(geoDisplayLists(segments, 0x08000000)).toEqual({ lists: [], transformed: 2, billboarded: 0 });
        /* a scale node made inside the first open is not what the second open hangs under */
        const scales = segment8([
            0,
            [0x1d000000, 0x8000, 0x04000000, 0x1d000000, 0x8000, 0x05000000, 0x04000000, 0x15010000, 0x08000100, 0x05000000, 0x01000000],
        ]);
        expect(geoDisplayLists(scales, 0x08000000).lists).toEqual([list(0x08000100, 0.5)]);
    });

    it("draws what hangs under GEO_SCALE, and its own list, at its scale (param / 65536), nested scales multiplied", () => {
        const segments = segment8([
            0,
            [
                /* GEO_SCALE(0x00, 0x8000): open: a list, and a GEO_SCALE(0x80 | layer 1, 0x8000) with its own list */
                0x1d000000, 0x8000, 0x04000000, 0x15010000, 0x08000100, 0x1d810000, 0x8000, 0x08000108, 0x05000000,
                /* the next list hangs beside the scale node, unscaled */
                0x15010000, 0x08000110,
                0x01000000,
            ],
        ]);
        expect(geoDisplayLists(segments, 0x08000000)).toEqual({ lists: [list(0x08000100, 0.5), list(0x08000108, 0.25), list(0x08000110)], transformed: 0, billboarded: 0 });
    });

    it('steps over commands whose length depends on their parameter', () => {
        const segments = segment8([
            0,
            [
                /* GEO_TRANSLATE_ROTATE type 0 (16 bytes) with a list (+4), its children closed */
                0x10800000, 0, 0, 0, 0x08000120,
                /* GEO_CAMERA_FRUSTUM with a function (12 bytes) */
                0x0a010000, 0, 0x80000000,
                0x15010000, 0x08000100,
                0x01000000,
            ],
        ]);
        expect(geoDisplayLists(segments, 0x08000000)).toEqual({ lists: [list(0x08000100)], transformed: 1, billboarded: 0 });
    });

    it('leaves out what a billboard turns to face the camera, its own list too, and counts it apart from what nodes move', () => {
        const segments = segment8([
            0,
            [
                /* GEO_BILLBOARD, open: a list, and a translate node's own list under it, which moves */
                0x14000000, 0, 0x04000000, 0x15010000, 0x08000100, 0x11800000, 0, 0x08000108, 0x05000000,
                /* a billboard carrying its own list (flag 0x80) */
                0x14800000, 0, 0x08000110,
                /* beside them, in place */
                0x15010000, 0x08000118,
                0x01000000,
            ],
        ]);
        expect(geoDisplayLists(segments, 0x08000000)).toEqual({ lists: [list(0x08000118)], transformed: 1, billboarded: 2 });
    });

    /* a list both moved and billboarded counts as moved, whichever node is above, so it is refused */
    it.each([
        /* GEO_TRANSLATE_NODE, open: GEO_BILLBOARD, open: a list */
        ['a translate above a billboard', [0x11000000, 0, 0x04000000, 0x14000000, 0, 0x04000000, 0x15010000, 0x08000100, 0x05000000, 0x05000000, 0x01000000]],
        /* GEO_BILLBOARD, open: GEO_TRANSLATE_NODE, open: a list */
        ['a billboard above a translate', [0x14000000, 0, 0x04000000, 0x11000000, 0, 0x04000000, 0x15010000, 0x08000100, 0x05000000, 0x05000000, 0x01000000]],
    ])('counts a list under %s as moved, and the look refuses it', (_, words) => {
        const segments = segment8([0, words]);
        expect(geoDisplayLists(segments, 0x08000000)).toEqual({ lists: [], transformed: 1, billboarded: 0 });
        expect(() => lookOf(segments, 0x08000000)).toThrow(/moves or turns 1 display lists/);
    });

    it('follows a GEO_BRANCH jump without coming back', () => {
        const segments = segment8([0, [0x02000000, 0x08000040, 0x15010000, 0x08000100, 0x01000000]], [0x40, [0x15010000, 0x08000118, 0x01000000]]);
        expect(geoDisplayLists(segments, 0x08000000).lists).toEqual([list(0x08000118)]);
    });

    it('refuses a command it has no length for, and a close with nothing open', () => {
        expect(() => geoDisplayLists(segment8([0, [0x2d000000]]), 0x08000000)).toThrow(/unknown command 0x2d/);
        expect(() => geoDisplayLists(segment8([0, [0x05000000, 0x01000000]]), 0x08000000)).toThrow(/closes more nodes than it opens/);
    });
});

describe('the display lists an area draws (F3D_OLD)', () => {
    const geo: [number, number[]] = [0, [0x15010000, 0x08000100, 0x01000000]];

    it("colours a textured triangle by its texture's mean colour, through a G_DL call", () => {
        const segments = segment8(
            geo,
            [0x100, [0x06000000, 0x08000180, ...DRAW]],
            /* G_SETTIMG, G_SETTILE tile 0 RGBA16, G_LOADBLOCK, G_SETTILESIZE 2 × 1, G_TEXTURE on */
            [0x180, [0xfd100000, 0x08000200, 0xf5100000, 0, 0xf3000000, 0x07000000, 0xf2000000, 0x00004000, 0xbb000001, 0xffffffff, 0xb8000000, 0]],
            /* two texels, pure red and pure blue, both opaque */
            [0x200, [0xf801003f]],
            [0x300, vertexWords(...UP)],
        );
        expect(lookOf(segments, 0x08000000).triangles).toEqual([
            {
                corners: [
                    [0, 0, 0],
                    [0, 0, 100],
                    [100, 0, 100],
                ],
                colour: [128, 0, 128],
            },
        ]);
    });

    it("colours an untextured triangle by the lights when lighting is on, else by its vertices' colours", () => {
        const lit = segment8(geo, [0x100, [0x03860010, 0x08000200, 0x03880010, 0x08000210, ...DRAW]], [0x200, [0x40800000]], [0x210, [0x10101000]], [0x300, vertexWords(...UP)]);
        expect(lookOf(lit, 0x08000000).triangles[0]?.colour).toEqual([0x50, 0x90, 0x10]);
        const unlit = segment8(geo, [0x100, [0xb6000000, 0x00020000, ...DRAW]], [0x300, vertexWords(...UP)]);
        expect(lookOf(unlit, 0x08000000).triangles[0]?.colour).toEqual([85, 85, 85]);
    });

    it('stops a list at a G_DL branch and draws nothing after it', () => {
        const segments = segment8(geo, [0x100, [0xb6000000, 0x00020000, 0x06010000, 0x08000180, ...DRAW]], [0x180, [0xb8000000, 0]], [0x300, vertexWords(...UP)]);
        expect(lookOf(segments, 0x08000000).triangles).toEqual([]);
    });

    /* a texture: G_SETTIMG, G_SETTILE tile 0 in this format, G_LOADBLOCK, G_SETTILESIZE 2 × 1, G_TEXTURE on */
    const textured = (fmtSiz: number) => [0xfd100000, 0x08000200, 0xf5000000 | fmtSiz, 0, 0xf3000000, 0x07000000, 0xf2000000, 0x00004000, 0xbb000001, 0xffffffff];
    const RGBA16 = 0x100000;
    const IA16 = (3 << 21) | (2 << 19);

    it('reads the render tile, not a load tile set up before it in another format', () => {
        /* G_SETTILE of tile 7 (G_TX_LOADTILE) as IA16, after tile 0's RGBA16 */
        const segments = segment8(geo, [0x100, [...textured(RGBA16), 0xf5000000 | IA16, 0x07000000, ...DRAW]], [0x200, [0xf801003f]], [0x300, vertexWords(...UP)]);
        expect(lookOf(segments, 0x08000000).triangles[0]?.colour).toEqual([128, 0, 128]);
    });

    it('draws scaled vertices under GEO_SCALE, and nothing on a translucent layer', () => {
        const scaled = segment8([0, [0x1d000000, 0x8000, 0x04000000, 0x15010000, 0x08000100, 0x05000000, 0x01000000]], [0x100, [0xb6000000, 0x00020000, ...DRAW]], [0x300, vertexWords(...UP)]);
        expect(lookOf(scaled, 0x08000000).triangles[0]?.corners).toEqual([
            [0, 0, 0],
            [0, 0, 50],
            [50, 0, 50],
        ]);
        /* LAYER_TRANSPARENT_DECAL (6): BoB's tree shadows, black discs of soft alpha the game blends over the grass */
        const shadow = segment8(
            /* the grass on LAYER_OPAQUE, the shadow over it on LAYER_TRANSPARENT_DECAL */
            [0, [0x15010000, 0x08000180, 0x15060000, 0x08000100, 0x01000000]],
            [0x180, [0xb6000000, 0x00020000, ...DRAW]],
            /* intensity 0, alpha 0x66 and 0x33: a soft black disc */
            [0x100, [...textured(IA16), ...DRAW]],
            [0x200, [0x00660033]],
            [0x300, vertexWords(...([0, 1, 2] as const).map(i => [...(UP[i] ?? [0, 0, 0, 0]).slice(0, 3), 0x20c02000] as [number, number, number, number]))],
        );
        expect(lookOf(shadow, 0x08000000).triangles.map(t => t.colour)).toEqual([[0x20, 0xc0, 0x20]]);
    });

    it('draws nothing for a triangle whose texture has nothing opaque', () => {
        const segments = segment8(geo, [0x100, [...textured(IA16), ...DRAW]], [0x200, [0xff00ff00]], [0x300, vertexWords(...UP)]);
        expect(lookOf(segments, 0x08000000).triangles).toEqual([]);
    });

    it('refuses a lit triangle before its lights, a command it does not read, and a list a node moves', () => {
        expect(() => lookOf(segment8(geo, [0x100, DRAW], [0x300, vertexWords(...UP)]), 0x08000000)).toThrow(/lit triangle before loading its lights/);
        /* G_MTX (0x01) would move what follows */
        expect(() => lookOf(segment8(geo, [0x100, [0x01000000, 0x08000200, 0xb8000000, 0]]), 0x08000000)).toThrow(/command 0x1, which the map doesn't read/);
        expect(() => lookOf(segment8([0, [0x11800000, 0, 0x08000100, 0x01000000]]), 0x08000000)).toThrow(/moves or turns 1 display lists/);
    });

    it('draws nothing of a billboard in an area, and counts it, without refusing the area', () => {
        const segments = segment8([0, [0x14000000, 0, 0x04000000, 0x15010000, 0x08000100, 0x05000000, 0x01000000]], [0x100, [0xb6000000, 0x00020000, ...DRAW]], [0x300, vertexWords(...UP)]);
        expect(lookOf(segments, 0x08000000)).toEqual({ triangles: [], billboarded: 1 });
    });

    it('refuses a triangle on a vertex not loaded', () => {
        const segments = segment8(geo, [0x100, [0xbf000000, 0x00000a14, 0xb8000000, 0]]);
        expect(() => lookOf(segments, 0x08000000)).toThrow(/vertex 0, which isn't loaded/);
    });
});

describe('the static objects an area places (bhvStaticObject)', () => {
    const MODEL = 0x16;
    /* GEO_CULLING_RADIUS, open: GEO_SCALE 0.5, open: an unlit list of the one triangle UP */
    const segments = segment8(
        [0, [0x20000834, 0x04000000, 0x1d000000, 0x8000, 0x04000000, 0x15010000, 0x08000100, 0x05000000, 0x05000000, 0x01000000]],
        [0x40, [0x20000834, 0x04000000, 0x14000000, 0, 0x04000000, 0x15010000, 0x08000100, 0x05000000, 0x05000000, 0x01000000]],
        [0x100, [0xb6000000, 0x00020000, ...DRAW]],
        [0x300, vertexWords(...UP)],
    );
    const placed = (over: Partial<Placement> = {}): Placement => ({ behaviour: S.bhvStaticObject, model: MODEL, position: [1000, 50, -2000], angles: [0, 0x4000, 0], param1: 0, param2: 0, acts: 0x3f, ...over });

    it("draws each with its model's geo layout where it spawns, scaled by the layout and turned by its yaw", () => {
        /* a quarter turn takes (x, y, z) to (z, y, -x), as mtxf_rotate_zxy_and_translate's rows do */
        expect(staticObjectsLook([placed()], new Map([[MODEL, 0x08000000]]), segments)).toEqual({
            triangles: [
                {
                    corners: [
                        [1000, 50, -2000],
                        [1050, 50, -2000],
                        [1050, 50, -2050],
                    ],
                    colour: [85, 85, 85],
                },
            ],
            billboarded: 0,
        });
    });

    it('turns it by its pitch too: a quarter takes (x, y, z) to (x, -z, y)', () => {
        const { triangles } = staticObjectsLook([placed({ angles: [0x4000, 0, 0] })], new Map([[MODEL, 0x08000000]]), segments);
        expect(triangles.map(t => t.corners)).toEqual([
            [
                [1000, 50, -2000],
                [1000, 0, -2000],
                [1050, 0, -2000],
            ],
        ]);
    });

    it('draws no other object, and nothing of a model that is only a billboard', () => {
        const models = new Map([[MODEL, 0x08000000], [MODEL + 1, 0x08000040]]);
        expect(staticObjectsLook([placed({ behaviour: S.bhvWarpPipe }), placed({ model: MODEL + 1 })], models, segments)).toEqual({ triangles: [], billboarded: 1 });
    });

    it("refuses a static object whose model the level doesn't load", () => {
        expect(() => staticObjectsLook([placed()], new Map(), segments)).toThrow(/model 22, which the level doesn't load/);
    });
});

describe("a texture's mean colour", () => {
    const of = (bytes: number[], fmt: number, siz: number) => textureColour(Uint8Array.from(bytes), { address: 0, fmt, siz, width: 2, height: 1 });

    it.each([
        /* RGBA32: the transparent red texel counts for nothing */
        ['RGBA32', [0, 0, 255, 255, 255, 0, 0, 0], 0, 3, [0, 0, 255]],
        /* IA16: intensity, alpha */
        ['IA16', [200, 255, 100, 255], 3, 2, [150, 150, 150]],
        /* IA8: 4-bit intensity, 4-bit alpha */
        ['IA8', [0xff, 0x0f], 3, 1, [128, 128, 128]],
        /* IA4: 3-bit intensity and an alpha bit, two a byte; the second is clear */
        ['IA4', [0xf0], 3, 0, [255, 255, 255]],
        ['I8', [100, 200], 4, 1, [150, 150, 150]],
        ['I4', [0xf0], 4, 0, [128, 128, 128]],
    ])('reads %s', (_, bytes, fmt, siz, rgb) => {
        expect(of(bytes, fmt, siz)).toEqual(rgb);
    });

    it('refuses a format it does not read, and a texture past its bytes', () => {
        expect(() => of([0, 0], 2, 1)).toThrow(/format 2, size 1/);
        expect(() => of([0], 4, 1)).toThrow(/runs past its segment/);
    });
});
