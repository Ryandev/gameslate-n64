/*! Derived from Unstripped/decomp_dk64 (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import type { Condition, MapLandmark } from '@gameslate/sdk';
import { CONSTANTS as C, OFFSETS as O } from './addresses.js';
import type { Vec3 } from './collision.js';
import type { GlobalTables } from './global-data.js';
import { WORLD_ISLES } from './maps.js';
import type { Placement } from './objects.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { BLUEPRINT_FLAG_BASE, FAIRY_FLAGS, FILE_FLAG_SET, fileFlagBit, KONGS, modelBit } from './save.js';
import type { ActorRecord, SpawnNodeRef } from './setup.js';

/*
 * The collectibles each map places, each with the save bit the game itself tests for it, so the
 * phone hides one once it's collected (dk64 decompilation, CC0). Everything here is read from the
 * player's ROM; nothing of it is committed.
 *
 * - Golden bananas and Helm's banana medals placed as models: a placed model of type
 *   COLLECTABLE_GOLDEN_BANANA(_ALT) or COLLECTABLE_BANANA_MEDAL with a row in gMapObjectFlags is
 *   left out at load once its flag is set (modelSlotsLoadMap tests flagGetForMapObject); the row's
 *   value is the kong who can take it (enum MapObjectKongOnly, modelFlagsApplyState).
 * - Golden bananas in bonus barrels: an ACTOR_BONUS_BARREL whose custom data names a reward
 *   (TagBarrelSpawnParams.flagIndex) is despawned once gRewardDropFlags[flagIndex - 1] is set, and
 *   spawns that kong's golden banana with that flag when won (80150_barrels.c). On 0xBA and 0xBC
 *   the barrel sets a temporary flag instead and spawns nothing, so those aren't pins.
 * - Blueprints: a Kasplat (ACTOR_KONG_ITEM_ENEMY_*, placed by spawn nodes) carries its kong's
 *   blueprint of its world while flag 0x1D5 + world × 5 + kong is clear, outside the bonus and
 *   multiplayer worlds (kongItemEnemyUpdate, B5EC0_kong_item_enemy.c). Its kong is
 *   sKongItemEnemyKongByMode of the mode its update passes: 241 Donkey, 242 Diddy, 243 Lanky,
 *   244 Tiny, 245 Chunky (gActorUpdateFuncs, 7BBD0_actor_collision.c).
 * - Banana Fairies: the spawn node whose map and id have a row in gSpawnFlagConditions with a
 *   fairy flag (0x24D-0x260) spawns only while it's clear (spawnFlagConditionMet), and the fairy
 *   sets it when photographed (C8C10.c).
 * - Coloured bananas, bunches and coins placed as models: each counted type (modelTypeIsCounted)
 *   has its own save bit past the file flags: 0x320, then the counted models of every world before
 *   this one, of the maps before this one in the same world, and of this setup before it
 *   (eepromCalculateTotalModelCount, modelTypeCountBeforeMap, modelSlotsLoadMap), read as bits of
 *   big-endian words (eepromReadBitfield).
 * - Banana balloons and rainbow coins' dirt piles (ACTOR_*_BANANA_BALLOON, ACTOR_MOUND): flag 0x26B plus
 *   the count of such records in every map's actor list before this map's, plus this list's before
 *   it (actorListInitOffsets, actorListBuildLookupTable, 8D3E0_actor_list.c).
 *
 * A map's world is gMapHubWorldIndex's, with the lobbies counted as DK Isles (mapGetHubWorldIndex
 * with checkBossMap). For the bonus and shop worlds the game asks which map the kong came from; a
 * map of those that holds a counted model would be ambiguous, so it's refused (the census finds
 * none).
 */

export interface MapPlacements {
    map: number;
    placements: readonly Placement[];
    actors: readonly ActorRecord[];
    spawnNodes: readonly SpawnNodeRef[];
}

/* the bonus stages and multiplayer arenas, where a Kasplat carries no blueprint (kongItemEnemyUpdate) */
const WORLD_BONUS = 9;
const WORLD_MULTIPLAYER = 10;
/* file bits: the counted models' bits start past the file flags (eepromCalculateTotalModelCount) */
const MODEL_BITS_START = 0x320;
/* actorListBuildLookupTable: the balloons' and dirt piles' flags start here */
const ACTOR_LIST_FLAG_BASE = 0x26b;
/* the two maps whose bonus barrel spawns no golden banana (BONUS_BARREL_BREAK, 80150_barrels.c) */
const BARRELS_WITHOUT_BANANA: ReadonlySet<number> = new Set([0xba, 0xbc]);

