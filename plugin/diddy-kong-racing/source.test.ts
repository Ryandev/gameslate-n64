import { checkCatalogue, evaluate, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SYMBOLS as S } from './addresses.js';
import { dkrPack, placeName } from './pack.js';
import { dkrSource, dkrState, isMirrored, saveFlags, type DkrRacer, type DkrRaw, type DkrSave } from './source.js';
import { DKR_PLACES, DKR_RACES, ROOM_AS_BUILT, ROOM_MIRRORED } from './tracks.js';
import { console64 } from '../fake-console.js';

const LEVELS = C.ASSET_LEVEL_HEADERS_COUNT;
const WORLDS = 6;

const EMPTY_SAVE: DkrSave = {
    balloons: Array<number>(WORLDS).fill(0),
    courseFlags: Array<number>(LEVELS).fill(0),
    keys: 0,
    bosses: 0,
    trophies: 0,
    tajFlags: 0,
    ttAmulet: 0,
    wizpigAmulet: 0,
    cutsceneFlags: 0,
};

const DIDDY: DkrRacer = { x: 10, y: 20, z: -30, yaw: 0x4000, characterId: C.CHARACTER_DIDDY, vehicleId: C.VEHICLE_CAR, lap: 1, racePosition: 3, bananas: 7 };
const PIPSY: DkrRacer = { ...DIDDY, x: 50, characterId: C.CHARACTER_PIPSY, racePosition: 1 };

const RAW: DkrRaw = {
    gameMode: C.GAMEMODE_INGAME,
    /* MENU_TRACK_SELECT: a race keeps the menu it was started from */
    menuId: 15,
    loading: false,
    paused: false,
    mapId: C.ASSET_LEVEL_ANCIENTLAKE,
    tracksMode: false,
    mirrored: false,
    player: DIDDY,
    rivals: [PIPSY],
    save: EMPTY_SAVE,
};

const withCourse = (mapId: number, flags: number): DkrSave => ({
    ...EMPTY_SAVE,
    courseFlags: EMPTY_SAVE.courseFlags.map((f, i) => (i === mapId ? flags : f)),
});

describe('Diddy Kong Racing places (tracks.ts)', () => {
    it('names every level header once, with 20 tracks in five worlds', () => {
        expect(new Set(DKR_PLACES.map(p => p.mapId)).size).toBe(LEVELS);
        expect(DKR_PLACES.map(p => p.mapId).sort((a, b) => a - b)).toEqual(Array.from({ length: LEVELS }, (_, i) => i));
        expect(DKR_RACES).toHaveLength(20);
        for (const world of ['dino', 'sherbet', 'snowflake', 'dragon', 'future']) {
            expect(DKR_RACES.filter(r => r.world === world)).toHaveLength(4);
        }
        expect(new Set(DKR_PLACES.map(p => p.slug)).size).toBe(DKR_PLACES.length);
    });
});

