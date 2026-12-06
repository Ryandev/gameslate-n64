/*
 * Builds small Doom 64 WADs from bytes we write, for the tests (never shipped: only tests import
 * it). Layouts as level.ts reads them, little-endian.
 */

export interface LumpSpec {
    name: string;
    data: Uint8Array;
    /** stored packed: the name's first byte gets its top bit, `size` says the unpacked size */
    packedSize?: number;
}

/** An IWAD of these lumps, the directory after them. */
export function buildWad(lumps: readonly LumpSpec[]): Uint8Array {
    const dataBytes = lumps.reduce((n, l) => n + l.data.length, 0);
    const out = new Uint8Array(12 + dataBytes + 16 * lumps.length);
    const v = new DataView(out.buffer);
    out.set([0x49, 0x57, 0x41, 0x44]);
    v.setInt32(4, lumps.length, true);
    v.setInt32(8, 12 + dataBytes, true);
    let pos = 12;
    lumps.forEach((l, i) => {
        out.set(l.data, pos);
        const entry = 12 + dataBytes + 16 * i;
        v.setInt32(entry, pos, true);
        v.setInt32(entry + 4, l.packedSize ?? l.data.length, true);
        for (let c = 0; c < l.name.length; c++) out[entry + 8 + c] = l.name.charCodeAt(c);
        if (l.packedSize !== undefined) out[entry + 8] = l.name.charCodeAt(0) | 0x80;
        pos += l.data.length;
    });
    return out;
}

/** Little-endian records: each row a list of [width in bytes, value]. */
export function rows(...records: Array<Array<[2 | 4, number]>>): Uint8Array {
    const size = records.reduce((n, r) => n + r.reduce((m, [w]) => m + w, 0), 0);
    const out = new Uint8Array(size);
    const v = new DataView(out.buffer);
    let at = 0;
    for (const r of records)
        for (const [w, value] of r) {
            if (w === 2) v.setInt16(at, value, true);
            else v.setInt32(at, value, true);
            at += w;
        }
    return out;
}

const s = (n: number): [2, number] => [2, n];
const i = (n: number): [4, number] => [4, n];
const FIXED = 65536;

/*
 * A 256 x 128 room, corners (0, 0), (256, 0), (256, 128), (0, 128), split by a two-sided line at
 * x = 128 into a west sector (floor 0) and an east one (floor 24, a secret). Its north wall in the
 * east exits; the west's south wall runs macro 0, which ends the level by the secret exit (and
 * copies sector flags over tag 9). The player starts at (64, 64); a blue keycard lies at (192, 64)
 * on Watch me die! only, a box of shells at (32, 32) on every skill, and a medikit with tid 5 at
 * (200, 100) on the easier skills, counted as a secret when picked up.
 */
export function roomLevel(): LumpSpec[] {
    const vertices = rows(
        ...[[0, 0], [128, 0], [256, 0], [256, 128], [128, 128], [0, 128]].map(([x = 0, y = 0]) => [i(x * FIXED), i(y * FIXED)]),
    );
    /* v1, v2, flags, special, tag, front side, back side */
    const line = (v1: number, v2: number, flags: number, special: number, front: number, back = -1) => [s(v1), s(v2), i(flags), s(special), s(0), s(front), s(back)];
    const lines = rows(
        line(0, 1, 0x1, 256, 0),
        line(1, 2, 0x1, 0, 1),
        line(2, 3, 0x1, 0, 1),
        line(3, 4, 0x1, 52, 1),
        line(4, 5, 0x1, 0, 0),
        line(5, 0, 0x81, 0, 0),
        line(1, 4, 0x4, 0, 1, 0),
    );
    const sides = rows(...[0, 1].map(sector => [s(0), s(0), s(0), s(0), s(0), s(sector)]));
    const sector = (floor: number, flags: number) => [s(floor), s(128), s(0), s(0), s(0), s(0), s(0), s(0), s(0), s(0), s(0), s(flags)];
    const sectors = rows(sector(0, 0), sector(24, 0x20));
    /* v1, v2, angle, line, side, offset: subsector 0 starts on the split's back side (the west's
     * sidedef), 1 at the east's south wall */
    const segs = rows([s(4), s(1), s(0), s(6), s(1), s(0)], [s(1), s(2), s(0), s(1), s(0), s(0)]);
    const subsectors = rows([s(1), s(0)], [s(1), s(1)]);
    const leafs = rows([s(4), s(0), s(0), s(1), s(-1), s(4), s(-1), s(5), s(-1)], [s(4), s(1), s(1), s(2), s(-1), s(3), s(-1), s(4), s(-1)]);
    /* x, y, z, angle, type, options, tid */
    const things = rows(
        [s(64), s(64), s(0), s(90), s(1), s(7), s(0)],
        [s(192), s(64), s(0), s(0), s(5), s(4), s(0)],
        [s(32), s(32), s(0), s(0), s(2049), s(7), s(0)],
        [s(200), s(100), s(0), s(0), s(2012), s(0x103), s(5)],
    );
    /* one macro of three actions: raise a floor (20), the secret exit (124), copy sector flags
     * over tag 9 (220); then the end mark */
    const macros = rows([s(1), s(3), s(3)], [s(1), s(0), s(20)], [s(1), s(33), s(124)], [s(1), s(9), s(220)], [s(0), s(0), s(0)]);
    const empty = new Uint8Array(0);
    return [
        { name: 'MAP01', data: empty },
        { name: 'THINGS', data: things },
        { name: 'LINEDEFS', data: lines },
        { name: 'SIDEDEFS', data: sides },
        { name: 'VERTEXES', data: vertices },
        { name: 'SEGS', data: segs },
        { name: 'SSECTORS', data: subsectors },
        { name: 'NODES', data: empty },
        { name: 'SECTORS', data: sectors },
        { name: 'REJECT', data: empty },
        { name: 'BLOCKMAP', data: empty },
        { name: 'LEAFS', data: leafs },
        { name: 'LIGHTS', data: empty },
        { name: 'MACROS', data: macros },
    ];
}
