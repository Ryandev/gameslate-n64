import fs from 'node:fs';
import { AssetOutputSchema, isPinHidden, LocationMetaSchema, worldToMapPoint, type GameState, type LocationMapConfig, type MapLayer } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { mp1Extractor } from './assets.js';
import { BOARDS, getBoard } from './data.js';
import { boardLandmarks, boardToLocation, chainSteps, COLOURS, looseEnds, PLAYER_STANDOFF_WORLD, SPACE_FILLS, walkedChains } from './map.js';
import { encodeBoardSpaces, type TestSpace } from './spaces.encode.js';
import { LIVE_SPACE_TYPES, MP1_MAINFS, parseBoardSpaces, readBoardSpaces, SPACE_TYPE, type Mp1BoardSpaces } from './spaces.js';
import { readMainfsFile } from '../hudson-mainfs.js';
import { readRom, type Rom } from '../rom.js';
import { SYMBOLS as S } from './addresses.js';
import { BOARD_SPACES_LOADED, BOARD_SPACES_PTR } from './source.js';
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

const spec = { ...getBoard(0), listChains: [2], starSpaces: [3] };
const walked = (b: Mp1BoardSpaces) => walkedChains(b, spec.listChains);

/* A straight path of blue spaces `gap` raw units apart, as a board's only chain. */
const straight = (gap: number) =>
    board(
        [0, gap, 2 * gap].map((x): TestSpace => ({ type: SPACE_TYPE.blue, raw: [x, 0, 0] })),
        [[0, 1, 2]],
    );

describe('Mario Party board paths', () => {
    it("draws every chain but the board's list chains", () => {
        expect(walked(board(LOOP, CHAINS))).toEqual([
            [0, 1, 2, 3, 4],
            [5, 6, 0],
        ]);
    });

    it('refuses a list it was not told of, and a listed chain that steps like a path', () => {
        /* 750 world is 150 raw */
        expect(walkedChains(straight(150), [])).toEqual([[0, 1, 2]]);
        expect(() => walkedChains(straight(151), [])).toThrow(/chain 0 jumps across the board but is not a list chain/);
        expect(walkedChains(straight(151), [0])).toEqual([]);
        expect(() => walkedChains(straight(150), [0])).toThrow(/chain 0 is a list chain but steps like a path/);
    });

    it('takes each step once per direction, the way it is walked', () => {
        expect(chainSteps([[0, 1, 2], [2, 1, 3], [0, 1], [4]])).toEqual([
            [0, 1],
            [1, 2],
            [2, 1],
            [1, 3],
        ]);
    });

    it('finds the chain ends where board code takes over: on no other chain, nor earlier on their own', () => {
        expect(looseEnds([[0, 1, 2, 3, 4], [5, 6, 0]])).toEqual([4]);
        expect(looseEnds([[0, 1, 2, 0]])).toEqual([]);
        expect(looseEnds([[0, 1, 2], [3, 2]])).toEqual([]);
        expect(looseEnds([[0, 1, 2], [7]])).toEqual([2, 7]);
    });
});

