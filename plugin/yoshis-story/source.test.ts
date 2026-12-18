import { describe, expect, it } from 'vitest';
import { ACTOR, ACTOR_KILLED, AREA_SLOT, ENTRY_OUT, ROM_TABLES, SCENES, SUB_POOLS, YS } from './addresses.js';
import { goneSet } from './courses.js';
import { levelId, ysSource, ysState, type YsRaw } from './source.js';
import { ysPack } from './pack.js';
import { console64 } from '../fake-console.js';

/* 1-1 with ten fruit eaten (apple, then melons), as a BizHawk snapshot at frame 4000 read */
const RAW: YsRaw = {
    scene: SCENES.LEVEL,
    page: 0,
    level: 0,
    clearedLevels: 0,
    fruitCount: 10,
    melons: 9,
    score: 165,
    currentYoshi: 0,
    petals: 8,
};

describe("Yoshi's Story", () => {
    it.each([
        ['a level', RAW, { phase: 'in_stage', locationId: 'p1-1' }],
        ['the level-clear tally', { ...RAW, scene: SCENES.LEVEL_CLEAR, fruitCount: 30 }, { phase: 'cutscene', flags: { allFruit: true } }],
        ['the storybook menus', { ...RAW, scene: SCENES.STORYBOOK }, { phase: 'menu', locationId: 'storybook', flags: {} }],
        ['Yoshi select', { ...RAW, scene: SCENES.YOSHI_SELECT }, { phase: 'menu', locationId: 'storybook' }],
        /* snapshots: 3-2 reads page 2, level 1 (stage id 10) */
        ['page 3, level 2', { ...RAW, page: 2, level: 1 }, { locationId: 'p3-2' }],
    ])('reads %s', (_, raw, expected) => {
        expect(ysState(raw, 0)).toMatchObject(expected);
    });

    it.each([
        ['the storybook menus', { ...RAW, scene: SCENES.STORYBOOK }],
        ['Yoshi select', { ...RAW, scene: SCENES.YOSHI_SELECT }],
    ])("leaves the Yoshi out on %s, outside a level (not tracked, not empty)", (_, raw) => {
        expect(ysState(raw, 0)).not.toHaveProperty('inventory');
    });

    it('lists the Yoshi in a level, and sends a colour past the table (a hacked save) raw, with no Yoshi, keeping the rest', () => {
        expect(ysState(RAW, 0)?.inventory).toHaveLength(1);
        const past = ysState({ ...RAW, currentYoshi: 99 }, 0);
        expect(past).not.toBeNull();
        expect(past?.phase).toBe('in_stage');
        expect(past).not.toHaveProperty('inventory');
        expect(past?.counters).toMatchObject({ yoshiColour: 99, fruit: RAW.fruitCount });
        /* the petals the slot would index are left unread by the poll, below, not here */
    });

    it("gives no state for a scene it hasn't seen", () => {
        expect(ysState({ ...RAW, scene: 3 }, 0)).toBeNull();
    });

    it('counts fruit, melons, petals, score, Yoshi colour, Lucky Fruit, Special Hearts and cleared levels', () => {
        /* 0x11: 1-1 and 2-1 cleared (bits page * 4 + level), as after the movie's second reset */
        const state = ysState({ ...RAW, clearedLevels: 0x11, luckyFruit: 2, specialHearts: 3 }, 0);
        expect(state?.counters).toEqual({
            yoshiColour: 0,
            fruit: 10,
            melons: 9,
            petals: 8,
            score: 165,
            levelsCleared: 2,
            luckyFruit: 2,
            specialHearts: 3,
        });
        expect(state?.inventory).toEqual(['yoshi_green']);
        expect(ysPack.describeState?.(state!)).toEqual([
            'level p1-1 (Green Yoshi)',
            '10 of 30 fruit eaten, 9 melons, 8 petals, score 165, 3/3 special hearts, lucky fruit: Watermelon',
        ]);
        expect(ysState({ ...RAW, scene: SCENES.STORYBOOK, clearedLevels: 0x1 }, 0)?.counters).toEqual({ levelsCleared: 1 });
    });

    it('names levels as the storybook does', () => {
        expect(levelId(0, 0)).toBe('p1-1');
        expect(levelId(5, 3)).toBe('p6-4');
    });

    it("reads the current Yoshi's petals and the fruit list at the game's addresses", () => {
        const c = console64('NYSE.0');
        c.write(YS.scene, 1, SCENES.LEVEL);
        c.write(YS.page, 1, 1);
        c.write(YS.level, 1, 0);
        c.write(YS.fruitCount, 4, 3);
        c.write(YS.melons, 4, 2);
        c.write(YS.score, 4, 18);
        c.write(YS.currentYoshi, 4, 2);
        c.write(YS.petals + 2 * 4, 4, 5);
        c.write(YS.luckyFruit, 4, 1); // Banana
        c.write(YS.specialHearts, 4, 2);
        c.write(YS.clearedLevels, 4, 1);
        expect(ysSource.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'in_stage',
            locationId: 'p2-1',
            inventory: ['yoshi_yellow'],
            counters: { yoshiColour: 2, fruit: 3, melons: 2, petals: 5, score: 18, luckyFruit: 1, specialHearts: 2, levelsCleared: 1 },
        });
    });

    it('tells boot noise by the scene byte, not by the fruit count: an unknown scene reads nothing, the storybook sends no fruit', () => {
        const c = console64('NYSE.0');
        c.write(YS.fruitCount, 4, -559038737);
        expect(ysSource.createSession(c.memory)?.poll()?.counters).toEqual({ levelsCleared: 0 });
        c.write(YS.scene, 1, 0xde);
        expect(ysSource.createSession(c.memory)?.poll()).toBeNull();
    });

    it("declares every counter it emits", () => {
        const ids = new Set(ysPack.catalogue.counters.map(c => c.id));
        for (const id of Object.keys(ysState(RAW, 0)?.counters ?? {})) expect(ids.has(id)).toBe(true);
    });
});