describe('Diddy Kong Racing save', () => {
    it('reads a win and the silver coins from the course flags, by map id', () => {
        const flags = saveFlags(withCourse(C.ASSET_LEVEL_WHALEBAY, C.RACE_VISITED | C.RACE_CLEARED | C.RACE_CLEARED_SILVER_COINS));
        expect(Object.entries(flags).filter(([, v]) => v).map(([k]) => k)).toEqual(['win_whale-bay', 'silver_whale-bay']);
    });

    it("reads keys and bosses by world bit, rematches six bits up, and Wizpig's two races", () => {
        const save = { ...EMPTY_SAVE, keys: 1 << C.WORLD_SHERBET_ISLAND, bosses: (1 << C.WORLD_DINO_DOMAIN) | (1 << (C.WORLD_DRAGON_FOREST + 6)) | 1 };
        const flags = saveFlags(save);
        expect([flags.key_sherbet, flags.key_dino]).toEqual([true, false]);
        expect([flags.boss_dino, flags.rematch_dino, flags.boss_dragon, flags.rematch_dragon]).toEqual([true, false, false, true]);
        expect([flags.wizpig_1, flags.wizpig_2]).toEqual([true, false]);
        const last = saveFlags({ ...EMPTY_SAVE, bosses: 1 << 5 });
        expect([last.wizpig_1, last.wizpig_2]).toEqual([false, true]);
    });

    it("reads each world's trophy place from two bits, Dino Domain lowest", () => {
        const save = { ...EMPTY_SAVE, trophies: 3 | (1 << 6) | (2 << 8) };
        expect(dkrState({ ...RAW, save }, 0).counters).toMatchObject({ trophy_dino: 3, trophy_sherbet: 0, trophy_dragon: 1, trophy_future: 2 });
    });

    it("counts the total balloons and the current world's", () => {
        const save = { ...EMPTY_SAVE, balloons: [12, 5, 4, 0, 3, 0] };
        expect(dkrState({ ...RAW, save }, 0).counters).toMatchObject({ balloons: 12, worldBalloons: 5 });
        expect(dkrState({ ...RAW, mapId: C.ASSET_LEVEL_CENTRALAREAHUB, save }, 0).counters).not.toHaveProperty('worldBalloons');
    });

    it('refuses a save without flags for a track, or without a world balloon count', () => {
        expect(() => saveFlags({ ...EMPTY_SAVE, courseFlags: [0, 0] })).toThrow(/no course flags for map/);
        expect(() => dkrState({ ...RAW, save: { ...EMPTY_SAVE, balloons: [0] } }, 0)).toThrow(/no balloon count for world 1/);
    });
});

