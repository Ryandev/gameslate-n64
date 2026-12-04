import fs from 'node:fs';
import path from 'node:path';
import { Bytes } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { courseRecordIndex } from './data.js';
import { mgPack } from './pack.js';
import { mgSource, mgState, type MgRaw } from './source.js';
import { console64 } from '../fake-console.js';

const MARIO = { character: 9, isComputer: false, strokes: 2 };
const CPU_YOSHI = { character: 10, isComputer: true, strokes: 3 };
const ROUND: MgRaw = {
    scene: C.SCENE_PLAY_ROUND,
    gameMode: C.GAME_MODE_STROKE,
    courseIndex: 1,
    holeIndex: 3,
    playerCount: 2,
    currentPlayer: 0,
    players: [MARIO, CPU_YOSHI],
    par: 3,
};
/* the title's state as BizHawk booted it on 2026-12-04: Toad Highlands' 10th, set during the logos */
const TITLE_HOLE: Omit<MgRaw, 'scene'> = { gameMode: C.GAME_MODE_TITLE_HOLE, courseIndex: 0, holeIndex: 9, playerCount: 1, currentPlayer: 0, players: [{ character: 0, isComputer: false, strokes: 0 }], par: 4 };

describe('Mario Golf', () => {
    it.each([
        ['a stroke-play round', ROUND, { phase: 'in_stage', locationId: 'koopa-park', variant: 'stroke' }],
        ['a tournament', { ...ROUND, gameMode: C.GAME_MODE_TOURNAMENT }, { phase: 'in_stage', variant: 'tournament' }],
        ['a mini-golf round', { ...ROUND, courseIndex: 10 }, { phase: 'in_stage', locationId: 'peachs-castle-2' }],
        ['the boot logos', { ...TITLE_HOLE, scene: C.SCENE_BOOT_LOGOS }, { phase: 'title', locationId: 'menus' }],
        ['the opening movie', { ...TITLE_HOLE, scene: C.SCENE_OPENING }, { phase: 'title' }],
        ['the title screen', { ...TITLE_HOLE, scene: C.SCENE_TITLE_SCREEN }, { phase: 'title' }],
        ["the title's own hole, in a round scene", { ...TITLE_HOLE, scene: C.SCENE_PLAY_HOLE }, { phase: 'title', locationId: 'menus' }],
        ['the menus', { ...ROUND, scene: C.SCENE_MENU }, { phase: 'menu', locationId: 'menus' }],
        ['a module swap', { ...ROUND, scene: C.SCENE_SWAPPING_MODULES }, { phase: 'loading' }],
        ['the staff roll', { ...ROUND, scene: C.SCENE_STAFF_ROLL }, { phase: 'cutscene' }],
        ['a best-shot replay', { ...ROUND, scene: C.SCENE_PLAY_BEST_SHOT_REPLAY }, { phase: 'cutscene' }],
        ['a recorded replay', { ...ROUND, gameMode: C.GAME_MODE_RECORD_REPLAY }, { phase: 'cutscene' }],
    ])('reads %s', (_, raw, expected) => {
        expect(mgState(raw, 0)).toMatchObject(expected);
    });

    it("counts the hole, its par and the strokes of the golfer whose turn it is", () => {
        expect(mgState(ROUND, 0)).toMatchObject({
            inventory: ['golfer_mario'],
            flags: { cpuTurn: false },
            counters: { hole: 4, par: 3, strokes: 2, players: 2 },
        });
        expect(mgState({ ...ROUND, currentPlayer: 1 }, 0)).toMatchObject({
            inventory: ['golfer_yoshi'],
            flags: { cpuTurn: true },
            counters: { strokes: 3 },
        });
    });

    it('has no round counters outside a round', () => {
        const state = mgState({ ...ROUND, scene: C.SCENE_MENU }, 0);
        expect(state.counters).toEqual({});
        expect(state.inventory).toEqual([]);
    });

    it.each([
        ['an editor scene', { ...ROUND, scene: 9 }, /scene 9/],
        ['a mode past the enum', { ...ROUND, gameMode: 13 }, /mode 13/],
        ['a turn past the golfers', { ...ROUND, currentPlayer: 2 }, /player 2 of 2/],
        ['a course past the enum', { ...ROUND, courseIndex: 13 }, /no course 13/],
        ['a golfer past the enum', { ...ROUND, players: [{ ...MARIO, character: 18 }] }, /no golfer 18/],
    ])('refuses %s', (_, raw, message) => {
        expect(() => mgState(raw, 0)).toThrow(message);
    });

    it.each([
        [0, 0],
        [5, 5],
        [6, 6],
        [8, 6],
        [9, 7],
        [11, 7],
        [12, 8],
    ])('takes course %i from course record %i', (course, record) => {
        expect(courseRecordIndex(course)).toBe(record);
    });

    it('tells the AI the course, hole, par and strokes', () => {
        expect(mgPack.describeState?.(mgState(ROUND, 0))).toEqual([
            'playing Koopa Park (Stroke play), hole 4, par 3',
            'Mario has taken 2 strokes on this hole',
            '2 golfers in the round',
        ]);
        expect(mgPack.describeState?.(mgState({ ...ROUND, currentPlayer: 1, players: [MARIO, { ...CPU_YOSHI, strokes: 1 }] }, 0))?.[1]).toBe(
            'Yoshi (computer) has taken 1 stroke on this hole',
        );
    });

    it("reads the console at the decomp's addresses", () => {
        const c = console64('NMFE.0');
        const g = S.g_GameState;
        c.write(S.g_Scene, 4, C.SCENE_PLAY_ROUND);
        c.write(g + O['GameState.gameMode'], 4, C.GAME_MODE_SKINS_MATCH);
        c.write(g + O['GameState.courseIndex'], 4, 4);
        c.write(g + O['GameState.holeIndex'], 4, 16);
        c.write(g + O['GameState.playerCount'], 4, 3);
        c.write(g + O['GameState.currentPlayerIndex'], 4, 2);
        const player = (i: number) => S.g_Players + i * SIZES.Player;
        c.write(player(2) + O['Player.characterIndex'], 1, 12);
        c.write(player(2) + O['Player.isComputer'], 1, 1);
        c.write(player(2) + O['Player.strokeCount'], 1, 5);
        /* Boo Valley's 17th: g_CourseRecords[4].holes[16].par */
        c.write(S.g_CourseRecords + 4 * SIZES.CourseRecord + O['CourseRecord.holes'] + 16 * SIZES.HoleRecord + O['HoleRecord.par'], 1, 5);
        expect(mgSource.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'in_stage',
            locationId: 'boo-valley',
            variant: 'skins',
            inventory: ['golfer_bowser'],
            flags: { cpuTurn: true },
            counters: { hole: 17, par: 5, strokes: 5, players: 3 },
        });
    });

    it('refuses more golfers than a round holds', () => {
        const c = console64('NMFE.0');
        c.write(S.g_Scene, 4, C.SCENE_PLAY_ROUND);
        c.write(S.g_GameState + O['GameState.playerCount'], 4, 5);
        expect(() => mgSource.createSession(c.memory)?.poll()).toThrow(/5 players/);
    });
});

