import { CONSTANTS as C } from './addresses.ts';

/*
 * Conker's Bad Fur Day's levels, by the decomp's `enum LevelId` (include/conker/game.h: Rare's own
 * names, from the October 2000 debugger's level table), named here as a player would say them.
 * `kind` sorts them: the story's play areas, the multiplayer maps (WMP_), the front end, the
 * cutscene levels, and the cut and test levels (a leading `__`, and ANIMTEST) the game never loads.
 */

export type LevelKind = 'play' | 'multiplayer' | 'frontend' | 'cutscene' | 'test';

export interface ConkerLevel {
    id: number;
    slug: string;
    name: string;
    kind: LevelKind;
}

const level = (id: number, slug: string, name: string, kind: LevelKind = 'play'): ConkerLevel => ({ id, slug, name, kind });

export const LEVELS: readonly ConkerLevel[] = [
    level(C.LEVEL_W1_BULL_PADDOCK, 'bull-paddock', 'the bull paddock'),
    level(C.LEVEL_W1_BARN_INSIDE, 'barn-inside', 'inside the barn'),
    level(C.LEVEL_W1_BRONTO_CAVERN, 'bronto-cavern', 'the bronto cavern'),
    level(C.LEVEL__W2_MOLEHOLE, 'molehole', 'the molehole (cut)', 'test'),
    level(C.LEVEL_W2_OUTSIDE_MOLEHOLE, 'outside-molehole', 'outside the molehole'),
    level(C.LEVEL_INTRO_CUTSCENE, 'intro-cutscene', 'the intro', 'cutscene'),
    level(C.LEVEL_THE_WINDMILL, 'the-windmill', 'the windmill'),
    level(C.LEVEL_W1_DOG_FISH, 'dog-fish', 'the dog fish'),
    level(C.LEVEL_ANIMTEST, 'animtest', 'an animation test level', 'test'),
    level(C.LEVEL__HITS_TEST, 'hits-test', 'a hits test level', 'test'),
    level(C.LEVEL_W2_BOILERROOM, 'boiler-room', 'the boiler room'),
    level(C.LEVEL_W1_COG_LAND, 'cog-land', 'cog land'),
    level(C.LEVEL_W1_BARN_OUTSIDE, 'barn-outside', 'outside the barn'),
    level(C.LEVEL__W2_WARZONE, 'warzone', 'the war zone (cut)', 'test'),
    level(C.LEVEL_W2_TANK_FACTORY, 'tank-factory', 'the tank factory'),
    level(C.LEVEL__W2_MISSILE_SILO, 'missile-silo', 'the missile silo (cut)', 'test'),
    level(C.LEVEL_W1_BARN_ARENA, 'barn-arena', 'the barn arena'),
    level(C.LEVEL__W1_DOG_FISH_NURSERY, 'dog-fish-nursery-cut', 'the dog fish nursery (cut)', 'test'),
    level(C.LEVEL_W1_INSIDE_SAFE, 'inside-safe', 'inside the safe'),
    level(C.LEVEL_W2_HARBOUR, 'harbour', 'the harbour'),
    level(C.LEVEL_W1_DINO_ARENA, 'dino-arena', 'the dino arena'),
    level(C.LEVEL__W3_ED_TEST, 'ed-test', "Ed's test level", 'test'),
    level(C.LEVEL__MARK_TEST, 'mark-test', "Mark's test level", 'test'),
    level(C.LEVEL_W1_DOG_FISH_NURSERY_PART1, 'dog-fish-nursery', 'the dog fish nursery'),
    level(C.LEVEL_W5_THRONE_ROOM, 'throne-room', 'the throne room'),
    level(C.LEVEL_W1_VOLCANO_INSIDE, 'volcano-inside', 'inside the volcano'),
    level(C.LEVEL_WMP_HEIST, 'mp-heist', 'Heist (multiplayer)', 'multiplayer'),
    level(C.LEVEL_W2_LIFTTUNNEL, 'lift-tunnel', 'the lift tunnel'),
    level(C.LEVEL_W2_CANYON, 'canyon', 'the canyon'),
    level(C.LEVEL_FRONTEND, 'frontend', 'the front end', 'frontend'),
    level(C.LEVEL_W2_FLAMETUNNEL, 'flame-tunnel', 'the flame tunnel'),
    level(C.LEVEL__PRESENT_CUTSCENE, 'present-cutscene', 'a cut present cutscene', 'test'),
    level(C.LEVEL_FRONTEND_CUTSCENE, 'frontend-cutscene', 'the front end cutscene', 'cutscene'),
    level(C.LEVEL_WFRONTEND_TABLE, 'frontend-table', 'the front end table', 'frontend'),
    level(C.LEVEL_WFRONTEND_HELL, 'frontend-hell', 'the front end (hell)', 'frontend'),
    level(C.LEVEL_W2_WARBOSS, 'war-boss', 'the war boss'),
    level(C.LEVEL_WMP_TANK, 'mp-tank', 'Tank (multiplayer)', 'multiplayer'),
    level(C.LEVEL_GENERIC_CUTSCENES, 'cutscenes', 'a cutscene', 'cutscene'),
    level(C.LEVEL_W2_MACHINEGUNNEST, 'machine-gun-nest', 'the machine gun nest'),
    level(C.LEVEL_W1_BEE_CAVERN, 'bee-cavern', 'the bee cavern'),
    level(C.LEVEL_W2_TANKTUNNEL, 'tank-tunnel', 'the tank tunnel'),
    level(C.LEVEL_W1_TRAINING, 'training', 'the training area'),
    level(C.LEVEL_WMP_ARENA, 'mp-arena', 'Arena (multiplayer)', 'multiplayer'),
    level(C.LEVEL_WMP_BEACH, 'mp-beach', 'Beach (multiplayer)', 'multiplayer'),
    level(C.LEVEL_W1_POO_CABIN, 'poo-cabin', 'the poo cabin'),
    level(C.LEVEL_WMP_MAIN_WAR, 'mp-total-war', 'Total War (multiplayer)', 'multiplayer'),
    level(C.LEVEL_W1_TRAINING_CAVE, 'training-cave', 'the training cave'),
    level(C.LEVEL_W2_LAB, 'lab', 'the lab'),
    level(C.LEVEL_WMP_BEACH_WAR, 'mp-beach-war', 'Beach war (multiplayer)', 'multiplayer'),
    level(C.LEVEL_W1_ROCK_SOLID, 'rock-solid', 'Rock Solid'),
    level(C.LEVEL_W1_VOLCANO_RACE, 'volcano-race', 'the volcano race'),
    level(C.LEVEL_WMP_VOLCANO_RACE, 'mp-race', 'Race (multiplayer)', 'multiplayer'),
    level(C.LEVEL_WMP_TUNNELS, 'mp-tunnels', 'Tunnels (multiplayer)', 'multiplayer'),
    level(C.LEVEL_W1_POO_BOSS, 'poo-boss', 'the poo boss'),
    level(C.LEVEL_W5_BANK, 'bank', 'the bank'),
    level(C.LEVEL_W1_U_BEND, 'u-bend', 'the U-bend'),
    level(C.LEVEL_W5_BLADE_BOARDROOM, 'blade-boardroom', 'the blade boardroom'),
    level(C.LEVEL_W5_BANK_ENTRANCE, 'bank-entrance', 'the bank entrance'),
    level(C.LEVEL_W5_BANK_END, 'bank-end', "the bank's end"),
    level(C.LEVEL_W1_WINDMILL_EXPLODED, 'windmill-exploded', 'the exploded windmill'),
    level(C.LEVEL_W3_HAUNTED_HOUSE, 'haunted-house', 'the haunted house'),
    level(C.LEVEL_W3_HAUNTED_OUTHOUSE, 'haunted-outhouse', 'the haunted outhouse'),
    level(C.LEVEL__WMP_HAUNTED_HOUSE, 'mp-haunted-house', 'a cut multiplayer haunted house', 'test'),
    level(C.LEVEL_WMP_RAPTOR, 'mp-raptor', 'Raptor (multiplayer)', 'multiplayer'),
    level(C.LEVEL_W5_END_ARENA, 'end-arena', 'the end arena'),
    level(C.LEVEL_W3_HORROR_INTRO, 'horror-intro', 'the horror intro'),
    level(C.LEVEL_W1_BRONTO_THROAT, 'bronto-throat', "the bronto's throat"),
    level(C.LEVEL_W1_RAPTOR_NEST, 'raptor-nest', 'the raptor nest'),
    level(C.LEVEL_W1_RAPTOR_NEST_FLOODED, 'raptor-nest-flooded', 'the flooded raptor nest'),
];

/** every location id the source sends, with its name */
export const PLACES: Readonly<Record<string, string>> = {
    menus: 'the menus',
    cutscene: 'a cutscene',
    ...Object.fromEntries(LEVELS.filter(l => l.kind !== 'frontend' && l.kind !== 'cutscene').map(l => [l.slug, l.name])),
};

/** the level the game holds; throws on an id past the enum, as the read is wrong */
export function getLevel(id: number): ConkerLevel {
    const found = LEVELS.find(l => l.id === id);
    if (!found) throw new Error(`Conker level ${id} is not in enum LevelId`);
    return found;
}
