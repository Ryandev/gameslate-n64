import type { InputFile } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C } from './addresses.js';
import { courseLayout, FACE_ICON_ASSET, mgExtractor } from './assets.js';
import { COURSES } from './data.js';
import { MAIN_GROUND, MINI_GOLF_GROUND } from './map.js';

/* A file holding only an N64 header (.z64 order) with this game code and version: no game bytes. */
function headerOnly(name: string, code: string, version = 0): InputFile {
    const bytes = new Uint8Array(0x40);
    new DataView(bytes.buffer).setUint32(0, 0x80371240);
    bytes.set(Array.from(code, ch => ch.charCodeAt(0)), 0x3b);
    bytes[0x3f] = version;
    return { name, size: bytes.length, read: (offset, length) => bytes.subarray(offset, offset + length) };
}

const US = headerOnly('Mario Golf (USA).z64', 'NMFE');
const EUROPE = headerOnly('Mario Golf (Europe).z64', 'NMFP');
const OTHER_GAME = headerOnly('Mario Kart 64 (USA).z64', 'NKTE');
const NOT_A_ROM: InputFile = { name: 'notes.txt', size: 0x40, read: (_, length) => new Uint8Array(length) };

describe("Mario Golf's asset extractor", () => {
    it('lists every course from the US ROM, among other files', () => {
        const listed = mgExtractor().listAssets([NOT_A_ROM, OTHER_GAME, US], 'files');
        expect(listed.assets.map(a => a.id)).toEqual([...COURSES.map(c => c.id), FACE_ICON_ASSET]);
        expect(listed.assets[0]?.label).toBe('Toad Highlands hole maps');
        expect(listed.notes).toEqual([]);
    });

    it("lists nothing from another region's ROM, and says which one it found", () => {
        expect(mgExtractor().listAssets([OTHER_GAME, EUROPE], 'files')).toEqual({
            assets: [],
            notes: ['Mario Golf (Europe).z64 is Mario Golf NMFP.0; maps are built from the US ROM (NMFE.0) only.'],
        });
    });

    it('lists nothing without a Mario Golf ROM, and asks for the US dump', () => {
        expect(mgExtractor().listAssets([NOT_A_ROM, OTHER_GAME], 'files')).toEqual({
            assets: [],
            notes: ['No Mario Golf ROM found: choose your US dump (.z64, .v64 or .n64).'],
        });
    });

    it('refuses a course it never listed', () => {
        expect(() => mgExtractor().buildAsset('rainbow-road', [US])).toThrow(/no course rainbow-road/);
    });

    it.each([
        [0, MAIN_GROUND, 18, false],
        [5, MAIN_GROUND, 18, false],
        /* MINI_GOLF_COURSE_INDEX: Luigi's Garden (1) */
        [6, MINI_GOLF_GROUND, 18, true],
        [11, MINI_GOLF_GROUND, 18, true],
        /* DRIVING_RANGE_COURSE_INDEX: its record's one hole, full size */
        [12, MAIN_GROUND, 1, false],
    ])('draws course %i on its ground, with its holes and their size', (course, ground, holeCount, mini) => {
        expect(courseLayout(course)).toEqual({ ground, holeCount, mini });
    });

    it('pins the boundaries the table above is built on', () => {
        expect([C.MINI_GOLF_COURSE_INDEX, C.DRIVING_RANGE_COURSE_INDEX, COURSES.length]).toEqual([6, 12, 13]);
    });

    it.each([-1, 13])('has no course %i', course => {
        expect(() => courseLayout(course)).toThrow(`no course ${course}`);
    });
});
