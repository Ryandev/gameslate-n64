import type { RawActor, Sf64Actor } from './actors.js';

/* HUD_DrawBossHealth (fox_hud.c) draws gBossHealthBar over 255, whatever the boss */
export const BOSS_BAR_FULL = 255;

/*
 * The bosses whose own code fills gBossHealthBar (include/sf64object.h ids): one gauge a fight,
 * held by the boss's body. The parts beside it (the Attack Carrier's hatches, the Crusher's shield,
 * the Spyborg's arms) have none, nor have the bosses the game shows no gauge for (Fortuna's, Bolse's
 * and Venom's bases, the Saucerer, Andross).
 */
const SHOGUN = 314;
const GAUGED_BOSSES: ReadonlySet<number> = new Set([
    292, // Granga
    293, // Attack Carrier
    297, // Crusher
    302, // Gorgon
    303, // Spyborg
    306, // Goras
    307, // Sarumarine
    SHOGUN,
    315, // Vulkain
    318, // Bacoon
    319, // Golemech
]);
/* Macbeth's boss is an actor, not one of gBosses (fox_ma.c) */
const MECHBETH = 207;

const hasGauge = (a: RawActor) => (a.boss ? GAUGED_BOSSES.has(a.id) : a.id === MECHBETH);
const mapId = (a: RawActor) => `${a.boss ? 'boss' : 'actor'}-${a.slot}`;

/*
 * Whose gauge it is. In Sector Y it holds the two escort Shoguns' health together until both fall,
 * then the lead's (fox_sy.c, SectorY_SyShogun_Update): the lead is in slot 0, the escorts in 1 and 2.
 */
const gaugeHolder = (raw: readonly RawActor[]) => raw.find(a => a.boss && a.id === SHOGUN && a.slot > 0) ?? raw.find(hasGauge);

/** The actors, with the game's own boss gauge on the boss it belongs to while the game shows it. */
export function withBossBar(actors: readonly Sf64Actor[], { bossBar, actors: raw }: { bossBar: number | null; actors: readonly RawActor[] }): Sf64Actor[] {
    const holder = gaugeHolder(raw);
    /* an empty gauge is a beaten boss blowing up, or the Spyborg between its two lives */
    if (bossBar === null || bossBar <= 0 || !holder) return [...actors];
    const health = { left: Math.min(bossBar, BOSS_BAR_FULL), full: BOSS_BAR_FULL };
    return actors.map(a => (a.id === mapId(holder) ? { ...a, health, boss: true } : a));
}
