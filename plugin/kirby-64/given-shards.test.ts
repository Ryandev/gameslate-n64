import { describe, expect, it } from 'vitest';
import { fakeGiverRom } from './fake-rom.js';
import { givenShards, pointAlongNode, type K64ShardGiver } from './given-shards.js';
import type { Vec3 } from '../topdown.js';

/* made-up rows: row 2's offsets differ, so swapping the two fields fails */
const fakeRom = () => fakeGiverRom({ 0: { save: 0, along: 0, above: 0 }, 2: { save: 10, along: 33, above: -45 } });

const giver = (bankId: number, entityId: number, action = 0, pos: Vec3 = [220, 180, 0]): K64ShardGiver => ({
    bankId,
    entityId,
    action,
    nodeIndex: 2,
    pos,
});
const NO_KNOTS = new Map<number, Vec3[]>();

describe('Kirby 64 shards given by the game rather than placed', () => {
    it.each([
        ['an enemy-wave room spawns its row\'s shard along the path and above', 3, [giver(8, 2)],
            [{ saveIndex: 10, source: 'enemies', nodeIndex: 2, pos: [220, 135, 0], pathOffset: 33 }]],
        ['an enemy-wave room whose row saves 0 gives none', 0, [giver(8, 0)], []],
        ["a miniboss gives its stage's own index", 1, [giver(1, 1, 0, [180, 120, -180])],
            [{ saveIndex: 5, source: 'miniboss', nodeIndex: 2, pos: [180, 120, -180], pathOffset: 0 }]],
        ['Adeleine (Neo Star 3) gives hers where she stands', 13, [giver(7, 4, 1, [1105, 200, 0])],
            [{ saveIndex: 40, source: 'adeleine', nodeIndex: 2, pos: [1105, 200, 0], pathOffset: 0 }]],
        ['Adeleine (Shiver Star 3) gives hers where she stands', 17, [giver(7, 5, 1, [0, 0, -100])],
            [{ saveIndex: 53, source: 'adeleine', nodeIndex: 2, pos: [0, 0, -100], pathOffset: 0 }]],
        ['Adeleine in her first room (action 0) gives none', 13, [giver(7, 4, 0)], []],
        ['other helpers give none', 13, [giver(7, 1, 1), giver(7, 6, 1)], []],
        ['banks that give no shard are ignored', 3, [giver(0, 2), giver(3, 6)], []],
    ])('%s', (_, ordinal, givers, expected) => {
        expect(givenShards(fakeRom(), ordinal, givers, NO_KNOTS)).toEqual(expected);
    });

    it("places Rock Star 4's Adeleine shard once, at the path node, point along it and height the code names", () => {
        const knots = new Map<number, Vec3[]>([[1, [[240, 300, 0], [280, 300, 0], [360, 300, 0]]]]);
        /* two Adeleines in the room run the same code: one shard */
        const shards = givenShards(fakeRom(), 6, [giver(7, 3, 1, [-260, 100, 0]), giver(7, 3, 1, [220, 100, 0])], knots);
        expect(shards).toEqual([{ saveIndex: 19, source: 'adeleine', nodeIndex: 1, pos: [270, 77, 0], pathOffset: 0 }]);
    });

    it.each([
        ['a miniboss in a stage none of its indexes names', () => givenShards(fakeRom(), 4, [giver(1, 0)], NO_KNOTS), /no single save index in 2, 5, 8/],
        ['a ROM too short for the enemy-wave table', () => {
            const whole = fakeRom();
            const bytes = whole.bytes.slice(0, 0x231b00);
            return givenShards({ buildId: 'NK4E.0', bytes, view: new DataView(bytes.buffer) }, 3, [giver(8, 2)], NO_KNOTS);
        }, /enemy-wave table at ROM 0x23bf34 runs past the ROM's end/],
        ['a ROM whose enemy-wave routine loads another address', () => {
            const rom = fakeRom();
            rom.view.setUint32(0x231afc, 0x25290000);
            return givenShards(rom, 3, [giver(8, 2)], NO_KNOTS);
        }, /routine loads 0x80230000, not the enemy-wave table 0x80229594/],
        ['an enemy-wave entity past the table', () => givenShards(fakeRom(), 3, [giver(8, 21)], NO_KNOTS), /enemy-wave entity 21 has no row/],
        ['two Adeleines that each give where they stand', () => givenShards(fakeRom(), 13, [giver(7, 4, 1), giver(7, 4, 1)], NO_KNOTS), /2 shard-giving Adeleines/],
        ["a fixed node the room doesn't have", () => givenShards(fakeRom(), 6, [giver(7, 3, 1)], NO_KNOTS), /path node 1, which the room lacks/],
        ['a ROM whose instruction differs', () => {
            const rom = fakeRom();
            rom.view.setUint32(0x241400, 0x24040028);
            return givenShards(rom, 13, [giver(7, 4, 1)], NO_KNOTS);
        }, /ROM 0x241400: expected an instruction 0x240bxxxx, found 0x24040028/],
    ])('refuses %s rather than guess', (_, run, message) => {
        expect(run).toThrow(message);
    });

    it.each([
        [0, [240, 9, 0]],
        [0.25, [300, 9, 0]],
        [1, [400, 9, 80]],
    ])('finds the point %s along a bent node by length', (along, expected) => {
        const knots: Vec3[] = [[240, 0, 0], [400, 0, 0], [400, 0, 80]];
        expect(pointAlongNode(knots, along, 9)).toEqual(expected);
    });

    /* these lengths leave a third of an ulp over the last span after subtracting the first two */
    it('reaches the end of a node whose lengths drift in float', () => {
        const s = 3;
        const knots: Vec3[] = [[0, 0, 0], [s * 0.1, 0, s * 0.07], [s * 0.37, 0, s * 0.011], [s * 0.53, 0, s * 0.29]];
        const [x, y, z] = pointAlongNode(knots, 1, 5);
        expect([x, y, z].map(c => Math.round(c * 1e9) / 1e9)).toEqual([1.59, 5, 0.87]);
    });
});
