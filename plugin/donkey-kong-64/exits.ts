/*! Derived from Unstripped/decomp_dk64 (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import { CONSTANTS as C } from './addresses.js';
import type { SpawnPoint, Vec3 } from './collision.js';
import type { TriggerHook } from './global-data.js';
import type { VolumeTrigger } from './setup.js';

/*
 * Where each way out of a map leads, from its loading zones. A loading zone is a volume trigger
 * (setup.ts) whose action goes to the hook of actor type 12, whose update is
 * actorCutsceneDispatchEvents (gActorUpdateFuncs[12], 7BBD0_actor_collision.c; 8F4B0.c), with one
 * of the subtypes that send the kong to a map and exit from the payload's first two words:
 * CS_EVENT_MAP_TRANSITION, _MAP_TRANSITION_FAST, _SAVE_AND_TRANSITION(_EXTRA) and
 * _EXIT_CURRENT_MAP. The game can still redirect a first visit through a cutscene
 * (menuCheckCutsceneTransition), which isn't followed.
 *
 * A spawn point (the "Entrance n" pins) is named by the maps whose loading zones send the kong to
 * it: "To <map>" when the zone nearest to it in its own map leads back there within
 * DOORWAY_DISTANCE (it's a doorway both ways), "From <map>" otherwise (a one-way drop, a warp).
 */

export interface LoadingZone {
    from: number;
    to: number;
    exit: number;
    position: Vec3;
}

/* gActorUpdateFuncs[12] is actorCutsceneDispatchEvents (7BBD0_actor_collision.c) */
const CUTSCENE_DISPATCH_ACTOR = 12;
const TRANSITIONS: ReadonlySet<number> = new Set([
    C.CS_EVENT_MAP_TRANSITION,
    C.CS_EVENT_MAP_TRANSITION_FAST,
    C.CS_EVENT_SAVE_AND_TRANSITION,
    C.CS_EVENT_SAVE_AND_TRANSITION_EXTRA,
    C.CS_EVENT_EXIT_CURRENT_MAP,
]);
/*
 * A census of the US ROM (2026-12-06): of the 188 spawn points a zone leads to, 154 have a zone back
 * within 150 units, 19 have none (drops and warps), and the other 15 lie 159 to 430 away
 */
export const DOORWAY_DISTANCE = 150;

/** A map's loading zones. */
export function loadingZones(map: number, triggers: readonly VolumeTrigger[], hooks: readonly TriggerHook[]): LoadingZone[] {
    return triggers.flatMap(t =>
        t.actions.flatMap(a => {
            const hook = hooks[a.hookIndex];
            if (!hook) throw new Error(`map ${map}'s trigger names hook ${a.hookIndex}, past gVolumeTriggerHooks`);
            if (hook.actorType !== CUTSCENE_DISPATCH_ACTOR || !TRANSITIONS.has(hook.subtype)) return [];
            return [{ from: map, to: a.payload[0], exit: a.payload[1], position: t.position }];
        }),
    );
}

const distanceXZ = (a: Vec3, b: readonly [number, number]) => Math.hypot(a[0] - b[0], a[2] - b[1]);

/** The label of each spawn point of `map` that a loading zone leads to, by exit number. */
export function exitLabels(map: number, spawns: readonly SpawnPoint[], zones: readonly LoadingZone[], nameOf: (map: number) => string): Map<number, string> {
    /* a zone that warps within its own map names neither a way in nor a way out */
    const own = zones.filter(z => z.from === map && z.to !== map);
    const labels = new Map<number, string>();
    for (const spawn of spawns) {
        const sources = [...new Set(zones.filter(z => z.to === map && z.from !== map && z.exit === spawn.exit).map(z => z.from))].sort((a, b) => a - b);
        if (sources.length === 0) continue;
        const nearest = own
            .map(z => ({ z, d: distanceXZ(z.position, [spawn.x, spawn.z]) }))
            .sort((a, b) => a.d - b.d)[0];
        const back = nearest && nearest.d <= DOORWAY_DISTANCE && sources.includes(nearest.z.to) ? nearest.z.to : null;
        labels.set(spawn.exit, back === null ? `From ${sources.map(nameOf).join(' or ')}` : `To ${nameOf(back)}`);
    }
    return labels;
}
