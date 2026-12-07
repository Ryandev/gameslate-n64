import { SYMBOLS as S } from './addresses.js';
import { unpackRz, type GeData } from './stan.js';
import type { Rom } from '../rom.js';

/*
 * GoldenEye 007's text, read from the player's US ROM as langGet finds it (language.c): a text id
 * is a bank (id >> 10) and a slot (id & 0x3ff); LnameX_lookuptable[bank] names the bank's file
 * (English first, Japanese second); the file is 0x1172 + DEFLATE, then a u32 offset per slot from
 * the file's start (0 for none) to a NUL-terminated string. The text is the publisher's: it goes
 * only into the player's local assets (data-licensing.md).
 */

/* LnameX_lookuptable's rows: [45][2] pointers, English then Japanese */
const BANKS = 45;
const NAMES_PER_BANK = 2;
const SLOT_MASK = 0x3ff;
const BANK_SHIFT = 10;

/** Looks text ids up in the ROM's banks, unpacking each bank once. */
export function geText(rom: Rom, data: GeData, files: ReadonlyMap<string, { start: number; end: number }>): (id: number) => string {
    const banks = new Map<number, Uint8Array>();
    const bankFile = (bank: number): Uint8Array => {
        const had = banks.get(bank);
        if (had) return had;
        if (bank <= 0 || bank >= BANKS) throw new Error(`text bank ${bank} is outside LnameX_lookuptable`);
        const name = data.string(data.word(S.LnameX_lookuptable + bank * NAMES_PER_BANK * 4));
        const span = files.get(name);
        if (!span) throw new Error(`no text file ${name} in file_resource_table`);
        const file = unpackRz(rom.bytes.subarray(span.start, span.end), name);
        banks.set(bank, file);
        return file;
    };
    return id => {
        const file = bankFile(id >> BANK_SHIFT);
        const slotAt = (id & SLOT_MASK) * 4;
        if (slotAt + 4 > file.length) throw new Error(`text 0x${id.toString(16)} is outside its bank`);
        const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
        const offset = view.getUint32(slotAt);
        if (offset === 0 || offset >= file.length) throw new Error(`text 0x${id.toString(16)} has no string`);
        let out = '';
        for (let i = offset; i < file.length && file[i] !== 0; i++) out += String.fromCharCode(file[i] ?? 0);
        return out;
    };
}
