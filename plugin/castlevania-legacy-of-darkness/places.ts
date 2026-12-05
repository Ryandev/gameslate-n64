/*
 * Stage names by map id (addresses.ts `map`). Each id is one the TAS replay visited: the ids marked
 * "card" showed the stage's title card; the rest the replay walked into from a named stage
 * without a card, and the GameShark list puts them in the same stage.
 * Ids the run never visited (other characters' stages) aren't named here: they read as "Area
 * 0x..", never as a guess. 0x19, which the run crossed for one dark frame between The Outer Wall
 * and Art Tower, isn't named either.
 */

export const STAGES: ReadonlyMap<number, string> = new Map([
    [0x00, 'Forest of Silence'] /* card */,
    [0x01, 'Castle Wall'] /* the list's "Left Tower", walked into from Castle Wall */,
    [0x02, 'Castle Wall'] /* card */,
    [0x03, 'Villa'] /* card */,
    [0x04, 'Villa'],
    [0x06, 'Villa'],
    [0x10, 'Foggy Lake'] /* card */,
    [0x11, 'Foggy Lake'],
    [0x12, 'Foggy Lake'],
    [0x14, 'Castle Keep'] /* card */,
    [0x15, 'Castle Keep'],
    [0x17, 'Clock Tower'] /* card */,
    [0x1a, 'Villa'],
    [0x1b, 'Room of Clocks'] /* card */,
    [0x1d, 'Tower of Sorcery'] /* card */,
    [0x1e, 'Tower of Execution'] /* card */,
    [0x1f, 'Tower of Execution'],
    [0x20, 'Tower of Execution'],
    [0x21, 'Tower of Science'] /* card */,
    [0x22, 'Tower of Science'],
    [0x23, 'Tower of Ruins'] /* card */,
    [0x24, 'Tower of Ruins'],
    [0x25, 'Art Tower'] /* card */,
    [0x26, 'Art Tower'],
    [0x27, 'Duel Tower'] /* card */,
    [0x28, 'Clock Tower'],
    [0x29, 'Clock Tower'],
    [0x2a, 'The Outer Wall'] /* card */,
    [0x2e, 'Castle Keep (final battle)'] /* entered from Castle Keep */,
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
