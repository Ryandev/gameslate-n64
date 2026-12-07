/*! Derived from banjo.decomp/banjo-kazooie (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import type { Condition, MapLandmark } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';
import { HONEYCOMBS, honeycombFlag, JIGGIES, jiggyFlag, MUMBO_TOKEN_SET, scoreBitAt, type BkCollectible } from './collectibles.js';
import { fileFlagNodes, flagAt, type FlagGroup } from './flags.js';
import { getGivenNode, readCodePosition, readHeight, type BkGiven } from './given.js';
import type { BkOverlayData } from './overlays.js';
import { lairPin } from './lair-pins.js';
import { inCubeGrid, type CubeGrid } from './map-models.js';
import { BK_PLACES, getLevel, placeByMapId } from './maps.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { JINJO_COLOURS, jinjoCounter } from './progress.js';
import type { BkPlacedActor, BkSetup } from './setup.js';

/*
 * The collectibles a map's setup file places, as map pins, each tied to the record the game keeps
 * of it. Positions come from the player's ROM; nothing here is committed.
 *
 * - Jiggies (ACTOR_46_JIGGY), empty honeycomb pieces (ACTOR_47_EMPTY_HONEYCOMB) and Mumbo tokens
 *   (ACTOR_2D_MUMBO_TOKEN): a placed one takes its id from the flag node it stands in (flags.ts):
 *   jiggy flag + 1 (getJiggyId, jiggy.c), honeycomb flag - 0x63 (func_802C9C40, code_42CB0.c),
 *   token flag - 199 (func_802E0A90, mumbotoken.c); the last two only for actors the cubes spawn
 *   (unk44_2), which every placed one is. In Mumbo's Mountain a honeycomb piece is the Juju's
 *   above y 2500 and the hill's below, whatever it stands in (func_802C9C40). Each despawns at
 *   load once its save bit is set (jiggyscore_isCollected, honeycombscore_get, mumboscore_get),
 *   so that bit is the pin's collected state. A placed one with no id, or one past its table,
 *   is refused: the ROM test's census finds none.
 * - Jinjos: one of each colour a world (the census), freed into the Jinjo item's colour bit
 *   (progress.ts). The item holds this visit to the world only (itemscore_levelReset on every level
 *   load) and the Jinjos are back each time, so a Jinjo counts as freed while its colour's bit is
 *   set and Banjo isn't in another world's place. Off the places (menus, loading, cutscenes) the
 *   counters aren't streamed, so the pin reads unknown there, never missing.
 * - Notes: sprite props of the note sprite (ASSET_6D6_SPRITE_MUSIC_NOTE). The game keeps no record
 *   of single notes, only each world's best count, so they have no collected state.
 * - The lair's switches, grates and barriers and its warp cauldrons: lair-pins.ts.
 * - The jiggies and honeycomb pieces handed out when something is done: given.ts, where each
 *   one's spawn call puts it, after the placed pins (so theirs keep their ids). A reward the
 *   map also places is refused: one jiggy, one pin.
 */

/* func_802C9C40: Mumbo's Mountain's two honeycomb pieces, told apart by height */
const MM_JUJU_ABOVE_Y = 2500;
const JIGGY_FLAG_TO_ID = 1;
const HONEYCOMB_FLAG_TO_ID = -0x63;
const TOKEN_FLAG_TO_ID = -199;

type Pin = Omit<MapLandmark, 'id'> & { key: string };

const world = (a: Pick<BkPlacedActor, 'x' | 'y' | 'z'>): MapLandmark['world'] => [a.x, a.y, a.z];

function idFrom(groups: readonly FlagGroup[], a: BkPlacedActor, offset: number, what: string): number {
    const flag = flagAt(groups, a.x, a.z);
    if (flag === null) throw new Error(`a ${what} at (${a.x}, ${a.y}, ${a.z}) stands in no flag node, so the game gives it no id`);
    return flag + offset;
}

function collectible(table: readonly BkCollectible[], id: number, what: string): BkCollectible {
    const found = table.find(c => c.id === id);
    if (!found) throw new Error(`${what} ${id} is not one of the game's`);
    return found;
}

