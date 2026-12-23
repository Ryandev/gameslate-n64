import { CONSTANTS as C } from './addresses.ts';

/*
 * Diddy Kong Racing's places, by map id (the level header table's index: gMapId, and the index
 * into Settings.courseFlagsPtr). Each id is the decomp's ASSET_LEVEL_* enum value (asset_enums.h,
 * through `gameslate-plugin addresses`); nothing here is read from the ROM. Each place's world is
 * the one the game's hubs put it in, as the decomp's extracted level headers record it (the
 * bosses Bluey in Snowflake Mountain and Bubbler in Sherbet Island included). Names are the
 * tracks' own titles.
 */

export type DkrWorld = 'central' | 'dino' | 'sherbet' | 'snowflake' | 'dragon' | 'future';

/** World ids (enums.h World) by slug: the index into Settings.balloonsPtr and the key, boss and trophy bits. */
export const WORLD_IDS: Readonly<Record<DkrWorld, number>> = {
    central: C.WORLD_CENTRAL_AREA,
    dino: C.WORLD_DINO_DOMAIN,
    sherbet: C.WORLD_SHERBET_ISLAND,
    snowflake: C.WORLD_SNOWFLAKE_MOUNTAIN,
    dragon: C.WORLD_DRAGON_FOREST,
    future: C.WORLD_FUTURE_FUN_LAND,
};

export const WORLD_NAMES: Readonly<Record<DkrWorld, string>> = {
    central: 'Central Area',
    dino: 'Dino Domain',
    sherbet: 'Sherbet Island',
    snowflake: 'Snowflake Mountain',
    dragon: 'Dragon Forest',
    future: 'Future Fun Land',
};

/** The four worlds with a key, a trophy and two boss races, in the game's order. */
export const DOOR_WORLDS: readonly DkrWorld[] = ['dino', 'sherbet', 'snowflake', 'dragon'];

/** The five worlds with a trophy race (Settings.trophies, structs.h): every world but Central Area. */
export const TROPHY_WORLDS: readonly DkrWorld[] = [...DOOR_WORLDS, 'future'];

/**
 * - race: a track, with a balloon for winning and one for its silver coins;
 * - arena: a world's key challenge (eggs, battle or bananas);
 * - boss / rematch: a world's boss race, first and second time;
 * - hub: a world to drive around;
 * - scene: a cutscene or the menus' backdrop.
 */
export type DkrPlaceKind = 'race' | 'arena' | 'boss' | 'rematch' | 'hub' | 'scene';

export interface DkrPlace {
    mapId: number;
    slug: string;
    name: string;
    kind: DkrPlaceKind;
    world?: DkrWorld;
}

const place = (mapId: number, slug: string, name: string, kind: DkrPlaceKind, world?: DkrWorld): DkrPlace => ({
    mapId,
    slug,
    name,
    kind,
    ...(world ? { world } : {}),
});

const scene = (mapId: number, slug: string, name: string) => place(mapId, slug, name, 'scene');

