/*! Derived from sholdee/conker-decomp (MIT, Copyright (c) 2026 sholdee); see THIRD_PARTY_NOTICES.md */
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import { modelTriangles, type ConkerTriangle } from './collision.js';
import { fileEntries, type AssetTree } from './rom-table.js';

/*
 * A level from the ROM, along the game's load path:
 * - level_loadModels reads bank 0x04's file for the level (rom_loadPathTable(…, 2, 4, level)), a
 *   table of model assets; models 0-3 are the level's display lists, and level_buildCollisionTris
 *   collides with lists 0 and 3 (collision.ts);
 * - player_loadSpawnPoints reads bank 0x0C's placement entry 6 (rom_loadPathTo(…, 3, 12, level,
 *   6)): SpawnPoint records; player_getSpawnPoint puts Conker at one when he arrives in the level.
 *   A level without the file gets one point from the first spawn record, which comes from a block
 *   every level shares (level_loadSpawnTable, spawntable.c), not from the level: there is no
 *   entrance to read for it, so a level without the file is refused. Every level the US ROM has
 *   models for has one (the ROM-gated test).
 */

export interface SpawnPoint {
    index: number;
    x: number;
    y: number;
    z: number;
}

export interface ConkerLevelData {
    /** map 0's triangles with their materials, then map 1's */
    triangles: ConkerTriangle[];
    spawns: SpawnPoint[];
}

const MESH_MODEL = 0;
const HIDDEN_COLLISION_MODEL = 3;
const SPAWN_POINTS_ENTRY = 6;

/** The spawn points of a placement entry 6 file. Stricter than the game, which rounds a part record down: the US ROM has none. */
export function readSpawnPoints(file: Uint8Array): SpawnPoint[] {
    if (file.length % SIZES.SpawnPoint !== 0) throw new Error(`spawn points: ${file.length} bytes is not whole ${SIZES.SpawnPoint}-byte records`);
    const v = new DataView(file.buffer, file.byteOffset, file.byteLength);
    return Array.from({ length: file.length / SIZES.SpawnPoint }, (_, index) => {
        const at = index * SIZES.SpawnPoint + O['SpawnPoint.pos'];
        return { index, x: v.getInt16(at), y: v.getInt16(at + 2), z: v.getInt16(at + 4) };
    });
}

/** A reader of the ROM's levels by `enum LevelId`. */
export function levelReader(tree: AssetTree): (level: number) => ConkerLevelData {
    return level => {
        const models = tree.file(C.ROM_BANK_04, level);
        if (!models) throw new Error(`level ${level} has no level models`);
        const entries = fileEntries(models);
        const mesh = entries[MESH_MODEL];
        if (!mesh) throw new Error(`level ${level} has no level mesh (model ${MESH_MODEL})`);
        /* level_loadModels leaves display list 3 NULL without model 3, and collision_addDlTris adds nothing for NULL */
        const hidden = entries[HIDDEN_COLLISION_MODEL] ?? null;
        const spawns = tree.file(C.ROM_BANK_0C, level, SPAWN_POINTS_ENTRY);
        if (!spawns) throw new Error(`level ${level} has no spawn points (bank 0x0C entry ${SPAWN_POINTS_ENTRY})`);
        return {
            triangles: [...modelTriangles(mesh, 'mesh'), ...(hidden ? modelTriangles(hidden, 'hidden') : [])],
            spawns: readSpawnPoints(spawns),
        };
    };
}

/** Whether the ROM has level models for a level: cheap, it unpacks nothing. */
export const hasLevelModels = (tree: AssetTree, level: number): boolean => tree.has(C.ROM_BANK_04, level);
