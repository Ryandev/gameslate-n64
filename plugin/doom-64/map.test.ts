import fs from 'node:fs';
import path from 'node:path';
import { AssetOutputSchema, evaluate, LocationMetaSchema } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { d64Extractor, ICON_ASSET } from './assets.js';
import { LISTS_ASSET } from './checklists.js';
import { IWAD_ROM_OFFSET, mapWad, readWad, romWad } from './wad.js';
import { readLevel, type Level, type Line, type Sector, type Thing } from './level.js';
import { floorFill, levelLandmarks, levelToLocation, lineGroup, type LineGroup } from './map.js';
import { keyPin } from './pins.js';
import { MAPS } from './places.js';
import { d64Source, d64State, type D64Mobj, type D64Raw } from './source.js';
import { buildWad, roomLevel } from './synthetic-wad.js';
import { ADDRESSES } from './addresses.js';
import { rdramMemory } from '../rdram-memory.js';
import { NO_FIGHTS } from './monster-health.js';
import { placed } from '../placed.testing.js';

const room = () => readLevel(readWad(buildWad(roomLevel()), 'test'), 'MAP01');

/* the world point (x, Doom y) as the layer's affine puts it on the drawing */
function project(affine: readonly number[], x: number, y: number): [number, number] {
    const [a = 0, b = 0, tx = 0, c = 0, d = 0, ty = 0] = affine;
    return [a * x + b * y + tx, c * x + d * y + ty];
}

