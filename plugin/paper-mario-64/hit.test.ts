import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { ASSET_TABLE_FIRST_ENTRY, G_AREAS_ROM, MAIN_VRAM_TO_ROM, readAreaRooms } from './hit.js';
import { STAR_PIECE } from './placements.js';
import type { Rom } from '../rom.js';

/*
 * A hand-made ROM holding one area (gAreas[1], Toad Town's "area_mac") with one room, mac_00: its
 * MapConfig, an overlay with MapSettings, one entrance, one MakeItemEntity call and a bush, and an empty
 * "mac_00_hit" asset (Yay0, collision offset 0), so the room is kept by its entrance alone.
 */
const STRINGS = 0x100000;
const MAP_CONFIG = 0x100100;
const OVERLAY = 0x110000;
const DMA_DEST = 0x80240000;
const ENTRY_AT = 0x40;
const SCRIPT_AT = 0x50;
const SCRIPT = [C.EVT_OP_CALL, 7, S.MakeItemEntity, STAR_PIECE, 10, 20, 30, C.ITEM_SPAWN_MODE_FIXED_NEVER_VANISH, 7 - C.EVT_GAME_FLAG_OFFSET];
/*
 * After it, a bush: Set(LVar0, config), Exec(the search script), a second Exec no Set reaches, the
 * script (UseBuf(LVar0), BufRead4, GetPlayerPos, DropItemEntity), the config and its one-drop list,
 * all at offsets from the probe.
 */
const lvar = (n: number) => n - C.EVT_LOCAL_VAR_OFFSET;
const vramAt = (word: number) => DMA_DEST + SCRIPT_AT + word * 4;
const BUSH_SCRIPT_AT = SCRIPT.length + 4 + 3 + 4 + 3 + 4;
const BUSH_SCRIPT = [
    ...[C.EVT_OP_USE_BUF, 1, lvar(0), C.EVT_OP_BUF_READ4, 4, lvar(1), lvar(2), lvar(3), lvar(4)],
    ...[C.EVT_OP_CALL, 4, S.GetPlayerPos, lvar(5), lvar(15), lvar(7)],
    ...[C.EVT_OP_CALL, 7, S.DropItemEntity, 1, 2, 3, 4, 5, 6, C.EVT_OP_END, 0],
];
const CONFIG_AT = BUSH_SCRIPT_AT + BUSH_SCRIPT.length;
const LIST_AT = CONFIG_AT + SIZES.SearchBushConfig / 4;
const LIST = new Array<number>(O['FoliageDropList.drops[1]'] / 4).fill(0);
LIST[O['FoliageDropList.count'] / 4] = 1;
LIST[O['FoliageDropList.drops[0].itemID'] / 4] = STAR_PIECE;
[-17, 8, 29].forEach((v, i) => (LIST[O['FoliageDropList.drops[0].pos'] / 4 + i] = v));
LIST[O['FoliageDropList.drops[0].spawnMode'] / 4] = C.ITEM_SPAWN_MODE_TOSS_NEVER_VANISH;
LIST[O['FoliageDropList.drops[0].pickupFlag'] / 4] = 611 - C.EVT_GAME_FLAG_OFFSET;
const CONFIG = new Array<number>(SIZES.SearchBushConfig / 4).fill(0);
CONFIG[O['SearchBushConfig.drops'] / 4] = vramAt(LIST_AT);
const WORDS = [
    ...SCRIPT,
    ...[C.EVT_OP_SET, 2, lvar(0), vramAt(CONFIG_AT)],
    ...[C.EVT_OP_EXEC, 1, vramAt(BUSH_SCRIPT_AT)],
    ...[C.EVT_OP_RETURN, 0, C.EVT_OP_END, 0],
    /* a second search no Set(LVar0, config) reaches: unread */
    ...[C.EVT_OP_EXEC, 1, vramAt(BUSH_SCRIPT_AT)],
    ...[C.EVT_OP_RETURN, 0, C.EVT_OP_END, 0],
    ...BUSH_SCRIPT,
    ...CONFIG,
    ...LIST,
];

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
    WORDS.forEach((w, i) => view.setInt32(OVERLAY + SCRIPT_AT + i * 4, w));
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

const OVERLAY_END = OVERLAY + SCRIPT_AT + WORDS.length * 4;

describe('Paper Mario rooms', () => {
    it("reads a room's entrances, the items its overlay places and those its bushes drop, counting a bush no config reaches as unread", () => {
        expect(readAreaRooms(romWith(OVERLAY_END), 1, 'mac')).toEqual([
            {
                mapIndex: 0,
                code: 'mac_00',
                floors: [],
                walls: [],
                entries: [{ x: 5, y: 0, z: -5, yaw: 90 }],
                placements: [
                    { holder: 'field', item: STAR_PIECE, x: 10, y: 20, z: 30, flag: 7 },
                    { holder: 'bush', item: STAR_PIECE, x: -17, y: 8, z: 29, flag: 611 },
                ],
                unreadPlacements: 1,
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
