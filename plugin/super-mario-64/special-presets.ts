/*! Derived from n64decomp/sm64 (CC0 1.0, n64decomp contributors) */
import type { Rom } from '../rom.js';
import { CONSTANTS as C } from './addresses.js';
import type { SpecialPresetTypes } from './collision.js';

/*
 * The special-object preset table, sSpecialObjectPresets (include/special_presets.inc.c, a
 * static in macro_special_objects.c, so no symbol names it), read from the player's ROM: it says
 * how many words each special object in the collision data takes. It is the game's data, so it
 * is found by its shape rather than copied:
 *
 * - 8-byte entries: presetID, type (SPTYPE_*, 0..4), defParam, model, behaviour (a pointer into
 *   the behaviour segment, 0x13).
 * - It opens with special_null_start { 0, SPTYPE_YROT_NO_PARAMS, 0, MODEL_NONE, NULL } and ends
 *   with special_null_end { 0xFF, 0, 0, MODEL_NONE, NULL }; every entry between has a behaviour.
 *
 * Exactly one place in the ROM may match, or none is trusted. The game takes the first entry with
 * a preset id (spawn_special_objects' search), so a later duplicate is ignored here too.
 *
 * The macro object presets, sMacroObjectPresets (include/macro_presets.inc.c), are the other
 * static table of macro_special_objects.c, and come first in its .data: macro_count entries of
 * { behaviour, model (s16), param (s16) }, ending where the special table starts (the decomp's
 * build puts the special table at .data + macro_count × 8, 0xB70, with nothing between). A macro
 * object's preset id indexes it, and every entry has a behaviour in segment 0x13.
 */

const ENTRY_BYTES = 8;
const NULL_START = 0x00;
const NULL_END = 0xff;
const SPTYPE_YROT_NO_PARAMS = 1;
const MAX_TYPE = 4;
const BEHAVIOUR_SEGMENT = 0x13;
const SEGMENT_SHIFT = 24;
/* the enum has fewer than 256 ids, so a longer run is not the table */
const MAX_ENTRIES = 0x100;

export interface SpecialPresets {
    /** each preset's type (SPTYPE_*), by id */
    types: SpecialPresetTypes;
    /** each preset's behaviour, by id: 0 (none) for the null entries */
    behaviours: ReadonlyMap<number, number>;
    /** each preset's defParam, by id */
    defParams: ReadonlyMap<number, number>;
    /** each preset's model id, by id */
    models: ReadonlyMap<number, number>;
    /** where the table starts in the ROM */
    at: number;
}

/** A macro object preset: the behaviour its objects run and the model they are drawn with. */
export interface MacroPreset {
    behaviour: number;
    model: number;
    param: number;
}

/** The table at `at`, or null when the bytes there aren't one. */
function tableAt(view: DataView, at: number): SpecialPresets | null {
    if (view.getUint8(at) !== NULL_START || view.getUint8(at + 1) !== SPTYPE_YROT_NO_PARAMS || view.getUint16(at + 2) !== 0 || view.getUint32(at + 4) !== 0) return null;
    /* the null entries are entries too: the game's search would stop on either */
    const types = new Map<number, number>([[NULL_START, SPTYPE_YROT_NO_PARAMS]]);
    const behaviours = new Map<number, number>([[NULL_START, 0]]);
    const defParams = new Map<number, number>([[NULL_START, 0]]);
    const models = new Map<number, number>([[NULL_START, 0]]);
    for (let n = 1; n < MAX_ENTRIES; n++) {
        const entry = at + n * ENTRY_BYTES;
        if (entry + ENTRY_BYTES > view.byteLength) return null;
        const [id, type, behaviour] = [view.getUint8(entry), view.getUint8(entry + 1), view.getUint32(entry + 4)];
        if (id === NULL_END)
            return behaviour === 0 && type === 0 && n > 1
                ? { types: types.set(NULL_END, type), behaviours: behaviours.set(NULL_END, 0), defParams: defParams.set(NULL_END, 0), models: models.set(NULL_END, 0), at }
                : null;
        if (type > MAX_TYPE || behaviour >>> SEGMENT_SHIFT !== BEHAVIOUR_SEGMENT) return null;
        if (!types.has(id)) {
            types.set(id, type);
            behaviours.set(id, behaviour);
            defParams.set(id, view.getUint8(entry + 2));
            models.set(id, view.getUint8(entry + 3));
        }
    }
    return null;
}

/** The one special-object preset table in the ROM: each preset's type and behaviour, by id. */
export function findSpecialPresets(rom: Rom): SpecialPresets {
    const found: SpecialPresets[] = [];
    for (let at = 0; at + ENTRY_BYTES <= rom.bytes.length; at += 4) {
        const table = tableAt(rom.view, at);
        if (table) found.push(table);
    }
    const [only, ...others] = found;
    if (!only || others.length > 0) throw new Error(`expected one special-object preset table in the ROM, found ${found.length}`);
    return only;
}

/** The macro object presets, by preset id: the macro_count entries before the special table. */
export function findMacroPresets(rom: Rom, special: SpecialPresets): MacroPreset[] {
    const start = special.at - C.macro_count * ENTRY_BYTES;
    if (start < 0) throw new Error('the macro object preset table would start before the ROM');
    return Array.from({ length: C.macro_count }, (_, id) => {
        const entry = start + id * ENTRY_BYTES;
        const behaviour = rom.view.getUint32(entry);
        if (behaviour >>> SEGMENT_SHIFT !== BEHAVIOUR_SEGMENT) throw new Error(`macro object preset ${id}'s behaviour 0x${behaviour.toString(16)} is not in segment 0x13`);
        return { behaviour, model: rom.view.getInt16(entry + 4), param: rom.view.getInt16(entry + 6) };
    });
}