function jiggyPin(j: BkCollectible, at: MapLandmark['world'], how?: string): Pin {
    return {
        key: `jiggy-${j.slug}`,
        label: `Jiggy: ${j.title}`,
        world: at,
        kind: 'poi',
        category: PIN_CATEGORIES.jiggies,
        context: how ? `${getLevel(j.level).name}'s ${j.title} jiggy. ${how}` : `${getLevel(j.level).name}'s ${j.title} jiggy.`,
        collectedBy: { flag: jiggyFlag(j.slug) },
    };
}

function honeycombPin(h: BkCollectible, at: MapLandmark['world'], how?: string): Pin {
    return {
        key: `honeycomb-${h.slug}`,
        label: `Empty honeycomb piece: ${h.title}`,
        world: at,
        kind: 'poi',
        category: PIN_CATEGORIES.honeycombs,
        context: how ? `${getLevel(h.level).name}'s ${h.title} honeycomb piece. ${how}` : `${getLevel(h.level).name}'s ${h.title} honeycomb piece.`,
        collectedBy: { flag: honeycombFlag(h.slug) },
    };
}

function placedJiggyPin(groups: readonly FlagGroup[], a: BkPlacedActor): Pin {
    return jiggyPin(collectible(JIGGIES, idFrom(groups, a, JIGGY_FLAG_TO_ID, 'jiggy'), 'jiggy'), world(a));
}

function placedHoneycombPin(mapId: number, groups: readonly FlagGroup[], a: BkPlacedActor): Pin {
    const id =
        mapId === C.MAP_2_MM_MUMBOS_MOUNTAIN
            ? a.y > MM_JUJU_ABOVE_Y
                ? C.HONEYCOMB_2_MM_JUJU
                : C.HONEYCOMB_1_MM_HILL
            : idFrom(groups, a, HONEYCOMB_FLAG_TO_ID, 'honeycomb piece');
    return honeycombPin(collectible(HONEYCOMBS, id, 'honeycomb piece'), world(a));
}

/** The rewards the code hands out (given.ts's table, or a test's) and the ROM's overlays their code positions are read from. */
export interface BkRewards {
    table: readonly BkGiven[];
    overlays: BkOverlayData;
}

function givenPosition(g: BkGiven, actors: readonly BkPlacedActor[], grid: CubeGrid, overlays: BkOverlayData): [number, number, number] {
    const where = g.where;
    if ('code' in where) return readCodePosition(g, where.code, overlays);
    const giver = getGivenNode(g, where, actors);
    refuseOutsideGrid(grid, giver.cell, `the giver of ${g.kind} ${g.id}`);
    return [giver.x, giver.y + (where.dy ? readHeight(g, where.dy, overlays) : 0), giver.z];
}

function givenPin(g: BkGiven, actors: readonly BkPlacedActor[], grid: CubeGrid, overlays: BkOverlayData): Pin {
    const [x, y, z] = givenPosition(g, actors, grid, overlays);
    return g.kind === 'jiggy' ? jiggyPin(collectible(JIGGIES, g.id, 'jiggy'), [x, y, z], g.how) : honeycombPin(collectible(HONEYCOMBS, g.id, 'honeycomb piece'), [x, y, z], g.how);
}

/** The rewards this map's code hands out (given.ts), refused when the map also places one. */
function givenPins(mapId: number, actors: readonly BkPlacedActor[], grid: CubeGrid, placed: readonly Pin[], { table, overlays }: BkRewards): Pin[] {
    return table
        .filter(g => g.mapId === mapId)
        .map(g => {
            const pin = givenPin(g, actors, grid, overlays);
            if (placed.some(p => p.key === pin.key)) throw new Error(`${pin.label} is both placed in map ${mapId} and handed out there`);
            return pin;
        });
}

