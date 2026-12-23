import type { Condition, MapLandmark } from '@gameslate/sdk';
import { MS_SECRET } from './addresses.js';
import { itemAt, type Level, type Thing, type Vertex } from './level.js';
import { itemHereFlag, PICKUPS, secretSectorsSet } from './pickups.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import type { CARDS, SKILLS } from './source.js';

/*
 * A level's pins from its things and sectors, as the ROM's `P_SpawnMapThing` and
 * `P_SpawnSpecials` read them (DOOM64-RE `p_mobj.c`, `p_spec.c`; facts, no code): the keys, the
 * pickups, and the secret areas.
 */

/* a thing's skill bits (`MTF_EASY`, `MTF_NORMAL`, `MTF_HARD`): the ROM's `P_SpawnMapThing` tests bit
 * 1 on skills 0 and 1, bit 2 on skill 2, bit 4 on skill 3 */
const SKILL_BITS: ReadonlyArray<{ bit: number; names: string; skills: ReadonlyArray<(typeof SKILLS)[number]> }> = [
    { bit: 1, names: 'Be Gentle! and Bring it on!', skills: ['be-gentle', 'bring-it-on'] },
    { bit: 2, names: 'I own Doom!', skills: ['i-own-doom'] },
    { bit: 4, names: 'Watch me die!', skills: ['watch-me-die'] },
];
const ALL_SKILLS = 7;
/* `MTF_SPAWN`: the thing waits for a line or macro to spawn it (by its tid) */
const MTF_SPAWN = 0x20;
/** `MTF_SECRET`: picking the thing up counts a secret */
export const MTF_SECRET = 0x100;
/* each key thing's label and the inventory id the source reports once it is held */
export const KEY_THINGS: ReadonlyMap<number, { label: string; card: (typeof CARDS)[number] }> = new Map([
    [5, { label: 'Blue keycard', card: 'blue_card' }],
    [6, { label: 'Yellow keycard', card: 'yellow_card' }],
    [13, { label: 'Red keycard', card: 'red_card' }],
    [40, { label: 'Blue skull key', card: 'blue_skull' }],
    [39, { label: 'Yellow skull key', card: 'yellow_skull' }],
    [38, { label: 'Red skull key', card: 'red_skull' }],
]);

type Gating = Pick<MapLandmark, 'hiddenWhen' | 'context'>;

/* where a thing is placed: hidden on the skills it isn't, with notes; undefined on no skill */
function skillGating(t: Thing, more: readonly string[] = []): Gating | undefined {
    const skills = t.options & ALL_SKILLS;
    if (skills === 0) return undefined;
    const placed = SKILL_BITS.filter(s => skills & s.bit);
    const onSome = skills !== ALL_SKILLS;
    const hiddenWhen: Condition = { not: { any: placed.flatMap(s => s.skills.map(difficulty => ({ difficulty }))) } };
    const notes = [
        ...(onSome ? [`On ${placed.map(s => s.names).join(' and ')} only.`] : []),
        ...(t.options & MTF_SPAWN ? ['Appears when something in the level spawns it.'] : []),
        ...more,
    ];
    return { ...(onSome ? { hiddenWhen } : {}), ...(notes.length ? { context: notes.join(' ') } : {}) };
}

/*
 * A key thing's pin, gone once the key is held, and hidden on the skills it isn't placed on;
 * undefined for a thing that is no key, or a key placed on no skill.
 */
export function keyPin(t: Thing, index: number): MapLandmark | undefined {
    const key = KEY_THINGS.get(t.type);
    const gating = key && skillGating(t);
    if (!key || !gating) return undefined;
    return {
        id: `key-${index}`,
        label: key.label,
        world: [t.x, 0, t.y],
        kind: 'poi',
        category: PIN_CATEGORIES.keys,
        spoilerFree: true,
        collectedBy: { has: `key_${key.card}` },
        ...gating,
    };
}

/*
 * A pickup's pin, collected once the item no longer lies where it was placed. Only for a thing
 * with no tid: a line or macro can fade out a thing with a tid (`Fade Out Thing` removes it with
 * no pickup), so that one's pin isn't tracked. Things that wait to spawn all have a tid.
 */
export function pickupPin(t: Thing, index: number, levelId: string): MapLandmark | undefined {
    const pickup = PICKUPS.get(t.type);
    const notes = [
        ...(t.options & MTF_SECRET ? ['Picking it up counts as a secret.'] : []),
        ...(t.tid !== 0 ? ['An action in the level can remove it, so whether it was picked up is not tracked.'] : []),
    ];
    const gating = pickup && skillGating(t, notes);
    if (!pickup || !gating) return undefined;
    const collectedBy: Condition = { not: { flag: itemHereFlag(levelId, t.x, t.y, pickup.mobjType) } };
    return {
        id: `item-${index}`,
        ...pickup.pin,
        world: [t.x, 0, t.y],
        kind: 'poi',
        spoilerFree: !(t.options & MTF_SECRET),
        ...(t.tid === 0 ? { collectedBy } : {}),
        ...gating,
    };
}

/* a convex outline's centroid (by area; its vertex mean if it has none), either winding */
export function centroid(points: readonly Vertex[]): { x: number; y: number; area: number } {
    if (points.length === 0) throw new Error('a subsector with no outline has no centre');
    let [a, cx, cy] = [0, 0, 0];
    points.forEach((p, i) => {
        const q = itemAt(points, (i + 1) % points.length, 'leaf point');
        const cross = p.x * q.y - q.x * p.y;
        a += cross;
        cx += (p.x + q.x) * cross;
        cy += (p.y + q.y) * cross;
    });
    if (a === 0) {
        const n = points.length;
        return { x: points.reduce((s, p) => s + p.x, 0) / n, y: points.reduce((s, p) => s + p.y, 0) / n, area: 0 };
    }
    return { x: cx / (3 * a), y: cy / (3 * a), area: Math.abs(a / 2) };
}

/*
 * Each secret area (`MS_SECRET`), pinned in its largest subsector. Found once the game has
 * cleared the sector's flag, which it does only as it counts the secret, unless an action of the
 * level can overwrite the sector's flags (`Modify Sector Flags` on its tag): then not tracked.
 */
export function secretPins(level: Level, levelId: string): MapLandmark[] {
    return level.sectors.flatMap((sector, index) => {
        if (!(sector.flags & MS_SECRET)) return [];
        const leafs = level.leafs
            .filter(l => l.sector === index)
            .map(l => centroid(l.vertices.map(v => itemAt(level.vertices, v, 'vertex'))));
        const best = leafs.reduce<(typeof leafs)[number] | undefined>((b, l) => (!b || l.area > b.area ? l : b), undefined);
        if (!best) throw new Error(`${level.name}: secret sector ${index} has no subsector`);
        const collectedBy: Condition = { not: { bit: { set: secretSectorsSet(levelId), index: index >> 3, mask: 1 << (index & 7) } } };
        const tracked = !level.flagCopyTags.includes(sector.tag);
        return [
            {
                id: `secret-${index}`,
                label: 'Secret area',
                world: [Math.round(best.x), 0, Math.round(best.y)],
                kind: 'poi',
                category: PIN_CATEGORIES.secrets,
                ...(tracked ? { collectedBy } : { context: 'An action in the level can change this sector, so finding it is not tracked.' }),
            },
        ];
    });
}
