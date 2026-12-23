import fs from 'node:fs';
import { checkCatalogue, evaluate, getActiveChips, type GameState } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { readRom } from '../rom.js';
import { CONSTANTS as C, SIZES, SYMBOLS } from './addresses.js';
import { CHAPTERS, chapterOfLevel, SCENE_COUNT, SEEN_TEXT_BYTES, TASK_BYTES } from './chapters.js';
import { levelReader, type ConkerLevelData } from './level-reader.js';
import { getLevel, LEVELS } from './levels.js';
import { levelSurfaces } from './map.js';
import { readOf } from './model-bytes.js';
import { groupedDefaults, readGameData } from './objects.js';
import { conkerPack } from './pack.js';
import { assetTree, fileEntries, type AssetTree } from './rom-table.js';

const bitsWith = (...tasks: number[]) => {
    const bits = new Array<number>(TASK_BYTES).fill(0);
    for (const t of tasks) bits[t >> 3] = (bits[t >> 3] ?? 0) | (1 << (t & 7));
    return bits;
};
const stateWith = (bits: number[] | null): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 0 },
    locationId: 'the-windmill',
    position: null,
    inventory: [],
    objectives: {},
    flags: {},
    ...(bits ? { flagSets: { tasks: bits, seenText: new Array<number>(SEEN_TEXT_BYTES).fill(0) } } : {}),
    counters: {},
});
const catalogue = conkerPack.catalogue;
const chapter = (slug: string) => {
    const found = catalogue.missions.find(m => m.id === `chapter-${slug}`);
    if (!found) throw new Error(`no chapter ${slug}`);
    return found;
};

describe('the chapters as missions and reference', () => {
    it('is a valid catalogue: 9 chapters of 62 scenes, every scene task once', () => {
        expect(checkCatalogue(catalogue)).toEqual([]);
        expect([CHAPTERS.length, SCENE_COUNT]).toEqual([9, 62]);
        const tasks = CHAPTERS.flatMap(ch => ch.scenes.map(s => s.task));
        expect(new Set(tasks).size).toBe(tasks.length);
        expect(tasks.every(t => t >= 0 && t < C.TASK_COUNT)).toBe(true);
    });

    it("marks a scene by its task's bit, a chapter done once all its scenes are, and unknown without a slot", () => {
        const windy = chapter('windy');
        const [first, second] = windy.steps ?? [];
        if (!first || !second) throw new Error('no steps');
        expect(first.label).toBe('Reach scene 1');
        expect(evaluate(first.done, stateWith(bitsWith(0x0a)))).toBe('met');
        expect(evaluate(second.done, stateWith(bitsWith(0x0a)))).toBe('unmet');
        expect(evaluate(windy.done, stateWith(bitsWith(0x0a, 0x75)))).toBe('unmet');
        expect(evaluate(windy.done, stateWith(bitsWith(0x0a, 0x75, 0x84, 0x85, 0x78, 0x1c, 0x0b, 0x27)))).toBe('met');
        expect(evaluate(windy.done, stateWith(null))).toBe('unknown');
    });

    it("DESIGN-14: gives a chapter's places on its Where line, its own level first, and steps that only say which scene to reach", () => {
        /* the war's first scene starts back at the windmill: the harbour still leads */
        expect(chapter('war').where).toBe('the harbour, the windmill, outside the molehole, the lab, the canyon, the tank factory, the war boss');
        expect(chapter('windy').where).toBe('the windmill, the poo cabin, the bull paddock');
        for (const ch of CHAPTERS) {
            const m = chapter(ch.slug);
            expect(m.location).toBeUndefined();
            /* every scene's place is on the Where line, so none is lost from the steps */
            for (const s of ch.scenes) expect(m.where?.split(', ')).toContain(getLevel(s.level).name);
            expect(m.steps?.map(s => s.label)).toEqual(ch.scenes.map((_, i) => `Reach scene ${i + 1}`));
        }
    });

    it('reveals a chapter once one of its scenes and one of every chapter before it in the play order is reached, the first always, with its places', () => {
        const entries = catalogue.reference[0]?.entries ?? [];
        expect(entries.map(e => e.id)).toEqual(CHAPTERS.map(ch => `chapter-${ch.slug}`));
        expect(entries[0]?.revealWhen).toBeUndefined();
        const heist = entries.find(e => e.id === 'chapter-heist');
        if (!heist?.revealWhen) throw new Error('no heist reveal');
        /* a scene of each chapter before it (the windmill, the barn, the river, the sewer, the cavemen, the house, the war) */
        const before = [0x0a, 0x2d, 0x45, 0x7a, 0x57, 0xa6, 0xc5];
        expect(evaluate(heist.revealWhen, stateWith(bitsWith(...before, 0xb1)))).toBe('met');
        expect(evaluate(heist.revealWhen, stateWith(bitsWith(0xb1)))).toBe('unmet');
        expect(evaluate(heist.revealWhen, stateWith(bitsWith(...before)))).toBe('unmet');
        /* the windmill's scene missing, far from the heist: the whole chain is asked for, not the last link */
        expect(evaluate(heist.revealWhen, stateWith(bitsWith(...before.slice(1), 0xb1)))).toBe('unmet');
        expect(heist.rows?.map(r => r.label)).toEqual(['Places']);
        expect(entries.every(e => (e.notes?.length ?? 0) > 0)).toBe(true);
    });

    it('puts every story level in one chapter, and no other level', () => {
        const story = LEVELS.filter(l => l.kind === 'play');
        const placed = CHAPTERS.flatMap(ch => ch.levels);
        expect(new Set(placed).size).toBe(placed.length);
        expect(story.filter(l => !chapterOfLevel(l.id)).map(l => l.slug)).toEqual([]);
        expect(placed.every(id => story.some(l => l.id === id))).toBe(true);
    });

    it("offers what's left in the chapters only with the save's progress, and without the cash the HUD may not draw", () => {
        const chips = (counters: Record<string, number>) => getActiveChips(catalogue, { ...stateWith(null), counters }, { location: 'the windmill' }).map(c => c.id);
        expect(chips({ chaptersReached: 2, scenesReached: 3 })).toContain('chapter-left');
        expect(chips({ health: 3, tails: 2 })).not.toContain('chapter-left');
    });

    it('describes the save for the AI with the rest of the state', () => {
        const state = { ...stateWith(null), counters: { health: 3, tails: 2, cash: 400, chaptersReached: 3, scenesReached: 12 } };
        expect(conkerPack.describeState?.(state)).toEqual(['the windmill', '3 chocolate, 2 tails, $400', 'save slot: 3 of 9 chapters, 12 of 62 scenes reached']);
        expect(() => conkerPack.describeState?.({ ...state, counters: { scenesReached: 1 } })).toThrow(/without the other/);
    });
});

