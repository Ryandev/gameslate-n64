import { describe, expect, it } from 'vitest';
import { MAX_MISSIONS, readMissionMap } from './missions.js';

/* made-up streams in the Missions format: tokens only, no game text */
const file = (...missions: number[][]) => new Uint8Array([0xa8, 0x05, 0xa8, 0x06, 0x87, ...missions.flat(), 0x87, 0xff]);
/* a mission that always starts, with an empty start list: the game needs a list to end a mission */
const plain = [0xb7, 0xb3, 0x84];

describe("Body Harvest's mission stream", () => {
    it('reads each map entry with its mission, object and scanner flag', () => {
        const map = readMissionMap(
            file(
                [0xac, 0x99, 0x10, 0xae, 0x9a, 0x03, ...plain],
                [0xac, 0xad, 0x40, 0xc0, 0xac, 0x98, 0xae, 0x9b, 0x01, ...plain],
            ),
        );
        expect(map.missionCount).toBe(2);
        expect(map.entries).toEqual([
            { mission: 0, scanner: false, object: { kind: 'building', index: 0x10 } },
            { mission: 0, scanner: true, object: { kind: 'vehicle', index: 3 } },
            /* a cell's bytes widen as the game's s16 does: 0xC0 is -64 */
            { mission: 1, scanner: false, object: { kind: 'cell', x: 64, z: -64 } },
            { mission: 1, scanner: false, object: { kind: 'player' } },
            { mission: 1, scanner: true, object: { kind: 'character', index: 1 } },
        ]);
    });

    it('steps over text, escapes and all, so a token-looking byte in it is no entry', () => {
        /* two text slots; 80 AC is a literal AC, 81 AE a literal AE */
        const text = [0x90, 0x41, 0x80, 0xac, 0x42, 0x90, 0x43, 0x81, 0xae, 0x44];
        const map = readMissionMap(file([...text, 0xac, 0x99, 0x02, ...plain], [0x90, 0x45, ...plain]));
        expect(map.entries).toEqual([{ mission: 0, scanner: false, object: { kind: 'building', index: 2 } }]);
        expect(map.missionCount).toBe(2);
    });

    it.each([
        ['no text', [], false],
        /* 6E: the game's empty-description placeholder, in any slot */
        ['a 6E placeholder', [[0x6e, 0x41]], false],
        ['6E in every slot', [[0x6e], [0x6e], [0x6e]], false],
        /* 64 in the completion or failure slot asks for the default message */
        ['64 in slots 1 and 2', [[0x6e], [0x64], [0x64]], false],
        ['64 in slot 0, which is text', [[0x64, 0x41]], true],
        ['text of its own', [[0x41, 0x42]], true],
        ['text after a placeholder', [[0x6e], [0x41]], true],
        ['text in a fourth slot, past the 64 slots', [[0x6e], [0x64], [0x64], [0x64]], true],
    ])('says whether a mission has text of its own: %s', (_, slots, described) => {
        const text = slots.flatMap(slot => [0x90, ...slot]);
        const map = readMissionMap(file([...text, ...plain], [0x90, 0x41, ...plain]));
        /* the second mission has text: each mission is told apart */
        expect(map.described).toEqual([described, true]);
    });

    it('walks every kind of test, so the operands never read as entries or commands', () => {
        const tests = [
            /* distance: object 89 n 8B object, with the optional 88 first */
            0xb7, 0x88, 0x98, 0x89, 0x05, 0x8b, 0xad, 0x9c, 0x9c,
            /* inside / outside, damaged, a flag, a mission, a wave */
            0x82, 0x98, 0x91, 0x9a, 0x9c, 0x99, 0x9c, 0x8c, 0xb9, 0x9c, 0x95, 0xac, 0xaa, 0xae,
            /* a timer: 94 t 8A n 97, then never */
            0x83, 0x94, 0x01, 0x8a, 0x9c, 0x97, 0xb2,
        ];
        const map = readMissionMap(file([...tests, 0x85, 0x9c, 0x07, 0xa2, 0x9c]));
        expect(map.entries).toEqual([]);
        /* only the real 9C in the completion list places a vehicle; A2's 9C argument doesn't */
        expect([...map.placedVehicles]).toEqual([7]);
    });

    /*
     * Each stream parses cleanly either way, so a reader that missteps gets no error to stop it:
     * consuming one byte too many or too few lands it on an operand 84, which then reads as a
     * command list, so the rest reads as an extra mission (in most rows one whose AC is an entry).
     */
    it.each([
        /* 88, skipped: then 98 91 [AD 84 AC]. Taken as an operator: 88 98, then 91 AD, then 84 */
        ['an 88 prefix', [0xb7, 0x88, 0x98, 0x91, 0xad, 0x84, 0xac, 0x99, 0x07, 0x8e, 0xb3, 0x84]],
        /* 98 91 [AD 01 02], then 9A 84 8E. With no operand: AD 01 02 9A, then 84, then 8E B3 a mission */
        ["91's object", [0xb7, 0x98, 0x91, 0xad, 0x01, 0x02, 0x9a, 0x84, 0x8e, 0xb3, 0x84]],
        ["92's object", [0xb7, 0x98, 0x92, 0xad, 0x01, 0x02, 0x9a, 0x84, 0x8e, 0xb3, 0x84]],
        /* 98 8A 84 8B 9B 01: beyond, the twin of 89. Taken as a plain operator, its count 84 is a list */
        ["8A's count and object", [0xb7, 0x98, 0x8a, 0x84, 0x8b, 0x9b, 0x01, 0xb3, 0x84]],
        /* 9E's B4 and its object [AD 84 AC]; then a real 9C */
        ["9E's B4 and object", [0xb3, 0x84, 0x9e, 0x01, 0xb4, 0xad, 0x84, 0xac, 0x9c, 0x05]],
    ])('steps over %s exactly, so no operand reads as a mission or an entry', (_, mission) => {
        const map = readMissionMap(file(mission, [0xae, 0x99, 0x08, ...plain]));
        expect(map.missionCount).toBe(2);
        expect(map.entries).toEqual([{ mission: 1, scanner: true, object: { kind: 'building', index: 8 } }]);
    });

    it('ends 9E at its argument when no B4 follows', () => {
        const map = readMissionMap(file([0xb3, 0x84, 0x9e, 0x01, 0x9c, 0x05], [0xac, 0xaf, 0x03, ...plain]));
        expect([...map.placedVehicles]).toEqual([5]);
        expect(map.entries).toEqual([{ mission: 1, scanner: false, object: { kind: 'random', index: 3 } }]);
    });

    it('reads text that ends in AE, a 90 that is a slot\'s first character, and an escaped first character', () => {
        const map = readMissionMap(
            file(
                [0x90, 0x41, 0xae, 0x9a, 0x02, ...plain],
                /* the second 90 is the slot's character, so the AC ends the text */
                [0x90, 0x90, 0xac, 0x99, 0x01, ...plain],
                /* 80 AC is the slot's first character */
                [0x90, 0x80, 0xac, 0x41, 0xb7, 0xb3, 0x84],
            ),
        );
        expect(map.missionCount).toBe(3);
        expect(map.entries).toEqual([
            { mission: 0, scanner: true, object: { kind: 'vehicle', index: 2 } },
            { mission: 1, scanner: false, object: { kind: 'building', index: 1 } },
        ]);
    });

    it('reads a file that starts straight with a mission\'s text', () => {
        const map = readMissionMap(new Uint8Array([0x90, 0x41, 0xac, 0x98, 0xb7, 0xb3, 0x84, 0x87]));
        expect(map.missionCount).toBe(1);
        expect(map.entries).toEqual([{ mission: 0, scanner: false, object: { kind: 'player' } }]);
    });

    it('reads the start, completion and failure lists, and 9E B4 with its object', () => {
        const map = readMissionMap(file([0xb7, 0xb3, 0x84, 0x9c, 0x01, 0x9e, 0x02, 0xb4, 0xad, 0x9c, 0x9c, 0x85, 0x9c, 0x02, 0x86, 0x9f, 0x9c, 0x9c, 0x03]));
        expect([...map.placedVehicles]).toEqual([1, 2, 3]);
    });

    it('takes any other byte as a plain operator with one argument, as the format says', () => {
        /* 00 and FF are no token; 8C is an object operator, 95 a mission test; 9B is an object */
        const map = readMissionMap(file([0xb7, 0x00, 0x01, 0xff, 0x84, 0x98, 0xff, 0x95, 0x9c, 0x9b, 0x01, 0x00, 0x85, 0x9c, 0x02]));
        expect(map.missionCount).toBe(1);
        expect([...map.placedVehicles]).toEqual([2]);
    });

    it('takes A5 as the last command', () => {
        const map = readMissionMap(file([0xb3, 0x84, 0xa5, 0x01, 0x9c, 0x06]));
        expect(map.missionCount).toBe(1);
        expect([...map.placedVehicles]).toEqual([6]);
    });

    it('reads all three lists in order', () => {
        const map = readMissionMap(file([0xb3, 0x84, 0x9c, 0x01, 0x85, 0x9c, 0x02, 0x86, 0x9c, 0x03], plain));
        expect(map.missionCount).toBe(2);
        expect([...map.placedVehicles]).toEqual([1, 2, 3]);
    });

    it('allows a mission with no condition group head, as the game does', () => {
        expect(readMissionMap(file([0xb3, 0x84, 0x9c, 0x04])).placedVehicles).toEqual(new Set([4]));
    });

    it.each([
        ['a file that starts with no mission token', new Uint8Array([0x87, 0x87]), /isn't the start of a mission file/],
        ['a file that starts with random objects', new Uint8Array([0xb0, 0x01, 0x98, 0x87, 0x87]), /random objects are in no US level/],
        ['random objects, which no US level has', new Uint8Array([0xa8, 0x01, 0x87, 0xb0, 0x01, 0x98, 0x87, 0x87]), /random objects are in no US level/],
        ['a map entry with no object', file([0xac, 0xb3, ...plain]), /isn't an object/],
        ['a distance test with no 8B', file([0xb7, 0x98, 0x89, 0x05, 0x8c, 0x98]), /is 0x8c, not 0x8b/],
        ['a timer with no comparator', file([0xb7, 0x94, 0x01, 0x8b, 0x05, 0x97]), /a timer comparator/],
        ['a timer with no 97', file([0xb7, 0x94, 0x01, 0x89, 0x05, 0x96]), /is 0x96, not 0x97/],
        ['a mission the game would loop on for ever', file([0xac, 0x98]), /a condition group or a command list/],
        ['tests that run straight into an AC', file([0xb7, 0xb3, 0xac, 0x98, ...plain]), /a condition group or a command list/],
        ['tests that run straight into an AE', file([0x82, 0x95, 0x01, 0xae, 0x98, ...plain]), /a condition group or a command list/],
        ['a mission whose groups reach the next text', file([0xb7, 0xb3, 0x90, 0x41, ...plain]), /a condition group or a command list/],
        /* bytes the format gives another meaning, where a test or an object test's operator must be */
        ['a command where a test must start', file([0xb7, 0x9c, 0x01, 0x84]), /byte 0x9c at 0x6 doesn't start a test/],
        ['A5, the last command, where a test must start', file([0xb7, 0xa5, 0x01, 0x84]), /byte 0xa5 .* doesn't start a test/],
        ['a list marker after 88', file([0xb7, 0x88, 0x84]), /byte 0x84 .* doesn't start a test/],
        ['a second 88', file([0xb7, 0x88, 0x88, 0x95, 0x01, 0x84]), /byte 0x88 .* doesn't start a test/],
        ['B4 where a test must start', file([0xb7, 0xb4, 0x01, 0x84]), /byte 0xb4 .* doesn't start a test/],
        ['8B where a test must start', file([0xb7, 0x8b, 0x01, 0x84]), /byte 0x8b .* doesn't start a test/],
        ['97 where a test must start', file([0x82, 0x97, 0x01, 0x84]), /byte 0x97 .* doesn't start a test/],
        ['a list marker as an object test\'s operator', file([0xb7, 0x98, 0x84, 0x9c, 0x01]), /byte 0x84 at 0x7 isn't an object test's operator/],
        ['a command as an object test\'s operator', file([0xb7, 0x99, 0x01, 0x9c, 0x84]), /byte 0x9c .* isn't an object test's operator/],
        ['AC as an object test\'s operator', file([0xb7, 0x98, 0xac, 0x84]), /byte 0xac .* isn't an object test's operator/],
        ['8B as an object test\'s operator', file([0xb7, 0x98, 0x8b, 0x84]), /byte 0x8b .* isn't an object test's operator/],
        ['97 as an object test\'s operator', file([0xb7, 0x98, 0x97, 0x84]), /byte 0x97 .* isn't an object test's operator/],
        ['B4 as an object test\'s operator', file([0xb7, 0x98, 0xb4, 0x84]), /byte 0xb4 .* isn't an object test's operator/],
        /* a list again or out of order would read as a mission of its own */
        ['a start list after a completion list', file([0xb3, 0x85, 0x84, 0x9c, 0x01]), /command list 0x84 at 0x7 is repeated or out of order/],
        ['a start list twice', file([0xb3, 0x84, 0x9c, 0x01, 0x84]), /command list 0x84 .* is repeated or out of order/],
        ['a failure list twice', file([0xb3, 0x86, 0x86]), /command list 0x86 .* is repeated or out of order/],
        /* an 87 straight after the header's: no list of missions, or an empty list of random objects */
        ['a doubled 87 after the characters', new Uint8Array([0xa8, 0x01, 0x87, 0x87, 0x90, 0x41, ...plain, 0x87]), /a second 87 at 0x3/],
        ['a stream with no end', new Uint8Array([0xa8, 0x01, 0x87, ...plain]), /runs past its 0x800 bytes/],
        ['more missions than the game takes', file(...Array.from({ length: MAX_MISSIONS + 1 }, () => plain)), /more than 24 missions/],
    ])('refuses %s', (_, bytes, error) => {
        expect(() => readMissionMap(bytes)).toThrow(error);
    });

    it(`takes ${MAX_MISSIONS} missions`, () => {
        expect(readMissionMap(file(...Array.from({ length: MAX_MISSIONS }, () => plain))).missionCount).toBe(MAX_MISSIONS);
    });
});
