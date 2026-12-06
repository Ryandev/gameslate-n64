/*! Derived from n64decomp/sm64 (CC0 1.0, n64decomp contributors) */
import type { FloorplanLayer } from '@gameslate/sdk';
import { gasLevelAt, surfaceKind, waterLevelAt, type EnvironmentRegion, type Surface, type Vec3 } from './collision.js';
import type { Rgb, VisualTriangle } from './display-lists.js';

/*
 * How an area's floors are drawn and coloured. The shapes are the collision floors Mario stands
 * on; the colours are the game's own, from the triangles its display lists draw on them
 * (display-lists.ts: each the mean colour of its texture). A drawn triangle facing up whose
 * centre lies over a collision floor, within SUPPORT_TOLERANCE of that floor's height there, is
 * drawn over it in its own colour, in the floor's height band; failing its centre, the centre of
 * each of its corner thirds in turn (a large triangle's centre can sit over another floor: the
 * castle's flat roof is two triangles whose centres lie under the central tower, whose floors are
 * 1500 units higher). The others (walls of the scenery, far-off backdrops, decoration with no
 * floor under it) aren't drawn. A collision floor no drawn
 * triangle covers (an invisible floor, a solid object's) shows in FALLBACK.
 *
 * Height stays readable by shading: the collision floors are ranked by height into BANDS bands,
 * drawn low to high, each band darker the lower it is. A band is drawn water, gas, lava and
 * quicksand first, then ground (the fallback, then the game's colours), so a lower hazard in a
 * band never covers a higher floor in it; the game's colours go in order of their mean height in
 * the band, weighted by area. Water and gas take a floor whose centre lies under the
 * surface, as the game's own query finds it there (collision.ts waterLevelAt: the first water box
 * holding the point); lava and quicksand are the supporting floor's surface type, since that is
 * what Mario touches. A drawing holds at most 100 layers, so the game's colours are merged into
 * PALETTE_SIZE per area, weighted by the area they cover.
 */

/* surface types (include/surface_terrains.h) */
const SURFACE_BURNING = 0x01;
const QUICKSAND: ReadonlySet<number> = new Set([0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x2d]);

export const HAZARD_COLOURS = {
    water: '#2f6f9f',
    gas: '#9bb53a',
    lava: '#d9542b',
    quicksand: '#c9a35a',
} as const;
/* a floor with nothing drawn on it: stone grey */
export const FALLBACK: Rgb = [0x8a, 0x86, 0x7e];

const BANDS = 6;
const PALETTE_SIZE = 10;
/* the lowest band's shade and the highest's, as a factor on the colour */
const SHADE_LOW = 0.6;
const SHADE_HIGH = 1.1;
/* how far a drawn triangle's centre may sit above or below the floor it is drawn on: the
 * decals laid over the ground (paths, markings) sit a few units up */
const SUPPORT_TOLERANCE = 40;
/* the floor search's grid, in world units */
const CELL = 512;

export type FloorStyle = 'ground' | keyof typeof HAZARD_COLOURS;
const HAZARD_ORDER: ReadonlyArray<keyof typeof HAZARD_COLOURS> = ['water', 'gas', 'lava', 'quicksand'];

const centreOf = (t: readonly [Vec3, Vec3, Vec3]): Vec3 => [
    (t[0][0] + t[1][0] + t[2][0]) / 3,
    (t[0][1] + t[1][1] + t[2][1]) / 3,
    (t[0][2] + t[1][2] + t[2][2]) / 3,
];
/* the points of a drawn triangle tried for its floor, by barycentric weight: its centre, then
 * the centres of the thirds at each corner */
const SAMPLE_WEIGHTS: ReadonlyArray<readonly [number, number, number]> = [
    [1 / 3, 1 / 3, 1 / 3],
    [2 / 3, 1 / 6, 1 / 6],
    [1 / 6, 2 / 3, 1 / 6],
    [1 / 6, 1 / 6, 2 / 3],
];
const pointIn = (t: readonly [Vec3, Vec3, Vec3], [a, b, c]: readonly [number, number, number]): Vec3 => [
    t[0][0] * a + t[1][0] * b + t[2][0] * c,
    t[0][1] * a + t[1][1] * b + t[2][1] * c,
    t[0][2] * a + t[1][2] * b + t[2][2] * c,
];

