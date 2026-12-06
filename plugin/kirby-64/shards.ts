import type { Condition } from '@gameslate/sdk';

/*
 * The file's Crystal Shards: `D_800D6BC8`, u8[24], byte `world * 4 + level`, bit n for a shard.
 * Picking a shard up calls func_800B9CB4 (ovl1 save_file, from the item's pickup routine
 * func_801BE79C_ovl7), which sets bit `saveIndex % 3` of the current stage's byte, here and in the
 * save buffer, and writes the file at once: the bits are live during a visit, not only after the
 * stage ends. func_800B9DF8 tests the same bit when a shard spawns. The live read and the pins
 * share these helpers, so the stream and the conditions number bits the same way.
 */

export const SHARD_SET = 'shards';
/** bytes per world in the array; each world's last level (its boss) holds no shards */
export const SLOTS_PER_WORLD = 4;
export const SHARDS_PER_STAGE = 3;
export const SHARD_BYTES = 24;

export function shardSlot(world: number, level: number): number {
    return world * SLOTS_PER_WORLD + level;
}

/**
 * A shard spawn's bit in its stage's byte, from its `saveToEeprom` (stage ordinal in STAGES * 3 +
 * bit). The game takes only the bit and uses the current stage's byte, so an index that names
 * another stage would read the wrong stage's bit: refuse it.
 */
export function shardBit(saveIndex: number, stageOrdinal: number): number {
    if (!Number.isInteger(saveIndex) || saveIndex < 0) throw new Error(`Kirby 64 Crystal Shard save index ${saveIndex} is not a bit`);
    const owner = Math.floor(saveIndex / SHARDS_PER_STAGE);
    if (owner !== stageOrdinal) {
        throw new Error(`Kirby 64 Crystal Shard save index ${saveIndex} belongs to shard stage ${owner}, not ${stageOrdinal}`);
    }
    return saveIndex % SHARDS_PER_STAGE;
}

export function shardCollectedBy(world: number, level: number, bit: number): Condition {
    return { bit: { set: SHARD_SET, index: shardSlot(world, level), mask: 1 << bit } };
}