describe('Mario Party board map', () => {
    const b = board(LOOP, CHAINS);
    const { drawing, location } = boardToLocation(spec, b);
    const strokes = (colour: string) => drawing.layers.find(l => l.stroke === colour)?.paths ?? [];
    /* the 12-gon's first vertex is its centre plus the radius along x */
    const centreOf = (path: string, radius: number) => {
        const [x, y] = path.slice(1).split('L')[0]?.split(' ').map(Number) ?? [];
        if (x === undefined || y === undefined) throw new Error(`no vertex in ${path}`);
        return [x - radius, y] as const;
    };

    it('builds a schema-valid drawing and location under the board slug, in its mode', () => {
        expect(() => AssetOutputSchema.parse({ kind: 'floorplan', id: spec.slug, drawing })).not.toThrow();
        expect(() => LocationMetaSchema.parse(location)).not.toThrow();
        expect(layerOf(location).svg).toBe('maps/dks-jungle-adventure.svg');
        expect(location.act).toBe('Party board');
        const stadium = boardToLocation(getBoard(9), straight(30)).location;
        expect(stadium.act).toBe('Mini-Game Stadium');
    });

    it('draws exactly the walked steps as paths, and no list chain', () => {
        expect(strokes(COLOURS.path)).toHaveLength(chainSteps(walked(b)).length);
        expect(strokes(COLOURS.path)).toEqual(strokes(COLOURS.pathCurb));
    });

    it("rings each loose end, where the board's code takes over", () => {
        const rings = strokes(COLOURS.looseEnd);
        expect(rings).toHaveLength(1);
        const corner = b.spaces[4];
        if (!corner) throw new Error('no space 4');
        const at = worldToMapPoint(layerOf(location), { x: corner.pos[0], y: 0, z: corner.pos[2], headingDeg: 0 });
        const [cx, cy] = centreOf(rings[0] ?? '', 10);
        expect(cx).toBeCloseTo(at.u, 0);
        expect(cy).toBeCloseTo(at.v, 0);
    });

    it('draws one token per visible space, in its kind, and none for invisible ones', () => {
        const tokens = drawing.layers.filter(l => l.fill !== undefined);
        expect(tokens.flatMap(l => l.paths)).toHaveLength(LOOP.filter(s => s.type !== SPACE_TYPE.invisible).length);
        for (const type of [SPACE_TYPE.start, SPACE_TYPE.blue, SPACE_TYPE.red, SPACE_TYPE.star, SPACE_TYPE.happening, SPACE_TYPE.bowser])
            expect(tokens.find(l => l.fill === SPACE_FILLS[type])?.paths).toHaveLength(1);
        expect(new Set(Object.values(SPACE_FILLS)).size).toBe(Object.keys(SPACE_FILLS).length);
    });

    it("pins the Start and each of the board's star spaces, numbered in order, whatever the file calls them", () => {
        expect(layerOf(location).landmarks.filter(l => l.kind !== 'calibration').map(l => [l.label, l.world])).toEqual([
            ['Start', [0, 0, 0]],
            ['Star space 1', [300, 0, 150]],
        ]);
        /* Yoshi's Tropical Island's star spaces are invisible in the file: the board's code sets one to Star */
        const twoStars = board(
            [SPACE_TYPE.star, SPACE_TYPE.blue, SPACE_TYPE.invisible].map((type, i): TestSpace => ({ type, raw: [i * 30, 0, 0] })),
            [[0, 1, 2]],
        );
        expect(boardLandmarks(twoStars, [0, 2]).map(l => [l.id, l.label])).toEqual([
            ['star-0', 'Star space 1'],
            ['star-2', 'Star space 2'],
        ]);
        expect(() => boardLandmarks(twoStars, [3])).toThrow(/no space 3/);
    });

    it("rings each of the board's star spaces, an invisible one too", () => {
        const twoStars = board(
            [SPACE_TYPE.blue, SPACE_TYPE.star, SPACE_TYPE.invisible].map((type, i): TestSpace => ({ type, raw: [i * 30, 0, 0] })),
            [[0, 1, 2]],
        );
        const { drawing: d, location: l } = boardToLocation({ ...spec, listChains: [], starSpaces: [2] }, twoStars);
        const rings = d.layers.find(x => x.stroke === COLOURS.starRing)?.paths ?? [];
        expect(rings).toHaveLength(1);
        const at = worldToMapPoint(layerOf(l), { x: 300, y: 0, z: 0, headingDeg: 0 });
        const [cx, cy] = centreOf(rings[0] ?? '', 11);
        expect(cx).toBeCloseTo(at.u, 0);
        expect(cy).toBeCloseTo(at.v, 0);
    });

    it('shows a star pin only while its space is a Star space now, and every pin when the types are not streamed', () => {
        const pin = layerOf(location).landmarks.find(l => l.id === 'star-3');
        if (!pin) throw new Error('no star pin');
        const on = (types?: number[]): GameState => ({
            phase: 'in_stage',
            provenance: { source: 'ram', asOf: 0 },
            locationId: spec.slug,
            position: null,
            objectives: {},
            flags: {},
            ...(types ? { flagSets: { [LIVE_SPACE_TYPES]: types } } : {}),
        });
        expect(isPinHidden(pin, [], on([7, 1, 2, SPACE_TYPE.star]))).toBe(false);
        expect(isPinHidden(pin, [], on([7, 1, 2, SPACE_TYPE.blue]))).toBe(true);
        expect(isPinHidden(pin, [], on([7, 1, 2, SPACE_TYPE.chance]))).toBe(true);
        expect(isPinHidden(pin, [], on())).toBe(false);
        expect(layerOf(location).landmarks.find(l => l.label === 'Start')?.hiddenWhen).toBeUndefined();
    });

    it('puts a player standing on a space on its token, and a waiting one on any space still on the drawing', () => {
        const layer = layerOf(location);
        const map = location.map as LocationMapConfig;
        const red = b.spaces[2];
        if (!red) throw new Error('no space 2');
        const [x, y, z] = red.pos;
        const at = worldToMapPoint(layer, { x, y, z, headingDeg: 90 });
        const [cx, cy] = centreOf(drawing.layers.find(l => l.fill === SPACE_FILLS[SPACE_TYPE.red])?.paths[0] ?? '', 7);
        expect(at.u).toBeCloseTo(cx, 0);
        expect(at.v).toBeCloseTo(cy, 0);
        expect(at.screenHeadingDeg).toBe(90);
        for (const s of b.spaces)
            for (const d of [-PLAYER_STANDOFF_WORLD, PLAYER_STANDOFF_WORLD]) {
                const p = worldToMapPoint(layer, { x: s.pos[0] + d, y: 0, z: s.pos[2] + d, headingDeg: 0 });
                expect(p.u).toBeGreaterThanOrEqual(0);
                expect(p.u).toBeLessThanOrEqual(map.viewBox[0]);
                expect(p.v).toBeGreaterThanOrEqual(0);
                expect(p.v).toBeLessThanOrEqual(map.viewBox[1]);
            }
    });
});

