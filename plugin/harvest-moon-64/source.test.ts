import { describe, expect, it } from 'vitest';
import { directionToHeadingDeg, hm64Source, hm64State, type Hm64Raw } from './source.js';
import { HM64_ITEMS, KEY_ITEM_IDS, ownedOf, TOOL_IDS } from './inventory.js';
import { hm64Pack } from './pack.js';
import { evaluate } from '@gameslate/sdk';
import { HM64_MILESTONES } from './milestones.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { console64 } from '../fake-console.js';

const RAW: Hm64Raw = {
    mode: C.MAIN_GAME,
    cutsceneFlags: 0,
    cutsceneIndex: 0,
    map: 82,
    year: 1,
    season: C.SPRING,
    day: 3,
    hour: 9,
    minutes: 30,
    gold: 300,
    weather: C.SUNNY,
    stamina: 80,
    maxStamina: 100,
    affection: Array.from({ length: C.MAX_NPCS }, (_, i) => (i === C.ELLI ? 120 : 0)),
    pos: [1, 2, 3],
    tool: 0,
    toolLevels: [0, 0, 0, 0, 0],
    heldItem: 0,
    /* a new game (initialize.c): hoe, sickle, ax, hammer and watering can in the rucksack */
    toolSlots: [2, 1, 3, 4, 5, 0, 0, 0, 0],
    toolbox: Array<number>(C.MAX_TOOLBOX_SLOTS).fill(0),
    keyItems: Array<number>(C.MAX_KEY_ITEMS).fill(0),
    rucksack: Array<number>(C.MAX_RUCKSACK_SLOTS - 1).fill(0),
    lifeEvents: Array<number>(C.LIFE_EVENT_BYTES / 4).fill(0),
};

/** lifeEventBits words with these bits set (bit i in word i / 32, as checkLifeEventBit) */
const lifeWith = (...bits: number[]) => {
    const words = Array<number>(C.LIFE_EVENT_BYTES / 4).fill(0);
    for (const b of bits) words[Math.floor(b / 32)] = ((words[Math.floor(b / 32)] ?? 0) | (1 << b % 32)) >>> 0;
    return words;
};

const slots = (count: number, ...ids: number[]) => [...ids, ...Array<number>(count - ids.length).fill(0)];

