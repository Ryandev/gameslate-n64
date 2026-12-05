/*
 * Duel map names by location id (overlay duel01…duel06, duel10; board file 0x241…0x247).
 * PartyPlanner64's packages/lib/adapter/boardinfo.MP3.ts gives Gate Guy scene 0x5b, which is
 * duel01 in the decomp's include/ovl_table.h (as its Chilly Waters, 0x48, is w01), and board
 * files 577…582 (0x241…0x246) for Gate Guy, Arrowhead, Pipesqueak, Blowhard, Mr. Mover and
 * Backtrack. Neither names duel10's file 0x247 (PartyPlanner64 calls it "mystery"), so it has
 * a neutral label.
 */
export const DUEL_MAP_NAMES = {
    'duel-map-1': 'Gate Guy',
    'duel-map-2': 'Arrowhead',
    'duel-map-3': 'Pipesqueak',
    'duel-map-4': 'Blowhard',
    'duel-map-5': 'Mr. Mover',
    'duel-map-6': 'Backtrack',
    'duel-map-10': 'Extra Duel map',
};

const BY_ID: ReadonlyMap<string, string> = new Map(Object.entries(DUEL_MAP_NAMES));

/** a Duel map's name from its location id */
export const findDuelMapName = (id: string): string | undefined => BY_ID.get(id);
