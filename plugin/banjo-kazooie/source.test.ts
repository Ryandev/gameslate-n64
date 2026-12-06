import { checkCatalogue, evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, SYMBOLS as S } from './addresses.js';
import { HONEYCOMBS, JIGGIES } from './collectibles.js';
import { BK_PLACES, NOTE_LEVELS } from './maps.js';
import { bkPack, placeName } from './pack.js';
import { bkSource, bkState, saveCounters, saveFlags, scoreBit, type BkRaw } from './source.js';
import { console64 } from '../fake-console.js';

const ITEMS = 0x2c;
const NOTE_SLOTS = 0xe;

/* the game's bit for an id (jiggyscore_setCollected): byte (id - 1) / 8, bit id & 7 */
function withBits(size: number, ids: readonly number[]): Uint8Array {
    const bytes = new Uint8Array(size);
    for (const id of ids) bytes[Math.floor((id - 1) / 8)] = (bytes[Math.floor((id - 1) / 8)] ?? 0) | (1 << (id & 7));
    return bytes;
}

const items = (counts: Readonly<Record<number, number>>) => Array.from({ length: ITEMS }, (_, i) => counts[i] ?? 0);

const RAW: BkRaw = {
    gameMode: C.GAME_MODE_3_NORMAL,
    mapId: C.MAP_2_MM_MUMBOS_MOUNTAIN,
    items: items({ [C.ITEM_C_NOTE]: 12, [C.ITEM_D_EGGS]: 40, [C.ITEM_14_HEALTH]: 5, [C.ITEM_15_HEALTH_TOTAL]: 5, [C.ITEM_16_LIFE]: 3 }),
    noteScores: Array.from({ length: NOTE_SLOTS }, () => 0),
    jiggies: new Uint8Array(0xd),
    honeycombs: new Uint8Array(3),
    mumboTokens: new Uint8Array(16),
    learnedAbilities: 0,
    position: { x: 100, y: 20, z: -300 },
    yawDeg: 90,
    actors: [],
};

