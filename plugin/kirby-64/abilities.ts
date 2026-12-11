/*
 * Kirby 64's copy abilities, as `D_800D6E54` / `gKirbyState.ability` holds them: 0 none, 1..7 the
 * base abilities, 8..35 the 28 Power Combos. A combo's number is the combo matrix `D_80126EF8`
 * (`src/ovl2/plylib.c:1374` reads it; ROM 0xAF968, rows 0x90 apart): [a][b] for bases a <= b runs
 * 8 for 1+1, 9 for 1+2 … 14 for 1+7, 15 for 2+2 … 35 for 7+7.
 *
 * The base order was read off the screen in 0xwas' Kirby 64 TAS (TASVideos 7288M) replayed with
 * a watch on the ability: the HUD's ability box after each pickup showed 1 Burning (frame 900),
 * 2 Stone (26440), 3 Ice (219434), 4 Needle (168342), 5 Bomb (99787) and 6 Spark (203408), which
 * leaves 7 for Cutter.
 *
 * The one-line notes are written for GameSlate from how each power plays, not copied from a guide.
 */

export const BASES = ['Burning', 'Stone', 'Ice', 'Needle', 'Bomb', 'Spark', 'Cutter'] as const;
export type K64Base = (typeof BASES)[number];

export interface K64Ability {
    id: number;
    slug: string;
    name: string;
    /** the bases it's made of, joined: one for a base ability, two for a combo */
    recipe: string;
    bases: readonly K64Base[];
    notes: string;
}

const BASE_NOTES: Readonly<Record<K64Base, string>> = {
    Burning: 'Dash into a fireball.',
    Stone: 'Turn into an invincible stone and drop.',
    Ice: 'Frost breath that freezes enemies into sliding ice blocks.',
    Needle: 'Spines out in every direction.',
    Bomb: 'Throw bombs in an arc.',
    Spark: 'An electric field around Kirby.',
    Cutter: 'A boomerang cutter.',
};

/* Each combo once, as [first base, second base] in BASES order. The game names no combo, so a combo
 * is called by its two bases, never by a made-up name. */
const COMBOS: ReadonlyArray<readonly [K64Base, K64Base, string]> = [
    ['Burning', 'Burning', 'A huge fireball that flies a long way.'],
    ['Burning', 'Stone', 'Erupts flaming rocks; you can change which way they fly.'],
    ['Burning', 'Ice', 'A burning ice cube that melts almost at once.'],
    ['Burning', 'Needle', 'A bow of flaming arrows; hold B to aim.'],
    ['Burning', 'Bomb', 'Three long-range firework blasts.'],
    ['Burning', 'Spark', 'Sets his head alight and runs, hurting what he touches.'],
    ['Burning', 'Cutter', 'A flaming sword to swing, hold up or throw.'],
    ['Stone', 'Stone', 'A giant rock Kirby that walks through most enemies.'],
    ['Stone', 'Ice', 'Slides through enemies as a curling stone.'],
    ['Stone', 'Needle', 'A giant drill whose head can be launched.'],
    ['Stone', 'Bomb', 'Clears the screen; take cover from the blast.'],
    ['Stone', 'Spark', 'A giant rock on an electric leash that bounces.'],
    ['Stone', 'Cutter', 'Carved statues of the Animal Friends, each with its own move.'],
    ['Ice', 'Ice', 'A snowball that grows as it rolls over enemies.'],
    ['Ice', 'Needle', 'A large spiked snowflake: long reach, but slow.'],
    ['Ice', 'Bomb', 'A walking snowman that explodes.'],
    ['Ice', 'Spark', 'Makes food that heals Kirby; thrown, it hurts enemies.'],
    ['Ice', 'Cutter', 'Skates through stages, with a twist jump.'],
    ['Needle', 'Needle', 'Kirby turns into one of several spiked shapes.'],
    ['Needle', 'Bomb', 'A floating Gordo that bursts spikes across the screen.'],
    ['Needle', 'Spark', 'Calls a lightning bolt down on enemies.'],
    ['Needle', 'Cutter', 'Spiked jaws that snap shut when B is let go.'],
    ['Bomb', 'Bomb', 'A launcher of three homing missiles.'],
    ['Bomb', 'Spark', 'A light bulb that hits enemies and lights dark rooms.'],
    ['Bomb', 'Cutter', 'Shuriken that explode on contact.'],
    ['Spark', 'Spark', 'A field that calls lightning down; it shrinks as Kirby moves.'],
    ['Spark', 'Cutter', 'A double-bladed lightsaber; crouch to drop it.'],
    ['Cutter', 'Cutter', 'A bigger boomerang, one at a time.'],
];

const slugOf = (name: string) => name.toLowerCase();

/** The combo matrix's number for bases a and b (1-based, in either order). */
export function comboId(a: number, b: number): number {
    const [lo, hi] = a <= b ? [a, b] : [b, a];
    /* row r holds 8 - r combos (r with r … 7): skip the rows before lo, then go hi - lo along it */
    let id = 8;
    for (let r = 1; r < lo; r++) id += 8 - r;
    return id + (hi - lo);
}

const baseNumber = (b: K64Base) => BASES.indexOf(b) + 1;

export const K64_ABILITIES: readonly K64Ability[] = [
    ...BASES.map(b => ({ id: baseNumber(b), slug: slugOf(b), name: b, recipe: b, bases: [b], notes: BASE_NOTES[b] })),
    ...COMBOS.map(([a, b, notes]) => ({
        id: comboId(baseNumber(a), baseNumber(b)),
        slug: `${slugOf(a)}-${slugOf(b)}`,
        name: `${a} + ${b}`,
        recipe: `${a} + ${b}`,
        bases: [a, b],
        notes,
    })),
].sort((x, y) => x.id - y.id);

export const ABILITY_BY_ID: ReadonlyMap<number, K64Ability> = new Map(K64_ABILITIES.map(a => [a.id, a]));

/** The ability word holds 0 (none) or one of these ids; anything else is not an ability. */
export const isAbilityValue = (v: number) => v === 0 || ABILITY_BY_ID.has(v);

export const abilityLabel = (a: K64Ability) => a.name;

export const ABILITY_DISPLAY: Readonly<Record<string, string>> = Object.fromEntries([
    ['0', 'None'] as const,
    ...K64_ABILITIES.map(a => [String(a.id), abilityLabel(a)] as const),
]);
