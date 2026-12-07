/*! Derived from banjo.decomp/banjo-kazooie (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';

/*
 * Where Banjo comes in to a map: its exits, from the map's setup file (asset map_id + 0x71C,
 * file_openMap in file.c), read the way gsworld_load and the cube code read it.
 *
 * The file is a stream of indicator bytes. file_isNextByteExpected reads one byte and, when it
 * isn't the one expected, keeps it for the next test instead of reading another; every reader
 * below does the same (Stream.next). The cubes section (gsworld_load's indicator 1) comes first
 * in every map the game draws: two corner cells (indicator 1, then 3 + 3 words), then for each
 * cell in x, y, z order a run of records ended by 1 (__code7AF80_initCubeFromFile, gccube.c):
 * 0 skips 6 words, 2 skips 3, and 3 starts a cell's props (code7AF80_initCubeFromFile,
 * code_A5BC0.c): node props (0x0A count, 0x0B, then 20 bytes each; or 0x06 count, 0x07, the same
 * size), then props (0x08 count, 0x09, then 12 bytes each). A list's indicator may be missing
 * when its count is 0 (the game then reads nothing); with a count it would read garbage, and a
 * byte no reader takes would hang the game's loop, so both are refused.
 *
 * A prop (12 bytes, the Prop union in prop.h) is a sprite or a model prop; the flags are the low
 * bits of the word at +8, as func_803311D4's compiled code tests them (`lw 8`): bit 0 marks an
 * actor prop, which the game makes at run time from a node prop (its first word is a marker
 * pointer), so a file holding one is refused; bit 1 marks a model prop. A model prop's model is
 * the 12 bits above the low 4 of the u16 at 0 (`lhu 0; srl 4`); its yaw, roll, position and
 * scale are ModelProp's fields (offsetof from the probe).
 *
 * An exit is a node prop of category PROP_1_CATEGORY_6_ACTOR (an enum in code_A5BC0.c) whose
 * actor is the one nodeprop_getExitActorId (gccube.c) names for the exit; the player is placed
 * at its position (player_getExitPosition, code_7060.c). The category is bits 1–6 of the word at
 * +4, below the 9-bit radius (cube_findNodePropByActorId's compiled code: `lw 4; sll 25; srl 26`).
 */

export interface BkExit {
    exit: number;
    x: number;
    y: number;
    z: number;
}

/** A model prop as the setup file places it: the raw fields, before the game scales its angles and size. */
export interface BkModelProp {
    /** the prop model, asset MODEL_ASSET_OFFSET + modelId */
    modelId: number;
    /** in units of 2° (the game doubles it) */
    yaw: number;
    roll: number;
    position: readonly [number, number, number];
    /** in hundredths */
    scale: number;
}

/** A node prop of category PROP_1_CATEGORY_6_ACTOR (6): an actor marker the setup file places. */
export interface BkPlacedActor {
    actorId: number;
    /** the node's 9-bit selector, which the spawned actor keeps as actorTypeSpecificField (code_A5BC0.c) */
    selector: number;
    x: number;
    y: number;
    z: number;
    /** the cube cell the file lists it in (x, y, z) */
    cell: readonly [number, number, number];
}

/**
 * A node prop of category 3 that Banjo sets off: a warp (warps.ts) or another trigger. Its box
 * is its position ± radius on each axis (func_80307CA0, gccube.c).
 */
export interface BkWarpNode {
    /** its index into sWarpFunctions (code_AD110.c): the node's actor id field */
    warp: number;
    x: number;
    y: number;
    z: number;
    radius: number;
}

/**
 * A node prop of category PROP_1_CATEGORY_A_FLAG (10): a circle (position, radius) that names the
 * collectible standing in it. func_803303B8 (code_A5BC0.c) files every one by its actor id field
 * (func_80306AA8, gccube.c), and a jiggy, empty honeycomb piece or Mumbo token placed by the setup
 * file takes its id from the first such circle it stands in (func_80307164; flags.ts, pins.ts).
 */
