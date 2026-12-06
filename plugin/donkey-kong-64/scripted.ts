/*! Derived from Unstripped/decomp_dk64 (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import type { MapLandmark } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';
import type { Vec3 } from './collision.js';
import type { GlobalTables } from './global-data.js';
import type { Placement } from './objects.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { hex, kongName, kongOfValue, pin } from './pin-spec.js';
import { fileFlagBit, KEY_FLAGS } from './save.js';
import { mapPathsStarted, type ModelScript } from './scripts.js';
import type { ActorRecord, SpawnNodeRef } from './setup.js';

/*
 * The collectibles a script or the game's code hands out rather than a map placing them, each
 * pinned where the player gets it, with the save flag the game sets (dk64 decompilation, CC0).
 * The flags, map ids, actor types and node ids below are ids from the decomp's code (committed as
 * ids: core data-licensing.md, 2026-12-06); every position comes from the player's ROM.
 *
 * - Golden bananas a cutscene hands over: a model's script starts one of its map's camera paths
 *   (scripts.ts), and the path holds the item up before the kong with a reward's flag. Pinned at
 *   the model, where the kong stands to start it.
 * - Golden bananas the code hands out (CODE_GIVEN).
 * - Battle crowns: a model's script sends the kong to a battle arena (CS_CMD_PLAYER_EVENT with
 *   PLAYER_EVENT_SPARKLE_MAP_EXIT and the arena's map), whose controller drops the crown with that
 *   arena's flag when its timer runs out (bonusMazeChallengeUpdate and its flag switch, misnamed
 *   bonusGetSoundForMap, src/bonus/0_controller.c). Pinned at the model, the arena's pad.
 * - Boss keys 1-7: the boss of each world's boss map (gWorldBossMaps) drops its key
 *   (bossSpawnParticleRing) where it falls; pinned at the boss, where it starts. Key 8: a model
 *   whose script sets its flag (CS_CMD_SAVE_FLAG_SET), pinned at the model.
 *
 * A golden banana's kong is the reward row of its flag (flagLookupValueById, as the pickup
 * registers it: flagTempRegister); a flag with no row can be taken by any kong.
 */

export interface ScriptedSources {
    map: number;
    placements: readonly Placement[];
    actors: readonly ActorRecord[];
    spawnNodes: readonly SpawnNodeRef[];
    scripts: readonly ModelScript[];
    /** the reward indices each camera path of the map hands out (scripts.ts) */
    pathRewards: ReadonlyMap<number, number[]>;
}

/* gActorUpdateFuncs (7BBD0_actor_collision.c): the types whose update hands out a golden banana or a key */
const SQUAWKS_CARRIER = 233; /* actorPerMapCarrierUpdate */
const VULTURE = 194; /* behaviourEnemyBatUpdate */
const DOGADON = 236; /* bossPufftossStep (the boss overlay's names are shuffled: actors.ts) */
const MAD_JACK = 204; /* bossMainStep */
const PUFTOSS = 216; /* bossMadJackStep */
const KING_KUT_OUT = 165; /* bossSpawnerUpdate */

type Anchor = { node: number; type: number } | { nodeType: number } | { actor: number; type: number } | { model: number };

interface CodeGiven {
    /** the map its code runs on; none when the code tests no map (the census finds one placement) */
    map?: number;
    flag: number;
    anchor: Anchor;
    context: string;
}

const MINECART = 'Collect enough coins on this minecart ride: the golden banana is handed over at its end.';
const RACE = 'Win this race: the golden banana appears here.';

/* golden bananas the game's code hands out, each with the decomp function that does it */
export const CODE_GIVEN: readonly CodeGiven[] = [
    /* minecartCoinGoalUpdate{JungleJapes,FungiForest,CreepyCastle} (C8C10.c): the goal spawn node and the flag */
    { map: C.MAP_JUNGLE_JAPES_MINECART, flag: 0x18, anchor: { node: 0x10, type: SQUAWKS_CARRIER }, context: MINECART },
    { map: C.MAP_FUNGI_FOREST_MINECART, flag: 0xd7, anchor: { node: 0xe, type: SQUAWKS_CARRIER }, context: MINECART },
    { map: C.MAP_CREEPY_CASTLE_MINECART, flag: 0x13e, anchor: { node: 5, type: SQUAWKS_CARRIER }, context: MINECART },
    /* carryObjectUpdateScaled's break (9DD70.c): the boulder of actor-list id 0x17 */
    { flag: 0x19, anchor: { actor: 0x17, type: C.ACTOR_CHUNKY_ROCK }, context: 'Throw this boulder: the golden banana appears where it breaks.' },
    /* behaviourEnemyBatUpdate (B7490_enemy_swim_fly.c) spawns it on the bird */
    { flag: 0x44, anchor: { nodeType: VULTURE }, context: 'This bird carries a golden banana.' },
    /* the races' wins (src/race/52B0_competitor_motion.c, 6650_participant_motion.c): the flag set and the banana model shown */
    { map: C.MAP_GLOOMY_GALLEON_RACE, flag: 0xa5, anchor: { model: 0x3b }, context: RACE },
    { map: C.MAP_CREEPY_CASTLE_RACE, flag: 0x145, anchor: { model: 1 }, context: RACE },
];