/* A blank-movie boot's snapshots (BizHawk 2.9.1, Start at frame 600), as `gameslate drive tas` files them */
const SNAPSHOTS = process.env.MG64_SNAPSHOTS;

function rdramMemory(bytes: Uint8Array): GameMemory {
    const at = (guest: number) => guest & 0x1fffffff;
    return {
        buildId: 'NMFE.0',
        commandLine: [],
        moduleBase: 0n,
        read: (address, n) => {
            const i = at(Number(address));
            return i + n <= bytes.length ? new Bytes(bytes.slice(i, i + n)) : null;
        },
        isValidRange: (address, n) => at(Number(address)) + n <= bytes.length,
        resolveSymbol: () => null,
        refreshMappings: () => {},
    };
}

describe.skipIf(!SNAPSHOTS)("Mario Golf's boot, from snapshots", () => {
    const frames = SNAPSHOTS ? fs.readdirSync(SNAPSHOTS).filter(f => fs.existsSync(path.join(SNAPSHOTS, f, 'rdram.bin'))) : [];
    const ram = (frame: string) => new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin')));

    it('reads every snapshot as the title, from the logos to the opening and back', () => {
        expect(frames.length).toBeGreaterThan(0);
        for (const frame of frames) expect(mgSource.createSession(rdramMemory(ram(frame)))?.poll()?.phase, frame).toBe('title');
    });

    it("reads par 72 on each main course and par 3 on every mini-golf hole, from the game's own records", () => {
        const first = frames[0];
        if (!first) throw new Error('no snapshot');
        const memory = rdramMemory(ram(first));
        const parOf = (record: number, hole: number) =>
            memory.read(BigInt(S.g_CourseRecords + record * SIZES.CourseRecord + O['CourseRecord.holes'] + hole * SIZES.HoleRecord + O['HoleRecord.par']), 1)?.readInt8(0);
        const holes = Array.from({ length: C.COURSE_HOLE_COUNT }, (_, h) => h);
        for (let record = 0; record < C.MINI_GOLF_COURSE_INDEX; record++) expect(holes.reduce((sum, h) => sum + (parOf(record, h) ?? 0), 0)).toBe(72);
        for (let record = C.MINI_GOLF_COURSE_INDEX; record < C.COURSE_RECORD_COUNT; record++) expect(holes.every(h => parOf(record, h) === 3)).toBe(true);
    });
});