export interface BkFlagNode {
    /** the node's actor id field: an id a collectible turns into its own (jiggy = flag + 1, ...) */
    flag: number;
    x: number;
    y: number;
    z: number;
    radius: number;
    /** the cube cell the file lists it in (x, y, z) */
    cell: readonly [number, number, number];
}

/** A sprite prop (prop.h's SpriteProp): a note, egg or feather, drawn as a sprite and never an actor. */
export interface BkSpriteProp {
    /** the sprite, asset SPRITE_ASSET_OFFSET + spriteId */
    spriteId: number;
    position: readonly [number, number, number];
    /** the cube cell the file lists it in (x, y, z) */
    cell: readonly [number, number, number];
}

/**
 * What a setup file places: its category-6 actor nodes, the exits among them, the warp nodes
 * Banjo sets off, the flag nodes, the model props and the sprite props.
 */
export interface BkSetup {
    actors: BkPlacedActor[];
    warps: BkWarpNode[];
    exits: BkExit[];
    flags: BkFlagNode[];
    /** the cells of the node props of category PROP_1_CATEGORY_7_ENEMY_BOUNDARY it places (see flags.ts) */
    boundaries: BkFlagNode['cell'][];
    modelProps: BkModelProp[];
    sprites: BkSpriteProp[];
}

/** Asset id of map 0's setup file (file_openMap). */
export const SETUP_ASSET_BASE = 0x71c;

const SECTION_END = 0x00;
const SECTION_CUBES = 0x01;
const SECTION_UNUSED = 0x02;
const CUBE_BOUNDS = 0x01;
const CUBE_SEPARATOR = 0x01;
const CUBE_SKIP_6 = 0x00;
const CUBE_SKIP_3 = 0x02;
const CUBE_START = 0x03;
const NODES = 0x0a;
const NODES_START = 0x0b;
const OTHER_NODES = 0x06;
const OTHER_NODES_START = 0x07;
const PROPS = 0x08;
const PROPS_START = 0x09;
const PROP_1_CATEGORY_3_WARP = 3;
const PROP_1_CATEGORY_6_ACTOR = 6;
const PROP_1_CATEGORY_7_ENEMY_BOUNDARY = 7;
const PROP_1_CATEGORY_A_FLAG = 0xa;
const PROP_FLAGS_AT = 8;
const IS_ACTOR_PROP = 0x1;
const IS_MODEL_PROP = 0x2;
/* a model prop's model and a sprite prop's sprite are both the top 12 bits of the first word */
const MODEL_ID_SHIFT = 4;
const WORD = 4;
/* a cell's counts are 6-bit fields (Cube.prop1Cnt, prop2Cnt): a larger byte would be cut short */
const MAX_CELL_COUNT = 0x3f;

/** A list's count byte, refused past what the cell's field holds. */
function cellCount(s: Stream, what: string): number {
    const n = s.count();
    if (n > MAX_CELL_COUNT) throw new Error(`setup file: ${n} ${what} in a cell, more than its ${MAX_CELL_COUNT} hold`);
    return n;
}

/*
 * nodeprop_getExitActorId: the actor marking each exit. Its 0x65 (ACTOR_379) is left out:
 * player_spawnAtMapExit returns before placing the player for exit 0x65, so those nodes are
 * never where Banjo comes in.
 */