type CountedKind = 'banana' | 'bunch' | 'coin';
const COUNTED: ReadonlyMap<number, { kind: CountedKind; kong: number }> = new Map([
    [C.COLLECTABLE_BANANA_DK, { kind: 'banana', kong: 0 }],
    [C.COLLECTABLE_BANANA_DIDDY, { kind: 'banana', kong: 1 }],
    [C.COLLECTABLE_BANANA_LANKY, { kind: 'banana', kong: 2 }],
    [C.COLLECTABLE_BANANA_TINY, { kind: 'banana', kong: 3 }],
    [C.COLLECTABLE_BANANA_CHUNKY, { kind: 'banana', kong: 4 }],
    [C.COLLECTABLE_BANANA_BUNCH_DK, { kind: 'bunch', kong: 0 }],
    [C.COLLECTABLE_BANANA_BUNCH_DIDDY, { kind: 'bunch', kong: 1 }],
    [C.COLLECTABLE_BANANA_BUNCH_LANKY, { kind: 'bunch', kong: 2 }],
    [C.COLLECTABLE_BANANA_BUNCH_TINY, { kind: 'bunch', kong: 3 }],
    [C.COLLECTABLE_BANANA_BUNCH_CHUNKY, { kind: 'bunch', kong: 4 }],
    [C.COLLECTABLE_COIN_DK, { kind: 'coin', kong: 0 }],
    [C.COLLECTABLE_COIN_DIDDY, { kind: 'coin', kong: 1 }],
    [C.COLLECTABLE_COIN_LANKY, { kind: 'coin', kong: 2 }],
    [C.COLLECTABLE_COIN_TINY, { kind: 'coin', kong: 3 }],
    [C.COLLECTABLE_COIN_CHUNKY, { kind: 'coin', kong: 4 }],
]);

/* actorListGetTypeIdCount: the actor types that take a flag of their own, one each */
const BALLOONS: ReadonlyMap<number, number> = new Map([
    [C.ACTOR_DONKEY_BANANA_BALLOON, 0],
    [C.ACTOR_DIDDY_BANANA_BALLOON, 1],
    [C.ACTOR_LANKY_BANANA_BALLOON, 2],
    [C.ACTOR_TINY_BANANA_BALLOON, 3],
    [C.ACTOR_CHUNKY_BANANA_BALLOON, 4],
]);
const takesActorListFlag = (type: number) => BALLOONS.has(type) || type === C.ACTOR_MOUND;

const KASPLATS: ReadonlyMap<number, number> = new Map([
    [C.ACTOR_KONG_ITEM_ENEMY_DONKEY, 0],
    [C.ACTOR_KONG_ITEM_ENEMY_DIDDY, 1],
    [C.ACTOR_KONG_ITEM_ENEMY_LANKY, 2],
    [C.ACTOR_KONG_ITEM_ENEMY_TINY, 3],
    [C.ACTOR_KONG_ITEM_ENEMY_CHUNKY, 4],
]);
const BLUEPRINT_WORLDS = 8;

const GOLDEN_BANANAS: ReadonlySet<number> = new Set([C.COLLECTABLE_GOLDEN_BANANA, C.COLLECTABLE_GOLDEN_BANANA_ALT]);

const hex = (n: number) => n.toString(16);

/** The kong a map-object or reward value names (enum MapObjectKongOnly); throws on any other. */
export function kongOfValue(value: number, what: string): number {
    const kong = value - C.MAP_OBJ_DONKEY_ONLY;
    if (!Number.isInteger(kong) || kong < 0 || kong > C.MAP_OBJ_CHUNKY_ONLY - C.MAP_OBJ_DONKEY_ONLY) throw new Error(`${what}: kong value ${value} isn't one kong`);
    return kong;
}

const kongName = (kong: number) => {
    const name = KONGS[kong]?.name;
    if (name === undefined) throw new Error(`no kong ${kong}`);
    return name;
};

const bitCondition = (bit: { index: number; mask: number }): Condition => ({ bit: { set: FILE_FLAG_SET, index: bit.index, mask: bit.mask } });

interface PinSpec {
    id: string;
    label: string;
    category: string;
    world: Vec3;
    bit: { index: number; mask: number };
    context: string;
}

