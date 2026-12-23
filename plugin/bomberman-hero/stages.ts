import type { CatalogueMission, Condition } from '@gameslate/sdk';

/*
 * The stages, and each one's state in the game's stage table (addresses.ts, stageTable): one byte a
 * stage, at (planet - 1) * 21 + (area - 1) * 7 + (stage - 1). The stage-select code (0x8005FE88)
 * reads its low nibble as 0 locked, 6 open, and anything else cleared; the planet screens show the
 * cleared value as the stage's clear points, 1 to 5.
 */

export const STAGE_SLOTS = { planets: 6, areas: 3, stages: 7 } as const;
export const STAGE_TABLE_BYTES = STAGE_SLOTS.planets * STAGE_SLOTS.areas * STAGE_SLOTS.stages;
export const STAGE_STATE = { locked: 0, open: 6, maxPoints: 5 } as const;
/* the game reads the low nibble alone */
export const STAGE_NIBBLE = 0x0f;

/*
 * Each planet's stage count by area: the game's area table (addresses.ts, areaStages), an id table
 * (which stages exist), checked against the player's ROM in stages.test.ts. Planets 5 and 6 give
 * areas 2 and 3 one stage each that points at area 1's stage list, so only area 1 is listed there.
 */
export const STAGE_COUNTS: ReadonlyArray<readonly number[]> = [
    [5, 7, 4],
    [5, 6, 4],
    [5, 7, 5],
    [4, 5, 5],
    [7],
    [3],
];

export interface StageId {
    planet: number;
    area: number;
    stage: number;
}

/** A stage's byte in the stage table. */
export function stageIndex({ planet, area, stage }: StageId): number {
    const inRange = (v: number, max: number) => Number.isInteger(v) && v >= 1 && v <= max;
    if (!inRange(planet, STAGE_SLOTS.planets) || !inRange(area, STAGE_SLOTS.areas) || !inRange(stage, STAGE_SLOTS.stages))
        throw new Error(`planet ${planet}, area ${area}, stage ${stage} has no slot in the stage table`);
    return ((planet - 1) * STAGE_SLOTS.areas + (area - 1)) * STAGE_SLOTS.stages + (stage - 1);
}

/** Every stage the game has, planet by planet. */
export const STAGES: readonly StageId[] = STAGE_COUNTS.flatMap((areas, p) =>
    areas.flatMap((count, a) => Array.from({ length: count }, (_, s) => ({ planet: p + 1, area: a + 1, stage: s + 1 }))),
);

export type StageResult = 'locked' | 'open' | 'cleared';

/** What a stage-table nibble says; a value the game never writes is refused. */
export function stageResult(nibble: number): StageResult {
    if (nibble === STAGE_STATE.locked) return 'locked';
    if (nibble === STAGE_STATE.open) return 'open';
    if (nibble >= 1 && nibble <= STAGE_STATE.maxPoints) return 'cleared';
    throw new Error(`a stage reads ${nibble}, not locked (0), open (6) or cleared (1 to 5)`);
}

/* the flag set the source fills: a stage's byte is CLEARED once the game counts it cleared */
export const STAGES_CLEARED = 'stagesCleared';
export const CLEARED = 1;
/* the flag set of the table itself, a low nibble a stage (STAGE_STATE), which the checklists read */
export const STAGE_STATES = 'stageStates';

/** `stage-1-2-3`: planet 1, area 2, stage 3. */
export const stageId = ({ planet, area, stage }: StageId) => `stage-${planet}-${area}-${stage}`;

/** The game counts the stage cleared. */
export const stageCleared = (s: StageId): Condition => ({ bit: { set: STAGES_CLEARED, index: stageIndex(s), mask: CLEARED } });

/** One mission a stage, under its planet and area, done once the game counts it cleared. */
export const STAGE_MISSIONS: CatalogueMission[] = STAGES.map(s => ({
    id: stageId(s),
    title: `Stage ${s.stage}`,
    group: 'main',
    section: `Planet ${s.planet}, area ${s.area}`,
    done: stageCleared(s),
}));
