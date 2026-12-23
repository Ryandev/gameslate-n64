/*
 * Doom 64's levels by `gamemap` number, as the game names them (DOOM64-RE `in_main.c`, MapInfo
 * 1..32). 33 is the title screen's level, which play never reaches. The titles are the game's own
 * text, taken as facts; no code from the RE (GPL-3.0) is copied.
 */
export const MAPS: readonly string[] = [
    'Staging Area',
    'The Terraformer',
    'Main Engineering',
    'Holding Area',
    'Tech Center',
    'Alpha Quadrant',
    'Research Lab',
    'Final Outpost',
    'Even Simpler',
    'The Bleeding',
    'Terror Core',
    'Altar of Pain',
    'Dark Citadel',
    'Eye of the Storm',
    'Dark Entries',
    'Blood Keep',
    'Watch Your Step',
    'Spawned Fear',
    'The Spiral',
    'Breakdown',
    'Pitfalls',
    'Burnt Offerings',
    'Unholy Temple',
    'No Escape',
    'Cat And Mouse',
    'HardCore',
    'Playground',
    'The Absolution',
    'Outpost Omega',
    'The Lair',
    'In The Void',
    'Hectic',
];

/*
 * The secret levels, MAP29 to MAP32: a secret exit's line tag names its level
 * (`P_SecretExitLevel`), and `G_RunGame` shows the story text on the way into each, from MAP04,
 * MAP12, MAP18 and MAP01 (DOOM64-RE `g_game.c`). Their names are held back until the player is
 * in one (pack.ts's Levels, assets.ts's labels).
 */
export const FIRST_SECRET_MAP = 29;
/* MAP33, the title's level, is no secret one */
export const isSecretMap = (map: number) => map >= FIRST_SECRET_MAP && map <= MAPS.length;

/** `MAP01` .. `MAP32`, the game's own lump name for a level number. */
export const mapNumber = (map: number) => `MAP${String(map).padStart(2, '0')}`;

/** `map-01` .. `map-32`, the location id for a level number. */
export const mapId = (map: number) => `map-${String(map).padStart(2, '0')}`;

/** Every place the source reports, with its name (tools/registry-specs.ts lists them all). */
export const PLACES: ReadonlyMap<string, string> = new Map([
    ['menus', 'Menus'],
    ['story', 'The story text'],
    ...MAPS.map((name, i): [string, string] => [mapId(i + 1), `${name} (${mapNumber(i + 1)})`]),
]);