export const DKR_PLACES: readonly DkrPlace[] = [
    place(C.ASSET_LEVEL_CENTRALAREAHUB, 'central-area', 'Central Area', 'hub', 'central'),
    place(C.ASSET_LEVEL_WIZPIG1, 'wizpig-1', 'Wizpig', 'boss', 'central'),
    place(C.ASSET_LEVEL_DINODOMAINHUB, 'dino-domain', 'Dino Domain', 'hub', 'dino'),
    place(C.ASSET_LEVEL_ANCIENTLAKE, 'ancient-lake', 'Ancient Lake', 'race', 'dino'),
    place(C.ASSET_LEVEL_FOSSILCANYON, 'fossil-canyon', 'Fossil Canyon', 'race', 'dino'),
    place(C.ASSET_LEVEL_JUNGLEFALLS, 'jungle-falls', 'Jungle Falls', 'race', 'dino'),
    place(C.ASSET_LEVEL_HOTTOPVOLCANO, 'hot-top-volcano', 'Hot Top Volcano', 'race', 'dino'),
    place(C.ASSET_LEVEL_FIREMOUNTAIN, 'fire-mountain', 'Fire Mountain', 'arena', 'dino'),
    place(C.ASSET_LEVEL_TRICKYTOPS1, 'tricky-1', 'Tricky', 'boss', 'dino'),
    place(C.ASSET_LEVEL_TRICKYTOPS2, 'tricky-2', 'Tricky (rematch)', 'rematch', 'dino'),
    place(C.ASSET_LEVEL_SHERBETISLANDHUB, 'sherbet-island', 'Sherbet Island', 'hub', 'sherbet'),
    place(C.ASSET_LEVEL_WHALEBAY, 'whale-bay', 'Whale Bay', 'race', 'sherbet'),
    place(C.ASSET_LEVEL_CRESCENTISLAND, 'crescent-island', 'Crescent Island', 'race', 'sherbet'),
    place(C.ASSET_LEVEL_PIRATELAGOON, 'pirate-lagoon', 'Pirate Lagoon', 'race', 'sherbet'),
    place(C.ASSET_LEVEL_TREASURECAVES, 'treasure-caves', 'Treasure Caves', 'race', 'sherbet'),
    place(C.ASSET_LEVEL_DARKWATERBEACH, 'darkwater-beach', 'Darkwater Beach', 'arena', 'sherbet'),
    place(C.ASSET_LEVEL_BUBBLER1, 'bubbler-1', 'Bubbler', 'boss', 'sherbet'),
    place(C.ASSET_LEVEL_BUBBLER2, 'bubbler-2', 'Bubbler (rematch)', 'rematch', 'sherbet'),
    place(C.ASSET_LEVEL_SNOWFLAKEMOUNTAINHUB, 'snowflake-mountain', 'Snowflake Mountain', 'hub', 'snowflake'),
    place(C.ASSET_LEVEL_EVERFROSTPEAK, 'everfrost-peak', 'Everfrost Peak', 'race', 'snowflake'),
    place(C.ASSET_LEVEL_WALRUSCOVE, 'walrus-cove', 'Walrus Cove', 'race', 'snowflake'),
    place(C.ASSET_LEVEL_SNOWBALLVALLEY, 'snowball-valley', 'Snowball Valley', 'race', 'snowflake'),
    place(C.ASSET_LEVEL_FROSTYVILLAGE, 'frosty-village', 'Frosty Village', 'race', 'snowflake'),
    place(C.ASSET_LEVEL_ICICLEPYRAMID, 'icicle-pyramid', 'Icicle Pyramid', 'arena', 'snowflake'),
    place(C.ASSET_LEVEL_BLUEY1, 'bluey-1', 'Bluey', 'boss', 'snowflake'),
    place(C.ASSET_LEVEL_BLUEY2, 'bluey-2', 'Bluey (rematch)', 'rematch', 'snowflake'),
    place(C.ASSET_LEVEL_DRAGONFORESTHUB, 'dragon-forest', 'Dragon Forest', 'hub', 'dragon'),
    place(C.ASSET_LEVEL_BOULDERCANYON, 'boulder-canyon', 'Boulder Canyon', 'race', 'dragon'),
    place(C.ASSET_LEVEL_GREENWOODVILLAGE, 'greenwood-village', 'Greenwood Village', 'race', 'dragon'),
    place(C.ASSET_LEVEL_WINDMILLPLAINS, 'windmill-plains', 'Windmill Plains', 'race', 'dragon'),
    place(C.ASSET_LEVEL_HAUNTEDWOODS, 'haunted-woods', 'Haunted Woods', 'race', 'dragon'),
    place(C.ASSET_LEVEL_SMOKEYCASTLE, 'smokey-castle', 'Smokey Castle', 'arena', 'dragon'),
    place(C.ASSET_LEVEL_SMOKEY1, 'smokey-1', 'Smokey', 'boss', 'dragon'),
    place(C.ASSET_LEVEL_SMOKEY2, 'smokey-2', 'Smokey (rematch)', 'rematch', 'dragon'),
    place(C.ASSET_LEVEL_FUTUREFUNLANDHUB, 'future-fun-land', 'Future Fun Land', 'hub', 'future'),
    place(C.ASSET_LEVEL_SPACEDUSTALLEY, 'spacedust-alley', 'Spacedust Alley', 'race', 'future'),
    place(C.ASSET_LEVEL_DARKMOONCAVERNS, 'darkmoon-caverns', 'Darkmoon Caverns', 'race', 'future'),
    place(C.ASSET_LEVEL_SPACEPORTALPHA, 'spaceport-alpha', 'Spaceport Alpha', 'race', 'future'),
    place(C.ASSET_LEVEL_STARCITY, 'star-city', 'Star City', 'race', 'future'),
    place(C.ASSET_LEVEL_WIZPIG2, 'wizpig-2', 'Wizpig (final race)', 'boss', 'future'),
    /* the unused track left in the ROM: no world, no balloon */
    place(C.ASSET_LEVEL_HORSESHOEGULCH, 'horseshoe-gulch', 'Horseshoe Gulch', 'race'),
    scene(C.ASSET_LEVEL_FRONTEND, 'scene-front-end', 'Menus backdrop'),
    scene(C.ASSET_LEVEL_CHARACTERSELECT, 'scene-character-select', 'Character select'),
    scene(C.ASSET_LEVEL_TITLESCREENSEQUENCE, 'scene-title', 'Title screen'),
    scene(C.ASSET_LEVEL_OPTIONSBACKGROUND, 'scene-options', 'Options backdrop'),
    scene(C.ASSET_LEVEL_TROPHYRACE, 'scene-trophy-race', 'Trophy race results'),
    scene(C.ASSET_LEVEL_OPENINGSEQUENCE, 'scene-opening', 'Opening'),
    scene(C.ASSET_LEVEL_WIZPIGMOUTHSEQUENCE, 'scene-wizpig-mouth', "Wizpig's mouth"),
    scene(C.ASSET_LEVEL_WIZPIGAMULETSEQUENCE, 'scene-wizpig-amulet', 'Wizpig amulet'),
    scene(C.ASSET_LEVEL_TTAMULETSEQUENCE, 'scene-tt-amulet', 'T.T. amulet'),
    scene(C.ASSET_LEVEL_ROCKETSEQUENCE, 'scene-rocket', 'Rocket'),
    scene(C.ASSET_LEVEL_DINODOMAINTROPHYANIM, 'scene-dino-trophy', 'Dino Domain trophy'),
    scene(C.ASSET_LEVEL_SNOWFLAKEMOUNTAINTROPHYANIM, 'scene-snowflake-trophy', 'Snowflake Mountain trophy'),
    scene(C.ASSET_LEVEL_SHERBETISLANDTROPHYANIM, 'scene-sherbet-trophy', 'Sherbet Island trophy'),
    scene(C.ASSET_LEVEL_DRAGONFORESTTROPHYANIM, 'scene-dragon-trophy', 'Dragon Forest trophy'),
    scene(C.ASSET_LEVEL_FUTUREFUNLANDTROPHYANIM, 'scene-future-trophy', 'Future Fun Land trophy'),
    scene(C.ASSET_LEVEL_PARTYSEQUENCE, 'scene-party', 'Party'),
    scene(C.ASSET_LEVEL_TRICKTOPSANIM, 'scene-tricky', 'Tricky appears'),
    scene(C.ASSET_LEVEL_SMOKEYANIM, 'scene-smokey', 'Smokey appears'),
    scene(C.ASSET_LEVEL_BLUEYANIM, 'scene-bluey', 'Bluey appears'),
    scene(C.ASSET_LEVEL_WIZPIG1ANIM, 'scene-wizpig-1', 'Wizpig appears'),
    scene(C.ASSET_LEVEL_BUBBLERANIM, 'scene-bubbler', 'Bubbler appears'),
    scene(C.ASSET_LEVEL_WIZPIG2ANIM, 'scene-wizpig-2', 'Wizpig returns'),
    scene(C.ASSET_LEVEL_LASTBIT, 'scene-ending', 'Ending'),
    scene(C.ASSET_LEVEL_LASTBITB, 'scene-ending-b', 'Ending (alternate)'),
];

export const placeByMapId = (mapId: number) => DKR_PLACES.find(p => p.mapId === mapId);

/** The 20 tracks that each give a balloon for a win and one for their silver coins. */
export const DKR_RACES = DKR_PLACES.filter(p => p.kind === 'race' && p.world !== undefined);

/** The four arenas, one a door world: each gives a piece of the T.T. amulet. */
export const DKR_ARENAS = DKR_PLACES.flatMap(p => (p.kind === 'arena' && p.world !== undefined ? [{ ...p, world: p.world }] : []));

/** Who each world's boss races are against. */
export const BOSSES: Readonly<Record<DkrWorld, string>> = {
    central: 'Wizpig',
    dino: 'Tricky',
    sherbet: 'Bubbler',
    snowflake: 'Bluey',
    dragon: 'Smokey',
    future: 'Wizpig',
};
