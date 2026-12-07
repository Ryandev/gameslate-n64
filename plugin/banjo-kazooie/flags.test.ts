import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { readRom } from '../rom.js';
import { CONSTANTS as C, SYMBOLS as S } from './addresses.js';
import { assetReader, US_ASSETS } from './asset-table.js';
import { readModelBounds } from './collision.js';
import { fileFlagNodes, filingOrder, flagAt } from './flags.js';
import { cubeGrid, MAP_MODELS, type CubeGrid } from './map-models.js';
import { placeByMapId } from './maps.js';
import { readSetup, SETUP_ASSET_BASE, type BkFlagNode } from './setup.js';

const node = (flag: number, x: number, z: number, radius: number, cell: BkFlagNode['cell'] = [0, 0, 0]): BkFlagNode => ({ flag, x, y: 0, z, radius, cell });
const flags = (groups: ReturnType<typeof fileFlagNodes>) => groups.map(g => [g.flag, g.nodes.map(n => n.x)]);
const GRID: CubeGrid = { min: [0, 0, 0], max: [9, 9, 9] };
const file = (placed: BkFlagNode[], boundaries: BkFlagNode['cell'][] = []) => fileFlagNodes({ flags: placed, boundaries }, GRID);

describe('Banjo-Kazooie flag nodes, as the game files them', () => {
    it('files cubes by z, then y, then x, and each cube’s flag nodes last to first', () => {
        const order = filingOrder([
            node(1, 0, 0, 1, [0, 0, 1]),
            node(2, 0, 0, 1, [1, 0, 0]),
            node(3, 0, 0, 1, [0, 1, 0]),
            node(4, 0, 0, 1, [0, 0, 0]),
            node(5, 0, 0, 1, [0, 0, 0]),
        ]);
        expect(order.map(n => n.flag)).toEqual([5, 4, 2, 3, 1]);
    });

    it('puts a node in the first group of its id it overlaps, else a new group at the end', () => {
        /* filed in the order 10@0, 20@50, 10@150 (overlaps the first), 10@500 (overlaps none) */
        const groups = file([node(10, 500, 0, 100), node(10, 150, 0, 100), node(20, 50, 0, 100), node(10, 0, 0, 100)]);
        expect(flags(groups)).toEqual([
            [10, [0, 150]],
            [20, [50]],
            [10, [500]],
        ]);
    });

    it('takes centres exactly the radii apart as apart', () => {
        expect(flags(file([node(10, 200, 0, 100), node(10, 0, 0, 100)]))).toEqual([
            [10, [0]],
            [10, [200]],
        ]);
    });

    it('joins a later group into the first it overlaps only in a map with boundary nodes', () => {
        /* filed 10@0, 20@999, 10@300 (apart from 10@0: a new group), then 10@150, which joins the first group and overlaps the third */
        const placed = [node(10, 150, 0, 100), node(10, 300, 0, 100), node(20, 999, 0, 1), node(10, 0, 0, 100)];
        expect(flags(file(placed))).toEqual([
            [10, [0, 150]],
            [20, [999]],
            [10, [300]],
        ]);
        expect(flags(file(placed, [[0, 0, 0]]))).toEqual([
            [10, [0, 150, 300]],
            [20, [999]],
        ]);
    });

    it('keeps a group of another id apart however it overlaps', () => {
        expect(flags(file([node(20, 150, 0, 100), node(10, 0, 0, 100)], [[0, 0, 0]]))).toEqual([
            [10, [0]],
            [20, [150]],
        ]);
    });

    it('rescans the later groups after each join', () => {
        /*
         * filed 10@0 (G0), 10@700 (G1), 10@350 (G2), 10@160 (to G0, overlapping G2) and 10@540 (to
         * G1, overlapping G2): G1 doesn't touch G0 until G2 joins it, so only a rescan joins all three
         */
        const placed = [node(10, 540, 0, 100), node(10, 160, 0, 100), node(10, 350, 0, 100), node(10, 700, 0, 100), node(10, 0, 0, 100)];
        expect(flags(file(placed))).toEqual([
            [10, [0, 160]],
            [10, [700, 540]],
            [10, [350]],
        ]);
        expect(flags(file(placed, [[0, 0, 0]]))).toEqual([[10, [0, 160, 350, 700, 540]]]);
    });

    it('groups nodes by x and z only, whatever their heights', () => {
        expect(flags(file([{ ...node(10, 50, 0, 100), y: 5000 }, node(10, 0, 0, 100)]))).toEqual([[10, [0, 50]]]);
    });

    it('files only the nodes in cells of the cube grid, corners included', () => {
        const placed = [node(1, 0, 0, 1, [0, 0, 0]), node(2, 0, 0, 1, [9, 9, 9]), node(3, 0, 0, 1, [-1, 0, 0]), node(4, 0, 0, 1, [0, 10, 0]), node(5, 0, 0, 1, [0, 0, -1]), node(6, 0, 0, 1, [10, 0, 0])];
        expect(file(placed).map(g => g.flag)).toEqual([1, 2]);
    });

    it('joins groups only for a boundary node in a cell of the grid', () => {
        const placed = [node(10, 150, 0, 100), node(10, 300, 0, 100), node(20, 999, 0, 1), node(10, 0, 0, 100)];
        expect(file(placed, [[10, 0, 0]])).toHaveLength(3);
        expect(file(placed, [[10, 0, 0], [9, 9, 9]])).toHaveLength(2);
    });

    it('names the first group, in filing order, whose circle holds the position strictly inside', () => {
        /* flag 1 is filed first (its cube comes first), though the file lists it second */
        const groups = file([node(2, 0, 0, 100, [0, 0, 1]), node(1, 50, 0, 100, [0, 0, 0])]);
        expect(flagAt(groups, 25, 0)).toBe(1);
        expect(flagAt(groups, -60, 0)).toBe(2);
        expect(flagAt(groups, 0, 99)).toBe(2);
        /* on flag 1's edge, inside flag 2 */
        expect(flagAt(groups, -50, 0)).toBe(2);
        expect(flagAt(groups, 150, 0)).toBeNull();
    });
});

