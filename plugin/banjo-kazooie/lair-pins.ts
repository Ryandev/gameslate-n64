/*! Derived from banjo.decomp/banjo-kazooie (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import type { Condition, MapLandmark } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';
import { getCauldronStep, getRouteMission } from './lair-missions.js';
import { placeByMapId } from './maps.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import type { BkPlacedActor } from './setup.js';

/*
 * The lair's switches, grates and barriers, and its warp cauldrons, as map pins at the actors its
 * setup files place. Each pin reads its mission's own condition (lair-missions.ts): the save bit
 * the game sets when the route opens or the cauldron wakes, and checks at load to leave the
 * barrier broken or the pipe raised. Positions come from the player's ROM.
 *
 * - A switch whose cutscene ends in a save bit (lairspawnqueue.c, func_802D4AC0; marker.c's
 *   __baMarker_8028BB1C) reads that route. The grate and pipe switches only set a flag for this
 *   map (mapSpecificFlags 0, 1 and 2, marker.c) that their grate or pipes turn into save bits
 *   (func_803875F0, func_80388FC8, lair_func_80389204): the pipe switch raises two pipes, two bits.
 *   What a switch raises (the grate, the pipes, the jump pad) isn't pinned apart.
 * - A barrier sets its bit when it breaks (code_4C020_breakableObjectSfx) and despawns at load
 *   while it's set. A brick wall and a floor cobweb tell which one they are by their node's
 *   selector: 1 is the wall to the wading boots and the cobweb over the flight pad, any other
 *   the others (lair_func_80386550, chFloorCobweb_update). The crypt's lid isn't placed: the
 *   coffin spawns it where it stands (func_8038982C), so the coffin carries the lid's pin.
 * - A warp cauldron wakes FILEPROG_49 + its selector - 1 (cauldron.c): its pair mission's step.
 * - Two switches the save doesn't record get a pin with no state: the third water switch, whose
 *   bits func_802D5260 clears when the water drains, and the flight pad switch, a timed run kept
 *   in a flag for this map only.
 */

type Pin = Omit<MapLandmark, 'id'> & { key: string };
type Spec = { key: string; label: string; type: 'switch' | 'barrier' } & ({ routes: readonly string[] } | { untracked: string });

const lairSwitch = (key: string, label: string, ...routes: string[]): Spec => ({ key, label, type: 'switch', routes });
const untrackedSwitch = (key: string, label: string, why: string): Spec => ({ key, label, type: 'switch', untracked: `Not tracked: ${why}` });
const barrier = (key: string, label: string, route: string): Spec => ({ key, label, type: 'barrier', routes: [route] });
/* lair_func_80386550, chFloorCobweb_update and code_4C020_breakableObjectSfx test actorTypeSpecificField == 1 */
const FIRST_SELECTOR = 1;

