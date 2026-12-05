/* Test-only: builds board-spaces files for the parser and map tests. */

export interface TestSpace {
    flags?: number;
    type: number;
    /** raw record coordinates (the game multiplies them by 5) */
    raw: [number, number, number];
}

function chainTable(chains: readonly (readonly number[])[]): number[] {
    const words: number[] = [];
    let rel = chains.length * 2;
    for (const chain of chains) {
        words.push(rel);
        rel += 2 + chain.length * 2;
    }
    for (const chain of chains) words.push(chain.length, ...chain);
    return words;
}

/** A board-spaces file laid out as LoadBoardSpaces reads it (spaces.c). */
export function encodeBoardSpaces(spaces: readonly TestSpace[], chains: readonly (readonly number[])[], spareChains: readonly (readonly number[])[] = []): Uint8Array {
    const spacesOff = 12;
    const spareOff = spacesOff + spaces.length * 16;
    const spare = chainTable(spareChains);
    const chainsOff = spareOff + spare.length * 2;
    const table = chainTable(chains);
    const bytes = new Uint8Array(chainsOff + table.length * 2);
    const v = new DataView(bytes.buffer);
    [spaces.length, spareChains.length, chains.length, spacesOff, spareOff, chainsOff].forEach((w, i) => v.setUint16(i * 2, w));
    spaces.forEach((s, i) => {
        const at = spacesOff + i * 16;
        v.setUint16(at, s.flags ?? 0);
        v.setUint16(at + 2, s.type);
        s.raw.forEach((c, k) => v.setFloat32(at + 4 + k * 4, c));
    });
    spare.forEach((w, i) => v.setUint16(spareOff + i * 2, w));
    table.forEach((w, i) => v.setUint16(chainsOff + i * 2, w));
    return bytes;
}
