import type { CollectibleEntry } from '@gameslate/sdk';
import { AREAS } from './data.js';
import { GAME_FLAGS_SET } from './pin-categories.js';
import { itemPinId, placementLabel } from './pins.js';
import { gameFlagBit, STAR_PIECE, type Pm64ItemHolder } from './placements.js';

/*
 * The Star Pieces the rooms place or drop with a game flag: the flag, the room and where it sits,
 * in the order the extractor reads them (areas in gAreas order, rooms in map order, placed items
 * before tree and bush drops). Ids only, which the data rule allows (ids commit, values don't):
 * map.test.ts checks this copy against the player's ROM (PM64_ROM). The other Star Pieces of the
 * game's 160 are given (README, Limitations), so the game keeps no per-piece record of them.
 */
export const PM64_FLAGGED_STAR_PIECES: ReadonlyArray<readonly [flag: number, room: string, holder: Pm64ItemHolder]> = [
    [86, 'kmr_00', 'panel'],
    [88, 'kmr_03', 'panel'],
    [74, 'kmr_05', 'field'],
    [90, 'kmr_11', 'panel'],
    [82, 'kmr_11', 'tree'],
    [295, 'mac_00', 'panel'],
    [301, 'mac_00', 'field'],
    [302, 'mac_01', 'tree'],
    [297, 'mac_02', 'panel'],
    [298, 'mac_03', 'panel'],
    [300, 'mac_05', 'panel'],
    [404, 'tik_07', 'field'],
    [538, 'hos_00', 'panel'],
    [539, 'hos_01', 'panel'],
    [544, 'hos_01', 'field'],
    [540, 'hos_06', 'panel'],
    [606, 'nok_01', 'panel'],
    [579, 'nok_02', 'field'],
    [580, 'nok_12', 'field'],
    [608, 'nok_13', 'panel'],
    [609, 'nok_14', 'panel'],
    [593, 'nok_15', 'tree'],
    [717, 'iwa_01', 'panel'],
    [687, 'iwa_02', 'field'],
    [688, 'iwa_03', 'field'],
    [756, 'dro_02', 'panel'],
    [796, 'sbk_33', 'panel'],
    [885, 'isk_06', 'field'],
    [933, 'mim_12', 'panel'],
    [961, 'obk_01', 'panel'],
    [964, 'obk_02', 'panel'],
    [972, 'obk_04', 'panel'],
    [976, 'obk_06', 'crate'],
    [980, 'obk_08', 'panel'],
    [1019, 'arn_04', 'field'],
    [1042, 'dgb_03', 'field'],
    [1050, 'dgb_07', 'field'],
    [1190, 'omo_03', 'panel'],
    [1132, 'omo_04', 'field'],
    [1133, 'omo_04', 'field'],
    [1191, 'omo_06', 'panel'],
    [1192, 'omo_08', 'panel'],
    [1174, 'omo_09', 'field'],
    [1193, 'omo_10', 'panel'],
    [1252, 'jan_01', 'tree'],
    [1269, 'jan_02', 'panel'],
    [1229, 'jan_04', 'field'],
    [1282, 'jan_10', 'field'],
    [1270, 'jan_15', 'panel'],
    [1338, 'kzn_09', 'panel'],
    [1339, 'kzn_18', 'panel'],
    [1404, 'flo_03', 'panel'],
    [1381, 'flo_08', 'field'],
    [1387, 'flo_14', 'field'],
    [1388, 'flo_16', 'field'],
    [1406, 'flo_24', 'panel'],
    [1407, 'flo_25', 'panel'],
    [1436, 'sam_01', 'panel'],
    [1445, 'sam_04', 'panel'],
    [1464, 'sam_10', 'field'],
    [1506, 'pra_15', 'field'],
    [1510, 'pra_21', 'panel'],
    [1512, 'pra_22', 'panel'],
];

/** The area a room belongs to, by the code its name starts with (mac_01 is Toad Town's). */
export function getAreaOfRoom(room: string): { id: string; name: string } {
    const code = room.split('_')[0];
    const area = AREAS.find(a => a.code === code);
    if (!area) throw new Error(`no Paper Mario area for room ${room}`);
    return area;
}

/** The Star Pieces checklist: one entry per flagged Star Piece, collected by its game flag, linked to its map pin. */
export function starPieceCollectibles(): CollectibleEntry[] {
    const sameSpot = (room: string, holder: Pm64ItemHolder) => PM64_FLAGGED_STAR_PIECES.filter(([, r, h]) => r === room && h === holder);
    return PM64_FLAGGED_STAR_PIECES.map(([flag, room, holder]) => {
        const area = getAreaOfRoom(room);
        const twins = sameSpot(room, holder);
        const nth = twins.length > 1 ? ` (${twins.findIndex(([f]) => f === flag) + 1} of ${twins.length})` : '';
        const bit = gameFlagBit(flag);
        return {
            id: `star_piece_gf${flag}`,
            name: `${room}: ${placementLabel(STAR_PIECE, holder)}${nth}`,
            locationId: area.id,
            locationName: area.name,
            collectedBy: { bit: { set: GAME_FLAGS_SET, index: bit.index, mask: bit.mask } },
            pinId: itemPinId(STAR_PIECE, flag),
        };
    });
}
