import fs from 'node:fs';
import path from 'node:path';
import { evaluate, type GameState, type MapLandmark } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { rdramMemory } from '../rdram-memory.js';
import { DKR_US, dkrExtractor } from './assets.js';
import { DKR_CHECKLISTS } from './checklists.js';
import { dkrSource } from './source.js';

/*
 * Central Area's golden balloons taken in a running game (README, Verification), when given:
 * DKR_ROM=<US 1.1 .z64> and DKR_BALLOON_SNAPSHOTS=<a `gameslate drive attract` snapshot folder>.
 * Nothing from either is committed. The run loads a shared save and drives into the balloons.
 */
const ROM_PATH = process.env.DKR_ROM;
const SNAPSHOTS = process.env.DKR_BALLOON_SNAPSHOTS;
const HUB = 'central-area';
/* a balloon wanders round the spot it is placed at (func_8001C6C4), and the car can be on its far side as it is taken */
const WANDER_UNITS = 250;
const READ_RUN_MS = 120_000;

const file = (bytes: Uint8Array) => ({ name: 'dkr', size: bytes.length, read: (offset: number, length: number) => bytes.subarray(offset, offset + length) });

describe.runIf(ROM_PATH && SNAPSHOTS)('golden balloons taken in a running game', () => {
    let pins: MapLandmark[] = [];
    let states: Array<{ frame: string; state: GameState }> = [];
    beforeAll(() => {
        const outputs = dkrExtractor().buildAsset(HUB, [file(new Uint8Array(fs.readFileSync(ROM_PATH ?? '')))]);
        pins = outputs.flatMap(o => (o.kind === 'location' ? (o.location.map?.layers ?? []).flatMap(l => l.landmarks ?? []) : []));
        states = fs
            .readdirSync(SNAPSHOTS ?? '')
            .filter(f => fs.existsSync(path.join(SNAPSHOTS ?? '', f, 'rdram.bin')))
            .sort()
            .flatMap(frame => {
                const state = dkrSource.createSession(rdramMemory(new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin'))), DKR_US))?.poll();
                return state?.phase === 'in_stage' && state.locationId === HUB ? [{ frame, state }] : [];
            });
    }, READ_RUN_MS);
    const rows = DKR_CHECKLISTS.find(set => set.counter === 'balloons')?.entries ?? [];
    const ticked = (state: GameState) => rows.filter(e => e.collectedBy && evaluate(e.collectedBy, state) === 'met').map(e => e.id);
    const gone = (state: GameState) => pins.filter(p => p.collectedBy && evaluate(p.collectedBy, state) === 'met').map(p => p.id);

    it('ticks as many rows as the balloon count beside them, in every snapshot', () => {
        expect(states.length).toBeGreaterThan(1);
        for (const { frame, state } of states) expect(ticked(state), frame).toHaveLength(state.counters?.balloons ?? NaN);
    });

    it('ticks one row and turns one pin, the one the car is at, for each balloon taken', () => {
        const taken: string[] = [];
        for (const [i, { frame, state }] of states.entries()) {
            const before = states[i - 1]?.state;
            if (!before) continue;
            const newRows = ticked(state).filter(id => !ticked(before).includes(id));
            const newPins = gone(state).filter(id => !gone(before).includes(id));
            expect(newPins, frame).toHaveLength(newRows.length);
            if (newRows.length === 0) continue;
            expect(newRows, frame).toHaveLength(1);
            const pin = pins.find(p => p.id === newPins[0]);
            if (!pin || !state.position) throw new Error(`${frame}: a balloon taken with no pin or position`);
            expect(Math.hypot(pin.world[0] - state.position.x, pin.world[2] - state.position.z), `${frame} ${pin.id}`).toBeLessThan(WANDER_UNITS);
            /* a row's id is its balloon's own flag, the one the pin where the car is reads */
            expect(pin.collectedBy, frame).toEqual({ flag: newRows[0] });
            taken.push(...newRows);
        }
        expect(taken.length).toBeGreaterThan(1);
    });
});
