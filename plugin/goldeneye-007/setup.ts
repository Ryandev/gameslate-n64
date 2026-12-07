import type { Condition } from '@gameslate/sdk';
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import { scanSetupAiLists } from './ai.js';
import { DIFFICULTIES, HELD_ITEMS } from './data.js';
import {
    CRITERIA_TO_COMPLETE,
    CRITERIA_WITH_RECORD,
    CRITERION_TAG,
    criterionDone,
    objectiveDone,
    objectiveId,
    TAG,
} from './objectives.js';
import { OBJECT, pickupCollectedBy, PICKUP_TYPES, setUpAt, walkPropDefs } from './pickups.js';
import { levelFiles, unpackRz, type GeData, type StanTile, type Vec3 } from './stan.js';
import type { Rom } from '../rom.js';

/*
 * GoldenEye 007 stage setup (`Usetup*Z`) parser (`prop.c`, `bondview_r.c`, `objective_status.c`,
 * `loadobjectmodel.c`). Every internal pointer in `stagesetup` is a 0-based byte offset in the
 * inflated setup file; pad coordinates are scaled by `1 / levelscale` (`get_room_data_float2`),
 * and each pad's `plink` string resolves to its `StandTile.room` via `stanPackId` (`stan.c`) with
 * point-in-triangle fallback (`init_pathtable_something`).
 *
 * The propdef list is walked by `walkPropDefs` (pickups.ts); `TagObjectRecord`, `WeaponObjRecord` (`lb 0x80`),
 * `MonitorObjRecord.OwnerOffset` (`lw 0xf4`), and `objective->ObjRefID` (`lw 0x4`) offsets are
 * verified in compiled `prop.o` and `objective_status.o`.
 */

const BOUND_PAD_BASE = 10000;
const INTRO_CREDITS_BYTES = 8;
const OBJ_PAD = 0x06;
const WEAPON_NUM = 0x80;
const MONITOR_OWNER_OFFSET = 0xf4;
const GUARD_CHRNUM = 0x04;
const GUARD_PAD = 0x06;
const TAG_OFFSET = 0x06;

export type GeDifficultyId = (typeof DIFFICULTIES)[number]['id'];

export interface GeSetupPin {
    id: string;
    label: string;
    kind: 'entry' | 'exit' | 'objective' | 'poi';
    tint?: 'blue' | 'yellow' | 'green' | 'orange';
    spoilerFree?: boolean;
    pos: Vec3;
    room?: number;
    hiddenDifficulties?: readonly GeDifficultyId[];
    /** a pickup's: taken, by the reader's flag for its propdef (pickups.ts); an objective
     * target's: done, by its objective or its own criterion (objectives.ts) */
    collectedBy?: Condition;
    /** an objective target's objective (objectiveId) */
    requiresObjective?: string;
    /** what the card says about the pin's done state */
    context?: string;
}

interface ParsedPad {
    pos: Vec3;
    room?: number;
}

interface PropDefSlot {
    at: number;
    type: number;
}

const ITEM_NAMES = new Map(HELD_ITEMS.map(item => [item.value, item.name]));

/** Ports `stanPackId` (`stan.c:2938`): packs `"p123a"` / `"p123a2"` into a 24-bit `StandTile` id. */
export function stanPackId(name: string): number | null {
    const m = /^([pq])(\d+)([a-z])([0-7])?$/.exec(name);
    if (!m) return null;
    const letter = (m[1]?.charCodeAt(0) ?? 0) - 0x70;
    const num = Number(m[2]);
    const file = (m[3]?.charCodeAt(0) ?? 0) - 0x61;
    const sub = m[4] ? Number(m[4]) : 0;
    if (num > 32767) return null;
    const hi = ((letter << 15) | num) & 0xffff;
    const lo = ((file << 3) | sub) & 0xff;
    return (hi << 8) | lo;
}

