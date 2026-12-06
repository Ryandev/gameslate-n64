/*! Derived from sholdee/conker-decomp (MIT, Copyright (c) 2026 sholdee); see THIRD_PARTY_NOTICES.md */
import { inflateRaw } from '../inflate.js';
import { OFFSETS as O, SIZES, SYMBOLS } from './addresses.js';
import { objectModelTriangles, type ConkerTriangle, type Vec3 } from './collision.js';
import type { RomRead } from './rom-table.js';
import type { ObjectList, ObjectSpawn } from './water.js';

/*
 * The objects' collision: map 2 of level_buildCollisionTris (game/Level/LevelModels/levelmodels.c).
 * Every object of the level's two lists (level_spawnObjects, water.ts) whose `object_status & 0x60`
 * isn't 0x20 adds the triangles of its display list (collision_addDlTris). The floor probe reads
 * them through collision_findPropsInBox, which skips an object while `inactive` is set (a script
 * turns it on later, so it isn't drawn), and keeps the water props (0x40, 0x60) for the water
 * height only: water.ts draws those. So an object is drawn as solid when its status bits 0x60 are 0.
 *
 * Its model (level_spawnObjects):
 * - display list 0: object model `modelId` of bank 0x03 (rom_loadPathTable(…, 2, 3, id)). A
 *   grouped-list object takes its status from gGroupedObjectDefaults[modelId], which sits
 *   in the game's data segment and is read from the player's ROM (groupedDefaults below); model 0x71
 *   gets material 0xE (US only);
 * - display list 1 or 2: level model `modelId` of bank 0x04's file. Models 0-3 are the level's own
 *   display lists, whose G_VTX addresses level_loadModels makes absolute: collision_addDlTris
 *   then reads them unrebased, so an object naming one is refused (the US ROM has none).
 *
 * Its place: collision_transformPropTris (game/Collision/PropTris/proptris.s, hand-written) turns
 * each vertex by the object's angles t, u, v (degrees, from rotX, rotY, rotZ), scaled first, then
 * moved to (x, y + yOffset, z); yOffset is 0 when a level loads. An object with state bit 0 is
 * placed by gfx_getObjectModelMtx and math_mtxRotateRPYF instead (level_prepareObjects), which
 * multiply out to the same matrix. Its rows, for a = t, b = u, c = v:
 *   x' = sx·x·(cc·cb) + sy·y·(sa·sb − ca·sc·cb) + sz·z·(sa·sc·cb + ca·sb)
 *   y' = sx·x·sc + sy·y·(ca·cc) − sz·z·(sa·cc)
 *   z' = −sx·x·(cc·sb) + sy·y·(ca·sc·sb + sa·cb) + sz·z·(ca·cb − sa·sc·sb)
 * The game keeps the result in s16s; the drawing keeps the fractions.
 */

const SOLID_STATUS_MASK = 0x60;
const LEVEL_MODEL_LISTS = new Set([1, 2]);
const OBJECT_MODEL_LIST = 0;
const LEVEL_DISPLAY_LISTS = 4;
/* level_spawnObjects (VERSION >= VERSION_US): this object model's floors hurt (surface type 0xE) */
const HAZARD_MODEL = 0x71;
const HAZARD_MATERIAL = 0xe;
const DEG = Math.PI / 180;

/*
 * The game's data segment, which boot_mainThread unpacks to gLevelAssetLists: an rzip (a size word,
 * then raw DEFLATE) at game_us_rzip_ROM_START plus the segment's first word. game_us_rzip_ROM_START
 * is 0x42450 (conker.us.yaml, undefined_syms.us.txt: font_ROM_START + 0x1540). The segment runs
 * from gLevelAssetLists to the first .bss of game_data at 0x800B0DC0 (conker.us.yaml), so its size
 * is checked against that.
 */
const GAME_RZIP_ROM_START = 0x42450;
const GAME_DATA_BSS_VRAM = 0x800b0dc0;
const GAME_DATA_BYTES = GAME_DATA_BSS_VRAM - SYMBOLS.gLevelAssetLists;
/* the game segment ends where the debugger's starts (debugger_us_ROM_START, conker.us.yaml) */
const DEBUGGER_ROM_START = 0x19ea88;
/* gGroupedObjectDefaults[114] (VERSION_US, game/Level/ObjectTables/objecttables.c) */
const GROUPED_DEFAULTS_COUNT = 114;
const WORD = 4;
const RZIP_SIZE_MASK = 0x7fffffff;

/** The status flags (`object_status`) the game data segment gives a grouped object without a display list, by model id. */
export type GroupedDefaults = (modelId: number) => number;

