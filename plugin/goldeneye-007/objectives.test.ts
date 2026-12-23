import fs from 'node:fs';
import { evaluate } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { geExtractor } from './assets.js';
import { STAGES } from './data.js';
import {
    CRITERIA_WITH_RECORD,
    CRITERION_FLAG,
    CRITERION_TAG,
    criterionDone,
    criterionFlags,
    criterionMet,
    objectiveDone,
    objectiveId,
    objectiveMeta,
    objectiveReport,
    CRITERIA_TO_COMPLETE,
    RUNTIMEBITFLAG_TAGGED,
    TAG,
    UNTRACKED_COUNTER,
    type CriterionRead,
} from './objectives.js';
import { OBJECT, PROPDEF_WORDS, walkPropDefs } from './pickups.js';
import { gePack } from './pack.js';
import { geSource, geState, type GeRaw } from './source.js';
import { geFiles, levelFiles, readGeData, unpackRz } from './stan.js';
import { console64 } from '../fake-console.js';
import { readRom } from '../rom.js';

const DAM = C.LEVELID_DAM;

describe('GoldenEye 007 objectives', () => {
    it('reads the fields where the compiled code does', () => {
        /* objFindByTagId: lhu 0x4 (ID), lw 0xc (TaggedObject), andi 0x10 on lw 0x64; the criteria's
         * flags: objectiveTakePictureHandler and objectivestatusCheckRoomEntered sw 0x8,
         * objectivestatusCheckDeposit sw 0xc */
        expect(TAG).toEqual({ id: 0x4, taggedObject: 0xc });
        expect(RUNTIMEBITFLAG_TAGGED).toBe(0x10);
        expect(CRITERION_FLAG).toEqual({
            [C.PROPDEF_OBJECTIVE_PHOTOGRAPH]: 0x8,
            [C.PROPDEF_OBJECTIVE_ENTER_ROOM]: 0x8,
            [C.PROPDEF_OBJECTIVE_DEPOSIT_OBJECT_IN_ROOM]: 0xc,
        });
    });

    it.each([
        [C.DIFFICULTY_AGENT, { objective_33_0: 'complete', objective_33_2: 'failed' }, { objective_33_0_complete: true, objective_33_2_complete: false }],
        [
            C.DIFFICULTY_SECRET,
            { objective_33_0: 'complete', objective_33_1: 'incomplete', objective_33_2: 'failed' },
            { objective_33_0_complete: true, objective_33_1_complete: false, objective_33_2_complete: false },
        ],
    ])('reports the objectives difficulty %i lists, a flag beside each from the same status', (difficulty, objectives, flags) => {
        const report = objectiveReport(DAM, difficulty, [
            { status: C.OBJECTIVESTATUS_COMPLETE, difficulty: C.DIFFICULTY_AGENT },
            { status: C.OBJECTIVESTATUS_INCOMPLETE, difficulty: C.DIFFICULTY_SECRET },
            { status: C.OBJECTIVESTATUS_FAILED, difficulty: C.DIFFICULTY_AGENT },
        ]);
        expect(report).toEqual({ objectives, flags, untracked: 0 });
    });

    it.each([
        ['a status outside the enum', { status: 7, difficulty: 0 }],
        ['a slot no objective was filed under', undefined],
    ])('leaves %s out of both and counts it untracked', (_, objective) => {
        const report = objectiveReport(DAM, C.DIFFICULTY_AGENT, [objective, { status: C.OBJECTIVESTATUS_COMPLETE, difficulty: 0 }]);
        expect(report).toEqual({ objectives: { objective_33_1: 'complete' }, flags: { objective_33_1_complete: true }, untracked: 1 });
    });

    it('leaves an untracked objective the difficulty does not list out of the count', () => {
        expect(objectiveReport(DAM, C.DIFFICULTY_AGENT, [{ status: 7, difficulty: C.DIFFICULTY_SECRET }]).untracked).toBe(0);
    });

    it.each([
        [C.OBJECTIVESTATUS_COMPLETE, 'met'],
        [C.OBJECTIVESTATUS_INCOMPLETE, 'unmet'],
        [C.OBJECTIVESTATUS_FAILED, 'unmet'],
        [7, 'unknown'],
    ])("reads a pin's objective condition as the Missions panel reads the objective (status %i)", (status, expected) => {
        const raw: GeRaw = { ...PLAYING, objectives: [{ status, difficulty: C.DIFFICULTY_AGENT }] };
        const state = geState(raw, 0);
        expect(evaluate(objectiveDone(DAM, 0), state)).toBe(expected);
        expect(state.objectives[objectiveId(DAM, 0)] === 'complete').toBe(expected === 'met');
    });

    it('gives one condition object per objective', () => {
        expect(objectiveDone(DAM, 1)).toBe(objectiveDone(DAM, 1));
        expect(objectiveDone(DAM, 1)).not.toBe(objectiveDone(DAM, 2));
        expect(objectiveDone(DAM, 1)).not.toEqual(objectiveDone(C.LEVELID_FACILITY, 1));
    });

    const destroy = (target?: { prop?: number; state?: number; maxdamage?: number }): CriterionRead => ({
        index: 6,
        kind: 'destroy',
        ...(target ? { target: { prop: 0x80310000, state: 0, maxdamage: 100, ...target } } : {}),
    });
    it.each([
        ['a photo not taken, a room not reached', { index: 6, kind: 'flag', flag: 0 } as const, false],
        ['a photo taken, a room reached, a drop-off made', { index: 6, kind: 'flag', flag: 1 } as const, true],
        ['a target standing', destroy({}), false],
        ['a target damaged, not destroyed', destroy({ state: 0x01 }), false],
        ['a target destroyed', destroy({ state: C.PROPSTATE_DESTROYED }), true],
        ['a target destroyed and freed', destroy({ prop: 0, state: C.PROPSTATE_DESTROYED }), true],
        ['a target with no prop', destroy({ prop: 0 }), true],
        ['no target (no tag, none tagged)', destroy(), true],
        /* objGetDestroyedLevel is (int)maxdamage >> 2 + 1: 0, healthy, for maxdamage -4..-1 */
        ['a destroyed target whose destroyed level is 0', destroy({ state: C.PROPSTATE_DESTROYED, maxdamage: -2 }), false],
        ['a destroyed target just past that', destroy({ state: C.PROPSTATE_DESTROYED, maxdamage: -5 }), true],
    ])('counts %s as the game does', (_, c, met) => {
        expect(criterionMet(c)).toBe(met);
        expect(criterionFlags(DAM, [c])).toEqual({ target_33_6: met });
    });

    it.each([
        [C.DIFFICULTY_AGENT, ['agent', 'secret_agent', '00_agent', '007']],
        [C.DIFFICULTY_00, ['00_agent', '007']],
    ])("lists an objective from its lowest difficulty (%i) under the watch's line", (minDifficulty, difficulties) => {
        expect(objectiveMeta(DAM, { menu: 2, minDifficulty }, 'water every plant in the\n    greenhouse\n')).toEqual({
            id: 'objective_33_2',
            label: 'Water every plant in the greenhouse',
            difficulties,
        });
    });

    it('refuses an objective with no text', () => {
        expect(() => objectiveMeta(DAM, { menu: 0, minDifficulty: 0 }, ' \n')).toThrow(/no text/);
    });
});

