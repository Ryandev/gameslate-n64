import type { CatalogueMission, Condition } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';
import { getLevel } from './maps.js';
import { CAULDRON_PAIRS, cauldronFlag, LAIR_ROUTES, lairRouteFlag } from './progress.js';

/*
 * The lair's routes and warp cauldrons as missions. The map pins on their switches, grates and
 * cauldrons (lair-pins.ts) take their state from these missions' own conditions, so a pin and its
 * mission can't disagree.
 */

export const LAIR = getLevel(C.LEVEL_6_LAIR).name;
const LAIR_ROUTES_SECTION = `${LAIR}: switches, grates and cauldrons`;

/*
 * The routes whose titles hold a move's Ref title ("wading boots", "flight"): How to Play tells
 * each move once it is learnt (manual.ts), and below spoiler level 3 the app holds back any text
 * naming an untold Ref title, so these wait for the same condition (spoilerProblems names them
 * otherwise). The shock jump pad's routes name the pad, not the Shock Spring Jump, so they don't.
 */
export const ROUTE_REVEALS: ReadonlyMap<string, Condition> = new Map([
    ['wall-wading-boots', { has: 'move-wading-boots' }],
    ['cobweb-flight-pad', { has: 'move-flight' }],
]);

export const LAIR_ROUTE_MISSIONS: readonly CatalogueMission[] = LAIR_ROUTES.map(r => {
    const revealWhen = ROUTE_REVEALS.get(r.slug);
    return {
        id: lairRouteFlag(r.slug),
        title: r.title,
        group: 'side',
        section: LAIR_ROUTES_SECTION,
        done: { flag: lairRouteFlag(r.slug) },
        ...(revealWhen ? { revealWhen } : {}),
    };
});

export const CAULDRON_MISSIONS: readonly CatalogueMission[] = CAULDRON_PAIRS.map((p, i) => ({
    id: `cauldrons_${p.slug}`,
    title: `Warp cauldrons, pair ${i + 1}`,
    group: 'side',
    section: LAIR_ROUTES_SECTION,
    done: { all: p.progressFlags.map((_, which) => ({ flag: cauldronFlag(p.slug, which) })) },
    steps: p.progressFlags.map((_, which) => ({ id: `cauldron-${which + 1}`, label: `Cauldron ${which + 1} woken`, done: { flag: cauldronFlag(p.slug, which) } })),
}));

/** A lair route's mission, by the route's slug. */
export function getRouteMission(slug: string): CatalogueMission {
    const mission = LAIR_ROUTE_MISSIONS.find(m => m.id === lairRouteFlag(slug));
    if (!mission) throw new Error(`Banjo-Kazooie lair route ${slug} has no mission`);
    return mission;
}

/** The pair (from 1), the cauldron in it (from 1) and the step's condition, for a cauldron's save bit (FILEPROG_49 + selector - 1). */
export function getCauldronStep(progressFlag: number): { pair: number; cauldron: number; done: Condition } {
    const pair = CAULDRON_PAIRS.findIndex(p => p.progressFlags.includes(progressFlag));
    const which = CAULDRON_PAIRS[pair]?.progressFlags.indexOf(progressFlag) ?? -1;
    const step = CAULDRON_MISSIONS[pair]?.steps?.[which];
    if (!step) throw new Error(`Banjo-Kazooie progress bit ${progressFlag} is no warp cauldron's`);
    return { pair: pair + 1, cauldron: which + 1, done: step.done };
}