const pin = ({ world, bit, ...named }: PinSpec): MapLandmark => ({
    ...named,
    world: [world[0], world[1], world[2]],
    kind: 'poi',
    collectedBy: bitCondition(bit),
});

/** The world a map's collectibles count towards (mapGetHubWorldIndex(map, 1)). */
export function collectibleWorld(tables: GlobalTables, map: number): number {
    const world = tables.mapWorld[map];
    if (world === undefined) throw new Error(`map ${map} has no world`);
    return tables.lobbies.includes(map) ? WORLD_ISLES : world;
}

/** Every map's collectible pins, by map id, from all the maps' placements at once (the save bits count across maps). */
export function collectiblePins(tables: GlobalTables, maps: readonly MapPlacements[]): Map<number, MapLandmark[]> {
    const ordered = [...maps].sort((a, b) => a.map - b.map);
    const counted = (m: MapPlacements) => m.placements.filter(p => COUNTED.has(p.modelType)).length;
    const worldCounts = new Map<number, number>();
    for (const m of ordered) {
        const n = counted(m);
        if (n === 0) continue;
        const world = collectibleWorld(tables, m.map);
        /* past DK Isles: Hideout Helm, and the bonus stages and shops the game resolves through the previous map */
        if (world > WORLD_ISLES) throw new Error(`map ${m.map} holds counted models in world ${world}, outside the seven levels and DK Isles`);
        worldCounts.set(world, (worldCounts.get(world) ?? 0) + n);
    }
    const worldStart = (world: number) => {
        let sum = MODEL_BITS_START;
        for (let w = 0; w < world; w++) sum += worldCounts.get(w) ?? 0;
        return sum;
    };
    const countedSoFar = new Map<number, number>();
    let actorListFlags = ACTOR_LIST_FLAG_BASE;
    const out = new Map<number, MapLandmark[]>();
    for (const m of ordered) {
        const world = collectibleWorld(tables, m.map);
        const before = countedSoFar.get(world) ?? 0;
        countedSoFar.set(world, before + counted(m));
        const firstFlag = actorListFlags;
        actorListFlags += m.actors.filter(a => takesActorListFlag(a.actorType)).length;
        out.set(m.map, [
            ...modelPins(tables, m),
            ...countedPins(m, worldStart(world) + before),
            ...barrelPins(tables, m),
            ...actorListPins(m, firstFlag),
            ...spawnNodePins(tables, m, world),
        ]);
    }
    return out;
}

/** Golden bananas and medals placed as models, by their gMapObjectFlags row. */
function modelPins(tables: GlobalTables, m: MapPlacements): MapLandmark[] {
    return m.placements.flatMap(p => {
        const golden = GOLDEN_BANANAS.has(p.modelType);
        if (!golden && p.modelType !== C.COLLECTABLE_BANANA_MEDAL) return [];
        const row = tables.mapObjectFlags.find(r => r.map === m.map && r.id === p.mapObjectId);
        /* no row: a script registers its flag at run time (flagTempRegister), which isn't followed */
        if (!row) return [];
        const kong = kongName(kongOfValue(row.value, `map ${m.map} object ${p.mapObjectId}`));
        return [
            pin(
                golden
                    ? { id: `gb-${hex(row.flag)}`, label: `Golden banana (${kong})`, category: PIN_CATEGORIES.goldenBananas, world: p.position, bit: fileFlagBit(row.flag), context: `${kong}'s golden banana: only ${kong} can take it.` }
                    : { id: `medal-${hex(row.flag)}`, label: `Banana medal (${kong})`, category: PIN_CATEGORIES.medals, world: p.position, bit: fileFlagBit(row.flag), context: `${kong}'s banana medal: only ${kong} can take it.` },
            ),
        ];
    });
}

/** Coloured bananas, bunches and coins: their save bits run from `first` in setup order. */
function countedPins(m: MapPlacements, first: number): MapLandmark[] {
    let bit = first;
    return m.placements.flatMap(p => {
        const kind = COUNTED.get(p.modelType);
        if (!kind) return [];
        const at = bit++;
        const kong = kongName(kind.kong);
        const spec = {
            banana: { label: `Banana (${kong})`, category: PIN_CATEGORIES.bananas, context: `One of ${kong}'s coloured bananas.` },
            bunch: { label: `Banana bunch (${kong})`, category: PIN_CATEGORIES.bananas, context: `Five of ${kong}'s coloured bananas.` },
            coin: { label: `Coin (${kong})`, category: PIN_CATEGORIES.coins, context: `One of ${kong}'s banana coins.` },
        }[kind.kind];
        return [pin({ id: `${kind.kind}-${hex(at)}`, ...spec, world: p.position, bit: modelBit(at) })];
    });
}

