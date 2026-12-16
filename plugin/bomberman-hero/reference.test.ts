import fs from 'node:fs';
import { ReferenceSectionSchema } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { ADDRESSES as A, CODE_RAM_TO_ROM, DATA_RAM_TO_ROM, PICKUP_CODE } from './addresses.js';
import { decodeItype, itypeName } from '../mips.js';
import { REFERENCE } from './reference.js';
import { STAGE_COUNTS, STAGE_STATE } from './stages.js';
import { romFile } from './synthetic-rom.js';
import { readRom } from '../rom.js';

/* Against the player's ROM when given (BMH_ROM: map.test.ts): the rules the Ref panel states are the code's. */
const ROM_PATH = process.env.BMH_ROM;
const MEDALS = 4;
const S16_BYTES = 2;

describe('Bomberman Hero reference', () => {
    it('is schema-valid, with a row a planet giving its stages and points', () => {
        for (const section of REFERENCE) expect(ReferenceSectionSchema.safeParse(section).success, section.id).toBe(true);
        const rows = REFERENCE.find(s => s.id === 'planets')?.entries[0]?.rows ?? [];
        expect(rows.map(r => r.label)).toEqual(['1. Planet Bomber', '2. Primus Star', '3. Kanatia Star', '4. Mazone Star', '5. Garaden Star', '6. Gossick Star']);
        expect(rows[0]?.detail).toBe('area 1: 5 stages, area 2: 7 stages, area 3: 4 stages (16 in all, up to 80 clear points)');
        expect(rows[5]?.detail).toBe('one area of 3 stages (3 in all, up to 15 clear points); the secret planet (see Clear points and medals)');
    });

    it.runIf(ROM_PATH)("matches the pickup code's limits and the top medal's threshold in the ROM", () => {
        const rom = readRom(romFile(new Uint8Array(fs.readFileSync(ROM_PATH ?? ''))));
        for (const { address, instruction, imm, what } of PICKUP_CODE) {
            const word = rom.view.getUint32(address - CODE_RAM_TO_ROM);
            expect([itypeName(word), decodeItype(word).imm], what).toEqual([instruction, imm]);
        }
        const top = STAGE_COUNTS.map((_, p) => rom.view.getInt16(A.medalThresholds - DATA_RAM_TO_ROM + p * MEDALS * S16_BYTES));
        expect(top).toEqual(STAGE_COUNTS.map(areas => areas.reduce((a, b) => a + b, 0) * STAGE_STATE.maxPoints));
    });
});

describe("DESIGN-11: the secret planet's needs on a Needs line of their own", () => {
    it('gives Gossick Star its own entry, what opens it on the Needs line, and gold its rule', () => {
        const entries = REFERENCE.find(s => s.id === 'scoring')?.entries ?? [];
        expect(entries.find(e => e.id === 'secret-planet')).toMatchObject({ title: 'Gossick Star, the secret planet', needsText: 'All 24 gold (Adok) bombs, and a gold medal on each of the first five planets' });
        expect(entries.find(e => e.id === 'medals')).toMatchObject({ needsText: 'For gold, every stage of that planet rated 5' });
        expect(entries.flatMap(e => e.notes ?? []).filter(n => /Gossick|needs/.test(n))).toEqual([]);
    });
});
