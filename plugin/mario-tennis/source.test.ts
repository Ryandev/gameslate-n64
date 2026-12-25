import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { ADDRESSES as A, CONSTANTS as C, RAM_ANCHOR } from './addresses.js';
import { characterName, mtPack, placeName } from './pack.js';
import { ON_COURT_PLACES, PLACES } from './places.js';
import { mtSource, mtState, type MtRaw } from './source.js';
import { console64 } from '../fake-console.js';
import { placed } from '../placed.testing.js';

type Console = ReturnType<typeof console64>;

/* demo frame 11130: Birdo (P1) near, Mario (P2) far, the ball crossing the net */
const SINGLES = {
    players: [
        { x: 35.76, y: 0, z: 183.17, heading: 3.4 },
        { x: 6.71, y: 0, z: -137.55, heading: 6.25 },
    ],
    ball: { x: 13.9, y: 25.54, z: -3.16 },
};

/* demo frame 16240, Bowser's court: Wario (P1) and character 15 (P3) v Birdo (P2) and Luigi (P4) */
const DOUBLES = {
    players: [
        { x: -24.02, y: 3.37, z: 169.42, heading: 3.03 },
        { x: -14.26, y: 0, z: -100.97, heading: 0.12 },
        { x: 23.04, y: 2.81, z: 38.33, heading: 3.21 },
        { x: 59.25, y: 0, z: -173.37, heading: 0.05 },
    ],
    ball: { x: 25.66, y: 19.94, z: 3.96 },
};

/* the court as the game lays it out: each player's struct, then the shadow list (players, ball) */
function placeCourt(c: Console, court: typeof SINGLES, flags: { replay?: number; ballInPlay?: number } = {}): void {
    c.write(A.playerCount, 4, court.players.length);
    c.write(A.replay, 4, flags.replay ?? 0);
    c.write(A.ballInPlay, 1, flags.ballInPlay ?? 1);
    court.players.forEach((p, i) => {
        const at = A.players + i * C.PLAYER_STRIDE;
        c.writeFloat(at + C.PLAYER_X, p.x);
        c.writeFloat(at + C.PLAYER_Y, p.y);
        c.writeFloat(at + C.PLAYER_Z, p.z);
        c.writeFloat(at + C.PLAYER_HEADING, p.heading);
        /* the shadow list's player slots sit a body's height up: a reader taking them would be off */
        c.writeFloat(A.shadowList + i * C.SHADOW_STRIDE, p.x + 1);
        c.writeFloat(A.shadowList + i * C.SHADOW_STRIDE + 4, 18.3);
        c.writeFloat(A.shadowList + i * C.SHADOW_STRIDE + 8, p.z + 1);
    });
    const ball = A.shadowList + court.players.length * C.SHADOW_STRIDE;
    c.writeFloat(ball, court.ball.x);
    c.writeFloat(ball + 4, court.ball.y);
    c.writeFloat(ball + 8, court.ball.z);
}

/* the TAS replay, frame 4500: Mario (P1, at the far end since the change of ends) v Luigi (P2), Luigi up a
 * game and serving at 30-0, the Service Aces box at 0 and 2, the point over (the ball out of play) */
const RAW: MtRaw = {
    playerMatch: 1,
    onCourt: 3,
    p1Points: 0,
    p2Points: 2,
    p1Games: 0,
    p2Games: 1,
    p1Sets: 0,
    p2Sets: 0,
    p1Aces: 0,
    p2Aces: 2,
    p1Character: 2,
    p2Character: 10,
    p3Character: 0,
    p4Character: 0,
    court: {
        players: [
            { x: 56.4, y: 0, z: -184.97, heading: 1.62 },
            { x: -41.41, y: 0, z: 68.95, heading: 2.84 },
        ],
        replay: 0,
        ballInPlay: 0,
        ball: { x: 123.44, y: 3.36, z: -200.6 },
    },
};

const DEGREES = 180 / Math.PI;

/* a doubles match as the doubles demo laid it out (16240), the player-match byte set */
const DOUBLES_MATCH: MtRaw = {
    ...RAW,
    p1Character: 9,
    p2Character: 12,
    p3Character: 15,
    p4Character: 10,
    court: { ...DOUBLES, replay: 0, ballInPlay: 1 },
};


