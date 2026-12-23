import { guardNotNull, type Condition, type MapLandmark } from '@gameslate/sdk';
import type { DkrLevel } from './level.js';
import type { LevelDoor, LevelExit } from './level-things.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { ADVENTURE_TWO, arenaFlag, balloonFlag, FIRST_PLACE, keyFlag, raceFlag, rematchFlag, ROCKET_FLOWN, silverFlag, TAJ_CHALLENGES, TRACKS_MODE, trophyCounter } from './source.js';
import { DOOR_WORLDS, placeByMapId, WORLD_IDS, WORLD_NAMES, type DkrPlace } from './tracks.js';

/*
 * A place's pins, from what its object maps hold (level-things.ts, object-map.ts), each ticked by
 * the save bit the game sets for it. A label says what a thing is, never what the player hasn't
 * met: a boss's door is "Boss race". A door is named by where it leads, which the app keeps back
 * until the player has been there (SPOILERS-07).
 */

const at = (p: { x: number; y: number; z: number }): [number, number, number] => [p.x, p.y, p.z];

const flag = (name: string): Condition => ({ flag: name });

function placeTo(mapId: number): DkrPlace {
    const place = placeByMapId(mapId);
    guardNotNull(place, `Diddy Kong Racing has no level ${mapId} for a way to lead to`);
    return place;
}

/* a hub's other entrances are where its doors let the player out, and the doors have their own pins */
const startPins = (level: DkrLevel, here: DkrPlace): MapLandmark[] =>
    level.starts.filter(s => here.kind !== 'hub' || s.entrance === 0).map(s => ({
        id: `start-${s.entrance}`,
        label: s.entrance === 0 ? 'Start' : `Start from entrance ${s.entrance}`,
        world: at(s),
        kind: 'entry',
        spoilerFree: true,
    }));

/*
 * Central Area's only (source.ts, HUB_BALLOONS). Smokey's two races' object maps hold one each too,
 * but the 47 are the hub's seven and two a track, and a boss race's own flags aren't saved.
 */
const balloonPins = (level: DkrLevel): MapLandmark[] => [
    ...level.balloons.map(
        (b): MapLandmark => ({
            id: `balloon-${b.id}`,
            label: 'Golden Balloon',
            category: PIN_CATEGORIES.balloons,
            world: at(b),
            kind: 'poi',
            collectedBy: flag(balloonFlag(b.id)),
        }),
    ),
    /* there only once its challenge is won (obj_init_goldenballoon) */
    ...level.tajBalloons.map((b): MapLandmark => {
        const taj = TAJ_CHALLENGES[b.challenge - 1];
        guardNotNull(taj, `Taj has no challenge ${b.challenge}`);
        return {
            id: `balloon-${b.id}`,
            label: 'Golden Balloon from Taj',
            category: PIN_CATEGORIES.balloons,
            world: at(b),
            kind: 'poi',
            context: 'Taj leaves it where he stands once you win his challenge. If you leave before picking it up, it waits here.',
            collectedBy: flag(balloonFlag(b.id)),
            hiddenWhen: { not: flag(taj.id) },
        };
    }),
    ...level.things.taj.map(
        (t, i): MapLandmark => ({
            id: `taj-${i + 1}`,
            label: 'Taj',
            world: at(t),
            kind: 'npc',
            context: 'He starts here and wanders. He swaps your vehicle, and gives a golden balloon for each of his three challenges.',
        }),
    ),
];

function keyPins(level: DkrLevel): MapLandmark[] {
    return level.things.keys.map(k => {
        const world = DOOR_WORLDS.find(w => WORLD_IDS[w] === k.keyId);
        guardNotNull(world, `Diddy Kong Racing has no world with key ${k.keyId}`);
        return {
            id: `key-${world}`,
            label: 'World key',
            category: PIN_CATEGORIES.keys,
            world: at(k),
            kind: 'poi',
            context: `It opens the locked door in ${WORLD_NAMES[world]}.`,
            collectedBy: flag(keyFlag(world)),
            /* obj_init_worldkey puts none out in Tracks mode */
            hiddenWhen: flag(TRACKS_MODE),
        };
    });
}

/* obj_init_silvercoin and obj_init_silvercoin_adv2: one set an adventure, none in Tracks mode */
function silverPins(level: DkrLevel, place: DkrPlace): MapLandmark[] {
    const coins = (id: string, label: string, places: readonly { x: number; y: number; z: number }[], otherAdventure: Condition) =>
        places.map(
            (c, i): MapLandmark => ({
                id: `${id}-${i + 1}`,
                label,
                category: PIN_CATEGORIES.silverCoins,
                world: at(c),
                kind: 'poi',
                context: `One of eight. They are out once you've won this race${place.world === 'future' ? '' : " and beaten the world's boss once"}.`,
                collectedBy: flag(silverFlag(place.slug)),
                hiddenWhen: { any: [flag(TRACKS_MODE), otherAdventure] },
            }),
        );
    return [
        ...coins('silver', 'Silver coin', level.things.silverCoins, flag(ADVENTURE_TWO)),
        ...coins('silver-two', 'Silver coin (Adventure Two)', level.things.silverCoinsTwo, { not: flag(ADVENTURE_TWO) }),
    ];
}

