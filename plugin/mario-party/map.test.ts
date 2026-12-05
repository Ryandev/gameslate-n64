import fs from 'node:fs';
import { AssetOutputSchema, LocationMetaSchema, worldToMapPoint, type LocationMapConfig, type MapLayer } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { mp1Extractor } from './assets.js';
import { BOARDS, getBoard } from './data.js';
import { boardToLocation, chainJoins, chainSteps, PLAYER_STANDOFF_WORLD, SPACE_FILLS, walkedChains } from './map.js';
import { encodeBoardSpaces, type TestSpace } from './spaces.encode.js';
import { MP1_MAINFS, parseBoardSpaces, readBoardSpaces, SPACE_TYPE, type Mp1BoardSpaces } from './spaces.js';
import { readMainfsFile } from '../hudson-mainfs.js';
import { readRom, type Rom } from '../rom.js';
import type { Vec3 } from '../topdown.js';

const file = (name: string, bytes: Uint8Array) => ({
    name,
    size: bytes.length,
    read: (offset: number, length: number) => bytes.subarray(offset, offset + length),
});

const board = (spaces: TestSpace[], chains: number[][]): Mp1BoardSpaces => parseBoardSpaces(encodeBoardSpaces(spaces, chains), 'test');

const layerOf = (location: { map?: unknown }): MapLayer => {
    const map = LocationMetaSchema.parse(location).map;
    const layer = map?.layers[0];
    if (!layer) throw new Error('no layer');
    return layer;
};

/* A hand-made board, raw units (×5 in the world): a path of five spaces 30 apart ending on an
 * invisible corner 60 from the next chain, which returns to the Start; chain 2 is a list (it jumps
 * 300 to space 7) and must not be drawn as a path. */
const LOOP: TestSpace[] = [
    { type: SPACE_TYPE.start, raw: [0, 0, 0] },
    { type: SPACE_TYPE.blue, raw: [30, 0, 0] },
    { type: SPACE_TYPE.red, raw: [60, 0, 0] },
    { type: SPACE_TYPE.star, raw: [60, 0, 30] },
    { type: SPACE_TYPE.invisible, raw: [60, 0, 60] },
    { type: SPACE_TYPE.happening, raw: [60, 0, 120] },
    { type: SPACE_TYPE.bowser, raw: [0, 0, 120] },
    { type: SPACE_TYPE.invisible, raw: [-200, 0, -200] },
];
const CHAINS = [
    [0, 1, 2, 3, 4],
    [5, 6, 0],
    [3, 7, 1],
];

describe('Mario Party board paths', () => {
    it('draws chains whose steps are steps, not the lists a board keeps as chains', () => {
        const b = board(LOOP, CHAINS);
        expect(walkedChains(b)).toEqual([
            [0, 1, 2, 3, 4],
            [5, 6, 0],
        ]);
    });

    it('takes each step once, in the direction it is walked', () => {
        expect(chainSteps([[0, 1, 2], [2, 1, 3], [4]])).toEqual([
            [0, 1],
            [1, 2],
            [1, 3],
        ]);
    });

    it("joins a chain's loose end to the nearest space of another chain within reach", () => {
        const b = board(LOOP, CHAINS);
        /* chain 0 ends at 4, 300 world from 5 and 424 from the Start; chain 1 ends on the Start itself */
        expect(chainJoins(b, walkedChains(b))).toEqual([[4, 5]]);
        const apart = (gap: number) =>
            board(
                [0, 30, 30 + gap, 60 + gap].map((x): TestSpace => ({ type: SPACE_TYPE.blue, raw: [x, 0, 0] })),
                [
                    [0, 1],
                    [2, 3],
                ],
            );
        /* 500 world is 100 raw */
        expect(chainJoins(apart(100), [[0, 1], [2, 3]])).toEqual([[1, 2]]);
        expect(chainJoins(apart(101), [[0, 1], [2, 3]])).toEqual([]);
    });
});