describe('Diddy Kong Racing state', () => {
    it.each([
        ['a race', RAW, { phase: 'in_stage', locationId: 'ancient-lake' }],
        ['the pause menu', { ...RAW, paused: true }, { phase: 'paused' }],
        ['a level loading', { ...RAW, loading: true }, { phase: 'loading', position: null }],
        ['the boot logos', { ...RAW, gameMode: C.GAMEMODE_INTRO }, { phase: 'title', locationId: 'menus', position: null }],
        ['the menus and attract demos', { ...RAW, gameMode: C.GAMEMODE_MENU }, { phase: 'menu', locationId: 'menus', position: null }],
        ['the new adventure\'s opening film', { ...RAW, gameMode: C.GAMEMODE_MENU, menuId: C.MENU_NEWGAME_CINEMATIC }, { phase: 'cutscene', locationId: 'cutscene', position: null }],
        ['the credits', { ...RAW, gameMode: C.GAMEMODE_MENU, menuId: C.MENU_CREDITS }, { phase: 'cutscene', locationId: 'cutscene', position: null }],
        ['a hub', { ...RAW, mapId: C.ASSET_LEVEL_DINODOMAINHUB }, { phase: 'in_stage', locationId: 'dino-domain' }],
        ['a cutscene level', { ...RAW, mapId: C.ASSET_LEVEL_WIZPIGMOUTHSEQUENCE }, { phase: 'cutscene', locationId: 'cutscene', position: null }],
        ['a cutscene level loading', { ...RAW, loading: true, mapId: C.ASSET_LEVEL_OPENINGSEQUENCE }, { phase: 'loading', locationId: 'cutscene' }],
    ])('reads %s', (_, raw, expected) => {
        expect(dkrState(raw, 0)).toMatchObject(expected);
    });

    it("places the player and the rivals, and turns the s16 yaw into degrees", () => {
        const state = dkrState(RAW, 0);
        expect(state.position).toEqual({ x: 10, y: 20, z: -30, headingDeg: 90, roomId: ROOM_AS_BUILT });
        expect(dkrState({ ...RAW, mirrored: true }, 0).position?.roomId).toBe(ROOM_MIRRORED);
        expect(state.enemies).toEqual([{ id: 'racer-1', label: 'Pipsy', x: 50, y: 20, z: -30, headingDeg: 90 }]);
    });

    it('names the boss in a boss race', () => {
        const tricky = { ...PIPSY, characterId: 0x7f, vehicleId: C.VEHICLE_BOSSES };
        expect(dkrState({ ...RAW, mapId: C.ASSET_LEVEL_TRICKYTOPS2, rivals: [tricky] }, 0).enemies?.[0]?.label).toBe('Tricky');
    });

    it('names Taj on his carpet, who races as the player\'s own character', () => {
        const taj = { ...PIPSY, characterId: C.CHARACTER_DIDDY, vehicleId: C.VEHICLE_CARPET };
        expect(dkrState({ ...RAW, mapId: C.ASSET_LEVEL_CENTRALAREAHUB, rivals: [taj] }, 0).enemies?.[0]?.label).toBe('Taj');
    });

    it.each([
        ['a race', C.ASSET_LEVEL_ANCIENTLAKE, true],
        ['a boss race', C.ASSET_LEVEL_TRICKYTOPS1, true],
        ['a rematch', C.ASSET_LEVEL_BUBBLER2, true],
        ['a hub', C.ASSET_LEVEL_DINODOMAINHUB, false],
        ['an arena', C.ASSET_LEVEL_FIREMOUNTAIN, false],
    ])('counts bananas in %s, and the lap from 1 and the place only in a race: %s', (_, mapId, racing) => {
        const counters = dkrState({ ...RAW, mapId }, 0).counters ?? {};
        expect(counters).toMatchObject({ bananas: 7 });
        if (racing) expect(counters).toMatchObject({ lap: 2, position: 3 });
        else expect(counters).not.toHaveProperty('lap');
    });

    it('leaves the save out on the menus and in Tracks mode, where no adventure file is played', () => {
        const save = { ...withCourse(C.ASSET_LEVEL_ANCIENTLAKE, C.RACE_CLEARED), balloons: [3, 1, 0, 0, 0, 0], keys: 1 << C.WORLD_DINO_DOMAIN };
        for (const raw of [{ ...RAW, gameMode: C.GAMEMODE_MENU, save }, { ...RAW, tracksMode: true, save }]) {
            const state = dkrState(raw, 0);
            expect(state.flags).not.toHaveProperty('win_ancient-lake');
            expect(state.counters).not.toHaveProperty('balloons');
            expect(state.inventory).toEqual([]);
        }
        expect(dkrState({ ...RAW, tracksMode: true }, 0).flags.tracksMode).toBe(true);
        expect(dkrState({ ...RAW, gameMode: C.GAMEMODE_MENU }, 0).flags).toEqual({});
    });

    it('refuses an unknown game mode, map id or character', () => {
        expect(() => dkrState({ ...RAW, gameMode: 4 }, 0)).toThrow(/game mode 4/);
        expect(() => dkrState({ ...RAW, mapId: LEVELS }, 0)).toThrow(/map id 65/);
        expect(() => dkrState({ ...RAW, rivals: [{ ...PIPSY, characterId: 12 }] }, 0)).toThrow(/character id 12/);
    });
});

