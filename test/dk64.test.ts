import { describe, expect, it } from 'vitest';
import { dk64Source, dk64State, type Dk64Raw } from '../plugin/donkey-kong-64/source.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from '../plugin/donkey-kong-64/addresses.js';
import { findMap, getWorld, MAP_COUNT, MAPS, PLACES, WORLDS } from '../plugin/donkey-kong-64/maps.js';
import { dk64Pack, kongName, placeName } from '../plugin/donkey-kong-64/pack.js';
import { console64 } from './console.js';

const JAPES = 0;
const BONUS = 9;
const CUTSCENES = 11;
const SHOPS = 13;
/* a map enum MapId doesn't name, in Jungle Japes (gMapHubWorldIndex[0x0C] is 0) */
const UNNAMED_JAPES_MAP = 0x0c;

/* kong k's golden bananas in world w: DK 3 and Diddy 2 in Japes, Chunky 1 in the factory */
const bananas = Array.from({ length: 5 }, (_, k) =>
    Array.from({ length: 14 }, (_, w) => (w === JAPES ? [3, 2, 0, 0, 0][k] ?? 0 : k === 4 && w === 2 ? 1 : 0)),
);

/* Diddy in Jungle Japes with 3 of 4 health pips, 25 coins and 6 golden bananas */
const RAW: Dk64Raw = {
    map: C.MAP_JUNGLE_JAPES,
    world: JAPES,
    gameMode: C.GAME_MODE_PLAY,
    menuMode: 6,
    pauseFlags: 0,
    renderFlags: 0,
    fadeProgress: 0,
    playerCount: 1,
    character: C.CHARACTER_DIDDY,
    inventory: {
        health: 3,
        melons: 1,
        ammo: 40,
        throwAmmo: 12,
        abilityEnergy: 151,
        cameraFilm: 5,
        coins: [10, 25, 0, 0, 0, 0, 0, 0],
        goldenBananas: bananas,
    },
    player: { x: 1200, y: 286, z: -450, yaw: 1024 },
};

