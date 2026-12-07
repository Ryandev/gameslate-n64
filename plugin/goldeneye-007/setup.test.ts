import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import { CRITERION_TAG, criterionDone, objectiveDone, TAG } from './objectives.js';
import { OBJECT, PROPDEF_WORDS } from './pickups.js';
import { parseSetupObjectives, parseSetupPins } from './setup.js';

/* a stage setup file made by hand: one pad, then the propdefs given, then PROPDEF_END */
const WEAPON_NUM = 0x80;
const OBJ_PAD = 0x06;

interface SetupRecord {
    type: number;
    flags?: number;
    flags2?: number;
    weapon?: number;
    /** other fields: [offset, bytes, value], written last */
    fields?: Array<[number, 1 | 2 | 4, number]>;
}

function setupFile(records: readonly SetupRecord[]): Uint8Array {
    const padsAt = SIZES.stagesetup;
    const plinkAt = padsAt + 2 * SIZES.PadRecord;
    const propDefsAt = plinkAt + 8;
    const size = propDefsAt + records.reduce((n, r) => n + (PROPDEF_WORDS[r.type] ?? 0) * 4, 0) + 4;
    const bytes = new Uint8Array(size);
    const v = new DataView(bytes.buffer);
    v.setUint32(O['stagesetup.pads'], padsAt);
    v.setUint32(O['stagesetup.propDefs'], propDefsAt);
    v.setFloat32(padsAt + O['PadRecord.pos'], 100);
    v.setFloat32(padsAt + O['PadRecord.pos'] + 8, -50);
    v.setUint32(padsAt + O['PadRecord.plink'], plinkAt);
    bytes.set([0x70, 0x31, 0x61], plinkAt);
    let at = propDefsAt;
    for (const r of records) {
        v.setUint8(at + O['PropDefHeaderRecord.type'], r.type);
        /* an object's fields; an objective's records are smaller */
        if ((PROPDEF_WORDS[r.type] ?? 0) * 4 >= OBJECT.flags2 + 4) {
            v.setInt16(at + OBJ_PAD, 0);
            v.setUint32(at + OBJECT.flags, r.flags ?? 0);
            v.setUint32(at + OBJECT.flags2, r.flags2 ?? 0);
        }
        if (r.weapon !== undefined) v.setInt8(at + WEAPON_NUM, r.weapon);
        for (const [offset, size, value] of r.fields ?? []) {
            if (size === 1) v.setInt8(at + offset, value);
            else if (size === 2) v.setInt16(at + offset, value);
            else v.setInt32(at + offset, value);
        }
        at += (PROPDEF_WORDS[r.type] ?? 0) * 4;
    }
    v.setUint8(at + O['PropDefHeaderRecord.type'], C.PROPDEF_END);
    return bytes;
}

describe('GoldenEye 007 setup pickups', () => {
    it('pins armour, keys and weapons, each collected by its own propdef', () => {
        const pins = parseSetupPins(
            setupFile([
                { type: C.PROPDEF_ARMOUR, flags2: C.PROPFLAG2_DONT_LOAD_AGENT },
                { type: C.PROPDEF_PROP },
                { type: C.PROPDEF_KEY },
                { type: C.PROPDEF_COLLECTABLE, weapon: C.ITEM_AK47 },
            ]),
            1,
            [],
            C.LEVELID_DAM,
        );
        expect(pins.map(p => ({ label: p.label, collectedBy: p.collectedBy, hidden: p.hiddenDifficulties }))).toEqual([
            { label: 'Body Armour', collectedBy: { flag: 'taken_33_0' }, hidden: ['agent'] },
            { label: 'Key', collectedBy: { flag: 'taken_33_2' }, hidden: undefined },
            { label: 'KF7 Soviet', collectedBy: { flag: 'taken_33_3' }, hidden: undefined },
        ]);
        expect(pins[0]?.pos).toEqual([100, 0, -50]);
    });

    it("pins nothing Bond can't take: a guard's gun, an uncollectable grenade", () => {
        const pins = parseSetupPins(
            setupFile([
                { type: C.PROPDEF_COLLECTABLE, weapon: C.ITEM_AK47, flags: C.PROPFLAG_ASSIGNEDTOCHR },
                /* the stages' scripted explosions */
                { type: C.PROPDEF_COLLECTABLE, weapon: C.ITEM_GRENADE, flags: C.PROPFLAG_UNCOLLECTABLE },
                { type: C.PROPDEF_ARMOUR, flags: C.PROPFLAG_UNCOLLECTABLE },
            ]),
            1,
            [],
            C.LEVELID_DAM,
        );
        expect(pins).toEqual([]);
    });
});

/* records for a stage's objectives: a tag naming the object `back` records before it, an
 * objective's start and end, a criterion naming a tag */
const TAG_OFFSET = 0x06;
const tag = (id: number, back: number): SetupRecord => ({
    type: C.PROPDEF_TAG,
    fields: [
        [TAG.id, 2, id],
        [TAG_OFFSET, 2, -back],
    ],
});
const start = (menu: number, difficulty: number, text: number): SetupRecord => ({
    type: C.PROPDEF_OBJECTIVE_START,
    fields: [
        [O['struct objective_entry.menu'], 4, menu],
        [O['struct objective_entry.text'], 2, text],
        [O['struct objective_entry.difficulty'], 1, difficulty],
    ],
});
const end: SetupRecord = { type: C.PROPDEF_OBJECTIVE_END };
const naming = (type: number, tagId: number): SetupRecord => ({ type, fields: [[CRITERION_TAG, 4, tagId]] });
const room = (type: number, pad: number): SetupRecord => ({
    type,
    fields: [[type === C.PROPDEF_OBJECTIVE_ENTER_ROOM ? O['struct criteria_roomentered.pad'] : O['struct criteria_deposit.padid'], 4, pad]],
});