export const EXIT_ACTORS: ReadonlyMap<number, number> = new Map([
    [0x1, C.ACTOR_1_UNKNOWN],
    [0x2, C.ACTOR_2_UNKNOWN],
    [0x3, C.ACTOR_15_UNKNOWN],
    [0x4, C.ACTOR_76_UNKNOWN],
    [0x5, C.ACTOR_77_UNKNOWN],
    [0x6, C.ACTOR_78_UNKNOWN],
    [0x7, C.ACTOR_79_UNKNOWN],
    [0x8, C.ACTOR_7A_UNKNOWN],
    [0x9, C.ACTOR_7B_UNKNOWN],
    [0xa, C.ACTOR_7C_UNKNOWN],
    [0xb, C.ACTOR_7D_UNKNOWN],
    [0xc, C.ACTOR_7E_UNKNOWN],
    [0xd, C.ACTOR_7F_UNKNOWN],
    [0xe, C.ACTOR_75_UNKNOWN],
    [0xf, C.ACTOR_74_UNKNOWN],
    [0x10, C.ACTOR_73_UNKNOWN],
    [0x11, C.ACTOR_72_UNKNOWN],
    [0x12, C.ACTOR_103_UNKNOWN],
    [0x13, C.ACTOR_104_UNKNOWN],
    [0x14, C.ACTOR_105_UNKNOWN],
    [0x15, C.ACTOR_106_UNKNOWN],
    [0x16, C.ACTOR_107_UNKNOWN],
    [0x17, C.ACTOR_158_UNKNOWN],
    [0x18, C.ACTOR_15A_UNKNOWN],
    [0x19, C.ACTOR_15C_UNKNOWN],
    [0x5b, C.ACTOR_1CD_UNKNOWN],
    [0x5c, C.ACTOR_1CE_UNKNOWN],
    [0x5d, C.ACTOR_1CF_UNKNOWN],
    [0x5e, C.ACTOR_1D0_UNKNOWN],
    [0x5f, C.ACTOR_1D1_UNKNOWN],
    [0x60, C.ACTOR_1D2_UNKNOWN],
    [0x61, C.ACTOR_1D3_UNKNOWN],
    [0x62, C.ACTOR_1D4_UNKNOWN],
]);
const EXIT_BY_ACTOR = new Map([...EXIT_ACTORS].map(([exit, actor]) => [actor, exit]));

/** A setup file read as the game's File reads it: one held-back byte. */
class Stream {
    private at = 0;
    private held: number | null = null;
    readonly view: DataView;
    constructor(readonly bytes: Uint8Array) {
        this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }
    private byte(): number {
        const b = this.bytes[this.at];
        if (b === undefined) throw new Error(`setup file: ends at byte ${this.at}, mid-record`);
        this.at++;
        return b;
    }
    /** file_isNextByteExpected */
    next(expected: number): boolean {
        if (this.held === null) {
            const b = this.byte();
            if (b === expected) return true;
            this.held = b;
            return false;
        }
        if (this.held !== expected) return false;
        this.held = null;
        return true;
    }
    /** a byte the game reads as data, past a held one */
    count(): number {
        if (this.held !== null) throw new Error(`setup file: byte ${this.held} before ${this.at} was never taken`);
        return this.byte();
    }
    words(n: number): number[] {
        return Array.from({ length: n }, () => this.view.getInt32(this.skip(WORD)));
    }
    /** the offset of `length` bytes of data, skipped */
    skip(length: number): number {
        if (this.held !== null) throw new Error(`setup file: byte ${this.held} before ${this.at} was never taken`);
        if (this.at + length > this.bytes.length) throw new Error(`setup file: ${length} bytes at ${this.at} run past its end`);
        const at = this.at;
        this.at += length;
        return at;
    }
    unread(): string {
        if (this.held !== null) return `byte ${this.held} before ${this.at}`;
        return this.at < this.bytes.length ? `byte ${this.bytes[this.at]} at ${this.at}` : `the end at ${this.at}`;
    }
}

/*
 * Which category-3 nodes Banjo sets off. func_80307CA0 (gccube.c) tests a moving marker against
 * the first unk0_4 nodes of each cube it is in whose markerId is the marker's bit
 * (sMarkerToBitfield); __codeA5BC0_initPropPointerForCube (code_A5BC0.c) puts a node with bit0
 * set past those, so it is never tested. Banjo's marker is id 0 (baMarker_init: marker_init's
 * marker id 0 through func_8032FBE4), and sMarkerToBitfield[0] is 0. The radius is the 9 bits
 * above the category (NodeProp.selector_or_radius, prop.h).
 */
const PLAYER_MARKER_BIT = 0;
const BIT0 = 0x1;
const SELECTOR_SHIFT = 7;