function pointInTile(x: number, z: number, tile: StanTile): boolean {
    const [first, ...rest] = tile.points;
    if (!first) return false;
    const side = (p: Vec3, q: Vec3) => (x - q[0]) * (p[2] - q[2]) - (p[0] - q[0]) * (z - q[2]);
    for (let i = 0; i + 1 < rest.length; i++) {
        const b = rest[i];
        const c = rest[i + 1];
        if (!b || !c) continue;
        const d1 = side(first, b);
        const d2 = side(b, c);
        const d3 = side(c, first);
        if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) return true;
    }
    return false;
}

function resolveRoom(
    plink: string,
    pos: Vec3,
    roomByStanId: ReadonlyMap<number, number>,
    tiles: readonly StanTile[],
): number | undefined {
    const packed = stanPackId(plink);
    const direct = packed !== null ? roomByStanId.get(packed) : undefined;
    if (direct !== undefined) return direct;
    let bestRoom: number | undefined;
    let bestDy = Infinity;
    for (const tile of tiles) {
        if (!pointInTile(pos[0], pos[2], tile)) continue;
        const avgY = tile.points.reduce((s, p) => s + p[1], 0) / Math.max(1, tile.points.length);
        const dy = Math.abs(pos[1] - avgY);
        if (dy < bestDy) {
            bestDy = dy;
            bestRoom = tile.room;
        }
    }
    return bestRoom;
}

function readCString(bytes: Uint8Array, at: number): string {
    let out = '';
    for (let i = at; i >= 0 && i < bytes.length && bytes[i] !== 0; i++) {
        out += String.fromCharCode(bytes[i] ?? 0);
    }
    return out;
}

/** `sub_GAME_7F001BD4` (`prop.c:80`): centre of a `BoundPadRecord` in world units. */
function boundPadCentre(view: DataView, at: number, inv: number): Vec3 {
    const vec = (off: number, s: number): Vec3 => [
        view.getFloat32(at + off) * s,
        view.getFloat32(at + off + 4) * s,
        view.getFloat32(at + off + 8) * s,
    ];
    const p = vec(O['PadRecord.pos'], inv);
    const u = vec(O['PadRecord.up'], 1);
    const l = vec(O['PadRecord.look'], 1);
    let nx = u[1] * l[2] - u[2] * l[1];
    let ny = u[2] * l[0] - u[0] * l[2];
    let nz = u[0] * l[1] - u[1] * l[0];
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-6) {
        nx /= len;
        ny /= len;
        nz /= len;
    }
    const bb = at + O['BoundPadRecord.bbox'];
    const xm = (view.getFloat32(bb) + view.getFloat32(bb + 4)) * inv * 0.5;
    const ym = (view.getFloat32(bb + 8) + view.getFloat32(bb + 12)) * inv * 0.5;
    const zm = (view.getFloat32(bb + 16) + view.getFloat32(bb + 20)) * inv * 0.5;
    return [
        p[0] + xm * nx + ym * u[0] + zm * l[0],
        p[1] + xm * ny + ym * u[1] + zm * l[1],
        p[2] + xm * nz + ym * u[2] + zm * l[2],
    ];
}

function readPads(
    bytes: Uint8Array,
    view: DataView,
    scale: number,
    tiles: readonly StanTile[],
): { pads: ParsedPad[]; boundPads: ParsedPad[] } {
    const inv = Math.fround(1 / scale);
    const roomByStanId = new Map<number, number>();
    for (const t of tiles) {
        if (t.stanId !== undefined) roomByStanId.set(t.stanId, t.room);
    }
    const pads: ParsedPad[] = [];
    const padsAt = view.getUint32(O['stagesetup.pads']);
    if (padsAt > 0 && padsAt < bytes.length) {
        for (let at = padsAt; at + SIZES.PadRecord <= bytes.length; at += SIZES.PadRecord) {
            const plinkOff = view.getUint32(at + O['PadRecord.plink']);
            if (plinkOff === 0) break;
            const pos: Vec3 = [
                view.getFloat32(at + O['PadRecord.pos']) * inv,
                view.getFloat32(at + O['PadRecord.pos'] + 4) * inv,
                view.getFloat32(at + O['PadRecord.pos'] + 8) * inv,
            ];
            pads.push({ pos, room: resolveRoom(readCString(bytes, plinkOff), pos, roomByStanId, tiles) });
        }
    }
    const boundPads: ParsedPad[] = [];
    const boundAt = view.getUint32(O['stagesetup.boundpads']);
    if (boundAt > 0 && boundAt < bytes.length) {
        for (let at = boundAt; at + SIZES.BoundPadRecord <= bytes.length; at += SIZES.BoundPadRecord) {
            const plinkOff = view.getUint32(at + O['PadRecord.plink']);
            if (plinkOff === 0) break;
            const pos = boundPadCentre(view, at, inv);
            boundPads.push({ pos, room: resolveRoom(readCString(bytes, plinkOff), pos, roomByStanId, tiles) });
        }
    }
    return { pads, boundPads };
}

