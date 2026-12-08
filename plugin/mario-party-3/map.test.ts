import fs from 'node:fs';
import { AssetOutputSchema, LocationMetaSchema, worldToMapPoint, type LocationMapConfig } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { mp3Extractor } from './assets.js';
import { OVERLAYS } from './data.js';
import { boardToLocation, COLOURS } from './map.js';
import { huDecodeLZ } from '../hudson-lz.js';
import { MP3_BOARD_SPECS, parseMasuBytes, readMp3Board, type MasuBoard } from './masu.js';
import { mp3Source, mp3State, STORY_STAGE_KINDS, STORY_STAGE_MAPS, type Mp3Raw } from './source.js';
import { readRom, type Rom } from '../rom.js';
import { console64 } from '../fake-console.js';

const NO_PARTNERS = { front: { id: C.PARTNER_NONE, hp: 0, power: 0, cost: 0 }, back: { id: C.PARTNER_NONE, hp: 0, power: 0, cost: 0 } };

const file = (name: string, bytes: Uint8Array) => ({
    name,
    size: bytes.length,
    read: (offset: number, length: number) => bytes.subarray(offset, offset + length),
});

const ovl = (name: string) => {
    const i = OVERLAYS.indexOf(name);
    if (i < 0) throw new Error(`no overlay ${name}`);
    return i;
};

/* Builds a binary masu buffer matching MBMasuCreate (FA250.c:1583-1616). */
function encodeMasuBuffer(
    spaces: ReadonlyArray<{ flags?: number; spaceType: number; pos: [number, number, number] }>,
    chains: ReadonlyArray<readonly number[]>,
): Uint8Array {
    const spacesOff = 8;
    const chainsOff = spacesOff + spaces.length * 16;
    const chainDataStart = chains.length * 2;
    const totalChainBytes = chains.reduce((sum, ch) => sum + 2 + ch.length * 2, chainDataStart);
    const buf = new Uint8Array(chainsOff + totalChainBytes);
    const v = new DataView(buf.buffer);
    v.setUint16(0, spaces.length);
    v.setUint16(2, chains.length);
    v.setUint16(4, spacesOff);
    v.setUint16(6, chainsOff);
    spaces.forEach((s, i) => {
        const at = spacesOff + i * 16;
        v.setUint16(at, s.flags ?? 0);
        v.setUint16(at + 2, s.spaceType);
        v.setFloat32(at + 4, s.pos[0]);
        v.setFloat32(at + 8, s.pos[1]);
        v.setFloat32(at + 12, s.pos[2]);
    });
    let rel = chainDataStart;
    chains.forEach((ch, c) => {
        v.setUint16(chainsOff + c * 2, rel);
        v.setUint16(chainsOff + rel, ch.length);
        ch.forEach((idx, k) => v.setUint16(chainsOff + rel + 2 + k * 2, idx));
        rel += 2 + ch.length * 2;
    });
    return buf;
}

