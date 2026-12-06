import { Bytes } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CROWN_FLAGS, fileFlagBit, fileFlags, fileSlot, KEY_FLAGS, KONG_FLAGS, levelCounters, modelBit, saveProgress, SLOT_BUFFER_BYTES, slotBytes, type Dk64SaveRaw } from './save.js';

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
const KONG_IDS = ['dk', 'diddy', 'lanky', 'tiny', 'chunky'];
const BANANA_LEVEL_IDS = ['jungle-japes', 'angry-aztec', 'frantic-factory', 'gloomy-galleon', 'fungi-forest', 'crystal-caves', 'creepy-castle', 'dk-isles'];
/* a grid's item ids, level by level and kong by kong, as flagGridIndex orders its flags */
const grid = (prefix: string, levels: readonly string[]) => levels.flatMap(level => KONG_IDS.map(kong => `${prefix}-${level}-${kong}`));
const MEDAL_IDS = grid('medal', [...BANANA_LEVEL_IDS.slice(0, 7), 'hideout-helm']);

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
        /* the grids' rows run level by level, DK Isles' blueprints and Helm's medals last */
        ['all 40 medals and their neighbours', range(0x224, 42), { medals: 40, blueprints: 1, fairies: 1 }, ['blueprint-turned-dk-isles-chunky', ...MEDAL_IDS]],
        ['all 20 fairies and their neighbours', range(0x24c, 22), { fairies: 20, medals: 1, crowns: 1 }, ['medal-hideout-helm-chunky']],
        [
            'all 40 blueprints turned in',
            range(0x1fc, 42),
            { blueprints: 40, medals: 1 },
            ['blueprint-dk-isles-chunky', ...grid('blueprint-turned', BANANA_LEVEL_IDS), 'medal-jungle-japes-dk'],
        ],
        ['a blueprint only picked up (ScriptHawk 0x1D5..0x1FC)', [0x1d5], { blueprints: 0 }, ['blueprint-jungle-japes-dk']],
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

    it("streams the whole slot, flags and model bits, and finds each bit where the game reads it", () => {
        const slot = fileSlot(saveOf([KEY_FLAGS[0]]));
        expect(slot.length).toBe(US_SLOT_BYTES);
        /* sector 3's slot: the key's flag at its byte and bit, and the slot's last byte its own */
        expect(slot.readUInt8(KEY_FLAGS[0] >> 3)).toBe(1 << (KEY_FLAGS[0] & 7));
        const edges = bufferWith(3, []).data;
        edges[4 * US_SLOT_BYTES - 1] = 0xa5;
        edges[4 * US_SLOT_BYTES] = 0x5a;
        const last = fileSlot(saveOf([], { buffer: new Bytes(edges) }));
        expect(last.readUInt8(US_SLOT_BYTES - 1)).toBe(0xa5);
        expect(last.length).toBe(US_SLOT_BYTES);
        expect(fileFlags(saveOf([])).length).toBe(0x64);
        /* flagGet: bit n & 7 of byte n >> 3 */
        expect(fileFlagBit(0x1a)).toEqual({ index: 3, mask: 0x04 });
        expect(fileFlagBit(0x24d)).toEqual({ index: 0x49, mask: 0x20 });
        /* eepromReadBitfield: bit n & 31 of big-endian word n >> 5, so the bytes run backwards in a word */
        expect(modelBit(0x320)).toEqual({ index: 103, mask: 0x01 });
        expect(modelBit(0x328)).toEqual({ index: 102, mask: 0x01 });
        expect(modelBit(0x33f)).toEqual({ index: 100, mask: 0x80 });
        expect(modelBit(0x340)).toEqual({ index: 107, mask: 0x01 });
    });
});

/*
 * The model bits as the game itself sets them, not from modelBit's formula: eepromReadBitfield
 * (104F0_eeprom.c:202) takes word bitOffset >> 5 of sEepromSlotBuffer as a u32 and bit
 * bitOffset & 0x1F of it, and eepromReadChecksumBit offsets the bit by eepromGetSectorOffset's
 * sector × EEPROM_SLOT_BITS (104F0_eeprom.c:351).
 */
function bufferWithModelBits(sector: number, bits: readonly number[]): Bytes {
    const data = new Uint8Array(SLOT_BUFFER_BYTES);
    const words = new DataView(data.buffer);
    for (const n of bits) {
        const at = sector * US_SLOT_BYTES * 8 + n;
        const word = (at >> 5) * 4;
        words.setUint32(word, (words.getUint32(word) | (1 << (at & 0x1f))) >>> 0);
    }
    return new Bytes(data);
}

describe('DK64 model bits, as the game sets them', () => {
    /* the first and last counted model, each byte's edges, a word's edges, and some between */
    const SET = [0x320, 0x327, 0x328, 0x33f, 0x340, 0x35d, 0x400, 0x320 + US_MODELS - 1];

    it.each([0, 3])("finds each bit set in sector %i's slot where modelBit says, and no other", sector => {
        const slot = fileSlot(saveOf([], { sectors: sector === 3 ? [3, 1, 2, 0] : [0, 1, 2, 3], buffer: bufferWithModelBits(sector, SET) }));
        const found = range(0x320, US_MODELS).filter(n => {
            const { index, mask } = modelBit(n);
            return (slot.readUInt8(index) & mask) !== 0;
        });
        expect(found).toEqual(SET);
    });
});

describe('DK64 counts per level and kong', () => {
    /* kong k's count in world w is k * 100 + w, so each counter shows where it was read from */
    const grid = (offset: number) => Array.from({ length: 5 }, (_, k) => Array.from({ length: 14 }, (_, w) => offset + k * 100 + w));
    const counters = levelCounters({ goldenBananas: grid(0), coloredBananas: grid(1000), bananasDelivered: grid(2000) });

    it('gives each kong\'s golden bananas a level, DK Isles (world 7) too, and the level\'s total', () => {
        expect(counters['gb-jungle-japes-dk']).toBe(0);
        expect(counters['gb-angry-aztec-diddy']).toBe(101);
        expect(counters['gb-dk-isles-chunky']).toBe(407);
        expect(counters['gb-frantic-factory']).toBe(2 * 5 + (0 + 100 + 200 + 300 + 400));
        expect(counters).not.toHaveProperty('gb-hideout-helm');
    });

    it('gives each kong\'s coloured bananas, held and fed to Scoff together, for the seven levels only', () => {
        expect(counters['cb-jungle-japes-lanky']).toBe(1200 + 2200);
        expect(counters['cb-creepy-castle-tiny']).toBe(1306 + 2306);
        expect(counters['cb-gloomy-galleon']).toBe(5 * 3006 + 2 * (100 + 200 + 300 + 400));
        expect(counters).not.toHaveProperty('cb-dk-isles');
        expect(Object.keys(counters)).toHaveLength(8 * 6 + 7 * 6);
    });

    it('refuses a table missing a kong or a world', () => {
        expect(() => levelCounters({ goldenBananas: grid(0).slice(0, 4), coloredBananas: grid(0), bananasDelivered: grid(0) })).toThrow(/golden bananas has no kong 4/);
        expect(() => levelCounters({ goldenBananas: grid(0), coloredBananas: grid(0).map(r => r.slice(0, 3)), bananasDelivered: grid(0) })).toThrow(/coloured bananas has no kong 0 world 3/);
    });
});
