/*! Derived from DavidSM64/Diddy-Kong-Racing (CC0 1.0, its contributors) */
import { guard } from '@gameslate/sdk';
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import type { HeaderOf, MapEntry } from './object-map.js';

/*
 * What a level's object maps place for the player to find or go through, by each object's
 * behaviour (object_functions.c):
 *
 * - a world key (obj_init_worldkey) is there until its bit of Settings.keys is set;
 * - silver coins (obj_init_silvercoin, obj_init_silvercoin_adv2) are one set for the first
 *   adventure and another for Adventure Two, there only while the track's silver coin challenge
 *   is open;
 * - an exit (obj_loop_exit) takes the racer to a level. A boss has two at its door, of which only
 *   one works: WARP_BOSS_REMATCH once the world's eight balloons are in, else WARP_BOSS_FIRST;
 * - a teleport (obj_loop_teleport) is Central Area's way to Future Fun Land;
 * - a trophy cabinet (obj_loop_trophycab) starts the world's trophy race.
 *
 * An exit doesn't say what opens it: the door in front does (obj_loop_door), so an exit takes the
 * balloon counts of the nearest door, never a track's door to another level.
 */

type Place = Pick<MapEntry, 'x' | 'y' | 'z'>;

export type BossWarp = 'first' | 'rematch';

export interface LevelDoor extends Place {
    /** the level behind a track's door; other doors hold a number there that the game never reads */
    levelId?: number;
    balloons: number;
    /** counts the world's own balloons, not all of them */
    ofThisWorld: boolean;
    /** the count once the track is won and the boss beaten (the silver coins'), or a boss door's second */
    balloonsLater: number;
}

export interface LevelExit extends Place {
    destination: number;
    boss?: BossWarp;
    /** the door in front, when one stands there */
    door?: LevelDoor;
}

export interface LevelThings {
    keys: Array<Place & { keyId: number }>;
    silverCoins: Place[];
    /** the coins Adventure Two puts out instead */
    silverCoinsTwo: Place[];
    bananas: Place[];
    exits: LevelExit[];
    teleports: Array<Place & { destination: number }>;
    trophyCabinets: Place[];
    /** where Taj starts (the park warden, as the decomp names him) */
    taj: Place[];
}

const EXIT = 'struct LevelObjectEntry_Exit';
const DOOR = 'struct LevelObjectEntry_Door';
const KEY = 'struct LevelObjectEntry_WorldKey';
const TELEPORT = 'struct LevelObjectEntry_Teleport';
/* an exit whose level is -1 goes back where the racer came from (a track's end), not somewhere of its own */
const NO_LEVEL = 0xff;
/* enum BossRaceWarps (object_functions.h) */
const BOSS_WARPS: ReadonlyMap<number, BossWarp | undefined> = new Map([
    [-1, undefined],
    [0, 'first'],
    [1, 'rematch'],
]);
/* obj_init_worldkey keeps the low four bits */
const KEY_ID_MASK = 0xf;
/* an exit stands just behind its door: further than this it is another way's door */
const DOOR_REACH = 700;

const placeOf = ({ x, y, z }: MapEntry): Place => ({ x, y, z });

function needBytes(e: MapEntry, struct: keyof typeof SIZES): void {
    guard(e.bytes.length >= SIZES[struct], () => `object map: the ${struct} at ${e.at} is ${e.bytes.length} bytes long`);
}

function doorOf(e: MapEntry): LevelDoor {
    needBytes(e, DOOR);
    return {
        ...placeOf(e),
        ...(e.id === C.ASSET_OBJECT_ID_LEVELDOOR ? { levelId: e.view.getInt8(O[`${DOOR}.levelID`]) } : {}),
        balloons: e.view.getUint8(O[`${DOOR}.balloonCount`]),
        ofThisWorld: e.view.getInt8(O[`${DOOR}.localBalloons`]) !== 0,
        balloonsLater: e.view.getUint8(O[`${DOOR}.balloonCountOverride`]),
    };
}

function doorAt(exit: Place, destination: number, doors: readonly LevelDoor[]): LevelDoor | undefined {
    const away = (d: Place) => Math.hypot(d.x - exit.x, d.y - exit.y, d.z - exit.z);
    return doors
        .filter(d => (d.levelId === undefined || d.levelId === destination) && away(d) <= DOOR_REACH)
        .sort((a, b) => away(a) - away(b))[0];
}

function exitOf(e: MapEntry, doors: readonly LevelDoor[]): LevelExit[] {
    needBytes(e, EXIT);
    const destination = e.view.getUint8(O[`${EXIT}.destinationMapId`]);
    if (destination === NO_LEVEL) return [];
    const flag = e.view.getInt8(O[`${EXIT}.bossFlag`]);
    guard(BOSS_WARPS.has(flag), () => `object map: the exit at ${e.at} has boss flag ${flag}`);
    const boss = BOSS_WARPS.get(flag);
    const door = doorAt(e, destination, doors);
    return [{ ...placeOf(e), destination, ...(boss ? { boss } : {}), ...(door ? { door } : {}) }];
}

/** Everything both object maps place that a pin can mark, each kind in map order. */
export function readLevelThings(entries: readonly MapEntry[], headerOf: HeaderOf): LevelThings {
    const of = (behaviour: number) => entries.filter(e => headerOf(e.id).behaviour === behaviour);
    const doors = of(C.BHV_DOOR).map(doorOf);
    return {
        keys: of(C.BHV_WORLD_KEY).map(e => {
            needBytes(e, KEY);
            return { ...placeOf(e), keyId: e.view.getUint8(O[`${KEY}.keyID`]) & KEY_ID_MASK };
        }),
        silverCoins: of(C.BHV_SILVER_COIN).map(placeOf),
        silverCoinsTwo: of(C.BHV_SILVER_COIN_2).map(placeOf),
        bananas: of(C.BHV_BANANA).map(placeOf),
        exits: of(C.BHV_EXIT).flatMap(e => exitOf(e, doors)),
        teleports: of(C.BHV_TELEPORT).map(e => {
            needBytes(e, TELEPORT);
            return { ...placeOf(e), destination: e.view.getInt8(O[`${TELEPORT}.levelID`]) };
        }),
        trophyCabinets: of(C.BHV_TROPHY_CABINET).map(placeOf),
        taj: of(C.BHV_PARK_WARDEN).map(placeOf),
    };
}
