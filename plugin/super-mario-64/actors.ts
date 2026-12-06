import type { EnemyActor, NpcActor } from '@gameslate/sdk';
import { CONSTANTS as C, SYMBOLS as S } from './addresses.js';

/*
 * Which objects in gObjectPool are actors the map shows, by behaviour script. Every behaviour
 * lives in segment 0x13 (behavior_data.c, loaded by `LOAD_RAW 0x13` in levels/scripts.c), and
 * an object holds its script as a virtual address (create_object is always handed
 * segmented_to_virtual(behavior)), so a script is matched by its offset in that segment:
 * the object's address less sSegmentTable[0x13], against the map's segmented address.
 * Behaviours not listed here (coins, particles, platforms, spawners, Mario) are left out: the
 * contract has no generic actor, and a dot per coin would bury the ones that matter. So that a
 * wrong segment base can't pass as "no actors", Mario's own object must resolve to bhvMario.
 * (source.ts lets a short run of misses go untracked: an area change frees Mario's slot before
 * gMarioObject moves.)
 *
 * A poll can land mid-spawn: allocate_object marks a reused slot active and zeroes its fields
 * before create_object writes `behavior` (curBhvCommand keeps the old occupant's script too, so
 * it can't tell), and the caller sets the position after that. Such a slot shows its old
 * occupant at the origin for that one poll; the next poll reads it whole.
 */

export type Sm64ActorKind = 'enemy' | 'npc';

/* names only: the character, never the game's own text */
const BEHAVIOURS: ReadonlyArray<readonly [number, Sm64ActorKind, string]> = [
    [S.bhvGoomba, 'enemy', 'Goomba'],
    [S.bhvBobomb, 'enemy', 'Bob-omb'],
    /* Koopa the Quick shares this script (koopa.inc.c), told apart by oBhvParams2ndByte */
    [S.bhvKoopa, 'enemy', 'Koopa'],
    [S.bhvChainChomp, 'enemy', 'Chain Chomp'],
    [S.bhvKingBobomb, 'enemy', 'King Bob-omb'],
    [S.bhvBoo, 'enemy', 'Boo'],
    [S.bhvBooInCastle, 'enemy', 'Boo'],
    [S.bhvBooWithCage, 'enemy', 'Boo'],
    [S.bhvGhostHuntBoo, 'enemy', 'Boo'],
    [S.bhvMerryGoRoundBoo, 'enemy', 'Boo'],
    [S.bhvBalconyBigBoo, 'enemy', 'Big Boo'],
    [S.bhvGhostHuntBigBoo, 'enemy', 'Big Boo'],
    [S.bhvMerryGoRoundBigBoo, 'enemy', 'Big Boo'],
    [S.bhvSmallBully, 'enemy', 'Bully'],
    [S.bhvSmallChillBully, 'enemy', 'Bully'],
    [S.bhvBigBully, 'enemy', 'Big Bully'],
    [S.bhvBigBullyWithMinions, 'enemy', 'Big Bully'],
    [S.bhvBigChillBully, 'enemy', 'Chill Bully'],
    [S.bhvThwomp, 'enemy', 'Thwomp'],
    [S.bhvThwomp2, 'enemy', 'Thwomp'],
    [S.bhvSmallWhomp, 'enemy', 'Whomp'],
    [S.bhvWhompKingBoss, 'enemy', 'Whomp King'],
    [S.bhvPiranhaPlant, 'enemy', 'Piranha Plant'],
    [S.bhvFirePiranhaPlant, 'enemy', 'Fire Piranha Plant'],
    [S.bhvEnemyLakitu, 'enemy', 'Lakitu'],
    [S.bhvSpiny, 'enemy', 'Spiny'],
    [S.bhvFlyGuy, 'enemy', 'Fly Guy'],
    [S.bhvSnufit, 'enemy', 'Snufit'],
    [S.bhvScuttlebug, 'enemy', 'Scuttlebug'],
    [S.bhvMontyMole, 'enemy', 'Monty Mole'],
    [S.bhvHeaveHo, 'enemy', 'Heave-Ho'],
    [S.bhvMrBlizzard, 'enemy', 'Mr. Blizzard'],
    [S.bhvMrI, 'enemy', 'Mr. I'],
    [S.bhvCirclingAmp, 'enemy', 'Amp'],
    [S.bhvHomingAmp, 'enemy', 'Amp'],
    [S.bhvChuckya, 'enemy', 'Chuckya'],
    [S.bhvBulletBill, 'enemy', 'Bullet Bill'],
    [S.bhvSkeeter, 'enemy', 'Skeeter'],
    [S.bhvBubba, 'enemy', 'Bubba'],
    [S.bhvSushiShark, 'enemy', 'Sushi'],
    [S.bhvUnagi, 'enemy', 'Unagi'],
    [S.bhvKlepto, 'enemy', 'Klepto'],
    [S.bhvSwoop, 'enemy', 'Swoop'],
    [S.bhvPokey, 'enemy', 'Pokey'],
    [S.bhvSpindrift, 'enemy', 'Spindrift'],
    [S.bhvMoneybag, 'enemy', 'Moneybags'],
    [S.bhvMadPiano, 'enemy', 'Mad Piano'],
    [S.bhvWigglerHead, 'enemy', 'Wiggler'],
    [S.bhvEyerokHand, 'enemy', 'Eyerok'],
    [S.bhvBowser, 'enemy', 'Bowser'],
    [S.bhvBobombBuddy, 'npc', 'Bob-omb Buddy'],
    [S.bhvBobombBuddyOpensCannon, 'npc', 'Bob-omb Buddy'],
    [S.bhvToadMessage, 'npc', 'Toad'],
    [S.bhvMips, 'npc', 'MIPS'],
    [S.bhvHoot, 'npc', 'Hoot'],
    [S.bhvUkiki, 'npc', 'Ukiki'],
    [S.bhvRacingPenguin, 'npc', 'Racing Penguin'],
    [S.bhvSmallPenguin, 'npc', 'Baby Penguin'],
    [S.bhvTuxiesMother, 'npc', 'Mother Penguin'],
    [S.bhvYoshi, 'npc', 'Yoshi'],
    [S.bhvDorrie, 'npc', 'Dorrie'],
    [S.bhvMantaRay, 'npc', 'Manta Ray'],
];

