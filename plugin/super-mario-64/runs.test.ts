import fs from 'node:fs';
import path from 'node:path';
import { evaluate, type GameState, type MapLandmark } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { rdramMemory } from '../rdram-memory.js';
import { SM64_US, sm64Extractor } from './assets.js';
import { MAPPED_LOCATIONS } from './levels.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { sm64Source } from './source.js';
import { ACTS_PER_COURSE, castleStarFlag, CASTLE_STARS, SM64_COURSES, starFlag } from './stars.js';

/*
 * The stars and the pins over a running game, when given: SM64_ROM=<US .z64> and SM64_SNAPSHOTS=<a
 * `gameslate drive tas` snapshot folder, with the save file and the red coin count watched>
 * (README, Verification). Nothing from either is committed.
 */
const ROM_PATH = process.env.SM64_ROM;
const SNAPSHOTS = process.env.SM64_SNAPSHOTS;
/* gRedCoinsCollected, the count the game shows over each red coin taken (u8) */
const RED_COINS_COLLECTED = 0x803613fen;
const RED_COINS_IN_A_COURSE = 8;
/* world units between Mario and a star's pin as the star becomes his: their two hitboxes, and a frame's move */
const STAR_REACH = 250;
/* two coins as near as this could each be the one he touched */
const COIN_HITBOX = 100;
/*
 * Stars won away from their pins: MIPS runs about the castle with two and Klepto flies with one, so
 * those pins mark where the giver starts; and in two red coin stars the replay carries off the
 * object that spawns the star, by a trick with a held bob-omb, and wins it where it lets go.
 */
const WON_ELSEWHERE = new Set([castleStarFlag(3), castleStarFlag(4), starFlag('ssl', 0), starFlag('ttm', 2), starFlag('ttc', 5)]);
const READ_RUN_MS = 300_000;

const file = (bytes: Uint8Array) => ({ name: 'sm64', size: bytes.length, read: (offset: number, length: number) => bytes.subarray(offset, offset + length) });
/* each star's flag, and the course it is won in */
const STARS = [
    ...SM64_COURSES.flatMap(c => c.stars.map((_, bit) => ({ flag: starFlag(c.slug, bit), place: c.slug, hundredCoins: bit === ACTS_PER_COURSE }))),
    /* the castle's are won in any of its parts */
    ...CASTLE_STARS.map((_, bit) => ({ flag: castleStarFlag(bit), place: undefined, hundredCoins: false })),
];

interface Sample {
    frame: string;
    state: GameState;
    redCoins: number;
}

