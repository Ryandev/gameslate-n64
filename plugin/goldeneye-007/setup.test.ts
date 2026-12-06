import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import { OBJECT, PROPDEF_WORDS } from './pickups.js';
import { parseSetupPins } from './setup.js';

/* a stage setup file made by hand: one pad, then the propdefs given, then PROPDEF_END */
const WEAPON_NUM = 0x80;
const OBJ_PAD = 0x06;

interface SetupRecord {
    type: number;
    flags?: number;
    flags2?: number;
    weapon?: number;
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
        v.setInt16(at + OBJ_PAD, 0);
        v.setUint32(at + OBJECT.flags, r.flags ?? 0);
        v.setUint32(at + OBJECT.flags2, r.flags2 ?? 0);
        if (r.weapon !== undefined) v.setInt8(at + WEAPON_NUM, r.weapon);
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
