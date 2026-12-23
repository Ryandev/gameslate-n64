import { describe, expect, it, vi } from 'vitest';
import { dk64Source, dk64State, type Dk64Raw } from './source.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { getMap, getWorld, ID_ONLY_PLACES, ID_SLUG, LOADABLE_MAP_COUNT, MAP_COUNT, MAPS, PLACES, WORLDS } from './maps.js';
import { dk64Pack, placeName } from './pack.js';
import { console64 } from '../fake-console.js';
import { Bytes } from '@gameslate/sdk';
import { KEY_FLAGS, KONG_FLAGS, SAVE_ITEMS, SLOT_BUFFER_BYTES } from './save.js';

const JAPES = 0;
const BONUS = 9;
const CUTSCENES = 11;
const SHOPS = 13;
const ISLES = 7;
const HELM = 8;
/* a map enum MapId doesn't name, in Jungle Japes (gMapHubWorldIndex[0x0C] is 0) */
const UNNAMED_JAPES_MAP = 0x0c;

/* kong k's golden bananas in world w: DK 3 and Diddy 2 in Japes, Chunky 1 in the factory */
const bananas = Array.from({ length: 5 }, (_, k) =>
    Array.from({ length: 14 }, (_, w) => (w === JAPES ? [3, 2, 0, 0, 0][k] ?? 0 : k === 4 && w === 2 ? 1 : 0)),
);

const perKongWorld = () => Array.from({ length: 5 }, () => Array.from({ length: 14 }, () => 0));

/* file 0 in sector 0: Diddy freed, Key 1 and two banana medals (flags 0x225, 0x226) */
const US_MODELS = 1700;
const saveBuffer = new Uint8Array(SLOT_BUFFER_BYTES);
for (const flag of [KONG_FLAGS.diddy, KEY_FLAGS[0], 0x225, 0x226]) saveBuffer[flag >> 3] = (saveBuffer[flag >> 3] ?? 0) | (1 << (flag & 7));
const SAVE = { modelCount: US_MODELS, currentSlot: 0, sectors: [0, 1, 2, 3], buffer: new Bytes(saveBuffer) };

/*
 * The file's counts per level and kong, from `bananas` above: golden bananas for the seven levels
 * and DK Isles (world 7), coloured bananas (none here) for the seven levels.
 */
const KONG_IDS = ['dk', 'diddy', 'lanky', 'tiny', 'chunky'];
const LEVEL_IDS = ['jungle-japes', 'angry-aztec', 'frantic-factory', 'gloomy-galleon', 'fungi-forest', 'crystal-caves', 'creepy-castle'];
const zeroes = (prefix: string, levels: readonly string[]) => Object.fromEntries(levels.flatMap(l => [[`${prefix}-${l}`, 0], ...KONG_IDS.map(k => [`${prefix}-${l}-${k}`, 0])]));
const LEVEL_COUNTS = {
    ...zeroes('gb', [...LEVEL_IDS, 'dk-isles']),
    ...zeroes('cb', LEVEL_IDS),
    'gb-jungle-japes-dk': 3,
    'gb-jungle-japes-diddy': 2,
    'gb-jungle-japes': 5,
    'gb-frantic-factory-chunky': 1,
    'gb-frantic-factory': 1,
};

/* the save's totals for the file below, sent through loads and cutscenes */
const FILE_TOTALS = { keys: 1, crowns: 0, medals: 2, fairies: 0, blueprints: 0, ...LEVEL_COUNTS };
/* the two medals the save holds, flags 0x225 and 0x226: Japes' first two kongs */
/* in a level, the file's totals say which one, for its chip */
const IN_JAPES = { ...FILE_TOTALS, level: JAPES };
const FILE_ITEMS = ['key-1', 'kong-diddy', 'medal-jungle-japes-dk', 'medal-jungle-japes-diddy'];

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
        coloredBananas: perKongWorld(),
        bananasDelivered: perKongWorld(),
        bought: { moveLevel: [0, 0, 0, 0, 0], weaponFlags: [0, 0, 0, 0, 0], instrumentFlags: [0, 0, 0, 0, 0], slamLevel: 0, ammoBeltLevel: 0 },
    },
    player: { x: 1200, y: 286, z: -450, yaw: 1024 },
    save: SAVE,
    actors: null,
};

