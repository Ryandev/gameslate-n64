import { CONSTANTS as C } from './ge-addresses.ts';

/*
 * GoldenEye 007's tables, as the n64decomp/007 decompilation numbers them: the solo missions
 * (LEVEL_SOLO_SEQUENCE, the save's order, paired with their LEVELID by front.c's
 * mission_folder_setup_entries), difficulties (DIFFICULTY) and the items Bond can hold (ITEM_IDS).
 * Names are written here from those identifiers; nothing is copied from the game's text.
 */

/** The 20 solo missions in the save's order (SP_LEVEL_*), each with the stage it loads. */
export const STAGES = [
    { sp: C.SP_LEVEL_DAM, level: C.LEVELID_DAM, id: 'dam', name: 'Dam', part: 'Arkangelsk' },
    { sp: C.SP_LEVEL_FACILITY, level: C.LEVELID_FACILITY, id: 'facility', name: 'Facility', part: 'Arkangelsk' },
    { sp: C.SP_LEVEL_RUNWAY, level: C.LEVELID_RUNWAY, id: 'runway', name: 'Runway', part: 'Arkangelsk' },
    { sp: C.SP_LEVEL_SURFACE1, level: C.LEVELID_SURFACE, id: 'surface-1', name: 'Surface 1', part: 'Severnaya' },
    { sp: C.SP_LEVEL_BUNKER1, level: C.LEVELID_BUNKER1, id: 'bunker-1', name: 'Bunker 1', part: 'Severnaya' },
    { sp: C.SP_LEVEL_SILO, level: C.LEVELID_SILO, id: 'silo', name: 'Silo', part: 'Kirghizstan' },
    { sp: C.SP_LEVEL_FRIGATE, level: C.LEVELID_FRIGATE, id: 'frigate', name: 'Frigate', part: 'Monte Carlo' },
    { sp: C.SP_LEVEL_SURFACE2, level: C.LEVELID_SURFACE2, id: 'surface-2', name: 'Surface 2', part: 'Severnaya' },
    { sp: C.SP_LEVEL_BUNKER2, level: C.LEVELID_BUNKER2, id: 'bunker-2', name: 'Bunker 2', part: 'Severnaya' },
    { sp: C.SP_LEVEL_STATUE, level: C.LEVELID_STATUE, id: 'statue', name: 'Statue', part: 'St. Petersburg' },
    { sp: C.SP_LEVEL_ARCHIVES, level: C.LEVELID_ARCHIVES, id: 'archives', name: 'Archives', part: 'St. Petersburg' },
    { sp: C.SP_LEVEL_STREETS, level: C.LEVELID_STREETS, id: 'streets', name: 'Streets', part: 'St. Petersburg' },
    { sp: C.SP_LEVEL_DEPOT, level: C.LEVELID_DEPOT, id: 'depot', name: 'Depot', part: 'St. Petersburg' },
    { sp: C.SP_LEVEL_TRAIN, level: C.LEVELID_TRAIN, id: 'train', name: 'Train', part: 'St. Petersburg' },
    { sp: C.SP_LEVEL_JUNGLE, level: C.LEVELID_JUNGLE, id: 'jungle', name: 'Jungle', part: 'Cuba' },
    { sp: C.SP_LEVEL_CONTROL, level: C.LEVELID_CONTROL, id: 'control', name: 'Control', part: 'Cuba' },
    { sp: C.SP_LEVEL_CAVERNS, level: C.LEVELID_CAVERNS, id: 'caverns', name: 'Caverns', part: 'Cuba' },
    { sp: C.SP_LEVEL_CRADLE, level: C.LEVELID_CRADLE, id: 'cradle', name: 'Cradle', part: 'Cuba' },
    { sp: C.SP_LEVEL_AZTEC, level: C.LEVELID_AZTEC, id: 'aztec', name: 'Aztec', part: 'Teotihuacan' },
    { sp: C.SP_LEVEL_EGYPT, level: C.LEVELID_EGYPT, id: 'egypt', name: 'Egypt', part: 'el-Saghira' },
] as const;

/** DIFFICULTY, by value. The save keeps a time for the first three only (fileSetDifficultyStageTime). */
export const DIFFICULTIES = [
    { value: C.DIFFICULTY_AGENT, id: 'agent', name: 'Agent' },
    { value: C.DIFFICULTY_SECRET, id: 'secret_agent', name: 'Secret Agent' },
    { value: C.DIFFICULTY_00, id: '00_agent', name: '00 Agent' },
    { value: C.DIFFICULTY_007, id: '007', name: '007' },
] as const;

