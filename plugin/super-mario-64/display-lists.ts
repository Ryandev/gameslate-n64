/*! Derived from n64decomp/sm64 (CC0 1.0, n64decomp contributors) */
import { SYMBOLS as S } from './addresses.js';
import { resolve, type Model, type Models, type Placement, type Segments } from './level-script.js';
import type { Vec3 } from './collision.js';
import { transformRows, transformVertex, type Pose } from './objects.js';

/*
 * What an area looks like from above, for the map's colours: the triangles of the display lists
 * its geo layout draws, each with the mean colour of the texture it is drawn with. Written from
 * the decomp's geo_layout.c and the Fast3D command encodings its levels are built with (the
 * US ROM is F3D_OLD), not ported.
 *
 * The geo layout (src/engine/geo_layout.c): commands of fixed lengths, some longer by a flag;
 * GEO_BRANCH_AND_LINK and GEO_BRANCH with type 1 call another layout, GEO_BRANCH with type 0
 * jumps, GEO_RETURN and GEO_END return. GEO_OPEN_NODE hangs what follows under the last node
 * made at its depth, GEO_CLOSE_NODE goes back up. GEO_DISPLAY_LIST (0x15) draws a list where the
 * node sits, on the layer its parameter names; GEO_SCALE (0x1D) scales what hangs under it, and
 * its own list, by param / 65536 (Tiny-Huge Island's tiny island is its huge one at 0.3); a list
 * under a node that moves or turns its children (0x10..0x14, 0x1C) is left out and counted, as
 * are the lists those nodes carry themselves. A list under GEO_BILLBOARD (0x14) is a sprite the
 * game turns to face the camera (the Wing Cap tower's clouds, Tall, Tall Mountain's smileys, the
 * spheres round Bowser's first arena): it has no footprint from above, so it is left out and
 * counted apart. In an object's model, the moving nodes are animated parts, or fixed moves that
 * only ever hold animated parts in the US ROM (the castle's doors, Whomps), so they are left out
 * and counted together as transformed. GEO_RENDER_RANGE (0x0D) draws what hangs under it only
 * while the camera is between its two distances: the map is drawn as if from close by, so in an
 * object's model a range that doesn't hold distance 0 is a far stand-in for a nearer model, left
 * out and counted. GEO_SWITCH_CASE (0x0E) draws one of its children, picked by a function: in an
 * object's model it picks by the object's state (an exclamation box's colour), which the map
 * doesn't know, so its cases are left out and counted. An area's layout has no render range in
 * the US ROM, and its switches pick the room Mario is in (geo_switch_area), so every case is
 * drawn, as the map shows every room; any other range or switch there is refused. GEO_CLOSE_NODE only steps back up a depth
 * (geo_layout_cmd_close_node), so a layout may close once more than it opens as long as no node
 * follows (the castle's doors, "more close than open nodes" in the decomp).
 *
 * A display list: 8-byte commands. G_VTX loads n vertices (16 bytes each: x, y, z, flag, s, t,
 * then a colour or a normal) into a 16-entry buffer from v0; G_TRI1 draws three of them (index
 * × 10); G_DL calls (0) or jumps to (1) another list; G_ENDDL returns. The texture a triangle is
 * drawn with is the image last loaded into TMEM (G_SETTIMG then G_LOADBLOCK or G_LOADTILE), read
 * in the format and size of the render tile (G_SETTILE, G_SETTILESIZE of tile 0), while
 * G_TEXTURE has texturing on. Without a texture a triangle takes its shade: with G_LIGHTING on
 * (init_rcp turns it on) the lights' colours (G_MOVEMEM's light 1 and 2), else the mean of its
 * vertex colours.
 */

export type Rgb = readonly [number, number, number];

export interface VisualTriangle {
    corners: readonly [Vec3, Vec3, Vec3];
    /** the colour it is drawn in, before lighting and fog */
    colour: Rgb;
}

export interface AreaLook {
    triangles: VisualTriangle[];
    /** how many display lists were left out as camera-facing sprites (GEO_BILLBOARD) */
    billboarded: number;
    /** how many were left out because an object's model moves or turns them (its animated parts) */
    transformed: number;
    /** how many were left out as cases an object's state picks from (GEO_SWITCH_CASE) */
    switched: number;
    /** how many were left out as an object's far stand-ins (GEO_RENDER_RANGE not holding 0) */
    distant: number;
}

