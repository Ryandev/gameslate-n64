import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { PLAYABLE_AREAS, readAreaRooms, readAssetOffsets } from './hit.js';
import { areaToLocation } from './map.js';
import { buildMenuIcons } from './menu-icons.js';
import { peekBuildId, readRom, type Rom } from '../rom.js';

/*
 * Paper Mario's maps, extracted from the player's US ROM (NMQE.0) on their PC: one location per
 * playable area in gAreas (25 areas across Toad Town, Goomba Region, Peach's Castle, Koopa Bros.
 * Fortress, Dry Dry Ruins, Boo's Mansion, Shy Guy's Toy Box, Crystal Palace, Bowser's Castle, …),
 * with a collision-mesh floorplan layer per room (`gGameStatus.mapID`).
 */

export const PM64_US = 'NMQE.0';
const PM64_CODE = /^NMQ.\./;
/* the game's own menu and HUD icons as the app's (menu-icons.ts) */
export const MENU_ICON_ASSET = 'menu-icons';

/** One extractor per run: caches the ROM and asset table across all 25 playable areas. */
export function pm64Extractor(): AssetExtractor {
    let cached: { file: InputFile; rom: Rom; assets: ReadonlyMap<string, number> } | null = null;
    const romOf = (inputs: readonly InputFile[]) => {
        const file = inputs.find(f => peekBuildId(f) === PM64_US);
        if (!file) throw new Error('no Paper Mario (US) ROM in the chosen files');
        if (cached?.file !== file) {
            const rom = readRom(file);
            cached = { file, rom, assets: readAssetOffsets(rom) };
        }
        return cached;
    };
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === PM64_US)) {
                return {
                    assets: [
                        ...PLAYABLE_AREAS.map(a => ({ id: a.id, label: `${a.name} maps` })),
                        { id: MENU_ICON_ASSET, label: 'Icons (the menus\' heart, coin, stars, gear, items and badges)' },
                    ],
                    notes: [],
                };
            }
            const other = ids.find(f => f.id && PM64_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is Paper Mario ${other.id}; maps are built from the US ROM (NMQE.0) only.`
                        : 'No Paper Mario ROM found: choose your US dump (.z64, .v64 or .n64).',
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            if (id === MENU_ICON_ASSET) return buildMenuIcons(romOf(inputs).rom);
            const area = PLAYABLE_AREAS.find(a => a.id === id);
            if (!area) throw new Error(`no Paper Mario area ${id}`);
            const { rom, assets } = romOf(inputs);
            const rooms = readAreaRooms(rom, area.areaIndex, area.code, assets);
            const { drawings, location } = areaToLocation({ id: area.id, name: area.name }, rooms);
            return [
                ...drawings.map(({ id: drawingId, drawing }): AssetOutput => ({ kind: 'floorplan', id: drawingId, drawing })),
                { kind: 'location', id: area.id, location },
            ];
        },
    };
}