/* bonusGetSoundForMap (src/bonus/0_controller.c): each battle arena's crown flag */
export const ARENA_CROWNS: ReadonlyMap<number, number> = new Map([
    [C.MAP_BEAVER_BRAWL, 0x261],
    [C.MAP_KRITTER_KARNAGE, 0x262],
    [C.MAP_ARENA_AMBUSH, 0x263],
    [C.MAP_MORE_KRITTER_KARNAGE, 0x264],
    [C.MAP_KAMIKAZE_KREMLINGS, 0x265],
    [C.MAP_FOREST_FRACAS, 0x266],
    [C.MAP_BISH_BASH_BRAWL, 0x267],
    [C.MAP_PLINTH_PANIC, 0x268],
    [C.MAP_PINNACLE_PALAVER, 0x269],
    [C.MAP_SHOCKWAVE_SHOWDOWN, 0x26a],
]);

/* each boss's flags in its bossSpawnParticleRing calls (src/boss) */
const KEY_DROPPERS: ReadonlyMap<number, readonly number[]> = new Map([
    [C.ACTOR_ARMYDILLO, [0x1a, 0x124]],
    [DOGADON, [0x4a, 0xec]],
    [MAD_JACK, [0x8a]],
    [PUFTOSS, [0xa8]],
    [KING_KUT_OUT, [0x13d]],
]);

const GOLDEN_BANANAS: ReadonlySet<number> = new Set([C.COLLECTABLE_GOLDEN_BANANA, C.COLLECTABLE_GOLDEN_BANANA_ALT]);

/** A golden banana's pin; `kongValue` is its reward row's value (MapObjectKongOnly, 0 for any kong). */
function goldenPin(flag: number, kongValue: number, world: Vec3, context: (kong: string) => string): MapLandmark {
    const kong = kongValue !== 0 ? kongName(kongOfValue(kongValue, `reward flag ${hex(flag)}`)) : null;
    return pin({
        id: `gb-${hex(flag)}`,
        label: `Golden banana (${kong ?? 'any kong'})`,
        category: PIN_CATEGORIES.goldenBananas,
        world,
        bit: fileFlagBit(flag),
        context: context(kong === null ? 'Any kong can take it' : `Only ${kong} can take it`),
    });
}

/** Every place a map puts an anchor. */
function findAnchor(m: ScriptedSources, anchor: Anchor, spawnEntryType: (entry: number) => number): Vec3[] {
    if ('model' in anchor) {
        return m.placements.filter(p => p.mapObjectId === anchor.model).map(p => {
            if (!GOLDEN_BANANAS.has(p.modelType)) throw new Error(`map ${hex(m.map)}'s model ${anchor.model} is type ${p.modelType}, not a golden banana`);
            return p.position;
        });
    }
    if ('actor' in anchor) return m.actors.filter(a => a.id === anchor.actor && a.actorType === anchor.type).map(a => a.position);
    if ('nodeType' in anchor) return m.spawnNodes.filter(n => spawnEntryType(n.entryIndex) === anchor.nodeType).map(n => n.position);
    return m.spawnNodes.filter(n => n.id === anchor.node && spawnEntryType(n.entryIndex) === anchor.type).map(n => n.position);
}

function codeGivenPins(tables: GlobalTables, m: ScriptedSources): MapLandmark[] {
    return CODE_GIVEN.flatMap(given => {
        if (given.map !== undefined && given.map !== m.map) return [];
        const at = findAnchor(m, given.anchor, tables.spawnEntryType);
        if (at.length > 1) throw new Error(`map ${hex(m.map)} places golden banana ${hex(given.flag)}'s holder ${at.length} times`);
        const where = at[0];
        if (!where) {
            if (given.map === undefined) return [];
            throw new Error(`map ${hex(m.map)} doesn't place golden banana ${hex(given.flag)}'s holder`);
        }
        /* the code hands the flag out with no reward index, so its kong is the row the pickup registers it by: none is any kong (flagLookupValueById) */
        const kongValue = tables.rewardDrops.find(r => r.flag === given.flag)?.value ?? 0;
        return [goldenPin(given.flag, kongValue, where, who => `${who}. ${given.context}`)];
    });
}

const placementOf = (m: ScriptedSources, modelId: number, what: string): Placement => {
    const p = m.placements.find(q => q.mapObjectId === modelId);
    if (!p) throw new Error(`map ${hex(m.map)}'s ${what} script runs on model ${modelId}, which its setup doesn't place`);
    return p;
};

