import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, SYMBOLS } from './addresses.js';
import { placeName, stadiumPack } from './pack.js';
import { MODES, UNREACHED, stadiumSource, stadiumState } from './source.js';
import { console64 } from '../fake-console.js';

const at = (gameState: number) => {
    const state = stadiumState(gameState, 0);
    return [state.phase, state.locationId];
};

describe('Pokémon Stadium', () => {
    it("follows the 5014S replay's states: the title, the main menu, area select, Gym Leader Castle's menus", () => {
        /* the watch on gCurrentGameState changed at frames 254, 416, 569 and 768 */
        expect([2, 4, 0x10, 0x27].map(at)).toEqual([
            ['title', 'title'],
            ['menu', 'menu-select'],
            ['menu', 'area-select'],
            /* the castle's own menus until a battle loads (battle.test.ts) */
            ['menu', 'gym-leader-castle'],
        ]);
    });

    it.each([
        [C.STATE_N64_LOGO_INTRO, 'title', 'intro'],
        [C.STATE_FAST_N64_LOGO, 'title', 'intro'],
        [C.STATE_OPTIONS, 'menu', 'options'],
        [C.STATE_GALLERY, 'in_stage', 'gallery'],
        [C.STATE_EVENT_BATTLE, 'menu', 'event-battle'],
        [C.STATE_BATTLE_FROM_EVENT, 'menu', 'event-battle'],
        [C.STATE_STADIUM_MENU, 'menu', 'stadium'],
        [C.STATE_FREE_BATTLE, 'menu', 'free-battle'],
        [C.STATE_VS_MEWTWO, 'menu', 'vs-mewtwo'],
        [C.STATE_KIDS_CLUB, 'in_stage', 'kids-club'],
        [C.STATE_VICTORY_PALACE, 'in_stage', 'victory-palace'],
        [C.STATE_POKEMON_LAB, 'in_stage', 'pokemon-lab'],
        [C.STATE_GB_TOWER, 'in_stage', 'gb-tower'],
        [C.STATE_BATTLE_NOW_1P, 'menu', 'battle-now'],
        [C.STATE_BATTLE_NOW_2P, 'menu', 'battle-now'],
    ])('reads state %s as %s at %s', (gameState, phase, place) => {
        expect(at(gameState)).toEqual([phase, place]);
        /* the pack reads no item list anywhere: inventory is left out (not tracked), not "holds nothing" */
        expect(stadiumState(gameState, 0)).not.toHaveProperty('inventory');
    });

    it('refuses a state the retail game never enters, or one the decomp has no name for', () => {
        for (const unreached of [
            C.STATE_N64DD_BOOT_UNUSED,
            C.STATE_STUBBED_DEBUG,
            C.STATE_FAST_BATTLE,
            C.STATE_KIDS_CLUB_TITLE,
        ]) {
            expect(() => stadiumState(unreached, 0)).toThrow(/never enters/);
        }
        expect(() => stadiumState(0x14, 0)).toThrow(/0x14: not a state the decomp names/);
        /* a word with the top bit set, as a bad read gives: named as the raw word */
        expect(() => stadiumState(-1, 0)).toThrow(/0xffffffff: not a state the decomp names/);
        /* 0 isn't a state: the game never writes it (poll reads it as nothing yet) */
        expect(() => stadiumState(0, 0)).toThrow(/0x0: not a state/);
    });

    it('places every state the decomp names, or names it as one the retail game never enters', () => {
        for (const [name, value] of Object.entries(C)) {
            const known = MODES.has(value) || UNREACHED.includes(value);
            expect(known, `${name} (0x${value.toString(16)})`).toBe(true);
        }
    });

    it('polls NPOE.0 memory: gCurrentGameState as a big-endian s32', () => {
        const c = console64('NPOE.0');
        c.write(SYMBOLS.gCurrentGameState, 4, C.STATE_GYM_LEADER_CASTLE);
        expect(stadiumSource.createSession(c.memory)?.poll()?.locationId).toBe('gym-leader-castle');
        /* a stray high byte: read as one byte, this would pass as Gym Leader Castle */
        c.write(SYMBOLS.gCurrentGameState, 4, 0x01000027);
        expect(() => stadiumSource.createSession(c.memory)?.poll()).toThrow(/0x1000027/);
    });

    it('polls nothing while memory cannot be read, or before the game is in RAM', () => {
        const memory = { ...console64('NPOE.0').memory, read: () => null };
        expect(stadiumSource.createSession(memory)?.poll()).toBeNull();
        /* the replays' power-on: gCurrentGameState reads 0 until IPL3 copies .data */
        expect(stadiumSource.createSession(console64('NPOE.0').memory)?.poll()).toBeNull();
    });

    it('names every place the source reports, for the AI', () => {
        for (const s of MODES.keys()) expect(stadiumPack.describeState?.(stadiumState(s, 0))).toHaveLength(1);
        expect(stadiumPack.describeState?.(stadiumState(0x27, 0))).toEqual(['Gym Leader Castle']);
        expect(() => placeName('pokemon-center')).toThrow(/not a Pokémon Stadium place/);
    });

    it.each([
        ['gym-leader-tips', C.STATE_GYM_LEADER_CASTLE, C.STATE_AREA_SELECT],
        ['mewtwo-tips', C.STATE_VS_MEWTWO, C.STATE_GYM_LEADER_CASTLE],
    ])('offers %s only in its mode', (id, inMode, elsewhere) => {
        const chip = stadiumPack.catalogue.chips.find(c => c.id === id);
        if (!chip?.when) throw new Error(`the pack has a ${id} chip`);
        expect(evaluate(chip.when, stadiumState(inMode, 0))).toBe('met');
        expect(evaluate(chip.when, stadiumState(elsewhere, 0))).toBe('unmet');
    });
});
