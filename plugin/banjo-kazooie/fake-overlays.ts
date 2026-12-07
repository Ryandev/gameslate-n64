import type { BkOverlay, BkOverlayData } from './overlays.js';
import type { BkRewards } from './pins.js';

type Values = Readonly<Record<string, number>>;

/* For tests: overlay data and code made up value by value, keyed by overlay and address; any other read throws. */
export function fakeOverlays({ f32 = {}, f64 = {}, u8 = {}, code = {} }: { f32?: Values; f64?: Values; u8?: Values; code?: Values }): BkOverlayData {
    const get = (values: Values, overlay: BkOverlay, address: number) => {
        const v = values[`${overlay}:${address}`];
        if (v === undefined) throw new Error(`the test has no value at ${overlay}:0x${address.toString(16)}`);
        return v;
    };
    return {
        readF32: (overlay, address) => get(f32, overlay, address),
        readF64: (overlay, address) => get(f64, overlay, address),
        readU8: (overlay, address) => get(u8, overlay, address),
        readCodeWord: (overlay, address) => get(code, overlay, address),
    };
}

/* For tests of the placed pins alone: no reward handed out, and no overlay to read. */
export const NO_REWARDS: BkRewards = { table: [], overlays: fakeOverlays({}) };
