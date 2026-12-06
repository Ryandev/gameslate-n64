import { describe, expect, it } from 'vitest';
import { CONSTANTS as C } from './addresses.js';
import type { SpawnPoint } from './collision.js';
import { DOORWAY_DISTANCE, exitLabels, loadingZones, type LoadingZone } from './exits.js';
import type { TriggerHook } from './global-data.js';

/* hook 0 sends the kong to a map; hook 1 is the same actor's other event; hook 2 another actor's */
const HOOKS: TriggerHook[] = [
    { actorType: 12, subtype: C.CS_EVENT_MAP_TRANSITION },
    { actorType: 12, subtype: 1 },
    { actorType: 40, subtype: C.CS_EVENT_MAP_TRANSITION },
    { actorType: 12, subtype: C.CS_EVENT_EXIT_CURRENT_MAP },
];

describe('the loading zones (exits.ts)', () => {
    it("keeps only the actions that send the kong to a map and exit, from the payload's first two words", () => {
        const zones = loadingZones(
            7,
            [
                {
                    position: [10, 0, 20],
                    actions: [
                        { hookIndex: 0, payload: [0x22, 3, 9, 9] },
                        { hookIndex: 1, payload: [0x23, 1, 0, 0] },
                        { hookIndex: 2, payload: [0x24, 1, 0, 0] },
                    ],
                },
                { position: [5, 5, 5], actions: [{ hookIndex: 3, payload: [0x30, 0, 0, 0] }] },
            ],
            HOOKS,
        );
        expect(zones).toEqual([
            { from: 7, to: 0x22, exit: 3, position: [10, 0, 20] },
            { from: 7, to: 0x30, exit: 0, position: [5, 5, 5] },
        ]);
    });

    it.each([
        ['CS_EVENT_MAP_TRANSITION', C.CS_EVENT_MAP_TRANSITION, true],
        ['CS_EVENT_MAP_TRANSITION_FAST', C.CS_EVENT_MAP_TRANSITION_FAST, true],
        ['CS_EVENT_SAVE_AND_TRANSITION', C.CS_EVENT_SAVE_AND_TRANSITION, true],
        ['CS_EVENT_SAVE_AND_TRANSITION_EXTRA', C.CS_EVENT_SAVE_AND_TRANSITION_EXTRA, true],
        ['CS_EVENT_EXIT_CURRENT_MAP', C.CS_EVENT_EXIT_CURRENT_MAP, true],
        /* CS_EVENT_PLAYER_RESPAWN (6, actor.h) respawns the kong in the map: no zone */
        ['CS_EVENT_PLAYER_RESPAWN', 6, false],
    ] as const)('takes %s as a loading zone: %s', (_, subtype, isZone) => {
        const zones = loadingZones(7, [{ position: [1, 2, 3], actions: [{ hookIndex: 0, payload: [0x22, 4, 0, 0] }] }], [{ actorType: 12, subtype }]);
        expect(zones).toEqual(isZone ? [{ from: 7, to: 0x22, exit: 4, position: [1, 2, 3] }] : []);
    });

    it('refuses a hook past the table', () => {
        expect(() => loadingZones(7, [{ position: [0, 0, 0], actions: [{ hookIndex: 9, payload: [0, 0, 0, 0] }] }], HOOKS)).toThrow(/hook 9, past/);
    });
});

const spawn = (exit: number, x: number, z: number): SpawnPoint => ({ exit, x, y: 0, z, walksTo: null });
const zone = (from: number, to: number, exit: number, x: number, z: number): LoadingZone => ({ from, to, exit, position: [x, 0, z] });
const NAMES: Record<number, string> = { 1: 'Isles', 2: 'Japes', 3: 'Aztec', 4: 'Factory' };
const nameOf = (map: number) => NAMES[map] ?? `map ${map}`;

describe('the exit labels (exits.ts)', () => {
    const HERE = 2;
    const zones = [
        /* Isles leads to exit 0, and a zone beside it leads back: a doorway */
        zone(1, HERE, 0, 0, 0),
        zone(HERE, 1, 4, 10, 10),
        /* Aztec and Factory both drop the kong at exit 1, with no zone back near it */
        zone(4, HERE, 1, 0, 0),
        zone(3, HERE, 1, 0, 0),
        zone(HERE, 3, 0, 1000, 1000),
        /* Aztec leads to exit 2; the nearest zone to it leads to Aztec, but past the doorway's reach */
        zone(3, HERE, 2, 0, 0),
        /* Factory drops the kong at exit 4, beside a zone that leads to Aztec, not back to Factory */
        zone(4, HERE, 4, 0, 0),
        zone(HERE, 3, 0, 2000, 2000),
        /* a zone of another map, which says nothing of this one's exits */
        zone(3, 1, 0, 0, 0),
        /* warps within this map: one lands at exit 5, one sits beside exit 0 leading here; neither is a way in or out */
        zone(HERE, HERE, 5, 0, 0),
        zone(HERE, HERE, 0, 1, 1),
    ];
    const labels = exitLabels(
        HERE,
        [spawn(0, 0, 0), spawn(1, 500, 500), spawn(2, 1000 + DOORWAY_DISTANCE + 1, 1000), spawn(3, 0, 0), spawn(4, 2010, 2000), spawn(5, 3000, 3000)],
        zones,
        nameOf,
    );

    it('names a doorway by where it leads, a drop by where it comes from (even beside a zone to elsewhere), and leaves an exit no other map leads to unnamed', () => {
        expect([...labels]).toEqual([
            [0, 'To Isles'],
            [1, 'From Aztec or Factory'],
            [2, 'From Aztec'],
            [4, 'From Factory'],
        ]);
    });

    it('takes a zone back within the doorway distance as the way out', () => {
        const near = exitLabels(HERE, [spawn(2, 1000 + DOORWAY_DISTANCE, 1000)], zones, nameOf);
        expect(near.get(2)).toBe('To Aztec');
    });
});
