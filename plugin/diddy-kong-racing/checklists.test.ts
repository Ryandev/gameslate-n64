import { evaluate, findCounterChecklist, progressCountProblems, type CollectibleEntry } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C } from './addresses.js';
import { DKR_CHECKLISTS } from './checklists.js';
import { dkrPack } from './pack.js';
import { dkrState, type DkrRaw, type DkrSave } from './source.js';

const save = (over: Partial<DkrSave> = {}, course: Readonly<Record<number, number>> = {}): DkrSave => ({
    balloons: [0, 0, 0, 0, 0, 0],
    courseFlags: Array.from({ length: C.ASSET_LEVEL_HEADERS_COUNT }, (_, i) => course[i] ?? 0),
    keys: 0,
    bosses: 0,
    trophies: 0,
    tajFlags: 0,
    ttAmulet: 0,
    wizpigAmulet: 0,
    cutsceneFlags: 0,
    ...over,
});

const stateOf = (of: DkrSave, over: Partial<DkrRaw> = {}) =>
    dkrState(
        {
            gameMode: C.GAMEMODE_INGAME,
            menuId: 15,
            loading: false,
            paused: false,
            mapId: C.ASSET_LEVEL_CENTRALAREAHUB,
            tracksMode: false,
            player: { x: 0, y: 0, z: 0, yaw: 0, characterId: C.CHARACTER_DIDDY, vehicleId: C.VEHICLE_CAR, lap: 0, racePosition: 1, bananas: 0 },
            rivals: [],
            save: of,
            ...over,
        },
        0,
    );

type State = ReturnType<typeof stateOf>;
const rowsOf = (id: string): CollectibleEntry[] => {
    const set = DKR_CHECKLISTS.find(s => s.id === id);
    if (!set?.entries) throw new Error(`no checklist ${id}`);
    return set.entries;
};
const ticked = (id: string, state: State) =>
    rowsOf(id)
        .filter(e => e.collectedBy && evaluate(e.collectedBy, state) === 'met')
        .map(e => `${e.locationName}: ${e.name}`);
const names = (rows: readonly CollectibleEntry[]) => rows.map(e => e.name);

const HUB = C.ASSET_LEVEL_CENTRALAREAHUB;

