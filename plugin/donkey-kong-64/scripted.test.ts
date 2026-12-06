import type { MapLandmark } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C } from './addresses.js';
import type { GlobalTables } from './global-data.js';
import type { Placement } from './objects.js';
import { CROWN_FLAGS, fileFlagBit, KEY_FLAGS } from './save.js';
import { ARENA_CROWNS, checkMaplessGivenOnce, CODE_GIVEN, scriptedPins, type ScriptedSources } from './scripted.js';
import type { ModelScript, ScriptCommand } from './scripts.js';
import type { ActorRecord, SpawnNodeRef } from './setup.js';

/* hand-made maps and tables; the ids are the decomp's (scripted.ts), every position made up */
const ISLES = C.MAP_DK_ISLES;
const BOSS_MAP = 0x08;
const KUT_OUT_MAP = 0xc7;
const HELM = C.MAP_HIDEOUT_HELM;
const SQUAWKS_ENTRY = 1;
const VULTURE_ENTRY = 2;
const ARMYDILLO_ENTRY = 3;
const DOGADON_ENTRY = 4;
const OTHER_ENTRY = 5;
const ENTRY_TYPES = new Map([
    [SQUAWKS_ENTRY, 233],
    [VULTURE_ENTRY, 194],
    [ARMYDILLO_ENTRY, C.ACTOR_ARMYDILLO],
    [DOGADON_ENTRY, 236],
]);

const TABLES: GlobalTables = {
    mapObjectFlags: [],
    spawnFlags: [],
    /* reward 1 is Chunky's 0x1a8, reward 2 any kong's 0x1c4; the minecart's 0x18 is Diddy's, the boulder's 0x19 Chunky's */
    rewardDrops: [
        { flag: 0x1a8, value: C.MAP_OBJ_CHUNKY_ONLY },
        { flag: 0x1c4, value: 0 },
        { flag: 0x18, value: C.MAP_OBJ_DIDDY_ONLY },
        { flag: 0x19, value: C.MAP_OBJ_CHUNKY_ONLY },
        { flag: 0x44, value: C.MAP_OBJ_LANKY_ONLY },
    ],
    mapWorld: [],
    lobbies: [],
    bossMaps: [BOSS_MAP, 0xc5, 0x9a, 0x6f, 0x53, 0xc4, KUT_OUT_MAP, 0xcb],
    hooks: [],
    spawnEntryType: entry => ENTRY_TYPES.get(entry) ?? 0,
};

const place = (mapObjectId: number, x: number, modelType = 0): Placement => ({ modelType, mapObjectId, position: [x, 1, 2], rotation: [0, 0, 0], scale: 1 });
const node = (entryIndex: number, id: number, x: number): SpawnNodeRef => ({ entryIndex, id, position: [x, 3, 4] });
const actor = (actorType: number, id: number, x: number): ActorRecord => ({ actorType, id, position: [x, 5, 6], customData: [] });
const cmd = (op: number, a: number, b = 0, c = 0): ScriptCommand => ({ op, a, b, c });
const script = (modelId: number, ...nodes: ScriptCommand[][]): ModelScript => ({ modelId, nodes });
const mapOf = (map: number, parts: Partial<ScriptedSources> = {}): ScriptedSources => ({ map, placements: [], actors: [], spawnNodes: [], scripts: [], pathRewards: new Map(), ...parts });
const ids = (m: ScriptedSources) => scriptedPins(TABLES, m).map(p => p.id);
const bitOf = (flag: number) => ({ bit: { set: 'file', ...fileFlagBit(flag) } });

