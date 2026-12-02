import { describe, expect, it } from 'vitest';
import { hm64Source, hm64State, type Hm64Raw } from '../plugin/harvest-moon-64/source.js';
import { CONSTANTS as C, OFFSETS as O, SYMBOLS as S } from '../plugin/harvest-moon-64/addresses.js';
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
});