/* review, 2026-12-01: what the reader hasn't seen reads as no state, never as a level */
describe("Yoshi's Story: states it doesn't know", () => {
    it.each([
        /* func_8006E06C runs scenes 8 and 5 through level code, but they weren't seen live */
        ['scene 5', { ...RAW, scene: 5 }],
        ['scene 8', { ...RAW, scene: 8 }],
        ['a scene not seen at all', { ...RAW, scene: 15 }],
        ['a page past the storybook', { ...RAW, page: 6 }],
        ['a level past a page', { ...RAW, level: 4 }],
    ])('gives no state for %s', (_, raw) => {
        expect(ysState(raw, 0)).toBeNull();
    });

    it('counts only the 24 storybook levels as cleared', () => {
        expect(ysState({ ...RAW, clearedLevels: 0x7fffffff }, 0)?.counters).toMatchObject({ levelsCleared: 24 });
    });

    /* HACKED-01, decided 2026-12-17: a hacked save's values are shown as the game holds them (fail-loud.md) */
    it('shows a fruit count past thirty and Special Hearts past three as the game holds them', () => {
        const c = console64('NYSE.0');
        c.write(YS.scene, 1, SCENES.LEVEL);
        c.write(YS.fruitCount, 4, 31);
        c.write(YS.specialHearts, 4, 9);
        const state = ysSource.createSession(c.memory)?.poll();
        expect(state?.phase).toBe('in_stage');
        expect(state?.counters).toMatchObject({ fruit: 31, specialHearts: 9 });
        expect(state?.flags).toMatchObject({ allFruit: true });
    });

    it('polls a Yoshi past the eight raw, without the petals its slot would index, keeping the rest', () => {
        const c = console64('NYSE.0');
        c.write(YS.scene, 1, SCENES.LEVEL);
        c.write(YS.currentYoshi, 4, 8);
        c.write(YS.fruitCount, 4, 4);
        /* the word a ninth slot would be: a read of it would send 7 petals */
        c.write(YS.petals + 8 * 4, 4, 7);
        const state = ysSource.createSession(c.memory)?.poll();
        expect(state?.phase).toBe('in_stage');
        expect(state?.counters).toMatchObject({ yoshiColour: 8, fruit: 4 });
        expect(state?.counters).not.toHaveProperty('petals');
    });
});

