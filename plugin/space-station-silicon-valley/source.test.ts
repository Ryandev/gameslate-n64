import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { console64 } from '../fake-console.js';
import { ADDRESSES as A, LEVELS_OPEN_BYTES } from './addresses.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './decomp.js';
import { placeName, ssvPack } from './pack.js';
import { cellFingerprint } from './flag-sets.js';
import { readCells, ssvSource, ssvState, type SsvAnimal, type SsvRaw } from './source.js';

/* the replay at frame 62500: Jungle Doldrums, 4750 on the HUD, these 14 levels' bytes on */
const OPEN_AT_62500 = [0, 1, 2, 3, 4, 5, 6, 7, 0x0a, 0x0b, 0x0c, 0x0d, 0x11, 0x12];
const openBytes = (on: readonly number[]) => Array.from({ length: LEVELS_OPEN_BYTES }, (_, i) => (on.includes(i) ? 1 : 0));
const LEVEL: SsvRaw = { level: 0x13, score: 4750, levelsOpen: openBytes(OPEN_AT_62500), loadedLevel: 0x13, ready: 1, current: 0, animals: null, cells: null, progress: Array.from({ length: 31 }, () => 0), suit: 0, visit: null };
/* the replay at frame 15000: Evo in a dog (31) on Smashing Start, facing 0x40 steps (90°) */
const DOG: SsvAnimal = { type: 31, x: 1820.5, z: 2470.25, y: 425, yRotation: 0x40, movementMode: 0, health: 97 };
const RAM: SsvAnimal = { type: 36, x: 900, z: 1200, y: 600, yRotation: 0, movementMode: 0, health: 127 };
const RUNNING: SsvRaw = { ...LEVEL, level: 0x01, loadedLevel: 0x01, current: 1, animals: [RAM, DOG] };