describe('Donkey Kong 64', () => {
    it('names 126 of the 221 maps, each once, and refuses a map past them', () => {
        expect(MAPS).toHaveLength(126);
        expect(new Set(MAPS.map(m => m.id)).size).toBe(MAPS.length);
        expect(new Set(MAPS.map(m => m.slug)).size).toBe(MAPS.length);
        expect(MAPS.every(m => m.id < MAP_COUNT)).toBe(true);
        expect(findMap(UNNAMED_JAPES_MAP)).toBeUndefined();
        expect(() => findMap(MAP_COUNT)).toThrow(/past gMapLevelSettings/);
        expect(() => getWorld(14)).toThrow(/world index 14/);
    });

    it("places the kong in play, facing by his 12-bit yaw, with the HUD's counts", () => {
        expect(dk64State(RAW, 0)).toMatchObject({
            phase: 'in_stage',
            locationId: 'jungle-japes',
            position: { x: 1200, y: 286, z: -450, headingDeg: 90 },
            counters: {
                kong: C.CHARACTER_DIDDY,
                health: 3,
                healthMax: 4,
                melons: 1,
                coins: 25,
                ammo: 40,
                oranges: 12,
                crystals: 2,
                film: 5,
                goldenBananas: 6,
            },
        });
    });

    it.each([
        ['boot, before the first map loads (gCurrentMap is BSS)', { map: 0 }, null],
        /* TAS replay (7165S): the frames a map loads behind a held black screen, kong not yet placed */
        ['a map loading behind a black screen', { renderFlags: 0x09, fadeProgress: 31 }, { phase: 'loading', locationId: 'jungle-japes', position: null, counters: {} }],
        ['a fade that has not reached black', { renderFlags: 0x09, fadeProgress: 30 }, { phase: 'in_stage' }],
        ['a transition', { gameMode: C.GAME_MODE_TRANSITION }, { phase: 'loading', locationId: 'jungle-japes', position: null, counters: {} }],
        ['the startup screens', { map: C.MAP_STARTUP, world: CUTSCENES }, { phase: 'title', locationId: 'startup', position: null }],
        /* live: the attract demo plays DK through Jungle Japes */
        ['the attract demo', { menuMode: 3 }, { phase: 'menu', locationId: 'menus', position: null, counters: {} }],
        ['the main menu', { map: C.MAP_MAIN_MENU, world: SHOPS }, { phase: 'menu', locationId: 'main-menu', position: null }],
        /* review: a named cutscene map keeps its own place */
        ['the opening story', { map: C.MAP_INTRO_STORY, world: CUTSCENES }, { phase: 'cutscene', locationId: 'intro-story', position: null }],
        ['an unnamed cutscene map', { map: 0x98, world: CUTSCENES }, { phase: 'cutscene', locationId: 'cutscene-elsewhere', position: null }],
        ['a camera path in the level', { gameMode: C.GAME_MODE_CAM_PATH }, { phase: 'cutscene', locationId: 'jungle-japes', position: null }],
        ['a cutscene holding the screen', { renderFlags: 0x10 }, { phase: 'cutscene', locationId: 'jungle-japes', position: null }],
        ['the pause menu', { pauseFlags: 0x3 }, { phase: 'paused', locationId: 'jungle-japes', counters: { health: 3 } }],
        ['a map the enum does not name', { map: UNNAMED_JAPES_MAP }, { phase: 'in_stage', locationId: 'jungle-japes-elsewhere' }],
        ['a bonus barrel', { map: C.MAP_BIG_BUG_BASH_1, world: BONUS }, { locationId: 'big-bug-bash-1' }],
        ['a shop', { map: C.MAP_FUNKYS_STORE, world: SHOPS }, { phase: 'in_stage', locationId: 'funkys-store' }],
        ['the arcade game', { map: C.MAP_ARCADE, world: 12, gameMode: C.GAME_MODE_ARCADE }, { phase: 'in_stage', locationId: 'arcade', position: null, counters: {} }],
        ['no player actor yet', { player: null }, { phase: 'in_stage', position: null, counters: {} }],
        ['multiplayer, at 10 pips a melon', { map: C.MAP_BATTLE_ARENA, world: 10, playerCount: 2, character: C.CHARACTER_KRUSHA }, { variant: 'multiplayer', counters: { kong: C.CHARACTER_KRUSHA, healthMax: 10, coins: 0 } }],
    ] as const)('reads %s', (_, change, expected) => {
        const state = dk64State({ ...RAW, ...change }, 0);
        if (expected === null) expect(state).toBeNull();
        else expect(state).toMatchObject(expected);
    });

    it('shows no coins as Rambi or Enguarde, whose rows the kong inside does not use', () => {
        for (const character of [C.CHARACTER_RAMBI, C.CHARACTER_ENGUARDE]) {
            const state = dk64State({ ...RAW, character }, 0);
            expect(state?.counters).not.toHaveProperty('coins');
            expect(state?.counters?.kong).toBe(character);
        }
    });

    it('counts crystal coconuts as the HUD does: energy over 150, rounded up', () => {
        const crystals = (abilityEnergy: number) => dk64State({ ...RAW, inventory: { ...RAW.inventory, abilityEnergy } }, 0)?.counters?.crystals;
        expect(crystals(0)).toBe(0);
        expect(crystals(150)).toBe(1);
        expect(crystals(151)).toBe(2);
    });

    it('refuses values the game never holds, as the read is wrong', () => {
        expect(() => dk64State({ ...RAW, map: MAP_COUNT }, 0)).toThrow(/map 221/);
        expect(() => dk64State({ ...RAW, world: 14 }, 0)).toThrow(/world index 14/);
        expect(() => dk64State({ ...RAW, gameMode: 2 }, 0)).toThrow(/gGameMode 2/);
        expect(() => dk64State({ ...RAW, character: 8 }, 0)).toThrow(/character 8/);
        /* review: the menu mode, player count and banana table are bounded like the rest */
        expect(() => dk64State({ ...RAW, menuMode: 15 }, 0)).toThrow(/gMenuCurrentMode 15/);
        expect(() => dk64State({ ...RAW, playerCount: 5 }, 0)).toThrow(/gPlayerCount 5/);
        expect(() => dk64State({ ...RAW, inventory: { ...RAW.inventory, goldenBananas: [] } }, 0)).toThrow(/golden bananas must be/);
        expect(dk64State({ ...RAW, menuMode: 14, playerCount: 4 }, 0)).not.toBeNull();
    });

    it('names every place the source can emit, and describes it for the AI', () => {
        for (let map = 1; map < MAP_COUNT; map++)
            for (const w of WORLDS) {
                const state = dk64State({ ...RAW, map, world: w.index }, 0);
                if (!state) throw new Error('no state');
                expect(placeName(state.locationId)).toBeTruthy();
            }
        expect(() => placeName('nowhere')).toThrow(/not a place/);
        /* review: every place the pack names is one the source can send */
        const sent = new Set<string>();
        for (let map = 1; map < MAP_COUNT; map++)
            for (const w of WORLDS)
                for (const menuMode of [6, 3]) sent.add(dk64State({ ...RAW, map, world: w.index, menuMode }, 0)?.locationId ?? '');
        expect([...sent].sort()).toEqual(Object.keys(PLACES).sort());
        expect(() => kongName(9)).toThrow(/character 9/);
        const state = dk64State(RAW, 0);
        if (!state) throw new Error('no state');
        expect(dk64Pack.describeState?.(state)).toEqual(['Jungle Japes', 'Diddy Kong: 3/4 health, 25 coins, 6 golden bananas']);
        expect(dk64Pack.describeState?.({ ...state, counters: {} })).toEqual(['Jungle Japes']);
        expect(() => dk64Pack.describeState?.({ ...state, counters: { kong: 0 } })).toThrow(/health and golden bananas/);
    });

    it("reads the console at the decomp's addresses, through the player pointer", () => {
        const c = console64('NDOE.0');
        const actor = 0x80300000;
        const inv = S.gPlayerInventoryTable;
        const chunky = inv + O['PlayerInventory.kong'] + C.CHARACTER_CHUNKY * SIZES.KongInventory;
        c.write(S.gCurrentMap, 4, C.MAP_CREEPY_CASTLE);
        c.write(S.gMapHubWorldIndex + C.MAP_CREEPY_CASTLE, 1, 6);
        c.write(S.gGlobalPauseFlags, 4, 0x2);
        c.write(S.gPlayerCount, 1, 1);
        c.write(S.gPlayerCharacterId, 1, C.CHARACTER_CHUNKY);
        c.write(inv + O['PlayerInventory.health'], 1, 7);
        c.write(inv + O['PlayerInventory.melons'], 1, 2);
        c.write(inv + O['PlayerInventory.ammo'], 2, 100);
        c.write(chunky + O['KongInventory.coins'], 2, 321);
        c.write(chunky + O['KongInventory.goldenBananas'] + 6 * 2, 2, 4);
        c.write(S.gPrimaryPlayerActor, 4, actor);
        c.writeFloat(actor + O['Actor.x'], -300);
        c.writeFloat(actor + O['Actor.y'], 25);
        c.writeFloat(actor + O['Actor.z'], 1400);
        c.write(actor + O['Actor.yaw'], 2, 0x800);
        expect(dk64Source.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'paused',
            locationId: 'creepy-castle',
            position: { x: -300, y: 25, z: 1400, headingDeg: 180 },
            counters: { kong: C.CHARACTER_CHUNKY, health: 7, healthMax: 8, ammo: 100, coins: 321, goldenBananas: 4 },
        });
    });

    it('refuses a player pointer outside RDRAM, as the read is wrong', () => {
        const c = console64('NDOE.0');
        c.write(S.gCurrentMap, 4, C.MAP_DK_ISLES);
        c.write(S.gPrimaryPlayerActor, 4, 0x00001234);
        expect(() => dk64Source.createSession(c.memory)?.poll()).toThrow(/outside RDRAM/);
    });

    it('reads no state from a console still at its zeros', () => {
        expect(dk64Source.createSession(console64('NDOE.0').memory)?.poll()).toBeNull();
    });
});
