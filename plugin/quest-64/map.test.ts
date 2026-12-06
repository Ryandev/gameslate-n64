import fs from 'node:fs';
import { AssetOutputSchema, LocationMetaSchema, selectMapLayer, worldToMapPoint, type LocationMapConfig } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { OFFSETS as O, SIZES } from './addresses.js';
import { q64Extractor } from './assets.js';
import { COLOURS, mapToLocation } from './map.js';
import { Q64_MAPS } from './maps.js';
import { MAP_TABLE_VRAM, readMapSubmaps, type Point, type Submap } from './walls.js';
import { readRom, type Rom } from '../rom.js';

const file = (name: string, bytes: Uint8Array) => ({
    name,
    size: bytes.length,
    read: (offset: number, length: number) => bytes.subarray(offset, offset + length),
});

const romOf = (vram: number) => vram - 0x80000450 + 0x1050;
const FILE_ROM = 0x60000;
const LOAD = 0x80200000;

interface SyntheticSubmap {
    walls: Point[][];
    doors: Array<{ x: number; z: number; map: number; submap: number }>;
}

/* A ROM holding one map's file at MAP_TABLE_VRAM's entry `map`, laid out as the game's loader
 * reads it: MapData → walls entries (points, indices, polylines, count) and submap data → doors. */
function syntheticRom(map: number, submaps: SyntheticSubmap[], code = true): Rom {
    const bytes = new Uint8Array(0x80000);
    const v = new DataView(bytes.buffer);
    v.setUint32(0, 0x80371240);
    bytes.set([...'NETE'].map(c => c.charCodeAt(0)), 0x3b);
    if (code) {
        v.setUint32(romOf(0x8000bd48), 0x3c0f8005);
        v.setUint32(romOf(0x8000bd58), 0x25ef4f10);
    }
    let at = 0;
    const alloc = (n: number) => {
        const off = at;
        at += (n + 3) & ~3;
        return off;
    };
    const ptr = (off: number) => LOAD + off;
    const put32 = (off: number, value: number) => v.setUint32(FILE_ROM + off, value >>> 0);
    const wallEntries = alloc(submaps.length * 0x10);
    const submapData = alloc(submaps.length * SIZES.unkSubmapData);
    submaps.forEach((s, i) => {
        const points = s.walls.flat();
        const pts = alloc(points.length * 8);
        points.forEach(([x, z], k) => {
            v.setFloat32(FILE_ROM + pts + k * 8, x);
            v.setFloat32(FILE_ROM + pts + k * 8 + 4, z);
        });
        const idx = alloc(points.length * 4);
        points.forEach((_, k) => put32(idx + k * 4, k));
        const lines = alloc(s.walls.length * 8);
        let start = 0;
        s.walls.forEach((l, k) => {
            put32(lines + k * 8, start);
            put32(lines + k * 8 + 4, l.length - 1);
            start += l.length;
        });
        const e = wallEntries + i * 0x10;
        put32(e, ptr(pts));
        put32(e + 4, ptr(idx));
        put32(e + 8, ptr(lines));
        put32(e + 12, s.walls.length);
        const doors = alloc(s.doors.length * 0x24);
        s.doors.forEach((d, k) => {
            const o = FILE_ROM + doors + k * 0x24;
            v.setFloat32(o, d.x);
            v.setFloat32(o + 4, d.z);
            v.setUint16(o + 30, d.map);
            v.setUint16(o + 32, d.submap);
        });
        const sd = submapData + i * SIZES.unkSubmapData;
        put32(sd + O['unkSubmapData.unk4'], ptr(doors));
        put32(sd + O['unkSubmapData.unk8'], s.doors.length);
    });
    const entry = romOf(MAP_TABLE_VRAM) + map * SIZES.MapData;
    v.setUint32(entry + O['MapData.rom_start'], FILE_ROM);
    v.setUint32(entry + O['MapData.rom_end'], FILE_ROM + at);
    v.setUint32(entry + O['MapData.map_ram_ptr'], LOAD);
    v.setUint32(entry + O['MapData.submap_data'], ptr(submapData));
    v.setUint32(entry + O['MapData.unk2C'], ptr(wallEntries));
    v.setInt32(entry + O['MapData.num_submaps'], submaps.length);
    return readRom(file('q64.z64', bytes));
}