const INTRO_SIZES: Readonly<Record<number, number>> = {
    [C.INTROTYPE_SPAWN]: SIZES.SetupIntroSpawn,
    [C.INTROTYPE_ITEM]: SIZES['struct SetupIntroItem'],
    [C.INTROTYPE_AMMO]: SIZES['struct SetupIntroAmmo'],
    [C.INTROTYPE_SWIRL]: SIZES['struct SetupIntroSwirl'],
    [C.INTROTYPE_ANIM]: SIZES['struct SetupIntroAnim'],
    [C.INTROTYPE_CUFF]: SIZES['struct SetupIntroCuff'],
    [C.INTROTYPE_CAMERA]: SIZES.SetupIntroCamera,
    [C.INTROTYPE_WATCH]: SIZES['struct SetupIntroWatch'],
    [C.INTROTYPE_CREDITS]: INTRO_CREDITS_BYTES,
};

function readSpawnPadIndex(view: DataView, bytesLen: number): number | null {
    let at = view.getUint32(O['stagesetup.intro']);
    if (at === 0 || at >= bytesLen) return null;
    while (at + 4 <= bytesLen) {
        const type = view.getInt32(at);
        if (type === C.INTROTYPE_END) break;
        if (type === C.INTROTYPE_SPAWN && at + SIZES.SetupIntroSpawn <= bytesLen) {
            if (view.getInt32(at + O['SetupIntroSpawn.is_demo_playback']) === 0) {
                return view.getInt32(at + O['SetupIntroSpawn.index']);
            }
        }
        at += INTRO_SIZES[type] ?? SIZES.SetupIntroEmpty;
    }
    return null;
}

/* `prop.c:1501`: `flags = 1 << (lvlGetSelectedDifficulty() + 4)` skips objects per solo difficulty */
const hiddenFromFlags2 = (flags2: number): GeDifficultyId[] =>
    DIFFICULTIES.filter(d => !setUpAt(flags2, d.value)).map(d => d.id);

const hiddenBelowDifficulty = (minDifficulty: number): GeDifficultyId[] =>
    DIFFICULTIES.filter(d => d.value < minDifficulty).map(d => d.id);

const lookupPad = (padId: number, pads: readonly ParsedPad[], boundPads: readonly ParsedPad[]): ParsedPad | undefined =>
    padId >= BOUND_PAD_BASE ? boundPads[padId - BOUND_PAD_BASE] : padId >= 0 ? pads[padId] : undefined;