const PLAYING: GeRaw = {
    stageNum: DAM,
    menu: C.MENU_RUN_STAGE,
    gameMode: C.GAMEMODE_SOLO,
    selectedStage: DAM,
    difficulty: C.DIFFICULTY_SECRET,
    cameraMode: C.CAMERAMODE_FP,
    demo: false,
    completed: undefined,
    times: undefined,
    bond: { dead: false, health: 1, armour: 0, watch: C.WATCH_ANIMATION_0x0, weapon: C.ITEM_WPPK, ammo: undefined, position: { x: 0, y: 0, z: 0, headingDeg: 0 } },
    objectives: [{ status: C.OBJECTIVESTATUS_COMPLETE, difficulty: C.DIFFICULTY_AGENT }],
    chrs: [],
    criteria: [{ index: 6, kind: 'flag', flag: 1 }],
};

describe('GoldenEye 007 objectives for the AI', () => {
    it.each([
        [[C.OBJECTIVESTATUS_COMPLETE, C.OBJECTIVESTATUS_INCOMPLETE, C.OBJECTIVESTATUS_FAILED], 'objectives: 1 left, 1 failed of 3'],
        [[C.OBJECTIVESTATUS_INCOMPLETE, C.OBJECTIVESTATUS_INCOMPLETE], 'objectives: 2 left of 2'],
        [[C.OBJECTIVESTATUS_FAILED], 'objectives: 0 left, 1 failed of 1'],
        [[C.OBJECTIVESTATUS_INCOMPLETE, 7], 'objectives: 1 left of 2 (1 not tracked)'],
        [[C.OBJECTIVESTATUS_COMPLETE, 7], 'objectives: 0 left of 2 (1 not tracked)'],
    ])('counts the open objectives (%j)', (statuses, line) => {
        const raw: GeRaw = { ...PLAYING, difficulty: C.DIFFICULTY_007, objectives: statuses.map(status => ({ status, difficulty: 0 })) };
        expect(gePack.describeState?.(geState(raw, 0))).toContain(line);
    });

    it('says nothing of objectives when all are complete', () => {
        const lines = gePack.describeState?.(geState(PLAYING, 0)) ?? [];
        expect(lines.some(l => l.startsWith('objectives'))).toBe(false);
    });
});