describe('Donkey Kong 64', () => {
    it('gives each map the game loads a place of its own, and refuses any other id', () => {
        expect(MAPS.map(m => m.id)).toEqual(Array.from({ length: LOADABLE_MAP_COUNT }, (_, i) => i));
        expect(new Set(MAPS.map(m => m.slug)).size).toBe(LOADABLE_MAP_COUNT);
        /* the 126 the enum names keep their slugs; the rest are slugged by id */
        expect(MAPS.filter(m => !ID_SLUG.test(m.slug))).toHaveLength(126);
        expect(getMap(C.MAP_JUNGLE_JAPES)).toEqual({ id: C.MAP_JUNGLE_JAPES, slug: 'jungle-japes', name: 'Jungle Japes', idOnly: false });
        expect(getMap(UNNAMED_JAPES_MAP)).toEqual({ id: UNNAMED_JAPES_MAP, slug: 'map-0c', name: 'map 0x0C', idOnly: true });
        expect(getMap(0x0b)).toEqual({ id: 0x0b, slug: 'map-0b', name: 'a bonus stage (map 0x0B)', idOnly: false });
        /* id-slugged is not id-only: the bonus stages and 0x98 are described */
        expect(ID_ONLY_PLACES.has('map-0c')).toBe(true);
        for (const slug of ['map-03', 'map-98', 'jungle-japes', 'menus']) expect(ID_ONLY_PLACES.has(slug)).toBe(false);
        /* the five slots past the loadable maps crash the game, so reading one is a wrong read */
        expect(() => getMap(LOADABLE_MAP_COUNT)).toThrow(/map 216 is not one the game loads/);
        expect(() => getMap(MAP_COUNT - 1)).toThrow(/map 220 is not one/);
        expect(() => getMap(-1)).toThrow(/map -1 is not one/);
        expect(() => getMap(1.5)).toThrow(/map 1.5 is not one/);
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
                keys: 1,
                medals: 2,
                crowns: 0,
                fairies: 0,
                blueprints: 0,
                'gb-jungle-japes-diddy': 2,
            },
            inventory: FILE_ITEMS,
        });
    });

    it("shows the file's totals only while a file is played", () => {
        /* review: a load or cutscene inside the file keeps its keys and totals; only the kong's own counts go */
        for (const [change, totals] of [
            [{ gameMode: C.GAME_MODE_TRANSITION }, IN_JAPES],
            [{ map: C.MAP_INTRO_STORY, world: CUTSCENES }, FILE_TOTALS],
        ] as const) {
            const state = dk64State({ ...RAW, ...change }, 0);
            expect(state?.inventory).toEqual(FILE_ITEMS);
            expect(state?.counters).toEqual(totals);
        }
        /* multiplayer plays on a scratch slot; the menus come before a file is chosen */
        const multi = dk64State({ ...RAW, map: C.MAP_BATTLE_ARENA, world: 10, playerCount: 2 }, 0);
        expect(multi?.counters).not.toHaveProperty('keys');
        /* the file's items aren't read off a file: left out (not tracked), not "none held" */
        expect(multi).not.toHaveProperty('inventory');
        const menu = dk64State({ ...RAW, map: C.MAP_MAIN_MENU, world: SHOPS }, 0);
        expect(menu).not.toHaveProperty('inventory');
        /* review: no world on the menus, where "World: a shop" would reach the AI's LIVE_STATE */
        expect(menu?.counters).toEqual({});
        expect(dk64State({ ...RAW, menuMode: 3 }, 0)).not.toHaveProperty('inventory');
        /* the save isn't checked where it isn't shown: a sector table the game never holds goes unread before a file */
        expect(dk64State({ ...RAW, map: C.MAP_STARTUP, world: CUTSCENES, save: { ...SAVE, sectors: [0, 0, 0, 0] } }, 0)).toMatchObject({ phase: 'title' });
        expect(() => dk64State({ ...RAW, save: { ...SAVE, sectors: [0, 0, 0, 0] } }, 0)).toThrow(/gEepromSectorSlot/);
    });

    it("streams the file's slot as a flag set while a file is played, and none outside one", () => {
        const slot = dk64State(RAW, 0)?.flagSets?.file;
        /* file 0 in sector 0: the slot's 0x1AC bytes, with Diddy's flag (0x06) in byte 0 */
        expect(slot).toHaveLength(0x1ac);
        expect(slot?.[0]).toBe(1 << KONG_FLAGS.diddy);
        expect(slot?.[KEY_FLAGS[0] >> 3]).toBe(1 << (KEY_FLAGS[0] & 7));
        /* unknown, not empty: the menus, the demo and multiplayer play no file */
        for (const change of [{ map: C.MAP_MAIN_MENU, world: SHOPS }, { menuMode: 3 }, { map: C.MAP_BATTLE_ARENA, world: 10, playerCount: 2 }]) {
            expect(dk64State({ ...RAW, ...change }, 0)).not.toHaveProperty('flagSets');
        }
    });

    it.each([
        ['boot, before the first map loads (gCurrentMap is BSS)', { map: 0 }, null],
        /* TAS replay (7165S): the frames a map loads behind a held black screen, kong not yet placed */
        ['a map loading behind a black screen', { renderFlags: 0x09, fadeProgress: 31 }, { phase: 'loading', locationId: 'jungle-japes', position: null }],
        ['a fade that has not reached black', { renderFlags: 0x09, fadeProgress: 30 }, { phase: 'in_stage' }],
        ['a transition', { gameMode: C.GAME_MODE_TRANSITION }, { phase: 'loading', locationId: 'jungle-japes', position: null }],
        ['the startup screens', { map: C.MAP_STARTUP, world: CUTSCENES }, { phase: 'title', locationId: 'startup', position: null }],
        /* live: the attract demo plays DK through Jungle Japes */
        ['the attract demo', { menuMode: 3 }, { phase: 'menu', locationId: 'menus', position: null }],
        ['the main menu', { map: C.MAP_MAIN_MENU, world: SHOPS }, { phase: 'menu', locationId: 'main-menu', position: null }],
        /* review: a named cutscene map keeps its own place */
        ['the opening story', { map: C.MAP_INTRO_STORY, world: CUTSCENES }, { phase: 'cutscene', locationId: 'intro-story', position: null }],
        ['a cutscene map the enum does not name', { map: 0x98, world: CUTSCENES }, { phase: 'cutscene', locationId: 'map-98', position: null }],
        ['a camera path in the level', { gameMode: C.GAME_MODE_CAM_PATH }, { phase: 'cutscene', locationId: 'jungle-japes', position: null }],
        ['a cutscene holding the screen', { renderFlags: 0x10 }, { phase: 'cutscene', locationId: 'jungle-japes', position: null }],
        ['the pause menu', { pauseFlags: 0x3 }, { phase: 'paused', locationId: 'jungle-japes', counters: { health: 3 } }],
        ['a map the enum does not name, at its own place', { map: UNNAMED_JAPES_MAP }, { phase: 'in_stage', locationId: 'map-0c' }],
        ['a bonus barrel', { map: C.MAP_BIG_BUG_BASH_1, world: BONUS }, { locationId: 'big-bug-bash-1' }],
        ['a shop', { map: C.MAP_FUNKYS_STORE, world: SHOPS }, { phase: 'in_stage', locationId: 'funkys-store' }],
        ['the arcade game', { map: C.MAP_ARCADE, world: 12, gameMode: C.GAME_MODE_ARCADE }, { phase: 'in_stage', locationId: 'arcade', position: null }],
        ['no player actor yet', { player: null }, { phase: 'in_stage', position: null }],
        ['multiplayer, at 10 pips a melon', { map: C.MAP_BATTLE_ARENA, world: 10, playerCount: 2, character: C.CHARACTER_KRUSHA }, { variant: 'multiplayer', counters: { kong: C.CHARACTER_KRUSHA, healthMax: 10, coins: 0 } }],
    ] as const)('reads %s', (_, change, expected) => {
        const state = dk64State({ ...RAW, ...change }, 0);
        if (expected === null) expect(state).toBeNull();
        else expect(state).toMatchObject(expected);
    });

    /* review: toMatchObject took counters: {} as "anything"; these are exact */
    it.each([
        ['a map loading behind a black screen', { renderFlags: 0x09, fadeProgress: 31 }, IN_JAPES],
        ['a transition', { gameMode: C.GAME_MODE_TRANSITION }, IN_JAPES],
        ['the arcade game', { map: C.MAP_ARCADE, world: 12, gameMode: C.GAME_MODE_ARCADE }, FILE_TOTALS],
        ['no player actor yet', { player: null }, IN_JAPES],
        /* the world goes only with a map known by its id alone: it reaches the AI's LIVE_STATE too */
        ['the attract demo', { menuMode: 3 }, {}],
        ['the main menu', { map: C.MAP_MAIN_MENU, world: SHOPS }, {}],
        ['a bonus stage known by its id', { map: 0x03, world: BONUS, gameMode: C.GAME_MODE_TRANSITION }, FILE_TOTALS],
        ['a cutscene known by its id', { map: 0x98, world: CUTSCENES }, FILE_TOTALS],
        ['an id-only map, with the world the game reports', { map: UNNAMED_JAPES_MAP, gameMode: C.GAME_MODE_TRANSITION }, { world: JAPES, ...IN_JAPES }],
        ['an id-only map in the demo, which is the menus', { map: UNNAMED_JAPES_MAP, menuMode: 3 }, {}],
        /* a lobby's own world is the level it opens on, but it lies in DK Isles (gWorldLobbyMaps), as its pins count */
        ['the Jungle Japes lobby', { map: C.MAP_JUNGLE_JAPES_LOBBY, world: JAPES, gameMode: C.GAME_MODE_TRANSITION }, { ...FILE_TOTALS, level: ISLES }],
        ['the Hideout Helm lobby', { map: C.MAP_HIDEOUT_HELM_LOBBY, world: HELM, gameMode: C.GAME_MODE_TRANSITION }, { ...FILE_TOTALS, level: ISLES }],
        ['Hideout Helm', { map: C.MAP_HIDEOUT_HELM, world: HELM, gameMode: C.GAME_MODE_TRANSITION }, { ...FILE_TOTALS, level: HELM }],
    ] as const)('sends exactly these counters for %s', (_, change, counters) => {
        expect(dk64State({ ...RAW, ...change }, 0)?.counters).toEqual(counters);
    });

    it('shows no coins as Rambi or Enguarde, whose rows the kong inside does not use', () => {
        for (const character of [C.CHARACTER_RAMBI, C.CHARACTER_ENGUARDE]) {
            const state = dk64State({ ...RAW, character }, 0);
            expect(state?.counters).not.toHaveProperty('coins');
            expect(state?.counters?.kong).toBe(character);
        }
    });

    it("shows a hacked character past enum CharacterId by its raw value, keeping the rest of the state (HACKED-02, decided 2026-12-17)", () => {
        const state = dk64State({ ...RAW, character: 9 }, 0);
        if (!state) throw new Error('no state');
        expect(state.counters?.kong).toBe(9);
        expect(state.counters).not.toHaveProperty('coins');
        expect(state.counters?.goldenBananas).toBe(dk64State(RAW, 0)?.counters?.goldenBananas);
        expect(dk64Pack.describeState?.(state)).toEqual(['Jungle Japes', 'character #9: 3/4 health, 6 golden bananas']);
    });

    it('counts crystal coconuts as the HUD does: energy over 150, rounded up', () => {
        const crystals = (abilityEnergy: number) => dk64State({ ...RAW, inventory: { ...RAW.inventory, abilityEnergy } }, 0)?.counters?.crystals;
        expect(crystals(0)).toBe(0);
        expect(crystals(150)).toBe(1);
        expect(crystals(151)).toBe(2);
    });

    it('refuses values the game never holds, as the read is wrong', () => {
        expect(() => dk64State({ ...RAW, map: MAP_COUNT }, 0)).toThrow(/map 221/);
        expect(() => dk64State({ ...RAW, map: LOADABLE_MAP_COUNT }, 0)).toThrow(/map 216/);
        expect(() => dk64State({ ...RAW, world: 14 }, 0)).toThrow(/world index 14/);
        expect(() => dk64State({ ...RAW, gameMode: 2 }, 0)).toThrow(/gGameMode 2/);
        /* review: the menu mode, player count and banana table are bounded like the rest */
        expect(() => dk64State({ ...RAW, menuMode: 15 }, 0)).toThrow(/gMenuCurrentMode 15/);
        expect(() => dk64State({ ...RAW, playerCount: 5 }, 0)).toThrow(/gPlayerCount 5/);
        expect(() => dk64State({ ...RAW, inventory: { ...RAW.inventory, goldenBananas: [] } }, 0)).toThrow(/golden bananas must be/);
        expect(() => dk64State({ ...RAW, inventory: { ...RAW.inventory, coloredBananas: perKongWorld().slice(1) } }, 0)).toThrow(/coloured bananas must be 5 kongs × 14 worlds/);
        expect(() => dk64State({ ...RAW, inventory: { ...RAW.inventory, bananasDelivered: perKongWorld().map((row, k) => (k === 4 ? row.slice(1) : row)) } }, 0)).toThrow(/delivered bananas must be 5 kongs × 14 worlds/);
        expect(dk64State({ ...RAW, menuMode: 14, playerCount: 4 }, 0)).not.toBeNull();
    });

    it('names every place the source can emit, and describes it for the AI', () => {
        for (let map = 1; map < LOADABLE_MAP_COUNT; map++)
            for (const w of WORLDS) {
                const state = dk64State({ ...RAW, map, world: w.index }, 0);
                if (!state) throw new Error('no state');
                expect(placeName(state.locationId)).toBeTruthy();
            }
        expect(() => placeName('nowhere')).toThrow(/not a place/);
        /* review: every place the pack names is one the source can send */
        const sent = new Set<string>();
        for (let map = 1; map < LOADABLE_MAP_COUNT; map++)
            for (const w of WORLDS)
                for (const menuMode of [6, 3]) sent.add(dk64State({ ...RAW, map, world: w.index, menuMode }, 0)?.locationId ?? '');
        expect([...sent].sort()).toEqual(Object.keys(PLACES).sort());
        const state = dk64State(RAW, 0);
        if (!state) throw new Error('no state');
        expect(dk64Pack.describeState?.(state)).toEqual(['Jungle Japes', 'Diddy Kong: 3/4 health, 25 coins, 6 golden bananas']);
        expect(dk64Pack.describeState?.({ ...state, counters: {} })).toEqual(['Jungle Japes']);
        expect(() => dk64Pack.describeState?.({ ...state, counters: { kong: 0 } })).toThrow(/health and golden bananas/);
    }, 30_000); /* a timeout with room for a loaded machine (a full check beside other agents' runs), not a budget */

    it('declares every item the save can hold, in a slot grid', () => {
        const declared = new Set(dk64Pack.catalogue.items.map(i => i.id));
        const gridded = new Set(dk64Pack.catalogue.inventoryLayouts.flatMap(l => (l.kind === 'slotGrid' ? l.slots : [])));
        for (const item of SAVE_ITEMS) {
            expect(declared.has(item.id)).toBe(true);
            expect(gridded.has(item.id)).toBe(true);
        }
        const all = new Uint8Array(SLOT_BUFFER_BYTES).fill(0xff);
        const held = dk64State({ ...RAW, save: { ...SAVE, buffer: new Bytes(all) } }, 0)?.inventory ?? [];
        expect(held).toHaveLength(SAVE_ITEMS.length);
        expect(held.every(id => declared.has(id))).toBe(true);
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
        c.write(chunky + O['KongInventory.coloredBananas'] + 6 * 2, 2, 30);
        c.write(chunky + O['KongInventory.bananasDelivered'] + 6 * 2, 2, 12);
        /* what's bought: a kong's own bytes from their row, the shared levels from Donkey Kong's */
        const kongRow = (k: number) => inv + O['PlayerInventory.kong'] + k * SIZES.KongInventory;
        c.write(chunky + O['KongInventory.moveLevel'], 1, 1);
        c.write(kongRow(C.CHARACTER_LANKY) + O['KongInventory.weaponFlags'], 1, 1);
        c.write(kongRow(C.CHARACTER_TINY) + O['KongInventory.instrumentFlags'], 1, 1);
        c.write(kongRow(C.CHARACTER_DONKEY) + O['KongInventory.slamLevel'], 1, 2);
        c.write(kongRow(C.CHARACTER_DONKEY) + O['KongInventory.ammoBeltLevel'], 1, 1);
        /* another kong's and another world's, which the castle's counts leave out */
        c.write(inv + O['PlayerInventory.kong'] + C.CHARACTER_DIDDY * SIZES.KongInventory + O['KongInventory.coloredBananas'] + 6 * 2, 2, 5);
        c.write(chunky + O['KongInventory.coloredBananas'] + 5 * 2, 2, 9);
        c.write(S.gPrimaryPlayerActor, 4, actor);
        c.writeFloat(actor + O['Actor.x'], -300);
        c.writeFloat(actor + O['Actor.y'], 25);
        c.writeFloat(actor + O['Actor.z'], 1400);
        c.write(actor + O['Actor.yaw'], 2, 0x800);
        /* an empty actor table, as actorTableClear leaves it: the -1 that ends it */
        c.write(S.gActorTable, 4, -1);
        /* file 2 saved into sector 1, holding Key 8 (flag 0x17C) */
        c.write(S.gModelCountTotal, 2, US_MODELS);
        c.write(S.gEepromCurrentSlot, 1, 2);
        c.write(S.gEepromSectorSlot, 4, 0x00020103);
        c.write(S.sEepromSlotBuffer + 0x1ac + (KEY_FLAGS[7] >> 3), 1, 1 << (KEY_FLAGS[7] & 7));
        expect(dk64Source.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'paused',
            locationId: 'creepy-castle',
            position: { x: -300, y: 25, z: 1400, headingDeg: 180 },
            counters: {
                kong: C.CHARACTER_CHUNKY,
                health: 7,
                healthMax: 8,
                ammo: 100,
                coins: 321,
                goldenBananas: 4,
                keys: 1,
                level: 6,
                'gb-creepy-castle-chunky': 4,
                'gb-creepy-castle': 4,
                /* held plus fed to Scoff, Chunky's own; Diddy's 5 join the level's total */
                'cb-creepy-castle-chunky': 42,
                'cb-creepy-castle-diddy': 5,
                'cb-creepy-castle': 47,
                'cb-crystal-caves-chunky': 9,
            },
            inventory: ['key-8', 'potion-1-chunky', 'shooter-lanky', 'instrument-tiny', 'slam-1', 'slam-2', 'ammo-belt-1'],
            enemies: [],
            npcs: [],
        });
    });

    it('refuses a player pointer outside RDRAM, as the read is wrong', () => {
        const c = console64('NDOE.0');
        c.write(S.gCurrentMap, 4, C.MAP_DK_ISLES);
        c.write(S.gPrimaryPlayerActor, 4, 0x00001234);
        expect(() => dk64Source.createSession(c.memory)?.poll()).toThrow(/outside RDRAM/);
    });

    it('refuses a map slot past the maps the game loads, before reading its world', () => {
        const c = console64('NDOE.0');
        c.write(S.gCurrentMap, 4, LOADABLE_MAP_COUNT);
        const read = vi.spyOn(c.memory, 'read');
        expect(() => dk64Source.createSession(c.memory)?.poll()).toThrow(/map 216 is not one/);
        /* review: the world table's row 216 is past its end; the map is refused before it is read */
        expect(read.mock.calls.map(([address]) => address)).not.toContain(BigInt(S.gMapHubWorldIndex + LOADABLE_MAP_COUNT));
        expect(read).toHaveBeenCalledWith(BigInt(S.gCurrentMap), 4);
    });

    it.each([
        ['a map known by its id, with the world the game reports', UNNAMED_JAPES_MAP, JAPES, 'map 0x0C, in Jungle Japes'],
        ['an id-only map in the bonus world', 0x04, BONUS, 'map 0x04, in a bonus stage'],
        ['a named map, which needs no world', C.MAP_JUNGLE_JAPES, JAPES, 'Jungle Japes'],
        ['a bonus stage known by its id, which its name places', 0x03, BONUS, 'a bonus stage (map 0x03)'],
        ['a cutscene known by its id, which its name places', 0x98, CUTSCENES, 'a cutscene (map 0x98)'],
    ] as const)('describes %s for the AI', (_, map, world, place) => {
        const state = dk64State({ ...RAW, map, world }, 0);
        if (!state) throw new Error('no state');
        expect(dk64Pack.describeState?.(state)[0]).toBe(place);
    });

    it('refuses an id-only map with no world, which the source always sends', () => {
        const state = dk64State({ ...RAW, map: UNNAMED_JAPES_MAP }, 0);
        if (!state) throw new Error('no state');
        const { world: _world, ...rest } = state.counters ?? {};
        expect(() => dk64Pack.describeState?.({ ...state, counters: rest })).toThrow(/known only by its id but has no world/);
    });

    it('reads no state from a console still at its zeros', () => {
        expect(dk64Source.createSession(console64('NDOE.0').memory)?.poll()).toBeNull();
    });
});