/** How a floor of this type with these corners is drawn: by its type, then by the water or gas over its centre. */
export function styleOf(s: Pick<Surface, 'type' | 'corners'>, regions: readonly EnvironmentRegion[]): FloorStyle {
    if (s.type === SURFACE_BURNING) return 'lava';
    if (QUICKSAND.has(s.type)) return 'quicksand';
    const [x, y, z] = centreOf(s.corners);
    const water = waterLevelAt(regions, x, z);
    if (water !== null && y < water) return 'water';
    const gas = gasLevelAt(regions, x, z);
    return gas !== null && y < gas ? 'gas' : 'ground';
}

/** The height of a floor's plane over (x, z), when (x, z) lies on it in plan; null otherwise. */
export function heightOn(t: readonly [Vec3, Vec3, Vec3], x: number, z: number): number | null {
    const [a, b, c] = t;
    const side = (p: Vec3, q: Vec3) => (q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0]);
    const s = [side(a, b), side(b, c), side(c, a)];
    if (!(s.every(n => n >= 0) || s.every(n => n <= 0))) return null;
    const nx = (b[1] - a[1]) * (c[2] - b[2]) - (b[2] - a[2]) * (c[1] - b[1]);
    const ny = (b[2] - a[2]) * (c[0] - b[0]) - (b[0] - a[0]) * (c[2] - b[2]);
    const nz = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (ny === 0) return null;
    return a[1] - (nx * (x - a[0]) + nz * (z - a[2])) / ny;
}

/** A finder of the floor a point lies on, within SUPPORT_TOLERANCE of its height. */
function supportFinder(floors: readonly Surface[]): (p: Vec3) => number | null {
    const grid = new Map<string, number[]>();
    const cell = (n: number) => Math.floor(n / CELL);
    floors.forEach((f, i) => {
        const [a, b, c] = f.corners;
        const [x0, x1] = [cell(Math.min(a[0], b[0], c[0])), cell(Math.max(a[0], b[0], c[0]))];
        const [z0, z1] = [cell(Math.min(a[2], b[2], c[2])), cell(Math.max(a[2], b[2], c[2]))];
        for (let x = x0; x <= x1; x++)
            for (let z = z0; z <= z1; z++) {
                const key = `${x},${z}`;
                const list = grid.get(key);
                if (list) list.push(i);
                else grid.set(key, [i]);
            }
    });
    return ([x, y, z]) => {
        let best: { i: number; gap: number } | null = null;
        for (const i of grid.get(`${cell(x)},${cell(z)}`) ?? []) {
            const floor = floors[i];
            const h = floor ? heightOn(floor.corners, x, z) : null;
            if (h === null || Math.abs(h - y) > SUPPORT_TOLERANCE) continue;
            if (!best || Math.abs(h - y) < best.gap) best = { i, gap: Math.abs(h - y) };
        }
        return best?.i ?? null;
    };
}

const planArea = (t: readonly [Vec3, Vec3, Vec3]) => Math.abs((t[1][0] - t[0][0]) * (t[2][2] - t[0][2]) - (t[2][0] - t[0][0]) * (t[1][2] - t[0][2])) / 2;
const distance = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** At most `size` colours standing for these, each merged into the nearest by weight; and which stands for each. */
export function paletteOf(colours: ReadonlyArray<{ rgb: Rgb; weight: number }>, size: number): { palette: Rgb[]; of: (rgb: Rgb) => number } {
    const merged = new Map<string, { rgb: Rgb; weight: number }>();
    for (const c of colours) {
        const key = c.rgb.join(',');
        const seen = merged.get(key);
        merged.set(key, { rgb: c.rgb, weight: (seen?.weight ?? 0) + c.weight });
    }
    const groups = [...merged.values()].map(c => ({ ...c, members: [c.rgb.join(',')] }));
    while (groups.length > size) {
        let pair: [number, number] = [0, 1];
        let nearest = Infinity;
        for (let i = 0; i < groups.length; i++)
            for (let j = i + 1; j < groups.length; j++) {
                const [a, b] = [groups[i], groups[j]];
                const d = a && b ? distance(a.rgb, b.rgb) : Infinity;
                if (d < nearest) [nearest, pair] = [d, [i, j]];
            }
        const [a, b] = [groups[pair[0]], groups[pair[1]]];
        if (!a || !b) throw new Error('palette: no pair to merge');
        const weight = a.weight + b.weight;
        if (weight <= 0) throw new Error('palette: colours that cover no area');
        const mix = (k: 0 | 1 | 2) => Math.round((a.rgb[k] * a.weight + b.rgb[k] * b.weight) / weight);
        groups[pair[0]] = { rgb: [mix(0), mix(1), mix(2)], weight: a.weight + b.weight, members: [...a.members, ...b.members] };
        groups.splice(pair[1], 1);
    }
    const index = new Map(groups.flatMap((g, i) => g.members.map(m => [m, i] as const)));
    return {
        palette: groups.map(g => g.rgb),
        of: rgb => {
            const i = index.get(rgb.join(','));
            if (i === undefined) throw new Error(`palette: ${rgb.join(',')} was not given`);
            return i;
        },
    };
}

