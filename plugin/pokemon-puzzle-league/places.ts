/*
 * The modes Pokémon Puzzle League plays, by the menu that started them: `geTypeMenu` keeps the
 * mode's own range of `enum_TypeMenu` (src/main/menu.c, so not reachable by the header probe)
 * through play. Live, Endless played with 5 (MT_1P_ENDLESS_NAME) and Line Clear with 13
 * (MT_1P_CLEAR_NAME). A Puzzle Village building is named only where it was seen to lead there.
 * Data only (no package imports): tools/registry-specs.ts runs it under plain node.
 */

export interface PplMode {
    slug: string;
    name: string;
    /** the mode's first and last enum_TypeMenu value */
    first: number;
    last: number;
}

export const MODES: readonly PplMode[] = [
    { slug: 'endless', name: 'Endless (Marathon)', first: 5, last: 7 },
    { slug: 'vs', name: '1P VS', first: 8, last: 9 },
    { slug: 'time-attack', name: 'Time Attack', first: 10, last: 12 },
    { slug: 'line-clear', name: 'Line Clear (Spa Service)', first: 13, last: 17 },
    { slug: 'puzzle', name: 'Puzzle', first: 18, last: 26 },
    { slug: '2p', name: '2-player', first: 27, last: 36 },
    { slug: '4p', name: '4-player', first: 37, last: 39 },
    { slug: 'how-to-play', name: "How to Play (Professor Oak's Lab)", first: 40, last: 41 },
    { slug: 'practice', name: 'Practice', first: 42, last: 45 },
];

/** Every place the source reports, with its name. */
export const PLACES: Readonly<Record<string, string>> = {
    ...Object.fromEntries(MODES.map(m => [m.slug, m.name])),
    menus: 'Menus',
};
