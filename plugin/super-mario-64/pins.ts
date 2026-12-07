/*! Derived from n64decomp/sm64 (CC0 1.0, n64decomp contributors) */
import type { Condition, MapLandmark } from '@gameslate/sdk';
import { CONSTANTS as C, SYMBOLS as S } from './addresses.js';
import { ACT_BITS, type Placement } from './level-script.js';
import { recordsTaken, takenFlag } from './levels.js';
import { PIN_CATEGORIES, type Sm64PinCategory } from './pin-categories.js';
import type { Sm64SaveFlag } from './source.js';
import { areaStars, givenStars, type GivenStar, type StarHomes } from './star-givers.js';
import { actStarTitle, cannonFlag, CASTLE_STARS, castleStarFlag, starFlag, type Sm64Course } from './stars.js';

/*
 * The pins of an area: the things a player hunts on a course, where the game places them as the
 * area loads (its special objects, macro objects and OBJECT commands, objects.ts and
 * level-script.ts), named by behaviour script as actors.ts names actors.
 *
 * - Red coins (bhvRedCoin), and the secrets (bhvHiddenStarTrigger) that make a hidden star appear.
 * - Stars: bhvStar; where the red-coin star appears (bhvHiddenRedCoinStar,
 *   bhvBowserCourseRedCoinStar) and the secrets star (bhvHiddenStar), which spawn a bhvStar with
 *   their own oBhvParams (spawn_star.inc.c, hidden_star.inc.c); and the ! boxes that hold one. A
 *   star's index in its course is oBhvParams' top byte, which save_file_collect_star_or_key
 *   sets in the course's star byte; a box ORs its contents' first parameter into its own
 *   (exclamation_box_spawn_contents), so its star is its own top byte | the act's star index.
 * - 1-ups, the other ! boxes, the cannons (bhvCannonClosed), warp pipes and the castle's star
 *   doors (bhvStarDoor, and bhvDoor with a star count in its top byte: interact_door).
 *
 * - Stars a boss, a race, an NPC or a puzzle gives (star-givers.ts): pinned where the giver's
 *   code makes them appear, or on the NPC that gives them; the slide's timed star by its area. The
 *   100-coin star appears wherever Mario is, so it has no pin.
 *
 * Collected: a star by its save bit, a cannon (opened) by its course's cannon bit, which the
 * course's Bob-omb Buddy sets (save_file_set_cannon_unlocked) and bhv_cannon_closed_init reads to
 * swap the lid for an open cannon (bhvCannon); the castle grounds' cannon is placed open
 * (macro_cannon_open) and has no pin. A red coin, secret, 1-up, or 1-up, Koopa shell or coin box
 * placed by a macro object or an OBJECT command is taken for the rest of the visit once
 * unload_deactivated_objects_in_list sets RESPAWN_INFO_DONT_RESPAWN in the macro list entry or
 * SpawnInfo it was spawned from, which the reader reads (takenFlag); levels.ts recordsTaken says
 * which, and why the 1-ups that can fly off uncollected and the cap boxes (hidden, then back)
 * aren't among them. A special object keeps
 * no record (its respawnInfo is null). An object placed in some acts only (OBJECT_WITH_ACTS) is
 * hidden in the others, by the act the reader reports.
 */

export interface AreaPlacements {
    specials: readonly Placement[];
    macros: readonly Placement[];
    objects: readonly Placement[];
}

export interface PinPlace {
    /** the course the area's level is in; undefined for the castle */
    course: Sm64Course | undefined;
    /** the room the reader reports in this area (levels.ts roomOf) */
    room: number;
    /** the course's act names, read from the player's ROM (act-names.ts); none off the main courses */
    actNames: readonly string[];
    /** where the givers' stars appear, read from the player's ROM (star-givers.ts readStarHomes) */
    homes: StarHomes;
}

type Source = keyof AreaPlacements;

