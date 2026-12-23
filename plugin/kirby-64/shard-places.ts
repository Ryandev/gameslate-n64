import type { K64ShardSource } from './given-shards.js';

/*
 * Which room of its stage each Crystal Shard is in, and what gives it, in save-index order (three
 * a stage, STAGES' order): where a checklist's row says to look (checklists.ts). Room numbers and
 * the kind of giver only, no position (core data-licensing.md,
 * "Decided (the maintainer, 2026-12-06): ids commit, values don't"); map.test.ts checks every one against the rooms read from
 * the player's ROM (K64_ROM).
 */

/** [the room's index in its stage, from 0; what gives the shard, when it isn't standing there] */
export type ShardPlace = readonly [room: number, source?: Exclude<K64ShardSource, 'placed'>];

export const SHARD_PLACES: ReadonlyArray<readonly [ShardPlace, ShardPlace, ShardPlace]> = [
    /* Pop Star */
    [[0], [2], [3, 'miniboss']],
    [[2], [4, 'enemies'], [5, 'miniboss']],
    [[5], [7], [8, 'miniboss']],
    /* Rock Star */
    [[1], [2, 'enemies'], [4]],
    [[1], [2], [5]],
    [[0], [3], [7]],
    [[2], [4, 'adeleine'], [6, 'enemies']],
    /* Aqua Star */
    [[1], [4], [5]],
    [[2], [3], [4]],
    [[2], [5, 'enemies'], [6]],
    [[2], [3], [5]],
    /* Neo Star */
    [[0], [1], [4]],
    [[0], [1], [4]],
    [[0], [3, 'adeleine'], [4]],
    [[2], [4], [6]],
    /* Shiver Star */
    [[2], [3, 'enemies'], [4]],
    [[1], [2], [5, 'enemies']],
    [[1], [3, 'enemies'], [5, 'adeleine']],
    [[1], [4, 'enemies'], [6]],
    /* Ripple Star */
    [[0], [1, 'enemies'], [2]],
    [[1], [3], [4]],
    [[1, 'enemies'], [5], [9, 'enemies']],
];