/*
 * Against the player's own US ROM, when given: CONKER_ROM=<.z64>. Nothing read from it is
 * committed; the table in chapters.ts is checked against it.
 */
const ROM_PATH = process.env.CONKER_ROM;
/* rom_loadPathTable(…, 3, 8, 0, category): bank 8, entry 0, then the chapter */
const ROM_BANK_08 = 8;
/* a scene entry: a fixup list, then a gameplay value at 0x10 (not read) and the one dependency at 0x12 */
const SCENE_ENTRY_BYTES = 20;
const DEPENDENCY_AT = 0x12;
const MANIFEST_ENTRY_BYTES = 0x14;
const MANIFEST_LEVEL_AT = 8;
/* ResourceDescriptor.packedSpawnPoint, of which script_getTaskSpawnPoint takes the low 12 bits */
const MANIFEST_SPAWN_AT = 10;
const SPAWN_INDEX_MASK = 0xfff;
/* gTaskManifest and gMenuListCategorySizes, in the game data segment (symbol_addrs.us.txt) */
const TASK_MANIFEST = 0x80087430;
const MENU_LIST_CATEGORY_SIZES = 0x800ab804;
/* the stories' cash and pads, on 2026-12-06: a change to the reader or the chapters shows here */
const CASH_PER_CHAPTER = { training: 1, windy: 8, 'bats-tower': 8, barn: 5, sewer: 4, 'uga-buga': 8, spooky: 0, war: 2, heist: 19 };
const CASH_SPOTS = 49;
/* every US cash record is `removed`: a task's script brings each out */
const CASH_REMOVED = 55;
/*
 * The raptor nest's context zone 5 (off when the level loads) stands over the nest's open middle,
 * 224 units from the nearest drawn vertex: whatever Conker stands on there comes with its task.
 */
const OFF_FLOOR = [`uga-buga:${C.LEVEL_W1_RAPTOR_NEST}:context-5`];
const PADS_PER_CHAPTER = { training: 5, windy: 12, 'bats-tower': 14, barn: 9, sewer: 3, 'uga-buga': 11, spooky: 2, war: 10, heist: 0 };

