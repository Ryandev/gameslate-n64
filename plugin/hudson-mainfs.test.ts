import { describe, expect, it } from 'vitest';
import { readMainfsFile, type MainfsLayout } from './hudson-mainfs.js';
import { encodeMp3LzStream } from './hudson-lz.encode.js';
import type { Rom } from './rom.js';

/* A hand-made archive at 0x10: two directories; directory 1 holds a stored file, an LZ file and one with codec 2. */
function archive(): { rom: Rom; layout: MainfsLayout } {
    const bytes = new Uint8Array(0x200);
    const v = new DataView(bytes.buffer);
    const fs = 0x10;
    v.setUint32(fs, 2);
    v.setUint32(fs + 4, 0x0c);
    v.setUint32(fs + 8, 0x20);
    v.setUint32(fs + 0x0c, 0);
    const dir = fs + 0x20;
    v.setUint32(dir, 3);
    v.setUint32(dir + 4, 0x10);
    v.setUint32(dir + 8, 0x20);
    v.setUint32(dir + 12, 0x40);
    v.setUint32(dir + 0x10, 3);
    v.setUint32(dir + 0x14, 0);
    bytes.set([7, 8, 9], dir + 0x18);
    const lz = encodeMp3LzStream([{ literal: 0x41 }, { literal: 0x42 }, { position: 958, length: 4 }]);
    v.setUint32(dir + 0x20, 6);
    v.setUint32(dir + 0x24, 1);
    bytes.set(lz, dir + 0x28);
    v.setUint32(dir + 0x40, 4);
    v.setUint32(dir + 0x44, 2);
    return { rom: { buildId: 'TEST.0', bytes, view: v }, layout: { romOffset: fs, dirCount: 2 } };
}

describe('readMainfsFile', () => {
    it('reads a stored file and unpacks a codec-1 file', () => {
        const { rom, layout } = archive();
        expect([...readMainfsFile(rom, layout, 1, 0, 'stored')]).toEqual([7, 8, 9]);
        /* two literals land at window 958 and 959; the match copies them twice over */
        expect([...readMainfsFile(rom, layout, 1, 1, 'lz')]).toEqual([0x41, 0x42, 0x41, 0x42, 0x41, 0x42]);
    });

    it('refuses a wrong archive, a directory or file past its count, and an unknown codec', () => {
        const { rom, layout } = archive();
        expect(() => readMainfsFile(rom, { ...layout, dirCount: 73 }, 1, 0, 'x')).toThrow(/2 directories, not 73/);
        expect(() => readMainfsFile(rom, layout, 2, 0, 'x')).toThrow(/directory 2 >= 2/);
        expect(() => readMainfsFile(rom, layout, 1, 3, 'x')).toThrow(/file 0x3 >= 3/);
        expect(() => readMainfsFile(rom, layout, 1, 2, 'x')).toThrow(/unsupported mainfs codec 2/);
        expect(() => readMainfsFile(rom, { ...layout, romOffset: 0x1fe }, 1, 0, 'x')).toThrow(/outside the ROM/);
        rom.view.setUint32(0x30 + 0x10, 0x200);
        expect(() => readMainfsFile(rom, layout, 1, 0, 'big')).toThrow(/big: stored file runs past the ROM/);
        rom.view.setUint32(0x30 + 0x20, 70000);
        expect(() => readMainfsFile(rom, layout, 1, 1, 'board 0x45')).toThrow(/^board 0x45: hudson-lz: output length 70000/);
    });
});
