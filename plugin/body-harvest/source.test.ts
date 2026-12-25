import { evaluate, fillChipText, getCounterView, layoutCounterIds } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS, SIZES, SYMBOLS } from './addresses.js';
import { MISSION_SETS } from './mission-sets.js';
import { bodyHarvestPack, placeName, statusStrip } from './pack.js';
import { ALIEN_TYPE_COUNT } from './alien-health.js';
import { bodyHarvestSource, bodyHarvestState, LEVELS, MODES, UNDESCRIBED, withHeldMissions, type BodyHarvestAlien, type BodyHarvestRaw } from './source.js';
import { console64 } from '../fake-console.js';

/* where a vehicle stands, for the tests about hit points */
/* fuel 10000: what Adam's own slot holds, and half the gauge in a vehicle */
const SOMEWHERE = { x: 0, y: 0, z: 0, direction: 0, fuel: 10000 };
const ADAM = { ...SOMEWHERE, typeIndex: C.VEHICLE_TYPE_ON_FOOT, hitPoints: 600 };
const raw = (change: Partial<BodyHarvestRaw> = {}): BodyHarvestRaw => ({
    mode: C.GAMEPLAY_MODE_NORMAL,
    level: C.LEVEL_GREECE,
    vehicle: ADAM,
    aliens: [],
    fullHitPoints: [],
    missions: null,
    carried: null,
    ...change,
});
const at = (r: BodyHarvestRaw) => {
    const state = bodyHarvestState(r, 0);
    return [state.phase, state.locationId];
};

/* where the fake console keeps the active vehicle */
const VEHICLE_AT = 0x8004dcd0;

