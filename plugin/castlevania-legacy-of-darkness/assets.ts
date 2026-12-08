import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { stageToLocation } from './map.js';
import { locationOf, PLACES } from './places.js';
import { dropPins, readDropRow } from './drops.js';
import { exitPins, readZoneRow } from './exits.js';
import { itemPins } from './pins.js';
import { MAP_COUNT, readRoomTriangles, readSpawns } from './rooms.js';
import { peekBuildId, readRom, type Rom } from '../rom.js';

/*
 * Legacy of Darkness's stage maps, built from the player's own US ROM on their PC: one location a
 * place the reader names (places.ts `locationOf`), with one layer for each map id in it. Story
 * scenes get none. Each layer pins the items its map's spawn lists place (pins.ts), what its
 * breakables drop (drops.ts) and its ways out (exits.ts). Only the US
 * ROM: the tables' offsets are its code's (rooms.ts).
 */

export const CVLOD_US = 'ND4E.0';
/* Legacy of Darkness's game code in any region */
const CVLOD_CODE = /^ND4.\./;

/*
 * Maps with no floor to draw (the player's ROM, 2026-12-07 and 08). They get no layer.
 * - 0x16 has no spawn entries, and its one grid cell draws one triangle facing down at y -8451.
 * - The final battle's arena (0x2E): its one grid cell draws four 10-unit squares facing down at
 *   y -30 near its corners. In the replay's RAM (120000) the other nodes with display lists were
 *   the player, the boss (44 jointed nodes from one asset file) and a few effects. The screen is a
 *   black void with a ring under the player.
 */
export const MAPS_WITHOUT_FLOORS: ReadonlySet<number> = new Set([0x16, 0x2e]);

/** Each place with a map, and the map ids it holds, in id order. */
export function stagesWithMaps(): Map<string, number[]> {
    const stages = new Map<string, number[]>();
    for (let map = 0; map < MAP_COUNT; map++) {
        const id = locationOf(map);
        if (id === 'scene' || MAPS_WITHOUT_FLOORS.has(map)) continue;
        stages.set(id, [...(stages.get(id) ?? []), map]);
    }
    return stages;
}

function placeName(id: string): string {
    const name = PLACES.get(id);
    if (name === undefined) throw new Error(`${id} is not a Legacy of Darkness place`);
    return name;
}

/** One extractor per run: it keeps the ROM it read between stages. */
export function cvlodExtractor(): AssetExtractor {
    let cached: { file: InputFile; rom: Rom } | null = null;
    const romOf = (inputs: readonly InputFile[]): Rom => {
        const file = inputs.find(f => peekBuildId(f) === CVLOD_US);
        if (!file) throw new Error('no Castlevania: Legacy of Darkness (US) ROM in the chosen files');
        if (cached?.file !== file) cached = { file, rom: readRom(file) };
        return cached.rom;
    };
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === CVLOD_US)) return { assets: [...stagesWithMaps().keys()].map(id => ({ id, label: `${placeName(id)} map` })), notes: [] };
            const other = ids.find(f => f.id && CVLOD_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is Castlevania: Legacy of Darkness ${other.id}; maps are built from the US ROM (${CVLOD_US}) only.`
                        : 'No Castlevania: Legacy of Darkness ROM found: choose your US dump (.z64, .v64 or .n64).',
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            const maps = stagesWithMaps().get(id);
            if (!maps) throw new Error(`Legacy of Darkness has no stage map ${id}`);
            const rom = romOf(inputs);
            const { drawings, location } = stageToLocation(
                maps.map(map => {
                    const spawns = readSpawns(rom, map);
                    const pins = [...itemPins(spawns, map), ...dropPins(spawns, index => readDropRow(rom, map, index), map), ...exitPins(spawns, index => readZoneRow(rom, map, index), map)];
                    return { map, triangles: readRoomTriangles(rom, map), pins };
                }),
                { id, name: placeName(id) },
            );
            return [...drawings.map(({ id: layer, drawing }): AssetOutput => ({ kind: 'floorplan', id: layer, drawing })), { kind: 'location', id, location }];
        },
    };
}