describe('the Diddy Kong Racing pack', () => {
    it('is a valid catalogue whose conditions name known ids', () => {
        expect(checkCatalogue(dkrPack.catalogue)).toEqual([]);
    });

    /* each key lies inside one of its world's tracks, not in the hub (NMorgan's FAQ, "Finding Hidden Keys") */
    it("names the track each world's key is hidden in", () => {
        const sources = Object.fromEntries(dkrPack.catalogue.items.map(i => [i.id, i.source]));
        expect(sources).toEqual({
            'key-dino': 'Hidden in Ancient Lake',
            'key-sherbet': 'Hidden in Crescent Island',
            'key-snowflake': 'Hidden in Snowball Valley',
            'key-dragon': 'Hidden in Boulder Canyon',
        });
    });

    it("has a win and a silver-coin mission per track, each done by its own flag", () => {
        const state: GameState = dkrState({ ...RAW, save: withCourse(C.ASSET_LEVEL_STARCITY, C.RACE_CLEARED) }, 0);
        const done = dkrPack.catalogue.missions.filter(m => evaluate(m.done, state) === 'met').map(m => m.id);
        expect(done).toEqual(['win_star-city']);
        expect(dkrPack.catalogue.missions.filter(m => m.id.startsWith('silver_'))).toHaveLength(20);
    });

    it('has a trophy race in every world but Central Area', () => {
        const trophies = dkrPack.catalogue.missions.filter(m => m.id.startsWith('trophy_')).map(m => m.id);
        expect(trophies).toEqual(['trophy_dino', 'trophy_sherbet', 'trophy_snowflake', 'trophy_dragon', 'trophy_future']);
    });

    it('marks a trophy race won only at first place', () => {
        const mission = dkrPack.catalogue.missions.find(m => m.id === 'trophy_dino');
        expect(mission && evaluate(mission.done, dkrState({ ...RAW, save: { ...EMPTY_SAVE, trophies: 2 } }, 0))).toBe('unmet');
        expect(mission && evaluate(mission.done, dkrState({ ...RAW, save: { ...EMPTY_SAVE, trophies: 3 } }, 0))).toBe('met');
    });

    it('tells the AI where the player is, the balloons and the race', () => {
        expect(dkrPack.describeState?.(dkrState({ ...RAW, save: { ...EMPTY_SAVE, balloons: [9, 2, 0, 0, 0, 0] } }, 0))).toEqual([
            'Ancient Lake',
            '9 of 47 balloons',
            'lap 2, place 3',
            '7 bananas',
        ]);
        expect(dkrPack.describeState?.(dkrState({ ...RAW, gameMode: C.GAMEMODE_MENU }, 0))).toEqual(['the menus']);
        expect(dkrPack.describeState?.(dkrState({ ...RAW, tracksMode: true }, 0))).toContain('Tracks mode (no adventure file)');
    });

    it('names every place, and refuses an id that is not one', () => {
        expect(placeName('ancient-lake')).toBe('Ancient Lake');
        expect(() => placeName('scene-foo')).toThrow(/location scene-foo is not a place/);
    });

    it.each([
        ['race-tip', 'in a race', RAW, 'met'],
        ['race-tip', 'in a hub', { ...RAW, mapId: C.ASSET_LEVEL_DINODOMAINHUB }, 'unknown'],
        ['balloons-here', 'with balloons left in the world', RAW, 'met'],
        ['balloons-here', 'with all eight', { ...RAW, save: { ...EMPTY_SAVE, balloons: [8, 8, 0, 0, 0, 0] } }, 'unmet'],
        /* chips show only when `met`: an absent counter reads `unknown`, which hides them */
    ])('offers the %s chip %s: %s', (id, _, raw, expected) => {
        const chip = dkrPack.catalogue.chips.find(c => c.id === id);
        expect(chip?.when && evaluate(chip.when, dkrState(raw, 0))).toBe(expected);
    });
});

describe('Diddy Kong Racing mirroring (get_filtered_cheats)', () => {
    const RACE = { inRace: true, adventureTwo: false, tracksMode: false, timeTrial: false, magicCodes: 0 };
    const MIRROR = C.CHEAT_MIRRORED_TRACKS;
    it.each([
        ['an adventure race', RACE, false],
        ['an Adventure Two race', { ...RACE, adventureTwo: true }, true],
        ['an Adventure Two hub', { ...RACE, adventureTwo: true, inRace: false }, false],
        ['a Tracks mode race with the mirror code', { ...RACE, tracksMode: true, magicCodes: MIRROR | 1 }, true],
        ['a Tracks mode race with other codes', { ...RACE, tracksMode: true, magicCodes: ~MIRROR }, false],
        ['a Tracks mode time trial with the mirror code', { ...RACE, tracksMode: true, timeTrial: true, magicCodes: MIRROR }, false],
        ['an adventure race with the mirror code', { ...RACE, magicCodes: MIRROR }, false],
        ['a Tracks mode arena with the mirror code', { ...RACE, inRace: false, tracksMode: true, magicCodes: MIRROR }, false],
    ])('mirrors %s: %s', (_, inputs, mirrored) => {
        expect(isMirrored(inputs)).toBe(mirrored);
    });
});