const hex2 = (n: number) => Math.min(255, Math.max(0, Math.round(n))).toString(16).padStart(2, '0');
/** A colour shaded for its height band: darker below, lighter above. */
export function shade(rgb: Rgb, band: number): string {
    const k = SHADE_LOW + ((SHADE_HIGH - SHADE_LOW) * band) / (BANDS - 1);
    return `#${hex2(rgb[0] * k)}${hex2(rgb[1] * k)}${hex2(rgb[2] * k)}`;
}

/* the mean height of pieces' centres, weighted by the area they cover from above: a band's
 * colours are drawn in this order, so the one lying higher covers the lower where they overlap
 * (the castle tower's stone ledges over the red roof below them), whatever their order in the
 * palette, and a sliver high up doesn't lift a colour spread wide below */
const meanHeight = (pieces: readonly Piece[]) => {
    const area = pieces.reduce((sum, p) => sum + planArea(p.corners), 0);
    if (area <= 0) throw new Error('a colour whose pieces cover no area');
    return pieces.reduce((sum, p) => sum + centreOf(p.corners)[1] * planArea(p.corners), 0) / area;
};

interface Piece {
    corners: readonly [Vec3, Vec3, Vec3];
    band: number;
    style: FloorStyle;
    /** the game's colour, by palette entry; null for a collision floor's fallback */
    colour: number | null;
}

/**
 * An area's floors as drawing layers, bottom to top. `floors` are the collision floors to draw,
 * `look` the triangles the game draws, and `path` turns a triangle into path data.
 */
export function floorLayers(
    path: (t: readonly [Vec3, Vec3, Vec3]) => string,
    floors: readonly Surface[],
    regions: readonly EnvironmentRegion[],
    look: readonly VisualTriangle[],
): FloorplanLayer[] {
    const ranked = floors.map((s, i) => ({ s, i, y: centreOf(s.corners)[1] })).sort((a, b) => a.y - b.y);
    const bands = new Array<number>(floors.length);
    ranked.forEach(({ i }, rank) => (bands[i] = Math.floor((rank * BANDS) / ranked.length)));
    const bandOf = (i: number) => {
        const band = bands[i];
        if (band === undefined) throw new Error(`floor ${i} has no height band`);
        return band;
    };
    const pieces: Piece[] = floors.map((s, i) => ({ corners: s.corners, band: bandOf(i), style: styleOf(s, regions), colour: null }));
    const support = supportFinder(floors);
    const drawn = look
        .filter(t => surfaceKind(t.corners) === 'floor')
        .flatMap(t => {
            let i: number | null = null;
            for (const w of SAMPLE_WEIGHTS) {
                i = support(pointIn(t.corners, w));
                if (i !== null) break;
            }
            const floor = i === null ? undefined : floors[i];
            return floor && i !== null ? [{ t, band: bandOf(i), style: styleOf({ type: floor.type, corners: t.corners }, regions) }] : [];
        });
    const ground = drawn.filter(d => d.style === 'ground');
    const { palette, of } = paletteOf(
        ground.map(d => ({ rgb: d.t.colour, weight: planArea(d.t.corners) })),
        PALETTE_SIZE,
    );
    for (const d of drawn) pieces.push({ corners: d.t.corners, band: d.band, style: d.style, colour: d.style === 'ground' ? of(d.t.colour) : null });
    const layers: FloorplanLayer[] = [];
    for (let band = 0; band < BANDS; band++) {
        const inBand = pieces.filter(p => p.band === band);
        const add = (fill: string, of: readonly Piece[]) => {
            if (of.length > 0) layers.push({ fill, paths: of.map(p => path(p.corners)) });
        };
        for (const style of HAZARD_ORDER) add(HAZARD_COLOURS[style], inBand.filter(p => p.style === style));
        add(shade(FALLBACK, band), inBand.filter(p => p.style === 'ground' && p.colour === null));
        const coloured = palette.map((rgb, c) => ({ rgb, of: inBand.filter(p => p.style === 'ground' && p.colour === c) })).filter(c => c.of.length > 0);
        for (const { rgb, of } of coloured.sort((a, b) => meanHeight(a.of) - meanHeight(b.of))) add(shade(rgb, band), of);
    }
    return layers;
}