describe.runIf(ROM_PATH && SNAPSHOTS)('the stars and pins over a running game', () => {
    /* every pin with the place and room it's drawn in */
    const pins: Array<{ place: string; room: number; pin: MapLandmark }> = [];
    let samples: Sample[] = [];
    beforeAll(() => {
        const extractor = sm64Extractor();
        const rom = file(new Uint8Array(fs.readFileSync(ROM_PATH ?? '')));
        for (const place of MAPPED_LOCATIONS)
            for (const out of extractor.buildAsset(place, [rom]))
                if (out.kind === 'location')
                    for (const layer of out.location.map?.layers ?? []) for (const room of layer.rooms) for (const pin of layer.landmarks ?? []) pins.push({ place, room, pin });
        samples = fs
            .readdirSync(SNAPSHOTS ?? '')
            .filter(f => fs.existsSync(path.join(SNAPSHOTS ?? '', f, 'rdram.bin')))
            .sort()
            .flatMap(frame => {
                const memory = rdramMemory(new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin'))), SM64_US);
                const state = sm64Source.createSession(memory)?.poll();
                return state?.phase === 'in_stage' && state.position ? [{ frame, state, redCoins: memory.read(RED_COINS_COLLECTED, 1)?.readUInt8(0) ?? NaN }] : [];
            });
    }, READ_RUN_MS);
    const pinsHere = (state: GameState) => pins.filter(p => p.room === state.position?.roomId).map(p => p.pin);
    const won = (state: GameState) => STARS.filter(s => state.flags[s.flag]);

    it('has as many stars ticked as the game counts, and never unticks one', () => {
        for (const [i, { frame, state }] of samples.entries()) {
            expect(won(state), frame).toHaveLength(state.counters?.stars ?? NaN);
            expect(won(samples[i - 1]?.state ?? state).filter(s => !state.flags[s.flag]), frame).toEqual([]);
        }
        /* the run gets every star: a replay that lost its way would pass the rest with few */
        const last = samples[samples.length - 1]?.state;
        expect(STARS.filter(s => !last?.flags[s.flag]).map(s => s.flag)).toEqual([]);
    }, READ_RUN_MS);

    it('ticks a star in the place it is won, with Mario at its pin', () => {
        const reached = new Set<string>();
        for (const [i, { frame, state }] of samples.entries()) {
            const before = samples[i - 1]?.state;
            for (const star of before ? won(state).filter(s => !before.flags[s.flag]) : []) {
                if (star.place) expect([frame, star.flag, state.locationId]).toEqual([frame, star.flag, star.place]);
                const [pin, ...others] = pinsHere(state).filter(p => p.collectedBy && 'flag' in p.collectedBy && p.collectedBy.flag === star.flag);
                expect(others, `${frame} ${star.flag}`).toEqual([]);
                /* the 100-coin star comes to wherever Mario is, so it alone has no pin */
                if (star.hundredCoins) expect(pin, `${frame} ${star.flag}`).toBeUndefined();
                else {
                    if (!pin || !state.position) throw new Error(`${frame}: ${star.flag} won with no pin or position`);
                    if (WON_ELSEWHERE.has(star.flag)) continue;
                    reached.add(star.flag);
                    /* on the ground plane: a star taken in a ground action drops Mario to the floor under it */
                    expect(Math.hypot(pin.world[0] - state.position.x, pin.world[2] - state.position.z), `${frame} ${star.flag}`).toBeLessThan(STAR_REACH);
                }
            }
        }
        const first = samples[0]?.state;
        const withPins = STARS.filter(s => !s.hundredCoins && !WON_ELSEWHERE.has(s.flag) && !first?.flags[s.flag]);
        expect(withPins.map(s => s.flag).filter(f => !reached.has(f))).toEqual([]);
    }, READ_RUN_MS);

    it('turns as many red coin pins as the game has counted', () => {
        const counts = new Set<number>();
        const takenIn = (state: GameState) => pinsHere(state).filter(p => p.category === PIN_CATEGORIES.redCoins && p.collectedBy && evaluate(p.collectedBy, state) === 'met');
        for (const [i, { frame, state, redCoins }] of samples.entries()) {
            if (!pinsHere(state).some(p => p.category === PIN_CATEGORIES.redCoins)) continue;
            const taken = takenIn(state);
            expect(taken, `${frame} ${state.locationId ?? ''}`).toHaveLength(redCoins);
            counts.add(redCoins);
            /* the snapshot is taken as the count goes up: the pin that turned is the nearest one left */
            const before = samples[i - 1];
            if (!before || before.state.position?.roomId !== state.position?.roomId || redCoins !== before.redCoins + 1) continue;
            const had = takenIn(before.state).map(p => p.id);
            const { x, y, z } = state.position ?? { x: NaN, y: NaN, z: NaN };
            const near = pinsHere(state)
                .filter(p => p.category === PIN_CATEGORIES.redCoins && !had.includes(p.id))
                .map(p => ({ id: p.id, away: Math.hypot(p.world[0] - x, p.world[1] - y, p.world[2] - z) }))
                .sort((a, b) => a.away - b.away);
            const nearest = near.filter(p => p.away < (near[0]?.away ?? NaN) + COIN_HITBOX).map(p => p.id);
            const turned = taken.filter(p => !had.includes(p.id)).map(p => p.id);
            expect(nearest, `${frame} ${turned.join()}`).toEqual(expect.arrayContaining(turned));
        }
        expect(counts.size).toBeGreaterThan(RED_COINS_IN_A_COURSE / 2);
    }, READ_RUN_MS);

    it('has a course\'s secrets all taken as the star they give is won', () => {
        let given = 0;
        for (const [i, { frame, state }] of samples.entries()) {
            const before = samples[i - 1]?.state;
            const secrets = pinsHere(state).filter(p => p.category === PIN_CATEGORIES.secrets);
            const star = pinsHere(state).find(p => p.category === PIN_CATEGORIES.stars && /secrets are touched/.test(p.context ?? ''));
            if (!before || secrets.length === 0 || !star?.collectedBy) continue;
            if (evaluate(star.collectedBy, before) === 'met' || evaluate(star.collectedBy, state) !== 'met') continue;
            expect(secrets.filter(p => !p.collectedBy || evaluate(p.collectedBy, state) !== 'met').map(p => p.id), frame).toEqual([]);
            given++;
        }
        expect(given).toBeGreaterThan(0);
    }, READ_RUN_MS);
});
