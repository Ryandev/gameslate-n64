import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, SYMBOLS as S } from './addresses.js';
import { ASSET_TABLE_FIRST_ENTRY, G_AREAS_ROM, MAIN_VRAM_TO_ROM, readAreaRooms } from './hit.js';
import { STAR_PIECE } from './placements.js';
import type { Rom } from '../rom.js';

/*
 * A hand-made ROM holding one area (gAreas[1], Toad Town's "area_mac") with one room, mac_00: its
 * MapConfig, an overlay with MapSettings, one entrance and one MakeItemEntity call, and an empty
 * "mac_00_hit" asset (Yay0, collision offset 0), so the room is kept by its entrance alone.
 */
const STRINGS = 0x100000;
const MAP_CONFIG = 0x100100;
const OVERLAY = 0x110000;
const DMA_DEST = 0x80240000;
const ENTRY_AT = 0x40;
const SCRIPT_AT = 0x50;
const SCRIPT = [C.EVT_OP_CALL, 7, S.MakeItemEntity, STAR_PIECE, 10, 20, 30, C.ITEM_SPAWN_MODE_FIXED_NEVER_VANISH, 7 - C.EVT_GAME_FLAG_OFFSET];

function romWith(dmaEnd: number): Rom {
    const bytes = new Uint8Array(ASSET_TABLE_FIRST_ENTRY + 0x100);
    const view = new DataView(bytes.buffer);
    const ascii = (at: number, text: string) => bytes.set([...text].map(ch => ch.charCodeAt(0)), at);
    ascii(STRINGS, 'area_mac');
    ascii(STRINGS + 0x10, 'mac_00');
    const area = G_AREAS_ROM + 1 * 0x10;
    view.setInt32(area, 1);
    view.setUint32(area + 4, MAP_CONFIG + MAIN_VRAM_TO_ROM);
    view.setUint32(area + 8, STRINGS + MAIN_VRAM_TO_ROM);
    view.setUint32(MAP_CONFIG, STRINGS + 0x10 + MAIN_VRAM_TO_ROM);
    view.setUint32(MAP_CONFIG + 4, DMA_DEST);
    view.setUint32(MAP_CONFIG + 8, OVERLAY);
    view.setUint32(MAP_CONFIG + 12, dmaEnd);
    view.setUint32(MAP_CONFIG + 16, DMA_DEST);
    /* MapSettings: entryList at +0x14, entryCount at +0x18 */
    view.setUint32(OVERLAY + 0x14, DMA_DEST + ENTRY_AT);
    view.setInt32(OVERLAY + 0x18, 1);
    [5, 0, -5, 90].forEach((f, i) => view.setFloat32(OVERLAY + ENTRY_AT + i * 4, f));
    SCRIPT.forEach((w, i) => view.setInt32(OVERLAY + SCRIPT_AT + i * 4, w));
    /* the asset table: one entry, whose offset is also the table's size */
    ascii(ASSET_TABLE_FIRST_ENTRY, 'mac_00_hit');
    view.setUint32(ASSET_TABLE_FIRST_ENTRY + 0x10, 0x1c);
    const hit = ASSET_TABLE_FIRST_ENTRY + 0x1c;
    ascii(hit, 'Yay0');
    view.setUint32(hit + 4, 4);
    view.setUint32(hit + 8, 20);
    view.setUint32(hit + 12, 20);
    view.setUint32(hit + 16, 0xf0000000);
    return { buildId: 'NMQE.0', bytes, view };
}

const OVERLAY_END = OVERLAY + SCRIPT_AT + SCRIPT.length * 4;

describe('Paper Mario rooms', () => {
    it("reads a room's entrances and the items its overlay places", () => {
        expect(readAreaRooms(romWith(OVERLAY_END), 1, 'mac')).toEqual([
            {
                mapIndex: 0,
                code: 'mac_00',
                floors: [],
                walls: [],
                entries: [{ x: 5, y: 0, z: -5, yaw: 90 }],
                placements: [{ holder: 'field', item: STAR_PIECE, x: 10, y: 20, z: 30, flag: 7 }],
                unreadPlacements: 0,
            },
        ]);
    });

    it.each([
        ['ends past the ROM', ASSET_TABLE_FIRST_ENTRY + 0x104],
        ['ends where it starts', OVERLAY],
    ])('refuses a room whose overlay %s', (_, dmaEnd) => {
        expect(() => readAreaRooms(romWith(dmaEnd), 1, 'mac')).toThrow(/mac_00: overlay outside the ROM/);
    });
});
