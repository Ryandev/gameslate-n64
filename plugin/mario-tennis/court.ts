/*
 * Mario Tennis's court map: a schematic tennis court drawn in our own SVG, from the court's public
 * standard (the ITF's dimensions), not from the game's geometry, so it ships in the registry
 * (plugin/registry/games/mario-tennis/maps/court.svg, written by tools/registry-specs.ts). The two
 * courts the replays showed (a hard court and Bowser's) have the same lines at the same scale, so
 * one drawing serves every match.
 * Data only (no package imports): tools/registry-specs.ts runs it under plain node.
 *
 * The game's units: x across the court (+x to the near player's right), z along it (+z toward the
 * near player's end, the net at 0), y up. The scale comes from the evidence in addresses.ts
 * (`UNITS_PER_METRE`): with a court fitted to each frame's lines, the players and the ball read in
 * RAM stood where the screen showed them.
 */

/** game units per metre, from the projection fits (addresses.ts, "The court's scale") */
export const UNITS_PER_METRE = 14.7;

/* the ITF court, in metres: half the length, the doubles and singles half-widths, the service line
 * from the net, the centre mark's length, a line's width */
export const METRES = {
    halfLength: 11.885,
    doublesHalfWidth: 5.485,
    singlesHalfWidth: 4.115,
    serviceLine: 6.4,
    centreMark: 0.1,
    line: 0.05,
    /* the net posts stand 0.914 m outside the doubles sidelines */
    netPost: 0.914,
} as const;

const u = (metres: number) => Math.round(metres * UNITS_PER_METRE * 10) / 10;

/** The court's lines in game units. */
export const COURT = {
    halfLength: u(METRES.halfLength),
    doublesHalfWidth: u(METRES.doublesHalfWidth),
    singlesHalfWidth: u(METRES.singlesHalfWidth),
    serviceLine: u(METRES.serviceLine),
    centreMark: u(METRES.centreMark),
    netPost: u(METRES.doublesHalfWidth + METRES.netPost),
} as const;

/*
 * The court's surrounds in game units, |x| and |z|: what a read may hold, and what the map draws.
 * The ball stops at the arena's walls, |x| 123.44 and |z| 260.6 exactly (the most any of the 853
 * on-court snapshots held, both ways); a player went as far as |x| 131.2 (TAS 4000, wandering past
 * the far doubles alley) and |z| 211.4. Players stand on the ground (y 0) and jump to 19.1 at
 * most; the ball rose to 41.8 in the demos' rallies, and a lob higher, so its ceiling is loose.
 * A read outside these is a wrong address, not a wide ball.
 */
export const SURROUNDS = {
    halfWidth: 150,
    halfLength: 270,
    playerMaxY: 60,
    ballMaxY: 400,
} as const;

/** The drawing's extent in game units: the surrounds. */
export const DRAWN = { halfWidth: SURROUNDS.halfWidth, halfLength: SURROUNDS.halfLength } as const;

const VIEW_W = 2 * DRAWN.halfWidth;
const VIEW_H = 2 * DRAWN.halfLength;

/* the drawing is in game units, moved so the net's centre sits mid-view: u = x + W/2, v = z + H/2 */
export const COURT_AFFINE: [number, number, number, number, number, number] = [1, 0, DRAWN.halfWidth, 0, 1, DRAWN.halfLength];

/* the game's heading (radians, addresses.ts) faces (sin θ, cos θ) in (x, z); the map's 0° is up
 * (-v), clockwise, so the map heading is 180° - θ */
export const HEADING_SIGN = -1;
export const HEADING_OFFSET_DEG = 180;

const COLOURS = {
    runOff: '#1f5f8b',
    court: '#2f7fb5',
    line: '#f8fafc',
    net: '#0f172a',
} as const;

const at = (x: number, z: number): string => `${(x + DRAWN.halfWidth).toFixed(1)} ${(z + DRAWN.halfLength).toFixed(1)}`;
const segment = (x1: number, z1: number, x2: number, z2: number): string => `M${at(x1, z1)}L${at(x2, z2)}`;

/* every line, as segments in game units */
function lines(): string[] {
    const { halfLength: L, doublesHalfWidth: D, singlesHalfWidth: S, serviceLine: V, centreMark: M } = COURT;
    return [
        ...[-L, L].map(z => segment(-D, z, D, z)),
        ...[-D, -S, S, D].map(x => segment(x, -L, x, L)),
        ...[-V, V].map(z => segment(-S, z, S, z)),
        segment(0, -V, 0, V),
        segment(0, -L, 0, -L + M),
        segment(0, L - M, 0, L),
    ];
}

/** The court as an SVG, from the registry's fixed set of tags. */
export function courtSvg(): string {
    const lineWidth = u(METRES.line * 2).toFixed(1);
    const { halfLength: L, doublesHalfWidth: D, netPost: P } = COURT;
    return [
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}" width="${VIEW_W}" height="${VIEW_H}">`,
        '<title>A tennis court (ITF lines), near end at the bottom</title>',
        `<rect x="0" y="0" width="${VIEW_W}" height="${VIEW_H}" fill="${COLOURS.runOff}"/>`,
        `<rect x="${(DRAWN.halfWidth - D).toFixed(1)}" y="${(DRAWN.halfLength - L).toFixed(1)}" width="${(2 * D).toFixed(1)}" height="${(2 * L).toFixed(1)}" fill="${COLOURS.court}"/>`,
        `<path d="${lines().join('')}" stroke="${COLOURS.line}" stroke-width="${lineWidth}" fill="none"/>`,
        `<path d="${segment(-P, 0, P, 0)}" stroke="${COLOURS.net}" stroke-width="${(Number(lineWidth) * 2).toFixed(1)}" fill="none"/>`,
        '</svg>',
        '',
    ].join('\n');
}

export const COURT_SVG_FILE = 'court.svg';

const VIEW_BOX: [number, number] = [VIEW_W, VIEW_H];
const onGround = (x: number, z: number): [number, number, number] => [x, 0, z];

/** The map every on-court place shows: one layer, the court, with the net and both centre marks as pins. */
export function courtMap(gameId: string) {
    return {
        viewBox: VIEW_BOX,
        hysteresisMs: 500,
        layers: [
            {
                id: 'court',
                name: 'Court',
                priority: 1,
                rooms: [],
                svg: `games/${gameId}/maps/${COURT_SVG_FILE}`,
                affine: COURT_AFFINE,
                headingOffsetDeg: HEADING_OFFSET_DEG,
                headingSign: HEADING_SIGN,
                landmarks: [
                    { id: 'net', label: 'Net', world: onGround(0, 0), kind: 'poi' as const, spoilerFree: true, context: 'The net, across the middle of the court.' },
                    { id: 'near-baseline', label: 'Near baseline', world: onGround(0, COURT.halfLength), kind: 'poi' as const, spoilerFree: true, context: "The centre mark on the near player's baseline; a server stands just behind the baseline beside it." },
                    { id: 'far-baseline', label: 'Far baseline', world: onGround(0, -COURT.halfLength), kind: 'poi' as const, spoilerFree: true, context: "The centre mark on the far player's baseline." },
                ],
            },
        ],
    };
}