describe('what scripts hand out (scripted.ts)', () => {
    it('pins a cutscene\'s golden banana at the model that starts it, with its reward\'s flag and kong, once', () => {
        const m = mapOf(ISLES, {
            placements: [place(48, 100), place(49, 200)],
            scripts: [script(48, [cmd(C.CS_CMD_CAM_PATH_START, 13)], [cmd(C.CS_CMD_CAM_PATH_START, 15)]), script(49, [cmd(C.CS_CMD_CAM_PATH_START, 14)])],
            pathRewards: new Map([
                [13, [1]],
                [15, [1]],
                [14, [2]],
            ]),
        });
        expect(scriptedPins(TABLES, m)).toEqual([
            {
                id: 'gb-1a8',
                label: 'Golden banana (Chunky Kong)',
                category: 'golden-bananas',
                world: [100, 1, 2],
                kind: 'poi',
                collectedBy: bitOf(0x1a8),
                context: 'Only Chunky Kong can take it. The cutscene this starts hands it over.',
            },
            expect.objectContaining({ id: 'gb-1c4', label: 'Golden banana (any kong)', world: [200, 1, 2], context: 'Any kong can take it. The cutscene this starts hands it over.' }),
        ]);
    });

    it('takes a cutscene banana\'s kong from the reward row it hands out, not from another row of its flag', () => {
        const tables = { ...TABLES, rewardDrops: [{ flag: 0x1a8, value: C.MAP_OBJ_CHUNKY_ONLY }, { flag: 0x1a8, value: C.MAP_OBJ_LANKY_ONLY }] };
        const m = mapOf(ISLES, { placements: [place(48, 1)], scripts: [script(48, [cmd(C.CS_CMD_CAM_PATH_START, 13)])], pathRewards: new Map([[13, [2]]]) });
        expect(scriptedPins(tables, m)).toEqual([expect.objectContaining({ id: 'gb-1a8', label: 'Golden banana (Lanky Kong)' })]);
    });

    it('refuses a reward two models hand out from two places', () => {
        const m = mapOf(ISLES, {
            placements: [place(48, 1), place(49, 2)],
            scripts: [script(48, [cmd(C.CS_CMD_CAM_PATH_START, 13)]), script(49, [cmd(C.CS_CMD_CAM_PATH_START, 14)])],
            pathRewards: new Map([
                [13, [1]],
                [14, [1]],
            ]),
        });
        expect(() => ids(m)).toThrow(/map .* hands out gb-1a8 from two places/);
    });

    it('leaves out a path started on the global paths, and refuses a model it doesn\'t place and a reward past the table', () => {
        const global = script(48, [cmd(C.CS_CMD_CAM_GLOBAL_PATHS_SET, 1), cmd(C.CS_CMD_CAM_PATH_START, 13)]);
        expect(ids(mapOf(ISLES, { placements: [place(48, 1)], scripts: [global], pathRewards: new Map([[13, [1]]]) }))).toEqual([]);
        const starts = script(48, [cmd(C.CS_CMD_CAM_PATH_START, 13)]);
        expect(() => ids(mapOf(ISLES, { scripts: [starts], pathRewards: new Map([[13, [1]]]) }))).toThrow(/runs on model 48, which its setup doesn't place/);
        expect(() => ids(mapOf(ISLES, { placements: [place(48, 1)], scripts: [starts], pathRewards: new Map([[13, [9]]]) }))).toThrow(/hands out reward 9, past gRewardDropFlags/);
    });

    it('pins an arena pad\'s battle crown by the arena it sends the kong to, and nothing for another map exit', () => {
        const pad = script(153, [cmd(C.CS_CMD_PLAYER_EVENT, C.PLAYER_EVENT_SPARKLE_MAP_EXIT, C.MAP_KRITTER_KARNAGE, 2)]);
        const warp = script(154, [cmd(C.CS_CMD_PLAYER_EVENT, C.PLAYER_EVENT_SPARKLE_MAP_EXIT, C.MAP_JUNGLE_JAPES, 2)]);
        const otherEvent = script(155, [cmd(C.CS_CMD_PLAYER_EVENT, C.PLAYER_EVENT_SPARKLE_MAP_EXIT + 1, C.MAP_BEAVER_BRAWL, 2)]);
        const pins = scriptedPins(TABLES, mapOf(C.MAP_JUNGLE_JAPES, { placements: [place(153, 7), place(154, 8), place(155, 9)], scripts: [pad, warp, otherEvent] }));
        expect(pins).toEqual([expect.objectContaining({ id: 'crown-262', label: 'Battle crown', category: 'crowns', world: [7, 1, 2], collectedBy: bitOf(0x262) })]);
    });

    it('knows every arena\'s crown, and each is one the pause menu counts', () => {
        expect([...ARENA_CROWNS.values()].sort((a, b) => a - b)).toEqual([...CROWN_FLAGS].sort((a, b) => a - b));
    });

    it('pins a key a model\'s script sets, not one it clears or another flag', () => {
        const sets = script(3, [cmd(C.CS_CMD_SAVE_FLAG_SET, 0x17c, 1)]);
        const clears = script(4, [cmd(C.CS_CMD_SAVE_FLAG_SET, 0x13d, 0)]);
        const other = script(5, [cmd(C.CS_CMD_SAVE_FLAG_SET, 0x17d, 1)]);
        const pins = scriptedPins(TABLES, mapOf(HELM, { placements: [place(3, 11), place(4, 12), place(5, 13)], scripts: [sets, clears, other] }));
        expect(pins).toEqual([expect.objectContaining({ id: 'key-17c', label: 'Boss Key 8', category: 'keys', world: [11, 1, 2], collectedBy: bitOf(0x17c) })]);
    });
});

describe('what the code hands out (scripted.ts)', () => {
    it('pins the minecart\'s golden banana at its goal node, only on its map and only of its type', () => {
        const nodes = [node(SQUAWKS_ENTRY, 0xf, 1), node(SQUAWKS_ENTRY, 0x10, 2), node(OTHER_ENTRY, 0x10, 3)];
        expect(scriptedPins(TABLES, mapOf(C.MAP_JUNGLE_JAPES_MINECART, { spawnNodes: nodes }))).toEqual([
            expect.objectContaining({ id: 'gb-18', label: 'Golden banana (Diddy Kong)', world: [2, 3, 4], collectedBy: bitOf(0x18) }),
        ]);
        expect(ids(mapOf(C.MAP_JUNGLE_JAPES, { spawnNodes: nodes }))).toEqual([]);
    });

    it('pins the boulder and the vulture on whatever map places them, and nothing where none is', () => {
        const m = mapOf(C.MAP_JUNGLE_JAPES, { actors: [actor(C.ACTOR_CHUNKY_ROCK, 6, 1), actor(C.ACTOR_CHUNKY_ROCK, 0x17, 2), actor(0, 0x17, 3)], spawnNodes: [node(VULTURE_ENTRY, 18, 4)] });
        expect(scriptedPins(TABLES, m)).toEqual([
            expect.objectContaining({ id: 'gb-19', label: 'Golden banana (Chunky Kong)', world: [2, 5, 6] }),
            expect.objectContaining({ id: 'gb-44', label: 'Golden banana (Lanky Kong)', world: [4, 3, 4] }),
        ]);
        expect(ids(mapOf(C.MAP_ANGRY_AZTEC))).toEqual([]);
    });

    it('pins a race\'s golden banana at its model, any kong\'s when its flag has no reward row', () => {
        const m = mapOf(C.MAP_GLOOMY_GALLEON_RACE, { placements: [place(0x3b, 9, C.COLLECTABLE_GOLDEN_BANANA)] });
        expect(scriptedPins(TABLES, m)).toEqual([expect.objectContaining({ id: 'gb-a5', label: 'Golden banana (any kong)', world: [9, 1, 2] })]);
    });

    it('refuses a holder its map lacks or places twice, and a race model that isn\'t a golden banana', () => {
        expect(() => ids(mapOf(C.MAP_JUNGLE_JAPES_MINECART))).toThrow(/doesn't place golden banana 18's holder/);
        const twice = [node(SQUAWKS_ENTRY, 0x10, 1), node(SQUAWKS_ENTRY, 0x10, 2)];
        expect(() => ids(mapOf(C.MAP_JUNGLE_JAPES_MINECART, { spawnNodes: twice }))).toThrow(/places golden banana 18's holder 2 times/);
        expect(() => ids(mapOf(C.MAP_JUNGLE_JAPES, { spawnNodes: [node(VULTURE_ENTRY, 1, 1), node(VULTURE_ENTRY, 2, 2)] }))).toThrow(/golden banana 44's holder 2 times/);
        expect(() => ids(mapOf(C.MAP_CREEPY_CASTLE_RACE, { placements: [place(1, 1, C.COLLECTABLE_BANANA_DK)] }))).toThrow(/model 1 is type .*, not a golden banana/);
    });

    it('lists seven code-given golden bananas, each flag once', () => {
        expect(CODE_GIVEN).toHaveLength(7);
        expect(new Set(CODE_GIVEN.map(g => g.flag)).size).toBe(CODE_GIVEN.length);
    });

    it('requires the boulder\'s and the vulture\'s golden bananas once across all the maps', () => {
        const gb = (flag: number): MapLandmark => ({ id: `gb-${flag.toString(16)}`, label: '', kind: 'poi', world: [0, 0, 0] });
        expect(() => checkMaplessGivenOnce(new Map([[7, [gb(0x19)]], [0x10, [gb(0x44), gb(0x18)]]]))).not.toThrow();
        expect(() => checkMaplessGivenOnce(new Map([[7, [gb(0x19)]]]))).toThrow(/golden banana 44 is pinned 0 times/);
        expect(() => checkMaplessGivenOnce(new Map([[7, [gb(0x19)]], [8, [gb(0x19)]], [0x10, [gb(0x44)]]]))).toThrow(/golden banana 19 is pinned 2 times/);
    });
});

describe('the boss keys (scripted.ts)', () => {
    it('pins a world\'s key at the boss of its boss map, from a spawn node or the setup', () => {
        expect(scriptedPins(TABLES, mapOf(BOSS_MAP, { spawnNodes: [node(ARMYDILLO_ENTRY, 1, 5), node(OTHER_ENTRY, 2, 6)] }))).toEqual([
            expect.objectContaining({ id: 'key-1a', label: 'Boss Key 1', category: 'keys', world: [5, 3, 4], collectedBy: bitOf(KEY_FLAGS[0] ?? -1) }),
        ]);
        expect(ids(mapOf(KUT_OUT_MAP, { actors: [actor(165, 4, 7)] }))).toEqual(['key-13d']);
    });

    it('gives no key on DK Isles\' boss map, and none on a map no world fights its boss on', () => {
        expect(ids(mapOf(0xcb, { spawnNodes: [node(ARMYDILLO_ENTRY, 1, 5)] }))).toEqual([]);
        expect(ids(mapOf(C.MAP_JUNGLE_JAPES, { spawnNodes: [node(ARMYDILLO_ENTRY, 1, 5)] }))).toEqual([]);
    });

    it('refuses a boss map with no boss or two, and a boss that doesn\'t drop that world\'s key', () => {
        expect(() => ids(mapOf(BOSS_MAP))).toThrow(/boss map 8 places 0 bosses/);
        expect(() => ids(mapOf(BOSS_MAP, { spawnNodes: [node(ARMYDILLO_ENTRY, 1, 5), node(DOGADON_ENTRY, 2, 6)] }))).toThrow(/places 2 bosses/);
        expect(() => ids(mapOf(BOSS_MAP, { spawnNodes: [node(DOGADON_ENTRY, 1, 5)] }))).toThrow(/boss \(type 236\) doesn't drop Boss Key 1/);
    });
});
