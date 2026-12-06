import type { MapLandmark } from '@gameslate/sdk';
import { CONSTANTS as C } from './decomp.js';
import { cellTaken, placementSlot } from './flag-sets.js';
import type { Placement } from './level.js';
import { PIN_CATEGORIES } from './pin-categories.js';

/*
 * A level's pins, from the objects it places (section 0, level.ts): each power cell, taken once its
 * object slot no longer holds it (flag-sets.ts), and the entrance and exit teleporters. Cells a
 * level's script spawns later (cmd 0x10 and 0x11, on Honeymoon Lagoon, The Battery Farm, The Engine
 * Room, Rat-O-Matic, Pinball Blizzard, Something Fishy and Jungle Japes) have no fixed place in
 * the file and get no pin; the README counts them.
 */

/** One level's pins, `id` its location id. */
export function placementsToPins(level: number, placements: readonly Placement[], id: string): MapLandmark[] {
    return placements.flatMap((p): MapLandmark[] => {
        const world: [number, number, number] = [p.x, p.y, p.z];
        switch (p.id) {
            case C.OBJECT_POWERCELL_2:
                placementSlot(p.index);
                return [
                    {
                        id: `${id}.power-cell-${p.index}`,
                        label: 'Power cell',
                        world,
                        kind: 'poi',
                        category: PIN_CATEGORIES.powerCells,
                        spoilerFree: true,
                        collectedBy: cellTaken(level, p),
                    },
                ];
            case C.OBJECT_EXIT_TELEPORTER:
                return [{ id: `${id}.exit-${p.index}`, label: 'Exit teleporter', world, kind: 'exit', category: PIN_CATEGORIES.teleporters, spoilerFree: true }];
            case C.OBJECT_ENTRANCE_TELEPORTER:
                return [{ id: `${id}.entrance-${p.index}`, label: 'Entrance teleporter', world, kind: 'entry', category: PIN_CATEGORIES.teleporters, spoilerFree: true }];
            default:
                return [];
        }
    });
}
