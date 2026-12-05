/*! Derived from Unstripped/decomp_dk64 (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import { CONSTANTS as C } from './addresses.ts';

/*
 * Donkey Kong 64's maps, each a place of its own: the 216 the game can load of the 221 in
 * gMapLevelSettings (src/global/3C10_map_transition.c in the decomp). The 126 the decomp's
 * `enum MapId` (include/actor.h) names are written as a player would say them; the minigame maps
 * keep the enum's numbering. The other 90 are slugged by id.
 */

export const MAP_COUNT = 221;

export interface DkMap {
    id: number;
    slug: string;
    name: string;
}

const map = (id: number, slug: string, name: string): DkMap => ({ id, slug, name });

const ENUM_MAPS: readonly DkMap[] = [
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

const hexId = (id: number) => `0x${id.toString(16).toUpperCase().padStart(2, '0')}`;
/* slugged by id alone, so a slug never changes when a name improves */
const described = (id: number, name: string): DkMap => map(id, `map-${id.toString(16).padStart(2, '0')}`, name);
/* a map no two sources agree on: its id, until a live run names it */
const undescribed = (id: number): DkMap => described(id, `map ${hexId(id)}`);

/*
 * The maps the enum doesn't name. A map is described where two sources agree: the decomp's code
 * or tables, its emulator survey's note on a screenshot of each map (tools/emu/maps.tsv, "survey"
 * below), a live run, and the room's name as players know it. The survey's notes alone aren't
 * enough: they often name the wrong world (they call Frantic Factory's main map a Creepy Castle
 * tower). The game's map → world table (gMapHubWorldIndex) is the game's own data, not the
 * decomp's, so it is read live and never copied here.
 */
const OTHER_MAPS: readonly DkMap[] = [
    /* the map gCurrentMap holds before boot; the arcade and Jetpac borrow its file */
    described(0x00, 'the test map'),
    /* the bonus maps bonusControllerUpdate starts with their own sound, 0_controller.c */
    described(0x03, 'a Hideout Helm bonus barrel (map 0x03)'),
    undescribed(0x04),
    /* drawn with the Stealthy Snoop and Mad Maze Maul mazes' background, 109660_background.c */
    described(0x0B, 'a Stealthy Snoop maze (map 0x0B)'),
    undescribed(0x0C),
    undescribed(0x0D),
    undescribed(0x10),
    /* survey */
    described(0x13, 'a Five Door Temple room (map 0x13)'),
    /* survey: the temple's cage room */
    described(0x14, 'the Llama Temple'),
    /* survey */
    described(0x15, 'a Five Door Temple room (map 0x15)'),
    /* survey */
    described(0x16, 'a Five Door Temple room (map 0x16)'),
    /* survey */
    described(0x17, 'a Five Door Temple room (map 0x17)'),
    /* survey */
    described(0x18, 'a Five Door Temple room (map 0x18)'),
    /* survey */
    described(0x1D, 'the Frantic Factory power shed'),
    /* survey; sways the camera, 8F4B0.c */
    described(0x1F, 'a Gloomy Galleon ship (map 0x1F)'),
    undescribed(0x21),
    /* the bonus maps bonusControllerUpdate starts with their own sound, 0_controller.c */
    described(0x23, 'a Hideout Helm bonus barrel (map 0x23)'),
    undescribed(0x24),
    undescribed(0x25),
    /* survey */
    described(0x29, 'a Barrel Blast course (map 0x29)'),
    undescribed(0x2B),
    undescribed(0x2C),
    undescribed(0x2D),
    undescribed(0x2E),
    undescribed(0x2F),
    /* survey */
    described(0x31, 'the Gloomy Galleon lighthouse'),
    /* the bonus maps bonusControllerUpdate starts with their own sound, 0_controller.c */
    described(0x32, 'a Hideout Helm bonus barrel (map 0x32)'),
    /* survey: a hull; sways the camera like the ship, 8F4B0.c */
    described(0x33, 'the Gloomy Galleon mechanical fish'),
    undescribed(0x34),
    /* survey */
    described(0x36, 'the Gloomy Galleon Barrel Blast course'),
    undescribed(0x38),
    undescribed(0x39),
    undescribed(0x3A),
    undescribed(0x3B),
    undescribed(0x3C),
    undescribed(0x3D),
    undescribed(0x3E),
    /* survey */
    described(0x3F, 'a room in the giant mushroom (map 0x3F)'),
    undescribed(0x40),
    /* survey */
    described(0x46, 'a room in the giant mushroom (map 0x46)'),
    /* survey */
    described(0x47, 'a room in the giant mushroom (map 0x47)'),
    undescribed(0x51),
    /* survey */
    described(0x54, 'an igloo room in Crystal Caves (map 0x54)'),
    /* survey */
    described(0x55, 'an igloo room in Crystal Caves (map 0x55)'),
    /* survey */
    described(0x56, 'an igloo room in Crystal Caves (map 0x56)'),
    undescribed(0x58),
    /* survey */
    described(0x59, 'a cabin room in Crystal Caves (map 0x59)'),
    /* survey */
    described(0x5A, 'a cabin room in Crystal Caves (map 0x5A)'),
    /* survey */
    described(0x5B, 'a cabin room in Crystal Caves (map 0x5B)'),
    /* survey */
    described(0x5C, 'a cabin room in Crystal Caves (map 0x5C)'),
    /* survey */
    described(0x5D, 'a cabin room in Crystal Caves (map 0x5D)'),
    /* survey */
    described(0x5E, 'a cabin room in Crystal Caves (map 0x5E)'),
    /* survey */
    described(0x5F, 'an igloo room in Crystal Caves (map 0x5F)'),
    /* survey */
    described(0x61, "K. Lumsy's prison"),
    undescribed(0x62),
    /* survey */
    described(0x64, 'an igloo room in Crystal Caves (map 0x64)'),
    undescribed(0x69),
    undescribed(0x6C),
    undescribed(0x6E),
    /* where the Creepy Castle minecart returns, gMapExitDestinations */
    described(0x70, 'a crypt in Creepy Castle (map 0x70)'),
    /* where the Creepy Castle race returns, gMapExitDestinations */
    described(0x71, 'the Creepy Castle museum'),
    undescribed(0x72),
    undescribed(0x97),
    /* played by a new game, live (README) */
    described(0x98, 'an intro story scene (map 0x98)'),
    undescribed(0xA3),
    undescribed(0xA4),
    /* the bonus maps bonusControllerUpdate starts with their own sound, 0_controller.c */
    described(0xA5, 'a Hideout Helm bonus barrel (map 0xA5)'),
    undescribed(0xA6),
    undescribed(0xA7),
    undescribed(0xA8),
    /* where a new game puts DK, live (README) */
    described(0xAB, "DK's treehouse"),
    /* played by a new game, live (README) */
    described(0xAC, 'an intro story scene (map 0xAC)'),
    undescribed(0xB3),
    undescribed(0xB7),
    undescribed(0xBA),
    undescribed(0xBB),
    /* scrolls the Gloomy Galleon course's texture, 41090_env_texture.c */
    described(0xBC, 'a Barrel Blast course (map 0xBC)'),
    undescribed(0xBD),
    undescribed(0xC3),
    undescribed(0xC6),
    undescribed(0xC8),
    /* the bonus maps bonusControllerUpdate starts with their own sound, 0_controller.c */
    described(0xC9, 'a Hideout Helm bonus barrel (map 0xC9)'),
    /* the bonus maps bonusControllerUpdate starts with their own sound, 0_controller.c */
    described(0xCA, 'a Hideout Helm bonus barrel (map 0xCA)'),
    undescribed(0xD0),
    /* the bonus maps bonusControllerUpdate starts with their own sound, 0_controller.c */
    described(0xD1, 'a Hideout Helm bonus barrel (map 0xD1)'),
    /* the bonus maps bonusControllerUpdate starts with their own sound, 0_controller.c */
    described(0xD2, 'a Hideout Helm bonus barrel (map 0xD2)'),
    /* the bonus maps bonusControllerUpdate starts with their own sound, 0_controller.c */
    described(0xD3, 'a Hideout Helm bonus barrel (map 0xD3)'),
    /* the bonus maps bonusControllerUpdate starts with their own sound, 0_controller.c */
    described(0xD4, 'a Hideout Helm bonus barrel (map 0xD4)'),
    undescribed(0xD5),
    undescribed(0xD7),
];

/** every map, by id */
export const MAPS: readonly DkMap[] = [...ENUM_MAPS, ...OTHER_MAPS].sort((a, b) => a.id - b.id);

/*
 * gMapLevelSettings has 221 maps, but the last five (0xD8-0xDC) aren't maps the game can load:
 * the decomp's emulator survey finds the game crashes on them (tools/emu/README.md).
 */
export const LOADABLE_MAP_COUNT = 0xd8;

/** a map by id; throws past the maps the game can load, as the read is wrong */
export function getMap(id: number): DkMap {
    /* MAPS holds every id from 0, in order (source.test.ts) */
    const found = MAPS[id];
    if (!found) throw new Error(`DK64 map ${id} is not one the game loads (0 to ${LOADABLE_MAP_COUNT - 1})`);
    return found;
}

/* the map gCurrentMap holds until boot loads the first: no play reaches it, so no state is sent */
export const TEST_MAP = 0;

/** every location id the source sends, with its name */
export const PLACES: Readonly<Record<string, string>> = {
    menus: 'the menus',
    ...Object.fromEntries(MAPS.filter(m => m.id !== TEST_MAP).map(m => [m.slug, m.name])),
};