const ROOM: Point[] = [[60, -40], [60, 40], [-60, 40], [-60, -40], [60, -40]];
const PILLAR: Point[] = [[31, 11], [31, -11], [41, -11], [41, 11], [31, 11]];
const TWO_AREAS: SyntheticSubmap[] = [
    { walls: [ROOM, PILLAR], doors: [{ x: -47, z: 34, map: 13, submap: 1 }] },
    { walls: [[[0, 0], [500, 0], [500, 300]]], doors: [{ x: 0, z: 238, map: 0, submap: 1 }, { x: 10, z: 10, map: 13, submap: 0 }] },
];

describe('Quest 64 walls (func_8000FCBC, func_8000FDE0)', () => {
    it("reads each submap's polylines and doors as the game walks them", () => {
        const submaps = readMapSubmaps(syntheticRom(13, TWO_AREAS), 13, 'Monastery');
        expect(submaps).toEqual(TWO_AREAS);
    });

    it("refuses a ROM whose code doesn't load the table from there", () => {
        expect(() => readMapSubmaps(syntheticRom(13, TWO_AREAS, false), 13, 'Monastery')).toThrow(/map table/);
    });

    it("refuses a pointer outside the map's file", () => {
        const rom = syntheticRom(13, TWO_AREAS);
        rom.view.setUint32(romOf(MAP_TABLE_VRAM) + 13 * SIZES.MapData + O['MapData.unk2C'], LOAD + 0x100000);
        expect(() => readMapSubmaps(rom, 13, 'Monastery')).toThrow(/outside its file/);
    });

    it("refuses a count that isn't one", () => {
        const rom = syntheticRom(13, TWO_AREAS);
        rom.view.setInt32(romOf(MAP_TABLE_VRAM) + 13 * SIZES.MapData + O['MapData.num_submaps'], -1);
        expect(() => readMapSubmaps(rom, 13, 'Monastery')).toThrow(/isn't a count/);
    });
});

describe('Quest 64 map layers', () => {
    const { drawings, location } = mapToLocation({ id: 'monastery', map: 13, name: 'Monastery' }, TWO_AREAS);
    const config = location.map as LocationMapConfig;

    it('builds a valid location with a floorplan per submap', () => {
        expect(LocationMetaSchema.safeParse(location).success).toBe(true);
        expect(drawings.map(d => d.id)).toEqual(['monastery-area-1', 'monastery-area-2']);
        for (const d of drawings) expect(AssetOutputSchema.safeParse({ kind: 'floorplan', ...d }).success).toBe(true);
    });

    /* lesson from Star Fox 64: a roomId without a layer silently falls back to another layer */
    it('puts every submap the reader can report in exactly one layer', () => {
        TWO_AREAS.forEach((_, s) => {
            expect(config.layers.filter(l => l.rooms.includes(s))).toHaveLength(1);
            expect(selectMapLayer(config, { x: 0, y: 0, z: 0, headingDeg: 0, roomId: s }, null, 0).layerId).toBe(`monastery-area-${s + 1}`);
        });
    });

    it('places a wall point where the drawing draws it', () => {
        const layer = config.layers[0];
        if (!layer) throw new Error('no layer');
        const path = drawings[0]?.drawing.layers[0]?.paths[0] ?? '';
        const [u, v] = path.slice(1).split('L')[0]?.split(' ').map(Number) ?? [];
        const p = worldToMapPoint(layer, { x: 60, y: 0, z: -40, headingDeg: 0 });
        expect(p.u).toBeCloseTo(u ?? NaN, 0);
        expect(p.v).toBeCloseTo(v ?? NaN, 0);
    });

    it.each([
        /* Brian walks along (sin θ, cos θ) in x/z; the drawing has x right and z down */
        [0, 180],
        [90, 90],
        [180, 0],
        [-90, 270],
    ])('turns a heading of %i° to %i° clockwise from up', (headingDeg, screen) => {
        const layer = config.layers[0];
        if (!layer) throw new Error('no layer');
        expect(worldToMapPoint(layer, { x: 0, y: 0, z: 0, headingDeg }).screenHeadingDeg).toBeCloseTo(screen);
    });

    it('names each door by where it leads, skipping self-loop warps', () => {
        const withSelfLoop: SyntheticSubmap[] = [
            TWO_AREAS[0] as SyntheticSubmap,
            {
                walls: (TWO_AREAS[1] as SyntheticSubmap).walls,
                doors: [
                    ...(TWO_AREAS[1] as SyntheticSubmap).doors,
                    /* Dindom Dries sandstorm / Houses Limelin self-loop warps target their own (map, submap) */
                    { x: 50, z: 50, map: 13, submap: 1 },
                ],
            },
        ];
        const built = mapToLocation({ id: 'monastery', map: 13, name: 'Monastery' }, withSelfLoop);
        expect(built.location.map?.layers[1]?.landmarks.map(l => [l.label, l.kind])).toEqual([
            ['To Melrode', 'exit'],
            ['To Area 1', 'exit'],
            ['Map corner', 'calibration'],
        ]);
    });

    it('names a one-submap map after itself', () => {
        const one = mapToLocation({ id: 'holy-plain', map: 2, name: 'Holy Plain' }, [TWO_AREAS[0] as Submap]);
        expect(one.drawings.map(d => d.id)).toEqual(['holy-plain']);
        expect(one.location.map?.layers[0]?.name).toBe('Holy Plain');
    });

    it('fills the walkable floor and carves out interior obstacles via evenodd loops', () => {
        const floorLayer = drawings[0]?.drawing.layers.find(l => l.fill === COLOURS.floor);
        expect(floorLayer?.fillRule).toBe('evenodd');
        const loops = (floorLayer?.paths[0] ?? '')
            .split('Z')
            .filter(Boolean)
            .map(seg =>
                seg
                    .replace(/^M/, '')
                    .split('L')
                    .map(pair => pair.trim().split(' ').map(Number) as Point),
            );
        expect(loops).toHaveLength(2);
        const insideEvenOdd = ([u, v]: Point) => {
            let inside = false;
            for (const pts of loops) {
                for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
                    const [xi, yi] = pts[i] as Point;
                    const [xj, yj] = pts[j] as Point;
                    if (yi > v !== yj > v && u < ((xj - xi) * (v - yi)) / (yj - yi) + xi) inside = !inside;
                }
            }
            return inside;
        };
        const layer = config.layers[0];
        if (!layer) throw new Error('no layer');
        const walkable = worldToMapPoint(layer, { x: 0, y: 0, z: 0, headingDeg: 0 });
        const inPillar = worldToMapPoint(layer, { x: 36, y: 0, z: 0, headingDeg: 0 });
        expect(insideEvenOdd([walkable.u, walkable.v])).toBe(true);
        expect(insideEvenOdd([inPillar.u, inPillar.v])).toBe(false);
        expect(insideEvenOdd([5, 5])).toBe(false);
    });

    /*
     * Two open chains whose ends meet at the popped chain's head: B's end exactly (snapped, so its
     * copy is dropped) and B's start a pixel off A's tail, which then closes the loop. 952 world
     * units fill the 952-pixel square, so a pixel is the world point plus the 24-pixel padding.
     */
    it("joins a chain onto the popped one's head, whichever way it runs", () => {
        const a: Point[] = [[0, 0], [952, 0], [952, 952]];
        const b: Point[] = [[951, 952], [0, 952], [0, 0]];
        const floorOf = (walls: Point[][]) =>
            mapToLocation({ id: 'joins', map: 13, name: 'Joins' }, [{ walls, doors: [] }]).drawings[0]?.drawing.layers.find(
                l => l.fill === COLOURS.floor,
            )?.paths;
        const square = ['M975 976L24 976L24 24L976 24Z'];
        expect(floorOf([b, a])).toEqual(square);
        expect(floorOf([[...b].reverse(), a])).toEqual(square);
    });
});