describe('Space Station Silicon Valley', () => {
    it('reads a level: its place, score and the levels open', () => {
        expect(ssvState(LEVEL, 0)).toEqual({
            phase: 'in_stage',
            inventory: [],
            provenance: { source: 'ram', asOf: 0 },
            locationId: 'level-19',
            position: null,
            objectives: {},
            flags: {},
            counters: { score: 4750, levelsOpen: 14, levelsDone: 0, cellsSaved: 0 },
            flagSets: { open: openBytes(OPEN_AT_62500), progress: LEVEL.progress },
        });
    });

    /* the animals aren't read outside a running level: none shown would claim the level is empty */
    it('leaves the animals untracked unless they were read', () => {
        for (const level of [0x24, 0x00]) expect(ssvState({ ...LEVEL, level }, 0)).not.toHaveProperty('npcs');
        expect(ssvState(LEVEL, 0)).not.toHaveProperty('npcs');
        expect(ssvState({ ...LEVEL, loadedLevel: 0x02 }, 0)).not.toHaveProperty('npcs');
        expect(ssvState({ ...LEVEL, ready: 0 }, 0)).not.toHaveProperty('npcs');
    });

    it("places Evo's animal with its heading, and the others as npcs", () => {
        const state = ssvState(RUNNING, 0);
        expect(state.position).toEqual({ x: 1820.5, y: 425, z: 2470.25, headingDeg: 90 });
        expect(state.npcs).toEqual([{ id: 'animal-0', label: 'Springy ram', x: 900, y: 600, z: 1200, headingDeg: 0 }]);
        expect(state.enemies).toBeUndefined();
    });

    it.each([
        [0, 0],
        [0x80, 180],
        [0xc0, 270],
        [0x100, 0],
        [-0x40, 270],
        [0x1a0, 225],
    ])('turns yRotation %s into %s°, a turn every 256 steps', (yRotation, headingDeg) => {
        expect(ssvState({ ...RUNNING, animals: [RAM, { ...DOG, yRotation }] }, 0).position?.headingDeg).toBe(headingDeg);
    });

    it('leaves out the slots the game does not draw, and names a switched-off animal', () => {
        const animals = [RAM, DOG, null, { ...RAM, type: C.EVO_TRANSFER }, { ...RAM, movementMode: C.MOVEMENT_MODE_DELETED }, { ...RAM, type: 52, movementMode: C.MOVEMENT_MODE_DEACTIVATED }];
        expect(ssvState({ ...RUNNING, animals }, 0).npcs?.map(n => [n.id, n.label])).toEqual([
            ['animal-0', 'Springy ram'],
            ['animal-5', 'Armed desert fox (switched off)'],
        ]);
    });

    it("leaves Evo's place and the animals out in Evo's Escape, where the slot stays on the microchip", () => {
        const state = ssvState({ ...RUNNING, level: 0x17, loadedLevel: 0x17 }, 0);
        expect(state.position).toBeNull();
        expect(state).not.toHaveProperty('npcs');
        const next = ssvState({ ...RUNNING, level: 0x16, loadedLevel: 0x16 }, 0);
        expect(next.position).not.toBeNull();
        expect(next.npcs).toHaveLength(1);
    });

    it.each([
        ['an empty slot for Evo', { current: 2, animals: [RAM, DOG, null] }, /slot 2 holds no animal/],
        ['Evo off the terrain grid', { animals: [RAM, { ...DOG, x: -1 }] }, /\(-1, 2470.25\) is off the terrain grid/],
        ['Evo past the grid', { animals: [RAM, { ...DOG, z: 128 * 64 }] }, /off the terrain grid/],
        ['an animal past the grid', { animals: [{ ...RAM, x: 72 * 64 }, DOG] }, /off the terrain grid/],
        ['animals while the level is loading', { loadedLevel: 0x02 }, /not running/],
        ['animals before the level is ready', { ready: 0 }, /not running/],
    ])('refuses %s', (_, change, message) => {
        expect(() => ssvState({ ...RUNNING, ...change }, 0)).toThrow(message);
    });

    it('names an animal type the game has not by its number, for that animal only, Evo in one included', () => {
        const other = ssvState({ ...RUNNING, animals: [{ ...RAM, type: 68 }, DOG] }, 0);
        expect(other.phase).toBe('in_stage');
        expect(other.npcs).toEqual([expect.objectContaining({ id: 'animal-0', label: 'animal #68' })]);
        const evo = ssvState({ ...RUNNING, animals: [RAM, { ...DOG, type: 68 }] }, 0);
        expect(evo.position).not.toBeNull();
        expect(evo.counters).toMatchObject({ energy: 97 });
    });

    it.each([
        ['the intro', 0x24, 'title', 'intro'],
        ['bank select', 0x00, 'menu', 'bank-select'],
    ])('reads %s', (_, level, phase, locationId) => {
        const state = ssvState({ ...LEVEL, level }, 0);
        expect(state).toMatchObject({ phase, locationId });
        expect(state.counters).toEqual({});
    });

    it.each([
        ['a level byte with no level (0x20)', { level: 0x20 }, /level byte 0x20/],
        ['a glitch level (0x21)', { level: 0x21 }, /level byte 0x21/],
        ['the credits, which the replay ended before (0x23 in the leads)', { level: 0x23 }, /level byte 0x23/],
        ['a level-open byte that is not 0 or 1', { levelsOpen: openBytes([]).map((b, i) => (i === 5 ? 2 : b)) }, /byte 5 is 2/],
        ['a short level-open table', { levelsOpen: [1, 1] }, /2 level-open bytes/],
    ])('refuses %s', (_, change, message) => {
        expect(() => ssvState({ ...LEVEL, ...change }, 0)).toThrow(message);
    });

    /* gAnimalState's slots point at an info struct (the type) and an Animal (place and turn) */
    function writeAnimal(c: ReturnType<typeof console64>, slot: number, a: SsvAnimal, at: number) {
        const slotAt = S.gAnimalState + O['struct050.animals'] + slot * SIZES.Animal2;
        c.write(slotAt + O['Animal2.unk0'], 4, at);
        c.write(slotAt + O['Animal2.animal'], 4, at + 0x100);
        c.write(at + O['struct035.animalType'], 2, a.type);
        const pos = at + 0x100 + O['Animal.position'];
        c.write(pos + O['Position.xPos'], 4, a.x * 0x10000);
        c.write(pos + O['Position.zPos'], 4, a.z * 0x10000);
        c.write(pos + O['Position.yPos'], 4, a.y * 0x10000);
        c.write(at + 0x100 + O['Animal.yRotation'], 2, a.yRotation);
        c.write(at + 0x100 + O['Animal.movementMode'], 1, a.movementMode);
        c.write(at + 0x100 + O['Animal.Info.health'], 2, a.health);
    }
    function runningLevel() {
        const c = console64('NSVE.0');
        c.write(A.level, 1, 0x01);
        c.write(S.D_80204280, 2, 0x01);
        c.write(S.D_803F2D50 + O['LevelConfig.ready'], 2, 1);
        c.write(S.gCurrentAnimalIndex, 2, 1);
        c.write(S.gNumAnimalsInLevel, 2, 3);
        c.write(S.D_801E9EB8 + O['Objects.unk0'], 4, 0x80400000);
        writeAnimal(c, 0, RAM, 0x80300000);
        writeAnimal(c, 1, DOG, 0x80310000);
        writeAnimal(c, 2, { ...RAM, type: 52, x: 10, z: 20, y: 30, yRotation: 0x20, movementMode: C.MOVEMENT_MODE_DEACTIVATED }, 0x80320000);
        return c;
    }

    it("polls Evo and the level's animals through gAnimalState", () => {
        expect(ssvSource.createSession(runningLevel().memory)?.poll()).toMatchObject({
            locationId: 'level-01',
            position: { x: 1820.5, y: 425, z: 2470.25, headingDeg: 90 },
            npcs: [
                { id: 'animal-0', label: 'Springy ram', x: 900, y: 600, z: 1200, headingDeg: 0 },
                { id: 'animal-2', label: 'Armed desert fox (switched off)', x: 10, y: 30, z: 20, headingDeg: 45 },
            ],
        });
    });

    it.each([
        ['the level is still loading', S.D_80204280, 0x02],
        ['the level is not ready', S.D_803F2D50 + O['LevelConfig.ready'], 0],
    ])('reads no animals while %s', (_, address, value) => {
        const c = runningLevel();
        c.write(address, 2, value);
        const state = ssvSource.createSession(c.memory)?.poll();
        expect(state?.position).toBeNull();
        expect(state).not.toHaveProperty('npcs');
    });

    it('reads an empty slot as no animal, and refuses a slot pointing outside RAM or a bad count', () => {
        const c = runningLevel();
        c.write(S.gAnimalState + O['struct050.animals'] + 2 * SIZES.Animal2 + O['Animal2.animal'], 4, 0);
        expect(ssvSource.createSession(c.memory)?.poll()?.npcs).toHaveLength(1);
        c.write(S.gAnimalState + O['struct050.animals'] + O['Animal2.animal'], 4, 0x00300000);
        expect(() => ssvSource.createSession(c.memory)?.poll()).toThrow(/points outside RAM/);
        for (const count of [0, 51]) {
            const d = runningLevel();
            d.write(S.gNumAnimalsInLevel, 2, count);
            expect(() => ssvSource.createSession(d.memory)?.poll()).toThrow(`${count} animals in a running level`);
        }
    });

    it.each([
        ['gNumAnimalsInLevel', S.gNumAnimalsInLevel],
        ['the slots', S.gAnimalState + O['struct050.animals']],
        ["an animal's type", 0x80310000 + O['struct035.animalType']],
        ["an animal's place", 0x80310100],
        ["an animal's movement mode", 0x80310100 + O['Animal.movementMode']],
        ["an animal's energy", 0x80310100 + O['Animal.Info.health']],
    ])('polls nothing while %s cannot be read in a running level', (_, address) => {
        const { memory } = runningLevel();
        const partial = { ...memory, read: (at: bigint, n: number) => (at === BigInt(address) ? null : memory.read(at, n)) };
        expect(ssvSource.createSession(partial)?.poll()).toBeNull();
    });

    it('polls NSVE.0 memory at the addresses', () => {
        const c = console64('NSVE.0');
        c.write(A.level, 1, 0x0c);
        c.write(A.score, 4, 2850);
        [0, 1, 2, 3, 4, 5, 6, 7, 0x0a, 0x0b, 0x15].forEach(i => c.write(A.levelsOpen + i, 1, 1));
        expect(ssvSource.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'in_stage',
            locationId: 'level-12',
            counters: { score: 2850, levelsOpen: 11 },
        });
    });

    it('reads the score unsigned, as the HUD counts it', () => {
        const c = console64('NSVE.0');
        c.write(A.level, 1, 0x01);
        c.write(A.score, 4, -1);
        expect(ssvSource.createSession(c.memory)?.poll()?.counters?.score).toBe(0xffffffff);
    });

    it('polls the last level\'s open byte, and not the GameShark code\'s byte past it', () => {
        const c = console64('NSVE.0');
        c.write(A.level, 1, 0x1f);
        c.write(A.levelsOpen + LEVELS_OPEN_BYTES - 1, 1, 1);
        c.write(A.levelsOpen + LEVELS_OPEN_BYTES, 1, 7);
        expect(ssvSource.createSession(c.memory)?.poll()?.counters).toEqual({ score: 0, levelsOpen: 1, levelsDone: 0, cellsSaved: 0 });
    });

    it.each([...Object.entries(A), ['D_80204280', S.D_80204280], ['LevelConfig.ready', S.D_803F2D50 + O['LevelConfig.ready']], ['gCurrentAnimalIndex', S.gCurrentAnimalIndex]])('polls nothing while %s cannot be read', (_, address) => {
        const { memory } = console64('NSVE.0');
        const partial = { ...memory, read: (at: bigint, n: number) => (at === BigInt(address) ? null : memory.read(at, n)) };
        expect(ssvSource.createSession(partial)?.poll()).toBeNull();
    });

    it.each([
        ['in a level', 0x13, 'met'],
        ['not on the intro', 0x24, 'unknown'],
        ['not on bank select', 0x00, 'unknown'],
    ])('offers the level chip %s', (_, level, expected) => {
        const chip = ssvPack.catalogue.chips.find(c => c.id === 'level-help');
        if (!chip?.when) throw new Error('the pack has a level chip');
        expect(evaluate(chip.when, ssvState({ ...LEVEL, level }, 0))).toBe(expected);
    });

    it('refuses a bad level-open table outside a level too', () => {
        const levelsOpen = openBytes([]).map((b, i) => (i === 5 ? 2 : b));
        expect(() => ssvState({ ...LEVEL, level: 0x24, levelsOpen }, 0)).toThrow(/byte 5 is 2/);
    });

    it('names places, and refuses one it does not know', () => {
        expect(placeName('level-01')).toBe('Smashing Start');
        expect(placeName('level-31')).toBe('Big Celebration Parade');
        expect(placeName('bank-select')).toBe('Bank select');
        expect(() => placeName('level-32')).toThrow(/not a Space Station Silicon Valley place/);
    });

    it('describes a level and the menus for the AI', () => {
        expect(ssvPack.describeState?.(ssvState(LEVEL, 0))).toEqual([
            'Jungle Doldrums',
            'score 4750',
            '14 levels open',
            '0 of 31 levels completed',
            '0 of 390 power cells kept in the save',
        ]);
        expect(ssvPack.describeState?.(ssvState({ ...RUNNING, visit: { tasks: 0, powerCells: 3 } }, 0))).toContain('3 of 15 power cells taken on this visit');
        expect(ssvPack.describeState?.(ssvState({ ...LEVEL, level: 0x24 }, 0))).toEqual(['The intro']);
        const state = ssvState(LEVEL, 0);
        expect(() => ssvPack.describeState?.({ ...state, counters: { score: 1 } })).toThrow(/open and completed levels/);
    });

    describe('Space Station Silicon Valley power cells', () => {
        const TABLE = 0x80400000;
        const CELL_DATA = TABLE + C.OBJECT_POWERCELL_2 * SIZES.ObjectData;
        /* gObjects with placement n's slot (MAX_OBJECTS - n) set as asked */
        function objects(slots: ReadonlyArray<{ placement: number; data: number; taken?: boolean; x: number; z: number }>) {
            const c = console64('NSVE.0');
            c.write(S.D_801E9EB8 + O['Objects.unk0'], 4, TABLE);
            for (const s of slots) {
                const at = S.D_801E9EB8 + O['Objects.objects'] + (C.MAX_OBJECTS - s.placement) * SIZES.Entity;
                c.write(at + O['Entity.unk16C'], 4, s.data);
                c.write(at + O['Entity.unk26C'], 1, s.taken ? 1 : 0);
                c.write(at + O['Entity.waypointStartXPos'], 2, s.x);
                c.write(at + O['Entity.waypointStartZPos'], 2, s.z);
            }
            return c;
        }
        const read = (c: ReturnType<typeof console64>) => {
            const cells = readCells(c.memory);
            if (!cells) throw new Error('gObjects reads');
            return cells;
        };

        it("fingerprints each placement's slot while it holds a power cell not yet taken", () => {
            const cells = read(
                objects([
                    { placement: 0, data: CELL_DATA, x: 1000, z: 2000 },
                    { placement: 2, data: CELL_DATA, x: -100, z: 3000 },
                    { placement: 3, data: CELL_DATA, taken: true, x: 50, z: 60 },
                    { placement: 4, data: CELL_DATA - SIZES.ObjectData, x: 50, z: 60 },
                    { placement: C.MAX_OBJECTS, data: CELL_DATA, x: 7, z: 8 },
                ]),
            );
            expect(cells).toHaveLength(C.MAX_OBJECTS + 1);
            expect([cells[0], cells[1], cells[2], cells[3], cells[4], cells[C.MAX_OBJECTS]]).toEqual([
                cellFingerprint(1000, 2000),
                0,
                cellFingerprint(-100, 3000),
                0,
                0,
                cellFingerprint(7, 8),
            ]);
            expect(cells.filter(b => b !== 0)).toHaveLength(3);
        });

        it('fingerprints 1..255, so 0 always means no live cell', () => {
            for (const [x, z] of [[0, 0], [-1, -1], [32767, -32768], [254, 0], [0, 254]]) expect(cellFingerprint(x ?? 0, z ?? 0)).toBeGreaterThanOrEqual(1);
            expect(Math.max(...[...Array(300).keys()].map(z => cellFingerprint(0, z)))).toBe(255);
        });

        it('streams the cells as the level\'s own set, only while the level runs', () => {
            const cells = Array.from({ length: C.MAX_OBJECTS + 1 }, (_, i) => (i === 5 ? 9 : 0));
            expect(ssvState({ ...RUNNING, cells }, 0).flagSets?.['cells-level-01']).toEqual(cells);
            expect(ssvState(LEVEL, 0).flagSets).not.toHaveProperty('cells-level-19');
            expect(() => ssvState({ ...LEVEL, ready: 0, cells }, 0)).toThrow(/not running/);
            expect(() => ssvState({ ...RUNNING, cells: [1, 2] }, 0)).toThrow(/2 object slots, not 170/);
        });

        it('polls the cells from gObjects in a running level', () => {
            const c = runningLevel();
            const at = S.D_801E9EB8 + O['Objects.objects'] + (C.MAX_OBJECTS - 7) * SIZES.Entity;
            c.write(S.D_801E9EB8 + O['Objects.unk0'], 4, TABLE);
            c.write(at + O['Entity.unk16C'], 4, CELL_DATA);
            c.write(at + O['Entity.waypointStartXPos'], 2, 640);
            c.write(at + O['Entity.waypointStartZPos'], 2, 1280);
            expect(ssvSource.createSession(c.memory)?.poll()?.flagSets?.['cells-level-01']?.[7]).toBe(cellFingerprint(640, 1280));
            const { memory } = c;
            const slot = at + O['Entity.unk16C'];
            for (const address of [S.D_801E9EB8 + O['Objects.unk0'], slot, at + O['Entity.unk26C']]) {
                const partial = { ...memory, read: (a: bigint, n: number) => (a === BigInt(address) ? null : memory.read(a, n)) };
                expect(ssvSource.createSession(partial)?.poll()).toBeNull();
            }
        });

        /* a table at 0 or a stale pointer would read every cell as taken, and the map would hide them all */
        it.each([0, 0x00400000, 0x80800000])('refuses an object table at 0x%s, outside RAM', table => {
            const c = objects([{ placement: 0, data: CELL_DATA, x: 1, z: 2 }]);
            c.write(S.D_801E9EB8 + O['Objects.unk0'], 4, table);
            expect(() => readCells(c.memory)).toThrow(/object table points outside RAM/);
        });

        it('reads each slot, not the whole pool', () => {
            const { memory } = objects([{ placement: 0, data: CELL_DATA, x: 1, z: 2 }]);
            const sizes: number[] = [];
            readCells({ ...memory, read: (a, n) => (sizes.push(n), memory.read(a, n)) });
            expect(Math.max(...sizes)).toBeLessThan(0x100);
            expect(sizes.reduce((a, b) => a + b, 0)).toBeLessThan(8 * 1024);
        });

        it('declares every level\'s cell set and the pin categories', () => {
            expect(ssvPack.catalogue.flagSets).toContain('cells-level-01');
            expect(ssvPack.catalogue.flagSets).toHaveLength(2 + 31 * 2);
            expect(ssvPack.catalogue.pinCategories?.map(c => c.id)).toEqual(['power-cells', 'teleporters']);
        });
    });

    describe('Space Station Silicon Valley progress', () => {
        /* the replay at 82500: Snow Joke (11) 0x12, Swamp Of Eternal Stench (20) 0x12, Jungle Jumps (22) 0x22, Walrace 64 (17, a time) 0x52 */
        const progress = Array.from({ length: 31 }, (_, i) => ({ 10: 0x12, 19: 0x12, 21: 0x22, 16: 0x52, 0: 0x03 })[i] ?? 0);

        it('counts levels completed and the cells the save keeps, skipping the bonus levels as the game does', () => {
            expect(ssvState({ ...LEVEL, progress }, 0).counters).toMatchObject({ levelsDone: 5, cellsSaved: 1 + 1 + 2 });
            /* the parade: completed counts, its high nibble isn't cells, and it has no cells this visit */
            const parade = progress.map((b, i) => (i === 30 ? 0xf2 : b));
            const running = ssvState({ ...RUNNING, level: 0x1f, loadedLevel: 0x1f, progress: parade, visit: { tasks: 0, powerCells: 0 } }, 0);
            expect(running.counters).toMatchObject({ levelsDone: 6, cellsSaved: 4 });
            expect(running.counters).not.toHaveProperty('powerCells');
        });

        it('streams the visit: tasks low byte first, and the cells taken on a level that has them', () => {
            const state = ssvState({ ...RUNNING, visit: { tasks: 0b11, powerCells: 4 } }, 0);
            expect(state.flagSets?.['tasks-level-01']).toEqual([3, 0, 0, 0]);
            const twelve = ssvState({ ...RUNNING, level: 0x16, loadedLevel: 0x16, visit: { tasks: 0b111, powerCells: 0 } }, 0);
            expect(twelve.flagSets?.['tasks-level-22']).toEqual([7, 0, 0, 0]);
            expect(state.counters?.powerCells).toBe(4);
            const bonus = ssvState({ ...RUNNING, level: 0x0a, loadedLevel: 0x0a, visit: { tasks: 0, powerCells: 0 } }, 0);
            expect(bonus.counters).not.toHaveProperty('powerCells');
            expect(ssvState(LEVEL, 0).counters).not.toHaveProperty('powerCells');
            expect(ssvState(LEVEL, 0).flagSets).not.toHaveProperty('tasks-level-19');
        });

        it.each([
            ['the visit while the level is not running', { ...LEVEL, ready: 0, visit: { tasks: 0, powerCells: 0 } }, /visit read while/],
            ['a short progress table', { ...LEVEL, progress: [0, 0] }, /2 progress bytes/],
        ])('refuses %s', (_, raw, message) => {
            expect(() => ssvState(raw, 0)).toThrow(message);
        });

        /* HACKED-01, decided 2026-12-17: a hacked save's values are shown as the game holds them (fail-loud.md) */
        it.each([
            ['16 cells in a visit', { ...RUNNING, visit: { tasks: 0, powerCells: 16 } }, { counters: { powerCells: 16 } }],
            ['a negative cell count', { ...RUNNING, visit: { tasks: 0, powerCells: -1 } }, { counters: { powerCells: -1 } }],
            ["a task past Smashing Start's two", { ...RUNNING, visit: { tasks: 0b100, powerCells: 0 } }, { flagSets: { 'tasks-level-01': [4, 0, 0, 0] } }],
            ['a task in a bonus level', { ...RUNNING, level: 0x0a, loadedLevel: 0x0a, visit: { tasks: 1, powerCells: 0 } }, { flagSets: { 'tasks-level-10': [1, 0, 0, 0] } }],
            ['a task bit at 31', { ...RUNNING, visit: { tasks: 0x80000000, powerCells: 0 } }, { flagSets: { 'tasks-level-01': [0, 0, 0, 0x80] } }],
        ])('shows %s as the game holds it', (_, raw, expected) => {
            const state = ssvState(raw, 0);
            expect(state.phase).toBe('in_stage');
            expect(state).toMatchObject(expected);
        });

        it("SSVREF-06: shows the suit pieces that are back, each by its own bit, and not tracked where the save isn't read", () => {
            const grid = ssvPack.catalogue.inventoryLayouts.find(l => l.id === 'suit');
            const slots = grid?.kind === 'slotGrid' ? grid.slots.map(String) : [];
            const label = (id: string) => ssvPack.catalogue.items.find(i => i.id === id)?.label;
            expect(slots.map(label)).toEqual(['Head', 'Torso', 'Arms', 'Legs']);
            const held = (suit: number) => ssvState({ ...LEVEL, suit }, 0).inventory?.map(label);
            /* the region's last zones give torso, head, arms and legs, in that order: bits 0 to 3 */
            expect([0b0000, 0b0001, 0b0010, 0b0100, 0b1000, 0b1111].map(held)).toEqual([[], ['Torso'], ['Head'], ['Arms'], ['Legs'], ['Head', 'Torso', 'Arms', 'Legs']]);
            for (const level of [0x00, 0x24]) expect(ssvState({ ...LEVEL, level, suit: 0b1111 }, 0)).not.toHaveProperty('inventory');
        });

        it('SSVREF-05: a slot tells no region, and the chat is told no piece', () => {
            for (const item of ssvPack.catalogue.items) expect(Object.keys(item).sort()).toEqual(['category', 'id', 'label']);
            expect(ssvPack.describeState?.(ssvState({ ...LEVEL, suit: 0b1111 }, 0))).toEqual(ssvPack.describeState?.(ssvState(LEVEL, 0)));
        });

        it('polls the save, the tasks and the cells this visit', () => {
            const c = runningLevel();
            c.write(S.gPlayerEeprom + O['PlayerEeprom.level'] + 2, 1, 0xf3);
            c.write(S.gTasksCompleted, 4, 0b11);
            c.write(S.gGameState + O['GameState.powercells'], 2, 7);
            /* the last byte before the score, past the species seen */
            c.write(S.gPlayerEeprom + 0x3b, 1, 0b0110);
            const state = ssvSource.createSession(c.memory)?.poll();
            expect(state?.counters).toMatchObject({ levelsDone: 1, cellsSaved: 15, powerCells: 7 });
            expect(state?.inventory).toEqual(['suit-head', 'suit-arms']);
            expect(state?.flagSets?.['tasks-level-01']).toEqual([3, 0, 0, 0]);
            expect(state?.flagSets?.progress?.[2]).toBe(0xf3);
            for (const address of [S.gTasksCompleted, S.gGameState + O['GameState.powercells'], S.gPlayerEeprom + O['PlayerEeprom.level'], S.gPlayerEeprom + O['PlayerEeprom.evoPartsCollected']]) {
                const { memory } = c;
                const partial = { ...memory, read: (at: bigint, n: number) => (at === BigInt(address) ? null : memory.read(at, n)) };
                expect(ssvSource.createSession(partial)?.poll()).toBeNull();
            }
        });
    });

    describe("Space Station Silicon Valley's energy", () => {
        it("reads Evo's animal's energy, of the 127 every species has", () => {
            expect(ssvState(RUNNING, 0).counters?.energy).toBe(97);
            expect(ssvPack.catalogue.counters.find(c => c.id === 'energy')).toMatchObject({ max: 127, role: 'health', format: 'percent' });
            expect(ssvState(LEVEL, 0).counters).not.toHaveProperty('energy');
            expect(ssvState({ ...RUNNING, level: 0x17, loadedLevel: 0x17 }, 0).counters).not.toHaveProperty('energy');
            expect(ssvPack.describeState?.(ssvState(RUNNING, 0))).toContain('energy 76%');
        });

        it.each([128, -1])('shows energy %s (a hacked save) as the game holds it', health => {
            const state = ssvState({ ...RUNNING, animals: [RAM, { ...DOG, health }] }, 0);
            expect(state.phase).toBe('in_stage');
            expect(state.counters?.energy).toBe(health);
        });

        it.each([
            [21, 'unmet'],
            [20, 'met'],
            [1, 'met'],
            [0, 'unmet'],
        ])('offers the energy chip at %s, the game\'s critical line being 20', (health, expected) => {
            const chip = ssvPack.catalogue.chips.find(c => c.id === 'low-energy');
            if (!chip?.when) throw new Error('the pack has an energy chip');
            expect(evaluate(chip.when, ssvState({ ...RUNNING, animals: [RAM, { ...DOG, health }] }, 0))).toBe(expected);
        });

        it("polls the energy from the animal's Info", () => {
            expect(ssvSource.createSession(runningLevel().memory)?.poll()?.counters?.energy).toBe(97);
        });
    });
});