describe("Diddy Kong Racing's checklists (design rule 12)", () => {
    it('opens a list from every count toward a whole, as long as the count goes', () => {
        expect(progressCountProblems(dkrPack.catalogue)).toEqual([]);
        for (const [counter, id, rows] of [['balloons', 'golden-balloons', 47], ['ttAmulet', 'tt-amulet', 4], ['wizpigAmulet', 'wizpig-amulet', 4]] as const) {
            expect(findCounterChecklist(dkrPack.catalogue, counter)?.id).toBe(id);
            expect(rowsOf(id)).toHaveLength(rows);
            expect(dkrPack.catalogue.counters.find(c => c.id === counter)?.max).toBe(rows);
            expect(new Set(rowsOf(id).map(e => JSON.stringify(e.collectedBy))).size).toBe(rows);
        }
    });

    it("ticks Central Area's balloons by their own bits, Taj's only once picked up", () => {
        const balloons = (...ids: number[]) => ids.reduce((bits, id) => bits | (0x10000 << id), 0);
        expect(ticked('golden-balloons', stateOf(save({}, { [HUB]: C.RACE_VISITED | balloons(6, 14, 11) })))).toEqual([
            'Central Area: Golden Balloon 2',
            'Central Area: Golden Balloon 4',
            "Central Area: Taj's hovercraft challenge",
        ]);
        /* the four standing in Central Area, each by its own bit */
        for (const [id, n] of [[2, 1], [6, 2], [10, 3], [14, 4]] as const)
            expect(ticked('golden-balloons', stateOf(save({}, { [HUB]: balloons(id) })))).toEqual([`Central Area: Golden Balloon ${n}`]);
        /* each of Taj's by its own bit */
        for (const [id, name] of [[3, 'car'], [11, 'hovercraft'], [12, 'plane']] as const)
            expect(ticked('golden-balloons', stateOf(save({}, { [HUB]: balloons(id) })))).toEqual([`Central Area: Taj's ${name} challenge`]);
        /* beaten, his balloon still standing */
        expect(ticked('golden-balloons', stateOf(save({ tajFlags: C.TAJ_FLAGS_CAR_CHAL_COMPLETED })))).toEqual([]);
        /* the same bits on a track are nothing of the hub's */
        expect(ticked('golden-balloons', stateOf(save({}, { [C.ASSET_LEVEL_WHALEBAY]: balloons(6) })))).toEqual([]);
    });

    it("ticks a track's two balloons apart, in both lists", () => {
        const won = stateOf(save({}, { [C.ASSET_LEVEL_WHALEBAY]: C.RACE_VISITED | C.RACE_CLEARED }));
        expect(ticked('golden-balloons', won)).toEqual(['Sherbet Island: Whale Bay: win the race']);
        expect(ticked('balloons-here', won)).toEqual(['Sherbet Island: Whale Bay: win the race']);
        const both = stateOf(save({}, { [C.ASSET_LEVEL_WHALEBAY]: C.RACE_CLEARED | C.RACE_CLEARED_SILVER_COINS }));
        expect(ticked('golden-balloons', both)).toEqual(['Sherbet Island: Whale Bay: win the race', 'Sherbet Island: Whale Bay: silver coins']);
    });

    it("lists the eight balloons of the world being driven in, and none in Central Area", () => {
        const here = (mapId: number) => rowsOf('balloons-here').filter(e => e.when && evaluate(e.when, stateOf(save(), { mapId })) === 'met');
        const sherbet = here(C.ASSET_LEVEL_WHALEBAY);
        expect(sherbet).toHaveLength(8);
        expect(new Set(sherbet.map(e => e.locationName))).toEqual(new Set(['Sherbet Island']));
        expect(names(sherbet)).toContain('Whale Bay: silver coins');
        expect(here(HUB)).toEqual([]);
        expect(rowsOf('balloons-here').filter(e => !e.when)).toEqual([]);
        expect(findCounterChecklist(dkrPack.catalogue, 'worldBalloons')?.id).toBe('balloons-here');
    });

    it("ticks a T.T. piece by its arena won, a Wizpig piece by the boss's second race and not the first", () => {
        expect(ticked('tt-amulet', stateOf(save({}, { [C.ASSET_LEVEL_FIREMOUNTAIN]: C.RACE_VISITED | C.RACE_CLEARED, [C.ASSET_LEVEL_SMOKEYCASTLE]: C.RACE_VISITED })))).toEqual([
            expect.stringMatching(/: Fire Mountain$/),
        ]);
        const bosses = (1 << C.WORLD_DINO_DOMAIN) | (1 << (C.WORLD_SHERBET_ISLAND + 6));
        expect(ticked('wizpig-amulet', stateOf(save({ bosses })))).toEqual(["Sherbet Island: Bubbler's second race"]);
        const all = [C.WORLD_DINO_DOMAIN, C.WORLD_SHERBET_ISLAND, C.WORLD_SNOWFLAKE_MOUNTAIN, C.WORLD_DRAGON_FOREST].map(world => ticked('wizpig-amulet', stateOf(save({ bosses: 1 << (world + 6) }))));
        expect(all).toEqual([["Dino Domain: Tricky's second race"], ["Sherbet Island: Bubbler's second race"], ["Snowflake Mountain: Bluey's second race"], ["Dragon Forest: Smokey's second race"]]);
    });

    it('leaves every row not tracked where the save is not read', () => {
        const all = DKR_CHECKLISTS.flatMap(s => s.entries ?? []);
        for (const state of [stateOf(save(), { tracksMode: true }), stateOf(save(), { gameMode: C.GAMEMODE_MENU })])
            expect(all.filter(e => !e.collectedBy || evaluate(e.collectedBy, state) !== 'unknown').map(e => e.id)).toEqual([]);
    });

    it('says what brings the silver coins out: the boss, or in Future Fun Land the win alone', () => {
        const where = (name: string) => rowsOf('golden-balloons').find(e => e.name === name)?.where;
        expect(where('Whale Bay: silver coins')).toBe('Win the race and beat Bubbler once to bring the silver coins out, then pick up all eight and finish first.');
        expect(where('Star City: silver coins')).toBe('Win the race to bring the silver coins out, then pick up all eight and finish first.');
    });
});