const hex = (n: number) => `0x${n.toString(16)}`;
const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/* geo commands: their length in bytes; the flagged ones grow by 4 with a display list (0x80) */
const GEO_BYTES: ReadonlyMap<number, number> = new Map([
    [0x00, 8], [0x01, 4], [0x02, 8], [0x03, 4], [0x04, 4], [0x05, 4], [0x06, 4], [0x07, 4],
    [0x08, 12], [0x09, 4], [0x0b, 4], [0x0c, 4], [0x0d, 8], [0x0e, 8], [0x0f, 20],
    [0x11, 8], [0x12, 8], [0x13, 12], [0x14, 8], [0x15, 8], [0x16, 8], [0x17, 4], [0x18, 8],
    [0x19, 8], [0x1a, 8], [0x1b, 4], [0x1c, 12], [0x1d, 8], [0x1e, 8], [0x1f, 16], [0x20, 4],
]);
const GEO = {
    CALL: 0x00,
    END: 0x01,
    BRANCH: 0x02,
    RETURN: 0x03,
    OPEN: 0x04,
    CLOSE: 0x05,
    PERSPECTIVE: 0x0a,
    RENDER_RANGE: 0x0d,
    SWITCH_CASE: 0x0e,
    TRANSLATE_ROTATE: 0x10,
    BILLBOARD: 0x14,
    DISPLAY_LIST: 0x15,
} as const;
/* nodes that move, turn or scale what hangs under them */
const GEO_TRANSFORMS: ReadonlySet<number> = new Set([0x10, 0x11, 0x12, 0x13, 0x14, 0x1c]);
/* the ones whose display list is optional, flagged 0x80 in the parameter byte */
const GEO_WITH_LIST: ReadonlySet<number> = new Set([0x10, 0x11, 0x12, 0x14, 0x1d]);
/* geo_layout_cmd_node_animated_part: a moved node that always carries a list */
const GEO_ANIMATED_PART = 0x13;
const GEO_LIST_FLAG = 0x80;
/* geo_layout_cmd_node_translation_rotation: the length by (param & 0x70) >> 4 */
const TRANSLATE_ROTATE_BYTES: readonly number[] = [16, 8, 8, 4];
const MAX_GEO_COMMANDS = 4096;

function geoLength(op: number, param: number): number {
    if (op === GEO.TRANSLATE_ROTATE) {
        const base = TRANSLATE_ROTATE_BYTES[(param >> 4) & 7];
        if (base === undefined) throw new Error(`geo layout: translate-rotate node of type ${(param >> 4) & 7}`);
        return base + (param & GEO_LIST_FLAG ? 4 : 0);
    }
    /* geo_layout_cmd_node_perspective reads a function pointer when its parameter is set */
    if (op === GEO.PERSPECTIVE) return param !== 0 ? 12 : 8;
    const base = GEO_BYTES.get(op);
    if (base === undefined) throw new Error(`geo layout: unknown command ${hex(op)}`);
    return base + (GEO_WITH_LIST.has(op) && param & GEO_LIST_FLAG ? 4 : 0);
}

/* geo_layout_cmd_node_scale: a uniform scale, param / 65536, on what hangs under it */
const GEO_SCALE = 0x1d;
const SCALE_ONE = 65536;
/* the drawing layers (sm64.h): the translucent ones blend over what is drawn below them (decals,
 * shadows, glass), so their colour isn't the ground's */
const TRANSLUCENT_LAYERS: ReadonlySet<number> = new Set([5, 6, 7]);
const LAYER_MASK = 0x0f;

/** A display list the geo layout draws, the scale it is drawn at and its layer. */
export interface GeoList {
    address: number;
    scale: number;
    layer: number;
}

/* how a node places what hangs under it: a uniform scale, a move the map doesn't follow, turned
 * to face the camera, one case of a switch the map leaves out, or drawn only from afar */
interface Placing {
    scale: number;
    moved: boolean;
    billboard: boolean;
    switched: boolean;
    distant: boolean;
}