interface PinKind {
    category: Sm64PinCategory;
    label: string;
    context: string;
    kind: NonNullable<MapLandmark['kind']>;
    /** a star's index in its course, when it is one */
    star?: number;
    /** what must hold for the game to keep it: without it the object is gone, though not taken */
    needs?: Condition;
    /** a closed cannon, opened by its course's save bit */
    cannon?: true;
    /** a castle secret star, collected by the save's flags rather than a course's byte */
    castle?: true;
    /** where it appears, when that isn't where the object stands (a star its giver flies there) */
    at?: readonly [number, number, number];
    /** a star a giver gives (star-givers.ts): numbered after the placed stars, so their ids stay put */
    given?: true;
}

const RED_COINS_PER_STAR = 8;
/* interact_star_or_key takes the star index as (oBhvParams >> 24) & 0x1F */
const STAR_INDEX_MASK = 0x1f;
const SECRETS_PER_STAR = 5;

const star = (index: number, what: string): PinKind => ({
    category: PIN_CATEGORIES.stars,
    label: 'Star',
    context: what,
    kind: 'objective',
    star: index & STAR_INDEX_MASK,
});

const givenKind = (given: GivenStar): PinKind => ({
    ...star(given.index, given.context),
    given: true,
    ...(given.castle ? { castle: true } : {}),
    ...(given.at ? { at: given.at } : {}),
});

/** What a placed object is as pins: one, none, or the stars it gives. */
function kindsOf(p: Placement, homes: StarHomes): readonly PinKind[] {
    const given = givenStars(p, homes);
    if (given) return given.map(givenKind);
    const kind = kindOf(p);
    return kind ? [kind] : [];
}

/* each star act's box contents, and its star index (sExclamationBoxContents) */
const STAR_BOXES: ReadonlyMap<number, number> = new Map([
    [C.EXCLAMATION_BOX_BP_STAR_ACT_1, C.STAR_INDEX_ACT_1],
    [C.EXCLAMATION_BOX_BP_STAR_ACT_2, C.STAR_INDEX_ACT_2],
    [C.EXCLAMATION_BOX_BP_STAR_ACT_3, C.STAR_INDEX_ACT_3],
    [C.EXCLAMATION_BOX_BP_STAR_ACT_4, C.STAR_INDEX_ACT_4],
    [C.EXCLAMATION_BOX_BP_STAR_ACT_5, C.STAR_INDEX_ACT_5],
    [C.EXCLAMATION_BOX_BP_STAR_ACT_6, C.STAR_INDEX_ACT_6],
]);

/* the other boxes, by their contents */
const OTHER_BOXES: ReadonlyMap<number, PinKind> = new Map([
    [C.EXCLAMATION_BOX_BP_WING_CAP, { category: PIN_CATEGORIES.boxes, label: 'Wing Cap box', context: 'A red ! box with the Wing Cap. It is solid only once the Wing Cap switch is pressed.', kind: 'poi' }],
    [C.EXCLAMATION_BOX_BP_METAL_CAP, { category: PIN_CATEGORIES.boxes, label: 'Metal Cap box', context: 'A green ! box with the Metal Cap. It is solid only once the Metal Cap switch is pressed.', kind: 'poi' }],
    [C.EXCLAMATION_BOX_BP_VANISH_CAP, { category: PIN_CATEGORIES.boxes, label: 'Vanish Cap box', context: 'A blue ! box with the Vanish Cap. It is solid only once the Vanish Cap switch is pressed.', kind: 'poi' }],
    [C.EXCLAMATION_BOX_BP_KOOPA_SHELL, { category: PIN_CATEGORIES.boxes, label: 'Koopa shell box', context: 'A ! box with a Koopa shell to ride.', kind: 'poi' }],
    [C.EXCLAMATION_BOX_BP_ONE_COIN, { category: PIN_CATEGORIES.boxes, label: 'Coin box', context: 'A ! box with a coin.', kind: 'poi' }],
    [C.EXCLAMATION_BOX_BP_THREE_COINS, { category: PIN_CATEGORIES.boxes, label: '3-coin box', context: 'A ! box with 3 coins.', kind: 'poi' }],
    [C.EXCLAMATION_BOX_BP_TEN_COINS, { category: PIN_CATEGORIES.boxes, label: '10-coin box', context: 'A ! box with 10 coins.', kind: 'poi' }],
    [C.EXCLAMATION_BOX_BP_1UP_WALKING, { category: PIN_CATEGORIES.oneUps, label: '1-up box', context: 'A ! box with a 1-up mushroom.', kind: 'poi' }],
    [C.EXCLAMATION_BOX_BP_1UP_RUNNING_AWAY, { category: PIN_CATEGORIES.oneUps, label: '1-up box', context: 'A ! box with a 1-up mushroom that runs away.', kind: 'poi' }],
]);