const ROM_PATH = process.env.Q64_ROM;
/* Brian stops this far from a wall (the Abbott's chamber: x -56.4 against the wall at -60) */
const BRIAN_RADIUS = 3.6;
const RAYS = 8;
/* farther than any map is wide */
const REACH = 20000;
const LIVE_SAMPLES: Array<[number, number, number, number]> = [
    /* map, submap, x, z: read live in RetroArch (mupen64plus-next, angrylion) on 2026-12-01 */
    [13, 17, -56.4, -0.39],
];

/* distance from a point to a segment */
function segDist([px, pz]: Point, [ax, az]: Point, [bx, bz]: Point): number {
    const [vx, vz] = [bx - ax, bz - az];
    const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz || 1)));
    return Math.hypot(px - ax - t * vx, pz - az - t * vz);
}

/* whether a ray from p hits a wall within `reach` */
function rayHits(p: Point, angle: number, walls: readonly Point[][], reach: number): boolean {
    const q: Point = [p[0] + Math.sin(angle) * reach, p[1] + Math.cos(angle) * reach];
    const cross = (o: Point, a: Point, b: Point) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    return walls.some(l =>
        l.slice(1).some((b, i) => {
            const a = l[i] as Point;
            return cross(a, b, p) > 0 !== cross(a, b, q) > 0 && cross(p, q, a) > 0 !== cross(p, q, b) > 0;
        }),
    );
}