/** Golden bananas won from bonus barrels. */
function barrelPins(tables: GlobalTables, m: MapPlacements): MapLandmark[] {
    if (BARRELS_WITHOUT_BANANA.has(m.map)) return [];
    return m.actors.flatMap(a => {
        if (a.actorType !== C.ACTOR_BONUS_BARREL) return [];
        const index = a.customData[O['TagBarrelSpawnParams.flagIndex'] / 4];
        /* flagLookupIdByIndex: 0 is no reward */
        if (index === undefined || index === 0) return [];
        const reward = tables.rewardDrops[index - 1];
        if (!reward) throw new Error(`map ${m.map}'s bonus barrel ${a.id} names reward ${index}, past gRewardDropFlags`);
        const kong = kongName(kongOfValue(reward.value, `reward ${index}`));
        return [
            pin({
                id: `gb-${hex(reward.flag)}`,
                label: `Bonus barrel: golden banana (${kong})`,
                category: PIN_CATEGORIES.goldenBananas,
                world: a.position,
                bit: fileFlagBit(reward.flag),
                context: `${kong}'s golden banana, won in this bonus barrel. The barrel is gone once it's won.`,
            }),
        ];
    });
}

/** Banana balloons and rainbow coins' dirt piles: one flag each, counted across every map's actor list. */
function actorListPins(m: MapPlacements, first: number): MapLandmark[] {
    let flag = first;
    return m.actors.flatMap(a => {
        if (!takesActorListFlag(a.actorType)) return [];
        const at = flag++;
        const balloonKong = BALLOONS.get(a.actorType);
        if (balloonKong === undefined) {
            return [pin({ id: `rainbow-${hex(at)}`, label: 'Rainbow coin dirt pile', category: PIN_CATEGORIES.coins, world: a.position, bit: fileFlagBit(at), context: 'A dirt pile with a rainbow coin buried in it.' })];
        }
        const kong = kongName(balloonKong);
        return [
            pin({
                id: `balloon-${hex(at)}`,
                label: `Banana balloon (${kong})`,
                category: PIN_CATEGORIES.bananas,
                world: a.position,
                bit: fileFlagBit(at),
                context: `Ten of ${kong}'s coloured bananas. Shoot it with ${kong}'s weapon from Funky's.`,
            }),
        ];
    });
}

/** Blueprints (Kasplats) and Banana Fairies, placed by spawn nodes. */
function spawnNodePins(tables: GlobalTables, m: MapPlacements, world: number): MapLandmark[] {
    const rawWorld = tables.mapWorld[m.map];
    return m.spawnNodes.flatMap(n => {
        const kasplat = KASPLATS.get(tables.spawnEntryType(n.entryIndex));
        if (kasplat !== undefined) {
            if (rawWorld === WORLD_BONUS || rawWorld === WORLD_MULTIPLAYER) return [];
            if (world >= BLUEPRINT_WORLDS) throw new Error(`map ${m.map}'s Kasplat is in world ${world}, past the blueprints' grid`);
            const flag = BLUEPRINT_FLAG_BASE + world * KONGS.length + kasplat;
            const kong = kongName(kasplat);
            return [
                pin({
                    id: `bp-${hex(flag)}`,
                    label: `Kasplat: ${kong}'s blueprint`,
                    category: PIN_CATEGORIES.blueprints,
                    world: n.position,
                    bit: fileFlagBit(flag),
                    context: `This Kasplat carries ${kong}'s blueprint for this level. Snide gives a golden banana for it.`,
                }),
            ];
        }
        const row = tables.spawnFlags.find(r => r.map === m.map && r.id === n.id);
        if (!row || !FAIRY_FLAGS.includes(row.flag)) return [];
        return [
            pin({
                id: `fairy-${hex(row.flag)}`,
                label: 'Banana Fairy',
                category: PIN_CATEGORIES.fairies,
                world: n.position,
                bit: fileFlagBit(row.flag),
                context: 'A Banana Fairy. Take its picture with the fairy camera to catch it.',
            }),
        ];
    });
}
