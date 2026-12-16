import type { CollectibleSet, Condition } from '@gameslate/sdk';
import { SAVE_SLOT } from './addresses.js';
import { mapLocationId } from './places.js';
import type { StageId } from './stages.js';

/*
 * The gold (Adok) bombs and the treasures: which save bit is which, and where each is placed.
 * An id table from the player's ROM, the way STAGE_COUNTS is: the placement lists (addresses.ts,
 * placements) give each type-0x27 record's parameter, the bit the pickup code sets, and the map
 * it is on; collectibles.test.ts checks this copy against the ROM. No position is committed: the
 * extractor reads those on the player's PC (placements.ts).
 *
 * Each bit is placed once. Maps 29 and 2F also hold a bit-0 record, at 30000, 30000, 30000, which
 * the spawner skips (addresses.ts, PLACEMENT.unplaced), so readPlacements leaves it out.
 */

export interface Placed extends StageId {
    /** the map index the record is in */
    map: number;
}

const at = (planet: number, area: number, stage: number, map: number): Placed => ({ planet, area, stage, map });

/** Each gold bomb bit's placement, bit 0 first. */
export const GOLD_BOMBS: readonly Placed[] = [
    at(1, 1, 4, 0x04),
    at(1, 1, 5, 0x05),
    at(1, 2, 5, 0x0c),
    at(1, 2, 6, 0x0e),
    at(1, 3, 1, 0x10),
    at(1, 3, 2, 0x11),
    at(2, 1, 2, 0x16),
    at(2, 1, 5, 0x19),
    at(2, 2, 2, 0x1b),
    at(2, 2, 4, 0x1e),
    at(2, 3, 1, 0x21),
    at(2, 3, 2, 0x22),
    at(3, 1, 3, 0x29),
    at(3, 1, 4, 0x2a),
    at(3, 2, 3, 0x2f),
    at(3, 2, 4, 0x31),
    at(3, 3, 1, 0x35),
    at(3, 3, 2, 0x36),
    at(4, 1, 2, 0x3c),
    at(4, 1, 4, 0x3e),
    at(4, 2, 1, 0x40),
    at(4, 2, 4, 0x43),
    at(4, 3, 2, 0x45),
    at(4, 3, 3, 0x46),
];

/** Each treasure, by its set (0 to 2: types 0x36 to 0x38) and bit: one placement each. */
export const TREASURES: ReadonlyArray<ReadonlyArray<Placed>> = [
    [at(1, 2, 5, 0x0c), at(1, 3, 2, 0x11), at(2, 2, 1, 0x1c), at(2, 3, 2, 0x22), at(3, 2, 3, 0x2f), at(3, 2, 6, 0x33), at(4, 1, 2, 0x3c), at(4, 2, 5, 0x42)],
    [at(1, 1, 5, 0x05), at(1, 3, 3, 0x12), at(2, 1, 2, 0x16), at(2, 2, 3, 0x1f), at(3, 1, 1, 0x27), at(3, 3, 1, 0x35), at(4, 1, 1, 0x3d), at(4, 3, 4, 0x47)],
    [at(1, 1, 3, 0x06), at(1, 2, 4, 0x0d), at(2, 1, 1, 0x68), at(2, 3, 1, 0x21), at(3, 1, 5, 0x08), at(3, 3, 4, 0x38), at(4, 2, 3, 0x4a), at(4, 3, 2, 0x45)],
];

const BITS_PER_BYTE = 8;
export const GOLD_BOMB_COUNT = GOLD_BOMBS.length;
export const TREASURE_COUNT = TREASURES.flat().length;

/* the flag sets the source fills: the save slot's bytes as the game keeps them */
export const GOLD_BOMBS_SET = 'goldBombs';
export const TREASURES_SET = 'treasures';
/* a flag: the spawner places treasures (addresses.ts, treasureMode) */
export const TREASURES_PLACED = 'treasuresPlaced';

const bitOf = (set: string, n: number): Condition => ({ bit: { set, index: Math.floor(n / BITS_PER_BYTE), mask: 1 << n % BITS_PER_BYTE } });

/** Gold bomb n is collected. */
export const goldBombTaken = (n: number): Condition => bitOf(GOLD_BOMBS_SET, n);
/** Treasure n of set k is collected: one byte a set. */
export const treasureTaken = (k: number, n: number): Condition => bitOf(TREASURES_SET, k * BITS_PER_BYTE + n);

/** How many bits are set in a save set; it must be SAVE_SLOT.setBytes long. */
export function countBits(bytes: readonly number[]): number {
    if (bytes.length !== SAVE_SLOT.setBytes) throw new Error(`a save set is ${bytes.length} bytes, not ${SAVE_SLOT.setBytes}`);
    return bytes.reduce((n, byte) => n + Array.from({ length: BITS_PER_BYTE }, (_, i) => (byte >> i) & 1).reduce((a, b) => a + b, 0), 0);
}

const stageName = ({ planet, area, stage }: StageId) => `Planet ${planet}, area ${area}, stage ${stage}`;
const pad = (n: number) => String(n).padStart(2, '0');

export const GOLD_BOMB_SET: CollectibleSet = {
    id: 'gold-bombs',
    title: 'Gold (Adok) bombs',
    noun: 'gold bomb',
    counter: 'goldBombs',
    entries: GOLD_BOMBS.map((place, n) => ({
        id: `gold-bomb-${pad(n + 1)}`,
        /* named for the thing, its stage on the Where line (design rule 10) */
        name: `Gold bomb ${n + 1}`,
        where: stageName(place),
        locationId: mapLocationId(place.map),
        locationName: stageName(place),
        collectedBy: goldBombTaken(n),
    })),
};

export const TREASURE_SET: CollectibleSet = {
    id: 'treasures',
    title: 'Treasures',
    noun: 'treasure',
    counter: 'treasures',
    entries: TREASURES.flatMap((set, k) =>
        set.map((place, n) => ({
            id: `treasure-${k + 1}-${n + 1}`,
            name: `Treasure ${n + 1} of set ${k + 1}`,
            where: stageName(place),
            locationId: mapLocationId(place.map),
            locationName: stageName(place),
            collectedBy: treasureTaken(k, n),
        })),
    ),
};
