import { CONSTANTS as C } from './addresses.ts';

/*
 * Donkey Kong 64's maps, by the decomp's `enum MapId` (include/actor.h): the 126 of its 221 maps
 * (gMapLevelSettings[221], src/global/3C10_map_transition.c) it names, written as a player would
 * say them. The minigame maps keep the enum's numbering. A map the enum doesn't name is placed by
 * its world: the game's own map → world table (gMapHubWorldIndex), read live from RAM.
 */

export const MAP_COUNT = 221;

export interface DkMap {
    id: number;
    slug: string;
    name: string;
}

const map = (id: number, slug: string, name: string): DkMap => ({ id, slug, name });

export const MAPS: readonly DkMap[] = [
    map(C.MAP_FUNKYS_STORE, 'funkys-store', "Funky's Store"),
    map(C.MAP_ARCADE, 'arcade', "the Donkey Kong arcade game"),
    map(C.MAP_CRANKYS_LAB, 'crankys-lab', "Cranky's Lab"),
    map(C.MAP_JUNGLE_JAPES_MINECART, 'jungle-japes-minecart', "the Jungle Japes minecart ride"),
    map(C.MAP_JUNGLE_JAPES, 'jungle-japes', "Jungle Japes"),
    map(C.MAP_JUNGLE_JAPES_BOSS, 'jungle-japes-boss', "the Jungle Japes boss arena"),
    map(C.MAP_JETPAC, 'jetpac', "Jetpac"),
    map(C.MAP_KREMLING_KOSH_1, 'kremling-kosh-1', "Kremling Kosh (1)"),
    map(C.MAP_ANGRY_AZTEC_RACE, 'angry-aztec-race', "the Angry Aztec race"),
    map(C.MAP_SNIDES_HQ, 'snides-hq', "Snide's H.Q."),
    map(C.MAP_HIDEOUT_HELM, 'hideout-helm', "Hideout Helm"),
    map(C.MAP_TEETERING_TURTLE_TROUBLE_1, 'teetering-turtle-trouble-1', "Teetering Turtle Trouble (1)"),
    map(C.MAP_CANDYS_MUSIC_SHOP, 'candys-music-shop', "Candy's Music Shop"),
    map(C.MAP_FRANTIC_FACTORY, 'frantic-factory', "Frantic Factory"),
    map(C.MAP_FRANTIC_FACTORY_RACE, 'frantic-factory-race', "the Frantic Factory race"),
    map(C.MAP_LEVEL_INTROS, 'level-intros', "a level intro"),
    map(C.MAP_GLOOMY_GALLEON, 'gloomy-galleon', "Gloomy Galleon"),
    map(C.MAP_BATTY_BARREL_BANDIT_1, 'batty-barrel-bandit-1', "Batty Barrel Bandit (1)"),
    map(C.MAP_DK_ISLES, 'dk-isles', "DK Isles"),
    map(C.MAP_ANGRY_AZTEC, 'angry-aztec', "Angry Aztec"),
    map(C.MAP_GLOOMY_GALLEON_RACE, 'gloomy-galleon-race', "the Gloomy Galleon race"),
    map(C.MAP_STARTUP, 'startup', "the startup screens"),
    map(C.MAP_TROFF_N_SCOFF, 'troff-n-scoff', "Troff 'n' Scoff"),
    map(C.MAP_FUNGI_FOREST, 'fungi-forest', "Fungi Forest"),
    map(C.MAP_BEAVER_BRAWL, 'beaver-brawl', "Beaver Brawl"),
    map(C.MAP_FUNGI_FOREST_MINECART, 'fungi-forest-minecart', "the Fungi Forest minecart ride"),
    map(C.MAP_STEALTHY_SNOOP_4, 'stealthy-snoop-4', "Stealthy Snoop (4)"),
    map(C.MAP_MAD_MAZE_MAUL_1, 'mad-maze-maul-1', "Mad Maze Maul (1)"),
    map(C.MAP_STASH_SNATCH_1, 'stash-snatch-1', "Stash Snatch (1)"),
    map(C.MAP_MAD_MAZE_MAUL_2, 'mad-maze-maul-2', "Mad Maze Maul (2)"),
    map(C.MAP_MAD_MAZE_MAUL_3, 'mad-maze-maul-3', "Mad Maze Maul (3)"),
    map(C.MAP_CRYSTAL_CAVES, 'crystal-caves', "Crystal Caves"),
    map(C.MAP_KRITTER_KARNAGE, 'kritter-karnage', "Kritter Karnage"),
    map(C.MAP_STASH_SNATCH_2, 'stash-snatch-2', "Stash Snatch (2)"),
    map(C.MAP_STASH_SNATCH_3, 'stash-snatch-3', "Stash Snatch (3)"),
    map(C.MAP_DK_RAP, 'dk-rap', "the DK Rap"),
    map(C.MAP_MINECART_MAYHEM_1, 'minecart-mayhem-1', "Minecart Mayhem (1)"),
    map(C.MAP_BUSY_BARREL_BARRAGE_1, 'busy-barrel-barrage-1', "Busy Barrel Barrage (1)"),
    map(C.MAP_BUSY_BARREL_BARRAGE_2, 'busy-barrel-barrage-2', "Busy Barrel Barrage (2)"),
    map(C.MAP_MAIN_MENU, 'main-menu', "the main menu"),
    map(C.MAP_CRYSTAL_CAVES_RACE, 'crystal-caves-race', "the Crystal Caves race"),
    map(C.MAP_FUNGI_FOREST_BOSS, 'fungi-forest-boss', "the Fungi Forest boss arena"),
    map(C.MAP_CREEPY_CASTLE, 'creepy-castle', "Creepy Castle"),
    map(C.MAP_SPLISH_SPLASH_SALVAGE_1, 'splish-splash-salvage-1', "Splish-Splash Salvage (1)"),
    map(C.MAP_SPEEDY_SWING_SORTIE_1, 'speedy-swing-sortie-1', "Speedy Swing Sortie (1)"),
    map(C.MAP_KRAZY_KONG_KLAMOUR_1, 'krazy-kong-klamour-1', "Krazy Kong Klamour (1)"),
    map(C.MAP_BIG_BUG_BASH_1, 'big-bug-bash-1', "Big Bug Bash (1)"),
    map(C.MAP_SEARCHLIGHT_SEEK_1, 'searchlight-seek-1', "Searchlight Seek (1)"),
    map(C.MAP_BEAVER_BOTHER_1, 'beaver-bother-1', "Beaver Bother (1)"),
    map(C.MAP_CREEPY_CASTLE_MINECART, 'creepy-castle-minecart', "the Creepy Castle minecart ride"),
    map(C.MAP_BATTLE_ARENA, 'battle-arena', "the battle arena"),
    map(C.MAP_MONKEY_SMASH_ARENA_1, 'monkey-smash-arena-1', "Monkey Smash Arena (1)"),
    map(C.MAP_GLOOMY_GALLEON_BOSS, 'gloomy-galleon-boss', "the Gloomy Galleon boss arena"),
    map(C.MAP_KREMLING_KOSH_2, 'kremling-kosh-2', "Kremling Kosh (2)"),
    map(C.MAP_KREMLING_KOSH_3, 'kremling-kosh-3', "Kremling Kosh (3)"),
    map(C.MAP_KREMLING_KOSH_4, 'kremling-kosh-4', "Kremling Kosh (4)"),
    map(C.MAP_TEETERING_TURTLE_TROUBLE_2, 'teetering-turtle-trouble-2', "Teetering Turtle Trouble (2)"),
    map(C.MAP_TEETERING_TURTLE_TROUBLE_3, 'teetering-turtle-trouble-3', "Teetering Turtle Trouble (3)"),
    map(C.MAP_TEETERING_TURTLE_TROUBLE_4, 'teetering-turtle-trouble-4', "Teetering Turtle Trouble (4)"),
    map(C.MAP_BATTY_BARREL_BANDIT_2, 'batty-barrel-bandit-2', "Batty Barrel Bandit (2)"),
    map(C.MAP_BATTY_BARREL_BANDIT_3, 'batty-barrel-bandit-3', "Batty Barrel Bandit (3)"),
    map(C.MAP_BATTY_BARREL_BANDIT_4, 'batty-barrel-bandit-4', "Batty Barrel Bandit (4)"),
    map(C.MAP_MAD_MAZE_MAUL_4, 'mad-maze-maul-4', "Mad Maze Maul (4)"),
    map(C.MAP_STASH_SNATCH_4, 'stash-snatch-4', "Stash Snatch (4)"),
    map(C.MAP_STEALTHY_SNOOP_1, 'stealthy-snoop-1', "Stealthy Snoop (1)"),
    map(C.MAP_STEALTHY_SNOOP_2, 'stealthy-snoop-2', "Stealthy Snoop (2)"),
    map(C.MAP_STEALTHY_SNOOP_3, 'stealthy-snoop-3', "Stealthy Snoop (3)"),
    map(C.MAP_MINECART_MAYHEM_2, 'minecart-mayhem-2', "Minecart Mayhem (2)"),
    map(C.MAP_MINECART_MAYHEM_3, 'minecart-mayhem-3', "Minecart Mayhem (3)"),
    map(C.MAP_BUSY_BARREL_BARRAGE_3, 'busy-barrel-barrage-3', "Busy Barrel Barrage (3)"),
    map(C.MAP_SPLISH_SPLASH_SALVAGE_2, 'splish-splash-salvage-2', "Splish-Splash Salvage (2)"),
    map(C.MAP_SPLISH_SPLASH_SALVAGE_3, 'splish-splash-salvage-3', "Splish-Splash Salvage (3)"),
    map(C.MAP_SPEEDY_SWING_SORTIE_2, 'speedy-swing-sortie-2', "Speedy Swing Sortie (2)"),
    map(C.MAP_SPEEDY_SWING_SORTIE_3, 'speedy-swing-sortie-3', "Speedy Swing Sortie (3)"),
    map(C.MAP_BEAVER_BOTHER_2, 'beaver-bother-2', "Beaver Bother (2)"),
    map(C.MAP_BEAVER_BOTHER_3, 'beaver-bother-3', "Beaver Bother (3)"),
    map(C.MAP_SEARCHLIGHT_SEEK_2, 'searchlight-seek-2', "Searchlight Seek (2)"),
    map(C.MAP_SEARCHLIGHT_SEEK_3, 'searchlight-seek-3', "Searchlight Seek (3)"),
    map(C.MAP_SEARCHLIGHT_SEEK_4, 'searchlight-seek-4', "Searchlight Seek (4)"),
    map(C.MAP_KRAZY_KONG_KLAMOUR_2, 'krazy-kong-klamour-2', "Krazy Kong Klamour (2)"),
    map(C.MAP_KRAZY_KONG_KLAMOUR_3, 'krazy-kong-klamour-3', "Krazy Kong Klamour (3)"),
    map(C.MAP_KRAZY_KONG_KLAMOUR_4, 'krazy-kong-klamour-4', "Krazy Kong Klamour (4)"),
    map(C.MAP_PERIL_PATH_PANIC_1, 'peril-path-panic-1', "Peril Path Panic (1)"),
    map(C.MAP_PERIL_PATH_PANIC_2, 'peril-path-panic-2', "Peril Path Panic (2)"),
    map(C.MAP_PERIL_PATH_PANIC_3, 'peril-path-panic-3', "Peril Path Panic (3)"),
    map(C.MAP_PERIL_PATH_PANIC_4, 'peril-path-panic-4', "Peril Path Panic (4)"),
    map(C.MAP_BIG_BUG_BASH_2, 'big-bug-bash-2', "Big Bug Bash (2)"),
    map(C.MAP_BIG_BUG_BASH_3, 'big-bug-bash-3', "Big Bug Bash (3)"),
    map(C.MAP_BIG_BUG_BASH_4, 'big-bug-bash-4', "Big Bug Bash (4)"),
    map(C.MAP_INTRO_STORY, 'intro-story', "the opening story"),
    map(C.MAP_FRANTIC_FACTORY_BOSS, 'frantic-factory-boss', "the Frantic Factory boss arena"),
    map(C.MAP_ARENA_AMBUSH, 'arena-ambush', "Arena Ambush"),
    map(C.MAP_MORE_KRITTER_KARNAGE, 'more-kritter-karnage', "More Kritter Karnage"),
    map(C.MAP_FOREST_FRACAS, 'forest-fracas', "Forest Fracas"),
    map(C.MAP_BISH_BASH_BRAWL, 'bish-bash-brawl', "Bish Bash Brawl"),
    map(C.MAP_KAMIKAZE_KREMLINGS, 'kamikaze-kremlings', "Kamikaze Kremlings"),
    map(C.MAP_PLINTH_PANIC, 'plinth-panic', "Plinth Panic"),
    map(C.MAP_PINNACLE_PALAVER, 'pinnacle-palaver', "Pinnacle Palaver"),
    map(C.MAP_SHOCKWAVE_SHOWDOWN, 'shockwave-showdown', "Shockwave Showdown"),
    map(C.MAP_JUNGLE_JAPES_LOBBY, 'jungle-japes-lobby', "the Jungle Japes lobby"),
    map(C.MAP_HIDEOUT_HELM_LOBBY, 'hideout-helm-lobby', "the Hideout Helm lobby"),
    map(C.MAP_ANGRY_AZTEC_LOBBY, 'angry-aztec-lobby', "the Angry Aztec lobby"),
    map(C.MAP_GLOOMY_GALLEON_LOBBY, 'gloomy-galleon-lobby', "the Gloomy Galleon lobby"),
    map(C.MAP_FRANTIC_FACTORY_LOBBY, 'frantic-factory-lobby', "the Frantic Factory lobby"),
    map(C.MAP_TRAINING_GROUNDS, 'training-grounds', "the Training Grounds"),
    map(C.MAP_DIVE_CHALLENGE, 'dive-challenge', "Dive Challenge"),
    map(C.MAP_FUNGI_FOREST_LOBBY, 'fungi-forest-lobby', "the Fungi Forest lobby"),
    map(C.MAP_ORANGE_CHALLENGE, 'orange-challenge', "Orange Challenge"),
    map(C.MAP_BARREL_CHALLENGE, 'barrel-challenge', "Barrel Challenge"),
    map(C.MAP_VINE_CHALLENGE, 'vine-challenge', "Vine Challenge"),
    map(C.MAP_ENGUARDE_BONUS, 'enguarde-bonus', "the Enguarde bonus stage"),
    map(C.MAP_CREEPY_CASTLE_RACE, 'creepy-castle-race', "the Creepy Castle race"),
    map(C.MAP_MONKEY_SMASH_ARENA_2, 'monkey-smash-arena-2', "Monkey Smash Arena (2)"),
    map(C.MAP_RAMBI_BONUS, 'rambi-bonus', "the Rambi bonus stage"),
    map(C.MAP_MONKEY_SMASH_ARENA_3, 'monkey-smash-arena-3', "Monkey Smash Arena (3)"),
    map(C.MAP_CREEPY_CASTLE_LOBBY, 'creepy-castle-lobby', "the Creepy Castle lobby"),
    map(C.MAP_CRYSTAL_CAVES_LOBBY, 'crystal-caves-lobby', "the Crystal Caves lobby"),
    map(C.MAP_CRYSTAL_CAVES_BOSS, 'crystal-caves-boss', "the Crystal Caves boss arena"),
    map(C.MAP_ANGRY_AZTEC_BOSS, 'angry-aztec-boss', "the Angry Aztec boss arena"),
    map(C.MAP_CREEPY_CASTLE_BOSS, 'creepy-castle-boss', "the Creepy Castle boss arena"),
    map(C.MAP_KROOL_FIGHT_DONKEY, 'krool-fight-donkey', "the K. Rool fight (Donkey)"),
    map(C.MAP_KROOL_FIGHT_DIDDY, 'krool-fight-diddy', "the K. Rool fight (Diddy)"),
    map(C.MAP_KROOL_FIGHT_LANKY, 'krool-fight-lanky', "the K. Rool fight (Lanky)"),
    map(C.MAP_KROOL_FIGHT_TINY, 'krool-fight-tiny', "the K. Rool fight (Tiny)"),
    map(C.MAP_KROOL_FIGHT_CHUNKY, 'krool-fight-chunky', "the K. Rool fight (Chunky)"),
    map(C.MAP_KROOL_FIGHT_TINY_SHRUNK, 'krool-fight-tiny-shrunk', "the K. Rool fight (Tiny, shrunk)"),
];