describe('Mario Party 3 masu decompression & board floorplans', () => {
    it('decompresses HuDecodeLZ literal and back-reference runs (src/decode.c)', () => {
        /* Flag 0x0f: 4 literals ('A','B','C','D') at win[958..961], then 1 back-ref to 958 (0x3be) len 4 -> 'ABCDABCD' */
        const stream = new Uint8Array([0x0f, 65, 66, 67, 68, 0xbe, (0x03 << 6) | 1]);
        const out = huDecodeLZ(stream, 0, 8);
        expect([...out]).toEqual([65, 66, 67, 68, 65, 66, 67, 68]);
        expect(() => huDecodeLZ(stream, 0, 0)).toThrow(/output length 0/);
        expect(() => huDecodeLZ(new Uint8Array([0xff, 1]), 0, 4)).toThrow(/input exhausted/);
    });

    it('parses masu spaces and chains and builds a schema-valid board drawing & location', () => {
        const rawBytes = encodeMasuBuffer(
            [
                { spaceType: 0, pos: [0, 0, 200] },
                { spaceType: 1, pos: [100, 0, 200] },
                { spaceType: 4, pos: [200, 0, 100] },
                { spaceType: 7, pos: [100, 0, 0] },
                { spaceType: 12, pos: [0, 0, 0] },
                { spaceType: 3, pos: [-500, 0, -500] }, // off-path NPC stand (excluded from playable set)
            ],
            [
                [0, 1, 2],
                [2, 3, 4],
            ],
        );
        const parsed = parseMasuBytes(rawBytes, 'synthetic');
        expect(parsed.spaces).toHaveLength(6);
        expect(parsed.chains).toEqual([
            [0, 1, 2],
            [2, 3, 4],
        ]);

        const spec = MP3_BOARD_SPECS[0];
        if (!spec) throw new Error('missing board spec');
        const board: MasuBoard = {
            spec,
            spaces: parsed.spaces,
            chains: parsed.chains,
            starSpaces: [1, 3],
        };
        const { drawing, location } = boardToLocation(board);
        expect(() => AssetOutputSchema.parse({ kind: 'floorplan', id: spec.id, drawing })).not.toThrow();
        expect(() => LocationMetaSchema.parse(location)).not.toThrow();

        /* Filled board mat + path strokes + star halo rings + space fills */
        expect(drawing.layers.some(l => l.fill === COLOURS.boardMat)).toBe(true);
        expect(drawing.layers.some(l => l.stroke === COLOURS.pathFill)).toBe(true);
        expect(drawing.layers.some(l => l.stroke === COLOURS.starHalo && l.paths.length === 2)).toBe(true);
        expect(drawing.layers.some(l => l.fill === COLOURS.blue)).toBe(true);
        expect(drawing.layers.some(l => l.fill === COLOURS.bank)).toBe(true);

        const map = location.map as LocationMapConfig;
        const layer = map.layers[0];
        if (!layer) throw new Error('missing layer');
        const labels = layer.landmarks.map(l => l.label);
        expect(labels).toEqual(expect.arrayContaining(['Start', 'Koopa Bank', 'Bowser space', 'Star spot 1', 'Star spot 2']));

        /* World space (100, 0, 200) projects cleanly inside the SVG viewBox */
        const pt = worldToMapPoint(layer, { x: 100, y: 0, z: 200, headingDeg: 0 });
        expect(pt.u).toBeGreaterThan(24);
        expect(pt.u).toBeLessThan(map.viewBox[0] - 24);
    });

    it('lists 14 board maps for NMVE.0 and explains missing or non-US ROMs', () => {
        const ext = mp3Extractor();
        expect(ext.listAssets([], 'files')).toEqual({
            assets: [],
            notes: ['No Mario Party 3 ROM found: choose your US dump (.z64, .v64 or .n64).'],
        });
        const palBytes = new Uint8Array(0x80);
        new DataView(palBytes.buffer).setUint32(0, 0x80371240);
        palBytes.set([...'NMVP'].map(c => c.charCodeAt(0)), 0x3b);
        expect(ext.listAssets([file('mp3-pal.z64', palBytes)], 'files').notes[0]).toMatch(/NMVP\.0.*US ROM/);

        const usBytes = new Uint8Array(0x80);
        new DataView(usBytes.buffer).setUint32(0, 0x80371240);
        usBytes.set([...'NMVE'].map(c => c.charCodeAt(0)), 0x3b);
        expect(ext.listAssets([file('mp3-us.z64', usBytes)], 'files').assets).toHaveLength(14);
    });

    it('places P1..P4 and the Millennium Star from SpaceData/LinkData and caches across board events', () => {
        const c = console64('NMVE.0');
        c.write(S.omovl, 4, ovl('ChillyWaters'));
        c.write(S.GwSystem + O['GW_SYSTEM.current_board_index'], 1, 0);
        c.write(S.GwSystem + O['GW_SYSTEM.total_turns'], 1, 20);
        c.write(S.GwSystem + O['GW_SYSTEM.current_turn'], 1, 3);
        c.write(S.GwSystem + O['GW_SYSTEM.current_player_index'], 1, 1);

        /* 4 spaces in RAM (SpaceData.coords = 0.5 * rawMasuCoord -> scaled by 2 back to world coords) */
        const spacesAddr = 0x80200000;
        const linksAddr = 0x80201000;
        const chain0Addr = 0x80201100;
        c.write(S.gTotalSpaces, 2, 4);
        c.write(S.gTotalSpaces + 2, 2, 1);
        c.write(S.gTotalSpaces + 4, 4, spacesAddr);
        c.write(S.gTotalSpaces + 8, 4, linksAddr);

        const writeSpace = (i: number, type: number, rx: number, ry: number, rz: number) => {
            const base = spacesAddr + i * SIZES.SpaceData;
            c.write(base + O['SpaceData.space_type'], 1, type);
            c.writeFloat(base + O['SpaceData.coords'], rx);
            c.writeFloat(base + O['SpaceData.coords'] + 4, ry);
            c.writeFloat(base + O['SpaceData.coords'] + 8, rz);
        };
        /* Raw coords will be (0,0,0), (100,0,0), (200,0,0), (300,0,0) */
        writeSpace(0, 0, 0, 0, 0);
        writeSpace(1, 1, 50, 0, 0);
        writeSpace(2, 14, 100, 0, 0); // active Millennium Star space!
        writeSpace(3, 2, 150, 0, 0);

        c.write(linksAddr + O['LinkData.chainIndicies'], 2, 4);
        c.write(linksAddr + O['LinkData.spaces'], 4, chain0Addr);
        [0, 1, 2, 3].forEach((idx, k) => c.write(chain0Addr + k * 2, 2, idx));

        /* P1 walking between space 1 (100,0,0) and space 2 (200,0,0) via player_obj->coords = (70,0,0) -> (140,0,0) */
        const p1Obj = 0x80202000;
        c.writeFloat(p1Obj + O['Object.coords'], 70);
        c.writeFloat(p1Obj + O['Object.coords'] + 4, 0);
        c.writeFloat(p1Obj + O['Object.coords'] + 8, 0);

        const setPlayer = (i: number, chr: number, clink: number, cidx: number, obj = 0) => {
            const base = S.GwPlayer + i * SIZES.GW_PLAYER;
            c.write(base + O['GW_PLAYER.chr'], 1, chr);
            c.write(base + O['GW_PLAYER.clink'], 1, clink);
            c.write(base + O['GW_PLAYER.cidx'], 1, cidx);
            c.write(base + O['GW_PLAYER.player_obj'], 4, obj);
        };
        setPlayer(0, 0, 0, 1, p1Obj); // P1 Mario walking past space 1 toward space 2 (+X -> heading 90°)
        setPlayer(1, 2, 0, 3); // P2 Peach at space 3 (300, 0, 0), current turn
        setPlayer(2, 1, 0, 3); // P3 Luigi co-located at space 3 -> spread slightly
        setPlayer(3, 3, 0, 0); // P4 Yoshi at Start (0, 0, 0)

        const session = mp3Source.createSession(c.memory);
        const state1 = session?.poll();
        expect(state1?.position).toEqual({ x: 140, y: 0, z: 0, headingDeg: 90 });
        expect(state1?.npcs).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ id: 'p2', label: 'P2 Peach (turn)', x: 300, z: 0 }),
                expect.objectContaining({ id: 'p4', label: 'P4 Yoshi', x: 0, z: 0 }),
                expect.objectContaining({ id: 'star-2', label: 'Millennium Star', x: 200, z: 0 }),
            ]),
        );
        const p3 = state1?.npcs?.find(n => n.id === 'p3');
        expect(p3?.x).not.toBe(300);

        /* Swap overlay to board-event ('koopa') and wipe gTotalSpaces: cached runtime keeps everyone placed */
        c.write(S.omovl, 4, ovl('koopa'));
        c.write(S.gTotalSpaces, 4, 0);
        const state2 = session?.poll();
        expect(state2?.phase).toBe('cutscene');
        expect(state2?.locationId).toBe('chilly-waters');
        /* During board-event, uses space coordinates (space 1 = 100, 0, 0) rather than cutscene Object.coords */
        expect(state2?.position).toEqual({ x: 100, y: 0, z: 0, headingDeg: 90 });
        expect(state2?.npcs?.some(n => n.label === 'Millennium Star')).toBe(true);

        /* Returning to menus clears the cached board so a new match's opboard intro doesn't leak old Star */
        c.write(S.omovl, 4, ovl('modesel'));
        expect(session?.poll()?.phase).toBe('menu');
        c.write(S.omovl, 4, ovl('opboard'));
        c.write(S.GwSystem + O['GW_SYSTEM.current_turn'], 1, 0);
        const freshIntro = session?.poll();
        expect(freshIntro?.position).toBeNull();
        expect(freshIntro?.npcs).toBeUndefined();
    });

    it('places Duel Mode players at P1/P2 bases on turn 0 before chains are assigned', () => {
        const raw: Mp3Raw = {
            overlay: ovl('duel01'),
            board: 0,
            totalTurns: 20,
            turn: 0,
            currentPlayer: 0,
            bankCoins: 0,
            playMode: 2,
            partyStarted: true,
            story: {
                stagesCleared: 0,
                character: 0,
                difficulty: 0,
                stageRanks: Array.from({ length: 12 }, () => 0),
                finalRank: 0,
                records: Array.from({ length: 6 }, () => ({ stageRanks: Array.from({ length: 12 }, () => 0), finalRank: 0, difficulty: 0 })),
            },
            players: [
                { chr: 0, stat: 0, coins: 10, stars: 0, items: [C.ITEM_NONE, C.ITEM_NONE, C.ITEM_NONE], minigameCoins: 0, mostCoins: 10, happening: 0, partners: NO_PARTNERS },
                { chr: 5, stat: C.PLAYER_IS_CPU, coins: 10, stars: 0, items: [C.ITEM_NONE, C.ITEM_NONE, C.ITEM_NONE], minigameCoins: 0, mostCoins: 10, happening: 0, partners: NO_PARTNERS },
            ],
            boardRuntime: {
                spaces: [
                    { spaceType: 9, x: -200, y: 0, z: 0 },
                    { spaceType: 6, x: 0, y: 0, z: 0 },
                    { spaceType: 7, x: 200, y: 0, z: 0 },
                ],
                chains: [[0, 1, 2]],
            },
        };
        const state = mp3State(raw, 0);
        expect(state.locationId).toBe('duel-map-1');
        expect(state.position).toMatchObject({ x: -200, y: 0, z: 0 });
        expect(state.npcs).toEqual([expect.objectContaining({ id: 'p2', label: 'P2 DK', x: 200, z: 0 })]);
    });
});

