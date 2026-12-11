import { describe, expect, it } from 'vitest';
import { pseudoRandomBytes } from './decompress.cases.js';
import { encodeD64, tokenize } from './decompress.encode.js';
import { buildWad, roomLevel } from './synthetic-wad.js';
import { findLump, lumpBytes, mapWad, readWad, romWad, spriteLumpBytes } from './wad.js';
import { packedSpriteLump } from './synthetic-sprite.js';

/* 30000 bytes of our own with repeats, packed by the test encoder: no game data */
const SYNTHETIC_PLAIN = pseudoRandomBytes(7, 30000, 16);
const SYNTHETIC_PACKED = encodeD64(tokenize(SYNTHETIC_PLAIN)).bytes;

describe('a Doom 64 WAD', () => {
    const plain = new Uint8Array([1, 2, 3, 4, 5]);
    const wad = readWad(
        buildWad([
            { name: 'PLAIN', data: plain },
            { name: 'PACKED', data: SYNTHETIC_PACKED, packedSize: 30000 },
            { name: 'ENDOFWAD', data: new Uint8Array(0) },
        ]),
        'test',
    );

    it('reads the directory, names without the packed bit', () => {
        expect(wad.lumps.map(l => [l.name, l.size, l.compressed])).toEqual([
            ['PLAIN', 5, false],
            ['PACKED', 30000, true],
            ['ENDOFWAD', 0, false],
        ]);
        expect(findLump(wad, 'PACKED')).toBe(1);
        expect(findLump(wad, 'MISSING')).toBeUndefined();
    });

    it('reads a plain lump as stored and unpacks a packed one up to the next lump', () => {
        expect(lumpBytes(wad, 0)).toEqual(plain);
        expect(lumpBytes(wad, 1)).toEqual(SYNTHETIC_PLAIN);
    });

    it("unpacks a sprite lump with the sprites' scheme, up to the next lump", () => {
        const { plain, ...sprite } = packedSpriteLump('SHOTA0', 0xf801);
        const end = { name: 'ENDOFWAD', data: new Uint8Array(0) };
        expect(spriteLumpBytes(readWad(buildWad([sprite, end]), 'test'), 0)).toEqual(plain);
    });

    it('refuses a sprite lump stored unpacked, or with no lump after it', () => {
        expect(() => spriteLumpBytes(wad, 0)).toThrow(/isn't packed/);
        const last = readWad(buildWad([packedSpriteLump('SHOTA0', 0xf801)]), 'test');
        expect(() => spriteLumpBytes(last, 0)).toThrow(/no next lump/);
    });

    it('refuses a packed lump with no lump after it to end it', () => {
        const last = readWad(buildWad([{ name: 'PACKED', data: SYNTHETIC_PACKED, packedSize: 30000 }]), 'test');
        expect(() => lumpBytes(last, 0)).toThrow(/no next lump/);
    });

    it('refuses what is not an IWAD, and a directory that runs past the bytes', () => {
        expect(() => readWad(new Uint8Array([0x50, 0x57, 0x41, 0x44, 0, 0, 0, 0, 12, 0, 0, 0]), 'test')).toThrow(/not IWAD/);
        const bytes = buildWad([{ name: 'PLAIN', data: plain }]);
        bytes[4] = 2;
        expect(() => readWad(bytes, 'test')).toThrow(/doesn't fit/);
    });

    it('opens a level\'s own WAD from its MAPxx lump', () => {
        const level = buildWad(roomLevel());
        const outer = readWad(buildWad([{ name: 'MAP07', data: level }]), 'test');
        expect(mapWad(outer, 7).lumps.map(l => l.name).slice(0, 3)).toEqual(['MAP01', 'THINGS', 'LINEDEFS']);
        expect(() => mapWad(outer, 8)).toThrow(/no MAP08/);
    });

    it('finds the ROM\'s WAD only in the build whose code it read the offset from', () => {
        expect(() => romWad(new Uint8Array(0x70000), 'NDME.1')).toThrow(/no WAD offset for Doom 64 build NDME.1/);
        expect(() => romWad(new Uint8Array(0x70000), 'NDME.0')).toThrow(/not IWAD/);
    });
});
