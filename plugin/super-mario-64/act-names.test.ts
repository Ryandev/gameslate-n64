import fs from 'node:fs';
import { AssetOutputSchema, type AssetOutput } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { readRom, type Rom } from '../rom.js';
import { readActNames, SEGMENT2_ROM_START } from './act-names.js';
import { SYMBOLS as S } from './addresses.js';
import { sm64Extractor, STAR_NAMES } from './assets.js';
import { sm64Pack } from './pack.js';
import { actStarLabels } from './stars.js';

/* the game's charset for the letters, digits and space the hand-made names use */
const encode = (text: string) =>
    [...text].map(ch => {
        if (ch >= '0' && ch <= '9') return ch.charCodeAt(0) - 0x30;
        if (ch >= 'A' && ch <= 'Z') return 0x0a + ch.charCodeAt(0) - 0x41;
        if (ch >= 'a' && ch <= 'z') return 0x24 + ch.charCodeAt(0) - 0x61;
        if (ch === ' ') return 0x9e;
        throw new Error(`no code for ${ch}`);
    });

/* An MIO0 block of nothing but literals. */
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

const TABLE = S.seg2_act_name_table & 0xffffff;
const STRINGS = TABLE + 0x500;
const hand = (course: number, act: number) => `Course ${course} act ${act}`;

/* a ROM with segment 2 where the game loads it from: the act name table and its strings */
function romWith(opts: { entries?: number; pointer?: (i: number, at: number) => number; bytes?: (i: number) => number[]; noEnd?: boolean } = {}): Rom {
    const segment = new Uint8Array(STRINGS + 0x2000);
    const v = new DataView(segment.buffer);
    let at = STRINGS;
    const entries = opts.entries ?? 97;
    for (let i = 0; i < entries; i++) {
        const text = opts.bytes?.(i) ?? [...encode(i < 90 ? hand(Math.floor(i / 6) + 1, (i % 6) + 1) : ''), 0xff];
        segment.set(text, at);
        v.setUint32(TABLE + i * 4, opts.pointer?.(i, at) ?? 0x02000000 + at);
        at += text.length;
    }
    if (opts.noEnd) for (let i = entries; (TABLE + i * 4) < STRINGS; i++) v.setUint32(TABLE + i * 4, 0x02000000 + STRINGS);
    const block = mio0Literals(segment);
    const bytes = new Uint8Array(SEGMENT2_ROM_START + block.length);
    bytes.set(block, SEGMENT2_ROM_START);
    /* the US header, so the extractor takes it for the US ROM */
    new DataView(bytes.buffer).setUint32(0, 0x80371240);
    bytes.set([...'NSME'].map(c => c.charCodeAt(0)), 0x3b);
    return { buildId: 'NSME.0', bytes, view: new DataView(bytes.buffer) };
}

const romFile = (bytes: Uint8Array) => ({ name: 'sm64.z64', size: bytes.length, read: (o: number, l: number) => bytes.subarray(o, o + l) });
const labelsOf = (outputs: AssetOutput[]) => {
    const [out, ...rest] = outputs;
    if (out?.kind !== 'labels' || rest.length > 0) throw new Error('not one labels output');
    return out;
};

