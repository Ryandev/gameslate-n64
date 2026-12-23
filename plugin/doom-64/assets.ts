import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { levelLists, LISTS_ASSET, type LevelLists } from './checklists.js';
import { readLevel, type Level } from './level.js';
import { levelToLocation } from './map.js';
import { isSecretMap, MAPS, mapId, mapNumber, PLACES } from './places.js';

import { D64_ICON_SPRITES, spriteToRgba } from './sprite.js';
import { findLump, mapLumpName, mapWad, romWad, spriteLumpBytes, type Wad } from './wad.js';
import { iconOutput } from '../n64-texture.js';
import { peekBuildId, readRom } from '../rom.js';

/*
 * Doom 64's level maps, built from the player's own ROM on their PC: one floorplan and one location
 * per level, from the levels in the ROM's WAD. Only the US 1.0 ROM: the WAD's offset is its code's.
 */

/* a secret level's build is listed by its number alone: the cog's list is drawn from a new game */
const mapLabel = (map: number, name: string) => `${isSecretMap(map) ? mapNumber(map) : name} map`;

export const D64_US = 'NDME.0';
export const ICON_ASSET = 'icons';

/** The weapon pickups' and keys' sprites, each as the icon of the pack item it stands for. */
export function buildIcons(wad: Wad): AssetOutput[] {
    return Object.entries(D64_ICON_SPRITES).map(([id, name]) => {
        const index = findLump(wad, name);
        if (index === undefined) throw new Error(`the ROM's WAD has no sprite ${name} for ${id}`);
        const { width, height, rgba } = spriteToRgba(spriteLumpBytes(wad, index));
        return iconOutput(id, rgba, width, height);
    });
}
const levelIn = (wad: Wad, map: number): Level => readLevel(mapWad(wad, map), mapLumpName(map));

/** Every level's items and secrets (checklists.ts), in one file: the app reads a list from one. */
export function buildLists(wad: Wad): AssetOutput[] {
    const levels = MAPS.map((_, i) => levelLists(levelIn(wad, i + 1), mapId(i + 1)));
    const lists: LevelLists = { items: levels.flatMap(l => l.items), secrets: levels.flatMap(l => l.secrets) };
    return [{ kind: 'notes', id: LISTS_ASSET, json: JSON.stringify(lists) }];
}
/* Doom 64's game code in any region and revision */
const D64_CODE = /^NDM.\./;

/** One extractor per run: it keeps the ROM's WAD between levels. */
export function d64Extractor(): AssetExtractor {
    let cached: { file: InputFile; wad: Wad } | null = null;
    const wadOf = (inputs: readonly InputFile[]): Wad => {
        const file = inputs.find(f => peekBuildId(f) === D64_US);
        if (!file) throw new Error('no Doom 64 (US 1.0) ROM in the chosen files');
        if (cached?.file !== file) cached = { file, wad: romWad(readRom(file).bytes, D64_US) };
        return cached.wad;
    };
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === D64_US))
                return {
                    assets: [
                        ...MAPS.map((name, i) => ({ id: mapId(i + 1), label: mapLabel(i + 1, name) })),
                        { id: ICON_ASSET, label: 'Icons (the weapon pickups and keys)' },
                        { id: LISTS_ASSET, label: "Each level's items and secrets, as lists" },
                    ],
                    notes: [],
                };
            const other = ids.find(f => f.id && D64_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is Doom 64 ${other.id}; maps are built from the US 1.0 ROM (NDME.0) only.`
                        : 'No Doom 64 ROM found: choose your US dump (.z64, .v64 or .n64).',
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            if (id === ICON_ASSET) return buildIcons(wadOf(inputs));
            if (id === LISTS_ASSET) return buildLists(wadOf(inputs));
            const map = MAPS.findIndex((_, i) => mapId(i + 1) === id) + 1;
            const name = PLACES.get(id);
            if (map < 1 || !name) throw new Error(`no level ${id}`);
            const level = levelIn(wadOf(inputs), map);
            const { drawing, location } = levelToLocation(level, { id, name });
            return [
                { kind: 'floorplan', id, drawing },
                { kind: 'location', id, location },
            ];
        },
    };
}
