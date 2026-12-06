import { describe, expect, it } from 'vitest';
import { givenShards, pointAlongNode, type K64ShardGiver } from './given-shards.js';
import type { Rom } from '../rom.js';
import type { Vec3 } from '../topdown.js';

/*
 * A hand-made ROM holding only what givenShards reads: the ovl18 enemy-wave table, the ovl7
 * miniboss save immediates and the ovl19 Adeleine immediates, at their US offsets. The values
 * are made up, so no row here is the game's.
 */
const WAVES_TABLE = 0x23bf34;
const WAVES_ROW = 28;

function fakeRom(): Rom {
    const bytes = new Uint8Array(0x242000);
    const view = new DataView(bytes.buffer);
    const setRow = (id: number, save: number, along: number, above: number) => {
        const row = WAVES_TABLE + id * WAVES_ROW;
        bytes[row + 0xc] = save;
        view.setFloat32(row + 0x10, along);
        view.setFloat32(row + 0x14, above);
    };
    setRow(0, 0, 0, 0);
    setRow(2, 10, -120, -120);
    view.setUint32(0x164e20, 0x24050002);
    view.setUint32(0x164e54, 0x24050005);
    view.setUint32(0x164e88, 0x24050008);
    view.setUint32(0x240eac, 0x24190013);
    view.setUint32(0x240ed8, 0x24050001);
    view.setUint32(0x240edc, 0x3c063f00); // 0.5
    view.setUint32(0x240de4, 0x3c014270); // 60
    view.setUint32(0x241400, 0x240b0028);
    view.setUint32(0x241b1c, 0x240e0035);
    return { buildId: 'NK4E.0', bytes, view };
}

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
            [{ saveIndex: 10, source: 'enemies', nodeIndex: 2, pos: [220, 60, 0], pathOffset: -120 }]],
        ['an enemy-wave room whose row saves 0 gives none', 0, [giver(8, 0)], []],
        ["a miniboss gives its stage's own index", 1, [giver(1, 1, 0, [180, 120, -180])],
            [{ saveIndex: 5, source: 'miniboss', nodeIndex: 2, pos: [180, 120, -180], pathOffset: 0 }]],
        ['Adeleine (Neo Star 3) gives hers where she stands', 13, [giver(7, 4, 1, [1105, 200, 0])],
            [{ saveIndex: 40, source: 'adeleine', nodeIndex: 2, pos: [1105, 200, 0], pathOffset: 0 }]],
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
        expect(shards).toEqual([{ saveIndex: 19, source: 'adeleine', nodeIndex: 1, pos: [300, 60, 0], pathOffset: 0 }]);
    });

    it.each([
        ['a miniboss in a stage none of its indexes names', () => givenShards(fakeRom(), 4, [giver(1, 0)], NO_KNOTS), /no single save index in 2, 5, 8/],
        ['a ROM too short for the enemy-wave table', () => {
            const bytes = new Uint8Array(0x100);
            return givenShards({ buildId: 'NK4E.0', bytes, view: new DataView(bytes.buffer) }, 3, [giver(8, 2)], NO_KNOTS);
        }, /outside the bounds/],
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
});
