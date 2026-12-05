import { Bytes } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';

/** A synthetic 8 MB console memory read at guest addresses (0x80…), and a big-endian writer. */
export function console64(buildId: string) {
    const ram = new Uint8Array(8 * 1024 * 1024);
    const v = new DataView(ram.buffer);
    const at = (guest: number) => guest & 0x1fffffff;
    const memory: GameMemory = {
        buildId,
        commandLine: [],
        moduleBase: 0n,
        read: (address, n) => {
            const i = at(Number(address));
            return i + n <= ram.length ? new Bytes(ram.slice(i, i + n)) : null;
        },
        isValidRange: (address, n) => at(Number(address)) + n <= ram.length,
        resolveSymbol: () => null,
        refreshMappings: () => {},
    };
    const write = (guest: number, size: 1 | 2 | 4, value: number) => {
        if (size === 1) v.setInt8(at(guest), value);
        else if (size === 2) v.setInt16(at(guest), value);
        else v.setInt32(at(guest), value);
    };
    const writeFloat = (guest: number, value: number) => v.setFloat32(at(guest), value);
    return { memory, write, writeFloat };
}
