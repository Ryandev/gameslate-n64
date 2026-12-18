import { checkCatalogue, evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, SYMBOLS as S } from './addresses.js';
import { HONEYCOMBS, JIGGIES, MUMBO_TOKEN_SET, scoreBitAt } from './collectibles.js';
import { BK_PLACES, NOTE_LEVELS } from './maps.js';
import { bkPack, placeName } from './pack.js';
import { bkSource, bkState, saveCounters, saveFlags, scoreBit, type BkRaw } from './source.js';
import { PUZZLES } from './progress.js';
import { console64 } from '../fake-console.js';

const ITEMS = 0x2c;
const NOTE_SLOTS = 0xe;

/* the game's bit for an id (jiggyscore_setCollected): byte (id - 1) / 8, bit id & 7 */
function withBits(size: number, ids: readonly number[]): Uint8Array {
    const bytes = new Uint8Array(size);
    for (const id of ids) bytes[Math.floor((id - 1) / 8)] = (bytes[Math.floor((id - 1) / 8)] ?? 0) | (1 << (id & 7));
    return bytes;
}

/* the game's progress bit (bitfieldarray_setBit): byte index / 8, bit index & 7 */
function withProgress(indexes: readonly number[]): Uint8Array {
    const bytes = new Uint8Array(0x25);
    for (const i of indexes) bytes[i >>> 3] = (bytes[i >>> 3] ?? 0) | (1 << (i & 7));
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
    progressFlags: new Uint8Array(0x25),
    transformation: C.TRANSFORM_1_BANJO,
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

describe('Banjo-Kazooie lair progress', () => {
    const opened = (raw: BkRaw) => Object.entries(saveFlags(raw)).filter(([k, v]) => v && !k.startsWith('jiggy_')).map(([k]) => k);

    it.each([
        [C.FILEPROG_3A_NOTE_DOOR_50_OPEN, 'note_door_50'],
        [C.FILEPROG_3B_NOTE_DOOR_180_OPEN, 'note_door_180'],
        [C.FILEPROG_3F_NOTE_DOOR_640_OPEN, 'note_door_640'],
        [C.FILEPROG_45_NOTE_DOOR_882_OPEN, 'note_door_882'],
        [C.FILEPROG_AD_CHEATO_BLUEEGGS_UNLOCKED, 'cheato_code-1'],
        [C.FILEPROG_AE_CHEATO_REDFEATHERS_UNLOCKED, 'cheato_code-2'],
        [C.FILEPROG_AF_CHEATO_GOLDFEATHERS_UNLOCKED, 'cheato_code-3'],
        [C.FILEPROG_BE_CHEATO_BLUEEGGS, 'cheato_entered_code-1'],
        [C.FILEPROG_BF_CHEATO_REDFEATHERS, 'cheato_entered_code-2'],
        [C.FILEPROG_C0_CHEATO_GOLDFEATHERS, 'cheato_entered_code-3'],
        [C.FILEPROG_31_MM_OPEN, 'world_open_mm'],
        [C.FILEPROG_32_TTC_OPEN, 'world_open_ttc'],
        [C.FILEPROG_33_CC_OPEN, 'world_open_cc'],
        [C.FILEPROG_34_BGS_OPEN, 'world_open_bgs'],
        [C.FILEPROG_35_FP_OPEN, 'world_open_fp'],
        [C.FILEPROG_36_GV_OPEN, 'world_open_gv'],
        [C.FILEPROG_37_MMM_OPEN, 'world_open_mmm'],
        [C.FILEPROG_38_RBB_OPEN, 'world_open_rbb'],
        [C.FILEPROG_39_CCW_OPEN, 'world_open_ccw'],
        [C.FILEPROG_E2_DOOR_OF_GRUNTY_OPEN, 'door_of_grunty_open'],
        [C.FILEPROG_1E_LAIR_GRATE_TO_BGS_PUZZLE_OPEN, 'lair_grate-bgs-puzzle'],
        [C.FILEPROG_1F_CC_LOBBY_PIPE_1_RAISED, 'lair_cc-pipe-1'],
        [C.FILEPROG_20_CC_LOBBY_PIPE_2_RAISED, 'lair_cc-pipe-2'],
        [C.FILEPROG_21_CC_LOBBY_PIPE_3_RAISED, 'lair_cc-pipe-3'],
        [C.FILEPROG_23_LAIR_WATER_LEVEL_1, 'lair_water-level-1'],
        [C.FILEPROG_25_LAIR_WATER_LEVEL_2, 'lair_water-level-2'],
        [C.FILEPROG_CD_GRATE_TO_WATER_SWITCH_3_OPEN, 'lair_grate-water-switch-3'],
        [C.FILEPROG_C2_GRATE_TO_RBB_PUZZLE_OPEN, 'lair_grate-rbb-puzzle'],
        [C.FILEPROG_CE_GRATE_TO_MMM_PUZZLE_OPEN, 'lair_grate-mmm-puzzle'],
        [C.FILEPROG_54_CCW_PUZZLE_PODIUM_ACTIVE, 'lair_ccw-podium'],
        [C.FILEPROG_C7_LAIR_JUMP_PAD_ACTIVE, 'lair_shock-jump-pad'],
        [C.FILEPROG_C8_LAIR_BRICKWALL_TO_WADINGBOOTS_BROKEN, 'lair_wall-wading-boots'],
        [C.FILEPROG_C9_LAIR_BRICKWALL_TO_SHOCKJUMP_PAD_BROKEN, 'lair_wall-shock-jump-pad'],
        [C.FILEPROG_CB_LAIR_COBWEB_OVER_FLIGHTPAD_BROKEN, 'lair_cobweb-flight-pad'],
        [C.FILEPROG_CC_LAIR_COBWEB_OVER_GREEN_CAULDRON_BROKEN, 'lair_cobweb-green-cauldron'],
        [C.FILEPROG_CA_COBWEB_BLOCKING_PURPLE_CAULDRON_BROKEN, 'lair_cobweb-wall-cauldron'],
        [C.FILEPROG_C3_ICE_BALL_TO_CHEATO_BROKEN, 'lair_ice-ball-cheato'],
        [C.FILEPROG_A5_LAIR_CRYPT_GATE_OPEN, 'lair_crypt-gate'],
        [C.FILEPROG_9E_CRYPT_COFFIN_LID_OPEN, 'lair_crypt-coffin'],
        [C.FILEPROG_49_PINK_CAULDRON_1_ACTIVE, 'cauldron_pair-1_1'],
        [C.FILEPROG_4A_PINK_CAULDRON_2_ACTIVE, 'cauldron_pair-1_2'],
        [C.FILEPROG_4B_GREEN_CAULDRON_1_ACTIVE, 'cauldron_pair-2_1'],
        [C.FILEPROG_4C_GREEN_CAULDRON_2_ACTIVE, 'cauldron_pair-2_2'],
        [C.FILEPROG_4D_RED_CAULDRON_1_ACTIVE, 'cauldron_pair-3_1'],
        [C.FILEPROG_4E_RED_CAULDRON_2_ACTIVE, 'cauldron_pair-3_2'],
        [C.FILEPROG_51_YELLOW_CAULDRON_1_ACTIVE, 'cauldron_pair-4_1'],
        [C.FILEPROG_52_YELLOW_CAULDRON_2_ACTIVE, 'cauldron_pair-4_2'],
        /* the third water switch's level, which drains; a world's opening cutscene seen; the unused cauldrons */
        [0x27, undefined],
        [0x28, undefined],
        [C.FILEPROG_4F_UNUSED_CAULDRON_1_ACTIVE, undefined],
        [C.FILEPROG_50_UNUSED_CAULDRON_2_ACTIVE, undefined],
    ])('reads progress bit %i as %s, and nothing else', (bit, flag) => {
        expect(opened({ ...RAW, progressFlags: withProgress([bit]) })).toEqual(flag === undefined ? [] : [flag]);
    });

    const getMission = (id: string) => {
        const mission = bkPack.catalogue.missions.find(m => m.id === id);
        if (!mission) throw new Error(`no mission ${id}`);
        return mission;
    };
    const missionStatus = (id: string, bits: readonly number[]) => evaluate(getMission(id).done, bkState({ ...RAW, progressFlags: withProgress(bits) }, 0));
    const ALL_WORLDS = [0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39];

    it.each([
        ['no world', [], 0, 'unmet'],
        ["Mumbo's Mountain's puzzle finished, its entrance not yet open", [C.FILEPROG_5D_MM_PUZZLE_PIECES_PLACED], 0, 'unmet'],
        ['eight worlds', ALL_WORLDS.slice(0, 8), 8, 'unmet'],
        ['eight worlds and the bit after them (a note door)', [...ALL_WORLDS.slice(0, 8), C.FILEPROG_3A_NOTE_DOOR_50_OPEN], 8, 'unmet'],
        ['all nine', ALL_WORLDS, 9, 'met'],
    ])('opens the worlds with %s: %i open, the mission %s', (_, bits, open, status) => {
        expect(saveCounters({ ...RAW, progressFlags: withProgress(bits) }).worldsOpen).toBe(open);
        expect(missionStatus('worlds_open', bits)).toBe(status);
    });

    it.each([
        ['neither cauldron woken', [], 'unmet'],
        ['one cauldron woken', [C.FILEPROG_4B_GREEN_CAULDRON_1_ACTIVE], 'unmet'],
        ['its partner woken', [C.FILEPROG_4C_GREEN_CAULDRON_2_ACTIVE], 'unmet'],
        ['another pair woken', [C.FILEPROG_49_PINK_CAULDRON_1_ACTIVE, C.FILEPROG_4A_PINK_CAULDRON_2_ACTIVE], 'unmet'],
        ['both woken', [C.FILEPROG_4B_GREEN_CAULDRON_1_ACTIVE, C.FILEPROG_4C_GREEN_CAULDRON_2_ACTIVE], 'met'],
    ])('warps by the second pair of cauldrons with %s: %s', (_, bits, status) => {
        expect(missionStatus('cauldrons_pair-2', bits)).toBe(status);
    });

    it.each([
        ['neither given nor entered', [], 'unmet'],
        ['given by Cheato only', [C.FILEPROG_AE_CHEATO_REDFEATHERS_UNLOCKED], 'unmet'],
        ['given and entered', [C.FILEPROG_AE_CHEATO_REDFEATHERS_UNLOCKED, C.FILEPROG_BF_CHEATO_REDFEATHERS], 'met'],
        ["another code's entered", [C.FILEPROG_BE_CHEATO_BLUEEGGS, C.FILEPROG_C0_CHEATO_GOLDFEATHERS], 'unmet'],
        /* the sandcastle takes a code only once Cheato has given it (__maCastle_cheatoCodeUnlocked,
         * castle.c), but the entered bit alone doubles the capacity, so it alone finishes the code */
        ['entered without being given', [C.FILEPROG_BF_CHEATO_REDFEATHERS], 'met'],
    ])("finishes Cheato's second code %s: %s", (_, bits, status) => {
        expect(missionStatus('cheato_code-2', bits)).toBe(status);
    });

    it("marks Cheato's code given but not entered, step by step", () => {
        const state = bkState({ ...RAW, progressFlags: withProgress([C.FILEPROG_AE_CHEATO_REDFEATHERS_UNLOCKED]) }, 0);
        expect(getMission('cheato_code-2').steps?.map(s => [s.id, evaluate(s.done, state)])).toEqual([
            ['given', 'met'],
            ['entered', 'unmet'],
        ]);
    });

    it.each([
        ['lair_grate-rbb-puzzle', C.FILEPROG_C2_GRATE_TO_RBB_PUZZLE_OPEN],
        ['lair_water-level-2', C.FILEPROG_25_LAIR_WATER_LEVEL_2],
        ['door_of_grunty_open', C.FILEPROG_E2_DOOR_OF_GRUNTY_OPEN],
    ])('finishes %s on its bit, and not without it', (id, bit) => {
        expect(missionStatus(id, [bit])).toBe('met');
        expect(missionStatus(id, [])).toBe('unmet');
    });

    it.each([
        ['no code entered', [], { eggsMax: 100, redFeathersMax: 50, goldFeathersMax: 10 }],
        ['the egg code entered', [C.FILEPROG_BE_CHEATO_BLUEEGGS], { eggsMax: 200, redFeathersMax: 50, goldFeathersMax: 10 }],
        ['the red feather code entered', [C.FILEPROG_BF_CHEATO_REDFEATHERS], { eggsMax: 100, redFeathersMax: 100, goldFeathersMax: 10 }],
        ['the gold feather code entered', [C.FILEPROG_C0_CHEATO_GOLDFEATHERS], { eggsMax: 100, redFeathersMax: 50, goldFeathersMax: 20 }],
        ['the codes given, none entered', [C.FILEPROG_AD_CHEATO_BLUEEGGS_UNLOCKED, C.FILEPROG_AE_CHEATO_REDFEATHERS_UNLOCKED, C.FILEPROG_AF_CHEATO_GOLDFEATHERS_UNLOCKED], { eggsMax: 100, redFeathersMax: 50, goldFeathersMax: 10 }],
    ])('caps what Banjo carries with %s', (_, bits, capacity) => {
        expect(saveCounters({ ...RAW, progressFlags: withProgress(bits) })).toMatchObject(capacity);
    });

    it("holds eggs and feathers against the capacity counters, which the vitals strip reads", () => {
        const max = (id: string) => bkPack.catalogue.counters.find(c => c.id === id)?.max;
        expect([max('eggs'), max('redFeathers'), max('goldFeathers')]).toEqual(['eggsMax', 'redFeathersMax', 'goldFeathersMax']);
    });

    it.each([
        ['mm', [C.FILEPROG_5D_MM_PUZZLE_PIECES_PLACED], 1, true],
        ['ttc', [C.FILEPROG_5E_TTC_PUZZLE_PIECES_PLACED], 1, false],
        ['ttc', [C.FILEPROG_5E_TTC_PUZZLE_PIECES_PLACED + 1], 2, true],
        ['cc', [0x60, 0x62], 5, true],
        ['bgs', [0x63, 0x64, 0x65], 7, true],
        ['fp', [0x69], 8, true],
        ['gv', [0x6a, 0x6d], 9, true],
        ['mmm', [0x6f, 0x71], 10, true],
        ['rbb', [0x74, 0x75], 12, true],
        ['ccw', [0x76, 0x77, 0x78, 0x79], 15, true],
        ['dog', [0x7a, 0x7b, 0x7c, 0x7d], 15, false],
        ['dog', [0x7a, 0x7d, 0x7e], 25, true],
        ['double-health', [0x81], 4, true],
    ])('reads the %s puzzle from bits %j: %i placed, done %s', (slug, bits, placed, done) => {
        const raw = { ...RAW, progressFlags: withProgress(bits) };
        expect(saveCounters(raw)[`puzzle_${slug}`]).toBe(placed);
        const mission = bkPack.catalogue.missions.find(m => m.id === `puzzle_${slug}`);
        expect(mission && evaluate(mission.done, bkState(raw, 0))).toBe(done ? 'met' : 'unmet');
        expect(saveFlags(raw)).not.toHaveProperty(`puzzle_${slug}`);
        expect(saveCounters(raw).puzzlesDone).toBe(done ? 1 : 0);
        for (const other of PUZZLES.filter(p => p.slug !== slug)) expect(saveCounters(raw)[`puzzle_${other.slug}`]).toBe(0);
    });

    it('HACKED-01: shows 12 of 10 pieces placed as held, and not finished, as the game tests it (==, jigsawpicture.c)', () => {
        const raw = { ...RAW, progressFlags: withProgress([0x70, 0x71]) };
        expect(saveCounters(raw)).toMatchObject({ puzzle_mmm: 12, puzzlesDone: 0 });
        const mission = bkPack.catalogue.missions.find(m => m.id === 'puzzle_mmm');
        expect(mission && evaluate(mission.done, bkState(raw, 0))).toBe('unmet');
    });

    it('counts the note doors open and the puzzles finished', () => {
        const raw = { ...RAW, progressFlags: withProgress([C.FILEPROG_3A_NOTE_DOOR_50_OPEN, C.FILEPROG_3B_NOTE_DOOR_180_OPEN, C.FILEPROG_5D_MM_PUZZLE_PIECES_PLACED, 0x5f]) };
        expect(saveCounters(raw)).toMatchObject({ noteDoorsOpen: 2, puzzlesDone: 2, puzzle_mm: 1, puzzle_ttc: 2 });
    });

    it("shows a hacked puzzle holding more pieces than it takes as the save holds it (HACKED-01, decided 2026-12-17)", () => {
        const state = bkState({ ...RAW, progressFlags: withProgress([0x61, 0x62]) }, 0);
        expect(state).not.toBeNull();
        expect(state.counters?.puzzle_cc).toBe(6);
        expect(state.locationId).toBe(bkState(RAW, 0).locationId);
    });

    it.each([
        ['the title', { mapId: C.MAP_1F_CS_START_RAREWARE }],
        ['file select', { mapId: C.MAP_91_FILE_SELECT }],
        ['the attract demo', { gameMode: C.GAME_MODE_7_ATTRACT_DEMO }],
        ['file playback', { gameMode: C.GAME_MODE_6_FILE_PLAYBACK }],
    ])('leaves the lair unknown on %s, which has no save of its own', (_, scene) => {
        const state = bkState(
            {
                ...RAW,
                ...scene,
                progressFlags: withProgress([
                    C.FILEPROG_3A_NOTE_DOOR_50_OPEN,
                    C.FILEPROG_5D_MM_PUZZLE_PIECES_PLACED,
                    C.FILEPROG_AD_CHEATO_BLUEEGGS_UNLOCKED,
                    C.FILEPROG_BE_CHEATO_BLUEEGGS,
                    ...[0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39],
                    C.FILEPROG_E2_DOOR_OF_GRUNTY_OPEN,
                    C.FILEPROG_C2_GRATE_TO_RBB_PUZZLE_OPEN,
                    C.FILEPROG_49_PINK_CAULDRON_1_ACTIVE,
                    C.FILEPROG_4A_PINK_CAULDRON_2_ACTIVE,
                ]),
            },
            0,
        );
        expect(state.flags).not.toHaveProperty('note_door_50');
        expect(state.counters).not.toHaveProperty('noteDoorsOpen');
        expect(state.counters).not.toHaveProperty('puzzle_mm');
        expect(state.counters).not.toHaveProperty('worldsOpen');
        expect(state.counters).not.toHaveProperty('eggsMax');
        for (const id of ['note_door_50', 'puzzle_mm', 'cheato_code-1', 'worlds_open', 'door_of_grunty_open', 'lair_grate-rbb-puzzle', 'cauldrons_pair-1']) {
            const mission = bkPack.catalogue.missions.find(m => m.id === id);
            expect(mission && evaluate(mission.done, state)).toBe('unknown');
        }
    });

    it('keeps the lair through a map change', () => {
        const state = bkState({ ...RAW, gameMode: C.GAME_MODE_2_UNKNOWN, progressFlags: withProgress([C.FILEPROG_3A_NOTE_DOOR_50_OPEN]) }, 0);
        expect(state.flags).toMatchObject({ note_door_50: true, note_door_180: false });
    });
});

describe('Banjo-Kazooie form and Jinjos', () => {
    const forms = (raw: BkRaw) => Object.entries(bkState(raw, 0).flags ?? {}).filter(([k, v]) => k.startsWith('form_') && v).map(([k]) => k);

    it.each([
        [C.TRANSFORM_1_BANJO, 'form_banjo'],
        [C.TRANSFORM_2_TERMITE, 'form_termite'],
        [C.TRANSFORM_3_PUMPKIN, 'form_pumpkin'],
        [C.TRANSFORM_4_WALRUS, 'form_walrus'],
        [C.TRANSFORM_5_CROC, 'form_crocodile'],
        [C.TRANSFORM_6_BEE, 'form_bee'],
        [C.TRANSFORM_7_WISHWASHY, 'form_washing-machine'],
    ])('reads transformation %i as %s alone', (id, flag) => {
        expect(forms({ ...RAW, transformation: id })).toEqual([flag]);
        expect(Object.keys(bkState({ ...RAW, transformation: id }, 0).flags ?? {}).filter(k => k.startsWith('form_'))).toHaveLength(7);
    });

    it.each([0, 8])('HACKED-02: shows transformation %i, which names no form, raw, its flags unknown, and keeps the rest (decided 2026-12-17)', id => {
        const state = bkState({ ...RAW, transformation: id }, 0);
        expect(state).not.toBeNull();
        expect(Object.keys(state.flags ?? {}).filter(k => k.startsWith('form_'))).toEqual([]);
        expect(state.counters).toEqual({ ...bkState(RAW, 0).counters, rawForm: id });
        expect(bkPack.describeState?.(state)).toContain(`Banjo is in form #${id}`);
        expect(state.position).toEqual(bkState(RAW, 0).position);
        const chip = bkPack.catalogue.chips.find(c => c.id === 'transformed');
        expect(chip?.when && evaluate(chip.when, state)).toBe('unknown');
    });

    it.each([
        ['the title', { mapId: C.MAP_1F_CS_START_RAREWARE }],
        ['file select', { mapId: C.MAP_91_FILE_SELECT }],
        ['the attract demo', { gameMode: C.GAME_MODE_7_ATTRACT_DEMO }],
        ['a map change', { gameMode: C.GAME_MODE_2_UNKNOWN }],
        ['a cutscene map', { mapId: C.MAP_7C_CS_INTRO_BANJOS_HOUSE_1 }],
    ])('leaves the form unknown on %s, even with no form in memory', (_, scene) => {
        const state = bkState({ ...RAW, ...scene, transformation: 0, items: items({ [C.ITEM_12_JINJOS]: 0x1f }) }, 0);
        expect(Object.keys(state.flags ?? {}).filter(k => k.startsWith('form_'))).toEqual([]);
        expect(Object.keys(state.counters ?? {}).filter(k => k.startsWith('jinjo'))).toEqual([]);
        const chip = bkPack.catalogue.chips.find(c => c.id === 'transformed');
        expect(chip?.when && evaluate(chip.when, state)).toBe('unknown');
    });

    it.each([
        ['as the pumpkin', C.TRANSFORM_3_PUMPKIN, 'met'],
        ['as the washing machine', C.TRANSFORM_7_WISHWASHY, 'met'],
        ['as Banjo', C.TRANSFORM_1_BANJO, 'unmet'],
    ])('offers the transformed chip %s: %s', (_, transformation, expected) => {
        const chip = bkPack.catalogue.chips.find(c => c.id === 'transformed');
        expect(chip?.when && evaluate(chip.when, bkState({ ...RAW, transformation }, 0))).toBe(expected);
    });

    it.each([
        [0, []],
        [0b00001, ['blue']],
        [0b10110, ['green', 'orange', 'yellow']],
        [0b01000, ['pink']],
        [0x1f, ['blue', 'green', 'orange', 'pink', 'yellow']],
    ])('reads the Jinjos of mask %i colour by colour', (mask, found) => {
        const counters = bkState({ ...RAW, items: items({ [C.ITEM_12_JINJOS]: mask }) }, 0).counters ?? {};
        for (const colour of ['blue', 'green', 'orange', 'pink', 'yellow']) expect([colour, counters[`jinjo_${colour}`]]).toEqual([colour, found.includes(colour) ? 1 : 0]);
        expect(counters.jinjos).toBe(found.length);
    });

    it('leaves the Jinjo colours out, not at 0, outside play', () => {
        const state = bkState({ ...RAW, mapId: C.MAP_91_FILE_SELECT, items: items({ [C.ITEM_12_JINJOS]: 0 }) }, 0);
        expect(state.counters).not.toHaveProperty('jinjo_blue');
        const layout = bkPack.catalogue.inventoryLayouts.find(l => l.id === 'jinjos');
        expect(layout?.kind === 'counters' && layout.counters.every(id => state.counters?.[id] === undefined)).toBe(true);
        expect(layout?.kind === 'counters' && layout.hideMissing).toBeFalsy();
    });

    it("reads a hacked Jinjo mask past all five colours colour by colour, keeping the state (HACKED-01, decided 2026-12-17)", () => {
        const state = bkState({ ...RAW, items: items({ [C.ITEM_12_JINJOS]: 0x21 }) }, 0);
        expect(state).not.toBeNull();
        expect(state.counters).toMatchObject({ jinjo_blue: 1, jinjo_green: 0, jinjos: 1 });
    });

    it('tells the AI the form, the note doors and the puzzles', () => {
        const raw = {
            ...RAW,
            transformation: C.TRANSFORM_6_BEE,
            progressFlags: withProgress([C.FILEPROG_3A_NOTE_DOOR_50_OPEN, C.FILEPROG_5D_MM_PUZZLE_PIECES_PLACED, C.FILEPROG_31_MM_OPEN]),
        };
        expect(bkPack.describeState?.(bkState(raw, 0))).toEqual(
            expect.arrayContaining(['1 of 12 note doors open, 1 of 11 puzzles finished, 1 of 9 worlds open', 'Banjo is the bee']),
        );
        expect(bkPack.describeState?.(bkState(RAW, 0)).filter(l => l.startsWith('Banjo is'))).toEqual([]);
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

    it("leaves the save out on the title, file select and in the demos, which show other files' scores", () => {
        const raw = { ...RAW, jiggies: withBits(0xd, [1]), learnedAbilities: 1 << C.ABILITY_5_CLIMB };
        for (const state of [
            bkState({ ...raw, mapId: C.MAP_1F_CS_START_RAREWARE }, 0),
            bkState({ ...raw, mapId: C.MAP_91_FILE_SELECT }, 0),
            bkState({ ...raw, gameMode: C.GAME_MODE_7_ATTRACT_DEMO }, 0),
        ]) {
            expect(state.flags).toEqual({});
            expect(state.counters).toEqual({});
            /* the moves too: left out (not tracked), not none learned */
            expect(state).not.toHaveProperty('inventory');
            /* and the Mumbo tokens' bits, so their pins read not tracked */
            expect(state).not.toHaveProperty('flagSets');
        }
    });

    /* the map's token pins read the save's bits by id (pins.ts), with the game's indexing */
    it.each([
        [1, true],
        [8, true],
        [9, false],
        [C.MUMBOTOKEN_LAST, true],
    ])("streams the Mumbo tokens' bits: token %i found is %s", (id, found) => {
        const raw = { ...RAW, mumboTokens: withBits(16, [1, 8, C.MUMBOTOKEN_LAST]) };
        for (const state of [bkState(raw, 0), bkState({ ...raw, gameMode: C.GAME_MODE_2_UNKNOWN }, 0)]) {
            expect(state.flagSets?.[MUMBO_TOKEN_SET]).toEqual(Array.from(raw.mumboTokens));
            const at = scoreBitAt(id);
            expect(evaluate({ bit: { set: MUMBO_TOKEN_SET, index: at.index, mask: at.mask } }, state)).toBe(found ? 'met' : 'unmet');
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
        expect(missions.filter(m => m.id.startsWith('note_door_'))).toHaveLength(12);
        expect(missions.filter(m => m.id.startsWith('puzzle_'))).toHaveLength(11);
        expect(missions.filter(m => m.id.startsWith('cheato_'))).toHaveLength(3);
        const door = missions.find(m => m.id === 'note_door_180');
        expect(door?.progress).toEqual({ counter: 'notes', target: 180 });
        expect(missions.find(m => m.id === 'puzzle_cc')?.progress).toEqual({ counter: 'puzzle_cc', target: 5 });
        expect(missions.find(m => m.id === 'puzzle_double-health')?.group).toBe('side');
        expect(missions.find(m => m.id === 'puzzle_dog')?.group).toBe('main');
        expect(missions.filter(m => m.id.startsWith('lair_'))).toHaveLength(19);
        expect(missions.filter(m => m.id.startsWith('cauldrons_'))).toHaveLength(4);
        expect(missions.find(m => m.id === 'worlds_open')?.steps?.map(s => s.label)).toEqual(PUZZLES.slice(0, 9).map(p => p.name));
        expect(missions.filter(m => m.id.startsWith('cheato_')).map(m => m.title)).toEqual([
            "Cheato's code 1 (egg capacity)",
            "Cheato's code 2 (red feather capacity)",
            "Cheato's code 3 (gold feather capacity)",
        ]);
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
            '0 of 12 note doors open, 0 of 11 puzzles finished, 0 of 9 worlds open',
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
        /* note door 180 (bit 0x3B: byte 7, bit 3) and two TTC pieces (bit 0x5F: byte 11, bit 7) */
        c.write(S.fileProgressBits + 7, 1, 1 << 3);
        c.write(S.fileProgressBits + 11, 1, 1 << 7);
        c.write(S.bsStoredStateTransformation, 1, C.TRANSFORM_4_WALRUS);
        c.write(S.D_80385F30 + C.ITEM_12_JINJOS * 4, 4, 0b01000);
        c.writeFloat(S.sPlayerPosition + 8, -42.5);
        c.writeFloat(S.yaw_deg, 270);
        expect(bkSource.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'paused',
            locationId: 'gv-gobis-valley',
            position: { z: -42.5, headingDeg: 270 },
            inventory: ['move-dive'],
            counters: { eggs: 77, notes_gv: 64, jiggies: 1, honeycombs: 1, mumboTokensFound: 1, noteDoorsOpen: 1, puzzle_ttc: 2, puzzle_mm: 0, puzzlesDone: 1, jinjo_pink: 1, jinjo_blue: 0, jinjos: 1 },
            flags: { 'jiggy_mmm-loggo': true, 'honeycomb_mm-hill': true, note_door_50: false, note_door_180: true, form_walrus: true, form_banjo: false },
        });
    });

    it('has no state before the game sets its first mode', () => {
        expect(bkSource.createSession(console64('NBKE.0').memory)?.poll()).toBeNull();
    });
});
