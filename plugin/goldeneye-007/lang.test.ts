import { describe, expect, it } from 'vitest';
import { SYMBOLS as S } from './addresses.js';
import { geText } from './lang.js';
import type { GeData } from './stan.js';

/* A bank file made by hand: slot 0 empty, slot 1 a string, slot 2 an offset past the file's end,
 * behind 0x1172 and one stored DEFLATE block (BFINAL, BTYPE 00, LEN, NLEN) */
const SLOTS = 3;
function bankFile(text: string): Uint8Array {
    const body = new Uint8Array(SLOTS * 4 + text.length + 1);
    new DataView(body.buffer).setUint32(4, SLOTS * 4);
    new DataView(body.buffer).setUint32(8, 0x10000);
    body.set([...text].map(ch => ch.charCodeAt(0)), SLOTS * 4);
    const len = body.length;
    return new Uint8Array([0x11, 0x72, 0x01, len & 0xff, len >> 8, ~len & 0xff, (~len >> 8) & 0xff, ...body]);
}

const NAME_AT = 0x80001000;
const BANK = 11;

function setup(files: Map<string, { start: number; end: number }>) {
    const file = bankFile('sample objective line\n');
    const rom = { buildId: 'NGEE.0', bytes: file, view: new DataView(file.buffer) };
    const data: GeData = {
        view: new DataView(new ArrayBuffer(0)),
        word: vaddr => (vaddr === S.LnameX_lookuptable + BANK * 8 ? NAME_AT : 0),
        string: vaddr => (vaddr === NAME_AT ? 'LdamE' : ''),
    };
    return geText(rom, data, files.size ? files : new Map([['LdamE', { start: 0, end: file.length }]]));
}

describe('GoldenEye 007 text', () => {
    it('reads a string by its bank and slot', () => {
        expect(setup(new Map())((BANK << 10) | 1)).toBe('sample objective line\n');
    });

    it.each([
        ['an empty slot', (BANK << 10) | 0, /has no string/],
        ['bank 0, which has no file', 1, /outside LnameX_lookuptable/],
        ['a bank past the table', (45 << 10) | 1, /outside LnameX_lookuptable/],
        ['an offset past the end of the file', (BANK << 10) | 2, /has no string/],
        ['a slot past the offset table, and the file', (BANK << 10) | 0x3ff, /outside its bank/],
    ])('refuses %s', (_, id, message) => {
        expect(() => setup(new Map())(id)).toThrow(message);
    });

    it("refuses a bank whose file the ROM's table lacks", () => {
        expect(() => setup(new Map([['LarchE', { start: 0, end: 1 }]]))((BANK << 10) | 1)).toThrow(/no text file LdamE/);
    });
});
