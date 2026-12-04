import fs from 'node:fs';
import path from 'node:path';
import { Bytes } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { courseRecordIndex } from './data.js';
import { mgPack } from './pack.js';
import { mgSource, mgState, type MgRaw, type MgRound } from './source.js';
import { console64 } from '../fake-console.js';

const MARIO = { character: 9, isComputer: false, strokes: 2 };
const CPU_YOSHI = { character: 10, isComputer: true, strokes: 3 };
const KOOPA_4TH: MgRound = { courseIndex: 1, hole: 3, par: 3, playerCount: 2, currentPlayer: 0, players: [MARIO, CPU_YOSHI] };
const ROUND: MgRaw = { scene: C.SCENE_PLAY_ROUND, gameMode: C.GAME_MODE_STROKE, round: KOOPA_4TH };
const round = (r: Partial<MgRound>): MgRaw => ({ ...ROUND, round: { ...KOOPA_4TH, ...r } });
/* the title's mode as BizHawk booted it on 2026-12-04 (SetUpTitleHole, during the logos) */
const TITLE: Omit<MgRaw, 'scene'> = { gameMode: C.GAME_MODE_TITLE_HOLE };

describe('Mario Golf', () => {
    it.each([
        ['a stroke-play round', ROUND, { phase: 'in_stage', locationId: 'koopa-park', variant: 'stroke' }],
        ['a tournament', { ...ROUND, gameMode: C.GAME_MODE_TOURNAMENT }, { phase: 'in_stage', variant: 'tournament' }],
        ['a mini-golf round', round({ courseIndex: 10 }), { phase: 'in_stage', locationId: 'peachs-castle-2' }],
        ['the boot logos', { ...TITLE, scene: C.SCENE_BOOT_LOGOS }, { phase: 'title', locationId: 'menus' }],
        ['the opening movie', { ...TITLE, scene: C.SCENE_OPENING }, { phase: 'title' }],
        ['the title screen', { ...TITLE, scene: C.SCENE_TITLE_SCREEN }, { phase: 'title' }],
        ['the press-Start wait', { ...TITLE, scene: C.SCENE_CONFIRM_WAIT }, { phase: 'title' }],
        ["the title's own hole, in a round scene", { ...TITLE, scene: C.SCENE_PLAY_HOLE }, { phase: 'title', locationId: 'menus' }],
        ['the menus', { scene: C.SCENE_MENU, gameMode: C.GAME_MODE_STROKE }, { phase: 'menu', locationId: 'menus' }],
        ['the Game Boy transfer', { scene: C.SCENE_TRANSMIT, gameMode: C.GAME_MODE_STROKE }, { phase: 'menu' }],
        ['a module swap', { scene: C.SCENE_SWAPPING_MODULES, gameMode: C.GAME_MODE_STROKE }, { phase: 'loading' }],
        ['the staff roll', { scene: C.SCENE_STAFF_ROLL, gameMode: C.GAME_MODE_STROKE }, { phase: 'cutscene' }],
        ['a best-shot replay', { ...ROUND, scene: C.SCENE_PLAY_BEST_SHOT_REPLAY }, { phase: 'cutscene' }],
        ['a recorded replay', { ...ROUND, gameMode: C.GAME_MODE_RECORD_REPLAY }, { phase: 'cutscene' }],
    ])('reads %s', (_, raw, expected) => {
        expect(mgState(raw, 0)).toMatchObject(expected);
    });

    it('counts the hole, its par and the strokes of the golfer whose turn it is', () => {
        expect(mgState(ROUND, 0)).toMatchObject({
            inventory: ['golfer_mario'],
            flags: { cpuTurn: false },
            counters: { hole: 4, par: 3, strokes: 2, players: 2 },
        });
        expect(mgState(round({ currentPlayer: 1 }), 0)).toMatchObject({
            inventory: ['golfer_yoshi'],
            flags: { cpuTurn: true },
            counters: { strokes: 3 },
        });
    });

    it('has no hole or par on the driving range', () => {
        const state = mgState({ ...round({ courseIndex: 12, hole: null, par: null }), gameMode: C.GAME_MODE_TRAINING }, 0);
        expect(state).toMatchObject({ locationId: 'driving-range', variant: 'training' });
        expect(state.counters).toEqual({ strokes: 2, players: 2 });
        expect(mgPack.describeState?.(state)?.[0]).toBe('playing Driving range (Training)');
    });

    it('has no round counters outside a round', () => {
        const state = mgState({ scene: C.SCENE_MENU, gameMode: C.GAME_MODE_STROKE }, 0);
        expect(state.counters).toEqual({});
        expect(state.inventory).toEqual([]);
    });

    it.each([
        ['an editor scene', { ...ROUND, scene: 9 }, /scene 9/],
        ['a mode past the enum', { ...ROUND, gameMode: 13 }, /mode 13/],
        ['a turn past the golfers', round({ currentPlayer: 2 }), /player 2 of 2/],
        ['a course past the enum', round({ courseIndex: 13 }), /no course 13/],
        ['a golfer past the enum', round({ players: [{ ...MARIO, character: 18 }] }), /no golfer 18/],
        ['a round scene with no round read', { scene: C.SCENE_PLAY_ROUND, gameMode: C.GAME_MODE_STROKE }, /round wasn't read/],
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

    it.each([-1, 13])('has no course record for course %i', course => {
        expect(() => courseRecordIndex(course)).toThrow(`no course ${course}`);
    });

    it('tells the AI the course, hole, par and strokes', () => {
        expect(mgPack.describeState?.(mgState(ROUND, 0))).toEqual([
            'playing Koopa Park (Stroke play), hole 4, par 3',
            'Mario has taken 2 strokes on this hole',
            '2 golfers in the round',
        ]);
        expect(mgPack.describeState?.(mgState(round({ currentPlayer: 1, players: [MARIO, { ...CPU_YOSHI, strokes: 1 }] }), 0))?.[1]).toBe(
            'Yoshi (computer) has taken 1 stroke on this hole',
        );
        expect(mgPack.describeState?.(mgState(round({ playerCount: 1, players: [MARIO] }), 0))).toHaveLength(2);
    });

    it("refuses to tell the AI about a golfer or mode it doesn't know", () => {
        const state = mgState(ROUND, 0);
        expect(() => mgPack.describeState?.({ ...state, inventory: [] })).toThrow(/golfer on the tee/);
        expect(() => mgPack.describeState?.({ ...state, variant: 'croquet' })).toThrow(/croquet is not a Mario Golf mode/);
    });
});

describe("Mario Golf's console", () => {
    const g = S.g_GameState;
    const player = (i: number) => S.g_Players + i * SIZES.Player;
    const parAt = (record: number, hole: number) => S.g_CourseRecords + record * SIZES.CourseRecord + O['CourseRecord.holes'] + hole * SIZES.HoleRecord + O['HoleRecord.par'];
    function inRound(mode: number, course: number, hole: number, players: number) {
        const c = console64('NMFE.0');
        c.write(S.g_Scene, 4, C.SCENE_PLAY_ROUND);
        c.write(g + O['GameState.gameMode'], 4, mode);
        c.write(g + O['GameState.courseIndex'], 4, course);
        c.write(g + O['GameState.holeIndex'], 4, hole);
        c.write(g + O['GameState.playerCount'], 4, players);
        return c;
    }
    const poll = (c: ReturnType<typeof console64>) => mgSource.createSession(c.memory)?.poll();

    it("reads the round at the decomp's addresses", () => {
        const c = inRound(C.GAME_MODE_SKINS_MATCH, 4, 16, 3);
        c.write(g + O['GameState.currentPlayerIndex'], 4, 2);
        c.write(player(2) + O['Player.characterIndex'], 1, 12);
        c.write(player(2) + O['Player.isComputer'], 1, 1);
        c.write(player(2) + O['Player.strokeCount'], 1, 2);
        /* Boo Valley's 17th: g_CourseRecords[4].holes[16].par */
        c.write(parAt(4, 16), 1, 5);
        expect(poll(c)).toMatchObject({
            phase: 'in_stage',
            locationId: 'boo-valley',
            variant: 'skins',
            inventory: ['golfer_bowser'],
            flags: { cpuTurn: true },
            counters: { hole: 17, par: 5, strokes: 2, players: 3 },
        });
    });

    it("reads a mini-golf hole's par from its shared record", () => {
        /* Peach's Castle (2) is course 10, kept in record 7 with the other Peach's Castle rounds */
        const c = inRound(C.GAME_MODE_STROKE, 10, 2, 1);
        c.write(parAt(7, 2), 1, 3);
        c.write(parAt(10, 2), 1, 9);
        expect(poll(c)).toMatchObject({ locationId: 'peachs-castle-2', counters: { hole: 3, par: 3 } });
    });

    it("reads Ring Shot's stage as the course hole the game's table maps it to", () => {
        /* f_RingShotHoles[0][1] is Toad Highlands' 17th */
        const c = inRound(C.GAME_MODE_RING_SHOT, 0, 1, 1);
        const entry = S.f_RingShotHoles + (0 * C.RING_SHOT_HOLE_COUNT + 1) * SIZES.RingShotHole;
        c.write(entry + O['RingShotHole.courseRecordIndex'], 1, 0);
        c.write(entry + O['RingShotHole.holeIndex'], 1, 16);
        c.write(parAt(0, 16), 1, 4);
        c.write(parAt(0, 1), 1, 5);
        expect(poll(c)).toMatchObject({ variant: 'ring-shot', counters: { hole: 17, par: 4 } });
    });

    it('reads no hole on the driving range, whatever holeIndex holds', () => {
        const c = inRound(C.GAME_MODE_TRAINING, 12, 40, 1);
        expect(poll(c)?.counters).toEqual({ strokes: 0, players: 1 });
    });

    it("reads the menus while the course select steps the hole past its ends", () => {
        const c = inRound(C.GAME_MODE_STROKE, 0, -1, 9);
        c.write(S.g_Scene, 4, C.SCENE_MENU);
        expect(poll(c)?.phase).toBe('menu');
    });

    it.each([
        ['more golfers than a round holds', inRound(C.GAME_MODE_STROKE, 0, 0, 5), /5 players/],
        ['no golfers', inRound(C.GAME_MODE_STROKE, 0, 0, 0), /0 players/],
        ['a hole past the course', inRound(C.GAME_MODE_STROKE, 0, 18, 1), /hole 19 of 18/],
        ['a hole before the course', inRound(C.GAME_MODE_STROKE, 0, -1, 1), /hole 0 of 18/],
        ['a Ring Shot stage past the six', inRound(C.GAME_MODE_RING_SHOT, 0, 6, 1), /Ring Shot course 0, stage 7/],
        ['a Ring Shot course past the six', inRound(C.GAME_MODE_RING_SHOT, 6, 0, 1), /Ring Shot course 6/],
    ])('refuses %s', (_, c, message) => {
        expect(() => poll(c)).toThrow(message);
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
    it("finds Ring Shot's table where the decomp puts it: each course's six stages on its own course's holes", () => {
        const first = frames[0];
        if (!first) throw new Error('no snapshot');
        const memory = rdramMemory(ram(first));
        for (let course = 0; course < C.RING_SHOT_COURSE_COUNT; course++) {
            const stages = Array.from({ length: C.RING_SHOT_HOLE_COUNT }, (_, stage) => {
                const bytes = memory.read(BigInt(S.f_RingShotHoles + (course * C.RING_SHOT_HOLE_COUNT + stage) * SIZES.RingShotHole), SIZES.RingShotHole);
                if (!bytes) throw new Error(`no Ring Shot entry ${course}/${stage}`);
                return { record: bytes.readUInt8(O['RingShotHole.courseRecordIndex']), hole: bytes.readUInt8(O['RingShotHole.holeIndex']) };
            });
            expect(stages.every(s => s.record === course && s.hole < C.COURSE_HOLE_COUNT)).toBe(true);
            expect(new Set(stages.map(s => s.hole)).size).toBe(C.RING_SHOT_HOLE_COUNT);
        }
    });
});
