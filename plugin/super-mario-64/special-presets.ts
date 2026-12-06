/*! Derived from n64decomp/sm64 (CC0 1.0, n64decomp contributors) */
import type { Rom } from '../rom.js';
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

/** The table at `at`, or null when the bytes there aren't one. */
function tableAt(view: DataView, at: number): Map<number, number> | null {
    if (view.getUint8(at) !== NULL_START || view.getUint8(at + 1) !== SPTYPE_YROT_NO_PARAMS || view.getUint16(at + 2) !== 0 || view.getUint32(at + 4) !== 0) return null;
    /* the null entries are entries too: the game's search would stop on either */
    const types = new Map<number, number>([[NULL_START, SPTYPE_YROT_NO_PARAMS]]);
    for (let n = 1; n < MAX_ENTRIES; n++) {
        const entry = at + n * ENTRY_BYTES;
        if (entry + ENTRY_BYTES > view.byteLength) return null;
        const [id, type, behaviour] = [view.getUint8(entry), view.getUint8(entry + 1), view.getUint32(entry + 4)];
        if (id === NULL_END) return behaviour === 0 && type === 0 && n > 1 ? types.set(NULL_END, type) : null;
        if (type > MAX_TYPE || behaviour >>> SEGMENT_SHIFT !== BEHAVIOUR_SEGMENT) return null;
        if (!types.has(id)) types.set(id, type);
    }
    return null;
}

/** Each special-object preset's type, by id, from the one preset table in the ROM. */
export function findSpecialPresets(rom: Rom): SpecialPresetTypes {
    const found: Array<{ at: number; types: Map<number, number> }> = [];
    for (let at = 0; at + ENTRY_BYTES <= rom.bytes.length; at += 4) {
        const types = tableAt(rom.view, at);
        if (types) found.push({ at, types });
    }
    const [only, ...others] = found;
    if (!only || others.length > 0) throw new Error(`expected one special-object preset table in the ROM, found ${found.length}`);
    return only.types;
}
