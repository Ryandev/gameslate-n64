import { guardNotNull, type EnemyActor } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS, SIZES, SYMBOLS } from './addresses.js';

/* alienTypes[0x30] (overlay_gameplay/outside/linker_symbols.h): a slot's typeIndex indexes it */
export const ALIEN_TYPE_COUNT = 0x30;

/*
 * The boss's own parts: types 0x1C to 0x1F wherever a level uses them (arms, heads and a tail it
 * spawns with, the boss rows of D_8003CEC0 in core/alien_waves.c; America's thrown saw; the Comet's
 * replacement arms, 0x1F and its own 0x22). Each takes damage of its own, but the fight is the boss's.
 */
const BOSS_PARTS = { first: 0x1c, last: 0x1f, cometArm: 0x22 } as const;
/* Greece's type 0x23 is Daisy (its alien_types.c): a friend, whatever list she is in */
const GREECE_DAISY = 0x23;

/**
 * What each alien type starts with: AlienType.unk3A, which a spawn copies into the instance's
 * hitPoints (884C0.c) and the game's own target meter divides by (AAA70.c).
 */
export function readFullHitPoints(memory: GameMemory): number[] {
    const bytes = memory.read(BigInt(SYMBOLS.alienTypes), ALIEN_TYPE_COUNT * SIZES.AlienType);
    guardNotNull(bytes, `Body Harvest's alienTypes at 0x${SYMBOLS.alienTypes.toString(16)} doesn't read`);
    return Array.from({ length: ALIEN_TYPE_COUNT }, (_, type) => bytes.readUInt16BE(type * SIZES.AlienType + OFFSETS['AlienType.unk3A']));
}

function hasNoBar(typeIndex: number, level: number): boolean {
    if (typeIndex >= BOSS_PARTS.first && typeIndex <= BOSS_PARTS.last) return true;
    if (level === C.LEVEL_COMET && typeIndex === BOSS_PARTS.cometArm) return true;
    return level === C.LEVEL_GREECE && typeIndex === GREECE_DAISY;
}

/**
 * A live alien's hit points, and whether it is the level's boss. The game spawns a boss only as its
 * fight begins (func_800B03CC_BF37C, from the scene that opens it), so one in a slot is one being fought.
 */
export function healthOf(alien: { typeIndex: number; hitPoints: number }, fullHitPoints: readonly number[], level: number): Pick<EnemyActor, 'health' | 'boss'> {
    if (hasNoBar(alien.typeIndex, level)) return {};
    /* a type past the table (a hacked game's), or a row with none, has no full amount: no bar is drawn */
    const full = fullHitPoints[alien.typeIndex];
    return {
        health: { left: alien.hitPoints, ...(full ? { full } : {}) },
        ...(alien.typeIndex === C.ALIEN_TYPE_BOSS ? { boss: true } : {}),
    };
}
