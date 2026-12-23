import { evaluate, findCounterChecklist, progressCountProblems, type CollectibleEntry } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C } from './addresses.js';
import { BK_CHECKLISTS } from './checklists.js';
import { PLACE_HOLDINGS } from './collectible-places.js';
import { HONEYCOMBS, JIGGIES } from './collectibles.js';
import { UNPINNED } from './given.js';
import { BK_PLACES } from './maps.js';
import { bkPack } from './pack.js';
import { bkState, type BkRaw } from './source.js';

function withBits(size: number, ids: readonly number[]): Uint8Array {
    const bytes = new Uint8Array(size);
    for (const id of ids) bytes[Math.floor((id - 1) / 8)] = (bytes[Math.floor((id - 1) / 8)] ?? 0) | (1 << (id & 7));
    return bytes;
}
function withProgress(indexes: readonly number[]): Uint8Array {
    const bytes = new Uint8Array(0x25);
    for (const i of indexes) bytes[i >>> 3] = (bytes[i >>> 3] ?? 0) | (1 << (i & 7));
    return bytes;
}

/* a save with something of every kind, each kind's ids its own, so a list reading another's bits is seen */
const SAVED: BkRaw = {
    gameMode: C.GAME_MODE_3_NORMAL,
    mapId: C.MAP_2_MM_MUMBOS_MOUNTAIN,
    /* blue and pink Jinjos freed: bits 0 and 3 */
    items: Array.from({ length: 0x2c }, (_, i) => (i === C.ITEM_12_JINJOS ? 0b01001 : 0)),
    noteScores: Array.from({ length: 0xe }, (_, level) => (level === C.LEVEL_2_TREASURE_TROVE_COVE ? 100 : level === C.LEVEL_5_FREEZEEZY_PEAK ? 99 : 0)),
    jiggies: withBits(0xd, [C.JIGGY_02_MM_TICKERS_TOWER, C.JIGGY_1F_BGS_JINGO, C.JIGGY_64_MMM_LOGGO]),
    honeycombs: withBits(3, [C.HONEYCOMB_8_BGS_TANKTUP, C.HONEYCOMB_18_SM_QUARRIES]),
    mumboTokens: withBits(16, [1, 8, 61, 94, C.MUMBOTOKEN_LAST]),
    learnedAbilities: 0,
    progressFlags: withProgress([
        C.FILEPROG_3A_NOTE_DOOR_50_OPEN,
        C.FILEPROG_3F_NOTE_DOOR_640_OPEN,
        C.FILEPROG_5D_MM_PUZZLE_PIECES_PLACED,
        /* one of Treasure Trove Cove's two pieces */
        C.FILEPROG_5E_TTC_PUZZLE_PIECES_PLACED,
        C.FILEPROG_31_MM_OPEN,
        C.FILEPROG_38_RBB_OPEN,
        C.FILEPROG_39_CCW_OPEN,
    ]),
    transformation: C.TRANSFORM_1_BANJO,
    position: { x: 0, y: 0, z: 0 },
    yawDeg: 0,
    actors: [],
};

const getSet = (id: string) => {
    const set = BK_CHECKLISTS.find(s => s.id === id);
    if (!set) throw new Error(`no checklist ${id}`);
    return set;
};
const rowsOf = (id: string): CollectibleEntry[] => getSet(id).entries ?? [];
const label = (e: CollectibleEntry) => `${e.locationName}: ${e.name}`;
const inList = (id: string, raw: BkRaw) => rowsOf(id).filter(e => !e.when || evaluate(e.when, bkState(raw, 0)) === 'met');
const ticked = (id: string, raw: BkRaw) => inList(id, raw).filter(e => e.collectedBy && evaluate(e.collectedBy, bkState(raw, 0)) === 'met');