/* A ROM header only: the magic word and the game code. */
const header = (code: string, size = 0x80) => {
    const bytes = new Uint8Array(size);
    new DataView(bytes.buffer).setUint32(0, 0x80371240);
    bytes.set([...code].map(c => c.charCodeAt(0)), 0x3b);
    return bytes;
};

/* A sparse US ROM: mainfs where boot puts it, 73 directories all pointing at one directory whose
 * file 0x53 (Mini-Game Stadium's) is a stored board-spaces file. */
function sparseUsRom(spaces: Uint8Array): Uint8Array {
    const dirOff = 4 + MP1_MAINFS.dirCount * 4;
    const fileCount = 0x54;
    const fileOff = 4 + fileCount * 4;
    const bytes = header('CLBE', MP1_MAINFS.romOffset + dirOff + fileOff + 8 + spaces.length);
    const v = new DataView(bytes.buffer);
    const fs0 = MP1_MAINFS.romOffset;
    v.setUint32(fs0, MP1_MAINFS.dirCount);
    for (let d = 0; d < MP1_MAINFS.dirCount; d++) v.setUint32(fs0 + 4 + d * 4, dirOff);
    v.setUint32(fs0 + dirOff, fileCount);
    v.setUint32(fs0 + dirOff + 4 + 0x53 * 4, fileOff);
    v.setUint32(fs0 + dirOff + fileOff, spaces.length);
    v.setUint32(fs0 + dirOff + fileOff + 4, 0);
    bytes.set(spaces, fs0 + dirOff + fileOff + 8);
    return bytes;
}