describe('Banjo-Kazooie places and collectibles', () => {
    it('names 100 jiggies and 24 honeycomb pieces, each once, in a level', () => {
        expect(JIGGIES.map(j => j.id)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
        expect(HONEYCOMBS.map(h => h.id)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
        expect(new Set(BK_PLACES.map(p => p.slug)).size).toBe(BK_PLACES.length);
        expect(new Set(BK_PLACES.map(p => p.mapId)).size).toBe(BK_PLACES.length);
        /* every map the address spec names is a place, so no loaded map throws */
        const mapConstants = Object.entries(C).filter(([k]) => k.startsWith('MAP_')).map(([, v]) => v);
        expect(new Set(BK_PLACES.map(p => p.mapId))).toEqual(new Set(mapConstants));
    });

    it('counts notes in the nine worlds with them', () => {
        expect(NOTE_LEVELS.map(l => l.slug)).toEqual(['mm', 'ttc', 'cc', 'bgs', 'fp', 'gv', 'mmm', 'rbb', 'ccw']);
    });
});

describe('Banjo-Kazooie save', () => {
    it.each([
        [1, 0, 1],
        [7, 0, 7],
        [8, 0, 0],
        [9, 1, 1],
        [100, 12, 4],
    ])('reads id %i from byte %i, bit %i, as the game does', (id, byte, bit) => {
        const bytes = new Uint8Array(13);
        bytes[byte] = 1 << bit;
        expect(scoreBit(bytes, id)).toBe(true);
        expect(scoreBit(new Uint8Array(13), id)).toBe(false);
    });

    it('refuses an id past the score array', () => {
        expect(() => scoreBit(new Uint8Array(3), 25)).toThrow(/score id 25 is past 3 bytes/);
    });

    it('reads jiggies and honeycomb pieces by name, and counts them', () => {
        const raw = { ...RAW, jiggies: withBits(0xd, [C.JIGGY_02_MM_TICKERS_TOWER, C.JIGGY_64_MMM_LOGGO]), honeycombs: withBits(3, [C.HONEYCOMB_18_SM_QUARRIES]) };
        const flags = saveFlags(raw);
        expect(Object.entries(flags).filter(([, v]) => v).map(([k]) => k)).toEqual(['jiggy_mm-tickers-tower', 'jiggy_mmm-loggo', 'honeycomb_sm-quarries']);
        expect(saveCounters(raw)).toMatchObject({ jiggies: 2, honeycombs: 1 });
    });

    it('counts Mumbo tokens found and the best notes per world', () => {
        const noteScores = RAW.noteScores.map((_, level) => (level === C.LEVEL_1_MUMBOS_MOUNTAIN ? 100 : level === C.LEVEL_7_GOBIS_VALLEY ? 37 : 0));
        const counters = saveCounters({ ...RAW, noteScores, mumboTokens: withBits(16, [1, 2, C.MUMBOTOKEN_LAST]) });
        expect(counters).toMatchObject({ mumboTokensFound: 3, notes: 137, notes_mm: 100, notes_gv: 37, notes_ttc: 0 });
    });

    it('leaves out the lair and Spiral Mountain note slots, which hold none', () => {
        const noteScores = RAW.noteScores.map((_, level) => (level === C.LEVEL_6_LAIR || level === C.LEVEL_B_SPIRAL_MOUNTAIN ? 9 : 0));
        expect(saveCounters({ ...RAW, noteScores }).notes).toBe(0);
    });
});

describe('Banjo-Kazooie state', () => {
    it.each([
        ['a world', RAW, { phase: 'in_stage', locationId: 'mm-mumbos-mountain' }],
        ['the pause menu', { ...RAW, gameMode: C.GAME_MODE_4_PAUSED }, { phase: 'paused', locationId: 'mm-mumbos-mountain' }],
        ['a map change', { ...RAW, gameMode: C.GAME_MODE_2_UNKNOWN }, { phase: 'loading', locationId: 'menus', position: null }],
        ['the skip to the title', { ...RAW, gameMode: C.GAME_MODE_1_UNKNOWN }, { phase: 'loading', position: null }],
        ['the title', { ...RAW, mapId: C.MAP_1F_CS_START_RAREWARE }, { phase: 'title', locationId: 'menus', position: null }],
        ['file select', { ...RAW, mapId: C.MAP_91_FILE_SELECT }, { phase: 'menu', locationId: 'menus', position: null }],
        ['the attract demo', { ...RAW, gameMode: C.GAME_MODE_7_ATTRACT_DEMO }, { phase: 'menu', locationId: 'menus', position: null }],
        ['a cutscene map', { ...RAW, mapId: C.MAP_7C_CS_INTRO_BANJOS_HOUSE_1 }, { phase: 'cutscene', locationId: 'cutscene' }],
        ["Bottles' bonus", { ...RAW, gameMode: C.GAME_MODE_8_BOTTLES_BONUS }, { phase: 'cutscene', locationId: 'cutscene' }],
        ['file playback', { ...RAW, gameMode: C.GAME_MODE_6_FILE_PLAYBACK }, { phase: 'menu', locationId: 'menus' }],
        ['mode 5', { ...RAW, gameMode: C.GAME_MODE_5_UNKNOWN }, { phase: 'cutscene', locationId: 'cutscene' }],
        ['the Banjo and Kazooie screen', { ...RAW, gameMode: C.GAME_MODE_9_BANJO_AND_KAZOOIE }, { phase: 'cutscene', locationId: 'cutscene' }],
        ["Stop 'n' Swop's picture", { ...RAW, gameMode: C.GAME_MODE_A_SNS_PICTURE }, { phase: 'cutscene', locationId: 'cutscene' }],
        ['the lair', { ...RAW, mapId: C.MAP_69_GL_MM_LOBBY }, { phase: 'in_stage', locationId: 'gl-mm-lobby' }],
    ])('reads %s', (_, raw, expected) => {
        expect(bkState(raw, 0)).toMatchObject(expected);
    });

    it('shows the actors read only in play, though a raw read outside it holds some', () => {
        const grublin = { marker: 0x80300000, actorId: C.ACTOR_6_GRUBLIN, despawned: false, x: 1, y: 2, z: 3 };
        expect(bkState({ ...RAW, actors: [grublin] }, 0)).toMatchObject({ enemies: [{ label: 'Grublin' }], npcs: [] });
        expect(bkState({ ...RAW, mapId: C.MAP_91_FILE_SELECT, actors: [grublin] }, 0)).not.toHaveProperty('enemies');
        expect(bkState({ ...RAW, actors: null }, 0)).not.toHaveProperty('enemies');
    });

    it("places Banjo with the game's yaw in degrees", () => {
        expect(bkState(RAW, 0).position).toEqual({ x: 100, y: 20, z: -300, headingDeg: 90 });
    });

    it('reads what Banjo carries while playing', () => {
        expect(bkState(RAW, 0).counters).toMatchObject({ levelNotes: 12, eggs: 40, health: 5, healthMax: 5, lives: 3 });
    });

    it('counts the Jinjos found from their colour mask, not the mask itself', () => {
        const raw = { ...RAW, items: items({ [C.ITEM_12_JINJOS]: 0b10110 }) };
        expect(bkState(raw, 0).counters?.jinjos).toBe(3);
        expect(bkState({ ...RAW, items: items({ [C.ITEM_12_JINJOS]: 0x1f }) }, 0).counters?.jinjos).toBe(5);
    });

    it('lists the moves learned', () => {
        const learned = (1 << C.ABILITY_5_CLIMB) | (1 << C.ABILITY_12_WONDERWING) | (1 << C.ABILITY_3_CAMERA_CONTROL) | (1 << C.ABILITY_13_1ST_NOTEDOOR);
        expect(bkState({ ...RAW, learnedAbilities: learned }, 0).inventory).toEqual(['move-climb', 'move-wonderwing']);
    });

    it('keeps the save through a map change and a cutscene, where the file is still chosen', () => {
        const raw = { ...RAW, jiggies: withBits(0xd, [1]), learnedAbilities: 1 << C.ABILITY_5_CLIMB };
        for (const state of [bkState({ ...raw, gameMode: C.GAME_MODE_2_UNKNOWN }, 0), bkState({ ...raw, mapId: C.MAP_7C_CS_INTRO_BANJOS_HOUSE_1 }, 0)]) {
            expect(state.inventory).toEqual(['move-climb']);
            expect(state.counters).toMatchObject({ jiggies: 1 });
            expect(state.counters).not.toHaveProperty('eggs');
        }
    });

    it("leaves the save out on file select and in the demos, which show other files' scores", () => {
        const raw = { ...RAW, jiggies: withBits(0xd, [1]), learnedAbilities: 1 << C.ABILITY_5_CLIMB };
        for (const state of [bkState({ ...raw, mapId: C.MAP_91_FILE_SELECT }, 0), bkState({ ...raw, gameMode: C.GAME_MODE_7_ATTRACT_DEMO }, 0)]) {
            expect(state.flags).toEqual({});
            expect(state.counters).toEqual({});
            expect(state.inventory).toEqual([]);
        }
    });

    it('refuses an unknown game mode or map', () => {
        expect(() => bkState({ ...RAW, gameMode: 11 }, 0)).toThrow(/game mode 11/);
        expect(() => bkState({ ...RAW, mapId: 0x9a }, 0)).toThrow(/map 154 is not a place/);
    });
});

describe('the Banjo-Kazooie pack', () => {
    it('is a valid catalogue whose conditions name known ids', () => {
        expect(checkCatalogue(bkPack.catalogue)).toEqual([]);
    });

    it('has a mission per jiggy, honeycomb piece and world of notes', () => {
        const missions = bkPack.catalogue.missions;
        expect(missions.filter(m => m.id.startsWith('jiggy_'))).toHaveLength(100);
        expect(missions.filter(m => m.id.startsWith('honeycomb_'))).toHaveLength(24);
        const notes = missions.find(m => m.id === 'notes_gv');
        const noteScores = RAW.noteScores.map((_, level) => (level === C.LEVEL_7_GOBIS_VALLEY ? 100 : 0));
        expect(notes && evaluate(notes.done, bkState({ ...RAW, noteScores }, 0))).toBe('met');
        expect(notes && evaluate(notes.done, bkState(RAW, 0))).toBe('unmet');
    });

    it("gives the vitals strip Banjo's health against his current total", () => {
        expect(bkPack.catalogue.counters.find(c => c.id === 'health')).toMatchObject({ role: 'health', max: 'healthMax' });
    });

    it('tells the AI where Banjo is and how the save stands', () => {
        expect(bkPack.describeState?.(bkState({ ...RAW, mapId: C.MAP_C_MM_TICKERS_TOWER, jiggies: withBits(0xd, [1, 2]) }, 0))).toEqual([
            "Ticker's Tower, Mumbo's Mountain",
            '2 of 100 jiggies, 0 of 900 notes',
            '5 of 5 honeycombs of health, 3 lives',
            '12 notes this visit',
        ]);
        expect(bkPack.describeState?.(bkState({ ...RAW, mapId: C.MAP_91_FILE_SELECT }, 0))).toEqual(['the menus']);
        expect(() => placeName('nowhere')).toThrow(/location nowhere is not a place/);
    });

    it.each([
        ['low-health', 'with 2 health', { ...RAW, items: items({ [C.ITEM_14_HEALTH]: 2 }) }, 'met'],
        ['low-health', 'with 5 health', RAW, 'unmet'],
        ['low-health', 'on file select', { ...RAW, mapId: C.MAP_91_FILE_SELECT }, 'unknown'],
        ['jiggy-hint', 'in a world', RAW, 'met'],
        ['jiggy-hint', 'on the title', { ...RAW, mapId: C.MAP_1F_CS_START_RAREWARE }, 'unknown'],
    ])('offers the %s chip %s: %s', (id, _, raw, expected) => {
        const chip = bkPack.catalogue.chips.find(c => c.id === id);
        expect(chip?.when && evaluate(chip.when, bkState(raw, 0))).toBe(expected);
    });
});

describe('Banjo-Kazooie memory', () => {
    it('reads the globals at their addresses', () => {
        const c = console64('NBKE.0');
        c.write(S.sGameState + 4, 4, C.GAME_MODE_4_PAUSED);
        c.write(S.sGsWorldData + 4, 4, C.MAP_12_GV_GOBIS_VALLEY);
        c.write(S.D_80385F30 + C.ITEM_D_EGGS * 4, 4, 77);
        c.write(S.sItemscoreNoteScores + C.LEVEL_7_GOBIS_VALLEY, 1, 64);
        c.write(S.jiggyscore + 12, 1, 1 << 4);
        c.write(S.sHoneycombScore, 1, 1 << 1);
        c.write(S.learnedAbilities, 4, 1 << C.ABILITY_F_DIVE);
        c.write(S.sMumboTokenScore + 1, 1, 1 << 2);
        c.writeFloat(S.sPlayerPosition + 8, -42.5);
        c.writeFloat(S.yaw_deg, 270);
        expect(bkSource.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'paused',
            locationId: 'gv-gobis-valley',
            position: { z: -42.5, headingDeg: 270 },
            inventory: ['move-dive'],
            counters: { eggs: 77, notes_gv: 64, jiggies: 1, honeycombs: 1, mumboTokensFound: 1 },
            flags: { 'jiggy_mmm-loggo': true, 'honeycomb_mm-hill': true },
        });
    });

    it('has no state before the game sets its first mode', () => {
        expect(bkSource.createSession(console64('NBKE.0').memory)?.poll()).toBeNull();
    });
});