/** What Bond can hold in his right hand (ITEM_IDS, by value), named from the identifiers. */
export const HELD_ITEMS: ReadonlyArray<{ value: number; id: string; name: string }> = [
    { value: C.ITEM_UNARMED, id: 'unarmed', name: 'Unarmed' },
    { value: C.ITEM_FIST, id: 'fist', name: 'Fists' },
    { value: C.ITEM_KNIFE, id: 'knife', name: 'Hunting Knife' },
    { value: C.ITEM_THROWKNIFE, id: 'throwing_knife', name: 'Throwing Knife' },
    { value: C.ITEM_WPPK, id: 'pp7', name: 'PP7' },
    { value: C.ITEM_WPPKSIL, id: 'pp7_silenced', name: 'PP7 (silenced)' },
    { value: C.ITEM_TT33, id: 'dd44', name: 'DD44 Dostovei' },
    { value: C.ITEM_SKORPION, id: 'klobb', name: 'Klobb' },
    { value: C.ITEM_AK47, id: 'kf7_soviet', name: 'KF7 Soviet' },
    { value: C.ITEM_UZI, id: 'zmg', name: 'ZMG (9mm)' },
    { value: C.ITEM_MP5K, id: 'd5k', name: 'D5K Deutsche' },
    { value: C.ITEM_MP5KSIL, id: 'd5k_silenced', name: 'D5K (silenced)' },
    { value: C.ITEM_SPECTRE, id: 'phantom', name: 'Phantom' },
    { value: C.ITEM_M16, id: 'ar33', name: 'AR33 Assault Rifle' },
    { value: C.ITEM_FNP90, id: 'rcp90', name: 'RC-P90' },
    { value: C.ITEM_SHOTGUN, id: 'shotgun', name: 'Shotgun' },
    { value: C.ITEM_AUTOSHOT, id: 'automatic_shotgun', name: 'Automatic Shotgun' },
    { value: C.ITEM_SNIPERRIFLE, id: 'sniper_rifle', name: 'Sniper Rifle' },
    { value: C.ITEM_RUGER, id: 'cougar_magnum', name: 'Cougar Magnum' },
    { value: C.ITEM_GOLDENGUN, id: 'golden_gun', name: 'Golden Gun' },
    { value: C.ITEM_SILVERWPPK, id: 'silver_pp7', name: 'Silver PP7' },
    { value: C.ITEM_GOLDWPPK, id: 'gold_pp7', name: 'Gold PP7' },
    { value: C.ITEM_LASER, id: 'moonraker_laser', name: 'Moonraker Laser' },
    { value: C.ITEM_WATCHLASER, id: 'watch_laser', name: 'Watch Laser' },
    { value: C.ITEM_GRENADELAUNCH, id: 'grenade_launcher', name: 'Grenade Launcher' },
    { value: C.ITEM_ROCKETLAUNCH, id: 'rocket_launcher', name: 'Rocket Launcher' },
    { value: C.ITEM_GRENADE, id: 'hand_grenade', name: 'Hand Grenade' },
    { value: C.ITEM_TIMEDMINE, id: 'timed_mine', name: 'Timed Mine' },
    { value: C.ITEM_PROXIMITYMINE, id: 'proximity_mine', name: 'Proximity Mine' },
    { value: C.ITEM_REMOTEMINE, id: 'remote_mine', name: 'Remote Mine' },
    { value: C.ITEM_TRIGGER, id: 'detonator', name: 'Detonator' },
    { value: C.ITEM_TASER, id: 'taser', name: 'Taser' },
    { value: C.ITEM_TANKSHELLS, id: 'tank', name: 'Tank' },
    { value: C.ITEM_BOMBCASE, id: 'bomb_case', name: 'Bomb Case' },
    { value: C.ITEM_PLASTIQUE, id: 'plastique', name: 'Plastique' },
    { value: C.ITEM_FLAREPISTOL, id: 'flare_pistol', name: 'Flare Pistol' },
    { value: C.ITEM_PITONGUN, id: 'piton_gun', name: 'Piton Gun' },
    { value: C.ITEM_BUNGEE, id: 'bungee', name: 'Bungee' },
    { value: C.ITEM_DOORDECODER, id: 'door_decoder', name: 'Door Decoder' },
    { value: C.ITEM_BOMBDEFUSER, id: 'bomb_defuser', name: 'Bomb Defuser' },
    { value: C.ITEM_CAMERA, id: 'camera', name: 'Camera' },
];
