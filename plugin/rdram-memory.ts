import { Bytes } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';

/* Test-only (never shipped: only tests import it). */

const KSEG0 = 0x80000000n;

/** An rdram.bin snapshot as the console's memory (big-endian, guest 0x80000000 + offset). */
export function rdramMemory(bytes: Uint8Array, buildId: string): GameMemory {
    /* KSEG0 only, as the host's reader: a null or stray pointer reads null, not low RDRAM */
    const inRdram = (address: bigint, n: number) =>
        address >= KSEG0 && address + BigInt(n) <= KSEG0 + BigInt(bytes.length);
    const at = (guest: number) => guest & 0x1fffffff;
    return {
        buildId,
        commandLine: [],
        moduleBase: 0n,
        read: (address, n) => {
            if (!inRdram(address, n)) return null;
            const i = at(Number(address));
            return new Bytes(bytes.slice(i, i + n));
        },
        isValidRange: inRdram,
        resolveSymbol: () => null,
        refreshMappings: () => {},
    };
}