const romPath = process.env['MP3_ROM'];

describe.skipIf(!romPath)('Mario Party 3 US ROM board extraction (all 14 Party & Duel boards)', () => {
    let romBytes: Uint8Array;
    let rom: Rom;

    beforeAll(() => {
        romBytes = new Uint8Array(fs.readFileSync(romPath!));
        rom = readRom(file('Mario Party 3 (US).z64', romBytes));
    });

    it('extracts every Party board, Tutorial board, and Duel map cleanly', () => {
        const ext = mp3Extractor();
        const inputs = [file('Mario Party 3 (US).z64', romBytes)];
        const listed = ext.listAssets(inputs, 'files');
        expect(listed.assets).toHaveLength(14);

        for (const spec of MP3_BOARD_SPECS) {
            const board = readMp3Board(rom, spec);
            expect(board.spaces.length).toBeGreaterThan(20);
            expect(board.chains.length).toBeGreaterThanOrEqual(1);
            if (spec.starMasuRom !== undefined) {
                expect(board.starSpaces).toHaveLength(8);
            } else if (spec.id === 'tutorial-board') {
                expect(board.starSpaces).toHaveLength(1);
            }

            const outputs = ext.buildAsset(spec.id, inputs);
            expect(outputs).toHaveLength(2);
            for (const o of outputs) {
                expect(() => AssetOutputSchema.parse(o)).not.toThrow();
            }
            const loc = outputs.find(o => o.kind === 'location');
            expect(loc?.kind === 'location' && loc.location.map?.layers[0]?.landmarks.length).toBeGreaterThan(2);
        }
    });

    /* msetup (ROM 0x501C00, vram 0x801059A0, marioparty3.yaml) keeps each Story stage's map and kind at 0x80119478 and 0x80119488 */
    it("copies Story Mode's stage maps and kinds from msetup's tables", () => {
        const msetupRom = 0x501c00;
        const msetupVram = 0x801059a0;
        const table = (vram: number) => [...romBytes.subarray(msetupRom + vram - msetupVram, msetupRom + vram - msetupVram + STORY_STAGE_MAPS.length)];
        expect(table(0x80119478)).toEqual(STORY_STAGE_MAPS);
        expect(table(0x80119488)).toEqual(STORY_STAGE_KINDS);
    });
});
