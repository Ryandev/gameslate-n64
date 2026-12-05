import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { ADDRESSES as A, RAM_ANCHOR } from './addresses.js';
import { characterName, mtPack, placeName } from './pack.js';
import { mtSource, mtState, type MtRaw } from './source.js';
import { console64 } from '../fake-console.js';

/* the TAS replay, frame 4500: Mario (near) v Luigi (far), Luigi up a game and serving at 30-0, the Service Aces box at 0 and 2 */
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
};

describe('Mario Tennis', () => {
    it("reads the player's match: points as called, games, sets, aces, the players", () => {
        expect(mtState(RAW, 0)).toEqual({
            phase: 'in_stage',
            provenance: { source: 'ram', asOf: 0 },
            locationId: 'match',
            position: null,
            inventory: [],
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
            'Mario (near court) v Luigi (far court)',
            'sets 0-0, games 0-1, points 0-30',
            'service aces 0-2',
        ]);
        expect(mtPack.describeState?.(mtState({ ...RAW, playerMatch: 0 }, 0))).toEqual(['An attract demo']);
        expect(mtPack.describeState?.(mtState({ ...RAW, playerMatch: 0, onCourt: 5 }, 0))).toEqual([
            'The title or a menu',
        ]);
        expect(mtPack.describeState?.(mtState({ ...RAW, playerMatch: 0, onCourt: 0 }, 0))).toEqual(['Loading']);
        expect(() => placeName('court')).toThrow(/not a Mario Tennis place/);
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
