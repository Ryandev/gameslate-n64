import type { CatalogueMission } from '@gameslate/sdk';
import { MISSION_SETS, missionBit } from './mission-sets.js';
import { isLevelId, PLACE_IDS, PLACES, type LevelId } from './places.js';

/*
 * The Missions panel: each level's missions, numbered by their place in the level's Missions stream
 * (Mission N is ordinal N - 1, the bit the mission words test, and the number its map targets
 * carry). The game gives them no titles: the US streams hold no mission text but three slots of the
 * game's empty-description placeholder, slots starting 0x6E (pins.test.ts checks it against the
 * player's ROM), so there are no labels to extract. A mission shows once it has started in the level the player is in: the words
 * are that level's alone, and a mission not yet started isn't one the player has been given.
 */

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
        /* done wins (the sdk's rule): the game's end-of-level sets every completion bit */
        failed: missionBit(MISSION_SETS.failed, mission),
        /* started: active, completed or failed (finishing either way clears active) */
        availableWhen: { all: [{ at: level }, { any: Object.values(MISSION_SETS).map(set => missionBit(set, mission)) }] },
    };
}

const LEVEL_IDS: readonly LevelId[] = PLACE_IDS.filter(isLevelId);

export const LEVEL_MISSIONS: CatalogueMission[] = LEVEL_IDS.flatMap(level => ordinals(level).map(m => levelMission(level, m)));
