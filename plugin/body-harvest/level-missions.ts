import type { CatalogueMission } from '@gameslate/sdk';
import { MISSION_SETS, missionBit } from './mission-sets.js';
import { PLACE_IDS, PLACES, type PlaceId } from './places.js';

/*
 * The Missions panel: each level's missions, numbered by their place in the level's Missions stream
 * (Mission N is ordinal N - 1, the bit the mission words test, and the number its map targets
 * carry). The game gives them no titles: the US streams hold no mission text but three "no
 * description" placeholders (pins.test.ts checks it against the player's ROM), so there are no
 * labels to extract. A mission shows once it has started in the level the player is in: the words
 * are that level's alone, and a mission not yet started isn't one the player has been given.
 */

export type LevelId = Exclude<PlaceId, 'frontend'>;

/** Each level's mission count, the Missions stream's (pins.test.ts checks it against the ROM). */
export const MISSION_COUNTS: Readonly<Record<LevelId, number>> = { greece: 23, java: 24, america: 23, siberia: 22, comet: 24 };

export const missionId = (level: LevelId, mission: number) => `${level}.mission-${mission + 1}`;

const ordinals = (level: LevelId) => Array.from({ length: MISSION_COUNTS[level] }, (_, m) => m);

function levelMission(level: LevelId, mission: number): CatalogueMission {
    return {
        id: missionId(level, mission),
        title: `Mission ${mission + 1}`,
        group: 'main',
        section: PLACES[level],
        done: missionBit(MISSION_SETS.completed, mission),
        /* started: active, or completed (completion clears active). A failed one leaves the list:
         * the panel has no failed state, and "Active" would be wrong */
        availableWhen: { all: [{ at: level }, { any: [missionBit(MISSION_SETS.active, mission), missionBit(MISSION_SETS.completed, mission)] }] },
    };
}

export const isLevelId = (id: string): id is LevelId => id !== 'frontend' && PLACE_IDS.some(place => place === id);
const LEVEL_IDS: readonly LevelId[] = PLACE_IDS.filter(isLevelId);

export const LEVEL_MISSIONS: CatalogueMission[] = LEVEL_IDS.flatMap(level => ordinals(level).map(m => levelMission(level, m)));
