import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS, SYMBOLS } from './addresses.js';
import { bodyHarvestPack, placeName } from './pack.js';
import { bodyHarvestSource, bodyHarvestState, LEVELS, MODES, UNDESCRIBED, type BodyHarvestRaw } from './source.js';
import { console64 } from '../fake-console.js';

const ADAM = { typeIndex: C.VEHICLE_TYPE_ON_FOOT, hitPoints: 600 };
const raw = (change: Partial<BodyHarvestRaw> = {}): BodyHarvestRaw => ({
    mode: C.GAMEPLAY_MODE_NORMAL,
    level: C.LEVEL_GREECE,
    vehicle: ADAM,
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
        expect(bodyHarvestState(raw({ vehicle: { typeIndex: 1, hitPoints: 186 } }), 0).counters).toEqual({ hitPoints: 186, onFoot: 0 });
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
        expect(bodyHarvestState(raw({ vehicle: { typeIndex: 3, hitPoints: 250 } }), 0).counters).toEqual({ hitPoints: 250, onFoot: 0 });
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
        const state = bodyHarvestSource.createSession(c.memory)?.poll();
        expect([state?.phase, state?.locationId, state?.counters]).toEqual(['in_stage', 'java', { hitPoints: 0x123, onFoot: 0 }]);
        /* a stray high byte: read as one byte, this would pass as Java */
        c.write(SYMBOLS.currentLevel, 4, 0x01000002);
        expect(() => bodyHarvestSource.createSession(c.memory)?.poll()).toThrow(/currentLevel is 16777218/);
    });

    it('refuses a vehicle pointer it cannot follow, as the read is wrong', () => {
        const c = console64('NBHE.0');
        c.write(SYMBOLS.gameplayMode, 4, C.GAMEPLAY_MODE_NORMAL);
        c.write(SYMBOLS.currentLevel, 4, C.LEVEL_GREECE);
        /* past the fake console's 8 MB */
        c.write(SYMBOLS.D_80052B34, 4, 0x80fffff0 | 0);
        expect(() => bodyHarvestSource.createSession(c.memory)?.poll()).toThrow(/D_80052B34 is 0x80fffff0, not a readable VehicleInstance/);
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
        expect(bodyHarvestPack.describeState?.(bodyHarvestState(raw({ vehicle: { typeIndex: 3, hitPoints: 250 } }), 0))).toEqual(['Greece, 1916', 'In a vehicle: 250 hit points']);
        expect(() => placeName('mars')).toThrow(/not a Body Harvest place/);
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
        ['low-hit-points', raw({ vehicle: { ...ADAM, hitPoints: 100 } }), raw({ vehicle: { typeIndex: 1, hitPoints: 100 } })],
    ])('offers %s only when it applies', (id, applies, doesnt) => {
        const chip = bodyHarvestPack.catalogue.chips.find(c => c.id === id);
        if (!chip?.when) throw new Error(`the pack has a ${id} chip`);
        expect(evaluate(chip.when, bodyHarvestState(applies, 0))).toBe('met');
        expect(evaluate(chip.when, bodyHarvestState(doesnt, 0))).not.toBe('met');
    });
});