describe("the act names, read from the player's ROM (act-names.ts)", () => {
    it("reads each main course's six acts through the table's pointers, the extra texts after them left alone", () => {
        const names = readActNames(romWith());
        expect(names).toHaveLength(15);
        expect(names[0]).toEqual([1, 2, 3, 4, 5, 6].map(a => hand(1, a)));
        expect(names[14]?.[5]).toBe(hand(15, 6));
    });

    it('decodes the punctuation the game writes', () => {
        const names = readActNames(romWith({ bytes: i => (i === 0 ? [0x0a, 0x3e, 0x3f, 0x6f, 0x9f, 0xe5, 0xf2, 0xf4, 0xff] : [0x0a, 0xff]) }));
        expect(names[0]?.[0]).toBe("A'.,-&!?");
    });

    it.each([
        ['no MIO0 block where segment 2 loads from', () => ({ ...romWith(), bytes: new Uint8Array(SEGMENT2_ROM_START + 16) }), /no MIO0 block/],
        ['a table of fewer names than the courses need', () => romWith({ entries: 89 }), /holds 89 names, fewer than 90/],
        ['a pointer outside segment 2', () => romWith({ pointer: (i, at) => (i === 3 ? 0x07000000 + at : 0x02000000 + at) }), /act name 3 points at 0x7/],
        ['a character outside the charset', () => romWith({ bytes: i => (i === 5 ? [0x0a, 0x40, 0xff] : [0x0a, 0xff]) }), /character 0x40 isn't in the charset/],
        ['a name with no end', () => romWith({ bytes: i => (i === 0 ? Array<number>(80).fill(0x0a) : [0x0a, 0xff]) }), /has no end/],
        ['a table with no NULL end', () => romWith({ noEnd: true }), /no NULL end/],
    ])('refuses %s', (_, rom, error) => {
        expect(() => readActNames(rom())).toThrow(error);
    });
});

describe("the act stars' mission labels (the star-names asset)", () => {
    const mainActIds = sm64Pack.catalogue.missions.filter(m => /^star_[a-z]+_[1-6]$/.test(m.id) && m.group === 'main').map(m => m.id);

    it("labels each main course's six act stars by their catalogue ids, each 'Star N: <act name>', in an asset of its own", () => {
        const extractor = sm64Extractor();
        expect(extractor.listAssets([romFile(romWith().bytes)], 'files').assets).toContainEqual({ id: STAR_NAMES, label: 'Star names' });
        const outputs = extractor.buildAsset(STAR_NAMES, [romFile(romWith().bytes)]);
        for (const o of outputs) expect(AssetOutputSchema.safeParse(o).success).toBe(true);
        const labels = labelsOf(outputs);
        expect(labels.id).toBe(STAR_NAMES);
        expect(Object.keys(labels.missions).sort()).toEqual([...mainActIds].sort());
        expect(mainActIds).toHaveLength(90);
        expect(labels.missions.star_bob_1).toBe(`Star 1: ${hand(1, 1)}`);
        expect(labels.missions.star_rr_6).toBe(`Star 6: ${hand(15, 6)}`);
    });

    it('leaves the 100-coin, bonus and castle stars, and an act without a name, on their numbered titles', () => {
        const names = Array.from({ length: 15 }, (_, c) => [1, 2, 3, 4, 5, 6].map(a => (c === 1 && a === 3 ? ' ' : hand(c + 1, a))));
        const labels = actStarLabels(names);
        expect(Object.keys(labels)).toHaveLength(89);
        expect(labels).not.toHaveProperty('star_wf_3');
        expect(labels).not.toHaveProperty('star_bob_7');
    });

    it.each([
        ['a course missing', Array.from({ length: 14 }, () => Array<string>(6).fill('Name'))],
        ['a course with five acts', Array.from({ length: 15 }, (_, c) => Array<string>(c === 4 ? 5 : 6).fill('Name'))],
    ])('refuses act names with %s', (_, names) => {
        expect(() => actStarLabels(names)).toThrow(/no 6 act names for course/);
    });
});

/* Against the player's own ROM: only counts are checked, so no name is committed. */
const ROM_PATH = process.env.SM64_ROM;
describe.runIf(ROM_PATH)('the act names in a US ROM', () => {
    it('gives every main course six names, none empty', () => {
        const bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        const names = readActNames(readRom({ name: 'sm64.z64', size: bytes.length, read: (o: number, l: number) => bytes.subarray(o, o + l) }));
        expect(names.map(c => c.filter(n => n.trim().length > 0).length)).toEqual(Array<number>(15).fill(6));
    });

    it('labels all 90 act stars', () => {
        const bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        const outputs = sm64Extractor().buildAsset(STAR_NAMES, [romFile(bytes)]);
        expect(AssetOutputSchema.safeParse(outputs[0]).success).toBe(true);
        expect(Object.keys(labelsOf(outputs).missions)).toHaveLength(90);
    });
});
