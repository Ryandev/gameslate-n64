import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { ADDRESSES as A, kirby64Source, kirby64State, STATE, type Kirby64Raw } from './source.js';
import { SHARD_SET, shardBit, shardCollectedBy } from './shards.js';
import { console64 } from '../fake-console.js';

const RAW: Kirby64Raw = {
    state: STATE.LEVEL,
    world: 1,
    level: 2,
    lives: 3,
    hp: 6,
    stars: 0,
    percent: 0,
    shards: Array.from({ length: 24 }, () => 0),
    bosses: [0, 0, 0, 0, 0, 0],
    ability: 0,
};

/* the shard array with the given bits set in the given bytes */
const shardsWith = (bits: Record<number, number[]>) =>
    RAW.shards.map((_, i) => (bits[i] ?? []).reduce((byte, bit) => byte | (1 << bit), 0));

/* Rock Star 3 (world 1, level 2) keeps its shards in byte 6 */
const ROCK_STAR_3_SHARD_2 = shardCollectedBy(1, 2, 1);

describe('Kirby 64 shard bits', () => {
    /* TASVideos 7288M replayed in BizHawk: the spawns' save indexes 15, 54 and 64 set these bits on pickup */
    it.each([
        [15, 5, 0],
        [54, 18, 0],
        [64, 21, 1],
        [2, 0, 2],
    ])('takes save index %s in shard stage %s as bit %s', (saveIndex, ordinal, bit) => {
        expect(shardBit(saveIndex, ordinal)).toBe(bit);
    });

    it.each([
        [-1, 0, /is not a bit/],
        [1.5, 0, /is not a bit/],
        [18, 5, /belongs to shard stage 6, not 5/],
        [14, 5, /belongs to shard stage 4, not 5/],
        [0, -1, /belongs to shard stage 0, not -1/],
    ])('refuses save index %s in shard stage %s', (saveIndex, ordinal, message) => {
        expect(() => shardBit(saveIndex, ordinal)).toThrow(message);
    });

    it("names the stage's byte and the shard's bit", () => {
        expect(ROCK_STAR_3_SHARD_2).toEqual({ bit: { set: SHARD_SET, index: 6, mask: 0b010 } });
        expect(shardCollectedBy(5, 2, 2)).toEqual({ bit: { set: SHARD_SET, index: 22, mask: 0b100 } });
    });

    it.each([
        ['its bit set, in its stage', { shards: shardsWith({ 6: [1] }) }, 'met'],
        ['its bit set, from another stage', { world: 0, level: 0, shards: shardsWith({ 6: [1] }) }, 'met'],
        ['its bit set, on the world map', { state: STATE.WORLD_MAP, shards: shardsWith({ 6: [1] }) }, 'met'],
        ['its bit set, after a game over', { state: STATE.GAME_OVER_A, shards: shardsWith({ 6: [1] }) }, 'met'],
        ["the stage's other shards only", { shards: shardsWith({ 6: [0, 2] }) }, 'unmet'],
        ["the same bit of another stage's byte", { shards: shardsWith({ 5: [1], 7: [1] }) }, 'unmet'],
        ['no shards on a loaded file', {}, 'unmet'],
        /* the array isn't the player's file before one is chosen, nor in the boss rush */
        ['the title', { state: 3, shards: shardsWith({ 6: [1] }) }, 'unknown'],
        ['an attract demo', { state: 4, shards: shardsWith({ 6: [1] }) }, 'unknown'],
        ['the file select', { state: STATE.FILE_SELECT, shards: shardsWith({ 6: [1] }) }, 'unknown'],
        ['an options screen', { state: 22, shards: shardsWith({ 6: [1] }) }, 'unknown'],
        ['the boss rush', { state: STATE.BOSS_RUSH, shards: shardsWith({ 6: [1] }) }, 'unknown'],
        ['a state nothing sets', { state: 13, shards: shardsWith({ 6: [1] }) }, 'unknown'],
    ])('reads a shard pin with %s as %s', (_, raw, expected) => {
        expect(evaluate(ROCK_STAR_3_SHARD_2, kirby64State({ ...RAW, ...raw }, 0))).toBe(expected);
    });

    it('streams the 24 bytes from the console as they are', () => {
        const c = console64('NK4E.0');
        c.write(A.gGameState, 4, STATE.LEVEL);
        c.write(A.shards + 6, 1, 0b011);
        c.write(A.shards + 23, 1, 0b100);
        const session = kirby64Source.createSession(c.memory);
        expect(session?.poll()?.flagSets?.[SHARD_SET]).toEqual(shardsWith({ 6: [0, 1], 23: [2] }));
        c.write(A.gGameState, 4, STATE.FILE_SELECT);
        const menu = session?.poll();
        expect(menu?.phase).toBe('menu');
        expect(menu?.flagSets?.[SHARD_SET]).toBeUndefined();
    });
});