describe('Body Harvest', () => {
    it("follows the WMJ level-1 replay's modes: the frontend, loading Greece, its opening cutscene", () => {
        /* the watch on gameplayMode and currentLevel: 13 at frame 126, level 1 at 458, 7 at 899, 3 at 1055 */
        expect(at(raw({ mode: C.GAMEPLAY_MODE_FRONTEND, level: 0, vehicle: null }))).toEqual(['menu', 'frontend']);
        expect(at(raw({ mode: C.GAMEPLAY_MODE_FRONTEND }))).toEqual(['menu', 'frontend']);
        expect(at(raw({ mode: C.GAMEPLAY_MODE_LOADING_LEVEL }))).toEqual(['loading', 'greece']);
        expect(at(raw({ mode: C.GAMEPLAY_MODE_LEVEL_START_CUTSCENE }))).toEqual(['cutscene', 'greece']);
    });

    it("follows the rest of Greece in the replay: dialogue, a building, the score screen and the beacon launch", () => {
        /* modes read at frames whose screens show them: a signpost (2401), a building's door (46014),
         * the bonus screen (15700), the beacon cutscene (16400) */
        expect(at(raw({ mode: C.GAMEPLAY_MODE_DIALOGUE }))).toEqual(['in_stage', 'greece']);
        expect(at(raw({ mode: C.GAMEPLAY_MODE_INSIDE }))).toEqual(['in_stage', 'greece']);
        expect(at(raw({ mode: C.GAMEPLAY_MODE_END_OF_LEVEL }))).toEqual(['cutscene', 'greece']);
        expect(at(raw({ mode: C.GAMEPLAY_MODE_UNKB }))).toEqual(['cutscene', 'greece']);
        /* vehicles the replay drove: type 1 at 186 hit points (14732), type 4 at 640 (22961) */
        expect(bodyHarvestState(raw({ vehicle: { ...SOMEWHERE, typeIndex: 1, hitPoints: 186 } }), 0).counters).toEqual({ hitPoints: 186, onFoot: 0, fuel: 10000 });
    });

    it.each([
        [C.GAMEPLAY_MODE_LEVEL_MAP, 'paused'],
        [C.GAMEPLAY_MODE_NORMAL, 'in_stage'],
        [C.GAMEPLAY_MODE_PAUSE_MENU, 'paused'],
        [C.GAMEPLAY_MODE_SAVE_BEACON, 'paused'],
        [C.GAMEPLAY_MODE_INSIDE, 'in_stage'],
        [C.GAMEPLAY_MODE_DIALOGUE, 'in_stage'],
        [C.GAMEPLAY_MODE_END_OF_LEVEL, 'cutscene'],
        [C.GAMEPLAY_MODE_UNKB, 'cutscene'],
        [C.GAMEPLAY_MODE_LEVEL_ENDING, 'cutscene'],
        [C.GAMEPLAY_MODE_LEVEL_ENDED, 'loading'],
        [C.GAMEPLAY_MODE_INVENTORY, 'paused'],
    ])('reads mode %s as %s', (mode, phase) => {
        expect(bodyHarvestState(raw({ mode }), 0).phase).toBe(phase);
    });

    it.each([
        [C.LEVEL_GREECE, 'greece'],
        [C.LEVEL_JAVA, 'java'],
        [C.LEVEL_AMERICA, 'america'],
        [C.LEVEL_SIBERIA, 'siberia'],
        [C.LEVEL_COMET, 'comet'],
    ])('places level %s at %s', (level, place) => {
        expect(bodyHarvestState(raw({ level }), 0).locationId).toBe(place);
    });

    it('describes every GAMEPLAY_MODE the decomp names, or names it as one no one has described', () => {
        for (const [name, value] of Object.entries(C).filter(([n]) => n.startsWith('GAMEPLAY_MODE_'))) {
            expect(MODES.has(value) || UNDESCRIBED.includes(value), name).toBe(true);
        }
        for (const [name, value] of Object.entries(C).filter(([n]) => n.startsWith('LEVEL_'))) {
            expect(LEVELS.has(value), name).toBe(true);
        }
    });

    it("refuses a mode or level it can't place, as the read is wrong or the decomp has news", () => {
        expect(() => bodyHarvestState(raw({ mode: C.GAMEPLAY_MODE_UNK5 }), 0)).toThrow(/gameplayMode is 5: a mode the decomp names but no one has described/);
        expect(() => bodyHarvestState(raw({ mode: C.GAMEPLAY_MODE_UNKE }), 0)).toThrow(/is 14: a mode the decomp names/);
        expect(() => bodyHarvestState(raw({ mode: 0x11 }), 0)).toThrow(/is 17: not a mode the decomp names/);
        expect(() => bodyHarvestState(raw({ level: 6 }), 0)).toThrow(/currentLevel is 6/);
        /* in a level, level 0 is no level: only the frontend reads before one is chosen */
        expect(() => bodyHarvestState(raw({ level: 0 }), 0)).toThrow(/currentLevel is 0/);
    });

    it("counts the hit points of Adam or his vehicle, in a level only", () => {
        expect(bodyHarvestState(raw(), 0).counters).toEqual({ hitPoints: 600, onFoot: 1 });
        expect(bodyHarvestState(raw({ vehicle: { ...SOMEWHERE, typeIndex: 3, hitPoints: 250 } }), 0).counters).toEqual({ hitPoints: 250, onFoot: 0, fuel: 10000 });
        /* the frontend keeps the last level's vehicle pointer: not Adam's health now */
        expect(bodyHarvestState(raw({ mode: C.GAMEPLAY_MODE_FRONTEND }), 0).counters).toEqual({});
        /* the pointer outlives a level: only live play and its pauses vouch for it */
        for (const mode of [C.GAMEPLAY_MODE_LOADING_LEVEL, C.GAMEPLAY_MODE_LEVEL_ENDED, C.GAMEPLAY_MODE_LEVEL_ENDING, C.GAMEPLAY_MODE_END_OF_LEVEL]) {
            expect(bodyHarvestState(raw({ mode }), 0).counters, `mode ${mode}`).toEqual({});
        }
        expect(bodyHarvestState(raw({ mode: C.GAMEPLAY_MODE_PAUSE_MENU }), 0).counters).toEqual({ hitPoints: 600, onFoot: 1 });
        expect(bodyHarvestState(raw({ vehicle: null }), 0).counters).toEqual({});
    });

    it('polls NBHE.0 memory: big-endian words, the vehicle through D_80052B34', () => {
        const c = console64('NBHE.0');
        c.write(SYMBOLS.gameplayMode, 4, C.GAMEPLAY_MODE_INSIDE);
        c.write(SYMBOLS.currentLevel, 4, C.LEVEL_JAVA);
        c.write(SYMBOLS.D_80052B34, 4, VEHICLE_AT | 0);
        c.write(VEHICLE_AT + OFFSETS['VehicleInstance.typeIndex'], 1, 2);
        c.write(VEHICLE_AT + OFFSETS['VehicleInstance.hitPoints'], 2, 0x123);
        /* bytes that differ, so a fuel read the wrong way round or a byte off moves it */
        c.write(VEHICLE_AT + OFFSETS['VehicleInstance.fuel'], 2, 0x1234);
        const state = bodyHarvestSource.createSession(c.memory)?.poll();
        expect([state?.phase, state?.locationId, state?.counters]).toEqual(['in_stage', 'java', { hitPoints: 0x123, onFoot: 0, fuel: 0x1234 }]);
        /* a stray high byte: read as one byte, this would pass as Java */
        c.write(SYMBOLS.currentLevel, 4, 0x01000002);
        expect(() => bodyHarvestSource.createSession(c.memory)?.poll()).toThrow(/currentLevel is 16777218/);
    });

    it('places Adam or his vehicle where it stands, heading the way the game moves it', () => {
        /* frame 3003: Adam at -6277, 574, -9335, direction -22501 (moving along (cos, sin) of it) */
        const position = bodyHarvestState(raw({ vehicle: { ...ADAM, x: -6277, y: 574, z: -9335, direction: -22501 } }), 0).position;
        expect(position?.x).toBe(-6277);
        expect(position?.y).toBe(574);
        expect(position?.z).toBe(-9335);
        expect(position?.headingDeg).toBeCloseTo(236.4, 1);
        for (const [direction, degrees] of [[0, 0], [0x4000, 90], [-0x4000, 270], [-0x8000, 180]] as const) {
            expect(bodyHarvestState(raw({ vehicle: { ...ADAM, direction } }), 0).position?.headingDeg).toBe(degrees);
        }
        /* only where the vehicle pointer is vouched for */
        expect(bodyHarvestState(raw({ mode: C.GAMEPLAY_MODE_LOADING_LEVEL }), 0).position).toBeNull();
        expect(bodyHarvestState(raw({ mode: C.GAMEPLAY_MODE_PAUSE_MENU }), 0).position).not.toBeNull();
        expect(bodyHarvestState(raw({ vehicle: null }), 0).position).toBeNull();
    });

    it('shows live aliens as enemies and humans as npcs, leaving out the killed', () => {
        const alien = (slot: number, typeIndex: number, change: Partial<BodyHarvestAlien> = {}): BodyHarvestAlien => ({ slot, typeIndex, hitPoints: 30, flags: 0, x: slot * 10, y: 600, z: -slot, ...change });
        const aliens = [
            alien(0, C.ALIEN_TYPE_HUMAN),
            alien(1, 13),
            alien(3, C.ALIEN_TYPE_HARVESTER),
            alien(4, C.ALIEN_TYPE_PROCESSOR),
            alien(5, C.ALIEN_TYPE_HCU),
            /* killed: hit points kept, ALIEN_FLAG_DEAD set */
            alien(6, 13, { flags: C.ALIEN_FLAG_DEAD }),
            alien(7, C.ALIEN_TYPE_HUMAN, { hitPoints: 0 }),
            alien(8, C.ALIEN_TYPE_BLACK_ADAM),
            alien(9, C.ALIEN_TYPE_BOSS),
        ];
        const state = bodyHarvestState(raw({ aliens }), 0);
        expect(state.npcs).toEqual([{ id: 'alien-0', label: 'Human', x: 0, y: 600, z: -0 }]);
        expect(state.enemies?.map(e => [e.id, e.label, e.x, e.z])).toEqual([
            ['alien-1', 'Alien', 10, -1],
            ['alien-3', 'Harvester', 30, -3],
            ['alien-4', 'Processor', 40, -4],
            ['alien-5', 'Human Capture Unit', 50, -5],
            ['alien-8', 'Black Adam', 80, -8],
            ['alien-9', 'Boss', 90, -9],
        ]);
        /* none outside play: the frontend keeps the last level's slots */
        const menu = bodyHarvestState(raw({ mode: C.GAMEPLAY_MODE_FRONTEND, aliens }), 0);
        expect([menu.enemies, menu.npcs]).toEqual([undefined, undefined]);
    });

    it('polls the position and the alien slots from NBHE.0 memory', () => {
        const c = console64('NBHE.0');
        c.write(SYMBOLS.gameplayMode, 4, C.GAMEPLAY_MODE_NORMAL);
        c.write(SYMBOLS.currentLevel, 4, C.LEVEL_GREECE);
        c.write(SYMBOLS.D_80052B34, 4, VEHICLE_AT | 0);
        c.write(VEHICLE_AT + OFFSETS['VehicleInstance.unk0'], 2, -5273);
        c.write(VEHICLE_AT + OFFSETS['VehicleInstance.unk2'], 2, 620);
        c.write(VEHICLE_AT + OFFSETS['VehicleInstance.unk4'], 2, -7936);
        c.write(VEHICLE_AT + OFFSETS['VehicleInstance.unkE'], 2, 0x4000);
        c.write(VEHICLE_AT + OFFSETS['VehicleInstance.hitPoints'], 2, 600);
        /* slot 2: a Processor; slot 254, the last the game walks: a human */
        const slot = (n: number) => SYMBOLS.alienInstances + n * SIZES.AlienInstance;
        c.write(slot(2) + OFFSETS['AlienInstance.typeIndex'], 1, C.ALIEN_TYPE_PROCESSOR);
        c.write(slot(2) + OFFSETS['AlienInstance.hitPoints'], 2, 1200);
        c.write(SYMBOLS.alienTypes + C.ALIEN_TYPE_PROCESSOR * SIZES.AlienType + OFFSETS['AlienType.unk3A'], 2, 1300);
        c.write(slot(2) + OFFSETS['AlienInstance.unk0'], 2, -3456);
        c.write(slot(2) + OFFSETS['AlienInstance.unk2'], 2, 768);
        c.write(slot(2) + OFFSETS['AlienInstance.unk4'], 2, 11648);
        c.write(slot(254) + OFFSETS['AlienInstance.typeIndex'], 1, C.ALIEN_TYPE_HUMAN);
        c.write(slot(254) + OFFSETS['AlienInstance.hitPoints'], 2, 30);
        c.write(slot(254) + OFFSETS['AlienInstance.unk0'], 2, -15345);
        c.write(slot(254) + OFFSETS['AlienInstance.unk2'], 2, 960);
        c.write(slot(254) + OFFSETS['AlienInstance.unk4'], 2, -18289);
        /* slot 255 is past the array: whatever is there isn't an alien */
        c.write(slot(255) + OFFSETS['AlienInstance.typeIndex'], 1, C.ALIEN_TYPE_HUMAN);
        c.write(slot(255) + OFFSETS['AlienInstance.hitPoints'], 2, 30);
        const state = bodyHarvestSource.createSession(c.memory)?.poll();
        expect(state?.position).toEqual({ x: -5273, y: 620, z: -7936, headingDeg: 90 });
        expect(state?.enemies).toEqual([{ id: 'alien-2', label: 'Processor', x: -3456, y: 768, z: 11648, health: { left: 1200, full: 1300 } }]);
        expect(state?.npcs).toEqual([{ id: 'alien-254', label: 'Human', x: -15345, y: 960, z: -18289 }]);
        /* a dead alien keeps its hit points: the flag word is read whole */
        c.write(slot(2) + OFFSETS['AlienInstance.flags'], 4, C.ALIEN_FLAG_DEAD);
        expect(bodyHarvestSource.createSession(c.memory)?.poll()?.enemies).toEqual([]);
        /* HACKED-02: a type past alienTypes names no kind: that dot is named by its number, the rest of the state kept */
        c.write(slot(7) + OFFSETS['AlienInstance.typeIndex'], 1, ALIEN_TYPE_COUNT);
        c.write(slot(7) + OFFSETS['AlienInstance.hitPoints'], 2, 30);
        const past = bodyHarvestSource.createSession(c.memory)?.poll();
        expect(past?.position).toEqual({ x: -5273, y: 620, z: -7936, headingDeg: 90 });
        expect(past?.enemies).toContainEqual(expect.objectContaining({ id: 'alien-7', label: `alien type #${ALIEN_TYPE_COUNT}` }));
    });

    it('refuses a vehicle pointer it cannot follow, as the read is wrong', () => {
        const c = console64('NBHE.0');
        c.write(SYMBOLS.gameplayMode, 4, C.GAMEPLAY_MODE_NORMAL);
        c.write(SYMBOLS.currentLevel, 4, C.LEVEL_GREECE);
        /* past the fake console's 8 MB */
        c.write(SYMBOLS.D_80052B34, 4, 0x80fffff0 | 0);
        expect(() => bodyHarvestSource.createSession(c.memory)?.poll()).toThrow(/D_80052B34 is 0x80fffff0, not a readable VehicleInstance/);
    });

    it("polls the level's mission words, each its own word, in every mode of play and its pauses", () => {
        const c = console64('NBHE.0');
        c.write(SYMBOLS.currentLevel, 4, C.LEVEL_GREECE);
        /* bits 0, 9 and 23: a byte each, so a word read the wrong way round or a byte off moves them */
        c.write(SYMBOLS.D_8004D150, 4, 0x00800000);
        c.write(SYMBOLS.missionCompleteSet, 4, 0x00000201);
        c.write(SYMBOLS.missionFailSet, 4, 0x80000004);
        const sets = {
            [MISSION_SETS.active]: [0, 0, 0x80, 0],
            [MISSION_SETS.completed]: [0x01, 0x02, 0, 0],
            [MISSION_SETS.failed]: [0x04, 0, 0, 0x80],
        };
        const vouching = [...MODES].filter(([, phase]) => phase === 'in_stage' || phase === 'paused').map(([mode]) => mode);
        expect(vouching.length).toBe(7);
        for (const mode of vouching) {
            c.write(SYMBOLS.gameplayMode, 4, mode);
            expect(bodyHarvestSource.createSession(c.memory)?.poll()?.flagSets, `mode ${mode}`).toEqual(sets);
        }
        /* with nothing held (a fresh session), the rest don't read them: the words may be the last level's, or not yet set */
        for (const mode of [...MODES.keys()].filter(m => !vouching.includes(m))) {
            c.write(SYMBOLS.gameplayMode, 4, mode);
            expect(bodyHarvestSource.createSession(c.memory)?.poll()?.flagSets, `mode ${mode}`).toBeUndefined();
        }
    });

    const PLAYED = { active: 1, completed: 2, failed: 4 };
    const held = { level: C.LEVEL_GREECE, words: PLAYED };
    it.each([
        ['words read in play: kept, and held', raw({ missions: PLAYED }), null, PLAYED, held],
        ['loading the same level, held: the held words', raw({ mode: C.GAMEPLAY_MODE_LOADING_LEVEL }), held, PLAYED, held],
        ['the score screen, held: the held words', raw({ mode: C.GAMEPLAY_MODE_END_OF_LEVEL }), held, PLAYED, held],
        ['loading the next level: none, the hold dropped', raw({ mode: C.GAMEPLAY_MODE_LOADING_LEVEL, level: C.LEVEL_JAVA }), held, null, null],
        ['the frontend, same level: none, the hold dropped', raw({ mode: C.GAMEPLAY_MODE_FRONTEND }), held, null, null],
        ['loading with nothing held: none', raw({ mode: C.GAMEPLAY_MODE_LOADING_LEVEL }), null, null, null],
    ])('holds the mission words: %s', (_, r, hold, missions, next) => {
        const out = withHeldMissions(r, hold);
        expect([out.raw.missions, out.hold]).toEqual([missions, next]);
    });

    it('streams held words between play and the next level, and none past the frontend', () => {
        const c = console64('NBHE.0');
        c.write(SYMBOLS.currentLevel, 4, C.LEVEL_GREECE);
        c.write(SYMBOLS.gameplayMode, 4, C.GAMEPLAY_MODE_NORMAL);
        c.write(SYMBOLS.missionCompleteSet, 4, 0x2);
        const session = bodyHarvestSource.createSession(c.memory);
        const completed = () => session?.poll()?.flagSets?.[MISSION_SETS.completed];
        expect(completed()).toEqual([2, 0, 0, 0]);
        /* the score screen after a beacon section: the words aren't read there, the held ones stand */
        c.write(SYMBOLS.gameplayMode, 4, C.GAMEPLAY_MODE_END_OF_LEVEL);
        c.write(SYMBOLS.missionCompleteSet, 4, 0xff);
        expect(completed()).toEqual([2, 0, 0, 0]);
        /* the frontend drops them, so the same level loaded from it (a save, say) starts unknown */
        c.write(SYMBOLS.gameplayMode, 4, C.GAMEPLAY_MODE_FRONTEND);
        expect(completed()).toBeUndefined();
        c.write(SYMBOLS.gameplayMode, 4, C.GAMEPLAY_MODE_LOADING_LEVEL);
        expect(completed()).toBeUndefined();
        /* play again, then the next level: dropped on the level change */
        c.write(SYMBOLS.gameplayMode, 4, C.GAMEPLAY_MODE_NORMAL);
        expect(completed()).toEqual([0xff, 0, 0, 0]);
        c.write(SYMBOLS.gameplayMode, 4, C.GAMEPLAY_MODE_LOADING_LEVEL);
        c.write(SYMBOLS.currentLevel, 4, C.LEVEL_JAVA);
        expect(completed()).toBeUndefined();
    });

    it("refuses mission words that don't read in a mode that vouches for them", () => {
        const c = console64('NBHE.0');
        c.write(SYMBOLS.gameplayMode, 4, C.GAMEPLAY_MODE_NORMAL);
        c.write(SYMBOLS.currentLevel, 4, C.LEVEL_GREECE);
        const memory = { ...c.memory, read: (address: bigint, n: number) => (address === BigInt(SYMBOLS.missionFailSet) ? null : c.memory.read(address, n)) };
        expect(() => bodyHarvestSource.createSession(memory)?.poll()).toThrow(/missionFailSet at 0x8004d158 doesn't read/);
    });

    it("refuses alienInstances that don't read in a mode that vouches for them", () => {
        const c = console64('NBHE.0');
        c.write(SYMBOLS.gameplayMode, 4, C.GAMEPLAY_MODE_NORMAL);
        c.write(SYMBOLS.currentLevel, 4, C.LEVEL_GREECE);
        const memory = { ...c.memory, read: (address: bigint, n: number) => (address === BigInt(SYMBOLS.alienInstances) ? null : c.memory.read(address, n)) };
        expect(() => bodyHarvestSource.createSession(memory)?.poll()).toThrow(/alienInstances .* doesn't read/);
    });

    it("doesn't follow the pointer the frontend keeps from the last level", () => {
        const c = console64('NBHE.0');
        c.write(SYMBOLS.gameplayMode, 4, C.GAMEPLAY_MODE_FRONTEND);
        c.write(SYMBOLS.currentLevel, 4, C.LEVEL_GREECE);
        c.write(SYMBOLS.D_80052B34, 4, 0x80fffff0 | 0);
        const state = bodyHarvestSource.createSession(c.memory)?.poll();
        expect([state?.phase, state?.locationId, state?.counters]).toEqual(['menu', 'frontend', {}]);
    });

    it('polls nothing while memory cannot be read, or before the boot code sets the mode', () => {
        const memory = { ...console64('NBHE.0').memory, read: () => null };
        expect(bodyHarvestSource.createSession(memory)?.poll()).toBeNull();
        /* frame 23 of the replay: both words still 0 */
        expect(bodyHarvestSource.createSession(console64('NBHE.0').memory)?.poll()).toBeNull();
    });

    it('names every place the source reports, for the AI', () => {
        expect(bodyHarvestPack.describeState?.(bodyHarvestState(raw(), 0))).toEqual(['Greece, 1916', 'Adam on foot: 600 hit points']);
        expect(bodyHarvestPack.describeState?.(bodyHarvestState(raw({ mode: C.GAMEPLAY_MODE_FRONTEND }), 0))).toEqual(['The title and file select']);
        expect(bodyHarvestPack.describeState?.(bodyHarvestState(raw({ vehicle: { ...SOMEWHERE, typeIndex: 3, hitPoints: 250 } }), 0))).toEqual(['Greece, 1916', 'In a vehicle: 250 hit points', 'Fuel: 49% of the gauge']);
        expect(() => placeName('mars')).toThrow(/not a Body Harvest place/);
    });

    it.each([
        ['Adam on foot: none, his own slot holds a constant', raw(), undefined],
        ['a vehicle: its fuel', raw({ vehicle: { ...SOMEWHERE, typeIndex: 1, hitPoints: 100, fuel: 12345 } }), 12345],
        ['a vehicle run dry: 0, known', raw({ vehicle: { ...SOMEWHERE, typeIndex: 4, hitPoints: 100, fuel: 0 } }), 0],
        ['type 0x12: its fuel', raw({ vehicle: { ...SOMEWHERE, typeIndex: 0x12, hitPoints: 100, fuel: 777 } }), 777],
        ['type 0x13, which the HUD gives no gauge: none', raw({ vehicle: { ...SOMEWHERE, typeIndex: 0x13, hitPoints: 100, fuel: 777 } }), undefined],
        ['type 0x14: its fuel', raw({ vehicle: { ...SOMEWHERE, typeIndex: 0x14, hitPoints: 100, fuel: 777 } }), 777],
        ['the pause menu: its fuel', raw({ mode: C.GAMEPLAY_MODE_PAUSE_MENU, vehicle: { ...SOMEWHERE, typeIndex: 2, hitPoints: 100, fuel: 4321 } }), 4321],
        ['the score screen: none, the pointer not vouched for', raw({ mode: C.GAMEPLAY_MODE_END_OF_LEVEL, vehicle: { ...SOMEWHERE, typeIndex: 2, hitPoints: 100, fuel: 4321 } }), undefined],
    ])('reads the fuel of %s', (_what, r, fuel) => {
        expect(bodyHarvestState(r, 0).counters?.fuel).toBe(fuel);
    });

    /* the fuel as the gauge shows it: chips fill a percent counter as its card does (sdk 0.3.35) */
    it("fills the low-fuel chip's prompt with the fuel's share of the gauge", () => {
        const chip = bodyHarvestPack.catalogue.chips.find(c => c.id === 'low-fuel');
        if (!chip) throw new Error('the pack has a low-fuel chip');
        const state = bodyHarvestState(raw({ vehicle: { ...SOMEWHERE, typeIndex: 1, hitPoints: 100, fuel: 5056 } }), 0);
        expect(fillChipText(chip.prompt, { location: 'Greece, 1916' }, state, bodyHarvestPack.catalogue.counters)).toBe(
            'In Body Harvest I am in Greece, 1916 and my vehicle is low on fuel (25% of the gauge). How can I refuel, or where can I find another vehicle?',
        );
    });

    it("shows a vehicle's fuel in the Adam layout, as a share of the HUD's gauge", () => {
        const state = bodyHarvestState(raw({ vehicle: { ...SOMEWHERE, typeIndex: 1, hitPoints: 100, fuel: 15100 } }), 0);
        const fuel = bodyHarvestPack.catalogue.counters.find(c => c.id === 'fuel');
        if (!fuel) throw new Error('the pack declares a fuel counter');
        expect(getCounterView(fuel, state)?.text).toBe('75%');
        const adam = bodyHarvestPack.catalogue.inventoryLayouts.find(l => l.id === 'adam');
        if (adam?.kind !== 'counters') throw new Error('the pack has an Adam counters layout');
        expect(layoutCounterIds(adam, state)).toEqual(['onFoot', 'hitPoints', 'fuel']);
        /* on foot it doesn't apply: left out, not shown unknown */
        expect(layoutCounterIds(adam, bodyHarvestState(raw(), 0))).toEqual(['onFoot', 'hitPoints']);
    });

    /* HACKED-01, decided 2026-12-17: a hacked save's values are shown as the game holds them (fail-loud.md) */
    it("shows fuel below empty or past the gauge's full mark (a hacked save) as the game holds it", () => {
        const below = bodyHarvestState(raw({ vehicle: { ...SOMEWHERE, typeIndex: 1, hitPoints: 100, fuel: -1 } }), 0);
        expect(below).not.toBeNull();
        expect(below.counters).toMatchObject({ fuel: -1, hitPoints: 100 });
        /* the gauge's full mark is the most the game fills it to */
        expect(bodyHarvestState(raw({ vehicle: { ...SOMEWHERE, typeIndex: 1, hitPoints: 100, fuel: 20224 } }), 0).counters?.fuel).toBe(20224);
        expect(bodyHarvestState(raw({ vehicle: { ...SOMEWHERE, typeIndex: 1, hitPoints: 100, fuel: 30000 } }), 0).counters?.fuel).toBe(30000);
        /* on foot it isn't read, so whatever Adam's slot holds doesn't matter */
        expect(bodyHarvestState(raw({ vehicle: { ...ADAM, fuel: -1 } }), 0).counters).toEqual({ hitPoints: 600, onFoot: 1 });
    });

    it('streams what Adam carries as items, in the list\'s order', () => {
        expect(bodyHarvestState(raw({ carried: [2, 5, 9] }), 0).inventory).toEqual(['carried_2', 'carried_5', 'carried_9']);
        expect(bodyHarvestState(raw({ carried: [11, 12] }), 0).inventory).toEqual(['carried_11', 'carried_12']);
        /* id 10 is the level's own weapon: an item per level, the Comet's unnamed */
        expect(bodyHarvestState(raw({ level: C.LEVEL_SIBERIA, carried: [2, 10] }), 0).inventory).toEqual(['carried_2', 'carried_10_siberia']);
        expect(bodyHarvestState(raw({ level: C.LEVEL_JAVA, carried: [10] }), 0).inventory).toEqual(['carried_10_java']);
        expect(bodyHarvestState(raw({ level: C.LEVEL_COMET, carried: [10] }), 0).inventory).toEqual(['carried_10']);
        expect(bodyHarvestState(raw({ carried: [] }), 0).inventory).toEqual([]);
        /* not read: left out (the grid shows "Not tracked"), not "carries nothing" */
        expect(bodyHarvestState(raw({ carried: null }), 0)).not.toHaveProperty('inventory');
        for (const level of LEVELS.keys())
            for (const item of bodyHarvestState(raw({ level, carried: [1, 10, 17] }), 0).inventory ?? ['the list read']) {
                expect(bodyHarvestPack.catalogue.items.map(i => i.id), item).toContain(item);
            }
    });

    it('polls weaponSlots in every mode of a level, and not at the frontend', () => {
        const c = console64('NBHE.0');
        c.write(SYMBOLS.currentLevel, 4, C.LEVEL_GREECE);
        /* all seven slots used, the last one too, and the byte after them not an item */
        [3, 4, 6, 7, 8, 9, 10].forEach((id, slot) => c.write(SYMBOLS.weaponSlots + slot, 1, id));
        c.write(SYMBOLS.weaponSlots + 7, 1, 0x7f);
        const all = ['carried_3', 'carried_4', 'carried_6', 'carried_7', 'carried_8', 'carried_9', 'carried_10_greece'];
        for (const mode of [...MODES.keys()].filter(m => m !== C.GAMEPLAY_MODE_FRONTEND)) {
            c.write(SYMBOLS.gameplayMode, 4, mode);
            expect(bodyHarvestSource.createSession(c.memory)?.poll()?.inventory, `mode ${mode}`).toEqual(all);
        }
        /* the frontend keeps the last level's list: not read there, so left out, not empty */
        c.write(SYMBOLS.gameplayMode, 4, C.GAMEPLAY_MODE_FRONTEND);
        const frontend = bodyHarvestSource.createSession(c.memory)?.poll();
        expect(frontend?.locationId).toBe('frontend');
        expect(frontend).not.toHaveProperty('inventory');
    });

    it('reads no slots before boot, nor in a mode no one has described, so junk there names the mode', () => {
        const c = console64('NBHE.0');
        c.write(SYMBOLS.weaponSlots, 1, 0xff);
        /* before boot: mode and level both 0 */
        expect(bodyHarvestSource.createSession(c.memory)?.poll()).toBeNull();
        c.write(SYMBOLS.currentLevel, 4, C.LEVEL_GREECE);
        c.write(SYMBOLS.gameplayMode, 4, C.GAMEPLAY_MODE_UNK5);
        expect(() => bodyHarvestSource.createSession(c.memory)?.poll()).toThrow(/gameplayMode is 5/);
        c.write(SYMBOLS.gameplayMode, 4, 0x11);
        expect(() => bodyHarvestSource.createSession(c.memory)?.poll()).toThrow(/gameplayMode is 17/);
    });

    it("refuses weaponSlots that don't read, and streams an id past the last the game gives raw (a hacked save), keeping the state", () => {
        const c = console64('NBHE.0');
        c.write(SYMBOLS.gameplayMode, 4, C.GAMEPLAY_MODE_LOADING_LEVEL);
        c.write(SYMBOLS.currentLevel, 4, C.LEVEL_GREECE);
        const memory = { ...c.memory, read: (address: bigint, n: number) => (address === BigInt(SYMBOLS.weaponSlots) ? null : c.memory.read(address, n)) };
        expect(() => bodyHarvestSource.createSession(memory)?.poll()).toThrow(/weaponSlots at 0x80048138 doesn't read/);
        c.write(SYMBOLS.weaponSlots + 2, 1, 18);
        const state = bodyHarvestSource.createSession(c.memory)?.poll();
        expect(state).not.toBeNull();
        expect(state?.inventory).toContain('carried_18');
    });

    it('tells the AI the fuel and what Adam carries, by the names the items page gives', () => {
        const state = bodyHarvestState(raw({ vehicle: { ...SOMEWHERE, typeIndex: 1, hitPoints: 100, fuel: 15100 }, carried: [11, 12] }), 0);
        expect(bodyHarvestPack.describeState?.(state)).toEqual(['Greece, 1916', 'In a vehicle: 100 hit points', 'Fuel: 75% of the gauge', "Carrying: Vehicle Weapon 1, Vehicle Weapon 2"]);
        /* a dry tank is known: 0%, not left out */
        const dry = bodyHarvestState(raw({ vehicle: { ...SOMEWHERE, typeIndex: 1, hitPoints: 100, fuel: 0 }, carried: [1, 11] }), 0);
        expect(bodyHarvestPack.describeState?.(dry)).toEqual([
            'Greece, 1916',
            'In a vehicle: 100 hit points',
            'Fuel: 0% of the gauge',
            "Carrying: Fuel refill, Vehicle Weapon 1",
            "A Fuel refill is carried: the vehicle menu's refuel entry uses it to fill the tank",
        ]);
        expect(bodyHarvestPack.describeState?.(bodyHarvestState(raw({ carried: [2] }), 0))).toEqual(['Greece, 1916', 'Adam on foot: 600 hit points', 'Carrying: Pistol']);
        expect(bodyHarvestPack.describeState?.(bodyHarvestState(raw({ level: C.LEVEL_JAVA, carried: [2, 3, 10] }), 0))).toEqual(['Java, 1941', 'Adam on foot: 600 hit points', 'Carrying: Pistol, Shotgun, Starburst (the level\'s alien weapon)']);
        /* the Comet's has no name of its own: the cell's */
        expect(bodyHarvestPack.describeState?.(bodyHarvestState(raw({ level: C.LEVEL_COMET, carried: [10] }), 0))).toEqual(['The Comet', 'Adam on foot: 600 hit points', 'Carrying: Alien weapon']);
        /* loading: no hit points, but the list is read */
        expect(bodyHarvestPack.describeState?.(bodyHarvestState(raw({ mode: C.GAMEPLAY_MODE_LOADING_LEVEL, carried: [2] }), 0))).toEqual(['Greece, 1916', 'Carrying: Pistol']);
        /* the frontend: the list isn't read, so nothing is said about it */
        expect(bodyHarvestPack.describeState?.(bodyHarvestState(raw({ mode: C.GAMEPLAY_MODE_FRONTEND, carried: null }), 0))).toEqual(['The title and file select']);
    });

    it.each([
        ['Adam at full health', raw(), { label: 'Greece, 1916', detail: 'Adam on foot', right: '600 HP', progressPct: 100, tone: 'normal' }],
        ['Adam low', raw({ vehicle: { ...ADAM, hitPoints: 150 } }), { label: 'Greece, 1916', detail: 'Adam on foot', right: '150 HP', progressPct: 25, tone: 'warning' }],
        /* a death's overshoot below 0 still draws an empty bar */
        ['Adam past dead', raw({ vehicle: { ...ADAM, hitPoints: -20 } }), { label: 'Greece, 1916', detail: 'Adam on foot', right: '-20 HP', progressPct: 0, tone: 'warning' }],
        /* a vehicle's full hit points aren't known: no bar, no warning */
        ['a vehicle', raw({ vehicle: { ...SOMEWHERE, typeIndex: 3, hitPoints: 100 } }), { label: 'Greece, 1916', detail: 'In a vehicle, fuel 49%', right: '100 HP' }],
        /* the HUD flashes the gauge at a quarter (5056) or less */
        ['a vehicle low on fuel', raw({ vehicle: { ...SOMEWHERE, typeIndex: 3, hitPoints: 100, fuel: 5056 } }), { label: 'Greece, 1916', detail: 'In a vehicle, fuel 25%', right: '100 HP', tone: 'warning' }],
        ['a vehicle just above it', raw({ vehicle: { ...SOMEWHERE, typeIndex: 3, hitPoints: 100, fuel: 5057 } }), { label: 'Greece, 1916', detail: 'In a vehicle, fuel 25%', right: '100 HP' }],
        ['a vehicle run dry', raw({ vehicle: { ...SOMEWHERE, typeIndex: 3, hitPoints: 100, fuel: 0 } }), { label: 'Greece, 1916', detail: 'In a vehicle, fuel 0%', right: '100 HP', tone: 'warning' }],
        ['the gaugeless type', raw({ vehicle: { ...SOMEWHERE, typeIndex: 0x13, hitPoints: 100, fuel: 0 } }), { label: 'Greece, 1916', detail: 'In a vehicle', right: '100 HP' }],
        ['a loading level', raw({ mode: C.GAMEPLAY_MODE_LOADING_LEVEL, level: C.LEVEL_JAVA }), { label: 'Java, 1941' }],
        ['the frontend', raw({ mode: C.GAMEPLAY_MODE_FRONTEND }), null],
    ])('shows %s in the status strip', (_what, r, view) => {
        expect(statusStrip(bodyHarvestState(r, 0))).toEqual(view);
    });

    it.each([
        ['where-next', raw(), raw({ mode: C.GAMEPLAY_MODE_FRONTEND })],
        ['low-hit-points', raw({ vehicle: { ...ADAM, hitPoints: 150 } }), raw({ vehicle: { ...ADAM, hitPoints: 151 } })],
        /* 0 hit points, as Adam dies: still in the level, and low */
        ['where-next', raw({ vehicle: { ...ADAM, hitPoints: 0 } }), raw({ mode: C.GAMEPLAY_MODE_LOADING_LEVEL })],
        ['low-hit-points', raw({ vehicle: { ...ADAM, hitPoints: 0 } }), raw()],
        /* a death's overshoot: still in the level */
        ['where-next', raw({ vehicle: { ...ADAM, hitPoints: -20 } }), raw({ mode: C.GAMEPLAY_MODE_FRONTEND })],
        /* a vehicle low in hit points isn't Adam low on health */
        ['low-hit-points', raw({ vehicle: { ...ADAM, hitPoints: 100 } }), raw({ vehicle: { ...SOMEWHERE, typeIndex: 1, hitPoints: 100 } })],
        ['low-fuel', raw({ vehicle: { ...SOMEWHERE, typeIndex: 1, hitPoints: 100, fuel: 5056 } }), raw({ vehicle: { ...SOMEWHERE, typeIndex: 1, hitPoints: 100, fuel: 5057 } })],
        ['low-fuel', raw({ vehicle: { ...SOMEWHERE, typeIndex: 1, hitPoints: 100, fuel: 0 } }), raw({ vehicle: { ...ADAM, fuel: 0 } })],
    ])('offers %s only when it applies', (id, applies, doesnt) => {
        const chip = bodyHarvestPack.catalogue.chips.find(c => c.id === id);
        if (!chip?.when) throw new Error(`the pack has a ${id} chip`);
        expect(evaluate(chip.when, bodyHarvestState(applies, 0))).toBe('met');
        expect(evaluate(chip.when, bodyHarvestState(doesnt, 0))).not.toBe('met');
    });
});