function tokenPin(groups: readonly FlagGroup[], a: BkPlacedActor): Pin {
    const id = idFrom(groups, a, TOKEN_FLAG_TO_ID, 'Mumbo token');
    if (id < 1 || id > C.MUMBOTOKEN_LAST) throw new Error(`Mumbo token ${id} is not one of the game's`);
    const bit = scoreBitAt(id);
    return {
        key: `token-${id}`,
        label: 'Mumbo token',
        world: world(a),
        kind: 'poi',
        category: PIN_CATEGORIES.mumboTokens,
        context: `Mumbo token ${id}.`,
        collectedBy: { bit: { set: MUMBO_TOKEN_SET, index: bit.index, mask: bit.mask } },
    };
}

function jinjoPin(mapId: number, a: BkPlacedActor): Pin | null {
    const colour = JINJO_COLOURS.find(j => j.actor === a.actorId);
    if (!colour) return null;
    const place = placeByMapId(mapId);
    if (!place) throw new Error(`map ${mapId} is not a place`);
    const elsewhere: Condition = { not: { any: BK_PLACES.filter(p => p.level !== place.level).map(p => ({ at: p.slug })) } };
    return {
        key: `jinjo-${colour.slug}`,
        label: colour.label,
        world: world(a),
        kind: 'poi',
        category: PIN_CATEGORIES.jinjos,
        context: `${colour.label}: freed Jinjos count for this visit to the world only, and are all back the next time.`,
        collectedBy: { all: [{ counter: jinjoCounter(colour.slug), gte: 1 }, elsewhere] },
    };
}

function actorPin(mapId: number, groups: readonly FlagGroup[], a: BkPlacedActor): Pin | null {
    if (a.actorId === C.ACTOR_46_JIGGY) return placedJiggyPin(groups, a);
    if (a.actorId === C.ACTOR_47_EMPTY_HONEYCOMB) return placedHoneycombPin(mapId, groups, a);
    if (a.actorId === C.ACTOR_2D_MUMBO_TOKEN) return tokenPin(groups, a);
    return jinjoPin(mapId, a) ?? lairPin(mapId, a);
}

/*
 * A cell outside the cube grid goes to the spare cube, which each such cell frees and refills
 * (cubeList_fromFile, code7AF80_initCubeFromFile), so only the last one's props would be there. No
 * setup file puts a collectible in one (the ROM census), so one is refused rather than guessed at.
 */
function refuseOutsideGrid(grid: CubeGrid, cell: readonly [number, number, number], what: string): void {
    if (!inCubeGrid(grid, cell)) throw new Error(`${what} in cell ${cell.join(',')} is outside the cube grid`);
}

function notePins(setup: Pick<BkSetup, 'sprites'>, grid: CubeGrid): Pin[] {
    return setup.sprites
        .filter(s => s.spriteId + C.SPRITE_ASSET_OFFSET === C.ASSET_6D6_SPRITE_MUSIC_NOTE)
        .map((s): Pin => {
            refuseOutsideGrid(grid, s.cell, 'a note');
            return {
            key: 'note',
            label: 'Note',
            world: [s.position[0], s.position[1], s.position[2]],
            kind: 'poi',
            category: PIN_CATEGORIES.notes,
            context: "A note. Notes aren't tracked one by one: the game keeps only each world's best count.",
            };
        });
}

/**
 * The pins for what a map's setup file places, in file order, then the rewards its code hands
 * out (`rewards`); a key placed twice gets -2, -3…
 */
export function collectiblePins(mapId: number, setup: Pick<BkSetup, 'actors' | 'flags' | 'boundaries' | 'sprites'>, grid: CubeGrid, rewards: BkRewards): MapLandmark[] {
    const groups = fileFlagNodes(setup, grid);
    const actorPins = setup.actors.flatMap(a => {
        const pin = actorPin(mapId, groups, a);
        if (pin) refuseOutsideGrid(grid, a.cell, pin.label);
        return pin ?? [];
    });
    const pins = [...actorPins, ...notePins(setup, grid), ...givenPins(mapId, setup.actors, grid, actorPins, rewards)];
    const seen = new Map<string, number>();
    return pins.map(({ key, ...pin }) => {
        const n = (seen.get(key) ?? 0) + 1;
        seen.set(key, n);
        return { id: n === 1 ? key : `${key}-${n}`, ...pin };
    });
}