describe('GoldenEye 007 objective pins off a solo stage', () => {
    it('reads both kinds of pin done in play', () => {
        const state = geState(PLAYING, 0);
        expect(evaluate(objectiveDone(DAM, 0), state)).toBe('met');
        expect(evaluate(criterionDone(DAM, 6), state)).toBe('met');
    });

    it.each([
        ['the menus', { ...PLAYING, stageNum: C.LEVELID_TITLE, menu: C.MENU_MISSION_SELECT }],
        ['the debrief', { ...PLAYING, menu: C.MENU_MISSION_COMPLETE }],
        ['a stage loading', { ...PLAYING, bond: undefined }],
        ['the attract demo', { ...PLAYING, demo: true }],
        ['multiplayer', { ...PLAYING, gameMode: C.GAMEMODE_MULTI }],
    ])('reads them unknown in %s', (_, raw) => {
        const state = geState(raw, 0);
        expect(evaluate(objectiveDone(DAM, 0), state)).toBe('unknown');
        expect(evaluate(criterionDone(DAM, 6), state)).toBe('unknown');
    });
});

describe('GoldenEye 007 objective criteria in RAM', () => {
    const BOND_PROP = 0x80210000;
    const base = 0x80300000;
    const TARGET_PROP = 0x80310000;

    /* Bond in Dam at Secret Agent, the setup's propdefs at `base`: an alarm, two tags with its id
     * (the first naming no object), then a destroy, a photo, a room, a deposit and a collect
     * criterion */
    const RECORDS: number[] = [
        C.PROPDEF_ALARM,
        C.PROPDEF_TAG,
        C.PROPDEF_TAG,
        C.PROPDEF_OBJECTIVE_START,
        C.PROPDEF_OBJECTIVE_DESTROY_OBJECT,
        C.PROPDEF_OBJECTIVE_PHOTOGRAPH,
        C.PROPDEF_OBJECTIVE_ENTER_ROOM,
        C.PROPDEF_OBJECTIVE_DEPOSIT_OBJECT_IN_ROOM,
        C.PROPDEF_OBJECTIVE_COLLECT_OBJECT,
        C.PROPDEF_OBJECTIVE_END,
        C.PROPDEF_END,
    ];
    const at: number[] = [];
    RECORDS.reduce((off, type) => {
        at.push(base + off);
        return off + (PROPDEF_WORDS[type] ?? 0) * 4;
    }, 0);
    const [alarm = 0, staleTag = 0, tagAt = 0, , destroyAt = 0, photo = 0, room = 0, deposit = 0] = at;

    const inDam = () => {
        const c = console64('NGEE.0');
        const player = 0x80200000;
        c.write(S.g_StageNum, 4, DAM);
        c.write(S.current_menu, 4, C.MENU_RUN_STAGE);
        c.write(S.gamemode, 4, C.GAMEMODE_SOLO);
        c.write(S.selected_folder_num, 4, -1);
        c.write(S.g_SelectedDifficulty, 4, C.DIFFICULTY_SECRET);
        c.write(S.g_CameraMode, 4, C.CAMERAMODE_FP);
        c.write(S.g_CurrentPlayer, 4, player);
        c.write(player + O['struct player.prop'], 4, BOND_PROP);
        c.write(player + O['struct player.hands[0].weaponnum'], 4, C.ITEM_SKORPION);
        c.write(S.gitem_structs + C.ITEM_SKORPION * SIZES.GunModelFileRecord + O['GunModelFileRecord.item_weapon_stats'], 4, 0x80220000);
        RECORDS.forEach((type, i) => c.write((at[i] ?? 0) + O['PropDefHeaderRecord.type'], 1, type));
        c.write(S.g_CurrentSetup + O['stagesetup.propDefs'], 4, base);
        /* the alarm, set up and tagged 5; the destroy criterion names tag 5 */
        c.write(alarm + OBJECT.prop, 4, TARGET_PROP);
        c.write(alarm + OBJECT.model, 4, 0x80400000);
        c.write(alarm + OBJECT.runtimeBitflags, 4, RUNTIMEBITFLAG_TAGGED);
        c.writeFloat(alarm + OBJECT.maxdamage, 100);
        /* objFindByTagId walks a list the setup prepends each tag to: the last one wins */
        c.write(staleTag + TAG.id, 2, 5);
        c.write(tagAt + TAG.id, 2, 5);
        c.write(tagAt + TAG.taggedObject, 4, alarm);
        c.write(destroyAt + CRITERION_TAG, 4, 5);
        return c;
    };
    const targetsOf = (flags: Record<string, unknown> | undefined) =>
        Object.fromEntries(Object.entries(flags ?? {}).filter(([f]) => f.startsWith('target_')));
    const NONE_MET = { target_33_4: false, target_33_5: false, target_33_6: false, target_33_7: false };

    it('reads each criterion with a record of its own, and none for a collect', () => {
        const c = inDam();
        const session = geSource.createSession(c.memory);
        expect(targetsOf(session?.poll()?.flags)).toEqual(NONE_MET);
        c.write(photo + (CRITERION_FLAG[C.PROPDEF_OBJECTIVE_PHOTOGRAPH] ?? 0), 4, 1);
        c.write(room + (CRITERION_FLAG[C.PROPDEF_OBJECTIVE_ENTER_ROOM] ?? 0), 4, 1);
        c.write(deposit + (CRITERION_FLAG[C.PROPDEF_OBJECTIVE_DEPOSIT_OBJECT_IN_ROOM] ?? 0), 4, 1);
        expect(targetsOf(session?.poll()?.flags)).toEqual({ ...NONE_MET, target_33_5: true, target_33_6: true, target_33_7: true });
    });

    it.each([
        ['destroyed', (c: ReturnType<typeof console64>) => c.write(alarm + OBJECT.state, 1, C.PROPSTATE_DESTROYED)],
        ['freed', (c: ReturnType<typeof console64>) => c.write(alarm + OBJECT.prop, 4, 0)],
        ['no longer tagged', (c: ReturnType<typeof console64>) => c.write(alarm + OBJECT.runtimeBitflags, 4, 0)],
        ['gone from its tag', (c: ReturnType<typeof console64>) => c.write(tagAt + TAG.taggedObject, 4, 0)],
    ])('reads a destroy target done once %s', (_, change) => {
        const c = inDam();
        const session = geSource.createSession(c.memory);
        expect(targetsOf(session?.poll()?.flags)).toMatchObject({ target_33_4: false });
        change(c);
        expect(targetsOf(session?.poll()?.flags)).toMatchObject({ target_33_4: true });
    });

    it('reads a destroy target whose tag the setup lacks as done, as objFindByTagId finds nothing', () => {
        const c = inDam();
        c.write(destroyAt + CRITERION_TAG, 4, 6);
        expect(targetsOf(geSource.createSession(c.memory)?.poll()?.flags)).toMatchObject({ target_33_4: true });
    });

    /* the console with one read refused: the one at `address` (of `bytes`, when given: the
     * alarm's record also starts the propdef list, which the visit reads in chunks) */
    const refusing = (memory: GameMemory, [address, bytes]: [number, number?]): GameMemory => ({
        ...memory,
        read: (where, n) => (where === BigInt(address) && (bytes === undefined || n === bytes) ? null : memory.read(where, n)),
    });

    it.each([
        ["a tag's id, as the visit walks the criteria", (): [number] => [tagAt + TAG.id]],
        ["a destroy criterion's tag", (): [number] => [destroyAt + CRITERION_TAG]],
        ["the tag's object pointer", (): [number] => [tagAt + TAG.taggedObject]],
        /* readTarget's read: ObjectRecord up to maxdamage */
        ['the tagged object', (): [number, number] => [alarm, OBJECT.maxdamage + 4]],
        ["a criterion's flag", (): [number] => [photo + (CRITERION_FLAG[C.PROPDEF_OBJECTIVE_PHOTOGRAPH] ?? 0)]],
    ])('refuses the poll when it fails to read %s', (_, read) => {
        const c = inDam();
        expect(geSource.createSession(c.memory)?.poll()).not.toBeNull();
        expect(geSource.createSession(refusing(c.memory, read()))?.poll()).toBeNull();
    });

    it('reports a slot no objective was filed under as untracked, under no id', () => {
        const c = inDam();
        const entry = 0x80500000;
        c.write(S.objective_count, 4, 1);
        c.write(S.objective_ptrs + 4, 4, entry);
        c.write(S.objectiveStatuses + 4, 4, C.OBJECTIVESTATUS_INCOMPLETE);
        const state = geSource.createSession(c.memory)?.poll();
        expect(state?.objectives).toEqual({ objective_33_1: 'incomplete' });
        expect(state?.counters?.[UNTRACKED_COUNTER]).toBe(1);
        expect(gePack.describeState?.(state ?? geState(PLAYING, 0))).toContain('objectives: 1 left of 2 (1 not tracked)');
    });

    it("refuses the poll for a tagged object's pointer outside RAM", () => {
        const c = inDam();
        c.write(tagAt + TAG.taggedObject, 4, 0xa0310000);
        expect(geSource.createSession(c.memory)?.poll()).toBeNull();
    });
});

