import { describe, expect, it } from 'vitest';
import { console64 } from '../fake-console.js';
import type { RawActor, Sf64Actor } from './actors.js';
import { classifyActors } from './actors.js';
import { withBossBar } from './boss-bar.js';
import { sf64Rev1Source, sf64Source } from './source.js';

const raw = (slot: number, id: number, boss = true): RawActor => ({ slot, boss, id, aiType: 0, eventType: 0, teamId: 0, animFrame: 0, pos: [slot, 0, 0] });
const bars = (actors: readonly RawActor[], bossBar: number | null) =>
    withBossBar(classifyActors(actors, 'corneria'), { bossBar, actors }).map(({ id, health, boss }: Sf64Actor) => ({ id, health, boss }));
const none = (id: string) => ({ id, health: undefined, boss: undefined });

describe('Star Fox 64: the boss gauge', () => {
    it('SF64BOSS-01: the boss has what the HUD gauge shows while it shows, and nothing before or once it is empty', () => {
        const fight = [raw(0, 292)];
        expect(bars(fight, null)).toEqual([none('boss-0')]);
        expect(bars(fight, 255)).toEqual([{ id: 'boss-0', health: { left: 255, full: 255 }, boss: true }]);
        expect(bars(fight, 96)).toEqual([{ id: 'boss-0', health: { left: 96, full: 255 }, boss: true }]);
        /* the first frames' sums can pass 255; the HUD draws a full gauge */
        expect(bars(fight, 260)).toEqual([{ id: 'boss-0', health: { left: 255, full: 255 }, boss: true }]);
        expect(bars(fight, 0)).toEqual([none('boss-0')]);
        expect(bars(fight, -3)).toEqual([none('boss-0')]);
    });

    it("SF64BOSS-02: a boss's parts, and bosses the game gives no gauge, have none", () => {
        expect(bars([raw(0, 294), raw(1, 295), raw(2, 293)], 100)).toEqual([none('boss-0'), none('boss-1'), { id: 'boss-2', health: { left: 100, full: 255 }, boss: true }]);
        for (const id of [298, 304, 305, 308, 309, 312, 316, 320, 321]) expect(bars([raw(0, id)], 100), `boss ${id}`).toEqual([none('boss-0')]);
        expect(bars([raw(0, 313)], 100)).toEqual([none('boss-0')]);
    });

    it("SF64BOSS-02: in Sector Y the gauge is the escorts' until both fall, then the lead's, and Macbeth's is an actor", () => {
        const bar = { health: { left: 200, full: 255 }, boss: true };
        expect(bars([raw(0, 314), raw(1, 314), raw(2, 314)], 200)).toEqual([none('boss-0'), { id: 'boss-1', ...bar }, none('boss-2')]);
        expect(bars([raw(0, 314), raw(2, 314)], 200)).toEqual([none('boss-0'), { id: 'boss-2', ...bar }]);
        expect(bars([raw(0, 314)], 200)).toEqual([{ id: 'boss-0', ...bar }]);
        expect(bars([raw(4, 206, false), raw(5, 207, false)], 200)).toEqual([{ id: 'actor-5', health: { left: 200, full: 255 }, boss: true }]);
    });

    /* rev1 symbols: gShowBossHealth 0x80161734, gBossHealthBar 0x80177848; US 1.0's sit 0xA190 lower */
    const REV1_DELTA = 0xa190;
    it.each([
        ['US 1.0', 'NFXE.0', 0, sf64Source] as const,
        ['US 1.1', 'NFXE.1', REV1_DELTA, sf64Rev1Source] as const,
    ])('SF64BOSS-01: reads the gauge live in %s, and a read that fails gives nobody on the Map', (_name, build, delta, source) => {
        const c = console64(build);
        const at = (rev1Symbol: number) => rev1Symbol - REV1_DELTA + delta;
        c.write(at(0x80177834), 4, 7); // gGameState: in game
        c.write(at(0x80177854), 4, 2); // gPlayState: playing
        c.write(at(0x80178280), 4, 0x80200000 | 0); // gPlayer
        c.write(0x80200000 + 0x1c8, 4, 3);
        c.write(at(0x8016f110), 1, 2);
        c.write(at(0x8016f110) + 2, 2, 292);
        const show = at(0x80161734);
        const bar = at(0x80177848);
        const boss = (memory = c.memory) => source.createSession(memory)?.poll()?.enemies?.[0];
        c.write(bar, 4, 128);
        expect(boss()).toMatchObject({ label: 'Granga' });
        expect(boss()?.health).toBeUndefined();
        c.write(show, 4, 1);
        expect(boss()).toMatchObject({ label: 'Granga', health: { left: 128, full: 255 }, boss: true });
        for (const blocked of [show, bar]) {
            const memory = { ...c.memory, read: (address: bigint, n: number) => (address === BigInt(blocked) ? null : c.memory.read(address, n)) };
            expect(source.createSession(memory)?.poll()).toMatchObject({ position: null });
            expect(boss(memory), `0x${blocked.toString(16)}`).toBeUndefined();
        }
    });
});