function boxKind(p: Placement): PinKind {
    const starIndex = STAR_BOXES.get(p.param2);
    if (starIndex !== undefined) return star(p.param1 | starIndex, 'It is inside a ! box.');
    const other = OTHER_BOXES.get(p.param2);
    if (!other) throw new Error(`a ! box with contents ${p.param2}, which sExclamationBoxContents doesn't hold`);
    return other;
}

const ONE_UP: PinKind = { category: PIN_CATEGORIES.oneUps, label: '1-up mushroom', context: 'A 1-up mushroom: an extra life.', kind: 'poi' };
/* bhv_1up_init deactivates these two kinds unless the save has the key or the door it opens: the
 * save flags, which the reader sends only once a file is chosen (unknown before, not "no key") */
const keyHeld = (key: Sm64SaveFlag, door: Sm64SaveFlag): Condition => ({ any: [{ flag: key }, { flag: door }] });
const KEY_ONE_UPS: ReadonlyMap<number, PinKind> = new Map([
    [
        C.ONE_UP_BP_BEAT_BITDW_BOWSER,
        { ...ONE_UP, context: 'A 1-up mushroom that is only here once Mario has won the basement key from Bowser in the Dark World.', needs: keyHeld('basementKey', 'basementUnlocked') },
    ],
    [
        C.ONE_UP_BP_BEAT_BITFS_BOWSER,
        { ...ONE_UP, context: 'A 1-up mushroom that is only here once Mario has won the upstairs key from Bowser in the Fire Sea.', needs: keyHeld('upstairsKey', 'upstairsUnlocked') },
    ],
]);
const HIDDEN_ONE_UP: PinKind = {
    category: PIN_CATEGORIES.oneUps,
    label: 'Hidden 1-up',
    context: 'A hidden 1-up mushroom. It shows only once Mario passes the invisible spots that lead to it.',
    kind: 'poi',
};

function doorKind(stars: number): PinKind {
    return {
        category: PIN_CATEGORIES.starDoors,
        label: `Star door: ${stars} ${stars === 1 ? 'star' : 'stars'}`,
        context: `A door that opens for Mario once he has ${stars} ${stars === 1 ? 'star' : 'stars'}.`,
        kind: 'exit',
    };
}