/** What a geo layout draws: an area, or an object's model (its switches and ranges differ). */
export type GeoOf = 'area' | 'object';

/** The lists a geo layout draws, and how many it leaves out, by why. */
export interface GeoLists {
    lists: GeoList[];
    transformed: number;
    billboarded: number;
    switched: number;
    distant: number;
}

/**
 * The display lists a geo layout draws, each with the uniform scale above it; how many lists it
 * moves, turns or scales unevenly, how many it draws as camera-facing sprites, and how many are
 * switch cases picked by state (none of them returned). As geo_layout.c builds the graph, an
 * opened node's children hang under the last node made at its depth.
 */
export function geoDisplayLists(segments: Segments, geo: number, of: GeoOf): GeoLists {
    const out: GeoLists = { lists: [], transformed: 0, billboarded: 0, switched: 0, distant: 0 };
    let commands = 0;
    /* per open depth: how its parent places it, and the last node made at it */
    const root: Placing = { scale: 1, moved: false, billboard: false, switched: false, distant: false };
    const depths: Array<{ parent: Placing; last: Placing | null }> = [{ parent: root, last: null }];
    const top = () => {
        const d = depths.at(-1);
        if (!d) throw new Error(`geo layout ${hex(geo)} makes a node after closing more nodes than it opens`);
        return d;
    };
    /* a list the map leaves out, counted by why: a move first, so a moved list is still refused
     * in an area's layout whatever else is above it */
    const leaveOut = (by: Placing) => {
        if (by.moved) out.transformed++;
        else if (by.switched) out.switched++;
        else if (by.distant) out.distant++;
        else out.billboarded++;
    };
    const draw = (address: number, by: Placing, layer: number) => {
        if (by.billboard || by.moved || by.switched || by.distant) leaveOut(by);
        else out.lists.push({ address, scale: by.scale, layer });
    };
    /* how a node places what hangs under it */
    const placing = (op: number, parent: Placing, v: DataView, at: number): Placing => {
        if (op === GEO_SCALE) return { ...parent, scale: (parent.scale * v.getUint32(at + 4)) / SCALE_ONE };
        if (op === GEO.BILLBOARD) return { ...parent, billboard: true };
        if (GEO_TRANSFORMS.has(op)) return { ...parent, moved: true };
        if (op === GEO.SWITCH_CASE && of === 'object') return { ...parent, switched: true };
        if (op === GEO.SWITCH_CASE && v.getUint32(at + 4) !== S.geo_switch_area)
            throw new Error(`geo layout ${hex(geo)} switches by ${hex(v.getUint32(at + 4))}, not geo_switch_area, in an area's layout`);
        if (op === GEO.RENDER_RANGE && of === 'area') throw new Error(`geo layout ${hex(geo)} has a render range in an area's layout`);
        /* geo_process_level_of_detail: drawn while min <= distance < max */
        if (op === GEO.RENDER_RANGE && !(v.getInt16(at + 4) <= 0 && 0 < v.getInt16(at + 6))) return { ...parent, distant: true };
        return parent;
    };
    const walk = (address: number): void => {
        const bytes = resolve(segments, address);
        const v = view(bytes);
        for (let at = 0; ; ) {
            if (++commands > MAX_GEO_COMMANDS) throw new Error(`geo layout ${hex(geo)} does not end`);
            if (at + 4 > bytes.length) throw new Error(`geo layout ${hex(address)} runs past its segment`);
            const op = v.getUint8(at);
            const param = v.getUint8(at + 1);
            const length = geoLength(op, param);
            if (op === GEO.END || op === GEO.RETURN) return;
            if (op === GEO.CLOSE) {
                depths.pop();
                at += length;
                continue;
            }
            const here = top();
            if (op === GEO.CALL || (op === GEO.BRANCH && param === 1)) walk(v.getUint32(at + 4));
            else if (op === GEO.BRANCH) return walk(v.getUint32(at + 4));
            else if (op === GEO.OPEN) depths.push({ parent: here.last ?? here.parent, last: null });
            else {
                const own = placing(op, here.parent, v, at);
                here.last = own;
                if (op === GEO.DISPLAY_LIST) draw(v.getUint32(at + 4), here.parent, param & LAYER_MASK);
                else if (op === GEO_SCALE && param & GEO_LIST_FLAG) draw(v.getUint32(at + 8), own, param & LAYER_MASK);
                else if ((GEO_WITH_LIST.has(op) && param & GEO_LIST_FLAG) || op === GEO_ANIMATED_PART) leaveOut(own);
            }
            at += length;
        }
    };
    walk(geo);
    return out;
}