const bananaPins = (level: DkrLevel): MapLandmark[] =>
    level.things.bananas.map((b, i) => ({ id: `banana-${i + 1}`, label: 'Banana', category: PIN_CATEGORIES.bananas, world: at(b), kind: 'poi' }));

const balloonsNeeded = (door: LevelDoor, count: number) => `${count} ${door.ofThisWorld ? "of this world's " : ''}golden balloon${count === 1 ? '' : 's'}`;

/** What opens the door in front, in a sentence; none for a door that needs no balloon. */
const opensAt = (door: LevelDoor | undefined) => (door && door.balloons > 0 ? `The door opens at ${balloonsNeeded(door, door.balloons)}.` : undefined);

const sentences = (...parts: Array<string | undefined>) => parts.filter(p => p !== undefined).join(' ');

/** An exit as the player sees it: a track, an arena, a boss, or a way to somewhere else. All are 'exit' pins, whose names the map writes beside them. */
function exitPin(exit: LevelExit, here: DkrPlace): MapLandmark {
    const to = placeTo(exit.destination);
    const id = `to-${to.slug}`;
    const { door } = exit;
    if (to.kind === 'race')
        return {
            id,
            label: to.name,
            category: PIN_CATEGORIES.races,
            world: at(exit),
            kind: 'exit',
            context: sentences(
                opensAt(door),
                'Win the race for a golden balloon, then win it again with all eight silver coins for another.',
                door && door.balloonsLater > 0 ? `The silver coin race opens at ${balloonsNeeded(door, door.balloonsLater)}.` : undefined,
            ),
            collectedBy: { all: [flag(raceFlag(to.slug)), flag(silverFlag(to.slug))] },
        };
    if (to.kind === 'arena')
        return {
            id,
            label: "T.T.'s challenge",
            category: PIN_CATEGORIES.amulets,
            world: at(exit),
            kind: 'exit',
            context: "Its door needs this world's key. Winning gives a piece of the T.T. amulet.",
            collectedBy: flag(arenaFlag(to.slug)),
        };
    if (exit.boss === 'first' && here.world)
        return {
            id: 'boss-race',
            label: 'Boss race',
            category: PIN_CATEGORIES.amulets,
            world: at(exit),
            kind: 'exit',
            context: sentences(
                opensAt(door),
                door && door.balloonsLater > 0 ? `Race the boss again at ${balloonsNeeded(door, door.balloonsLater)} for a piece of the Wizpig amulet.` : undefined,
            ),
            collectedBy: flag(rematchFlag(here.world)),
        };
    if (to.kind === 'boss')
        return {
            id,
            label: 'Boss race',
            category: PIN_CATEGORIES.ways,
            world: at(exit),
            kind: 'exit',
            context: here.world === 'future' ? 'It takes the whole T.T. amulet and every golden balloon.' : 'It takes the whole Wizpig amulet.',
        };
    const opens = opensAt(door);
    return { id, label: to.name, category: PIN_CATEGORIES.ways, world: at(exit), kind: 'exit', ...(opens ? { context: opens } : {}) };
}

/*
 * Sherbet Island's object map has a second exit to Central Area out in the sea, past the walls and
 * with no door in front: a way is pinned where its door is.
 */
const strayExit = (exit: LevelExit, all: readonly LevelExit[]) => !exit.door && all.some(e => e !== exit && e.destination === exit.destination && e.door);

function wayPins(level: DkrLevel, here: DkrPlace): MapLandmark[] {
    const { exits } = level.things;
    return [
        /* a boss's second exit stands at the same door as its first, whose pin speaks for both */
        ...exits.filter(e => e.boss !== 'rematch' && !strayExit(e, exits)).map(e => exitPin(e, here)),
        ...level.things.teleports.map((t): MapLandmark => {
            const to = placeTo(t.destination);
            return {
                id: `to-${to.slug}`,
                label: to.name,
                category: PIN_CATEGORIES.ways,
                world: at(t),
                kind: 'exit',
                /* obj_init_teleport: it works once the lighthouse has flown */
                hiddenWhen: { not: flag(ROCKET_FLOWN) },
            };
        }),
    ];
}

function trophyPins(level: DkrLevel, here: DkrPlace): MapLandmark[] {
    return level.things.trophyCabinets.map((c, i) => {
        const { world } = here;
        guardNotNull(world, `${here.slug} has a trophy cabinet and no world`);
        return {
            id: `trophy-race-${i + 1}`,
            label: 'Trophy race',
            category: PIN_CATEGORIES.races,
            world: at(c),
            kind: 'exit',
            context: world === 'future' ? "It opens at all eight of this world's golden balloons." : "It opens at all eight of this world's golden balloons, once the boss has lost twice.",
            collectedBy: { counter: trophyCounter(world), gte: FIRST_PLACE },
        };
    });
}

/** Every pin of a place. */
export function pinsOf(level: DkrLevel, here: DkrPlace): MapLandmark[] {
    const inHub = here.kind === 'hub';
    return [
        ...startPins(level, here),
        ...(here.world === 'central' && inHub ? balloonPins(level) : []),
        ...(inHub ? [...wayPins(level, here), ...trophyPins(level, here)] : []),
        ...keyPins(level),
        ...silverPins(level, here),
        ...bananaPins(level),
    ];
}
