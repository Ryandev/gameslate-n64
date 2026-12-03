import fs from 'node:fs';
import { AssetOutputSchema, floorplanToSvg, LocationMetaSchema, type FloorplanDrawing } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { ssbExtractor } from '../plugin/smash-bros-64/assets.js';
import { SSB_LOCATION_SPECS } from '../plugin/smash-bros-64/data.js';
import { ssbLocationToAssets } from '../plugin/smash-bros-64/map.js';
import { decodeVpk0, readSsbStageRoom, SsbRelocReader, type SsbStageRoom } from '../plugin/smash-bros-64/stage.js';
import { readRom, type Rom } from '../plugin/rom.js';

const file = (name: string, bytes: Uint8Array) => ({
    name,
    size: bytes.length,
    read: (offset: number, length: number) => bytes.subarray(offset, offset + length),
});

/* a Final Destination-like stage: one solid deck with a grab ledge at each end */
const DECK: SsbStageRoom = {
    gkind: 16,
    roomIndex: 0,
    slug: 'final-destination',
    label: 'Final Destination',
    cameraBounds: { top: 2000, bottom: -1500, right: 2500, left: -2500 },
    blastBounds: { top: 4000, bottom: -3000, right: 4500, left: -4500 },
    segments: [
        { kind: 'floor', yakumonoId: 0, x1: -1800, y1: 0, x2: 1800, y2: 0, material: 0 },
        { kind: 'lwall', yakumonoId: 0, x1: -1800, y1: 0, x2: -1200, y2: -900, material: 0 },
        { kind: 'rwall', yakumonoId: 0, x1: 1800, y1: 0, x2: 1200, y2: -900, material: 0 },
    ],
    ledges: [
        { side: 'left', x: -1800, y: 0 },
        { side: 'right', x: 1800, y: 0 },
    ],
    mapObjs: [{ kind: 0, x: -900, y: 0 }],
    targets: [],
    bumpers: [],
};

describe('Super Smash Bros. stage floorplans', () => {
    it('draws a schema-valid stage and a location whose map shows it', () => {
        const spec = SSB_LOCATION_SPECS.find(s => s.id === 'final-destination');
        if (!spec) throw new Error('no Final Destination spec');
        const { drawings, location } = ssbLocationToAssets(spec, [DECK]);
        expect(drawings.map(d => d.id)).toEqual(['final-destination']);
        for (const d of drawings) {
            expect(() => AssetOutputSchema.parse({ kind: 'floorplan', id: d.id, drawing: d.drawing })).not.toThrow();
        }
        expect(() => LocationMetaSchema.parse(location)).not.toThrow();
        expect(location.map?.layers.map(l => l.svg)).toEqual(['maps/final-destination.svg']);
    });

    describe('vpk0', () => {
        /* "vpk0", output size, then a bit stream: method (8 bits), two Huffman trees, the data */
        const vpk = (size: number, bits: string) => {
            const padded = bits.padEnd(Math.ceil(bits.length / 16) * 16, '0');
            const body = Array.from({ length: padded.length / 8 }, (_, i) => parseInt(padded.slice(i * 8, i * 8 + 8), 2));
            return new Uint8Array([0x76, 0x70, 0x6b, 0x30, 0, 0, 0, size, ...body]);
        };
        /* method 0; offsets tree: one leaf of 4 bits, closed; lengths tree: one leaf of 4 bits, closed */
        const TREES = '00000000' + '0' + '00000100' + '1' + '0' + '00000100' + '1';
        const literal = (byte: number) => '0' + byte.toString(2).padStart(8, '0');

        it('decodes literals and an overlapping back-reference (a run)', () => {
            /* 'A', then copy 3 bytes from 1 back: 'AAAA' */
            const out = decodeVpk0(vpk(4, TREES + literal(0x41) + '1' + '0001' + '0011'));
            expect([...out]).toEqual([0x41, 0x41, 0x41, 0x41]);
        });

        it('refuses a stream that ends early, and a reference before the output', () => {
            expect(() => decodeVpk0(vpk(8, TREES + literal(0x41)).subarray(0, 12))).toThrow(/overrun/);
            expect(() => decodeVpk0(vpk(4, TREES + literal(0x41) + '1' + '0010' + '0011'))).toThrow(/back-reference/);
        });
    });

    it('refuses a location with no stages', () => {
        const spec = SSB_LOCATION_SPECS[0];
        if (!spec) throw new Error('no specs');
        expect(() => ssbLocationToAssets(spec, [])).toThrow(/no stage rooms/);
    });

    it('lists maps only for the US ROM, and says why for another', () => {
        const other = new Uint8Array(0x1000);
        other.set([0x80, 0x37, 0x12, 0x40], 0);
        other.set(Buffer.from('NALJ'), 0x3b);
        const listed = ssbExtractor().listAssets([file('ssb-jp.z64', other)], 'files');
        expect(listed.assets).toEqual([]);
        expect(listed.notes[0]).toMatch(/NALJ\.0.*US ROM/);
    });
});