/* The active area's placement list in RAM, as func_8006D508 lays out an AreaSlot (addresses.ts) */
describe("Yoshi's Story: placement entries gone this visit", () => {
    const SLOT = 0x80101000;
    const AREA = 43;
    const entryAt = (k: number) => SLOT + AREA_SLOT.entries + k * AREA_SLOT.ENTRY_STRIDE;

    function stage(count: number) {
        const c = console64('NYSE.0');
        c.write(YS.scene, 1, SCENES.LEVEL);
        c.write(YS.currentYoshi, 4, 0);
        c.write(YS.areaSlotPtr, 4, SLOT);
        c.write(SLOT + AREA_SLOT.areaId, 1, AREA);
        c.write(SLOT + AREA_SLOT.gridPtr, 4, SLOT + AREA_SLOT.grid);
        c.write(SLOT + AREA_SLOT.grid, 4, SLOT + AREA_SLOT.count);
        c.write(SLOT + AREA_SLOT.count, 2, count);
        c.write(SLOT + AREA_SLOT.entriesPtr, 4, SLOT + AREA_SLOT.entries);
        /* every entry still waiting in the list: a melon's word, 0x4034 and its instance */
        for (let k = 0; k < count; k++) c.write(entryAt(k), 4, (0x4034 << 16) | k);
        const actorOn = (slot: number, k: number, opts: { poolState?: number; listState?: number } = {}) => {
            const a = YS.actorPool + slot * ACTOR.STRIDE;
            c.write(a + ACTOR.magic, 4, ACTOR.MAGIC_VALUE);
            c.write(a + ACTOR.poolState, 1, opts.poolState ?? 0);
            c.write(a + ACTOR.activeListState, 1, opts.listState ?? 2);
            c.write(a + ACTOR.spawnEntry, 4, entryAt(k));
        };
        const takeOut = (k: number) => c.write(entryAt(k), 4, ENTRY_OUT | 0);
        const poll = () => ysSource.createSession(c.memory)?.poll();
        return { c, actorOn, takeOut, poll };
    }

    it.each([
        ['an entry still in the list', () => undefined, 0],
        ['an entry out on a live actor', (s: ReturnType<typeof stage>) => (s.takeOut(3), s.actorOn(5, 3)), 0],
        /* the actor is spawned and linked before it joins the active list (func_80059FD4) */
        ['an entry out on an actor not yet listed', (s: ReturnType<typeof stage>) => (s.takeOut(3), s.actorOn(5, 3, { listState: 0 })), 0],
        ['an entry out with no actor (eaten)', (s: ReturnType<typeof stage>) => s.takeOut(3), 1 << 3],
        ['an entry out on a killed actor', (s: ReturnType<typeof stage>) => (s.takeOut(3), s.actorOn(5, 3, { listState: ACTOR_KILLED })), 1 << 3],
        ['an entry out on a freed slot', (s: ReturnType<typeof stage>) => (s.takeOut(3), s.actorOn(5, 3, { poolState: 1 })), 1 << 3],
        ['an actor on another entry', (s: ReturnType<typeof stage>) => (s.takeOut(3), s.actorOn(5, 4)), 1 << 3],
        [
            'an entry out on a slot without the actor magic',
            (s: ReturnType<typeof stage>) => (s.takeOut(3), s.actorOn(5, 3), s.c.write(YS.actorPool + 5 * ACTOR.STRIDE + ACTOR.magic, 4, 0)),
            1 << 3,
        ],
    ])('reads %s', (_, arrange, firstByte) => {
        const s = stage(12);
        arrange(s);
        expect(s.poll()?.flagSets).toEqual({ [goneSet(AREA)]: [firstByte, 0] });
    });

    /* a pool at POOL listed in slot `listSlot` of D_800D9800, its `count` elements from POOL + 0x10 */
    const POOL = 0x80200000;
    function subPool(s: Stage, count: number, listSlot = 3, pool = POOL) {
        const first = pool + 0x10;
        s.c.write(SUB_POOLS.list + listSlot * 4, 4, pool);
        s.c.write(pool + SUB_POOLS.count, 4, count);
        s.c.write(pool + SUB_POOLS.first, 4, first);
        const elementAt = (k: number) => first + k * SUB_POOLS.ELEMENT_STRIDE;
        const actorOn = (k: number, entry: number, opts: { inUse?: number; listState?: number; magic?: number } = {}) => {
            const a = elementAt(k) + SUB_POOLS.actor;
            s.c.write(elementAt(k) + SUB_POOLS.inUse, 1, opts.inUse ?? 1);
            s.c.write(a + ACTOR.magic, 4, opts.magic ?? ACTOR.MAGIC_VALUE);
            /* func_80046804 marks a live one 2 here, where D_800C88E0 has 0 */
            s.c.write(a + ACTOR.poolState, 1, 2);
            s.c.write(a + ACTOR.activeListState, 1, opts.listState ?? 0);
            s.c.write(a + ACTOR.spawnEntry, 4, entryAt(entry));
        };
        return { actorOn };
    }

    type Stage = ReturnType<typeof stage>;
    it.each([
        /* a Shy Guy's melon, or one let out of its holder, holds the entry from another pool */
        ['a melon in another pool', (s: Stage) => subPool(s, 30).actorOn(1, 3), 0],
        ['one in the pool listed last', (s: Stage) => subPool(s, 30, SUB_POOLS.MAX_POOLS - 1).actorOn(29, 3), 0],
        ['a freed element', (s: Stage) => subPool(s, 30).actorOn(1, 3, { inUse: 0 }), 1 << 3],
        ['a killed melon', (s: Stage) => subPool(s, 30).actorOn(1, 3, { listState: ACTOR_KILLED }), 1 << 3],
        ['an element without the actor magic', (s: Stage) => subPool(s, 30).actorOn(1, 3, { magic: 0 }), 1 << 3],
        ['an element past the count', (s: Stage) => subPool(s, 30).actorOn(30, 3), 1 << 3],
        ['an empty pool', (s: Stage) => subPool(s, 0), 1 << 3],
        /* the pools before the owner's are read past, empty or holding other entries */
        ['a pool after an empty one', (s: Stage) => (subPool(s, 0, 1, POOL + 0x10000), subPool(s, 30, 5).actorOn(2, 3)), 0],
        [
            'a pool after one with other entries',
            (s: Stage) => (subPool(s, 30, 1, POOL + 0x10000).actorOn(0, 4), subPool(s, 30, 5).actorOn(2, 3)),
            0,
        ],
    ] as const)('reads an entry out held in %s', (_, arrange, firstByte) => {
        const s = stage(12);
        s.takeOut(3);
        arrange(s);
        expect(s.poll()?.flagSets).toEqual({ [goneSet(AREA)]: [firstByte, 0] });
    });

    it.each([
        ['the pool list cannot be read', (s: Stage) => s, SUB_POOLS.list],
        ['a pool header cannot be read', (s: Stage) => subPool(s, 30), POOL],
        ['a pool cannot be read', (s: Stage) => subPool(s, 30), POOL + 0x10],
    ] as const)('streams no list when %s, as an owner there would be missed', (_, arrange, unreadable) => {
        const s = stage(12);
        s.takeOut(3);
        arrange(s);
        const log: string[] = [];
        const memory = {
            ...s.c.memory,
            read: (a: bigint, n: number) => (a === BigInt(unreadable) ? null : s.c.memory.read(a, n)),
            log: (message: string) => log.push(message),
        };
        expect(ysSource.createSession(memory)?.poll()?.flagSets).toBeUndefined();
        expect(log).toEqual([expect.stringContaining(`0x${unreadable.toString(16)}`)]);
    });

    it.each([
        ['a pool pointer outside KSEG0', (s: Stage) => s.c.write(SUB_POOLS.list, 4, POOL & 0x1fffffff), 'pool 0 points outside RAM (0x200000)'],
        ['a count past MAX_ELEMENTS', (s: Stage) => subPool(s, SUB_POOLS.MAX_ELEMENTS + 1), 'counts 255 elements'],
        [
            'a first element outside KSEG0',
            (s: Stage) => (subPool(s, 30), s.c.write(POOL + SUB_POOLS.first, 4, 0x10)),
            "pool 3's elements point outside RAM (0x10)",
        ],
    ] as const)('streams no list for %s, and logs why', (_, arrange, why) => {
        const s = stage(12);
        s.takeOut(3);
        arrange(s);
        const log: string[] = [];
        expect(ysSource.createSession({ ...s.c.memory, log: (m: string) => log.push(m) })?.poll()?.flagSets).toBeUndefined();
        expect(log).toEqual([expect.stringContaining(why)]);
    });

    /* the game runs on while the reader reads: a change lands just before or just after the pool read */
    function pollRacing(s: ReturnType<typeof stage>, change: () => void, when: 'before' | 'after', at: number = YS.actorPool) {
        const memory = {
            ...s.c.memory,
            read: (address: bigint, n: number) => {
                const pool = address === BigInt(at);
                if (pool && when === 'before') change();
                const bytes = s.c.memory.read(address, n);
                if (pool && when === 'after') change();
                return bytes;
            },
        };
        return ysSource.createSession(memory)?.poll()?.flagSets;
    }

    it.each([
        /* func_80059FD4: spawn and link the actor, then write -1 over its entry */
        ['a melon spawning', () => undefined, (s: Stage) => (s.actorOn(5, 3), s.takeOut(3)), 'after'],
        /* func_80048CC0, then the kill: the word goes back first */
        [
            'a melon leaving the screen',
            (s: Stage) => (s.takeOut(3), s.actorOn(5, 3)),
            (s: Stage) => (s.c.write(entryAt(3), 4, (0x4034 << 16) | 3), s.actorOn(5, 3, { listState: ACTOR_KILLED })),
            'before',
        ],
        /* func_80048C00: the melon takes the entry and its holder lets it go, in either pool order */
        ...(['before', 'after'] as const).map(
            when =>
                [
                    `a holder handing its melon the entry (${when})`,
                    (s: Stage) => (s.takeOut(3), s.actorOn(5, 3)),
                    (s: Stage) => (subPool(s, 30).actorOn(1, 3), s.c.write(YS.actorPool + 5 * ACTOR.STRIDE + ACTOR.spawnEntry, 4, 0)),
                    when,
                ] as const,
        ),
    ] as const)('reads no melon eaten while the pool read races %s', (_, arrange, change, when) => {
        const s = stage(12);
        arrange(s);
        expect(pollRacing(s, () => change(s), when)).toEqual({ [goneSet(AREA)]: [0, 0] });
    });

    /* the other pools are read before the list's second read, or a melon there leaving the screen reads eaten */
    it('reads no melon eaten while a melon in another pool leaves the screen during its read', () => {
        const s = stage(12);
        s.takeOut(3);
        const melon = subPool(s, 30);
        melon.actorOn(1, 3);
        const leave = () => (s.c.write(entryAt(3), 4, (0x4034 << 16) | 3), melon.actorOn(1, 3, { listState: ACTOR_KILLED }));
        expect(pollRacing(s, leave, 'before', POOL + 0x10)).toEqual({ [goneSet(AREA)]: [0, 0] });
    });

    it('reads a full list of 149 entries', () => {
        const s = stage(AREA_SLOT.MAX_ENTRIES - 1);
        s.takeOut(148);
        const bits = s.poll()?.flagSets?.[goneSet(AREA)];
        expect(bits).toHaveLength(19);
        expect(bits?.[18]).toBe(0x10);
    });

    /* reads of the given guest address fail once the pool has been read, or always */
    function pollFailing(s: ReturnType<typeof stage>, address: number, from: 'start' | 'after pool') {
        let poolRead = from === 'start';
        const memory = {
            ...s.c.memory,
            read: (at: bigint, n: number) => {
                if (at === BigInt(YS.actorPool)) poolRead = true;
                return poolRead && at === BigInt(address) ? null : s.c.memory.read(at, n);
            },
        };
        return ysSource.createSession(memory)?.poll();
    }

    it('streams no list when the second read of it fails', () => {
        const s = stage(12);
        s.takeOut(3);
        expect(pollFailing(s, entryAt(0), 'after pool')?.flagSets).toBeUndefined();
    });

    it('streams no list and no area when the slot pointer cannot be read', () => {
        const s = stage(12);
        s.takeOut(3);
        /* the fallback area byte says 43, but an unreadable pointer is not "no slot" */
        s.c.write(YS.areaFallback, 1, AREA);
        s.actorOn(0, 0);
        s.c.write(YS.actorPool + ACTOR.castId, 2, 0x4001);
        s.c.write(YS.yoshiPtr, 4, YS.actorPool);
        const state = pollFailing(s, YS.areaSlotPtr, 'start');
        expect(state?.flagSets).toBeUndefined();
        expect(state?.position).toBeNull();
        /* and with the pointer readable but empty, the fallback names the area */
        s.c.write(YS.areaSlotPtr, 4, 0);
        expect(s.poll()?.position).toMatchObject({ roomId: AREA });
    });

    it('sets entry k as bit k & 7 of byte k >> 3', () => {
        const s = stage(20);
        s.takeOut(0);
        s.takeOut(9);
        s.takeOut(19);
        expect(s.poll()?.flagSets).toEqual({ [goneSet(AREA)]: [0x01, 0x02, 0x08] });
    });

    it.each([
        ['no active slot', (s: ReturnType<typeof stage>) => s.c.write(YS.areaSlotPtr, 4, 0)],
        [
            /* a physical address: the same bytes, its own pointers consistent, but not a KSEG0 pointer the game makes */
            'a slot pointer outside KSEG0',
            (s: ReturnType<typeof stage>) => {
                const phys = SLOT & 0x1fffffff;
                s.c.write(YS.areaSlotPtr, 4, phys);
                s.c.write(SLOT + AREA_SLOT.gridPtr, 4, phys + AREA_SLOT.grid);
                s.c.write(SLOT + AREA_SLOT.grid, 4, phys + AREA_SLOT.count);
                s.c.write(SLOT + AREA_SLOT.entriesPtr, 4, phys + AREA_SLOT.entries);
            },
        ],
        ['a grid pointer elsewhere', (s: ReturnType<typeof stage>) => s.c.write(SLOT + AREA_SLOT.gridPtr, 4, 0x80300000)],
        ['a cell pointer elsewhere', (s: ReturnType<typeof stage>) => s.c.write(SLOT + AREA_SLOT.grid, 4, 0x80300000)],
        ['an entry pointer elsewhere', (s: ReturnType<typeof stage>) => s.c.write(SLOT + AREA_SLOT.entriesPtr, 4, 0x80300000)],
        ['a list past the 150 entries it holds', (s: ReturnType<typeof stage>) => s.c.write(SLOT + AREA_SLOT.count, 2, AREA_SLOT.MAX_ENTRIES)],
        ['a negative count', (s: ReturnType<typeof stage>) => s.c.write(SLOT + AREA_SLOT.count, 2, -1)],
        ['an area id past the table', (s: ReturnType<typeof stage>) => s.c.write(SLOT + AREA_SLOT.areaId, 1, 177)],
        ['the level-clear tally', (s: ReturnType<typeof stage>) => s.c.write(YS.scene, 1, SCENES.LEVEL_CLEAR)],
        ['the storybook', (s: ReturnType<typeof stage>) => s.c.write(YS.scene, 1, SCENES.STORYBOOK)],
    ])('streams no list for %s', (_, arrange) => {
        const s = stage(12);
        s.takeOut(3);
        arrange(s);
        expect(s.poll()?.flagSets).toBeUndefined();
    });

    it.each([
        ['a level', SCENES.LEVEL, { [goneSet(AREA)]: [0x08] }],
        ['the level-clear tally', SCENES.LEVEL_CLEAR, undefined],
        ['the storybook', SCENES.STORYBOOK, undefined],
    ])('decodes a read list only in %s', (_, scene, expected) => {
        expect(ysState({ ...RAW, scene, gone: { areaId: AREA, bits: [0x08] } }, 0)?.flagSets).toEqual(expected);
    });

    it('declares a flag set for every area', () => {
        const declared = new Set(ysPack.catalogue.flagSets);
        expect(declared.size).toBe(ROM_TABLES.AREA_COUNT);
        for (let a = 0; a < ROM_TABLES.AREA_COUNT; a++) expect(declared.has(goneSet(a))).toBe(true);
    });
});