export type WorldKind = 'world' | 'bonus' | 'multiplayer' | 'cutscene' | 'special' | 'shop';

export interface DkWorld {
    /* the value gMapHubWorldIndex holds for its maps */
    index: number;
    slug: string;
    name: string;
    kind: WorldKind;
}

/*
 * gMapHubWorldIndex's values: the eight worlds and Hideout Helm (0-8, the order of gWorldMainMaps),
 * then the bonus stages (9), the multiplayer arenas (10), the cutscene maps (11), the test map and
 * the arcade games (12), and the shops with the main menu (13).
 */
export const WORLDS: readonly DkWorld[] = [
    { index: 0, slug: 'jungle-japes', name: 'Jungle Japes', kind: 'world' },
    { index: 1, slug: 'angry-aztec', name: 'Angry Aztec', kind: 'world' },
    { index: 2, slug: 'frantic-factory', name: 'Frantic Factory', kind: 'world' },
    { index: 3, slug: 'gloomy-galleon', name: 'Gloomy Galleon', kind: 'world' },
    { index: 4, slug: 'fungi-forest', name: 'Fungi Forest', kind: 'world' },
    { index: 5, slug: 'crystal-caves', name: 'Crystal Caves', kind: 'world' },
    { index: 6, slug: 'creepy-castle', name: 'Creepy Castle', kind: 'world' },
    { index: 7, slug: 'dk-isles', name: 'DK Isles', kind: 'world' },
    { index: 8, slug: 'hideout-helm', name: 'Hideout Helm', kind: 'world' },
    { index: 9, slug: 'bonus', name: 'a bonus stage', kind: 'bonus' },
    { index: 10, slug: 'multiplayer', name: 'a multiplayer arena', kind: 'multiplayer' },
    { index: 11, slug: 'cutscene', name: 'a cutscene', kind: 'cutscene' },
    { index: 12, slug: 'special', name: 'a special mode', kind: 'special' },
    { index: 13, slug: 'shop', name: 'a shop', kind: 'shop' },
];

/** the world gMapHubWorldIndex gives; throws past its 14 values, as the read is wrong */
export function getWorld(index: number): DkWorld {
    const found = WORLDS.find(w => w.index === index);
    if (!found) throw new Error(`DK64 world index ${index} is not in gMapHubWorldIndex's range`);
    return found;
}

/** the enum's name for a map, if it has one; throws past the 221 maps, as the read is wrong */
export function findMap(id: number): DkMap | undefined {
    if (!Number.isInteger(id) || id < 0 || id >= MAP_COUNT) throw new Error(`DK64 map ${id} is past gMapLevelSettings`);
    return MAPS.find(m => m.id === id);
}

/** where a map the enum doesn't name sends the phone: somewhere in its world */
export const elsewhereIn = (world: DkWorld): string => `${world.slug}-elsewhere`;

/** every location id the source sends, with its name */
export const PLACES: Readonly<Record<string, string>> = {
    menus: 'the menus',
    ...Object.fromEntries(MAPS.map(m => [m.slug, m.name])),
    ...Object.fromEntries(WORLDS.map(w => [elsewhereIn(w), w.kind === 'world' ? `somewhere in ${w.name}` : w.name])),
};
