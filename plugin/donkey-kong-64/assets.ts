import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { peekBuildId, readRom } from '../rom.js';
import { CONSTANTS as C } from './addresses.js';
import { US_ASSETS } from './asset-table.js';
import { buildHudIcons } from './hud-icons.js';
import { mapReader, readMapIndex, type DkMapData, type MapIndex } from './map-reader.js';
import { mapToLocation } from './map.js';
import { MAPS } from './maps.js';

/*
 * Donkey Kong 64's maps, built from the player's own ROM on their PC: one location per map the
 * kong walks on. Only the US ROM: the formats, the asset tables and the asset segment's place
 * are the decomp's, which builds that one.
 */

export const DK64_US = 'NDOE.0';
/* Donkey Kong 64's game code in any region and revision (NDOE US, NDOP Europe, NDOJ Japan) */
const DK64_CODE = /^NDO.\./;

/*
 * Maps with no map drawn, each because the kong is never placed on it:
 * - the startup screens, the main menu and map 0x51, where the kong is parked as on the startup
 *   screens (playerSpawnMapHelpers' MAP_STARTUP case, src/global/CC800_player_setup.c);
 * - the cutscene maps: the intro story, the DK Rap, the level intros and 0x98. Two sources make 0x98
 *   one: actorScriptedUpdate sets its scripted kongs up as on the level intros
 *   (src/global/C4620_npc_kongs.c:1210, `gCurrentMap == 0x98 || gCurrentMap == MAP_LEVEL_INTROS`),
 *   and a new game played it as a cutscene, live (README). 0xAC, in the same live run, has only
 *   the survey's note behind "cutscene", and the survey shows a kong on its ground, so it is drawn;
 * - the arcade game and Jetpac, drawn flat on the screen over the test map's file (their map
 *   file entries redirect to map 0), and the test map itself, which no play reaches.
 * The five ids past the loadable maps have no place at all (maps.ts).
 */
const UNMAPPED: ReadonlySet<number> = new Set([
    C.MAP_STARTUP,
    C.MAP_MAIN_MENU,
    0x51,
    C.MAP_INTRO_STORY,
    0x98,
    C.MAP_DK_RAP,
    C.MAP_LEVEL_INTROS,
    C.MAP_ARCADE,
    C.MAP_JETPAC,
    0x00,
]);

/* the HUD's counter pictures as the app's icons (hud-icons.ts) */
export const HUD_ICON_ASSET = 'hud-icons';

/** The places with a map: the maps the kong walks on. */
export const MAPPED_MAPS = MAPS.filter(m => !UNMAPPED.has(m.id));

/** One extractor per run: it keeps the ROM's asset tables and its index between places. */
export const dk64Extractor = (): AssetExtractor => dk64ExtractorIndexedBy(rom => readMapIndex(rom, US_ASSETS));

/** The extractor, taking each map's collectibles and loading zones from `indexOf` (a test's hand-made ROM has none to read). */
export function dk64ExtractorIndexedBy(indexOf: (rom: Uint8Array) => MapIndex): AssetExtractor {
    let cached: { file: InputFile; map: (mapId: number) => DkMapData } | null = null;
    const mapOf = (inputs: readonly InputFile[]) => {
        const file = inputs.find(f => peekBuildId(f) === DK64_US);
        if (!file) throw new Error('no Donkey Kong 64 (US) ROM in the chosen files');
        if (cached?.file !== file) {
            const rom = readRom(file).bytes;
            cached = { file, map: mapReader(rom, US_ASSETS, () => indexOf(rom)) };
        }
        return cached.map;
    };
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === DK64_US)) {
                return {
                    assets: [
                        ...MAPPED_MAPS.map(m => ({ id: m.slug, label: `Map: ${m.name}` })),
                        { id: HUD_ICON_ASSET, label: "Icons (the HUD's and the pause menu's)" },
                    ],
                    notes: [],
                };
            }
            const other = ids.find(f => f.id && DK64_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is Donkey Kong 64 ${other.id}; maps are built from the US ROM (NDOE.0) only.`
                        : 'No Donkey Kong 64 ROM found: choose your US dump (.z64, .v64 or .n64).',
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            if (id === HUD_ICON_ASSET) {
                const file = inputs.find(f => peekBuildId(f) === DK64_US);
                if (!file) throw new Error('no Donkey Kong 64 (US) ROM in the chosen files');
                return buildHudIcons(readRom(file).bytes, US_ASSETS);
            }
            const place = MAPPED_MAPS.find(m => m.slug === id);
            if (!place) throw new Error(`no Donkey Kong 64 place ${id}`);
            const { drawing, location } = mapToLocation({ id, name: place.name }, mapOf(inputs)(place.id));
            return [
                { kind: 'floorplan', id, drawing },
                { kind: 'location', id, location },
            ];
        },
    };
}