describe('Mario Tennis', () => {
    it("reads the player's match: points as called, games, sets, aces, the players", () => {
        expect(mtState(RAW, 0)).toEqual({
            phase: 'in_stage',
            provenance: { source: 'ram', asOf: 0 },
            locationId: 'match',
            position: { x: 56.4, y: 0, z: -184.97, headingDeg: 1.62 * DEGREES },
            enemies: [{ id: 'p2', label: 'Luigi (P2)', x: -41.41, y: 0, z: 68.95, headingDeg: 2.84 * DEGREES }],
            npcs: [],
            objectives: {},
            flags: {},
            counters: {
                p1Points: 0,
                p2Points: 30,
                p1Games: 0,
                p2Games: 1,
                p1Sets: 0,
                p2Sets: 0,
                p1Aces: 0,
                p2Aces: 2,
                p1Character: 2,
                p2Character: 10,
            },
        });
    });

    it.each([
        [0, 0],
        [1, 15],
        [2, 30],
        [3, 40],
    ])('calls point index %s as %s', (index, called) => {
        expect(mtState({ ...RAW, p1Points: index }, 0).counters?.p1Points).toBe(called);
    });

    it.each([
        ['near', { p1Points: 4, p2Points: 3 }, { p1PointsUnread: 4, p2Points: 40 }, 'p1Points', 'points unread value 4-40'],
        ['far', { p1Points: 3, p2Points: 4 }, { p1Points: 40, p2PointsUnread: 4 }, 'p2Points', 'points 40-unread value 4'],
    ])("doesn't call the %s side's points past forty, which aren't read, and says so", (_, points, counters, uncalled, text) => {
        const state = mtState({ ...RAW, ...points }, 0);
        expect(state.counters).toMatchObject(counters);
        expect(state.counters).not.toHaveProperty(uncalled);
        expect(mtPack.describeState?.(state)?.[1]).toBe(
            `sets 0-0, games 0-1, ${text} (past forty or a tiebreak: not read yet)`,
        );
    });

    it("doesn't call points at six games all, where a tiebreak counts them 1, 2, 3", () => {
        const tiebreak = mtState({ ...RAW, p1Games: 6, p2Games: 6, p1Points: 1, p2Points: 2 }, 0);
        expect(tiebreak.counters).toMatchObject({ p1PointsUnread: 1, p2PointsUnread: 2 });
        expect(tiebreak.counters).not.toHaveProperty('p1Points');
        expect(tiebreak.counters).not.toHaveProperty('p2Points');
        const sixFive = mtState({ ...RAW, p1Games: 6, p2Games: 5, p1Points: 1, p2Points: 2 }, 0);
        expect(sixFive.counters).toMatchObject({ p1Points: 15, p2Points: 30 });
    });

    it.each([
        ['an attract demo', { playerMatch: 0, onCourt: 3 }, 'title', 'demo'],
        ['the title or a menu', { playerMatch: 0, onCourt: 5 }, 'menu', 'menus'],
        ['the frame between', { playerMatch: 0, onCourt: 0 }, 'loading', 'loading'],
        ['the frame between, the player-match byte still set', { playerMatch: 1, onCourt: 0 }, 'loading', 'loading'],
        /* watch run 2026-12-05: the black screen before the match (frame 1246) and before a demo (9573) */
        ['the black screen before a match', { playerMatch: 1, onCourt: 6 }, 'loading', 'loading'],
        ['the black screen before a demo', { playerMatch: 0, onCourt: 6 }, 'loading', 'loading'],
        /* the same run: the walk-on onto the court before the first serve (frames 1405-1428) */
        ['the walk-on before the first serve', { playerMatch: 1, onCourt: 5 }, 'cutscene', 'match'],
    ])('tells %s from the match, and reads no score there', (_, bytes, phase, locationId) => {
        const state = mtState({ ...RAW, ...bytes }, 0);
        expect(state).toMatchObject({ phase, locationId });
        expect(state.counters).toBeUndefined();
    });

    it("refuses phase bytes the replays didn't show", () => {
        expect(() => mtState({ ...RAW, playerMatch: 2 }, 0)).toThrow(/player-match byte is 2/);
        expect(() => mtState({ ...RAW, onCourt: 7 }, 0)).toThrow(/court byte is 7, not 3/);
        expect(() => mtState({ ...RAW, playerMatch: 0, onCourt: 7 }, 0)).toThrow(/court byte is 7/);
    });

    it('polls NM8E.0 memory at the TAS-found addresses', () => {
        const c = console64('NM8E.0');
        /* a value per byte, so a field read from its neighbour's offset fails */
        c.write(A.playerMatch, 1, 1);
        c.write(A.onCourt, 1, 3);
        c.write(A.p1Points, 1, 1);
        c.write(A.p2Points, 1, 2);
        c.write(A.p1Games, 1, 3);
        c.write(A.p2Games, 1, 4);
        c.write(A.p1Sets, 1, 5);
        c.write(A.p2Sets, 1, 6);
        c.write(A.p1Aces, 2, 0x0107);
        c.write(A.p2Aces, 2, 0x0208);
        c.write(A.p1Character, 1, 2);
        c.write(A.p2Character, 1, 10);
        placeCourt(c, SINGLES);
        expect(mtSource.createSession(c.memory)?.poll()?.counters).toEqual({
            p1Points: 15,
            p2Points: 30,
            p1Games: 3,
            p2Games: 4,
            p1Sets: 5,
            p2Sets: 6,
            p1Aces: 0x0107,
            p2Aces: 0x0208,
            p1Character: 2,
            p2Character: 10,
        });
    });

    /* its boot code is drawn over: without the anchor the core never finds its RAM (2026-12-05) */
    it('names code that stays in RAM, so the core can find it', () => {
        expect(mtSource.supportedBuildIds.get('NM8E.0')?.ramAnchor).toEqual(RAM_ANCHOR);
    });

    it('polls nothing while memory cannot be read', () => {
        const memory = { ...console64('NM8E.0').memory, read: () => null };
        expect(mtSource.createSession(memory)?.poll()).toBeNull();
    });

    it('names the characters the replays showed, and numbers the rest', () => {
        expect([2, 9, 10, 12].map(characterName)).toEqual(['Mario', 'Wario', 'Luigi', 'Birdo']);
        expect(characterName(5)).toBe('character 5');
    });

    it('describes the match and the places for the AI', () => {
        expect(mtPack.describeState?.(mtState(RAW, 0))).toEqual([
            'Mario (P1) v Luigi (P2)',
            'sets 0-0, games 0-1, points 0-30',
            'service aces 0-2',
            'P1 is at the far end of the court',
        ]);
        expect(mtPack.describeState?.(mtState({ ...RAW, playerMatch: 0 }, 0))).toEqual(['An attract demo']);
        expect(mtPack.describeState?.(mtState({ ...RAW, playerMatch: 0, onCourt: 5 }, 0))).toEqual([
            'The title or a menu',
        ]);
        expect(mtPack.describeState?.(mtState({ ...RAW, playerMatch: 0, onCourt: 0 }, 0))).toEqual(['Loading']);
        expect(() => placeName('court')).toThrow(/not a Mario Tennis place/);
    });

    /* RAW's court is TAS frame 4500's; the near-end and net rows move P1 to make the other cases */
    const atZ = (z: number): MtRaw => ({
        ...RAW,
        court: { ...SINGLES, replay: 0, ballInPlay: 0, players: [{ x: 56.4, y: 0, z, heading: 1.62 }, ...SINGLES.players.slice(1)] },
    });
    it.each([
        ['the far end', atZ(-184.97), ['P1 is at the far end of the court']],
        ['the near end', atZ(183.17), ['P1 is at the near end of the court']],
        ['the net, neither end', atZ(0), []],
        ['a replay, which places no one', { ...RAW, court: { ...SINGLES, replay: 1, ballInPlay: 0 } }, []],
    ])("tells the AI which end P1 plays: at %s", (_, raw, end) => {
        expect(mtPack.describeState?.(mtState(raw, 0))?.slice(3)).toEqual(end);
    });

    it("leaves doubles' score out, as not tracked: the score bytes were only checked in singles", () => {
        expect(mtState(DOUBLES_MATCH, 0).counters).toEqual({ p1Character: 9, p2Character: 12, p3Character: 15, p4Character: 10 });
    });

    it('names both pairs in doubles for the AI, and says the score is not read', () => {
        expect(mtPack.describeState?.(mtState(DOUBLES_MATCH, 0))).toEqual([
            'Wario and character 15 (P1 and P3) v Birdo and Luigi (P2 and P4), doubles',
            "the score isn't read in doubles",
            'P1 is at the near end of the court',
        ]);
    });

    it('lists P3 and P4 in the Players panel, hidden outside doubles', () => {
        const players = mtPack.catalogue.inventoryLayouts.find(l => l.id === 'players');
        expect(players).toMatchObject({ hideMissing: true, counters: ['p1Character', 'p3Character', 'p2Character', 'p4Character'] });
        const ids = new Set(mtPack.catalogue.counters.map(c => c.id));
        expect(['p3Character', 'p4Character'].filter(id => !ids.has(id))).toEqual([]);
    });

    it('names a place for every on-court place the source reports', () => {
        expect(ON_COURT_PLACES.filter(id => !PLACES.has(id))).toEqual([]);
    });

    it.each([
        [RAW, 'met'],
        [{ ...RAW, playerMatch: 0, onCourt: 5 }, 'unmet'],
    ])('offers the serving chip only in a match', (raw, expected) => {
        const chip = mtPack.catalogue.chips.find(c => c.id === 'serve-help');
        if (!chip?.when) throw new Error('the pack has a serve-help chip');
        expect(evaluate(chip.when, mtState(raw, 0))).toBe(expected);
    });
});

