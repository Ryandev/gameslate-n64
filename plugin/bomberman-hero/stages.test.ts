import fs from 'node:fs';
import path from 'node:path';
import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { ADDRESSES as A, AREA_STAGES, DATA_RAM_TO_ROM } from './addresses.js';
import { bhSource } from './source.js';
import { STAGE_COUNTS, STAGE_MISSIONS, STAGE_SLOTS, STAGES } from './stages.js';
import { rdramMemory, romFile } from './synthetic-rom.js';
import { readRom } from '../rom.js';

/*
 * Against the player's ROM and the TAS replay's snapshots, when given (BMH_ROM, BMH_SNAPSHOTS: map.test.ts):
 * the committed stage counts are the game's area table, and the stage table reads what the planet
 * screens showed.
 */
const ROM_PATH = process.env.BMH_ROM;
const SNAPSHOTS = process.env.BMH_SNAPSHOTS;

describe('Bomberman Hero stages', () => {
    it('lists one mission a stage, with unique ids', () => {
        expect(new Set(STAGE_MISSIONS.map(m => m.id)).size).toBe(STAGES.length);
        expect(STAGE_COUNTS.flat().reduce((a, b) => a + b, 0)).toBe(STAGES.length);
    });

    it.runIf(ROM_PATH)("copies the stage counts from the ROM's area table", () => {
        const rom = readRom(romFile(new Uint8Array(fs.readFileSync(ROM_PATH ?? ''))));
        const entry = (planet: number, area: number) => A.areaStages - DATA_RAM_TO_ROM + (planet * STAGE_SLOTS.areas + area) * AREA_STAGES.size;
        const counts = Array.from({ length: STAGE_SLOTS.planets }, (_, p) => Array.from({ length: STAGE_SLOTS.areas }, (_, a) => rom.view.getUint8(entry(p, a) + AREA_STAGES.count)));
        const list = (p: number, a: number) => rom.view.getUint32(entry(p, a) + AREA_STAGES.list);
        /* planets 5 and 6: areas 2 and 3 count one stage and point at area 1's list, so they're left out */
        for (const p of [4, 5]) for (const a of [1, 2]) expect([counts[p]?.[a], list(p, a)], `planet ${p + 1} area ${a + 1}`).toEqual([1, list(p, 0)]);
        expect(counts.map((areas, p) => (p < 4 ? areas : areas.slice(0, 1)))).toEqual(STAGE_COUNTS);
    });

    it.runIf(SNAPSHOTS)("reads planet 2's 15 stages cleared at 5 points each on its planet screen (frame 127500)", () => {
        const ram = new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', '127500', 'rdram.bin')));
        const state = bhSource.createSession(rdramMemory(ram))?.poll();
        if (!state) throw new Error('frame 127500 polls');
        const planet2 = STAGE_MISSIONS.filter(m => m.id.startsWith('stage-2-'));
        expect(planet2).toHaveLength(15);
        expect(planet2.map(m => evaluate(m.done, state))).toEqual(planet2.map(() => 'met'));
        /* planets 1 and 2 cleared (16 + 15 stages, all at 5), planet 3 not yet entered */
        expect(state.counters).toMatchObject({ stagesCleared: 31, clearPoints: 155 });
        expect(STAGE_MISSIONS.filter(m => m.id.startsWith('stage-3-')).map(m => evaluate(m.done, state))).not.toContain('met');
    });
});