const SEGMENT_SHIFT = 24;
const SEGMENT_OFFSET_MASK = 0x00ffffff;
/* the cached-segment bits segmented_to_virtual ORs in and memory.c's tables strip */
const PHYSICAL_MASK = 0x1fffffff;
const FULL_TURN = 0x10000;

/** The segment every behaviour script is linked in (0x13), from the scripts' own addresses. */
export const BEHAVIOUR_SEGMENT = S.bhvGoomba >>> SEGMENT_SHIFT;

/* behaviour offset in its segment → what it is */
const BY_OFFSET: ReadonlyMap<number, { kind: Sm64ActorKind; label: string }> = new Map(
    BEHAVIOURS.map(([address, kind, label]) => {
        if (address >>> SEGMENT_SHIFT !== BEHAVIOUR_SEGMENT)
            throw new Error(`Super Mario 64 behaviour ${label} at 0x${address.toString(16)} is not in segment 0x${BEHAVIOUR_SEGMENT.toString(16)}`);
        return [address & SEGMENT_OFFSET_MASK, { kind, label }];
    }),
);

const KOOPA_OFFSET = S.bhvKoopa & SEGMENT_OFFSET_MASK;
const KOOPA_THE_QUICK = new Set<number>([C.KOOPA_BP_KOOPA_THE_QUICK_BOB, C.KOOPA_BP_KOOPA_THE_QUICK_THI]);

const MARIO_OFFSET = S.bhvMario & SEGMENT_OFFSET_MASK;

/** A behaviour pointer's offset in the behaviour segment, loaded at `behaviourBase`. */
const offsetIn = (behavior: number, behaviourBase: number) => (behavior & PHYSICAL_MASK) - behaviourBase;

/** Whether Mario's object's behaviour lands on bhvMario at this segment base. */
export const placesMario = (marioBehavior: number, behaviourBase: number) => offsetIn(marioBehavior, behaviourBase) === MARIO_OFFSET;

/** Throws unless Mario's object's behaviour lands on bhvMario: the segment base is right. */
export function checkBehaviourBase(marioBehavior: number, behaviourBase: number): void {
    if (!placesMario(marioBehavior, behaviourBase))
        throw new Error(
            `Super Mario 64's behaviour segment at 0x${behaviourBase.toString(16)} doesn't place Mario's script (0x${(marioBehavior >>> 0).toString(16)}) at bhvMario`,
        );
}

/** One active slot of gObjectPool, as read. */
export interface Sm64Object {
    slot: number;
    /** Object.behavior, a virtual address */
    behavior: number;
    /** header.gfx.areaIndex: the area the object was spawned in */
    areaIndex: number;
    x: number;
    y: number;
    z: number;
    /** oFaceAngleYaw, an s32 holding a 16-bit turn */
    yaw: number;
    /** oBhvParams2ndByte */
    bhvParam2: number;
}

/** What an object is, or undefined for a behaviour the table doesn't name. */
export function classifyObject(obj: Pick<Sm64Object, 'behavior' | 'bhvParam2'>, behaviourBase: number) {
    const offset = offsetIn(obj.behavior, behaviourBase);
    if (offset === KOOPA_OFFSET && KOOPA_THE_QUICK.has(obj.bhvParam2)) return { kind: 'npc' as const, label: 'Koopa the Quick' };
    return BY_OFFSET.get(offset);
}

/** The pool's named actors, split by kind, with roomId from each object's own area. */
export function actorsOf(objects: readonly Sm64Object[], behaviourBase: number, roomOf: (area: number) => number) {
    const enemies: EnemyActor[] = [];
    const npcs: NpcActor[] = [];
    for (const obj of objects) {
        const what = classifyObject(obj, behaviourBase);
        if (!what) continue;
        if (![obj.x, obj.y, obj.z].every(Number.isFinite))
            throw new Error(`Super Mario 64 object ${obj.slot} (${what.label}) has a non-finite position`);
        /* the s32 can wind past one turn; the game draws its low 16 bits (gfx.angle is s16) */
        const turn = ((obj.yaw & 0xffff) << 16) >> 16;
        const actor = { id: `obj-${obj.slot}`, label: what.label, x: obj.x, y: obj.y, z: obj.z, headingDeg: (turn / FULL_TURN) * 360, roomId: roomOf(obj.areaIndex) };
        (what.kind === 'enemy' ? enemies : npcs).push(actor);
    }
    return { enemies, npcs };
}