const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** The game data segment of a US ROM, unpacked. */
export function readGameData(read: RomRead): Uint8Array {
    const at = GAME_RZIP_ROM_START + viewOf(read(GAME_RZIP_ROM_START, WORD)).getUint32(0);
    if (at + WORD >= DEBUGGER_ROM_START) throw new Error(`game data: its header points to 0x${at.toString(16)}, past the game segment`);
    const packed = read(at, DEBUGGER_ROM_START - at);
    const size = viewOf(packed).getUint32(0) & RZIP_SIZE_MASK;
    if (size !== GAME_DATA_BYTES) throw new Error(`game data: ${size} bytes, not the ${GAME_DATA_BYTES} of the US data segment`);
    const data = inflateRaw(packed.subarray(WORD));
    if (data.length !== size) throw new Error(`game data: unpacked ${data.length} bytes, its header says ${size}`);
    return data;
}

/** gGroupedObjectDefaults' flags from a US ROM's game data, unpacked when first asked. */
export function groupedDefaults(read: RomRead): GroupedDefaults {
    let data: DataView | null = null;
    const table = SYMBOLS.gGroupedObjectDefaults - SYMBOLS.gLevelAssetLists;
    return modelId => {
        if (!Number.isInteger(modelId) || modelId < 0 || modelId >= GROUPED_DEFAULTS_COUNT) throw new Error(`grouped object model ${modelId} has no defaults (${GROUPED_DEFAULTS_COUNT})`);
        data ??= viewOf(readGameData(read));
        return data.getUint8(table + modelId * SIZES.GroupedObjectDefaults + O['GroupedObjectDefaults.flags']);
    };
}

/** Where the game places a vertex of an object's model. */
export function placeVertex(o: Pick<ObjectSpawn, 'pos' | 'rot' | 'scale'>, [x, y, z]: Vec3): Vec3 {
    const [ca, sa] = [Math.cos(o.rot[0] * DEG), Math.sin(o.rot[0] * DEG)];
    const [cb, sb] = [Math.cos(o.rot[1] * DEG), Math.sin(o.rot[1] * DEG)];
    const [cc, sc] = [Math.cos(o.rot[2] * DEG), Math.sin(o.rot[2] * DEG)];
    const [px, py, pz] = [x * o.scale[0], y * o.scale[1], z * o.scale[2]];
    return [
        px * cc * cb + py * (sa * sb - ca * sc * cb) + pz * (sa * sc * cb + ca * sb) + o.pos[0],
        px * sc + py * ca * cc - pz * sa * cc + o.pos[1],
        -px * cc * sb + py * (ca * sc * sb + sa * cb) + pz * (ca * cb - sa * sc * sb) + o.pos[2],
    ];
}

/** Where an object's model comes from. */
export interface ObjectModels {
    /** bank 0x04's file for the level: its models by index */
    level: readonly (Uint8Array | null)[];
    /** bank 0x03's object model, or null when the ROM has none */
    object: (modelId: number) => Uint8Array | null;
    grouped: GroupedDefaults;
}

/** The solid collision triangles of an object list, placed in the level. */
export function objectTriangles(objects: readonly ObjectSpawn[], list: ObjectList, models: ObjectModels): ConkerTriangle[] {
    return objects.flatMap((o, i) => {
        const what = `${list} object ${i}`;
        const own = o.displayList === OBJECT_MODEL_LIST;
        if (!own && !LEVEL_MODEL_LISTS.has(o.displayList)) throw new Error(`${what}: display list ${o.displayList} is neither an object model (0) nor a level model (1, 2)`);
        const status = own && list === 'grouped' ? models.grouped(o.modelId) : o.flags;
        if ((status & SOLID_STATUS_MASK) !== 0 || o.inactive !== 0) return [];
        if (!own && o.modelId < LEVEL_DISPLAY_LISTS) throw new Error(`${what}: level model ${o.modelId} is one of the level's display lists`);
        const model = own ? models.object(o.modelId) : (models.level[o.modelId] ?? null);
        if (!model) throw new Error(`${what}: ${own ? 'object' : 'level'} model ${o.modelId}, which the ROM doesn't have`);
        const material = own && o.modelId === HAZARD_MODEL ? HAZARD_MATERIAL : o.material;
        return objectModelTriangles(model, material).map(({ corners: [a, b, c], material: m }): ConkerTriangle => ({
            corners: [placeVertex(o, a), placeVertex(o, b), placeVertex(o, c)],
            material: m,
        }));
    });
}