function modelScriptPins(tables: GlobalTables, m: ScriptedSources): MapLandmark[] {
    const rewarding = new Set(m.pathRewards.keys());
    const out = new Map<string, MapLandmark>();
    /* a reward two paths or nodes of one model hand out is one pin; two models at two places would leave where it is unknown */
    const add = (landmark: MapLandmark) => {
        const seen = out.get(landmark.id);
        if (seen && seen.world.some((v, k) => v !== landmark.world[k])) throw new Error(`map ${hex(m.map)} hands out ${landmark.id} from two places`);
        out.set(landmark.id, landmark);
    };
    for (const script of m.scripts) {
        for (const path of mapPathsStarted(script, rewarding, `map ${hex(m.map)}`)) {
            for (const reward of m.pathRewards.get(path) ?? []) {
                const row = tables.rewardDrops[reward - 1];
                if (!row) throw new Error(`map ${hex(m.map)}'s camera path ${path} hands out reward ${reward}, past gRewardDropFlags`);
                add(goldenPin(row.flag, row.value, placementOf(m, script.modelId, 'cutscene').position, who => `${who}. The cutscene this starts hands it over.`));
            }
        }
        for (const cmd of script.nodes.flat()) {
            const crown = cmd.op === C.CS_CMD_PLAYER_EVENT && cmd.a === C.PLAYER_EVENT_SPARKLE_MAP_EXIT ? ARENA_CROWNS.get(cmd.b) : undefined;
            if (crown !== undefined) {
                add(
                    pin({
                        id: `crown-${hex(crown)}`,
                        label: 'Battle crown',
                        category: PIN_CATEGORIES.crowns,
                        world: placementOf(m, script.modelId, 'arena').position,
                        bit: fileFlagBit(crown),
                        context: 'This pad leads to a battle arena: last until the timer runs out for its battle crown.',
                    }),
                );
            }
            const key = cmd.op === C.CS_CMD_SAVE_FLAG_SET && cmd.b !== 0 ? KEY_FLAGS.findIndex(f => f === cmd.a) : -1;
            if (key >= 0) add(keyPin(key, placementOf(m, script.modelId, 'key').position, `Boss Key ${key + 1}.`));
        }
    }
    return [...out.values()];
}

function keyFlag(key: number): number {
    const flag = KEY_FLAGS[key];
    if (flag === undefined) throw new Error(`no Boss Key ${key + 1}`);
    return flag;
}

function keyPin(key: number, world: Vec3, context: string): MapLandmark {
    const flag = keyFlag(key);
    return pin({ id: `key-${hex(flag)}`, label: `Boss Key ${key + 1}`, category: PIN_CATEGORIES.keys, world, bit: fileFlagBit(flag), context });
}

/* Boss Keys 1-7 are the bosses'; Hideout Helm's model holds Boss Key 8, and DK Isles' boss map (K. Rool) has none */
const BOSS_KEYS = KEY_FLAGS.length - 1;

/* the boss of a world's boss map that drops its key */
function bossKeyPins(tables: GlobalTables, m: ScriptedSources): MapLandmark[] {
    return tables.bossMaps.slice(0, BOSS_KEYS).flatMap((bossMap, world) => {
        if (bossMap !== m.map) return [];
        const flag = keyFlag(world);
        const bosses = [
            ...m.spawnNodes.map(n => ({ type: tables.spawnEntryType(n.entryIndex), position: n.position })),
            ...m.actors.map(a => ({ type: a.actorType, position: a.position })),
        ].filter(b => KEY_DROPPERS.has(b.type));
        const boss = bosses[0];
        if (!boss || bosses.length > 1) throw new Error(`boss map ${hex(m.map)} places ${bosses.length} bosses that drop a key`);
        if (!KEY_DROPPERS.get(boss.type)?.includes(flag)) throw new Error(`boss map ${hex(m.map)}'s boss (type ${boss.type}) doesn't drop Boss Key ${world + 1}`);
        return [keyPin(world, boss.position, `Boss Key ${world + 1}: beat this arena's boss, and the key appears where it falls.`)];
    });
}

/**
 * Refuses an index where a code-given golden banana that names no map (the boulder, the vulture)
 * isn't pinned exactly once: each map pins every holder it places, so only all the maps together
 * show one is missing or doubled.
 */
export function checkMaplessGivenOnce(pins: ReadonlyMap<number, readonly MapLandmark[]>): void {
    for (const given of CODE_GIVEN) {
        if (given.map !== undefined) continue;
        const id = `gb-${hex(given.flag)}`;
        const n = [...pins.values()].reduce((sum, list) => sum + list.filter(p => p.id === id).length, 0);
        if (n !== 1) throw new Error(`golden banana ${hex(given.flag)} is pinned ${n} times across the maps, not once`);
    }
}

/** The collectibles a map's scripts and code hand out. */
export function scriptedPins(tables: GlobalTables, m: ScriptedSources): MapLandmark[] {
    return [...modelScriptPins(tables, m), ...codeGivenPins(tables, m), ...bossKeyPins(tables, m)];
}
