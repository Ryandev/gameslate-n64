import { describe, expect, it } from 'vitest';
import { directionToHeadingDeg, hm64Source, hm64State, type Hm64Raw } from '../plugin/harvest-moon-64/source.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from '../plugin/harvest-moon-64/addresses.js';
import { console64 } from './console.js';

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
};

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

    it('leaves out the tool and held item when the hands are empty', () => {
        const counters = hm64State(RAW, 0).counters;
        expect(counters).not.toHaveProperty('tool');
        expect(counters).not.toHaveProperty('heldItem');
        expect(counters).toHaveProperty('toolLevel_sickle', 0);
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
