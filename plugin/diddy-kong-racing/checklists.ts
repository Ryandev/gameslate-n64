import type { CollectibleEntry, CollectibleSet, Condition } from '@gameslate/sdk';
import { arenaFlag, balloonFlag, HUB_BALLOONS, raceFlag, rematchFlag, silverFlag, TAJ_CHALLENGES } from './source.js';
import { BOSSES, DKR_ARENAS, DKR_PLACES, DKR_RACES, DOOR_WORLDS, TROPHY_WORLDS, WORLD_NAMES, type DkrWorld } from './tracks.js';

/*
 * The checklists Items' progress counts open (design rule 12). The game adds a balloon to the count
 * as it sets the balloon's own save bit (objects.c, obj_loop_goldenballoon in object_functions.c),
 * and an amulet piece as it marks its arena cleared (objects.c) or its rematch won
 * (vehicle_tricky.c); a row reads that bit.
 */

/* track_spawn_objects (objects.c) puts the coins out once the world's boss has lost a race; Future Fun Land's need no boss beaten */
const silverWhere = (world: DkrWorld) =>
    `Win the race${world === 'future' ? '' : ` and beat ${BOSSES[world]} once`} to bring the silver coins out, then pick up all eight and finish first.`;

const balloonRows = (world: DkrWorld, when?: Condition): CollectibleEntry[] =>
    DKR_RACES.filter(r => r.world === world).flatMap(race => {
        const row = { locationName: WORLD_NAMES[world], ...(when ? { when } : {}) };
        return [
            { ...row, id: `balloon_${raceFlag(race.slug)}`, name: `${race.name}: win the race`, where: 'Finish first.', collectedBy: { flag: raceFlag(race.slug) } },
            {
                ...row,
                id: `balloon_${silverFlag(race.slug)}`,
                name: `${race.name}: silver coins`,
                where: silverWhere(world),
                collectedBy: { flag: silverFlag(race.slug) },
            },
        ];
    });

const centralRows: CollectibleEntry[] = [
    ...HUB_BALLOONS.map((id, i) => ({
        id: balloonFlag(id),
        name: `Golden Balloon ${i + 1}`,
        locationName: WORLD_NAMES.central,
        where: 'Out on the island. The Map pins it there.',
        collectedBy: { flag: balloonFlag(id) },
    })),
    ...TAJ_CHALLENGES.map(t => ({
        id: balloonFlag(t.balloon),
        name: t.title,
        locationName: WORLD_NAMES.central,
        where: 'Beat Taj, then pick up the balloon he leaves.',
        collectedBy: { flag: balloonFlag(t.balloon) },
    })),
];

/* only the world being driven in, as the count itself is ("Balloons here") */
const hereRows = TROPHY_WORLDS.flatMap(world => balloonRows(world, { any: DKR_PLACES.filter(p => p.world === world).map(p => ({ at: p.slug })) }));

const ttRows: CollectibleEntry[] = DKR_ARENAS.map(arena => ({
    id: arenaFlag(arena.slug),
    name: arena.name,
    locationName: WORLD_NAMES[arena.world],
    needs: [[`${WORLD_NAMES[arena.world]} key`]],
    where: 'Come first against three rivals in its challenge.',
    collectedBy: { flag: arenaFlag(arena.slug) },
}));

const wizpigRows: CollectibleEntry[] = DOOR_WORLDS.map(world => ({
    id: `amulet_${rematchFlag(world)}`,
    name: `${BOSSES[world]}'s second race`,
    locationName: WORLD_NAMES[world],
    needs: [["All eight of the world's balloons"]],
    collectedBy: { flag: rematchFlag(world) },
}));

export const DKR_CHECKLISTS: CollectibleSet[] = [
    { id: 'golden-balloons', title: 'Golden Balloons', noun: 'Golden Balloon', counter: 'balloons', icon: 'gold_balloon', entries: [...centralRows, ...TROPHY_WORLDS.flatMap(w => balloonRows(w))] },
    { id: 'balloons-here', title: 'Balloons in this world', noun: 'Golden Balloon', counter: 'worldBalloons', icon: 'gold_balloon', entries: hereRows },
    { id: 'tt-amulet', title: 'T.T. amulet pieces', noun: 'amulet piece', counter: 'ttAmulet', icon: 'tt_amulet', entries: ttRows },
    { id: 'wizpig-amulet', title: 'Wizpig amulet pieces', noun: 'amulet piece', counter: 'wizpigAmulet', icon: 'wizpig_amulet', entries: wizpigRows },
];