/*
 * Against the player's own ROM, when given (GE_ROM=<US .z64>): every objective pin's done state is
 * its objective's own condition or a criterion with a record inside that objective, every
 * objective is listed on its stage with the watch's line, and the census below holds.
 */
const ROM_PATH = process.env.GE_ROM;

describe.runIf(ROM_PATH)('the objective pins of a GoldenEye 007 US ROM', () => {
    it("gives every objective pin its objective's condition or its own criterion's", () => {
        const bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        const file = { name: 'ge.z64', size: bytes.length, read: (o: number, l: number) => bytes.subarray(o, o + l) };
        const rom = readRom(file);
        const data = readGeData(rom);
        const files = geFiles(data);
        const ex = geExtractor();
        const census: Record<string, number> = {};
        const count = (key: string) => (census[key] = (census[key] ?? 0) + 1);
        const targetFlags: string[] = [];
        for (const stage of STAGES) {
            const level = levelFiles(data, stage.level);
            const span = files.get(level.setup);
            if (!span) throw new Error(`${stage.id}: no setup file`);
            const setup = unpackRz(rom.bytes.subarray(span.start, span.end), level.setup);
            const view = new DataView(setup.buffer, setup.byteOffset, setup.byteLength);
            const listAt = view.getUint32(O['stagesetup.propDefs']);
            const slots = walkPropDefs(off => view.getUint8(listAt + off + O['PropDefHeaderRecord.type'])) ?? [];
            /* each criterion's objective: the START before it */
            const menuOf = new Map<number, number>();
            let menu: number | undefined;
            for (const slot of slots) {
                if (slot.type === C.PROPDEF_OBJECTIVE_START) menu = view.getInt32(listAt + slot.at + O['struct objective_entry.menu']);
                else if (slot.type === C.PROPDEF_OBJECTIVE_END) menu = undefined;
                else if (menu !== undefined) menuOf.set(slot.index, menu);
            }
            const location = ex.buildAsset(stage.id, [file]).find(o => o.kind === 'location');
            if (location?.kind !== 'location') throw new Error(`${stage.id}: no location`);
            const objectives = location.location.objectives ?? [];
            expect(objectives.map(o => o.id)).toEqual(objectives.map((_, i) => objectiveId(stage.level, i)));
            for (const o of objectives) {
                expect(o.label, o.id).toMatch(/^[A-Z][^\n]*[^ ]$/);
                expect(o.difficulties?.length, o.id).toBeGreaterThan(0);
            }
            const pins = (location.location.map?.layers ?? []).flatMap(l => l.landmarks);
            for (const pin of pins.filter(p => p.kind === 'exit')) expect(pin.collectedBy, `${stage.id} ${pin.id}`).toBeUndefined();
            const targets = pins.filter(p => p.kind === 'objective');
            for (const pin of targets) {
                const where = `${stage.id} ${pin.id}`;
                const objective = objectives.find(o => o.id === pin.requiresObjective);
                if (!objective) throw new Error(`${where}: no objective ${pin.requiresObjective}`);
                const menuIndex = objectives.indexOf(objective);
                const flag = pin.collectedBy && 'flag' in pin.collectedBy ? pin.collectedBy.flag : '';
                const [, lv, index] = /^target_(\d+)_(\d+)$/.exec(flag) ?? [];
                const criteria = slots.filter(s => menuOf.get(s.index) === menuIndex && CRITERIA_TO_COMPLETE.has(s.type)).length;
                const pinsOfObjective = targets.filter(p => p.requiresObjective === pin.requiresObjective).length;
                const whole = criteria === 1 && pinsOfObjective === 1;
                if (index === undefined) {
                    expect(pin.collectedBy, where).toBe(objectiveDone(stage.level, menuIndex));
                    expect(pin.context !== undefined, where).toBe(!whole);
                    count(whole ? 'objective, whole' : 'objective, shared');
                    continue;
                }
                expect(whole, where).toBe(false);
                targetFlags.push(flag);
                expect(Number(lv), where).toBe(stage.level);
                const slot = slots[Number(index)];
                expect(slot && CRITERIA_WITH_RECORD.has(slot.type), where).toBe(true);
                expect(menuOf.get(Number(index)), where).toBe(menuIndex);
                expect(pin.context, where).toBeUndefined();
                count(`criterion ${slot?.type}`);
            }
        }
        /* two pins on one criterion's record would be one target drawn twice */
        expect(new Set(targetFlags).size).toBe(targetFlags.length);
        expect(census).toEqual({
            [`criterion ${C.PROPDEF_OBJECTIVE_DESTROY_OBJECT}`]: 89,
            [`criterion ${C.PROPDEF_OBJECTIVE_DEPOSIT_OBJECT_IN_ROOM}`]: 4,
            'objective, whole': 26,
            'objective, shared': 17,
        });
    });
});