describe("Banjo-Kazooie's checklists (design rule 12)", () => {
    it.each([
        ['jiggies', 'jiggies', 100, ["Mumbo's Mountain: Ticker's Tower", 'Bubblegloop Swamp: Jinjo', 'Mad Monster Mansion: Loggo']],
        ['honeycombs', 'honeycombs', 24, ['Bubblegloop Swamp: Tanktup', 'Spiral Mountain: Quarries']],
        ['mumbo-tokens', 'mumboTokensFound', 114, ["Mumbo's Mountain: Mumbo token 1", 'Treasure Trove Cove: Mumbo token 8', 'Mad Monster Mansion: Mumbo token 61', 'Click Clock Wood: Mumbo token 94', 'Click Clock Wood: Mumbo token 115']],
        ['note-doors', 'noteDoorsOpen', 12, ["Gruntilda's Lair: Note door 50", "Gruntilda's Lair: Note door 640"]],
        ['puzzles', 'puzzlesDone', 11, ["Gruntilda's Lair: Mumbo's Mountain puzzle"]],
        ['worlds', 'worldsOpen', 9, ["Gruntilda's Lair: Mumbo's Mountain", "Gruntilda's Lair: Rusty Bucket Bay", "Gruntilda's Lair: Click Clock Wood"]],
        ['jinjos-here', 'jinjos', 5, ["Mumbo's Mountain: Blue Jinjo", "Mumbo's Mountain: Pink Jinjo"]],
    ])('%s ticks the rows its counter %s counts, and only those', (id, counter, rows, names) => {
        expect(findCounterChecklist(bkPack.catalogue, counter)?.id).toBe(id);
        expect(inList(id, SAVED)).toHaveLength(rows);
        expect(ticked(id, SAVED).map(label)).toEqual(names);
        expect(bkState(SAVED, 0).counters?.[counter]).toBe(names.length);
    });

    it("ticks a world's notes at 100, not at 99, and heads the list with its rows, not the notes", () => {
        expect(ticked('notes-by-world', SAVED).map(label)).toEqual(['Treasure Trove Cove: All 100 notes']);
        expect(rowsOf('notes-by-world')).toHaveLength(9);
        expect(getSet('notes-by-world').counter).toBeUndefined();
        for (const counter of ['notes', 'levelNotes']) expect(findCounterChecklist(bkPack.catalogue, counter)?.id).toBe('notes-by-world');
    });

    it('opens a list from every count toward a whole', () => {
        expect(progressCountProblems(bkPack.catalogue)).toEqual([]);
        expect(findCounterChecklist(bkPack.catalogue, 'puzzle_ccw')?.id).toBe('puzzles');
        expect(findCounterChecklist(bkPack.catalogue, 'jinjo_green')?.id).toBe('jinjos-here');
    });

    it('leaves every row not tracked before a file is chosen', () => {
        const state = bkState({ ...SAVED, mapId: C.MAP_91_FILE_SELECT }, 0);
        const rows = BK_CHECKLISTS.flatMap(s => s.entries ?? []);
        expect(rows.length).toBeGreaterThan(300);
        expect(rows.filter(e => !e.collectedBy || evaluate(e.collectedBy, state) !== 'unknown').map(e => e.id)).toEqual([]);
    });

    it.each([
        ['inside Clanker', C.MAP_22_CC_INSIDE_CLANKER, "Clanker's Cavern"],
        ['in summer', C.MAP_44_CCW_SUMMER, 'Click Clock Wood'],
    ])("lists only the Jinjos of the world Banjo is in: %s", (_, mapId, world) => {
        expect(inList('jinjos-here', { ...SAVED, mapId }).map(e => e.locationName)).toEqual([world, world, world, world, world]);
    });

    it('lists no Jinjos in the lair, which has none', () => {
        expect(inList('jinjos-here', { ...SAVED, mapId: C.MAP_69_GL_MM_LOBBY })).toEqual([]);
    });

    it('puts every jiggy and honeycomb piece in a place or among those with none, never both', () => {
        const placed = (kind: 'jiggies' | 'honeycombs', slug: string) => Object.values(PLACE_HOLDINGS).some(h => h[kind]?.includes(slug) === true);
        const loose = (kind: 'jiggy' | 'honeycomb', id: number) => UNPINNED.some(u => u.kind === kind && u.id === id);
        expect(JIGGIES.filter(j => placed('jiggies', j.slug) === loose('jiggy', j.id)).map(j => j.slug)).toEqual([]);
        expect(HONEYCOMBS.filter(h => placed('honeycombs', h.slug) === loose('honeycomb', h.id)).map(h => h.slug)).toEqual([]);
    });

    /* collectible-places.ts against the save's own tables, for a machine without the ROM (map.test.ts checks every id) */
    it("puts each jiggy and honeycomb piece in its own world, and each world's tokens in one run of ids", () => {
        const levelOf = (slug: string) => BK_PLACES.find(p => p.slug === slug)?.level;
        const placed = Object.entries(PLACE_HOLDINGS);
        const astray = [
            ...JIGGIES.flatMap(j => placed.filter(([slug, h]) => h.jiggies?.includes(j.slug) && levelOf(slug) !== j.level).map(() => j.slug)),
            ...HONEYCOMBS.flatMap(c => placed.filter(([slug, h]) => h.honeycombs?.includes(c.slug) && levelOf(slug) !== c.level).map(() => c.slug)),
        ];
        expect(astray).toEqual([]);
        const worlds: string[] = [];
        for (const row of [...rowsOf('mumbo-tokens')]) if (row.locationName && worlds.at(-1) !== row.locationName) worlds.push(row.locationName);
        expect(worlds.length).toBeGreaterThan(5);
        expect(new Set(worlds).size).toBe(worlds.length);
        const firstOf = (world: string) => rowsOf('mumbo-tokens').find(e => e.locationName === world)?.id;
        expect([firstOf("Mumbo's Mountain"), firstOf('Treasure Trove Cove'), firstOf("Clanker's Cavern"), firstOf('Click Clock Wood')]).toEqual(['token_1', 'token_6', 'token_16', 'token_91']);
    });

    it.each([
        ['jiggies', 'jiggy_mm-ruins', "Mumbo's Mountain. The Map pins it there, with Jiggies shown."],
        ['jiggies', 'jiggy_fp-presents', "Boggy's Igloo. It appears once Boggy's children have their presents. The Map pins it there, with Jiggies shown."],
        ['jiggies', 'jiggy_ccw-house', 'Click Clock Wood (Summer) or Click Clock Wood (Autumn). The Map pins it there, with Jiggies shown.'],
        ['jiggies', 'jiggy_mm-huts', 'In the sixth hut smashed.'],
        ['honeycombs', 'honeycomb_mmm-floorboard', 'Honeycomb Room. The Map pins it there, with Empty honeycomb pieces shown.'],
        ['mumbo-tokens', 'token_61', 'Cellar or Inside Loggo. The Map pins it there, with Mumbo tokens shown.'],
        ['jinjos-here', 'jinjo_mm_green', 'It comes out of a smashed hut.'],
        ['jinjos-here', 'jinjo_cc_pink', 'Inside Clanker. The Map pins it there.'],
    ])('says where: %s %s', (set, id, where) => {
        expect(rowsOf(set).find(e => e.id === id)?.where).toBe(where);
    });

    it("says what a door, a puzzle and a world take", () => {
        const needs = (set: string, id: string) => rowsOf(set).find(e => e.id === id)?.needs;
        expect(needs('note-doors', 'note_door_640')).toEqual([["640 notes, each world's best added up"]]);
        expect(needs('puzzles', 'puzzle_mm')).toEqual([['1 jiggy placed']]);
        expect(needs('worlds', 'world_open_rbb')).toEqual([['Its puzzle finished: 12 jiggies']]);
        const silent = BK_CHECKLISTS.flatMap(s => s.entries ?? []).filter(e => e.where === undefined && e.needs === undefined);
        expect(silent).toEqual([]);
    });
});