describe('Diddy Kong Racing memory', () => {
    const SETTINGS = 0x80300000;
    const FLAGS = SETTINGS + 0x200;
    const BALLOONS = SETTINGS + 0x400;
    const LIST = 0x80310000;
    const OBJECTS = [0x80320000, 0x80321000];
    const RACERS = [0x80330000, 0x80331000];

    function adventure() {
        const c = console64('NDYE.1');
        c.write(S.gSettingsPtr, 4, SETTINGS);
        c.write(S.gNumberOfLevelHeaders, 4, LEVELS);
        c.write(S.gNumberOfWorlds, 4, WORLDS);
        c.write(SETTINGS + O['struct Settings.courseFlagsPtr'], 4, FLAGS);
        c.write(SETTINGS + O['struct Settings.balloonsPtr'], 4, BALLOONS);
        c.write(S.gGameMode, 4, C.GAMEMODE_INGAME);
        c.write(S.gMapId, 4, C.ASSET_LEVEL_FOSSILCANYON);
        return c;
    }

    /* two racers in the list: port 0 Timber (the player), port 1 Banjo */
    function withRacers(c: ReturnType<typeof adventure>) {
        c.write(S.gNumRacers, 4, 2);
        c.write(S.gRacersByPort, 4, LIST);
        OBJECTS.forEach((object, i) => {
            c.write(LIST + i * 4, 4, object);
            c.write(object + O['struct Object.racer'], 4, RACERS[i] ?? 0);
        });
        const [player = 0, rival = 0] = OBJECTS;
        const [playerRacer = 0, rivalRacer = 0] = RACERS;
        c.writeFloat(player + O['struct ObjectTransform.x_position'] + 8, -512.5);
        c.write(player + O['struct ObjectTransform.rotation'], 2, 0x4000);
        c.write(playerRacer + O['struct Object_Racer.characterId'], 1, C.CHARACTER_TIMBER);
        c.write(playerRacer + O['struct Object_Racer.lap'], 1, 2);
        c.write(playerRacer + O['struct Object_Racer.racePosition'], 2, 4);
        c.write(playerRacer + O['struct Object_Racer.bananas'], 1, 9);
        c.writeFloat(rival + O['struct ObjectTransform.x_position'], 77);
        c.write(rivalRacer + O['struct Object_Racer.characterId'], 1, C.CHARACTER_BANJO);
        return c;
    }

    it('reads the adventure and the racers through their pointers', () => {
        const c = withRacers(adventure());
        c.write(FLAGS + C.ASSET_LEVEL_FOSSILCANYON * 4, 4, C.RACE_CLEARED);
        c.write(BALLOONS, 2, 6);
        c.write(BALLOONS + C.WORLD_DINO_DOMAIN * 2, 2, 4);
        c.write(SETTINGS + O['struct Settings.keys'], 2, 1 << C.WORLD_DINO_DOMAIN);
        c.write(SETTINGS + O['struct Settings.ttAmulet'], 1, 2);
        c.write(S.gIsPaused, 1, 1);
        expect(dkrSource.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'paused',
            locationId: 'fossil-canyon',
            position: { z: -512.5, headingDeg: 90 },
            enemies: [{ label: 'Banjo', x: 77 }],
            inventory: ['key-dino'],
            counters: { balloons: 6, worldBalloons: 4, ttAmulet: 2, keys: 1, lap: 3, position: 4, bananas: 9 },
            flags: { 'win_fossil-canyon': true, 'win_ancient-lake': false },
        });
    });

    it('reads the mirrored screen as the mirrored room, from the race, the mode and the codes', () => {
        const roomOf = (setup: (c: ReturnType<typeof adventure>) => void) => {
            const c = withRacers(adventure());
            setup(c);
            return dkrSource.createSession(c.memory)?.poll()?.position?.roomId;
        };
        expect(roomOf(c => c.write(S.gIsInAdventureTwo, 4, 1))).toBe(ROOM_AS_BUILT);
        expect(roomOf(c => (c.write(S.gIsInRace, 4, 1), c.write(S.gIsInAdventureTwo, 4, 1)))).toBe(ROOM_MIRRORED);
        const tracks = (c: ReturnType<typeof adventure>) => {
            c.write(S.gIsInRace, 4, 1);
            c.write(S.gIsInTracksMode, 4, 1);
            c.write(S.gActiveMagicCodes, 4, C.CHEAT_MIRRORED_TRACKS);
        };
        expect(roomOf(tracks)).toBe(ROOM_MIRRORED);
        expect(roomOf(c => (tracks(c), c.write(S.gTimeTrialEnabled, 1, 1)))).toBe(ROOM_AS_BUILT);
    });

    it('has no state at power-on, before the game allocates its settings', () => {
        expect(dkrSource.createSession(console64('NDYE.1').memory)?.poll()).toBeNull();
    });

    it('reads the credits menu as a cutscene', () => {
        const c = adventure();
        c.write(S.gGameMode, 4, C.GAMEMODE_MENU);
        c.write(S.gCurrentMenuId, 4, C.MENU_CREDITS);
        expect(dkrSource.createSession(c.memory)?.poll()).toMatchObject({ phase: 'cutscene', locationId: 'cutscene' });
    });

    it('reads Tracks mode, and leaves the merged save out there', () => {
        const c = withRacers(adventure());
        c.write(FLAGS + C.ASSET_LEVEL_FOSSILCANYON * 4, 4, C.RACE_CLEARED);
        c.write(S.gIsInTracksMode, 4, 1);
        const state = dkrSource.createSession(c.memory)?.poll();
        expect(state?.flags).toEqual({ tracksMode: true });
        expect(state?.inventory).toEqual([]);
    });

    it("reads a boss's vehicle and names the boss", () => {
        const c = withRacers(adventure());
        c.write(S.gMapId, 4, C.ASSET_LEVEL_TRICKYTOPS1);
        c.write((RACERS[1] ?? 0) + O['struct Object_Racer.vehicleID'], 1, C.VEHICLE_BOSSES);
        c.write((RACERS[1] ?? 0) + O['struct Object_Racer.characterId'], 1, 0x7f);
        expect(dkrSource.createSession(c.memory)?.poll()?.enemies?.[0]?.label).toBe('Tricky');
    });

    it('reads a loading level without its half-filled racer list', () => {
        const c = adventure();
        c.write(S.gIsLoading, 1, 1);
        c.write(S.gNumRacers, 4, 8);
        c.write(S.gRacersByPort, 4, LIST);
        expect(dkrSource.createSession(c.memory)?.poll()).toMatchObject({ phase: 'loading', locationId: 'fossil-canyon' });
    });

    it('has no state while the racers are still spawning, or before the boot sets the game mode', () => {
        const spawning = adventure();
        spawning.write(S.gNumRacers, 4, 8);
        spawning.write(S.gRacersByPort, 4, LIST);
        expect(dkrSource.createSession(spawning.memory)?.poll()).toBeNull();
        /* gGameMode and gMapId still BSS zeros: GAMEMODE_INGAME on Central Area, with no racers */
        const booting = adventure();
        booting.write(S.gMapId, 4, C.ASSET_LEVEL_CENTRALAREAHUB);
        expect(dkrSource.createSession(booting.memory)?.poll()).toBeNull();
    });

    it("refuses level header and world counts that aren't this build's", () => {
        const c = withRacers(adventure());
        c.write(S.gNumberOfLevelHeaders, 4, 0);
        expect(() => dkrSource.createSession(c.memory)?.poll()).toThrow(/0 level headers, not 65/);
        c.write(S.gNumberOfLevelHeaders, 4, LEVELS);
        c.write(S.gNumberOfWorlds, 4, 7);
        expect(() => dkrSource.createSession(c.memory)?.poll()).toThrow(/7 worlds, not 6/);
    });

    it('refuses a racer pointer outside RAM and more racers than a race holds', () => {
        const c = adventure();
        c.write(S.gNumRacers, 4, 1);
        c.write(S.gRacersByPort, 4, 0x1234);
        expect(() => dkrSource.createSession(c.memory)?.poll()).toThrow(/racer list 0x1234 is not in RAM/);
        c.write(S.gNumRacers, 4, 9);
        expect(() => dkrSource.createSession(c.memory)?.poll()).toThrow(/9 racers/);
    });
});