/* the lair actors pinned, by actor id; a function of the node's selector where the game reads it */
const SPECS: ReadonlyMap<number, (selector: number) => Spec> = new Map([
    [C.ACTOR_214_RAISE_GRATE_TO_BGS_PUZZLE_SWITCH, () => lairSwitch('switch-bgs-puzzle-grate', 'Switch: Bubblegloop Swamp puzzle grate', 'grate-bgs-puzzle')],
    [C.ACTOR_217_RAISE_PIPE_TO_CC_ENTRANCE_SWITCH, () => lairSwitch('switch-cc-pipes', "Switch: Clanker's Cavern lobby pipes 1 and 2", 'cc-pipe-1', 'cc-pipe-2')],
    [C.ACTOR_219_RAISE_PIPE_TO_BRENTILDA_SWITCH, () => lairSwitch('switch-cc-pipe-3', "Switch: Clanker's Cavern lobby pipe 3", 'cc-pipe-3')],
    [C.ACTOR_221_LEVEL_1_WATER_SWITCH, () => lairSwitch('switch-water-1', 'Switch: first water level', 'water-level-1')],
    [C.ACTOR_222_LEVEL_2_WATER_SWITCH, () => lairSwitch('switch-water-2', 'Switch: second water level', 'water-level-2')],
    [C.ACTOR_23C_CCW_PUZZLE_SWITCH, () => lairSwitch('switch-ccw-podium', 'Switch: Click Clock Wood puzzle podium', 'ccw-podium')],
    [C.ACTOR_248_SHOCK_JUMP_PAD_SWITCH, () => lairSwitch('switch-shock-jump-pad', 'Switch: shock jump pad', 'shock-jump-pad')],
    [
        C.ACTOR_223_LEVEL_3_WATER_SWITCH,
        () =>
            untrackedSwitch(
                'switch-water-3',
                'Switch: third water level',
                "this water drains after 30 seconds or when Banjo leaves its rooms, and the game clears the switch's save bits with it.",
            ),
    ],
    [
        C.ACTOR_246_FLIGHT_PAD_SWITCH,
        () => untrackedSwitch('switch-flight-pad', 'Switch: flight pad', 'it raises the flight pad for a timed run, and the game keeps that for this visit to the room only, not in the save.'),
    ],
    [C.ACTOR_220_GRATE_TO_RBB_PUZZLE, () => barrier('grate-rbb-puzzle', 'Grate to the Rusty Bucket Bay puzzle', 'grate-rbb-puzzle')],
    [C.ACTOR_21E_GRATE_TO_LEVEL_3_WATER_SWITCH, () => barrier('grate-water-switch-3', 'Grate to the third water switch', 'grate-water-switch-3')],
    [C.ACTOR_21F_GRATE_BETWEEN_MMM_AND_RBB_PUZZLES, () => barrier('grate-mmm-puzzle', 'Grate between the Mad Monster Mansion and Rusty Bucket Bay puzzles', 'grate-mmm-puzzle')],
    [
        C.ACTOR_20D_BREAKABLE_BRICK_WALL,
        (s: number) =>
            s === FIRST_SELECTOR
                ? barrier('wall-wading-boots', 'Brick wall to the wading boots', 'wall-wading-boots')
                : barrier('wall-shock-jump-pad', 'Brick wall to the shock jump pad', 'wall-shock-jump-pad'),
    ],
    [
        C.ACTOR_230_BREAKABLE_FLOOR_COBWEB,
        (s: number) =>
            s === FIRST_SELECTOR
                ? barrier('cobweb-flight-pad', 'Cobweb over the flight pad', 'cobweb-flight-pad')
                : barrier('cobweb-green-cauldron', 'Cobweb over the green cauldron', 'cobweb-green-cauldron'),
    ],
    [C.ACTOR_231_BREAKABLE_WALL_COBWEB, () => barrier('cobweb-wall-cauldron', 'Cobweb wall before a warp cauldron', 'cobweb-wall-cauldron')],
    [C.ACTOR_224_ICE_BALL_TO_CHEATO, () => barrier('ice-ball-cheato', 'Ice ball in front of Cheato', 'ice-ball-cheato')],
    [C.ACTOR_1E1_IRON_GATE_NO_LOCK, () => barrier('crypt-gate', 'Crypt gate', 'crypt-gate')],
    [C.ACTOR_23E_GL_WOODEN_COFFIN_NO_LID, () => barrier('crypt-coffin', 'Crypt coffin lid', 'crypt-coffin')],
]);

/** the lair actors pinned as switches, grates and barriers */
export const LAIR_ROUTE_ACTORS: readonly number[] = [...SPECS.keys()];

/* cauldron.c, chWarpCauldron_getFileProgressFlagIndex */
const CAULDRON_FIRST_BIT = C.FILEPROG_49_PINK_CAULDRON_1_ACTIVE;

const world = (a: Pick<BkPlacedActor, 'x' | 'y' | 'z'>): MapLandmark['world'] => [a.x, a.y, a.z];

function routePin(spec: Spec, a: BkPlacedActor): Pin {
    const pin = {
        key: spec.key,
        label: spec.label,
        world: world(a),
        kind: 'poi' as const,
        ...(spec.type === 'switch' ? { category: PIN_CATEGORIES.lairSwitches } : { category: PIN_CATEGORIES.lairBarriers }),
    };
    if ('untracked' in spec) return { ...pin, context: spec.untracked };
    const missions = spec.routes.map(getRouteMission);
    const [first, ...rest] = missions;
    if (!first) throw new Error(`${spec.label} opens no route`);
    const collectedBy: Condition = rest.length === 0 ? first.done : { all: missions.map(m => m.done) };
    return { ...pin, context: `Done once: ${missions.map(m => m.title).join('; ')}.`, collectedBy };
}

function cauldronPin(a: BkPlacedActor): Pin {
    const { pair, cauldron, done } = getCauldronStep(CAULDRON_FIRST_BIT + a.selector - 1);
    return {
        key: `cauldron-${a.selector}`,
        label: `Warp cauldron (pair ${pair})`,
        world: world(a),
        kind: 'poi',
        category: PIN_CATEGORIES.warpCauldrons,
        context: `Cauldron ${cauldron} of pair ${pair}: it warps to the other once both are woken.`,
        collectedBy: done,
    };
}

/** The pin for a lair route's actor or a warp cauldron, or null for any other actor; one placed outside the lair is refused. */
export function lairPin(mapId: number, a: BkPlacedActor): Pin | null {
    const spec = SPECS.get(a.actorId);
    if (!spec && a.actorId !== C.ACTOR_23B_WARP_CAULDRON) return null;
    const place = placeByMapId(mapId);
    if (place?.level !== C.LEVEL_6_LAIR) throw new Error(`lair actor ${a.actorId} placed in map ${mapId}, outside the lair`);
    return spec ? routePin(spec(a.selector), a) : cauldronPin(a);
}