function resolveObjectPad(
    view: DataView,
    slots: readonly PropDefSlot[],
    slotIdx: number,
    guardPadByChr: ReadonlyMap<number, number>,
    pads: readonly ParsedPad[],
    boundPads: readonly ParsedPad[],
    allowGuardHeld: boolean,
): ParsedPad | undefined {
    let curIdx = slotIdx;
    for (let depth = 0; depth < 5; depth++) {
        const slot = slots[curIdx];
        if (!slot) return undefined;
        const padField = view.getInt16(slot.at + OBJ_PAD);
        const flags = view.getUint32(slot.at + OBJECT.flags);
        if ((flags & C.PROPFLAG_ASSIGNEDTOCHR) !== 0) {
            if (!allowGuardHeld) return undefined;
            const guardPad = guardPadByChr.get(padField);
            return guardPad !== undefined ? lookupPad(guardPad, pads, boundPads) : undefined;
        }
        if ((flags & C.PROPFLAG_INSIDEANOTHEROBJ) !== 0) {
            curIdx += padField;
            continue;
        }
        /* `setupSingleMonitor` (`prop.c:783`): embedded ceiling monitors (`pad < 0`) attach via `OwnerOffset` */
        if (slot.type === C.PROPDEF_MONITOR && padField < 0) {
            curIdx += view.getInt32(slot.at + MONITOR_OWNER_OFFSET);
            continue;
        }
        return lookupPad(padField, pads, boundPads);
    }
    return undefined;
}

/** A criterion record of an objective, by propdef index. */
interface Criterion {
    index: number;
    type: number;
}

/** An objective target's pin, its objective (menu) and the criterion that names it. */
interface ObjectiveTarget {
    pin: GeSetupPin;
    menu: number;
    criterion: Criterion;
}

const SHARED_STATE_CONTEXT =
    'Shows done when its whole objective is complete: the game keeps no record for this target on its own.';

/* A pin that is all its objective waits on (one criterion to complete, one pin) takes the
 * objective's own condition. Any other takes its criterion's record where the game keeps one, else the
 * objective's, and says so (objectives.ts). Counted by criteria, not pins: an exit, a pad that
 * doesn't resolve or a stage flag with no hinted target emits no pin but still holds the
 * objective open after this target is done. */
function giveTargetsDoneStates(
    level: number,
    targets: readonly ObjectiveTarget[],
    criteriaPerObjective: ReadonlyMap<number, number>,
): void {
    const pinsPerObjective = new Map<number, number>();
    for (const t of targets) pinsPerObjective.set(t.menu, (pinsPerObjective.get(t.menu) ?? 0) + 1);
    for (const { pin, menu, criterion } of targets) {
        pin.requiresObjective = objectiveId(level, menu);
        const whole = criteriaPerObjective.get(menu) === 1 && pinsPerObjective.get(menu) === 1;
        if (whole) {
            pin.collectedBy = objectiveDone(level, menu);
        } else if (CRITERIA_WITH_RECORD.has(criterion.type)) {
            pin.collectedBy = criterionDone(level, criterion.index);
        } else {
            pin.collectedBy = objectiveDone(level, menu);
            pin.context = SHARED_STATE_CONTEXT;
        }
    }
}

const OBJ_TYPE_LABELS: Readonly<Record<number, string>> = {
    [C.PROPDEF_ALARM]: 'Alarm',
    [C.PROPDEF_CCTV]: 'Security Camera',
    [C.PROPDEF_AUTOGUN]: 'Drone Gun',
    [C.PROPDEF_MONITOR]: 'Console / Monitor',
    [C.PROPDEF_MULTI_MONITOR]: 'Console Bank',
    [C.PROPDEF_SAFE]: 'Safe',
    [C.PROPDEF_KEY]: 'Key / Item',
    [C.PROPDEF_TANK]: 'Tank',
    [C.PROPDEF_AIRCRAFT]: 'Helicopter / Plane',
    [C.PROPDEF_VEHICHLE]: 'Vehicle',
    [C.PROPDEF_DOOR]: 'Door',
};

/** Parses a GoldenEye `Usetup*Z` file into world-space map pins with stand-tile rooms; `level`
 * (LEVELID) names the stage in the pickups' collectedBy. */