describe.runIf(ROM_PATH)('a US ROM', () => {
    let tree: AssetTree | null = null;
    let data = new Uint8Array();
    let read: (id: number) => ConkerLevelData = () => {
        throw new Error('not read');
    };
    beforeAll(() => {
        const bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        const rom = readRom({ name: 'conker', size: bytes.length, read: (o, n) => bytes.subarray(o, o + n) }).bytes;
        tree = assetTree(readOf(rom));
        data = readGameData(readOf(rom));
        read = levelReader(tree, groupedDefaults(readOf(rom)));
    }, 120_000);

    it("lists the Chapters menu's scenes: each one's task, level and spawn point as the ROM has them", () => {
        if (!tree) throw new Error('no ROM');
        const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
        const inData = (vram: number) => vram - SYMBOLS.gLevelAssetLists;
        CHAPTERS.forEach((ch, category) => {
            const entries = fileEntries(tree?.file(ROM_BANK_08, 0, category) ?? new Uint8Array());
            /* the menu shows gMenuListCategorySizes[category] - 1 scenes: entry 0 is the name */
            expect([ch.slug, v.getInt8(inData(MENU_LIST_CATEGORY_SIZES) + category) - 1]).toEqual([ch.slug, ch.scenes.length]);
            const fromRom = entries.slice(1).map(e => {
                if (!e || e.length !== SCENE_ENTRY_BYTES) throw new Error(`${ch.slug}: a scene entry of ${e?.length} bytes`);
                const ev = new DataView(e.buffer, e.byteOffset, e.byteLength);
                const task = ev.getUint16(DEPENDENCY_AT);
                const entry = inData(TASK_MANIFEST) + task * MANIFEST_ENTRY_BYTES;
                const spawn = v.getUint16(entry + MANIFEST_SPAWN_AT) & SPAWN_INDEX_MASK;
                const level = v.getUint16(entry + MANIFEST_LEVEL_AT);
                /* player_getSpawnPoint takes an index past the level's points as 0: the US ROM has none */
                const points = tree?.file(C.ROM_BANK_0C, level, 6)?.length ?? 0;
                expect([ch.slug, task, spawn < points / SIZES.SpawnPoint]).toEqual([ch.slug, task, true]);
                return { task, level, spawn };
            });
            expect([ch.slug, fromRom]).toEqual([ch.slug, ch.scenes]);
        });
    });

    it("titles no chapter with the menu's own name (entry 0, game text)", () => {
        const plain = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, '');
        CHAPTERS.forEach((ch, category) => {
            const name = fileEntries(tree?.file(ROM_BANK_08, 0, category) ?? new Uint8Array())[0];
            if (!name) throw new Error(`${ch.slug}: no name entry`);
            const end = name.indexOf(0);
            const menu = new TextDecoder('latin1').decode(name.subarray(0, end < 0 ? name.length : end));
            expect([ch.slug, menu.length > 0, plain(ch.title) === plain(menu)]).toEqual([ch.slug, true, false]);
        });
    });

    /*
     * The census: every cash and context pad pin lies over a floor the map draws, and the counts
     * per chapter are pinned. Per spot for cash: a task brings several records out at one spot.
     */
    it('pins the cash and context pads of every story level over a drawn floor', () => {
        if (!tree) throw new Error('no ROM');
        const cash: Record<string, number> = {};
        const pads: Record<string, number> = {};
        let spots = 0;
        let removed = 0;
        const offFloor: string[] = [];
        for (const ch of CHAPTERS) {
            cash[ch.slug] = 0;
            pads[ch.slug] = 0;
            for (const id of ch.levels) {
                const lvl = read(id);
                const floors = levelSurfaces(lvl.triangles, lvl.water, lvl.objects).filter(s => s.kind !== 'wall' && s.kind !== 'ceiling');
                const over = (p: { x: number; z: number }) => floors.some(({ corners: [a, b, c] }) => inPlan(p, a, b, c));
                for (const c of lvl.cash) if (!over(c)) offFloor.push(`${ch.slug}:${id}:cash-${c.index}`);
                for (const p of lvl.contextPads) if (!over(p)) offFloor.push(`${ch.slug}:${id}:context-${p.index}`);
                cash[ch.slug] = (cash[ch.slug] ?? 0) + lvl.cash.length;
                pads[ch.slug] = (pads[ch.slug] ?? 0) + lvl.contextPads.length;
                spots += new Set(lvl.cash.map(c => `${c.x},${c.y},${c.z},${c.removed}`)).size;
                removed += lvl.cash.filter(c => c.removed).length;
            }
        }
        expect(offFloor).toEqual(OFF_FLOOR);
        expect(cash).toEqual(CASH_PER_CHAPTER);
        expect(pads).toEqual(PADS_PER_CHAPTER);
        expect(spots).toBe(CASH_SPOTS);
        expect(removed).toBe(CASH_REMOVED);
    });
});

/** whether a point lies over a triangle in plan (x/z) */
function inPlan(p: { x: number; z: number }, a: readonly number[], b: readonly number[], c: readonly number[]): boolean {
    const [ax, , az] = a;
    const [bx, , bz] = b;
    const [cx, , cz] = c;
    if (ax === undefined || az === undefined || bx === undefined || bz === undefined || cx === undefined || cz === undefined) return false;
    const d = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (d === 0) return false;
    const u = ((p.x - ax) * (cz - az) - (cx - ax) * (p.z - az)) / d;
    const w = ((bx - ax) * (p.z - az) - (p.x - ax) * (bz - az)) / d;
    return u >= 0 && w >= 0 && u + w <= 1;
}