/** What a placed object is as a pin, or null for one the map doesn't pin. */
function kindOf(p: Placement): PinKind | null {
    switch (p.behaviour) {
        case S.bhvRedCoin:
            return {
                category: PIN_CATEGORIES.redCoins,
                label: 'Red coin',
                context: `One of this course's ${RED_COINS_PER_STAR} red coins. Collecting all ${RED_COINS_PER_STAR} makes the red-coin star appear.`,
                kind: 'poi',
            };
        case S.bhvHiddenStarTrigger:
            return {
                category: PIN_CATEGORIES.secrets,
                label: 'Secret',
                context: `One of this course's ${SECRETS_PER_STAR} secrets, an invisible spot. Touching all ${SECRETS_PER_STAR} makes a star appear.`,
                kind: 'poi',
            };
        case S.bhvStar:
            return star(p.param1, 'It waits here.');
        case S.bhvHiddenRedCoinStar:
        case S.bhvBowserCourseRedCoinStar:
            return star(p.param1, `It appears here once all ${RED_COINS_PER_STAR} red coins are collected.`);
        case S.bhvHiddenStar:
            return star(p.param1, `It appears here once all ${SECRETS_PER_STAR} secrets are touched.`);
        case S.bhvExclamationBox:
            return boxKind(p);
        case S.bhv1Up:
            return KEY_ONE_UPS.get(p.param2) ?? ONE_UP;
        case S.bhv1UpWalking:
        case S.bhv1UpRunningAway:
        case S.bhv1UpSliding:
        case S.bhv1UpJumpOnApproach:
            return ONE_UP;
        case S.bhvHidden1Up:
        case S.bhvHidden1UpInPoleSpawner:
            return HIDDEN_ONE_UP;
        case S.bhvCannonClosed:
            return { category: PIN_CATEGORIES.cannons, label: 'Cannon', context: "A cannon. It opens once Mario talks to this course's pink Bob-omb Buddy.", kind: 'poi', cannon: true };
        case S.bhvWarpPipe:
            return { category: PIN_CATEGORIES.pipes, label: 'Warp pipe', context: 'A pipe Mario can jump into to warp.', kind: 'exit' };
        case S.bhvStarDoor:
            return doorKind(p.param1);
        case S.bhvDoor:
            return p.param1 > 0 ? doorKind(p.param1) : null;
        default:
            return null;
    }
}

/* hiddenWhen for an object placed in some acts only: the act the reader reports is none of them */
function notInActs(acts: number): Condition | undefined {
    if ((acts & ACT_BITS) === ACT_BITS) return undefined;
    const placed = [1, 2, 3, 4, 5, 6].filter(act => (acts >> (act - 1)) & 1);
    return { not: { any: placed.map(act => ({ counter: 'act', gte: act, lte: act })) } };
}

const anyOf = (...conditions: Array<Condition | undefined>): Condition | undefined => {
    const set = conditions.filter(c => c !== undefined);
    return set.length > 1 ? { any: set } : set[0];
};

/* the reader's flag for an object that records being taken, and anything else its being there needs */
function takenBy(kind: PinKind, p: Placement, source: Source, room: number): Condition | undefined {
    if (source === 'specials' || !recordsTaken(p.behaviour, p.param2)) return undefined;
    const [x, y, z] = p.position;
    const taken: Condition = { flag: takenFlag(room, x, y, z) };
    return kind.needs ? { all: [taken, kind.needs] } : taken;
}

/* a cannon is open once its course's save bit is set; every closed cannon is in a course */
function cannonOpenedBy(kind: PinKind, place: PinPlace): Condition | undefined {
    if (!kind.cannon) return undefined;
    if (!place.course) throw new Error('a closed cannon outside a course: the pack reads cannon bits for courses 1..24 only');
    return { flag: cannonFlag(place.course.slug) };
}

/* a double door is two objects, one per half: one pin between them */
const DOOR_PAIR_DISTANCE = 300;

function starDetails(kind: PinKind, place: PinPlace): Pick<MapLandmark, 'label' | 'context' | 'collectedBy'> {
    const index = kind.star;
    if (index === undefined) return { label: kind.label, context: kind.context };
    if (kind.castle) return castleStarDetails(index, kind, place);
    const course = place.course;
    if (!course || index >= course.stars.length) throw new Error(`a star with index ${index} in ${course ? course.name : 'the castle'}, which has no such star`);
    /* the 100-coin star and the bonus courses' stars have no act name */
    const name = place.actNames[index];
    return {
        label: name === undefined ? `Star ${index + 1}` : actStarTitle(index, name),
        context: `Star ${index + 1} of ${course.name}. ${kind.context}`,
        collectedBy: { flag: starFlag(course.slug, index) },
    };
}

