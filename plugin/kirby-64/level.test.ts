import { describe, expect, it } from 'vitest';
import { fakeGiverRom, writeOneRoomStage, type FakeEntity } from './fake-rom.js';
import { readK64StageRooms } from './level.js';
import { K64_STAGE_SPECS } from './stages.js';

const spec = (id: string) => {
    const found = K64_STAGE_SPECS.find(s => s.id === id);
    if (!found) throw new Error(`no stage ${id}`);
    return found;
};

/* Neo Star 3 is shard stage 13 (indexes 39-41); made-up row 3 saves 41 */
const ROWS = { 3: { save: 41, along: 50, above: 15 } };

describe("Kirby 64 room extraction of the shards a room's entities give", () => {
    it('adds the shards of enemy-wave rooms and Adeleine to the placed ones, and nothing for other entities', () => {
        const rom = fakeGiverRom(ROWS);
        const entities: FakeEntity[] = [
            { bankId: 3, entityId: 7, action: 0, save: 39, pos: [200, 0, 0] },
            { bankId: 8, entityId: 3, action: 0, pos: [100, 20, 0] },
            { bankId: 7, entityId: 4, action: 1, pos: [300, 40, 0] },
            /* Adeleine in her first room, another helper, an enemy: none gives a shard */
            { bankId: 7, entityId: 4, action: 0, pos: [350, 40, 0] },
            { bankId: 7, entityId: 1, action: 1, pos: [360, 40, 0] },
            { bankId: 0, entityId: 2, action: 0, pos: [380, 0, 0] },
        ];
        writeOneRoomStage(rom, 3, 2, entities);
        const rooms = readK64StageRooms(rom, spec('neo-star-3'));
        expect(rooms).toHaveLength(1);
        expect(rooms[0]?.shards).toEqual([
            { saveIndex: 39, source: 'placed', nodeIndex: 0, pos: [200, 0, 0], pathOffset: 0 },
            { saveIndex: 41, source: 'enemies', nodeIndex: 0, pos: [100, 35, 0], pathOffset: 50 },
            { saveIndex: 40, source: 'adeleine', nodeIndex: 0, pos: [300, 40, 0], pathOffset: 0 },
        ]);
    });

    it('refuses shard givers in a stage that holds no shards', () => {
        const rom = fakeGiverRom(ROWS);
        writeOneRoomStage(rom, 3, 4, [{ bankId: 8, entityId: 3, action: 0, pos: [100, 20, 0] }]);
        expect(() => readK64StageRooms(rom, spec('neo-star-boss'))).toThrow(/neo-star-boss is not a shard stage but has shard givers/);
    });

    it("lets a boss stage keep helpers that give no shard (Dark Star's)", () => {
        const rom = fakeGiverRom(ROWS);
        writeOneRoomStage(rom, 3, 4, [{ bankId: 7, entityId: 9, action: 0, pos: [100, 20, 0] }]);
        expect(readK64StageRooms(rom, spec('neo-star-boss'))[0]?.shards).toEqual([]);
    });
});
