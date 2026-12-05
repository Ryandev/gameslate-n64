import { describe, expect, it } from 'vitest';
import { modelTriangles } from './model.js';
import { gbi, MODEL_VERTICES_AT, syntheticModel } from './synthetic-rom.js';
import type { Vec3 } from '../topdown.js';

const V: Vec3[] = [
    [0, 10, 0],
    [0, 10, 100],
    [100, 10, 100],
    [100, 10, 0],
    [-5, -6, 7],
];

describe('a Bomberman Hero map model', () => {
    it('draws G_TRI1 and both triangles of G_TRI2 from the slots G_VTX loads', () => {
        const { bytes } = syntheticModel(V, [gbi.vtx(0, 5, MODEL_VERTICES_AT), gbi.tri1(0, 1, 2), gbi.tri2([0, 2, 3], [4, 0, 1]), gbi.end()]);
        expect(modelTriangles(bytes)).toEqual([
            [V[0], V[1], V[2]],
            [V[0], V[2], V[3]],
            [V[4], V[0], V[1]],
        ]);
    });

    it('loads vertices at the slot G_VTX names, and follows a G_DL call', () => {
        /* the call's target is laid after the main list: 3 commands of 8 bytes past the vertices */
        const sub = [gbi.tri1(3, 4, 5), gbi.end()];
        const listAt = MODEL_VERTICES_AT + V.length * 16;
        const subAt = listAt + 3 * 8;
        const { bytes } = syntheticModel(V, [gbi.vtx(3, 3, MODEL_VERTICES_AT + 16), gbi.call(subAt), gbi.end()], sub);
        expect(modelTriangles(bytes)).toEqual([[V[1], V[2], V[3]]]);
    });

    /* the sub-list draws V[3..5], the main list V[0..2] after the G_DL */
    const SUB = [gbi.tri1(3, 4, 0), gbi.end()];
    const LIST_AT = MODEL_VERTICES_AT + V.length * 16;
    const callOrJump = (dl: [number, number]) => syntheticModel(V, [gbi.vtx(0, 5, MODEL_VERTICES_AT), dl, gbi.tri1(0, 1, 2), gbi.end()], SUB).bytes;
    const SUB_AT = LIST_AT + 4 * 8;

    it('comes back from a G_DL call to draw what follows it', () => {
        expect(modelTriangles(callOrJump(gbi.call(SUB_AT)))).toEqual([
            [V[3], V[4], V[0]],
            [V[0], V[1], V[2]],
        ]);
    });

    it("doesn't come back from a G_DL jump", () => {
        expect(modelTriangles(callOrJump(gbi.jump(SUB_AT)))).toEqual([[V[3], V[4], V[0]]]);
    });

    it('stops at the entry marked last, and reads none of the entries after it', () => {
        /* the synthetic model's second entry points at 0xFFFF, past the model: reading it would throw */
        const { bytes } = syntheticModel(V, [gbi.vtx(0, 3, MODEL_VERTICES_AT), gbi.tri1(0, 1, 2), gbi.end()]);
        expect(modelTriangles(bytes)).toHaveLength(1);
    });

    it('refuses what is not a model, a pointer outside segment 2, and a slot never loaded', () => {
        const good = syntheticModel(V, [gbi.vtx(0, 3, MODEL_VERTICES_AT), gbi.tri1(0, 1, 2), gbi.end()]).bytes;
        const wrongMagic = good.slice();
        wrongMagic[0] = 0;
        expect(() => modelTriangles(wrongMagic)).toThrow(/not a Bomberman Hero map model/);
        const [w0, w1] = gbi.vtx(0, 3, MODEL_VERTICES_AT);
        expect(() => modelTriangles(syntheticModel(V, [[w0, (w1 & 0xffffff) | 0x03000000], gbi.end()]).bytes)).toThrow(/segment 3/);
        expect(() => modelTriangles(syntheticModel(V, [gbi.tri1(0, 1, 2), gbi.end()]).bytes)).toThrow(/before any G_VTX/);
        const noLast = good.slice();
        new DataView(noLast.buffer).setUint32(0x10 + 8, 0);
        expect(() => modelTriangles(noLast)).toThrow(/isn't one/);
    });

    it('refuses a display list that never ends', () => {
        expect(() => modelTriangles(syntheticModel(V, [gbi.vtx(0, 3, MODEL_VERTICES_AT)]).bytes)).toThrow(/runs off the model/);
    });

    const load = gbi.vtx(0, 3, MODEL_VERTICES_AT);
    const refusals: Array<[string, Array<[number, number]>, RegExp]> = [
        ['an odd vertex slot byte', [load, [0xbf << 24, (1 << 16) | (2 << 8) | 4], gbi.end()], /vertex slot byte 1 isn't an F3DEX slot/],
        ['a vertex slot past the 32', [load, gbi.tri1(0, 1, 32), gbi.end()], /vertex slot byte 64 isn't an F3DEX slot/],
        ['a G_VTX past its slots', [gbi.vtx(30, 3, MODEL_VERTICES_AT), gbi.end()], /G_VTX at 0x[0-9a-f]+ loads past its slots or the model/],
        ['a G_VTX past the model', [gbi.vtx(0, 31, MODEL_VERTICES_AT), gbi.end()], /G_VTX at 0x[0-9a-f]+ loads past its slots or the model/],
    ];
    it.each(refusals)('refuses %s', (_, list, message) => {
        expect(() => modelTriangles(syntheticModel(V, list).bytes)).toThrow(message);
    });

    it('refuses display lists that nest past 16', () => {
        /* the sub-list calls itself */
        const listAt = MODEL_VERTICES_AT + V.length * 16;
        const subAt = listAt + 2 * 8;
        expect(() => modelTriangles(syntheticModel(V, [gbi.call(subAt), gbi.end()], [gbi.call(subAt), gbi.end()]).bytes)).toThrow(/nest past 16/);
    });

    it('refuses a display list past 100000 commands', () => {
        const noops = Array.from({ length: 100_001 }, (): [number, number] => [0, 0]);
        expect(() => modelTriangles(syntheticModel(V, noops).bytes)).toThrow(/runs past 100000 commands/);
    });

    it('refuses a model whose drawn entries have none marked last', () => {
        const bytes = syntheticModel(V, [load, gbi.tri1(0, 1, 2), gbi.end()]).bytes.slice();
        const view = new DataView(bytes.buffer);
        /* one entry, drawn whole, with no "last" word */
        view.setUint32(4, 1);
        view.setUint32(0x10 + 8, 0);
        expect(() => modelTriangles(bytes)).toThrow(/none of the model's 1 entries is marked last/);
    });
});

