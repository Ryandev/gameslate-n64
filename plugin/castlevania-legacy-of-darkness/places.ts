/*
 * Stage names by map id (addresses.ts `map`). "card": the game's own title card names it. The card
 * is actor 0x219F (one spawn entry in each of 23 maps); its code, NI file 353, takes row (fourth
 * variable) of its 12-byte rows (+2: a message of the file's name pool) and shows that message
 * (exits.test.ts checks every card entry against this table, on the player's ROM).
 * The TAS saw 14 of these cards on screen, all as the rows name them. The rest are named from the
 * loading zones (exits.ts): "zones" where every named map their ways out join, through maps not
 * named, has one stage; "TAS" where the replay walked in from a named stage and the GameShark
 * list puts it in the same stage, though the zones join it to two (each says which).
 * Not named (they read as "an area not named yet", never a guess): 0x13 and 0x19, whose zones
 * join the Tunnel, the Underground Waterway, Castle Center, Art Tower and The Outer Wall; and
 * 0x16, 0x18, 0x1C and 0x2B (the opening's skeletons), which no zone leads to or from.
 * exits.test.ts walks the zones' graph on the player's ROM and checks every rule above.
 */

export const STAGES: ReadonlyMap<number, string> = new Map([
    [0x00, 'Forest of Silence'] /* card */,
    [0x01, 'Castle Wall'] /* zones: to 0x02 only */,
    [0x02, 'Castle Wall'] /* card */,
    [0x03, 'Villa'] /* card */,
    [0x04, 'Villa'] /* zones: 0x04 to 0x06 join 0x03 and 0x1A */,
    [0x05, 'Villa'] /* zones, as 0x04 */,
    [0x06, 'Villa'] /* zones, as 0x04 */,
    [0x07, 'Tunnel'] /* card */,
    [0x08, 'Underground Waterway'] /* card */,
    [0x09, 'Castle Center'] /* card */,
    [0x0a, 'Castle Center'] /* zones: 0x0A to 0x0E join 0x09 and 0x0F */,
    [0x0b, 'Castle Center'] /* zones, as 0x0A */,
    [0x0c, 'Castle Center'] /* zones, as 0x0A */,
    [0x0d, 'Castle Center'] /* zones, as 0x0A */,
    [0x0e, 'Castle Center'] /* zones, as 0x0A */,
    [0x0f, 'Castle Center'] /* card */,
    [0x10, 'Foggy Lake'] /* card */,
    [0x11, 'Foggy Lake'] /* TAS: the zones join 0x11 and 0x12 to Foggy Lake and Forest of Silence */,
    [0x12, 'Foggy Lake'] /* TAS, as 0x11 */,
    [0x14, 'Castle Keep'] /* card */,
    [0x15, 'Castle Keep'] /* zones: entered from 0x14 only */,
    [0x17, 'Clock Tower'] /* card */,
    [0x1a, 'Villa'] /* card */,
    [0x1b, 'Room of Clocks'] /* card */,
    [0x1d, 'Tower of Sorcery'] /* card */,
    [0x1e, 'Tower of Execution'] /* card */,
    [0x1f, 'Tower of Execution'] /* zones: to 0x1E and 0x20 only */,
    [0x20, 'Tower of Execution'] /* card */,
    [0x21, 'Tower of Science'] /* card */,
    [0x22, 'Tower of Science'] /* card */,
    [0x23, 'Tower of Ruins'] /* card */,
    [0x24, 'Tower of Ruins'] /* card */,
    [0x25, 'Art Tower'] /* card */,
    [0x26, 'Art Tower'] /* card */,
    [0x27, 'Duel Tower'] /* card */,
    [0x28, 'Clock Tower'] /* TAS: the zones join 0x28 and 0x29 to Clock Tower and Castle Keep */,
    [0x29, 'Clock Tower'] /* TAS, as 0x28 */,
    [0x2a, 'The Outer Wall'] /* card */,
    [0x2e, 'Castle Keep (final battle)'] /* TAS: entered from Castle Keep (no zone: a scene) */,
]);

/* the opening and ending scenes (0x2C, 0x2D in the run; the list's falls and forest scenes) */
export const SCENES: ReadonlySet<number> = new Set([0x2c, 0x2d]);

/* the list's last id (0x2E, "Black Room"); a larger byte isn't a map */
export const MAP_MAX = 0x2e;

export const stageId = (name: string) => name.toLowerCase().replace(/[^a-z]+/g, '-').replace(/-$/, '');

const hex = (n: number) => `0x${n.toString(16).padStart(2, '0')}`;

/** The location id for a map id: a named stage, or `area-0x..` for one the run never visited. */
export function locationOf(map: number): string {
    if (map > MAP_MAX) throw new Error(`map id ${hex(map)} is past the last stage (${hex(MAP_MAX)})`);
    if (SCENES.has(map)) return 'scene';
    const stage = STAGES.get(map);
    return stage === undefined ? `area-${hex(map)}` : stageId(stage);
}

function mapName(map: number): string {
    if (SCENES.has(map)) return 'A story scene';
    return STAGES.get(map) ?? `An area not named yet (map ${hex(map)})`;
}

/** Every place the source reports, with its name (tools/registry-specs.ts lists them all). */
export const PLACES: ReadonlyMap<string, string> = new Map([
    ['menus', 'Menus'],
    ...Array.from({ length: MAP_MAX + 1 }, (_, map): [string, string] => [locationOf(map), mapName(map)]),
]);