/* Fast3D (F3D_OLD) opcodes */
const F3D = {
    MOVEMEM: 0x03,
    VTX: 0x04,
    DL: 0x06,
    TRI1: 0xbf,
    TEXTURE: 0xbb,
    ENDDL: 0xb8,
    SETGEOMETRYMODE: 0xb7,
    CLEARGEOMETRYMODE: 0xb6,
    SETTILESIZE: 0xf2,
    LOADBLOCK: 0xf3,
    LOADTILE: 0xf4,
    SETTILE: 0xf5,
    SETTIMG: 0xfd,
} as const;
/* commands that change nothing the map reads: the other modes, combiner, fog and primitive
 * colours (colour is taken before combining: README, Limitations), syncs and G_MOVEWORD (the
 * light count, fog and segment words). Any other command throws. */
const IGNORED: ReadonlySet<number> = new Set([0xb9, 0xba, 0xbc, 0xe6, 0xe7, 0xe8, 0xf8, 0xfa, 0xfb, 0xfc]);
const G_LIGHTING = 0x00020000;
const RENDER_TILE = 0;
const VERTEX_BUFFER = 16;
const VERTEX_BYTES = 16;
const TRI_INDEX_SCALE = 10;
/* gsSPLight(l, n): G_MOVEMEM to G_MV_L0 + (n - 1) × 2; light 1 is the diffuse light and
 * light 2 the ambient one in the levels' one-light setups (gsSPNumLights(NUMLIGHTS_1)) */
const MV_LIGHT_1 = 0x86;
const MV_LIGHT_2 = 0x88;
const MAX_DL_COMMANDS = 1 << 16;

interface Texture {
    address: number;
    fmt: number;
    siz: number;
    width: number;
    height: number;
}

interface Vertex {
    at: Vec3;
    rgb: Rgb;
}

/* where a list's vertex lands in the world */
type Place = (v: Vec3) => Vec3;

interface DlState {
    /** the geo layout's scale on the list, then the object's pose, if an object draws it */
    place: Place;
    vertices: Array<Vertex | undefined>;
    image: number;
    loaded: number | null;
    tile: { fmt: number; siz: number; width: number; height: number };
    texturing: boolean;
    lighting: boolean;
    /* none until the list loads them */
    diffuse: Rgb | null;
    ambient: Rgb | null;
}

const clamp = (n: number) => Math.min(255, Math.max(0, Math.round(n)));

/** The colour of each texture, decoded once per run; null for one with nothing opaque. */
export type TextureColours = Map<string, Rgb | null>;

/**
 * An area's display lists, run as the RSP would, as coloured triangles. Lists on a translucent
 * layer are left out: they blend over the ground (BoB's tree shadows are black discs of soft
 * alpha), so their own colour isn't what the player sees there.
 */
export function lookOf(segments: Segments, geo: number, colours: TextureColours = new Map()): AreaLook {
    const look = drawGeo(segments, geo, 'area', colours, scale => v => [v[0] * scale, v[1] * scale, v[2] * scale]);
    /* none in the US ROM: a list the area would have to leave out is refused, not dropped */
    if (look.transformed > 0) throw new Error(`geo layout ${hex(geo)} moves or turns ${look.transformed} display lists, which the map doesn't follow`);
    return look;
}

/*
 * The scenery a level draws as objects rather than in its area's geo layout: a static object
 * (bhvStaticObject, whose script only sets OBJ_FLAG_UPDATE_GFX_POS_AND_ANGLE and breaks) is
 * drawn with its model where it spawns, turned by its angles. Castle Grounds' castle above the
 * roof, its central tower, is one (special_level_geo_03); the area's own lists stop at the roof.
 */

/** An object drawn with a model id, placed by a pose (objects.ts). */
export interface ModelledObject {
    model: number;
    pose: Pose;
}