describe('Mario Party board map', () => {
    const spec = getBoard(0);
    const b = board(LOOP, CHAINS);
    const { drawing, location } = boardToLocation(spec, b);

    it('builds a schema-valid drawing and location under the board slug', () => {
        expect(() => AssetOutputSchema.parse({ kind: 'floorplan', id: spec.slug, drawing })).not.toThrow();
        expect(() => LocationMetaSchema.parse(location)).not.toThrow();
        expect(layerOf(location).svg).toBe('maps/dks-jungle-adventure.svg');
    });

    it('draws one token per visible space, in its kind, and none for invisible ones', () => {
        const tokens = drawing.layers.filter(l => l.fill !== undefined);
        expect(tokens.flatMap(l => l.paths)).toHaveLength(LOOP.filter(s => s.type !== SPACE_TYPE.invisible).length);
        for (const type of [SPACE_TYPE.start, SPACE_TYPE.blue, SPACE_TYPE.red, SPACE_TYPE.star, SPACE_TYPE.happening, SPACE_TYPE.bowser])
            expect(tokens.find(l => l.fill === SPACE_FILLS[type])?.paths).toHaveLength(1);
        expect(new Set(Object.values(SPACE_FILLS)).size).toBe(Object.keys(SPACE_FILLS).length);
    });

    it('pins the Start and each Star space', () => {
        expect(layerOf(location).landmarks.filter(l => l.kind !== 'calibration').map(l => [l.label, l.world])).toEqual([
            ['Start', [0, 0, 0]],
            ['Star space 1', [300, 0, 150]],
        ]);
    });

    it('puts a player standing on a space on its token, and a waiting one still on the drawing', () => {
        const layer = layerOf(location);
        const map = location.map as LocationMapConfig;
        const red = b.spaces[2];
        if (!red) throw new Error('no space 2');
        const [x, y, z] = red.pos;
        const at = worldToMapPoint(layer, { x, y, z, headingDeg: 90 });
        const token = drawing.layers.find(l => l.fill === SPACE_FILLS[SPACE_TYPE.red])?.paths[0] ?? '';
        /* the 12-gon's first vertex is its centre plus the radius along x */
        const [vx, vy] = token.slice(1).split('L')[0]?.split(' ').map(Number) ?? [];
        expect(at.u + 7).toBeCloseTo(vx ?? NaN, 0);
        expect(at.v).toBeCloseTo(vy ?? NaN, 0);
        expect(at.screenHeadingDeg).toBe(90);
        for (const s of b.spaces.filter(sp => sp.type !== SPACE_TYPE.invisible))
            for (const d of [-PLAYER_STANDOFF_WORLD, PLAYER_STANDOFF_WORLD]) {
                const p = worldToMapPoint(layer, { x: s.pos[0] + d, y: 0, z: s.pos[2] + d, headingDeg: 0 });
                expect(p.u).toBeGreaterThanOrEqual(0);
                expect(p.u).toBeLessThanOrEqual(map.viewBox[0]);
                expect(p.v).toBeGreaterThanOrEqual(0);
                expect(p.v).toBeLessThanOrEqual(map.viewBox[1]);
            }
    });

    it('lists every board for the US ROM and explains the rest', () => {
        const ext = mp1Extractor();
        expect(ext.listAssets([], 'files').notes).toEqual(['No Mario Party ROM found: choose your US dump (.z64, .v64 or .n64).']);
        const header = (code: string) => {
            const bytes = new Uint8Array(0x80);
            new DataView(bytes.buffer).setUint32(0, 0x80371240);
            bytes.set([...code].map(c => c.charCodeAt(0)), 0x3b);
            return bytes;
        };
        expect(ext.listAssets([file('mp1-jp.z64', header('CLBJ'))], 'files').notes[0]).toMatch(/CLBJ\.0.*US ROM/);
        expect(ext.listAssets([file('mp1.z64', header('CLBE'))], 'files').assets.map(a => a.id)).toEqual(BOARDS.map(b => b.slug));
    });
});

/* ROM-gated: the player's own ROM, never committed (MP1_ROM names its path). */
const romPath = process.env['MP1_ROM'];
/* the main segment's ROM-to-RAM mapping (marioparty.yaml: ROM 0x1000 runs at 0x80000400) */
const ramToRom = (address: number) => address - 0x80000400 + 0x1000;
const BOARD_OVERLAY_TABLE = 0x800c56d0;
const PLAYER_OFFSETS = 0x800c51c0;
const JAL_BOARD_INIT = 0x0c015a82; /* jal func_80056A08 */
const ADDIU_A1_ZERO = 0x2405;
const MAX_LZ_BYTES = 65536;