const romPath = process.env['SSB_ROM'];
const svgOut = process.env['SSB_SVG_OUT'];

describe.skipIf(!romPath)('Super Smash Bros. US ROM stage extraction (41 stages, 19 locations)', () => {
    let romBytes: Uint8Array;
    let rom: Rom;
    let reader: SsbRelocReader;
    const roomOf = (gkind: number) => {
        const room = SSB_LOCATION_SPECS.flatMap(s => s.rooms).find(r => r.gkind === gkind);
        if (!room) throw new Error(`no room for gkind ${gkind}`);
        return readSsbStageRoom(reader, rom, room);
    };

    beforeAll(() => {
        if (!romPath) throw new Error('SSB_ROM is not set');
        romBytes = new Uint8Array(fs.readFileSync(romPath));
        rom = readRom(file('Super Smash Bros. (US).z64', romBytes));
        reader = new SsbRelocReader(rom);
    });

    it('builds every location, schema-valid', () => {
        const ext = ssbExtractor();
        const inputs = [file('Super Smash Bros. (US).z64', romBytes)];
        expect(ext.listAssets(inputs, 'files').assets).toHaveLength(SSB_LOCATION_SPECS.length);
        let floorplans = 0;
        for (const spec of SSB_LOCATION_SPECS) {
            const outputs = ext.buildAsset(spec.id, inputs);
            for (const o of outputs) {
                const parsed = AssetOutputSchema.parse(o);
                if (parsed.kind !== 'floorplan') continue;
                floorplans++;
                if (svgOut) {
                    const drawing: FloorplanDrawing = parsed.drawing;
                    fs.writeFileSync(`${svgOut}/${parsed.id}.svg`, floorplanToSvg(drawing));
                }
            }
        }
        expect(floorplans).toBe(41);
    });

    it("reads Final Destination as one deck with a ledge at each end", () => {
        const fd = roomOf(16);
        const floors = fd.segments.filter(s => s.kind === 'floor');
        expect(floors.length).toBeGreaterThan(0);
        expect(fd.segments.filter(s => s.kind === 'semi_solid')).toEqual([]);
        expect(fd.ledges.map(l => l.side).sort()).toEqual(['left', 'right']);
        const [left, right] = [...fd.ledges].sort((a, b) => a.x - b.x);
        expect(left?.x).toBeCloseTo(-(right?.x ?? 0), -1);
    });

    it("reads Dream Land's three pass-through platforms above its main floor", () => {
        const dl = roomOf(6);
        const platforms = new Set(dl.segments.filter(s => s.kind === 'semi_solid').map(s => `${s.yakumonoId}:${s.y1}`));
        expect(platforms.size).toBe(3);
        const floorY = Math.max(...dl.segments.filter(s => s.kind === 'floor').map(s => Math.max(s.y1, s.y2)));
        for (const s of dl.segments.filter(seg => seg.kind === 'semi_solid')) expect(s.y1).toBeGreaterThan(floorY);
    });

    /* review 2026-12-03: adding the translate only to animated yakumono dropped these at the origin */
    it("places Yoshi's Island's clouds, which the stage switches on, at their DObj translate", () => {
        const yi = roomOf(5);
        const cloudXs = [1, 2, 3].map(id => {
            const floors = yi.segments.filter(s => s.yakumonoId === id && s.kind !== 'ceiling');
            return Math.max(...floors.map(s => Math.max(s.x1, s.x2)));
        });
        expect(Math.max(...cloudXs)).toBeGreaterThan(7000);
    });

    it("places each Board the Platforms platform apart, not at the origin", () => {
        const mario = roomOf(29);
        const pads = new Set(mario.segments.filter(s => s.kind === 'goal_pad').map(s => `${s.x1},${s.y1}`));
        expect(pads.size).toBe(mario.segments.filter(s => s.kind === 'goal_pad').length);
        expect(pads.size).toBeGreaterThanOrEqual(10);
    });

    it('keeps every blast zone outside its camera bounds', () => {
        for (let gkind = 0; gkind <= 40; gkind++) {
            const room = roomOf(gkind);
            expect(room.blastBounds.top).toBeGreaterThanOrEqual(room.cameraBounds.top);
            expect(room.blastBounds.bottom).toBeLessThanOrEqual(room.cameraBounds.bottom);
            expect(room.blastBounds.right).toBeGreaterThanOrEqual(room.cameraBounds.right);
            expect(room.blastBounds.left).toBeLessThanOrEqual(room.cameraBounds.left);
        }
    });

    it('places all ten targets on every Break the Targets stage', () => {
        for (let gkind = 17; gkind <= 28; gkind++) expect(roomOf(gkind).targets).toHaveLength(10);
    });
});
