import type { Bytes } from '@gameslate/sdk';

/*
 * The save file's flags, as the pause menu counts them. A file flag n is bit n & 7 of byte n >> 3
 * of the current file's slot in sEepromSlotBuffer (flagGet, 135D30_flags.c); the slot sits in the
 * sector gEepromSectorSlot maps the file to, each EEPROM_SLOT_BITS / 8 bytes long
 * (eepromGetSectionBuffer, 104F0_eeprom.c). Saving swaps sectors (eepromCopySlot), so the sector is
 * looked up every poll. The flag ids are the decomp's own tables, cited at each.
 */

/** What one poll reads of the save. */
export interface Dk64SaveRaw {
    /** gModelCountTotal: sets the slot's size */
    modelCount: number;
    /** gEepromCurrentSlot: the file being played */
    currentSlot: number;
    /** gEepromSectorSlot: the file held in each of the four sectors */
    sectors: readonly number[];
    /** sEepromSlotBuffer, all 0x800 bytes */
    buffer: Bytes;
}

export const SLOT_BUFFER_BYTES = 0x800;
const SECTORS = 4;
/* file flags are bits 0..0x31F: the model bits start at 0x320 (eepromCalculateTotalModelCount) */
const FILE_FLAG_BYTES = 0x320 / 8;

/* gWorldClearedFlags (3C10_map_transition.c): the boss keys, 1 to 8, the pause menu's "keys" */
export const KEY_FLAGS = [0x1a, 0x4a, 0x8a, 0xa8, 0xec, 0x124, 0x13d, 0x17c] as const;
/* sPauseKongTables.unlockFlag[1..4] (ACDC0_pause_menu.c): the kongs freed; Donkey Kong's entry is 0, he is never caged */
export const KONG_FLAGS = { diddy: 0x6, lanky: 0x46, tiny: 0x42, chunky: 0x75 } as const;
/* sPauseCrownFlags (ACDC0_pause_menu.c): the battle crowns */
export const CROWN_FLAGS = [0x261, 0x262, 0x263, 0x264, 0x265, 0x268, 0x269, 0x266, 0x26a, 0x267] as const;
/* hudPauseMenuRefreshTotals' flagCountRange calls: first flag and count */
const MEDALS = { first: 0x225, count: 40 };
const FAIRIES = { first: 0x24d, count: 20 };
/* blueprints turned in at Snide's: menuCalculateBonusDuration adds a second for each */
const BLUEPRINTS = { first: 0x1fd, count: 40 };
/* the pause menu's two single-flag totals; the arcade sets 0x84 (arcade/0_game.c), Jetpac at Cranky's the other */
const NINTENDO_COIN_FLAG = 0x84;
const RAREWARE_COIN_FLAG = 0x17b;

/** The keys, kongs and coins, as pack items and the flag that holds each: one table for both. */
export const SAVE_ITEMS: ReadonlyArray<{ id: string; label: string; short: string; category: string; flag: number }> = [
    ...KEY_FLAGS.map((flag, i) => ({ id: `key-${i + 1}`, label: `Boss Key ${i + 1}`, short: `Key ${i + 1}`, category: 'keys', flag })),
    { id: 'kong-diddy', label: 'Diddy Kong freed', short: 'Diddy', category: 'kongs', flag: KONG_FLAGS.diddy },
    { id: 'kong-lanky', label: 'Lanky Kong freed', short: 'Lanky', category: 'kongs', flag: KONG_FLAGS.lanky },
    { id: 'kong-tiny', label: 'Tiny Kong freed', short: 'Tiny', category: 'kongs', flag: KONG_FLAGS.tiny },
    { id: 'kong-chunky', label: 'Chunky Kong freed', short: 'Chunky', category: 'kongs', flag: KONG_FLAGS.chunky },
    { id: 'nintendo-coin', label: 'Nintendo Coin', short: 'Nintendo', category: 'coins', flag: NINTENDO_COIN_FLAG },
    { id: 'rareware-coin', label: 'Rareware Coin', short: 'Rareware', category: 'coins', flag: RAREWARE_COIN_FLAG },
];

export const SAVE_TOTALS = {
    keys: KEY_FLAGS.length,
    crowns: CROWN_FLAGS.length,
    medals: MEDALS.count,
    fairies: FAIRIES.count,
    blueprints: BLUEPRINTS.count,
} as const;

/** EEPROM_SLOT_BITS / 8 (104F0_eeprom.c). */
export function slotBytes(modelCount: number): number {
    return ((((modelCount + 0x6b7) & ~0x3f) + 0x27) & ~7) / 8;
}

/** The current file's flag bytes; throws where the game's own tables can't hold, as the read is wrong. */
export function fileFlags(save: Dk64SaveRaw): Bytes {
    /* eepromCopySlot swaps two sectors by three XORs: a read landing between them (a few
     * instructions a save) sees a repeat and throws for that one poll */
    const sorted = [...save.sectors].sort((a, b) => a - b);
    if (save.sectors.length !== SECTORS || sorted.some((file, i) => file !== i)) {
        throw new Error(`DK64 gEepromSectorSlot ${save.sectors.join(',')} is not an order of the 4 files`);
    }
    const sector = save.sectors.indexOf(save.currentSlot);
    if (sector < 0) throw new Error(`DK64 gEepromCurrentSlot ${save.currentSlot} is not a file`);
    const size = slotBytes(save.modelCount);
    if (save.modelCount <= 0 || size * SECTORS > SLOT_BUFFER_BYTES) {
        throw new Error(`DK64 gModelCountTotal ${save.modelCount} doesn't fit 4 slots in the save buffer`);
    }
    if (save.buffer.length !== SLOT_BUFFER_BYTES) throw new Error(`DK64 save buffer is ${save.buffer.length} bytes, not ${SLOT_BUFFER_BYTES}`);
    return save.buffer.subarray(sector * size, sector * size + FILE_FLAG_BYTES);
}

function flagSet(flags: Bytes, flag: number): boolean {
    return ((flags.readUInt8(flag >> 3) >> (flag & 7)) & 1) === 1;
}

const countOf = (flags: Bytes, ids: readonly number[]) => ids.filter(id => flagSet(flags, id)).length;
const run = (r: { first: number; count: number }) => Array.from({ length: r.count }, (_, i) => r.first + i);

/** The pause menu's totals and the keys, kongs and coins held, by the pack's ids. */
export function saveProgress(flags: Bytes): { counters: Record<string, number>; items: string[] } {
    return {
        counters: {
            keys: countOf(flags, KEY_FLAGS),
            crowns: countOf(flags, CROWN_FLAGS),
            medals: countOf(flags, run(MEDALS)),
            fairies: countOf(flags, run(FAIRIES)),
            blueprints: countOf(flags, run(BLUEPRINTS)),
        },
        items: SAVE_ITEMS.filter(item => flagSet(flags, item.flag)).map(item => item.id),
    };
}
