import type { EnemyActor } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';

/*
 * An enemy's health and a boss's mark, from what the game counts per character: the damage taken
 * (`ChrRecord.damage`) and the damage that kills (`ChrRecord.maxdamage`; `triggered_on_shot_hit`
 * starts the death once the first reaches the second, chraction.c). The scripts set the second for
 * a tougher guard, and the 007 difficulty's health slider scales it (`chrSetMaxDamage`, chr.c).
 */

/** Bond's full health bar, 100%, is 8 of the units a character's damage is counted in (a hit on a
 * player's body takes `damageToCause * 0.125f` of his bar, chraction.c). */
const PERCENT_PER_UNIT = 100 / 8;
/* the script's tenths, held as 32-bit floats, come out a hair over the whole number they mean */
const FLOAT_SLACK = 1e-3;

/* The fights a mission is built around, by stage (LEVELID) and body: Xenia's in the Jungle,
 * Trevelyan's on the Cradle, Jaws' in the Aztec complex and each of Baron Samedi's three in the
 * Egyptian temple, who dies and comes back (`UsetupcrypZ.c`). Others by the same names elsewhere
 * talk, flee or are part of a scene. */
const BOSS_BODY: Readonly<Record<number, number>> = {
    [C.LEVELID_JUNGLE]: C.BODY_Xenia,
    [C.LEVELID_CRADLE]: C.BODY_Trevelyan_Janus,
    [C.LEVELID_AZTEC]: C.BODY_Jaws,
    [C.LEVELID_EGYPT]: C.BODY_Baron_Samedi,
};

export interface GeFighter {
    bodynum: number;
    /** below 0 while there is armour left: it wears off before any health does (chrGetArmor, chr.c) */
    damage: number;
    maxDamage: number;
}

/* rounded up, so nobody with any health left reads 0 */
const percentOfBonds = (units: number): number => Math.max(0, Math.ceil(units * PERCENT_PER_UNIT - FLOAT_SLACK));

/** The health left and the full amount, on the scale of Bond's own health bar, and whether they are
 * a boss in a fight: once hurt, as a boss is there before Bond has met them. Armour isn't health:
 * it is in neither. */
export function enemyFight(chr: GeFighter, stageNum: number): Pick<EnemyActor, 'health' | 'boss'> {
    const full = percentOfBonds(chr.maxDamage);
    /* no number, or a character with no health to lose: nothing to show a part of */
    if (!Number.isFinite(chr.damage) || !Number.isFinite(full) || full === 0) return {};
    const left = percentOfBonds(chr.maxDamage - Math.max(0, chr.damage));
    const fighting = BOSS_BODY[stageNum] === chr.bodynum && left < full;
    return { health: { left, full }, ...(fighting ? { boss: true } : {}) };
}