describe("Mario Tennis's court", () => {
    const onCourt = (c: Console) => {
        c.write(A.onCourt, 1, 3);
        c.write(A.p1Character, 1, 12);
        c.write(A.p2Character, 1, 2);
    };

    it('places P1, the other side and the ball in play, from the structs and the shadow list', () => {
        const c = console64('NM8E.0');
        onCourt(c);
        placeCourt(c, SINGLES);
        const state = mtSource.createSession(c.memory)?.poll();
        expect(state).toMatchObject({ phase: 'title', locationId: 'demo' });
        expect(state?.position?.x).toBeCloseTo(35.76, 4);
        expect(state?.position?.z).toBeCloseTo(183.17, 4);
        expect(state?.position?.headingDeg).toBeCloseTo(3.4 * DEGREES, 3);
        expect(state?.enemies?.map(placed).map(e => [e.id, e.label, Math.round(e.x), Math.round(e.z)])).toEqual([['p2', 'Mario (P2)', 7, -138]]);
        expect(state?.npcs?.map(n => [n.id, Math.round(n.x), Math.round(n.y), Math.round(n.z)])).toEqual([['ball', 14, 26, -3]]);
    });

    it("finds doubles' ball after four players, P3 beside P1 and P4 across the net", () => {
        const c = console64('NM8E.0');
        onCourt(c);
        c.write(A.p3Character, 1, 15);
        c.write(A.p4Character, 1, 10);
        placeCourt(c, DOUBLES);
        const state = mtSource.createSession(c.memory)?.poll();
        expect(state?.enemies?.map(e => e.label)).toEqual(['Mario (P2)', 'Luigi (P4)']);
        expect(state?.npcs?.map(n => [n.label, Math.round(n.x)])).toEqual([['character 15 (P3)', 23], ['Ball', 26]]);
    });

    it("leaves the ball out while it isn't in play (the server holds it; the slot keeps the last point's)", () => {
        const state = mtState({ ...RAW, court: { ...RAW.court, ballInPlay: 0 } as MtRaw['court'] }, 0);
        expect(state.npcs).toEqual([]);
        expect(state.position).not.toBeNull();
    });

    it('places nothing during a replay, whose structs hold the replayed point', () => {
        const state = mtState({ ...RAW, court: { ...SINGLES, replay: 1, ballInPlay: 1 } }, 0);
        expect(state.position).toBeNull();
        expect(state.enemies).toBeUndefined();
        expect(state.npcs).toBeUndefined();
        expect(state.counters?.p2Points).toBe(30);
    });

    const court = (change: Partial<NonNullable<MtRaw['court']>>): MtRaw => ({ ...RAW, court: { ...SINGLES, replay: 0, ballInPlay: 1, ...change } });
    const p1 = SINGLES.players[0] ?? { x: 0, y: 0, z: 0, heading: 0 };
    it.each([
        ['a player past the side walls', court({ players: [{ ...p1, x: 151 }] }), /P1 is at \(151, /],
        ['a player past the end walls', court({ players: [{ ...p1, z: -271 }] }), /P1 is at .*-271\)/],
        ['a player under the court', court({ players: [{ ...p1, y: -1 }] }), /outside the court's surrounds/],
        ['a player in the air', court({ players: [{ ...p1, y: 61 }] }), /outside the court's surrounds/],
        ['a heading past a full turn', court({ players: [{ ...p1, heading: 7 }] }), /faces 7 radians/],
        ['a heading of NaN', court({ players: [{ ...p1, heading: Number.NaN }] }), /faces NaN radians/],
        ['a ball in play past the walls', court({ ball: { x: 0, y: 10, z: 300 } }), /the ball is at/],
        ['a ball in play under the court', court({ ball: { x: 0, y: -1, z: 0 } }), /the ball is at \(0, -1, 0\)/],
        ['a heading below 0', court({ players: [{ ...p1, heading: -0.01 }] }), /faces -0.01 radians/],
        ['a ball in play above the ceiling', court({ ball: { x: 0, y: 401, z: 0 } }), /the ball is at/],
        ['a replay byte of 2', court({ replay: 2 }), /replay byte is 2/],
        ['a ball-in-play byte of 2', court({ ballInPlay: 2 }), /ball-in-play byte is 2/],
        ['no court read', { ...RAW, court: null }, /positions weren't read/],
    ])('refuses %s', (_, raw, message) => {
        expect(() => mtState(raw, 0)).toThrow(message);
    });

    it('takes a heading of a full turn as the game stores it, 2π rounded to an f32', () => {
        const fullTurn = Math.fround(2 * Math.PI);
        expect(fullTurn).toBeGreaterThan(2 * Math.PI);
        expect(mtState(court({ players: [{ ...p1, heading: fullTurn }] }), 0).position?.headingDeg).toBeCloseTo(360, 4);
    });

    /* the third demo (36000-frame run, 20400 on) placed a P2 whose character byte read 0 */
    it('names a character byte of 0 by number: it is a character, not an empty slot', () => {
        const state = mtState({ ...DOUBLES_MATCH, playerMatch: 0, p2Character: 0 }, 0);
        expect(state.enemies?.map(e => e.label)).toEqual(['character 0 (P2)', 'Luigi (P4)']);
    });

    it("polls nothing while the court is on but its players can't be read", () => {
        const c = console64('NM8E.0');
        onCourt(c);
        placeCourt(c, SINGLES);
        const memory = { ...c.memory, read: (address: bigint, length: number) => (address === BigInt(A.playerCount) ? null : c.memory.read(address, length)) };
        expect(mtSource.createSession(memory)?.poll()).toBeNull();
    });

    it("doesn't bound the ball out of play: its slot then holds a past point's", () => {
        expect(() => mtState(court({ ballInPlay: 0, ball: { x: 9999, y: -5, z: 9999 } }), 0)).not.toThrow();
    });

    it.each([0, 1, 3, 5])('refuses a court of %s players', count => {
        const c = console64('NM8E.0');
        onCourt(c);
        placeCourt(c, SINGLES);
        c.write(A.playerCount, 4, count);
        expect(() => mtSource.createSession(c.memory)?.poll()).toThrow(`the court has ${count} players`);
    });

    it("reads no court off it: the structs are zero or stale there (the title, frames 14350-15100)", () => {
        const c = console64('NM8E.0');
        c.write(A.onCourt, 1, 5);
        c.write(A.playerCount, 4, 7);
        expect(mtSource.createSession(c.memory)?.poll()).toMatchObject({ phase: 'menu', position: null });
    });
});