/*
 * Solid objects (objects.ts) are drawn too, at the pose their collision is placed by: where they
 * spawn, so one that moves (Rainbow Ride's swings, Whomp's Fortress's sliding platforms) is
 * drawn where it starts (README, Limitations). Their animated parts (a Whomp's body, the
 * castle's doors), their models' state-picked cases (an exclamation box's colour) and far
 * stand-ins are left out and counted.
 */

/* MODEL_NONE: an object spawned with it has no graph node (gLoadedGraphNodes[0] is never
 * loaded), so the game draws nothing for it (Jolly Roger Bay's sunken-ship collision objects) */
const MODEL_NONE = 0;

/** The static objects an area places, each with its model, at its spawn pose. */
export function staticObjects(placements: readonly Placement[]): ModelledObject[] {
    return placements.filter(p => p.behaviour === S.bhvStaticObject).map(p => ({ model: p.model, pose: { position: [...p.position], angles: [...p.angles], scale: 1 } }));
}

/**
 * The triangles of objects, each drawn with what its model id was loaded as (`models`: a geo
 * layout, or one display list on a layer) placed by its pose: the game's object matrix
 * (mtxf_rotate_zxy_and_translate, with the scale), as its collision uses it.
 */
export function objectsLook(objects: readonly ModelledObject[], models: Models, segments: Segments, colours: TextureColours = new Map()): AreaLook {
    const look: AreaLook = { triangles: [], billboarded: 0, transformed: 0, switched: 0, distant: 0 };
    for (const { model, pose } of objects) {
        if (model === MODEL_NONE) continue;
        const loaded = models.get(model);
        if (!loaded) throw new Error(`an object at ${pose.position.join(', ')} is drawn with model ${model}, which the level doesn't load`);
        const rows = transformRows(pose);
        const drawn = drawModel(segments, loaded, colours, scale => v => transformVertex(rows, [v[0] * scale, v[1] * scale, v[2] * scale]));
        for (const t of drawn.triangles) look.triangles.push(t);
        look.billboarded += drawn.billboarded;
        look.transformed += drawn.transformed;
        look.switched += drawn.switched;
        look.distant += drawn.distant;
    }
    return look;
}

function drawModel(segments: Segments, model: Model, colours: TextureColours, placeAt: (scale: number) => Place): AreaLook {
    switch (model.kind) {
        case 'geo':
            return drawGeo(segments, model.address, 'object', colours, placeAt);
        case 'list':
            return { triangles: drawLists(segments, [{ address: model.address, scale: 1, layer: model.layer }], colours, placeAt), billboarded: 0, transformed: 0, switched: 0, distant: 0 };
    }
}

/** A geo layout's display lists run as coloured triangles, each vertex placed by `placeAt` its list's scale. */
function drawGeo(segments: Segments, geo: number, of: GeoOf, colours: TextureColours, placeAt: (scale: number) => Place): AreaLook {
    const { lists, ...leftOut } = geoDisplayLists(segments, geo, of);
    return { triangles: drawLists(segments, lists, colours, placeAt), ...leftOut };
}

