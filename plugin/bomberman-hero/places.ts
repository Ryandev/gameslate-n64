import { MAP_COUNT } from './addresses.ts';

/*
 * One location a map index (addresses.ts, mapIndex): `map-35`. The registry lists them all by
 * number; the planet, area and stage each map belongs to are read from the player's ROM when its
 * map is built (assets.ts), so no stage list is committed. No imports past addresses.ts: plain
 * node runs tools/registry-specs.ts on it.
 */

const HEX = 16;

/** The location id of a map index. */
export function mapLocationId(index: number): string {
    if (!Number.isInteger(index) || index < 0 || index >= MAP_COUNT) throw new Error(`Bomberman Hero has no map ${index}`);
    return `map-${index.toString(HEX).padStart(2, '0')}`;
}

/** Every map's location id and its name by number. */
export const PLACES: Readonly<Record<string, string>> = Object.fromEntries(
    Array.from({ length: MAP_COUNT }, (_, index) => [mapLocationId(index), `Map ${index.toString(HEX).toUpperCase().padStart(2, '0')}`]),
);
