/*
 * The modes Pokémon Puzzle League plays, by `gSelection`, the mode the round code switches on
 * (text.c's HUD, end.c's results). The menu's game launcher (func_80017E18_usa, asm only) sets it
 * from the menu that started the round, which gaMenuData names by its screen: Endless and Time
 * Attack from their level screens ("1P-L", 0x8C and 0xBE), 1P VS from "1P-DV" (0x96), Line Clear
 * (0xAA), Puzzle (0x82, and 0x78 for a custom puzzle tried in the editor), the 2-player VS, Time
 * Attack and Line Clear screens ("2P-A", "2P-H", "2P-L": 0xA0, 0xC8, 0xB4), How to Play (0x64)
 * and the practice pages (0x6E, or 0x8C with no difficulty: see source.ts). No other value is set
 * (selection.h's other names have no writer), and no mode has more than 2 players.
 * Data only (no package imports): tools/registry-specs.ts runs it under plain node.
 */

export interface PplMode {
    slug: string;
    name: string;
}

export const MODES: readonly PplMode[] = [
    { slug: 'endless', name: 'Endless (Marathon)' },
    { slug: 'time-attack', name: 'Time Attack' },
    { slug: 'vs', name: '1P VS (Stadium)' },
    { slug: 'line-clear', name: 'Line Clear (Spa Service)' },
    { slug: 'puzzle', name: 'Puzzle' },
    { slug: '2p-vs', name: '2-player VS' },
    { slug: '2p-time-attack', name: '2-player Time Attack' },
    { slug: '2p-line-clear', name: '2-player Line Clear' },
    { slug: 'how-to-play', name: "How to Play (Professor Oak's Lab)" },
    { slug: 'practice', name: 'Practice' },
];

/** Every place the source reports, with its name. */
export const PLACES: Readonly<Record<string, string>> = {
    ...Object.fromEntries(MODES.map(m => [m.slug, m.name])),
    menus: 'Menus',
};
