import type { EnemyActor } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { ADDRESSES as A, LOOK_ACTION, MOBJINFO, STATE } from './addresses.js';
import type { D64Mobj } from './source.js';

/*
 * What a monster has left and began with, and which bosses are after the player. `P_SpawnMobj`
 * gives each thing its kind's `spawnhealth` out of `mobjinfo[]`, on every skill, and nothing gives
 * a monster health after. The table is read from the running game, never committed.
 */

/** The kinds whose sight sound the game plays at full volume (`A_Look`): the Cyberdemon and the
 * Mother Demon (`MT_CYBORG`, `MT_RESURRECTOR`). */
const BOSS_TYPES: ReadonlySet<number> = new Set([16, 19]);

export interface D64Fights {
    /** `mobjinfo[type].spawnhealth`, by type */
    fullByType: readonly number[];
    /** the bosses no longer waiting to see the player, by the address of their mobj */
    awakeBosses: ReadonlySet<number>;
}

/** Nothing known of any monster's fight. */
export const NO_FIGHTS: D64Fights = { fullByType: [], awakeBosses: new Set() };

/** The monsters' table, and the state each boss is in; null when either can't be read. */
export function readFights(memory: GameMemory, things: readonly D64Mobj[]): D64Fights | null {
    const table = memory.read(BigInt(A.mobjInfo), MOBJINFO.monsterRows * MOBJINFO.strideBytes);
    if (!table) return null;
    const fullByType = Array.from({ length: MOBJINFO.monsterRows }, (_, type) => table.readInt32BE(type * MOBJINFO.strideBytes + MOBJINFO.spawnHealth));
    const awakeBosses = new Set<number>();
    for (const boss of things.filter(m => BOSS_TYPES.has(m.type) && m.health > 0)) {
        const action = memory.read(BigInt(boss.state + STATE.action), 4)?.readUInt32BE(0);
        if (action === undefined) return null;
        /* its target won't tell: `P_LookForPlayers` sets that before it looks */
        if (action !== LOOK_ACTION) awakeBosses.add(boss.address);
    }
    return { fullByType, awakeBosses };
}

/** A live monster's health and, once it is after the player, a boss's mark. */
export function monsterFight(m: D64Mobj, fights: D64Fights): Pick<EnemyActor, 'health' | 'boss'> {
    const full = fights.fullByType[m.type];
    return {
        health: { left: m.health, ...(full !== undefined && full > 0 ? { full } : {}) },
        ...(fights.awakeBosses.has(m.address) ? { boss: true } : {}),
    };
}
