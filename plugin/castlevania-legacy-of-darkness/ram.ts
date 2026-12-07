/* Bounds and formatting shared by the pack's memory readers (source.ts, enemies.ts). */

/* RDRAM's guest range, 8 MB as the emulator gives it */
export const RAM_START = 0x80000000;
export const RAM_END = 0x80800000;

/* the map data's vertices are s16, so a coordinate past this is no place in a room */
export const COORD_MAX = 32768;

export const hex = (n: number) => `0x${n.toString(16)}`;