export function parseSetupPins(
    bytes: Uint8Array,
    scale: number,
    tiles: readonly StanTile[],
    level: number,
): GeSetupPin[] {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const { pads, boundPads } = readPads(bytes, view, scale, tiles);
    const pins: GeSetupPin[] = [];

    const spawnIdx = readSpawnPadIndex(view, bytes.length);
    const spawnPad = spawnIdx !== null ? lookupPad(spawnIdx, pads, boundPads) : undefined;
    if (spawnPad) {
        pins.push({
            id: 'start_bond',
            label: 'Mission Start',
            kind: 'entry',
            spoilerFree: true,
            pos: spawnPad.pos,
            ...(spawnPad.room !== undefined ? { room: spawnPad.room } : {}),
        });
    }

    const propDefsAt = view.getUint32(O['stagesetup.propDefs']);
    if (propDefsAt === 0 || propDefsAt >= bytes.length) return pins;

    const slots: PropDefSlot[] = [];
    const guardPadByChr = new Map<number, number>();
    const objIndexByTag = new Map<number, number>();

    const walked = walkPropDefs(off => view.getUint8(propDefsAt + off + O['PropDefHeaderRecord.type']));
    /* a DataView read past the file throws; null only comes from a reader that can miss */
    if (!walked) throw new Error('GoldenEye 007 setup: propdef list unread');
    for (const { index: idx, at: off, type } of walked) {
        const at = propDefsAt + off;
        slots.push({ at, type });
        if (type === C.PROPDEF_GUARD) {
            guardPadByChr.set(view.getInt16(at + GUARD_CHRNUM), view.getUint16(at + GUARD_PAD));
        } else if (type === C.PROPDEF_TAG) {
            objIndexByTag.set(view.getUint16(at + TAG.id), idx + view.getInt16(at + TAG_OFFSET));
        }
    }

    /* Pass 1: Objective target props & extraction/target rooms (`objective_status.c` + `ailists`) */
    const aiHints = scanSetupAiLists(bytes, view);
    const objectiveTaggedObjIndices = new Set<number>();
    let curObjMenu: number | null = null;
    let curObjMinDiff = 0;
    let objPinSeq = 0;
    const targets: ObjectiveTarget[] = [];
    const criteriaPerObjective = new Map<number, number>();
    const emitTaggedObjective = (tagId: number, verb: string, objHidden: readonly GeDifficultyId[], criterion: Criterion) => {
        const targetIdx = objIndexByTag.get(tagId);
        const targetSlot = targetIdx !== undefined ? slots[targetIdx] : undefined;
        const pad =
            targetIdx !== undefined
                ? resolveObjectPad(view, slots, targetIdx, guardPadByChr, pads, boundPads, true)
                : undefined;
        if (!targetSlot || targetIdx === undefined || !pad || curObjMenu === null) return;
        objectiveTaggedObjIndices.add(targetIdx);
        const targetNoun =
            targetSlot.type === C.PROPDEF_COLLECTABLE
                ? (ITEM_NAMES.get(view.getInt8(targetSlot.at + WEAPON_NUM)) ?? 'Item')
                : (OBJ_TYPE_LABELS[targetSlot.type] ?? 'Target');
        const pin: GeSetupPin = {
            id: `obj_${curObjMenu}_${++objPinSeq}`,
            label: `${verb}: ${targetNoun}`,
            kind: 'objective',
            spoilerFree: false,
            pos: pad.pos,
            ...(pad.room !== undefined ? { room: pad.room } : {}),
            ...(objHidden.length > 0 ? { hiddenDifficulties: objHidden } : {}),
        };
        pins.push(pin);
        targets.push({ pin, menu: curObjMenu, criterion });
    };
    const seenTagsInCurObj = new Set<number>();
    for (const [index, slot] of slots.entries()) {
        const criterion = { index, type: slot.type };
        if (slot.type === C.PROPDEF_OBJECTIVE_START) {
            curObjMenu = view.getInt32(slot.at + O['struct objective_entry.menu']);
            curObjMinDiff = view.getInt8(slot.at + O['struct objective_entry.difficulty']);
            seenTagsInCurObj.clear();
            continue;
        }
        if (slot.type === C.PROPDEF_OBJECTIVE_END) {
            curObjMenu = null;
            continue;
        }
        if (curObjMenu === null) continue;
        if (CRITERIA_TO_COMPLETE.has(slot.type)) {
            criteriaPerObjective.set(curObjMenu, (criteriaPerObjective.get(curObjMenu) ?? 0) + 1);
        }
        const objHidden = hiddenBelowDifficulty(curObjMinDiff);
        if (
            slot.type === C.PROPDEF_OBJECTIVE_DESTROY_OBJECT ||
            slot.type === C.PROPDEF_OBJECTIVE_COLLECT_OBJECT ||
            slot.type === C.PROPDEF_OBJECTIVE_DEPOSIT_OBJECT ||
            slot.type === C.PROPDEF_OBJECTIVE_PHOTOGRAPH
        ) {
            const tagId =
                slot.type === C.PROPDEF_OBJECTIVE_PHOTOGRAPH
                    ? view.getInt32(slot.at + O['struct criteria_picture.tag_id']) & 0xffff
                    : view.getInt32(slot.at + CRITERION_TAG) & 0xffff;
            const verb =
                slot.type === C.PROPDEF_OBJECTIVE_DESTROY_OBJECT
                    ? 'Destroy'
                    : slot.type === C.PROPDEF_OBJECTIVE_COLLECT_OBJECT
                      ? 'Collect'
                      : slot.type === C.PROPDEF_OBJECTIVE_DEPOSIT_OBJECT
                        ? 'Collect / Copy'
                        : 'Photograph';
            seenTagsInCurObj.add(tagId);
            emitTaggedObjective(tagId, verb, objHidden, criterion);
        } else if (slot.type === C.PROPDEF_OBJECTIVE_COMPLETE_CONDITION) {
            const bit = view.getInt32(slot.at + CRITERION_TAG);
            for (const tagId of aiHints.tagsByStageFlag.get(bit) ?? []) {
                if (seenTagsInCurObj.has(tagId)) continue;
                seenTagsInCurObj.add(tagId);
                emitTaggedObjective(tagId, 'Objective', objHidden, criterion);
            }
        } else if (
            slot.type === C.PROPDEF_OBJECTIVE_ENTER_ROOM ||
            slot.type === C.PROPDEF_OBJECTIVE_DEPOSIT_OBJECT_IN_ROOM
        ) {
            const padId =
                slot.type === C.PROPDEF_OBJECTIVE_ENTER_ROOM
                    ? view.getInt32(slot.at + O['struct criteria_roomentered.pad'])
                    : view.getInt32(slot.at + O['struct criteria_deposit.padid']);
            const pad = lookupPad(padId, pads, boundPads);
            if (!pad) continue;
            const isExit = slot.type === C.PROPDEF_OBJECTIVE_ENTER_ROOM && aiHints.exitPads.includes(padId);
            const label = isExit
                ? 'Mission Exit'
                : slot.type === C.PROPDEF_OBJECTIVE_ENTER_ROOM
                  ? 'Objective Zone'
                  : 'Drop-off Zone';
            const pin: GeSetupPin = {
                id: `obj_room_${curObjMenu}_${++objPinSeq}`,
                label,
                kind: isExit ? 'exit' : 'objective',
                spoilerFree: false,
                pos: pad.pos,
                ...(pad.room !== undefined ? { room: pad.room } : {}),
                ...(objHidden.length > 0 ? { hiddenDifficulties: objHidden } : {}),
            };
            pins.push(pin);
            /* an exit is the way out, not a target to tick off */
            if (!isExit) targets.push({ pin, menu: curObjMenu, criterion });
        }
    }
    giveTargetsDoneStates(level, targets, criteriaPerObjective);

    if (!pins.some(p => p.kind === 'exit')) {
        const exitPad = aiHints.exitPads.map(id => lookupPad(id, pads, boundPads)).find(p => p !== undefined);
        if (exitPad) {
            pins.push({
                id: 'exit_stage',
                label: 'Mission Exit',
                kind: 'exit',
                spoilerFree: false,
                pos: exitPad.pos,
                ...(exitPad.room !== undefined ? { room: exitPad.room } : {}),
            });
        }
    }

    /* Pass 2: Body Armour vests, unheld Keys, and unheld Weapon/Gadget pickups. Not one Bond can't
     * take by walking over it (objTickPlayer refuses PROPFLAG_UNCOLLECTABLE): the stages' scripted
     * explosions are uncollectable grenades. */
    let itemSeq = 0;
    slots.forEach((slot, idx) => {
        if (objectiveTaggedObjIndices.has(idx) || !PICKUP_TYPES.has(slot.type)) return;
        if ((view.getUint32(slot.at + OBJECT.flags) & C.PROPFLAG_UNCOLLECTABLE) !== 0) return;
        const hidden = hiddenFromFlags2(view.getUint32(slot.at + OBJECT.flags2));
        if (hidden.length === DIFFICULTIES.length) return;
        const pad = resolveObjectPad(view, slots, idx, guardPadByChr, pads, boundPads, false);
        if (!pad) return;
        const base = {
            kind: 'poi' as const,
            spoilerFree: false,
            pos: pad.pos,
            ...(pad.room !== undefined ? { room: pad.room } : {}),
            ...(hidden.length > 0 ? { hiddenDifficulties: hidden } : {}),
            collectedBy: pickupCollectedBy(level, idx),
        };
        if (slot.type === C.PROPDEF_ARMOUR) {
            pins.push({ ...base, id: `armour_${++itemSeq}`, label: 'Body Armour', tint: 'blue' });
        } else if (slot.type === C.PROPDEF_KEY) {
            pins.push({ ...base, id: `key_${++itemSeq}`, label: 'Key', tint: 'yellow' });
        } else {
            const wnum = view.getInt8(slot.at + WEAPON_NUM);
            const label = ITEM_NAMES.get(wnum);
            if (label && wnum > C.ITEM_FIST) {
                pins.push({ ...base, id: `pickup_${++itemSeq}`, label, tint: 'green' });
            }
        }
    });

    return pins;
}