/*
 * The category is bits 1–6 of the u16 just before the actor id (the word at +4 in the compiled
 * code), under the 9-bit radius: a bitfield, so no offsetof pins it; it is placed from actorId's.
 */
const CATEGORY_AT = O['NodeProp.actorId'] - 2;

/*
 * code7AF80_initCubeFromFile clears OtherNode's unk4_17 for a record of the 0x06 list whose
 * unk4_0 is set and unkC_0 clear (prop.h): read as a NodeProp, those are the low 2 bits of z, the
 * node's bit0 and the low bit of the word holding yaw and scale (bitfields, so the probe places it
 * by the compiler: just past NodeProp.padB).
 */
const Z_CLEARED_BITS = 0x3;

/* both lists are read as NodeProps (cube_findNodePropByActorId), each at its own record size */
function readNodes(s: Stream, list: 'nodes' | 'other-nodes', cell: BkFlagNode['cell'], out: BkSetup): void {
    const [start, size] = list === 'nodes' ? [NODES_START, SIZES.NodeProp] : [OTHER_NODES_START, SIZES.OtherNode];
    const n = cellCount(s, 'node props');
    if (!s.next(start)) {
        /* the game reads no list then, and leaves the byte for the next test */
        if (n === 0) return;
        throw new Error(`setup file: ${n} node props without their list (${s.unread()})`);
    }
    const at = s.skip(n * size);
    for (let i = 0; i < n; i++) {
        const node = at + i * size;
        const category = (s.view.getUint16(node + CATEGORY_AT) >>> 1) & 0x3f;
        if (category === PROP_1_CATEGORY_7_ENEMY_BOUNDARY) out.boundaries.push(cell);
        if (category !== PROP_1_CATEGORY_6_ACTOR && category !== PROP_1_CATEGORY_3_WARP && category !== PROP_1_CATEGORY_A_FLAG) continue;
        const actorId = s.view.getUint16(node + O['NodeProp.actorId']);
        const p = node + O['NodeProp.position'];
        const word = s.view.getUint16(node + CATEGORY_AT);
        const clearsZ = list === 'other-nodes' && (word & BIT0) !== 0 && (s.view.getUint32(node + C.NODEPROP_YAW_SCALE_WORD) & BIT0) === 0;
        const z = s.view.getInt16(p + 4);
        const where = { x: s.view.getInt16(p), y: s.view.getInt16(p + 2), z: clearsZ ? z & ~Z_CLEARED_BITS : z };
        /* func_803303B8 files every flag node, whatever its bit0 and marker */
        if (category === PROP_1_CATEGORY_A_FLAG) {
            out.flags.push({ flag: actorId, ...where, radius: word >>> SELECTOR_SHIFT, cell });
            continue;
        }
        if (category === PROP_1_CATEGORY_3_WARP) {
            const parked = (word & BIT0) !== 0;
            if (!parked && s.view.getUint8(node + O['NodeProp.markerId']) === PLAYER_MARKER_BIT) out.warps.push({ warp: actorId, ...where, radius: word >>> SELECTOR_SHIFT });
            continue;
        }
        out.actors.push({ actorId, selector: word >>> SELECTOR_SHIFT, ...where, cell });
        const exit = EXIT_BY_ACTOR.get(actorId);
        if (exit !== undefined) out.exits.push({ exit, ...where });
    }
}

function readProps(s: Stream, n: number, cell: BkFlagNode['cell'], out: BkSetup): void {
    const at = s.skip(n * SIZES.Prop);
    for (let i = 0; i < n; i++) {
        const prop = at + i * SIZES.Prop;
        const flags = s.view.getUint32(prop + PROP_FLAGS_AT);
        if ((flags & IS_ACTOR_PROP) !== 0) throw new Error(`setup file: the prop at byte ${prop} is an actor prop, which only the running game makes`);
        if ((flags & IS_MODEL_PROP) === 0) {
            const at = prop + O['SpriteProp.position'];
            out.sprites.push({ spriteId: s.view.getUint16(prop) >>> MODEL_ID_SHIFT, position: [s.view.getInt16(at), s.view.getInt16(at + 2), s.view.getInt16(at + 4)], cell });
            continue;
        }
        const p = prop + O['ModelProp.position'];
        out.modelProps.push({
            modelId: s.view.getUint16(prop) >>> MODEL_ID_SHIFT,
            yaw: s.view.getUint8(prop + O['ModelProp.yaw']),
            roll: s.view.getUint8(prop + O['ModelProp.roll']),
            position: [s.view.getInt16(p), s.view.getInt16(p + 2), s.view.getInt16(p + 4)],
            scale: s.view.getUint8(prop + O['ModelProp.scale']),
        });
    }
}