describe('Mario Party board extractor', () => {
    const ext = mp1Extractor();

    it('lists every board for the US ROM and explains the rest', () => {
        expect(ext.listAssets([], 'files').notes).toEqual(['No Mario Party ROM found: choose your US dump (.z64, .v64 or .n64).']);
        expect(ext.listAssets([file('mp1-jp.z64', header('CLBJ'))], 'files').notes[0]).toMatch(/CLBJ\.0.*US ROM/);
        expect(ext.listAssets([file('mp1.z64', header('CLBE'))], 'files').assets.map(a => a.id)).toEqual(BOARDS.map(b => b.slug));
    });

    it('refuses a board it has no spec for, and a ROM that is not the US one', () => {
        expect(() => ext.buildAsset('nope', [file('mp1.z64', header('CLBE'))])).toThrow(/no Mario Party board nope/);
        expect(() => ext.buildAsset('mini-game-stadium', [file('mp1-jp.z64', header('CLBJ'))])).toThrow(/no Mario Party \(US\) ROM/);
    });

    it("builds a board from its file in the ROM's archive", () => {
        const rom = sparseUsRom(encodeBoardSpaces([0, 30, 60].map((x): TestSpace => ({ type: SPACE_TYPE.blue, raw: [x, 0, 0] })), [[0, 1, 2]]));
        const outputs = ext.buildAsset('mini-game-stadium', [file('mp1.z64', rom)]);
        for (const o of outputs) expect(() => AssetOutputSchema.parse(o)).not.toThrow();
        const location = outputs.find(o => o.kind === 'location');
        if (location?.kind !== 'location') throw new Error('no location');
        expect(location.location.name).toBe('Mini-Game Stadium');
        expect(layerOf(location.location).landmarks.find(l => l.kind === 'calibration')?.world).toEqual([-60, 0, -60]);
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
/* every board overlay runs at 0x800F65E0 (marioparty.yaml); [ROM start, ROM end] by overlay id */
const OVERLAY_VRAM = 0x800f65e0;
const BOARD_OVERLAY_ROM: Record<number, [number, number]> = {
    0x36: [0x2418a0, 0x2455c0],
    0x37: [0x2455c0, 0x246df0],
    0x38: [0x246df0, 0x248f00],
    0x39: [0x248f00, 0x24c390],
    0x3a: [0x24c390, 0x24fa80],
    0x3b: [0x24fa80, 0x2518d0],
    0x3c: [0x2518d0, 0x254450],
    0x3d: [0x254450, 0x256ff0],
    0x3e: [0x256ff0, 0x2592a0],
};
/*
 * The table of seven star spaces each rotating board's code sets to Star (5) and back: DK's
 * D_800F9900 ("ov054_star_space_indices", dkJungleAdventure.h) and Eternal Star's D_800F8BD0
 * (254480.c) are named; Wario's, Luigi's and Bowser's boards are asm, whose same routine
 * (`jal BoardSpaceTypeSet` with a1 1, then 6, then 5 on `table[starSpaces[chosenStarSpaceIndex]]`)
 * reads these.
 */
const STAR_TABLES: Record<number, number> = { 0x36: 0x800f9900, 0x39: 0x800f9820, 0x3a: 0x800f9540, 0x3c: 0x800f8878, 0x3d: 0x800f8bd0 };
const STAR_SLOTS = 7;
/* board overlays the star scan doesn't cover: ovl_7F, Mini-Game Stadium */
const UNSCANNED_OVERLAYS: readonly number[] = [0x7f];
/* the main segment's functions around the board's spaces: [start, end) (symbol_addrs.txt) */
const LOAD_BOARD_SPACES: [number, number] = [0x8004bdfc, 0x8004c100];
const FREE_BOARD_SPACES: [number, number] = [0x8004c100, 0x8004c1ec]; /* BoardSpaceGet follows */
const OP_LUI = 0x0f;
const OP_LW = 0x23;
const OP_SW = 0x2b;
const OP_SH = 0x29;
const JAL_SPACE_TYPE_SET = 0x0c013123; /* jal BoardSpaceTypeSet (0x8004C48C) */
const ADDIU_A0_ZERO = 0x2404;
const ADDU_A1_ZERO_ZERO = 0x00002821; /* a1 = 0 */
/* [chain ends on another walked chain's space, loose ends] per board, from the census below */
const ENDS: Record<string, [number, number]> = {
    'dks-jungle-adventure': [4, 13],
    'peachs-birthday-cake': [2, 1],
    'yoshis-tropical-island': [0, 7],
    'warios-battle-canyon': [4, 5],
    'luigis-engine-room': [2, 14],
    'marios-rainbow-castle': [0, 9],
    'bowsers-magma-mountain': [0, 9],
    'eternal-star': [1, 20],
    'tutorial-board': [0, 4],
    'mini-game-stadium': [0, 1],
};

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

    it('census: the flags word, the spare chain table, the list chains, and where board code takes over', () => {
        const flags = new Set<number>();
        const ends: Record<string, [number, number]> = {};
        for (const spec of BOARDS) {
            const b = boards.get(spec.slug);
            if (!b) throw new Error(spec.slug);
            expect(b.spareChains).toEqual([]);
            for (const s of b.spaces) flags.add(s.flags);
            /* throws unless the step rule drops exactly the board's listChains */
            const walked = walkedChains(b, spec.listChains);
            /* every space a player can see is on a chain players walk */
            const onWalked = new Set(walked.flat());
            expect(b.spaces.filter((s, i) => s.type !== SPACE_TYPE.invisible && !onWalked.has(i))).toEqual([]);
            const loose = looseEnds(walked).length;
            ends[spec.slug] = [walked.length - loose, loose];
        }
        /* 0x8000 marks some of Luigi's Engine Room's spaces; nothing the decomp names reads it */
        expect([...flags].sort((a, b) => a - b)).toEqual([0, 0x8000]);
        /* [chain ends on a walked space, loose ends] per board */
        expect(ends).toEqual(ENDS);
    });

    /* each lui-based access in [start, end): its opcode and the address it reaches, in order */
    const globalAccesses = ([start, end]: [number, number]) => {
        const hi = new Map<number, number>();
        const out: Array<{ op: number; address: number }> = [];
        for (let a = start; a < end; a += 4) {
            const w = rom.view.getUint32(ramToRom(a));
            const [op, rs, rt] = [w >>> 26, (w >>> 21) & 31, (w >>> 16) & 31];
            const base = hi.get(rs);
            if (op === OP_LUI) hi.set(rt, (w & 0xffff) << 16);
            else if (base !== undefined && [OP_LW, OP_SW, OP_SH].includes(op)) out.push({ op, address: (base + ((w << 16) >> 16)) >>> 0 });
        }
        return out;
    };

    it('finds the board spaces where LoadBoardSpaces and FreeBoardSpaces keep them', () => {
        const load = globalAccesses(LOAD_BOARD_SPACES);
        /* it stores the count, then the records it allocates for that count (the chain tables follow) */
        const counted = load.findIndex(x => x.op === OP_SH && x.address === S.spaceCnt);
        expect(counted).toBeGreaterThanOrEqual(0);
        expect(load.slice(counted).find(x => x.op === OP_SW)).toEqual({ op: OP_SW, address: BOARD_SPACES_PTR });
        /* the loaded flag is the last thing it stores */
        expect(load.filter(x => x.op === OP_SW || x.op === OP_SH).at(-1)).toEqual({ op: OP_SH, address: BOARD_SPACES_LOADED });
        /* FreeBoardSpaces clears the flag, then frees the records first */
        const free = globalAccesses(FREE_BOARD_SPACES);
        const cleared = free.findIndex(x => x.op === OP_SH && x.address === BOARD_SPACES_LOADED);
        expect(cleared).toBeGreaterThanOrEqual(0);
        expect(free.slice(cleared).find(x => x.op === OP_LW)).toEqual({ op: OP_LW, address: BOARD_SPACES_PTR });
    });

    it("takes each board's star spaces from its code: the spaces it sets to Star, or the file's own where it sets none", () => {
        for (const spec of BOARDS) {
            const b = boards.get(spec.slug);
            if (!b) throw new Error(spec.slug);
            const fileStars = b.spaces.flatMap((s, i) => (s.type === SPACE_TYPE.star ? [i] : []));
            const range = BOARD_OVERLAY_ROM[spec.overlay];
            if (!range) {
                /* Mini-Game Stadium's overlay isn't a party board's: it has no star, by its file */
                expect(UNSCANNED_OVERLAYS, spec.slug).toContain(spec.overlay);
                expect(spec.starSpaces, spec.slug).toEqual(fileStars);
                continue;
            }
            const calls: Array<{ a0: number[]; a1: number[] }> = [];
            for (let at = range[0]; at < range[1]; at += 4) {
                if (rom.view.getUint32(at) !== JAL_SPACE_TYPE_SET) continue;
                const near = [at - 12, at - 8, at - 4, at + 4].map(o => rom.view.getUint32(o));
                calls.push({
                    a0: near.filter(w => w >>> 16 === ADDIU_A0_ZERO).map(w => w & 0xffff),
                    a1: near.flatMap(w => (w >>> 16 === ADDIU_A1_ZERO ? [w & 0xffff] : w === ADDU_A1_ZERO_ZERO ? [0] : [])),
                });
            }
            const table = STAR_TABLES[spec.overlay];
            if (table !== undefined) {
                const slots = Array.from({ length: STAR_SLOTS }, (_, k) => rom.view.getInt16(range[0] + table - OVERLAY_VRAM + 2 * k));
                expect([...slots].sort((x, y) => x - y), spec.slug).toEqual(spec.starSpaces);
                expect(calls.some(c => c.a1.includes(SPACE_TYPE.star)), spec.slug).toBe(true);
            } else if (calls.length) {
                /* Yoshi's Tropical Island: Star on one of two spaces given as constants, invisible on the other */
                expect(spec.slug).toBe('yoshis-tropical-island');
                expect([...new Set(calls.flatMap(c => c.a0))].sort((x, y) => x - y)).toEqual(spec.starSpaces);
                expect(new Set(calls.flatMap(c => c.a1))).toEqual(new Set([SPACE_TYPE.invisible, SPACE_TYPE.star]));
            } else {
                expect(spec.starSpaces, spec.slug).toEqual(fileStars);
            }
        }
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
