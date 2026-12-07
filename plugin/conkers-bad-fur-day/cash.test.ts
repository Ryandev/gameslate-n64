import fs from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { readRom } from '../rom.js';
import { CONSTANTS as C } from './addresses.js';
import { CASH_TASKS, cashTakenBy } from './cash.js';
import { taskDone } from './chapters.js';
import { readCashRecords, readLevelTasks } from './level-reader.js';
import { readOf } from './model-bytes.js';
import { assetTree, type AssetTree } from './rom-table.js';
import { spawnedRecords } from './task-scripts.js';

describe('when a cash spot is taken (cash.ts)', () => {
    it.each([
        ['one record, one task', C.LEVEL_W1_TRAINING, [5], taskDone(0x09)],
        ['three records of one task', C.LEVEL_W1_DOG_FISH, [17, 18, 19], taskDone(0x4a)],
        ['a record no task brings out', C.LEVEL_W1_VOLCANO_RACE, [16], null],
        ['a record tasks bring out that pay nothing: the barn', C.LEVEL_W1_BARN_INSIDE, [16], null],
        ['the lava race, whose tasks pay nothing', C.LEVEL_W1_VOLCANO_RACE, [15], null],
        ['a spot where one record has no task', C.LEVEL_W1_INSIDE_SAFE, [2, 3], null],
        ['a level with no task-borne cash', C.LEVEL_W2_TANK_FACTORY, [12], null],
        ['the same task in another level: the record index is the level\'s own', C.LEVEL_W1_WINDMILL_EXPLODED, [4], taskDone(0x1e)],
    ])('%s', (_, level, records, expected) => {
        expect(cashTakenBy(level, records)).toEqual(expected);
    });

    it('takes a spot whose records several tasks bring out once all are done', () => {
        const table = new Map([[1, new Map([[3, [0x20, 0x10]], [4, [0x10]]])]]);
        expect(cashTakenBy(1, [3, 4], table)).toEqual({ all: [taskDone(0x10), taskDone(0x20)] });
    });

    it('refuses a spot with no records', () => {
        expect(() => cashTakenBy(C.LEVEL_W1_TRAINING, [])).toThrow(/no records/);
    });
});

/*
 * Against the player's own US ROM, when given: CONKER_ROM=<.z64>. The table in cash.ts is read again
 * from the ROM: each level's cash records (bank 0x0E), the tasks the level loads (gLevelTaskIds,
 * its settings in bank 0x15) and what their scripts bring out (bank 0x14, task-scripts.ts).
 */
const ROM_PATH = process.env.CONKER_ROM;
const LEVEL_COUNT = C.LEVEL_COUNT;
/* the cash records task scripts that pay and set their own bit bring out, of the 56 in the ROM's spawn tables (55 in story levels and the cut nursery's one), on 2026-12-06 */
const TRACKED_RECORDS = 34;
/* the spots whose every record such a task brings out */
const TRACKED_SPOTS = 32;

describe.runIf(ROM_PATH)('a US ROM', () => {
    let tree: AssetTree | null = null;
    beforeAll(() => {
        const bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        tree = assetTree(readOf(readRom({ name: 'conker', size: bytes.length, read: (o, n) => bytes.subarray(o, o + n) }).bytes));
    }, 120_000);

    it('brings out each cash record by the tasks cash.ts lists, never in a DONE entry', () => {
        const t = tree;
        if (!t) throw new Error('no ROM');
        const table = new Map<number, Map<number, number[]>>();
        const inDone: string[] = [];
        const notPaying: string[] = [];
        let records = 0;
        let spots = 0;
        let takenSpots = 0;
        for (let level = 0; level < LEVEL_COUNT; level++) {
            const spawns = t.file(C.ROM_BANK_0E, level);
            const cash = spawns ? readCashRecords(spawns) : [];
            if (cash.length === 0) continue;
            records += cash.length;
            const tasks = readLevelTasks(t, level);
            const spawned = new Map(tasks.map(id => [id, spawnedRecords(t.file(C.ROM_BANK_14, id) ?? new Uint8Array(), level)]));
            const atSpot = new Map<string, number[]>();
            for (const c of cash) atSpot.set(`${c.x},${c.y},${c.z},${c.removed}`, [...(atSpot.get(`${c.x},${c.y},${c.z},${c.removed}`) ?? []), c.index]);
            spots += atSpot.size;
            takenSpots += [...atSpot.values()].filter(indexes => cashTakenBy(level, indexes) !== null).length;
            for (const c of cash) {
                const by = tasks.filter(id => spawned.get(id)?.live.has(c.scriptId));
                /* only when every task that brings it out pays the score and sets its own bit: a done bit tied to the pickup */
                if (by.length > 0 && by.every(id => spawned.get(id)?.paysAndSetsDone)) table.set(level, (table.get(level) ?? new Map()).set(c.index, by));
                else if (by.length > 0) notPaying.push(`${level}:${c.index}`);
                if (tasks.some(id => spawned.get(id)?.done.has(c.scriptId))) inDone.push(`${level}:${c.index}`);
            }
        }
        expect(inDone).toEqual([]);
        /* the barn's wad (tasks 0x40-0x42) and the lava race's (0x82, 0x83): brought out by tasks that don't pay */
        expect(notPaying).toEqual([`${C.LEVEL_W1_BARN_INSIDE}:16`, `${C.LEVEL_W1_VOLCANO_RACE}:15`]);
        expect(table).toEqual(CASH_TASKS);
        expect([records, [...table.values()].reduce((n, m) => n + m.size, 0)]).toEqual([56, TRACKED_RECORDS]);
        /* the pins: 49 spots in the story levels and the cut nursery's one */
        expect([spots, takenSpots]).toEqual([50, TRACKED_SPOTS]);
    });
});