describe.runIf(ROM_PATH)('a US ROM', () => {
    let rom: Rom | null = null;
    let bytes = new Uint8Array();
    beforeAll(() => {
        bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        rom = readRom(file('q64.z64', bytes));
    });

    it('builds every map, a layer for every submap', () => {
        const extractor = q64Extractor();
        const list = extractor.listAssets([file('q64.z64', bytes)], 'files');
        expect(list.assets).toHaveLength(Q64_MAPS.size);
        for (const asset of list.assets) {
            const outputs = extractor.buildAsset(asset.id, [file('q64.z64', bytes)]);
            for (const output of outputs) expect(AssetOutputSchema.safeParse(output).success).toBe(true);
            const location = outputs.find(o => o.kind === 'location');
            const layers = location?.kind === 'location' ? (location.location.map?.layers ?? []) : [];
            const rooms = layers.flatMap(l => l.rooms).sort((a, b) => a - b);
            expect(rooms).toEqual(Array.from({ length: layers.length }, (_, i) => i));
        }
    });

    /*
     * Brian's position read live in RetroArch (mupen64plus-next, angrylion) on 2026-12-01, walking
     * a new game from the Abbott's chamber out of the monastery: [map, submap, x, z]. Each lands
     * in the walled space of its submap: clear of every wall by Brian's radius (he stops 3.6 short
     * of one), with walls all round.
     */
    it.each(LIVE_SAMPLES)('places Brian at map %i, area %i (%f, %f) inside its walls', (map, submap, x, z) => {
        const walls = readMapSubmaps(rom as Rom, map, `map ${map}`)[submap]?.walls ?? [];
        const p: Point = [x, z];
        const nearest = Math.min(...walls.flatMap(l => l.slice(1).map((b, i) => segDist(p, l[i] as Point, b))));
        expect(nearest).toBeGreaterThan(BRIAN_RADIUS - 0.1);
        for (let k = 0; k < RAYS; k++) expect(rayHits(p, (k * 2 * Math.PI) / RAYS, walls, REACH)).toBe(true);
    });

    /* gSaveSpawnLocationTbl (0x80054048, 17 SaveSpawnLocation entries in 33D0.h: u16 map, u16 submap,
     * f32 x, f32 z, f32 yrot): every inn/save-point spawn across Celtland must sit inside the walled
     * interior of its submap and clear of every wall. */
    it('places all 17 gSaveSpawnLocationTbl inn spawns inside their submap walls', () => {
        const r = rom as Rom;
        const base = romOf(0x80054048);
        for (let i = 0; i < 17; i++) {
            const o = base + i * 16;
            const map = r.view.getUint16(o);
            const submap = r.view.getUint16(o + 2);
            const p: Point = [r.view.getFloat32(o + 4), r.view.getFloat32(o + 8)];
            const walls = readMapSubmaps(r, map, `map ${map}`)[submap]?.walls ?? [];
            const nearest = Math.min(...walls.flatMap(l => l.slice(1).map((b, j) => segDist(p, l[j] as Point, b))));
            expect(nearest, `inn ${i} (map ${map} submap ${submap})`).toBeGreaterThan(BRIAN_RADIUS - 0.1);
            for (let k = 0; k < RAYS; k++) {
                expect(rayHits(p, (k * 2 * Math.PI) / RAYS, walls, REACH), `inn ${i} ray ${k}`).toBe(true);
            }
        }
    });
});
