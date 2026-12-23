import fs from 'node:fs';
import path from 'node:path';
import type { MapLandmark } from '@gameslate/sdk';
import { evaluate, type GameState } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { rdramMemory } from '../rdram-memory.js';
import { readRom } from '../rom.js';
import { PLAYABLE_AREAS, readAreaRooms, readAssetOffsets } from './hit.js';
import { itemPins } from './pins.js';
import { pm64Source } from './source.js';
import { getAreaOfRoom, PM64_FLAGGED_STAR_PIECES, starPieceCollectibles } from './star-pieces.js';

/*
 * Star Pieces picked up in the running game (README, Verification), when given: PM64_ROM=<US .z64>
 * and PM64_STAR_PIECE_SNAPSHOTS=<a folder with one `gameslate drive attract` snapshot folder for
 * each pickup>. Nothing from either is committed. Each run loads a shared save and picks up one.
 */
const ROM_PATH = process.env.PM64_ROM;
const RUNS = process.env.PM64_STAR_PIECE_SNAPSHOTS;
/* world units between Mario and the pin as the piece is his: he is over it, or its drop beside him */
const PICKUP_UNITS = 60;
/* room to read the runs' snapshots on a loaded machine; not a budget */
const READ_RUNS_MS = 120_000;

const file = (bytes: Uint8Array) => ({ name: 'pm64.z64', size: bytes.length, read: (offset: number, length: number) => bytes.subarray(offset, offset + length) });

function statesOf(run: string): Array<{ frame: string; state: GameState }> {
    const dir = path.join(RUNS ?? '', run);
    return fs
        .readdirSync(dir)
        .filter(f => fs.existsSync(path.join(dir, f, 'rdram.bin')))
        .sort()
        .flatMap(frame => {
            const state = pm64Source.createSession(rdramMemory(new Uint8Array(fs.readFileSync(path.join(dir, frame, 'rdram.bin'))), 'NMQE.0'))?.poll();
            return state?.phase === 'in_stage' ? [{ frame, state }] : [];
        });
}

const collected = (state: GameState) => starPieceCollectibles().flatMap(e => (e.collectedBy && evaluate(e.collectedBy, state) === 'met' ? [e] : []));

describe.runIf(ROM_PATH && RUNS)('Star Pieces picked up in a running game', () => {
    const pinsByRoom = new Map<string, MapLandmark[]>();
    const roomIndex = new Map<string, number>();
    beforeAll(() => {
        const rom = readRom(file(new Uint8Array(fs.readFileSync(ROM_PATH ?? ''))));
        const assets = readAssetOffsets(rom);
        for (const area of PLAYABLE_AREAS)
            for (const room of readAreaRooms(rom, area.areaIndex, area.code, assets)) {
                pinsByRoom.set(room.code, itemPins(room.placements));
                roomIndex.set(room.code, room.mapIndex);
            }
    }, READ_RUNS_MS);

    it('ticks the one row, and turns the one pin, of the piece Mario takes', () => {
        const runs = fs.readdirSync(RUNS ?? '');
        const ways = new Set<string>();
        for (const run of runs) {
            const states = statesOf(run);
            const first = states[0];
            if (!first) throw new Error(`${run} has no snapshot in play`);
            const before = collected(first.state).map(e => e.id);
            const taken = states.find(({ state }) => collected(state).length > before.length);
            if (!taken?.state.position) throw new Error(`${run} takes no Star Piece in play`);
            const newly = collected(taken.state).filter(e => !before.includes(e.id));
            expect(newly, run).toHaveLength(1);
            const row = newly[0];
            const [, room = '', way = ''] = PM64_FLAGGED_STAR_PIECES.find(([flag]) => row?.id === `star_piece_gf${flag}`) ?? [];
            expect([getAreaOfRoom(room).id, roomIndex.get(room)], run).toEqual([taken.state.locationId, taken.state.position.roomId]);
            ways.add(way);
            const pin = pinsByRoom.get(room)?.find(p => p.id === row?.pinId);
            if (!pin?.collectedBy) throw new Error(`${run}: ${row?.id ?? 'no row'} has no pin`);
            expect([evaluate(pin.collectedBy, first.state), evaluate(pin.collectedBy, taken.state)], run).toEqual(['unmet', 'met']);
            expect(Math.hypot(pin.world[0] - taken.state.position.x, pin.world[2] - taken.state.position.z), run).toBeLessThan(PICKUP_UNITS);
            const turned = [...pinsByRoom].flatMap(([code, pins]) => pins.flatMap(p => (p.collectedBy && evaluate(p.collectedBy, first.state) !== evaluate(p.collectedBy, taken.state) ? [`${code} ${p.id}`] : [])));
            expect(turned, run).toEqual([`${room} ${pin.id}`]);
            /* the count goes up as the message shows, and no other piece ticks for the rest of the run */
            for (const { frame, state } of states.slice(states.indexOf(taken))) expect(collected(state).map(e => e.id).sort(), `${run} ${frame}`).toEqual([...before, row?.id].sort());
            expect(states.at(-1)?.state.counters?.starPieces, run).toBe((first.state.counters?.starPieces ?? NaN) + 1);
        }
        /* in the open, from a tree and from under a panel */
        expect([...ways]).toEqual(expect.arrayContaining(['field', 'tree', 'panel']));
    }, READ_RUNS_MS);
});
