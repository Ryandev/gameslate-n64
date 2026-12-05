import { Bytes } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CROWN_FLAGS, fileFlags, KEY_FLAGS, KONG_FLAGS, saveProgress, SLOT_BUFFER_BYTES, slotBytes, type Dk64SaveRaw } from './save.js';

/* the US ROM's gModelCountTotal, read from every 7165S replay snapshot: slots of 0x1AC bytes, as ScriptHawk's eeprom_slot_size */
const US_MODELS = 1700;
const US_SLOT_BYTES = 0x1ac;

/** A save buffer with `flags` set in sector `sector`'s slot. */
function bufferWith(sector: number, flags: readonly number[]): Bytes {
    const data = new Uint8Array(SLOT_BUFFER_BYTES);
    for (const flag of flags) {
        const at = sector * US_SLOT_BYTES + (flag >> 3);
        data[at] = (data[at] ?? 0) | (1 << (flag & 7));
    }
    return new Bytes(data);
}

/* file 0 saved into sector 3, as the replay's snapshots show after a save (eepromCopySlot swaps the sectors) */
const saveOf = (flags: readonly number[], change: Partial<Dk64SaveRaw> = {}): Dk64SaveRaw => ({
    modelCount: US_MODELS,
    currentSlot: 0,
    sectors: [3, 1, 2, 0],
    buffer: bufferWith(3, flags),
    ...change,
});

const range = (first: number, count: number) => Array.from({ length: count }, (_, i) => first + i);

describe('DK64 save flags', () => {
    it("sizes a slot as EEPROM_SLOT_BITS does, 0x1AC bytes for the US ROM's models", () => {
        expect(slotBytes(US_MODELS)).toBe(US_SLOT_BYTES);
        /* the boundaries of the 64-bit rounding: 1673 and 1736 models still make 0x1AC */
        expect(slotBytes(1673)).toBe(US_SLOT_BYTES);
        expect(slotBytes(1672)).toBe(0x1a4);
        expect(slotBytes(1736)).toBe(US_SLOT_BYTES);
        expect(slotBytes(1737)).toBe(0x1b4);
    });

    it('reads the file from the sector gEepromSectorSlot maps it to', () => {
        const flags = fileFlags(saveOf([KEY_FLAGS[0]]));
        expect(saveProgress(flags).items).toEqual(['key-1']);
        /* the same file before the save swapped it, in sector 0 */
        const before = fileFlags(saveOf([KEY_FLAGS[0]], { sectors: [0, 1, 2, 3], buffer: bufferWith(0, [KEY_FLAGS[0]]) }));
        expect(saveProgress(before).items).toEqual(['key-1']);
        /* another file's flags in another sector are not this file's */
        const other = fileFlags(saveOf([], { buffer: bufferWith(1, [KEY_FLAGS[0]]) }));
        expect(saveProgress(other).items).toEqual([]);
    });

    it.each([
        ['an empty file', [], { keys: 0, crowns: 0, medals: 0, fairies: 0, blueprints: 0 }, []],
        ['all eight keys', KEY_FLAGS, { keys: 8 }, range(1, 8).map(i => `key-${i}`)],
        ['every kong freed', Object.values(KONG_FLAGS), { keys: 0 }, ['kong-diddy', 'kong-lanky', 'kong-tiny', 'kong-chunky']],
        ['the two coins', [0x84, 0x17b], { keys: 0 }, ['nintendo-coin', 'rareware-coin']],
        ['every crown', CROWN_FLAGS, { crowns: 10 }, []],
        /* each run's edges: the flags either side belong to the runs beside it */
        ['all 40 medals and their neighbours', range(0x224, 42), { medals: 40, blueprints: 1, fairies: 1 }, []],
        ['all 20 fairies and their neighbours', range(0x24c, 22), { fairies: 20, medals: 1, crowns: 1 }, []],
        ['all 40 blueprints turned in', range(0x1fc, 42), { blueprints: 40, medals: 1 }, []],
        ['a blueprint only picked up (ScriptHawk 0x1D5..0x1FC)', [0x1d5], { blueprints: 0 }, []],
    ] as const)('counts %s', (_, flags, counters, items) => {
        const progress = saveProgress(fileFlags(saveOf(flags)));
        expect(progress.counters).toEqual({ keys: 0, crowns: 0, medals: 0, fairies: 0, blueprints: 0, ...counters });
        expect(progress.items).toEqual(items);
    });

    it('refuses a save the game never holds, as the read is wrong', () => {
        expect(() => fileFlags(saveOf([], { sectors: [0, 0, 2, 3] }))).toThrow(/not an order of the 4 files/);
        expect(() => fileFlags(saveOf([], { sectors: [0, 1, 2] }))).toThrow(/not an order/);
        expect(() => fileFlags(saveOf([], { currentSlot: 4 }))).toThrow(/gEepromCurrentSlot 4/);
        expect(() => fileFlags(saveOf([], { modelCount: 0 }))).toThrow(/gModelCountTotal 0/);
        /* 2376 models make 0x1FC-byte slots, the largest four of which fit the 0x800 buffer; 2377 make 0x204 */
        expect(() => fileFlags(saveOf([], { modelCount: 2376 }))).not.toThrow();
        expect(() => fileFlags(saveOf([], { modelCount: 2377 }))).toThrow(/gModelCountTotal 2377/);
        expect(() => fileFlags(saveOf([], { buffer: new Bytes(new Uint8Array(16)) }))).toThrow(/16 bytes/);
    });
});