/* code7AF80_initCubeFromFile */
function readCellProps(s: Stream, cell: BkFlagNode['cell'], out: BkSetup): void {
    if (s.next(NODES)) readNodes(s, 'nodes', cell, out);
    else if (s.next(OTHER_NODES)) readNodes(s, 'other-nodes', cell, out);
    if (s.next(PROPS)) {
        const n = cellCount(s, 'props');
        if (s.next(PROPS_START)) readProps(s, n, cell, out);
        else if (n !== 0) throw new Error(`setup file: ${n} props without their list (${s.unread()})`);
    }
}

/*
 * __code7AF80_initCubeFromFile; code7AF80_initCubeFromFile frees the cube before it reads, so a
 * second props record in a cell would replace the first: refused, as no setup file has one (the
 * ROM tests read them all)
 */
function readCell(s: Stream, cell: BkFlagNode['cell'], out: BkSetup): void {
    let read = false;
    while (!s.next(CUBE_SEPARATOR)) {
        if (s.next(CUBE_SKIP_6)) s.words(6);
        else if (s.next(CUBE_SKIP_3)) s.words(3);
        else if (s.next(CUBE_START)) {
            if (read) throw new Error(`setup file: cell ${cell.join(',')} has a second props record, which the game reads over the first`);
            read = true;
            readCellProps(s, cell, out);
        }
        else throw new Error(`setup file: a cell record starts with ${s.unread()}`);
    }
}

/* cubeList_fromFile */
function readCubes(s: Stream, out: BkSetup): void {
    if (!s.next(CUBE_BOUNDS)) throw new Error(`setup file: the cubes have no bounds (${s.unread()})`);
    const from = s.words(3);
    const to = s.words(3);
    const spans = from.map((f, axis) => {
        const t = to[axis];
        if (t === undefined) throw new Error(`setup file: the cubes' bounds have no axis ${axis}`);
        return t - f + 1;
    });
    if (spans.some(n => n < 1)) throw new Error(`setup file: cubes from ${from.join(',')} to ${to.join(',')}`);
    const axis = (v: readonly number[], i: number) => {
        const n = v[i];
        if (n === undefined) throw new Error(`setup file: the cubes' bounds have no axis ${i}`);
        return n;
    };
    /* cubeList_fromFile: x outermost, z innermost */
    for (let x = 0; x < axis(spans, 0); x++)
        for (let y = 0; y < axis(spans, 1); y++)
            for (let z = 0; z < axis(spans, 2); z++) readCell(s, [axis(from, 0) + x, axis(from, 1) + y, axis(from, 2) + z], out);
    if (!s.next(SECTION_END)) throw new Error(`setup file: the cubes don't end where they should (${s.unread()})`);
}

/** Every actor, exit, warp and flag node, model prop and sprite prop a map's setup file places, each in the order the file lists them. */
export function readSetup(bytes: Uint8Array): BkSetup {
    const s = new Stream(bytes);
    const out: BkSetup = { actors: [], warps: [], exits: [], flags: [], boundaries: [], modelProps: [], sprites: [] };
    for (;;) {
        if (s.next(SECTION_END)) throw new Error('setup file: no cubes section');
        if (s.next(SECTION_UNUSED)) continue;
        if (s.next(SECTION_CUBES)) {
            readCubes(s, out);
            return out;
        }
        throw new Error(`setup file: a section before the cubes starts with ${s.unread()}`);
    }
}