/** Display lists run as the RSP would, as coloured triangles; those on a translucent layer are left out. */
function drawLists(segments: Segments, lists: readonly GeoList[], colours: TextureColours, placeAt: (scale: number) => Place): VisualTriangle[] {
    const triangles: VisualTriangle[] = [];
    const state: DlState = {
        place: placeAt(1),
        vertices: [],
        image: 0,
        loaded: null,
        tile: { fmt: 0, siz: 0, width: 0, height: 0 },
        texturing: false,
        lighting: true,
        diffuse: null,
        ambient: null,
    };
    let commands = 0;
    /* the colour a triangle is drawn in; null when its texture has nothing opaque */
    const colourNow = (corners: readonly Vertex[], address: number): Rgb | null => {
        if (state.texturing && state.loaded !== null) {
            const t: Texture = { address: state.loaded, ...state.tile };
            const key = `${t.address}:${t.fmt}:${t.siz}:${t.width}x${t.height}`;
            if (colours.has(key)) return colours.get(key) ?? null;
            const c = textureColour(resolve(segments, t.address), t);
            colours.set(key, c);
            return c;
        }
        if (state.lighting) {
            const { diffuse, ambient } = state;
            if (!diffuse || !ambient) throw new Error(`display list ${hex(address)} draws a lit triangle before loading its lights`);
            return [clamp(diffuse[0] + ambient[0]), clamp(diffuse[1] + ambient[1]), clamp(diffuse[2] + ambient[2])];
        }
        const mean = (k: 0 | 1 | 2) => clamp(corners.reduce((sum, c) => sum + c.rgb[k], 0) / corners.length);
        return [mean(0), mean(1), mean(2)];
    };
    const run = (address: number): void => {
        const bytes = resolve(segments, address);
        const v = view(bytes);
        for (let at = 0; ; at += 8) {
            if (++commands > MAX_DL_COMMANDS) throw new Error(`display list ${hex(address)} does not end`);
            if (at + 8 > bytes.length) throw new Error(`display list ${hex(address)} runs past its segment`);
            const w0 = v.getUint32(at);
            const w1 = v.getUint32(at + 4);
            const op = w0 >>> 24;
            if (op === F3D.ENDDL) return;
            if (op === F3D.DL) {
                if (((w0 >>> 16) & 0xff) === 1) return run(w1);
                run(w1);
            } else if (op === F3D.VTX) loadVertices(segments, state, w0, w1);
            else if (op === F3D.TRI1) {
                const corners = [(w1 >>> 16) & 0xff, (w1 >>> 8) & 0xff, w1 & 0xff].map(n => {
                    const i = n / TRI_INDEX_SCALE;
                    const vertex = Number.isInteger(i) ? state.vertices[i] : undefined;
                    if (!vertex) throw new Error(`display list ${hex(address)}: a triangle uses vertex ${i}, which isn't loaded`);
                    return vertex;
                });
                const [a, b, c] = corners;
                const colour = colourNow(corners, address);
                if (a && b && c && colour) triangles.push({ corners: [a.at, b.at, c.at], colour });
            } else if (!applyState(state, op, w0, w1, segments) && !IGNORED.has(op)) throw new Error(`display list ${hex(address)}: command ${hex(op)}, which the map doesn't read`);
        }
    };
    for (const list of lists) {
        if (TRANSLUCENT_LAYERS.has(list.layer)) continue;
        state.place = placeAt(list.scale);
        run(list.address);
    }
    return triangles;
}

function loadVertices(segments: Segments, state: DlState, w0: number, w1: number): void {
    const count = ((w0 >>> 20) & 0xf) + 1;
    const first = (w0 >>> 16) & 0xf;
    if (first + count > VERTEX_BUFFER) throw new Error(`G_VTX loads vertices ${first}..${first + count - 1}, past the buffer's ${VERTEX_BUFFER}`);
    const v = view(resolve(segments, w1));
    for (let i = 0; i < count; i++) {
        const o = i * VERTEX_BYTES;
        if (o + VERTEX_BYTES > v.byteLength) throw new Error(`G_VTX at ${hex(w1)} runs past its segment`);
        state.vertices[first + i] = {
            at: state.place([v.getInt16(o), v.getInt16(o + 2), v.getInt16(o + 4)]),
            rgb: [v.getUint8(o + 12), v.getUint8(o + 13), v.getUint8(o + 14)],
        };
    }
}

/** Applies a state command; false when `op` isn't one. */
function applyState(state: DlState, op: number, w0: number, w1: number, segments: Segments): boolean {
    if (op === F3D.SETTIMG) state.image = w1;
    else if (op === F3D.LOADBLOCK || op === F3D.LOADTILE) state.loaded = state.image;
    else if (op === F3D.SETTILE) {
        if (((w1 >>> 24) & 7) === RENDER_TILE) state.tile = { ...state.tile, fmt: (w0 >>> 21) & 7, siz: (w0 >>> 19) & 3 };
    } else if (op === F3D.SETTILESIZE) {
        if (((w1 >>> 24) & 7) !== RENDER_TILE) return true;
        /* 10.2 fixed point corners */
        const [uls, ult, lrs, lrt] = [(w0 >>> 12) & 0xfff, w0 & 0xfff, (w1 >>> 12) & 0xfff, w1 & 0xfff];
        state.tile = { ...state.tile, width: ((lrs - uls) >> 2) + 1, height: ((lrt - ult) >> 2) + 1 };
    } else if (op === F3D.TEXTURE) state.texturing = (w0 & 0xff) !== 0;
    else if (op === F3D.SETGEOMETRYMODE) state.lighting ||= (w1 & G_LIGHTING) !== 0;
    else if (op === F3D.CLEARGEOMETRYMODE) state.lighting &&= (w1 & G_LIGHTING) === 0;
    else if (op === F3D.MOVEMEM) {
        const index = (w0 >>> 16) & 0xff;
        if (index !== MV_LIGHT_1 && index !== MV_LIGHT_2) return true;
        const l = view(resolve(segments, w1));
        const rgb: Rgb = [l.getUint8(0), l.getUint8(1), l.getUint8(2)];
        if (index === MV_LIGHT_1) state.diffuse = rgb;
        else state.ambient = rgb;
    } else return false;
    return true;
}