/*
 * Against the game itself: a TAS replay's RDRAM snapshots (BK_ROM and BK_TAS_SNAPSHOTS, a folder
 * of <frame>.rdram dumps of the US 1.0 ROM in play). In each place a snapshot is in, the cube grid
 * the game built (sCubeList's min and max) and the flag node groups it holds (D_8036A9D4, D_8036A9D0 of them: 12-byte groups of count, id and node
 * pointer, 20-byte nodes of position and radius as s32, gccube.c's Struct_core2_7AF80_1 and _2)
 * must be the ones cubeGrid and fileFlagNodes build from the ROM, in the same order. On 2026-12-07 the
 * 100% TAS's snapshots (README, Verification) held 35 places, and every one matched.
 */
const ROM_PATH = process.env.BK_ROM;
const SNAPSHOTS = process.env.BK_TAS_SNAPSHOTS;
/* sCubeList (gccube.c): cubes and margin, then min and max, each 3 s32 */
const CUBE_MIN_AT = S.sCubeList + 8;
const CUBE_MAX_AT = S.sCubeList + 20;
const GROUP_BYTES = 12;
const NODE_BYTES = 20;
const RDRAM_MASK = 0x7fffff;

/** Reads big-endian words of a snapshot at RDRAM addresses, without loading all 8 MiB of it. */
function withWords<T>(file: string, read: (word: (address: number) => number) => T): T {
    const fd = fs.openSync(file, 'r');
    try {
        return read(address => {
            const bytes = Buffer.alloc(4);
            fs.readSync(fd, bytes, 0, 4, address & RDRAM_MASK);
            return bytes.readInt32BE(0);
        });
    } finally {
        fs.closeSync(fd);
    }
}

describe.runIf(ROM_PATH && SNAPSHOTS)("a TAS replay's snapshots", () => {
    let setupOf: (mapId: number) => { setup: ReturnType<typeof readSetup>; grid: CubeGrid } = () => {
        throw new Error('not read');
    };
    beforeAll(() => {
        const rom = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        const asset = assetReader(readRom({ name: 'bk', size: rom.length, read: (o, n) => rom.subarray(o, o + n) }).bytes, US_ASSETS);
        setupOf = mapId => {
            const models = MAP_MODELS.get(mapId);
            if (!models) throw new Error(`map ${mapId} has no models`);
            return { setup: readSetup(asset(SETUP_ASSET_BASE + mapId)), grid: cubeGrid(models, readModelBounds(asset(models.opa))) };
        };
    });

    it('builds the cube grid and files the flag nodes in every place as the game did', () => {
        const dir = SNAPSHOTS ?? '';
        const checked = new Set<string>();
        for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.rdram'))) {
            const { slug, ours, inGame } = withWords(path.join(dir, name), word => {
                const mode = word(S.sGameState + 4);
                const place = placeByMapId(word(S.sGsWorldData + 4));
                const inPlay = mode === C.GAME_MODE_3_NORMAL || mode === C.GAME_MODE_4_PAUSED;
                if (!inPlay || !place || place.level === C.LEVEL_D_CUTSCENE || place.mapId === C.MAP_91_FILE_SELECT || checked.has(place.slug)) return { slug: null, ours: [], inGame: [] };
                const { setup, grid } = setupOf(place.mapId);
                const corner = (at: number) => [0, 4, 8].map(o => word(at + o));
                return {
                    slug: place.slug,
                    ours: [grid.min, grid.max, fileFlagNodes(setup, grid).map(g => [g.flag, g.nodes.map(n => [n.x, n.y, n.z, n.radius])])],
                    inGame: [corner(CUBE_MIN_AT), corner(CUBE_MAX_AT), Array.from({ length: word(S.D_8036A9D0) }, (_, i) => {
                        const group = word(S.D_8036A9D4) + i * GROUP_BYTES;
                        const nodes = word(group + 8);
                        return [word(group + 4), Array.from({ length: word(group) }, (_, j) => [0, 4, 8, 12].map(at => word(nodes + j * NODE_BYTES + at)))];
                    })],
                };
            });
            if (slug === null) continue;
            checked.add(slug);
            expect([slug, ours]).toEqual([slug, inGame]);
        }
        expect(checked.size).toBeGreaterThan(0);
    });
});