/* is the drawing point inside a path drawn as M x y L x y … Z (a convex leaf)? */
function insidePath(d: string, [u, v]: [number, number]): boolean {
    const pts = d.replace(/[MZ]/g, ' ').split('L').map(p => p.trim().split(/\s+/).map(Number));
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi = 0, yi = 0] = pts[i] ?? [];
        const [xj = 0, yj = 0] = pts[j] ?? [];
        if (yi > v !== yj > v && u < ((xj - xi) * (v - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
}

describe('a Doom 64 level map', () => {
    const { drawing, location } = levelToLocation(room(), { id: 'map-01', name: 'Staging Area (MAP01)' });
    const layer = location.map?.layers[0];

    it('is a schema-valid location with Doom\'s heading convention', () => {
        expect(LocationMetaSchema.safeParse(location).success).toBe(true);
        expect(AssetOutputSchema.safeParse({ kind: 'floorplan', id: 'map-01', drawing }).success).toBe(true);
        expect(layer).toMatchObject({ headingSign: -1, headingOffsetDeg: 90, svg: 'maps/map-01.svg' });
    });

    it('puts a world point where the drawing drew it: x across, Doom y up', () => {
        if (!layer) throw new Error('no layer');
        /* the room is 256 wide: 952 px between the paddings, so 3.71875 px a unit */
        expect(project(layer.affine, 0, 128)).toEqual([24, 24]);
        expect(project(layer.affine, 256, 0)).toEqual([976, 24 + 128 * 3.71875]);
        expect(drawing.height).toBe(Math.ceil(128 * 3.71875 + 48));
    });

    it('fills each leaf by its sector: the east one as a secret', () => {
        const [floor, secret] = drawing.layers;
        expect(floor?.fill).toBe('#2a1f1c');
        expect(secret?.fill).toBe('#3a2350');
        if (!layer || !floor?.paths[0] || !secret?.paths[0]) throw new Error('no floors');
        /* the player's start, (64, 64), lands on the west floor and not the east */
        const start = project(layer.affine, 64, 64);
        expect(insidePath(floor.paths[0], start)).toBe(true);
        expect(insidePath(secret.paths[0], start)).toBe(false);
        expect(insidePath(secret.paths[0], project(layer.affine, 192, 64))).toBe(true);
    });

    it('draws lines as the automap does, leaving out ML_DONTDRAW', () => {
        const strokes = drawing.layers.filter(l => l.stroke).map(l => [l.stroke, l.paths[0]?.split('M').length ?? 0]);
        /* step (the split, floors 0 and 24), walls (three; the west one is ML_DONTDRAW), exit, secret exit (by macro) */
        expect(strokes).toEqual([
            ['#8a5c30', 2],
            ['#c0392b', 4],
            ['#4ade80', 2],
            ['#c084fc', 2],
        ]);
    });

    it('pins the start, the exits, the key and pickups with the skills they are placed on, and the secret area', () => {
        expect(levelLandmarks(room(), 'map-01')).toEqual([
            { id: 'start', label: 'Start', world: [64, 0, 64], kind: 'entry', spoilerFree: true },
            { id: 'secret-exit-0', label: 'Secret exit', world: [64, 0, 0], kind: 'exit', spoilerFree: false },
            { id: 'exit-3', label: 'Exit', world: [192, 0, 128], kind: 'exit', spoilerFree: true },
            {
                id: 'key-1',
                label: 'Blue keycard',
                world: [192, 0, 64],
                kind: 'poi',
                category: 'keys',
                spoilerFree: true,
                collectedBy: { has: 'key_blue_card' },
                hiddenWhen: { not: { any: [{ difficulty: 'watch-me-die' }] } },
                context: 'On Watch me die! only.',
            },
            {
                id: 'item-2',
                label: 'Box of shells',
                category: 'ammo',
                world: [32, 0, 32],
                kind: 'poi',
                spoilerFree: true,
                collectedBy: { not: { flag: 'map-01-item-32-32-77' } },
            },
            {
                id: 'item-3',
                label: 'Medikit',
                category: 'health',
                world: [200, 0, 100],
                kind: 'poi',
                spoilerFree: false,
                hiddenWhen: { not: { any: [{ difficulty: 'be-gentle' }, { difficulty: 'bring-it-on' }, { difficulty: 'i-own-doom' }] } },
                context:
                    'On Be Gentle! and Bring it on! and I own Doom! only. Picking it up counts as a secret. An action in the level can remove it, so whether it was picked up is not tracked.',
            },
            {
                id: 'secret-1',
                label: 'Secret area',
                world: [192, 0, 64],
                kind: 'poi',
                category: 'secrets',
                collectedBy: { not: { bit: { set: 'map-01-secret-sectors', index: 0, mask: 0b10 } } },
            },
        ]);
    });

    it('turns the player arrow as the game faces: east to 90°, north to 0°', () => {
        if (!layer) throw new Error('no layer');
        const body: D64Mobj = { address: 0x80143f60, x: 0, y: 0, z: 0, angle: 0, flags: 0x4, player: ADDRESSES.player, type: 0, state: 0, health: 100 };
        const player = {
            mo: body.address,
            health: 100,
            armor: 0,
            cards: [0, 0, 0, 0, 0, 0],
            artifacts: 0,
            backpack: 0,
            weapons: [0, 1, 1, 0, 0, 0, 0, 0, 0, 0],
            ammo: { bullets: 50, shells: 0, cells: 0, rockets: 0 },
            maxAmmo: { bullets: 200, shells: 50, cells: 300, rockets: 50 },
            kills: 0,
            items: 0,
            secrets: 0,
        };
        const raw: D64Raw = { drawerStatus: 1, demoPlayback: 0, skill: 0, map: 1, player, body, things: [], fights: NO_FIGHTS, totals: { kills: 0, items: 0, secrets: 0 }, sectorFlags: [0], itemsSeen: [] };
        /* the web's turn of the arrow (pointing up at 0°), clockwise */
        const arrowAt = (angle: number) => {
            const heading = d64State({ ...raw, body: { ...body, angle } }, 0).position?.headingDeg ?? NaN;
            return (((layer.headingSign * heading + layer.headingOffsetDeg) % 360) + 360) % 360;
        };
        expect(arrowAt(0)).toBe(90);
        expect(arrowAt(0x40000000)).toBe(0);
        expect(arrowAt(0x80000000)).toBe(270);
    });

    it('refuses a leaf or a line whose sector or side is not in the level', () => {
        const level = room();
        expect(() => levelToLocation({ ...level, leafs: [{ vertices: [0, 1, 4], sector: 9 }] }, { id: 'map-01', name: 'x' })).toThrow(/no sector 9/);
        const lines = level.lines.map((l, i) => (i === 6 ? { ...l, back: 9 } : l));
        expect(() => levelToLocation({ ...level, lines }, { id: 'map-01', name: 'x' })).toThrow(/no sidedef 9/);
    });

    it('pads a level with too few pins with its corners', () => {
        const bare: Level = { ...room(), things: [], lines: room().lines.map(l => ({ ...l, special: 0 })), sectors: room().sectors.map(s => ({ ...s, flags: 0 })) };
        const pins = levelToLocation(bare, { id: 'map-01', name: 'x' }).location.map?.layers[0]?.landmarks;
        expect(pins?.map(p => [p.kind, p.world])).toEqual([
            ['calibration', [0, 0, 128]],
            ['calibration', [256, 0, 128]],
            ['calibration', [0, 0, 0]],
        ]);
    });
});

describe('a line\'s automap colour', () => {
    const level = room();
    const step = level.lines[6]!;
    const oneSided = level.lines[1]!;
    const flat: Level = { ...level, sectors: level.sectors.map(sec => ({ ...sec, floor: 0 })) };
    const ML_SECRET = 0x20;
    const ML_DONTDRAW = 0x80;
    const HIDE = 0x2000000;
    const RED = 0x200;
    const BLUE = 0x400;
    const YELLOW = 0x800;
    const rows: Array<[string, Level, Line, LineGroup | undefined]> = [
        ['ML_DONTDRAW, even on an exit', level, { ...step, flags: step.flags | ML_DONTDRAW, special: 52 }, undefined],
        ['ML_SECRET, even on an exit', level, { ...oneSided, flags: oneSided.flags | ML_SECRET, special: 52 }, 'wall'],
        ['ML_SECRET on a two-sided step', level, { ...step, flags: step.flags | ML_SECRET }, 'wall'],
        ['a secret exit by its special', level, { ...step, special: 124 }, 'secretExit'],
        ['a secret exit by its macro', level, { ...step, special: 256 }, 'secretExit'],
        ['an exit', level, { ...step, special: 52 }, 'exit'],
        ['an exit with a key lock', level, { ...step, special: BLUE | 52 }, 'exit'],
        ['a red lock', level, { ...step, special: RED }, 'key-red'],
        ['a blue lock', level, { ...step, special: BLUE | 20 }, 'key-blue'],
        ['a yellow lock', level, { ...step, special: YELLOW }, 'key-yellow'],
        ['a line that does something', level, { ...step, special: 20 }, 'trigger'],
        ['ML_HIDEAUTOMAPTRIGGER on a secret exit step', level, { ...step, flags: step.flags | HIDE, special: 124 }, 'step'],
        ['ML_HIDEAUTOMAPTRIGGER on a secret exit by macro', level, { ...step, flags: step.flags | HIDE, special: 256 }, 'step'],
        ['ML_HIDEAUTOMAPTRIGGER on a one-sided exit', level, { ...oneSided, flags: oneSided.flags | HIDE, special: 52 }, 'wall'],
        ['ML_HIDEAUTOMAPTRIGGER on a key lock', level, { ...step, flags: step.flags | HIDE, special: RED }, 'step'],
        ['ML_HIDEAUTOMAPTRIGGER on a trigger', level, { ...step, flags: step.flags | HIDE, special: 20 }, 'step'],
        ['ML_HIDEAUTOMAPTRIGGER on a flat two-sided exit', flat, { ...step, flags: step.flags | HIDE, special: 124 }, undefined],
        ['a one-sided line', level, oneSided, 'wall'],
        ['a two-sided line between heights', level, step, 'step'],
        ['a two-sided line on the level', flat, step, undefined],
    ];
    it.each(rows)('%s', (_, l, line, expected) => {
        expect(lineGroup(l, line)).toBe(expected);
    });
});

describe('a sector\'s floor fill', () => {
    const sector = (flags: number): Sector => ({ floor: 0, ceiling: 128, special: 0, tag: 0, flags });
    it.each([
        ['a plain floor', 0, '#2a1f1c'],
        ['MS_SECRET', 0x20, '#3a2350'],
        ['each damage floor (0x40)', 0x40, '#4a2a12'],
        ['each damage floor (0x80)', 0x80, '#4a2a12'],
        ['each damage floor (0x100)', 0x100, '#4a2a12'],
        ['a secret that also damages', 0x20 | 0x40, '#3a2350'],
        ['MS_HIDESSECTOR', 0x200, undefined],
        ['MS_HIDESSECTOR on a secret', 0x200 | 0x20, undefined],
        ['MS_HIDESSECTOR on a damage floor', 0x200 | 0x80, undefined],
    ])('%s', (_, flags, fill) => {
        expect(floorFill(sector(flags))).toBe(fill);
    });
});

describe('a key\'s pin', () => {
    const thing = (type: number, options: number): Thing => ({ x: 10, y: 20, z: 0, angle: 0, type, options, tid: 0 });
    const pin = { label: 'Red skull key', world: [10, 0, 20], kind: 'poi', category: 'keys', spoilerFree: true, collectedBy: { has: 'key_red_skull' } };
    it.each([
        ['on every skill (7)', 7, { ...pin }],
        ['on no skill (0)', 0, undefined],
        [
            'on Watch me die! and waiting to spawn (0x24)',
            0x24,
            {
                ...pin,
                hiddenWhen: { not: { any: [{ difficulty: 'watch-me-die' }] } },
                context: 'On Watch me die! only. Appears when something in the level spawns it.',
            },
        ],
        [
            'on the three easier skills (3)',
            3,
            {
                ...pin,
                hiddenWhen: { not: { any: [{ difficulty: 'be-gentle' }, { difficulty: 'bring-it-on' }, { difficulty: 'i-own-doom' }] } },
                context: 'On Be Gentle! and Bring it on! and I own Doom! only.',
            },
        ],
    ])('%s', (_, options, expected) => {
        expect(keyPin(thing(38, options), 4)).toEqual(expected && { id: 'key-4', ...expected });
    });

    it('is no pin for a thing that is no key', () => {
        expect(keyPin(thing(2001, 7), 4)).toBeUndefined();
    });

    it.each([
        ['be-gentle', 'unmet'],
        ['bring-it-on', 'unmet'],
        ['i-own-doom', 'met'],
        ['watch-me-die', 'met'],
    ])('on an easy-only key, is hidden on %s: %s', (difficulty, hidden) => {
        const hiddenWhen = keyPin(thing(38, 1), 0)?.hiddenWhen;
        if (!hiddenWhen) throw new Error('no hiddenWhen');
        const state = { phase: 'in_stage', locationId: 'map-01', difficulty, provenance: { source: 'ram', asOf: 0 }, position: null, inventory: [], objectives: {}, flags: {} } as const;
        expect(evaluate(hiddenWhen, { ...state, inventory: [] })).toBe(hidden);
    });
});

const file = (name: string, bytes: Uint8Array) => ({
    name,
    size: bytes.length,
    read: (offset: number, length: number) => bytes.subarray(offset, offset + length),
});

describe('the extractor', () => {
    it('lists nothing for another Doom 64 build, and says why', () => {
        const header = new Uint8Array(0x40);
        header.set([0x80, 0x37, 0x12, 0x40]);
        header.set([0x4e, 0x44, 0x4d, 0x45, 0x01], 0x3b);
        const listed = d64Extractor().listAssets([file('Doom 64 (v1.1).z64', header)], 'files');
        expect(listed.assets).toEqual([]);
        expect(listed.notes[0]).toMatch(/NDME\.1.*US 1\.0 ROM/);
    });

    /* a US 1.0 header, and at the WAD's offset a WAD holding MAP01 (stored plain) */
    function syntheticRom(): Uint8Array {
        const wad = buildWad([
            { name: 'MAP01', data: buildWad(roomLevel()) },
            { name: 'ENDOFWAD', data: new Uint8Array(0) },
        ]);
        const rom = new Uint8Array(IWAD_ROM_OFFSET['NDME.0'] + wad.length);
        rom.set([0x80, 0x37, 0x12, 0x40]);
        rom.set([0x4e, 0x44, 0x4d, 0x45, 0x00], 0x3b);
        rom.set(wad, IWAD_ROM_OFFSET['NDME.0']);
        return rom;
    }

    it('lists the 32 levels of a US 1.0 ROM, builds one, and refuses one it lacks', () => {
        const extractor = d64Extractor();
        const inputs = [file('doom64.z64', syntheticRom())];
        const assets = extractor.listAssets(inputs, 'files').assets;
        /* the 32 levels, then the icons (ICONS-12, icons.test.ts) and the lists (checklists.test.ts) */
        expect(assets).toHaveLength(34);
        expect(assets[0]).toEqual({ id: 'map-01', label: 'Staging Area map' });
        expect(assets.slice(32).map(a => a.id)).toEqual([ICON_ASSET, LISTS_ASSET]);
        const outputs = extractor.buildAsset('map-01', inputs);
        expect(outputs.map(o => [o.kind, o.id])).toEqual([
            ['floorplan', 'map-01'],
            ['location', 'map-01'],
        ]);
        for (const o of outputs) expect(AssetOutputSchema.safeParse(o).success).toBe(true);
        const location = outputs.find(o => o.kind === 'location');
        expect(location?.kind === 'location' && location.location.name).toBe('Staging Area (MAP01)');
        expect(() => extractor.buildAsset('map-99', inputs)).toThrow(/no level map-99/);
        expect(() => extractor.buildAsset('map-02', inputs)).toThrow(/no MAP02/);
    });
});

/*
 * Against the player's own ROM and a TAS replay's snapshots, when given: D64_ROM=<US 1.0 .z64>,
 * D64_SNAPSHOTS=<a `gameslate drive tas` snapshot folder>. Nothing from either is committed. Every
 * level unpacks and draws, and the player and every live monster, read from each snapshot taken in
 * a level by the plugin's own reader, stand on a floor the map draws.
 */
const ROM_PATH = process.env.D64_ROM;
const SNAPSHOTS = process.env.D64_SNAPSHOTS;

describe.runIf(ROM_PATH)('a Doom 64 US 1.0 ROM', () => {
    let bytes = new Uint8Array();
    beforeAll(() => {
        bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
    });

    it('builds every level, schema-valid', () => {
        const extractor = d64Extractor();
        const inputs = [file('doom64.z64', bytes)];
        const assets = extractor.listAssets(inputs, 'files').assets;
        /* the levels and their lists: an icon's pixels are bytes here, not the schema's chunk */
        const built = assets.filter(a => a.id !== ICON_ASSET);
        expect(built).toHaveLength(MAPS.length + 1);
        for (const a of built)
            for (const output of extractor.buildAsset(a.id, inputs)) expect(AssetOutputSchema.safeParse(output).success, a.id).toBe(true);
    });

    it.runIf(SNAPSHOTS)('puts the player and the monsters on a drawn floor in every snapshot taken in a level', () => {
        const wad = romWad(bytes, 'NDME.0');
        const frames = fs.readdirSync(SNAPSHOTS ?? '').filter(f => fs.existsSync(path.join(SNAPSHOTS ?? '', f, 'rdram.bin')));
        const landed: string[] = [];
        for (const frame of frames) {
            const ram = new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin')));
            const state = d64Source.createSession(rdramMemory(ram, 'NDME.0'))?.poll();
            if (!state?.position) continue;
            const map = Number(state.locationId.slice('map-'.length));
            const level = readLevel(mapWad(wad, map), state.locationId);
            const { drawing, location } = levelToLocation(level, { id: state.locationId, name: '' });
            const affine = location.map?.layers[0]?.affine ?? [];
            const floors = drawing.layers.filter(l => l.fill).flatMap(l => l.paths.flatMap(p => p.split('M').filter(Boolean).map(d => `M${d}`)));
            const onFloor = (x: number, y: number) => floors.some(d => insidePath(d, project(affine, x, y)));
            expect(onFloor(state.position.x, state.position.z), `${frame}: the player at ${state.position.x}, ${state.position.z}`).toBe(true);
            for (const e of (state.enemies ?? []).map(placed)) expect(onFloor(e.x, e.z), `${frame}: ${e.label} at ${e.x}, ${e.z}`).toBe(true);
            landed.push(`${frame} (${state.locationId}, ${state.enemies?.length ?? 0} monsters)`);
        }
        console.log(`on a drawn floor: ${landed.join(', ')}`);
        expect(landed.length).toBeGreaterThan(0);
    });
});
