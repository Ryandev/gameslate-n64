import type { CatalogueCounter, CatalogueMission } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';
import { FIGHTER_SLUGS, FIGHTERS } from './data.js';
import { fighterReveal } from './manual.js';

/*
 * Each fighter's 1P records, from LBBackupData.spgame_records (LBBackup1PRecord, indexed by
 * fighter kind; FIGHTERS is in that order). is_spgame_complete is set when the 1P Game is cleared
 * with the fighter (the VS results screen reads it for the unlocks); bonus1/bonus2_task_count are
 * the targets broken and platforms boarded, raised only to a better count and set to
 * SCBATTLE_BONUSGAME_TASK_MAX on a clear (sc1PBonusStageWriteBackup).
 */

export interface SsbRecord {
    complete: boolean;
    targets: number;
    platforms: number;
}

type Fighter = (typeof FIGHTERS)[number];

/* the slug the bonus stages' rooms use too, so a fighter's ids agree everywhere */
function slug(fighter: Fighter): string {
    const s = FIGHTER_SLUGS[FIGHTERS.indexOf(fighter)];
    if (s === undefined) throw new Error(`Smash 64 has no slug for ${fighter}`);
    return s;
}

export const clearedFlag = (fighter: Fighter) => `cleared1p_${slug(fighter)}`;
export const targetsCounter = (fighter: Fighter) => `targets_${slug(fighter)}`;
export const platformsCounter = (fighter: Fighter) => `platforms_${slug(fighter)}`;

/** The records as flags and counters; none before the save has loaded (unknown is not false). */
export function recordState(records: readonly SsbRecord[] | undefined): { flags: Record<string, boolean>; counters: Record<string, number> } {
    if (!records) return { flags: {}, counters: {} };
    if (records.length !== FIGHTERS.length) throw new Error(`Smash 64 read ${records.length} 1P records for ${FIGHTERS.length} fighters`);
    const flags: Record<string, boolean> = {};
    const counters: Record<string, number> = {};
    records.forEach((r, i) => {
        const fighter = FIGHTERS[i];
        if (fighter === undefined) throw new Error(`Smash 64 has no fighter ${i}`);
        flags[clearedFlag(fighter)] = r.complete;
        /* shown as the save holds them, past the 10 a stage has too (a hacked save; decided 2026-12-17) */
        counters[targetsCounter(fighter)] = r.targets;
        counters[platformsCounter(fighter)] = r.platforms;
    });
    return { flags, counters };
}

/* a secret fighter's records name them, so they wait for the fighter's unlock (manual.ts) */
const revealOf = (f: Fighter) => {
    const when = fighterReveal(FIGHTERS.indexOf(f));
    return when ? { revealWhen: when } : {};
};

export const RECORD_COUNTERS: CatalogueCounter[] = FIGHTERS.flatMap(f => [
    { id: targetsCounter(f), label: `${f}: targets broken`, max: C.SCBATTLE_BONUSGAME_TASK_MAX, ...revealOf(f) },
    { id: platformsCounter(f), label: `${f}: platforms boarded`, max: C.SCBATTLE_BONUSGAME_TASK_MAX, ...revealOf(f) },
]);

const ALL = C.SCBATTLE_BONUSGAME_TASK_MAX;

export const RECORD_MISSIONS: CatalogueMission[] = [
    ...FIGHTERS.map(f => ({
        id: `clear-1p-${slug(f)}`,
        title: `Clear the 1P Game with ${f}`,
        group: 'side' as const,
        section: '1P Game',
        done: { flag: clearedFlag(f) },
        ...revealOf(f),
    })),
    ...FIGHTERS.map(f => ({
        id: `targets-${slug(f)}`,
        title: `Break the Targets with ${f}`,
        group: 'side' as const,
        section: 'Break the Targets',
        done: { counter: targetsCounter(f), gte: ALL },
        progress: { counter: targetsCounter(f), target: ALL },
        ...revealOf(f),
    })),
    ...FIGHTERS.map(f => ({
        id: `platforms-${slug(f)}`,
        title: `Board the Platforms with ${f}`,
        group: 'side' as const,
        section: 'Board the Platforms',
        done: { counter: platformsCounter(f), gte: ALL },
        progress: { counter: platformsCounter(f), target: ALL },
        ...revealOf(f),
    })),
];
