import fs from 'node:fs';
import path from 'node:path';
import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { ADDRESSES as A, AREA_STAGES, DATA_RAM_TO_ROM } from './addresses.js';
import { bhSource } from './source.js';
import { STAGE_COUNTS, STAGE_MISSIONS, STAGE_NIBBLE, STAGE_SLOTS, STAGES, stageIndex } from './stages.js';
import { rdramMemory, romFile } from './synthetic-rom.js';
import { readRom } from '../rom.js';

/*
 * Against the player's ROM and the TAS replay's snapshots, when given (BMH_ROM, BMH_SNAPSHOTS: map.test.ts):
 * the committed stage counts are the game's area table, and the stage table reads what the planet
 * screens showed.
 */
const ROM_PATH = process.env.BMH_ROM;
const SNAPSHOTS = process.env.BMH_SNAPSHOTS;
/* a KSEG0 address's offset in RDRAM */
const RDRAM_MASK = 0x1fffffff;

describe('Bomberman Hero stages', () => {
    it('lists one mission a stage, with unique ids', () => {
        expect(new Set(STAGE_MISSIONS.map(m => m.id)).size).toBe(STAGES.length);
        /* the game's 72 stages (README): a miscopied count changes the sum */
        expect(STAGE_COUNTS.flat().reduce((a, b) => a + b, 0)).toBe(72);
        expect(STAGES).toHaveLength(72);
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

    /* the frames the README cites: a results screen as its stage turns 5, planet 3's first area on its planet screen, and 1/1/2 at 1 */
    it.runIf(SNAPSHOTS).each<[string, number, number, number, number]>([
        ['017500', 1, 1, 3, 5],
        ['047500', 1, 2, 6, 5],
        ['090000', 2, 1, 5, 5],
        ['212500', 3, 1, 1, 5],
        ['212500', 3, 1, 2, 5],
        ['212500', 3, 1, 3, 5],
        ['212500', 3, 1, 4, 5],
        ['212500', 3, 1, 5, 5],
        ['010000', 1, 1, 2, 1],
    ])('reads frame %s stage %s/%s/%s as %s', (frame, planet, area, stage, nibble) => {
        const ram = new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin')));
        const byte = ram[(A.stageTable & RDRAM_MASK) + stageIndex({ planet, area, stage })];
        if (byte === undefined) throw new Error(`frame ${frame}'s RAM is short`);
        expect(byte & STAGE_NIBBLE).toBe(nibble);
        const state = bhSource.createSession(rdramMemory(ram))?.poll();
        const mission = STAGE_MISSIONS.find(m => m.id === `stage-${planet}-${area}-${stage}`);
        if (!state || !mission) throw new Error(`frame ${frame} polls and stage ${planet}/${area}/${stage} has a mission`);
        expect(evaluate(mission.done, state)).toBe('met');
    });
});

/*
 * The save run of 2026-12-07 (BMH_SAVE_SNAPSHOTS: the `gameslate drive attract` folder of run 5,
 * verify/bomberman-hero-load-save.steps): file 1 of a save shared on GameFAQs (1148) on the Score
 * pages, which show each stage's clear-point medal and the planet's total. The pack reads these
 * screens as the title (no game set up), so the table is read here by its layout alone.
 */
const SAVE_SNAPSHOTS = process.env.BMH_SAVE_SNAPSHOTS;

describe.runIf(SAVE_SNAPSHOTS)('the save run, against its Score pages', () => {
    /* frame, planet, each area's medals as the page shows them, and its Clear Points total */
    it.each<[string, number, number[][], number]>([
        ['006180', 1, [[4, 3, 5, 4, 4], [4, 3, 4, 2, 3, 3, 2], [4, 3, 2, 4]], 54],
        ['007200', 2, [[2, 1, 2, 3, 2], [2, 2, 1, 4, 1, 1], [4, 3, 5, 1]], 34],
    ])('reads frame %s: planet %s medal by medal', (frame, planet, medals, total) => {
        const ram = new Uint8Array(fs.readFileSync(path.join(SAVE_SNAPSHOTS ?? '', frame, 'rdram.bin')));
        const nibble = (area: number, stage: number) => {
            const offset = (A.stageTable & RDRAM_MASK) + stageIndex({ planet, area, stage });
            const byte = ram[offset];
            if (byte === undefined) throw new Error(`frame ${frame}'s RAM is short at 0x${offset.toString(16)}`);
            return byte & STAGE_NIBBLE;
        };
        const read = (STAGE_COUNTS[planet - 1] ?? []).map((count, a) => Array.from({ length: count }, (_, s) => nibble(a + 1, s + 1)));
        expect(read).toEqual(medals);
        /* the page's printed Clear Points: a check that the medals above were copied off the screen whole, not a read of RAM */
        expect(medals.flat().reduce((a, b) => a + b, 0)).toBe(total);
    });
});