/* two alarms to destroy (objective 0), two keys to collect (1), a room to reach (2), two drop-offs (3) */
const OBJECTIVES_SETUP = setupFile([
    { type: C.PROPDEF_ALARM },
    { type: C.PROPDEF_ALARM },
    { type: C.PROPDEF_KEY },
    { type: C.PROPDEF_KEY },
    tag(1, 4),
    tag(2, 4),
    tag(3, 4),
    tag(4, 4),
    start(0, C.DIFFICULTY_AGENT, 0x2c10),
    naming(C.PROPDEF_OBJECTIVE_DESTROY_OBJECT, 1),
    naming(C.PROPDEF_OBJECTIVE_DESTROY_OBJECT, 2),
    end,
    start(1, C.DIFFICULTY_SECRET, 0x2c11),
    naming(C.PROPDEF_OBJECTIVE_COLLECT_OBJECT, 3),
    naming(C.PROPDEF_OBJECTIVE_COLLECT_OBJECT, 4),
    end,
    start(2, C.DIFFICULTY_AGENT, 0x2c12),
    room(C.PROPDEF_OBJECTIVE_ENTER_ROOM, 0),
    end,
    start(3, C.DIFFICULTY_00, 0x2c13),
    room(C.PROPDEF_OBJECTIVE_DEPOSIT_OBJECT_IN_ROOM, 0),
    room(C.PROPDEF_OBJECTIVE_DEPOSIT_OBJECT_IN_ROOM, 0),
    end,
]);

describe('GoldenEye 007 setup objectives', () => {
    const pins = parseSetupPins(OBJECTIVES_SETUP, 1, [], C.LEVELID_DAM).filter(p => p.kind === 'objective');

    it('lists each objective with its menu, lowest difficulty and text', () => {
        expect(parseSetupObjectives(OBJECTIVES_SETUP)).toEqual([
            { menu: 0, minDifficulty: C.DIFFICULTY_AGENT, text: 0x2c10 },
            { menu: 1, minDifficulty: C.DIFFICULTY_SECRET, text: 0x2c11 },
            { menu: 2, minDifficulty: C.DIFFICULTY_AGENT, text: 0x2c12 },
            { menu: 3, minDifficulty: C.DIFFICULTY_00, text: 0x2c13 },
        ]);
    });

    it("gives an objective's only pin the objective's own condition", () => {
        const zone = pins.find(p => p.label === 'Objective Zone');
        expect(zone?.collectedBy).toBe(objectiveDone(C.LEVELID_DAM, 2));
        expect(zone?.requiresObjective).toBe('objective_33_2');
        expect(zone?.context).toBeUndefined();
    });

    it('gives each of several targets its own criterion where the game keeps one: a destroyed object, a drop-off made', () => {
        expect(pins.filter(p => p.label === 'Destroy: Alarm').map(p => [p.collectedBy, p.requiresObjective, p.context])).toEqual([
            [criterionDone(C.LEVELID_DAM, 9), 'objective_33_0', undefined],
            [criterionDone(C.LEVELID_DAM, 10), 'objective_33_0', undefined],
        ]);
        expect(pins.filter(p => p.label === 'Drop-off Zone').map(p => [p.collectedBy, p.requiresObjective, p.hiddenDifficulties])).toEqual([
            [criterionDone(C.LEVELID_DAM, 20), 'objective_33_3', ['agent', 'secret_agent']],
            [criterionDone(C.LEVELID_DAM, 21), 'objective_33_3', ['agent', 'secret_agent']],
        ]);
    });

    it("gives each of several targets the objective's condition where the game keeps none per target, and says so", () => {
        const keys = pins.filter(p => p.label === 'Collect: Key / Item');
        expect(keys).toHaveLength(2);
        for (const key of keys) {
            expect(key.collectedBy).toBe(objectiveDone(C.LEVELID_DAM, 1));
            expect(key.context).toMatch(/whole objective/);
            expect(key.hiddenDifficulties).toEqual(['agent']);
        }
    });

    it('leaves a room objective at the way out as the exit, with no done state', () => {
        const file = setupFile([start(0, C.DIFFICULTY_AGENT, 0x2c10), room(C.PROPDEF_OBJECTIVE_ENTER_ROOM, 0), end]);
        /* a background AI list (id 0x1000) that waits for Bond at pad 0 (0x55), then ends the level (0xd2) */
        const aiAt = file.length;
        const listAt = aiAt + 16;
        const withAi = new Uint8Array(listAt + 8);
        withAi.set(file);
        const v = new DataView(withAi.buffer);
        v.setUint32(O['stagesetup.ailists'], aiAt);
        v.setUint32(aiAt + O['AIListRecord.ailist'], listAt);
        v.setInt32(aiAt + O['AIListRecord.ID'], 0x1000);
        withAi.set([0x55, 0, 0, 0, 0xd2, 0x04], listAt);
        const pins = parseSetupPins(withAi, 1, [], C.LEVELID_DAM);
        expect(pins.map(p => [p.label, p.kind, p.collectedBy, p.requiresObjective])).toEqual([['Mission Exit', 'exit', undefined, undefined]]);
    });
});