/* save_file_collect_star_or_key files a star won in the castle (COURSE_NONE) in the save's flags */
function castleStarDetails(index: number, kind: PinKind, place: PinPlace): Pick<MapLandmark, 'label' | 'context' | 'collectedBy'> {
    const label = CASTLE_STARS[index];
    if (place.course || label === undefined) throw new Error(`a castle star with index ${index} in ${place.course ? place.course.name : 'the castle'}, which the castle's five don't hold`);
    return { label, context: `${label} of the castle. ${kind.context}`, collectedBy: { flag: castleStarFlag(index) } };
}

type Point = readonly [number, number, number];
type Pin = MapLandmark & { category: Sm64PinCategory };
interface PendingPin {
    kind: PinKind;
    world: Point;
    collectedBy: Condition | undefined;
    hiddenWhen: Condition | undefined;
}

const flagOf = (c: Condition | undefined) => (c && 'flag' in c ? c.flag : undefined);

/*
 * The five fire piranha plants give one star between them, placed alike: one pin for a star
 * already pinned at the same spot in the same acts. The same star there in other acts would need
 * a pin shown in both, which no giver in the US ROM asks for, so it is refused.
 */
function pinnedAlready(pins: readonly Pin[], category: string, flag: string | undefined, [x, y, z]: Point, hiddenWhen: Condition | undefined): boolean {
    const same = flag !== undefined && pins.find(q => q.category === category && flagOf(q.collectedBy) === flag && q.world[0] === x && q.world[1] === y && q.world[2] === z);
    if (!same) return false;
    if (JSON.stringify(same.hiddenWhen) !== JSON.stringify(hiddenWhen)) throw new Error(`the star ${flag} given twice at one spot in different acts`);
    return true;
}

/** The pins of one area, from the objects it places and the stars its own code gives. */
export function areaPins(placements: AreaPlacements, place: PinPlace): MapLandmark[] {
    const counts = new Map<string, number>();
    const pins: Pin[] = [];
    const push = ({ kind, world, collectedBy, hiddenWhen }: PendingPin) => {
        const details = starDetails(kind, place);
        if (kind.given && pinnedAlready(pins, kind.category, flagOf(details.collectedBy), world, hiddenWhen)) return;
        const n = (counts.get(kind.category) ?? 0) + 1;
        counts.set(kind.category, n);
        /* the category and kind as the kind table writes them */
        const { star: _star, needs: _needs, cannon: _cannon, castle: _castle, at: _at, given: _given, label: _label, context: _context, ...shown } = kind;
        pins.push({
            id: `${kind.category}-${n}`,
            world: [...world],
            ...shown,
            ...(collectedBy ? { collectedBy } : {}),
            ...details,
            ...(hiddenWhen ? { hiddenWhen } : {}),
        });
    };
    const given: PendingPin[] = [];
    for (const source of ['specials', 'macros', 'objects'] as const satisfies readonly Source[]) {
        for (const p of placements[source]) {
            for (const kind of kindsOf(p, place.homes)) {
                const [x, y, z] = kind.at ?? p.position;
                const pair = kind.category === PIN_CATEGORIES.starDoors && pins.find(d => d.label === kind.label && Math.hypot(d.world[0] - x, d.world[2] - z) < DOOR_PAIR_DISTANCE);
                if (pair) {
                    pair.world = [(pair.world[0] + x) / 2, (pair.world[1] + y) / 2, (pair.world[2] + z) / 2];
                    continue;
                }
                const hiddenWhen = anyOf(notInActs(p.acts), kind.needs && { not: kind.needs });
                const pin: PendingPin = { kind, world: [x, y, z], collectedBy: takenBy(kind, p, source, place.room) ?? cannonOpenedBy(kind, place), hiddenWhen };
                if (kind.given) given.push(pin);
                else push(pin);
            }
        }
    }
    for (const pin of given) push(pin);
    for (const star of areaStars(place.room, place.homes)) push({ kind: givenKind(star), world: star.at, collectedBy: undefined, hiddenWhen: undefined });
    return pins;
}