/** One of a stage's objectives as its setup file lists it (an OBJECTIVE_START record). */
export interface GeSetupObjective {
    /** objective_entry.menu: its slot in objective_ptrs and objectiveStatuses */
    menu: number;
    /** objective_entry.difficulty: the lowest difficulty that lists it */
    minDifficulty: number;
    /** objective_entry.text: the watch's line for it (a text id, lang.ts) */
    text: number;
}

/** A stage setup file's objectives, in the file's order. */
export function parseSetupObjectives(bytes: Uint8Array): GeSetupObjective[] {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const propDefsAt = view.getUint32(O['stagesetup.propDefs']);
    const walked = walkPropDefs(off => view.getUint8(propDefsAt + off + O['PropDefHeaderRecord.type']));
    if (!walked) throw new Error('GoldenEye 007 setup: propdef list unread');
    return walked
        .filter(slot => slot.type === C.PROPDEF_OBJECTIVE_START)
        .map(slot => ({
            menu: view.getInt32(propDefsAt + slot.at + O['struct objective_entry.menu']),
            minDifficulty: view.getInt8(propDefsAt + slot.at + O['struct objective_entry.difficulty']),
            text: view.getUint16(propDefsAt + slot.at + O['struct objective_entry.text']),
        }));
}

/** Reads and parses a stage's `Usetup*Z` setup from the US ROM: its pins and its objectives. */
export function readStageSetup(
    rom: Rom,
    data: GeData,
    files: ReadonlyMap<string, { start: number; end: number }>,
    levelId: number,
    tiles: readonly StanTile[],
): { pins: GeSetupPin[]; objectives: GeSetupObjective[] } {
    const level = levelFiles(data, levelId);
    if (!level.setup) return { pins: [], objectives: [] };
    const span = files.get(level.setup);
    if (!span) throw new Error(`no setup file ${level.setup} in file_resource_table`);
    const bytes = unpackRz(rom.bytes.subarray(span.start, span.end), level.setup);
    return { pins: parseSetupPins(bytes, level.scale, tiles, levelId), objectives: parseSetupObjectives(bytes) };
}