describe.skipIf(!romPath)('Mario Party US ROM boards', () => {
    let rom: Rom;
    let boards: Map<string, Mp1BoardSpaces>;

    beforeAll(() => {
        rom = readRom(file('Mario Party (U).z64', new Uint8Array(fs.readFileSync(romPath ?? ''))));
        boards = new Map(BOARDS.map(b => [b.slug, readBoardSpaces(rom, b.spacesFile, b.slug)]));
    });

    it("takes each board's file from its overlay's own call to func_80056A08", () => {
        const files: number[] = [];
        for (let at = 0; at + 4 <= rom.bytes.length; at += 4) {
            if (rom.view.getUint32(at) !== JAL_BOARD_INIT) continue;
            const a1 = [at - 12, at - 8, at - 4, at + 4].map(o => rom.view.getUint32(o)).find(w => w >>> 16 === ADDIU_A1_ZERO);
            if (a1 !== undefined) files.push(a1 & 0xffff);
        }
        /* overlays sit in the ROM in id order, so the calls come in board-overlay order */
        expect(files).toEqual([...BOARDS].sort((a, b) => a.overlay - b.overlay).map(b => b.spacesFile));
        expect(rom.view.getUint32(ramToRom(BOARD_OVERLAY_TABLE))).toBe(getBoard(0).overlay);
    });

    it('unpacks every LZ file in the board directory with the shared codec', () => {
        const dir = MP1_MAINFS.romOffset + rom.view.getUint32(MP1_MAINFS.romOffset + 4 + 0xa * 4);
        let unpacked = 0;
        for (let f = 0; f < rom.view.getUint32(dir); f++) {
            const header = dir + rom.view.getUint32(dir + 4 + f * 4);
            if (rom.view.getUint32(header + 4) !== 1 || rom.view.getUint32(header) > MAX_LZ_BYTES) continue;
            expect(readMainfsFile(rom, MP1_MAINFS, 0xa, f, `file ${f}`)).toHaveLength(rom.view.getUint32(header));
            unpacked++;
        }
        expect(unpacked).toBeGreaterThan(300);
    });

    it('census: the flags word, the spare chain table, and which chains are lists', () => {
        const flags = new Set<number>();
        const lists: Record<string, number> = {};
        for (const [slug, b] of boards) {
            expect(b.spareChains).toEqual([]);
            for (const s of b.spaces) flags.add(s.flags);
            /* every space a player can see is on a chain players walk */
            const walked = new Set(walkedChains(b).flat());
            expect(b.spaces.filter((s, i) => s.type !== SPACE_TYPE.invisible && !walked.has(i))).toEqual([]);
            const dropped = b.chains.length - walkedChains(b).length;
            if (dropped) lists[slug] = dropped;
        }
        /* 0x8000 marks some of Luigi's Engine Room's spaces; nothing the decomp names reads it */
        expect([...flags].sort((a, b) => a - b)).toEqual([0, 0x8000]);
        /* DK's boulder spots; Bowser's two lists of spaces */
        expect(lists).toEqual({ 'dks-jungle-adventure': 1, 'bowsers-magma-mountain': 2 });
    });

    it('builds every board, each with its Start (the tutorial board and Mini-Game Stadium have none)', () => {
        const ext = mp1Extractor();
        const inputs = [file('Mario Party (U).z64', rom.bytes)];
        for (const spec of BOARDS) {
            const outputs = ext.buildAsset(spec.slug, inputs);
            for (const o of outputs) expect(() => AssetOutputSchema.parse(o)).not.toThrow();
            const location = outputs.find(o => o.kind === 'location');
            if (location?.kind !== 'location') throw new Error(`${spec.slug}: no location`);
            const starts = layerOf(location.location).landmarks.filter(l => l.label === 'Start');
            expect(starts).toHaveLength(spec.slug === 'mini-game-stadium' || spec.slug === 'tutorial-board' ? 0 : 1);
        }
    });

    it('projection: every stance func_8004CB70 can give a player lands on the drawing', () => {
        const offsets: Array<[number, number]> = Array.from({ length: 4 }, (_, i) => [
            rom.view.getFloat32(ramToRom(PLAYER_OFFSETS) + i * 8),
            rom.view.getFloat32(ramToRom(PLAYER_OFFSETS) + i * 8 + 4),
        ]);
        for (const [dx, dz] of offsets) expect(Math.max(Math.abs(dx), Math.abs(dz))).toBeLessThanOrEqual(PLAYER_STANDOFF_WORLD);
        for (const spec of BOARDS) {
            const b = boards.get(spec.slug);
            if (!b) throw new Error(spec.slug);
            const { location } = boardToLocation(spec, b);
            const layer = layerOf(location);
            const [w, h] = (location.map as LocationMapConfig).viewBox;
            for (const s of b.spaces) {
                const stances: Vec3[] = [s.pos, ...offsets.map(([dx, dz]): Vec3 => [s.pos[0] + dx, s.pos[1], s.pos[2] + dz])];
                for (const [x, y, z] of stances) {
                    const p = worldToMapPoint(layer, { x, y, z, headingDeg: 0 });
                    expect(p.u >= 0 && p.u <= w && p.v >= 0 && p.v <= h, `${spec.slug} (${x}, ${z})`).toBe(true);
                }
            }
        }
    });
});