describe('Harvest Moon 64', () => {
    it.each([
        ['the farm', RAW, { phase: 'in_stage', locationId: 'farm', variant: 'spring' }],
        ['a conversation', { ...RAW, mode: C.DIALOGUE }, { phase: 'in_stage' }],
        ['an in-game cutscene', { ...RAW, cutsceneFlags: C.CUTSCENE_ACTIVE, cutsceneIndex: 42 }, { phase: 'cutscene', locationId: 'farm' }],
        ['the pause screen', { ...RAW, mode: C.PAUSE_SCREEN }, { phase: 'paused' }],
        ['a map load', { ...RAW, mode: C.MAP_LOAD }, { phase: 'loading', counters: {} }],
        ['the end of the day', { ...RAW, mode: C.END_OF_DAY_1 }, { phase: 'cutscene' }],
        ['the title', { ...RAW, mode: C.TITLE_SCREEN }, { phase: 'title', locationId: 'menus' }],
        ['the game select', { ...RAW, mode: C.SELECT_GAME }, { phase: 'menu' }],
        /* the title's demos run as cutscenes in the main game's mode (title.c) */
        [
            'a title demo',
            { ...RAW, cutsceneFlags: C.CUTSCENE_ACTIVE, cutsceneIndex: C.CUTSCENE_DEMO_1 },
            { phase: 'title', locationId: 'menus', counters: {} },
        ],
        /* live, 2026-11-30: boot runs the logos, then the funeral intro, in the main game's mode */
        [
            'the funeral intro before the title',
            { ...RAW, map: 0, cutsceneFlags: C.CUTSCENE_ACTIVE, cutsceneIndex: C.CUTSCENE_FUNERAL + 1 },
            { phase: 'title', locationId: 'menus', counters: {} },
        ],
        [
            'the opening logos',
            { ...RAW, mode: 4, cutsceneFlags: C.CUTSCENE_ACTIVE, cutsceneIndex: C.CUTSCENE_OPENING_LOGOS },
            { phase: 'title' },
        ],
        /* review 2026-11-30: How to Play is a tutorial launched from the title and back to it (title.c) */
        [
            "the title's How to Play tutorial",
            { ...RAW, cutsceneFlags: C.CUTSCENE_ACTIVE, cutsceneIndex: C.CUTSCENE_HOW_TO_PLAY_DOG },
            { phase: 'title', locationId: 'menus', counters: {} },
        ],
        /* review 2026-11-30: L/R on the farm turns the camera in its own mode (player.c), mid-play */
        ['the farm camera turning', { ...RAW, mode: C.ROTATING }, { phase: 'in_stage', locationId: 'farm' }],
        ['an overlay screen loading', { ...RAW, mode: C.OVERLAY_SCREEN_LOAD }, { phase: 'paused', locationId: 'farm' }],
        ['a summer map', { ...RAW, map: 1, season: C.SUMMER }, { locationId: 'ranch', variant: 'summer' }],
    ])('reads %s', (_, raw, expected) => {
        expect(hm64State(raw, 0)).toMatchObject(expected);
    });

    it('counts gold, stamina, the clock and affection', () => {
        expect(hm64State(RAW, 0).counters).toMatchObject({
            gold: 300,
            stamina: 80,
            maxStamina: 100,
            day: 3,
            hour: 9,
            minute: 30,
            weather: C.SUNNY,
            affection_elli: 120,
            affection_maria: 0,
        });
    });

    /* toolLevels[0..4] are tools 1-5 (overlayScreens.c: the tool-level switch) */
    it('shows the tool in hand, its upgrades and what Jack is carrying', () => {
        const counters = hm64State({ ...RAW, tool: 2, toolLevels: [1, 2, 0, 0, 1], heldItem: 20 }, 0).counters;
        expect(counters).toMatchObject({
            tool: 2,
            heldItem: 20,
            toolLevel_sickle: 1,
            toolLevel_hoe: 2,
            toolLevel_ax: 0,
            toolLevel_hammer: 0,
            toolLevel_watering_can: 1,
        });
    });

    it("DESIGN-08: marks the tool in hand in Tools owned, as the one in use, and names it in no Tools counter", () => {
        const state = hm64State({ ...RAW, tool: 2, toolSlots: slots(9, 0, 0, 0, 0, 0, 0, 0, 0, 2) }, 0);
        expect(state.equipped).toBe('tool-hoe');
        expect(state.inventory).toContain('tool-hoe');
        expect(hm64State(RAW, 0).equipped).toBeUndefined();
        expect(hm64Pack.catalogue.inventoryLayouts.find(l => l.id === 'tools')).toMatchObject({ counters: expect.not.arrayContaining(['tool']) });
        /* a code items.h doesn't name (a hacked save): nothing marked, the counter holds it raw */
        const hacked = hm64State({ ...RAW, tool: 23 }, 0);
        expect(hacked).not.toHaveProperty('equipped');
        expect(hacked.counters).toMatchObject({ tool: 23, gold: RAW.gold });
    });

    it('leaves out the tool and held item when the hands are empty', () => {
        const counters = hm64State(RAW, 0).counters;
        expect(counters).not.toHaveProperty('tool');
        expect(counters).not.toHaveProperty('heldItem');
        expect(counters).toHaveProperty('toolLevel_sickle', 0);
    });

    it.each([
        ['a new game', RAW, ['tool-hoe', 'tool-sickle', 'tool-ax', 'tool-hammer', 'tool-watering-can']],
        /* the toolbox counts: checkHaveTool looks in both */
        ['a tool in the toolbox', { ...RAW, toolSlots: slots(9, 2), toolbox: slots(C.MAX_TOOLBOX_SLOTS, 0, 24, 2) }, ['tool-hoe', 'tool-fishing-pole']],
        /* the ninth rucksack slot is currentTool: the tool in hand is still owned */
        ['the tool in hand', { ...RAW, toolSlots: slots(9, 0, 0, 0, 0, 0, 0, 0, 0, 6) }, ['tool-milker']],
        ['key items', { ...RAW, toolSlots: slots(9), keyItems: slots(C.MAX_KEY_ITEMS, 0, 1, 13, 0, 21) }, ['key-ocarina', 'key-medal-bag', 'key-stamina-carrot']],
        ['goods in the rucksack', { ...RAW, toolSlots: slots(9), rucksack: slots(8, 13, 20, 13, 0, 0, 0, 0, 37) }, ['item-turnip', 'item-egg', 'item-small-fish']],
    ])('owns %s', (_name, raw, inventory) => {
        expect(hm64State(raw, 0).inventory).toEqual(inventory);
    });

    /* HACKED-02 (decided 2026-12-17): a hacked save's unnamed code streams raw and is named by its number, never blanking the state */
    it.each([
        ['tool', { toolSlots: slots(9, 23, 2) }, ['tool-code-23', 'tool-hoe'], 'tools: tool #23, Hoe'],
        ['key', { toolSlots: slots(9), keyItems: slots(C.MAX_KEY_ITEMS, 22, 1) }, ['key-code-22', 'key-ocarina'], 'key items: key #22, Ocarina'],
        /* the rucksack holds only ITEM_RUCKSACK_STORABLE goods (1..57 in items.c's itemFlags) */
        ['item', { toolSlots: slots(9), rucksack: slots(8, 255, 13) }, ['item-code-255', 'item-turnip'], 'rucksack: item #255, Turnip'],
    ])('HACKED-02: shows a %s id items.h does not name raw', (_kind, over, inventory, fact) => {
        const state = hm64State({ ...RAW, ...over }, 0);
        expect(state).not.toBeNull();
        expect(state.inventory).toEqual(inventory);
        expect(state.counters).toMatchObject({ gold: RAW.gold });
        expect(hm64Pack.describeState?.(state)).toContain(fact);
    });

    /* review 2026-12-04: heldItem was read as a ninth rucksack slot, and the tavern's beer (122,
     * shop.c) or a fox facing east (an unnamed id in 139..146) threw away the whole state */
    it.each([121, 122, 140, 186, 203])('keeps heldItem %i out of the rucksack', heldItem => {
        const state = hm64State({ ...RAW, heldItem }, 0);
        expect(state.inventory?.filter(id => id.startsWith('item-'))).toEqual([]);
        expect(state.counters).toHaveProperty('heldItem', heldItem);
    });

    /* one bit in each word the milestones use: MARRIED 0 (word 0), COW_FESTIVAL_FIRST_PRIZE 48
     * (word 1, bit 16, as cowFestival.cutscene's SET_SPECIAL_BIT 16, lifeEventBits[1]), WON_DOG_RACE
     * 85 (word 2, bit 21, as dogRace.cutscene's) */
    it('marks each milestone done from its life event bit', () => {
        const state = hm64State({ ...RAW, lifeEvents: lifeWith(C.MARRIED, C.COW_FESTIVAL_FIRST_PRIZE, C.WON_DOG_RACE) }, 0);
        const done = hm64Pack.catalogue.missions.filter(m => evaluate(m.done, state) === 'met').map(m => m.id);
        expect(done).toEqual(['married', 'won-dog-race', 'cow-festival-first-prize']);
        expect(hm64Pack.describeState?.(state)[2]).toBe(`3 of ${HM64_MILESTONES.length} milestones reached`);
    });

    it('has no milestone flags outside the game', () => {
        expect(hm64State({ ...RAW, mode: C.TITLE_SCREEN, lifeEvents: lifeWith(C.MARRIED) }, 0).flags).toEqual({});
    });

    it("reads lifeEventBits at the decomp's address", () => {
        const c = console64('NYWE.0');
        c.write(S.mainLoopCallbackCurrentIndex, 2, C.MAIN_GAME);
        c.write(S.lifeEventBits + 8, 4, 1 << 19);
        expect(hm64Source.createSession(c.memory)?.poll()?.flags).toMatchObject({ 'milestone_won-horse-race': true, milestone_married: false });
    });

    it('gives no state when lifeEventBits cannot be read', () => {
        const c = console64('NYWE.0');
        c.write(S.mainLoopCallbackCurrentIndex, 2, C.MAIN_GAME);
        const memory = { ...c.memory, read: (address: bigint, n: number) => (address === BigInt(S.lifeEventBits) ? null : c.memory.read(address, n)) };
        expect(hm64Source.createSession(memory)?.poll()).toBeNull();
    });

    it('reads no inventory on the title: left out (not tracked), not "owns nothing"', () => {
        expect(hm64State({ ...RAW, mode: C.TITLE_SCREEN, keyItems: slots(C.MAX_KEY_ITEMS, 99) }, 0)).not.toHaveProperty('inventory');
    });

    it('lays out tools and key items and lists what Pete owns for the AI', () => {
        expect(hm64Pack.catalogue.inventoryLayouts.find(l => l.id === 'owned-tools')).toMatchObject({ kind: 'slotGrid', slots: TOOL_IDS });
        expect(hm64Pack.catalogue.inventoryLayouts.find(l => l.id === 'key-items')).toMatchObject({ kind: 'slotGrid', slots: KEY_ITEM_IDS });
        expect(KEY_ITEM_IDS).toHaveLength(21);
        expect(new Set(HM64_ITEMS.map(i => i.id)).size).toBe(HM64_ITEMS.length);
        const lines = hm64Pack.describeState?.(hm64State({ ...RAW, keyItems: slots(C.MAX_KEY_ITEMS, 8), rucksack: slots(8, 20, 13) }, 0)) ?? [];
        expect(lines.slice(3)).toEqual(['tools: Hoe, Sickle, Ax, Hammer, Watering Can', 'key items: Gold Pendant', 'rucksack: Egg, Turnip']);
        expect((hm64Pack.describeState?.(hm64State({ ...RAW, toolSlots: slots(9) }, 0)) ?? []).slice(3)).toEqual(['tools: none', 'key items: none', 'rucksack: empty']);
        /* an unread inventory says nothing, not "none" */
        const { inventory: _, ...unread } = hm64State({ ...RAW, toolSlots: slots(9) }, 0);
        expect(hm64Pack.describeState?.(unread)).toHaveLength(3);
    });

    it('refuses to describe an item the catalogue does not have', () => {
        expect(() => hm64Pack.describeState?.({ ...hm64State(RAW, 0), inventory: ['item-moon-stone'] })).toThrow('unknown item "item-moon-stone"');
        /* one of no kind would drop out of every kind's list: it is named, so refused, first */
        expect(() => hm64Pack.describeState?.({ ...hm64State(RAW, 0), inventory: ['mystery'] })).toThrow('unknown item "mystery"');
    });

    it('names each slot kind from its own table', () => {
        /* 1 is the Sickle as a tool, the Ocarina as a key item and a Weed as goods */
        expect([ownedOf('tool', [1]), ownedOf('key', [1]), ownedOf('item', [1])]).toEqual([['tool-sickle'], ['key-ocarina'], ['item-weed']]);
    });

    it("reads the slots at the decomp's addresses", () => {
        const c = console64('NYWE.0');
        c.write(S.mainLoopCallbackCurrentIndex, 2, C.MAIN_GAME);
        c.write(S.gPlayer + O['Player.toolSlots'] + 7, 1, 9);
        c.write(S.gPlayer + O['Player.currentTool'], 1, 24);
        c.write(S.gToolboxSlots + C.MAX_TOOLBOX_SLOTS - 1, 1, 28);
        c.write(S.gPlayer + O['Player.keyItemSlots'] + C.MAX_KEY_ITEMS - 1, 1, 10);
        c.write(S.gPlayer + O['Player.belongingsSlots'], 1, 20);
        c.write(S.gPlayer + O['Player.belongingsSlots'] + 7, 1, 3);
        /* in Pete's hands, not in the rucksack: the tavern's beer, which items.h doesn't name */
        c.write(S.gPlayer + O['Player.heldItem'], 1, 122);
        expect(hm64Source.createSession(c.memory)?.poll()?.inventory).toEqual(['tool-clippers', 'tool-fishing-pole', 'tool-blue-feather', 'key-treasure-map', 'item-egg', 'item-log']);
    });

    it('gives no state when the toolbox cannot be read', () => {
        const c = console64('NYWE.0');
        c.write(S.mainLoopCallbackCurrentIndex, 2, C.MAIN_GAME);
        const memory = { ...c.memory, read: (address: bigint, n: number) => (address === BigInt(S.gToolboxSlots) ? null : c.memory.read(address, n)) };
        expect(hm64Source.createSession(memory)?.poll()).toBeNull();
    });

    it("reads the console at the decomp's addresses", () => {
        const c = console64('NYWE.0');
        c.write(S.mainLoopCallbackCurrentIndex, 2, C.MAIN_GAME);
        c.write(S.gBaseMapIndex, 1, 87);
        c.write(S.gGold, 4, 1234);
        c.write(S.gSeason, 1, C.WINTER);
        c.write(S.gPlayer + O['Player.currentStamina'], 1, 77);
        c.write(S.npcAffection + C.KAREN, 1, 200);
        c.write(S.gPlayer + O['Player.currentTool'], 1, 5);
        c.write(S.gPlayer + O['Player.toolLevels'] + 4, 1, 2);
        expect(hm64Source.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'in_stage',
            locationId: 'house',
            variant: 'winter',
            counters: { gold: 1234, stamina: 77, affection_karen: 200, tool: 5, toolLevel_watering_can: 2 },
        });
    });

    it('reads live per-frame position from entities[0], compass heading, and active villagers on the map', () => {
        expect(hm64Source.capabilities).toContain('map_2d');
        expect(directionToHeadingDeg(0)).toBe(180); /* S (+Z) */
        expect(directionToHeadingDeg(4)).toBe(0); /* N (-Z) */
        expect(directionToHeadingDeg(6)).toBe(90); /* E (+X) */

        const c = console64('NYWE.0');
        c.write(S.mainLoopCallbackCurrentIndex, 2, C.MAIN_GAME);
        c.write(S.gBaseMapIndex, 1, 41); /* Village 1 */
        c.write(S.gSeason, 1, C.SPRING);
        /* gPlayer.coordinates stays at doorway (-300, 0, 100), while entities[0] walked to (48, 0, -96) */
        c.writeFloat(S.gPlayer + O['Player.coordinates'], -300);
        c.writeFloat(S.gPlayer + O['Player.coordinates'] + 8, 100);
        c.write(S.gPlayer + O['Player.direction'], 1, 6); /* East -> 90° */
        c.write(S.entities + O['Entity.flags'], 2, C.ENTITY_ACTIVE);
        c.writeFloat(S.entities + O['Entity.coordinates'], 48);
        c.writeFloat(S.entities + O['Entity.coordinates'] + 4, 0);
        c.writeFloat(S.entities + O['Entity.coordinates'] + 8, -96);

        /* Elli (NPC 2) active & loaded on map 41 at u16 entityIndex 21 (ENTITY_NPC_BASE); Maria on map 60 */
        const elli = S.npcs + C.ELLI * SIZES.npcInfo;
        c.write(elli + O['npcInfo.flags'], 2, C.NPC_ACTIVE | C.NPC_ENTITY_LOADED);
        c.write(elli + O['npcInfo.levelIndex'], 1, 41);
        c.write(elli + O['npcInfo.entityIndex'], 2, 21);
        c.write(elli + O['npcInfo.direction'], 1, 0); /* South -> 180° */
        const ent21 = S.entities + 21 * SIZES.Entity;
        c.write(ent21 + O['Entity.flags'], 2, C.ENTITY_ACTIVE);
        c.writeFloat(ent21 + O['Entity.coordinates'], 128);
        c.writeFloat(ent21 + O['Entity.coordinates'] + 8, -64);

        const maria = S.npcs + C.MARIA * SIZES.npcInfo;
        c.write(maria + O['npcInfo.flags'], 2, C.NPC_ACTIVE | C.NPC_ENTITY_LOADED);
        c.write(maria + O['npcInfo.levelIndex'], 1, 60);
        c.write(maria + O['npcInfo.entityIndex'], 2, 22);

        const state = hm64Source.createSession(c.memory)?.poll();
        expect(state?.position).toEqual({ x: 48, y: 0, z: -96, headingDeg: 90 });
        expect(state?.npcs).toEqual([{ id: 'npc-2', label: 'Elli', x: 128, y: 0, z: -64, headingDeg: 180 }]);
    });

    /* review 2026-12-02: MINE_2 (69), winter Cave, and 5 PM Farm keep a background cutscene bank
     * active (CUTSCENE_ACTIVE) while Pete walks freely (ENTITY_MAP_SPACE_INDEPENDENT == 0) */
    it('keeps in_stage and live position when CUTSCENE_ACTIVE is a background watcher, and marks cutscene when ENTITY_MAP_SPACE_INDEPENDENT is set', () => {
        const c = console64('NYWE.0');
        c.write(S.mainLoopCallbackCurrentIndex, 2, C.MAIN_GAME);
        c.write(S.gBaseMapIndex, 1, 69); /* Mine 2 */
        c.write(S.gSeason, 1, C.WINTER);
        c.write(S.gCutsceneFlags, 4, C.CUTSCENE_ACTIVE);
        c.write(S.gCutsceneIndex, 2, 347);
        c.write(S.entities + O['Entity.flags'], 2, C.ENTITY_ACTIVE);
        c.writeFloat(S.entities + O['Entity.coordinates'], 16);
        c.writeFloat(S.entities + O['Entity.coordinates'] + 8, -32);
        const session = hm64Source.createSession(c.memory);
        expect(session?.poll()).toMatchObject({
            phase: 'in_stage',
            locationId: 'mine-2',
            position: { x: 16, y: 0, z: -32 },
        });

        c.write(S.entities + O['Entity.flags'], 2, C.ENTITY_ACTIVE | C.ENTITY_MAP_SPACE_INDEPENDENT);
        expect(session?.poll()).toMatchObject({
            phase: 'cutscene',
            locationId: 'mine-2',
            position: null,
        });
    });
});