/* image formats and texel sizes (G_IM_FMT_*, G_IM_SIZ_*) */
const FMT = { RGBA: 0, CI: 2, IA: 3, I: 4 } as const;
const SIZ = { B4: 0, B8: 1, B16: 2, B32: 3 } as const;

type Texel = readonly [r: number, g: number, b: number, alpha: number];

/** One texel's colour and alpha (0..1), by format. */
function texelReader(v: DataView, t: Texture): (i: number) => Texel {
    const byte = (i: number) => v.getUint8(i);
    const nibble = (i: number) => (byte(i >> 1) >> (i & 1 ? 0 : 4)) & 0xf;
    if (t.fmt === FMT.RGBA && t.siz === SIZ.B16)
        return i => {
            const c = v.getUint16(i * 2);
            return [((c >> 11) & 31) * (255 / 31), ((c >> 6) & 31) * (255 / 31), ((c >> 1) & 31) * (255 / 31), c & 1];
        };
    if (t.fmt === FMT.RGBA && t.siz === SIZ.B32) return i => [byte(i * 4), byte(i * 4 + 1), byte(i * 4 + 2), byte(i * 4 + 3) / 255];
    if (t.fmt === FMT.IA && t.siz === SIZ.B16) return i => [byte(i * 2), byte(i * 2), byte(i * 2), byte(i * 2 + 1) / 255];
    if (t.fmt === FMT.IA && t.siz === SIZ.B8)
        return i => {
            const n = byte(i);
            return [(n >> 4) * 17, (n >> 4) * 17, (n >> 4) * 17, (n & 15) / 15];
        };
    if (t.fmt === FMT.IA && t.siz === SIZ.B4)
        return i => {
            const n = nibble(i);
            return [(n >> 1) * (255 / 7), (n >> 1) * (255 / 7), (n >> 1) * (255 / 7), n & 1];
        };
    if (t.fmt === FMT.I && t.siz === SIZ.B8) return i => [byte(i), byte(i), byte(i), 1];
    if (t.fmt === FMT.I && t.siz === SIZ.B4) return i => [nibble(i) * 17, nibble(i) * 17, nibble(i) * 17, 1];
    throw new Error(`a texture in format ${t.fmt}, size ${t.siz}, which the map doesn't read`);
}

const TEXEL_BITS = [4, 8, 16, 32];

/** A texture's mean colour, weighted by its texels' alpha; null when none is opaque at all. */
export function textureColour(bytes: Uint8Array, t: Texture): Rgb | null {
    const texels = t.width * t.height;
    const bits = TEXEL_BITS[t.siz];
    if (texels <= 0 || bits === undefined) throw new Error(`a texture of ${t.width} × ${t.height} texels`);
    if ((texels * bits) / 8 > bytes.length) throw new Error(`a ${t.width} × ${t.height} texture runs past its segment`);
    const read = texelReader(view(bytes), t);
    let [r, g, b, weight] = [0, 0, 0, 0];
    for (let i = 0; i < texels; i++) {
        const [tr, tg, tb, a] = read(i);
        r += tr * a;
        g += tg * a;
        b += tb * a;
        weight += a;
    }
    if (weight === 0) return null;
    return [clamp(r / weight), clamp(g / weight), clamp(b / weight)];
}
