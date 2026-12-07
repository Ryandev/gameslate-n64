import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import {
    blueprintTypeReader,
    ENTITY_SEGMENT,
    evtConstant,
    evtGameFlag,
    gameFlagBit,
    pm64ItemIndex,
    readPlacements,
    STAR_PIECE,
    type Pm64Placement,
} from './placements.js';

const DEST = 0x80240000;
const gf = (n: number) => n - C.EVT_GAME_FLAG_OFFSET;
const lvar = (n: number) => n - C.EVT_LOCAL_VAR_OFFSET;
const fixed = (f: number) => Math.round(f * 1024) - C.EVT_FIXED_OFFSET;
const call = (fn: number, ...args: number[]) => [C.EVT_OP_CALL, args.length + 1, fn, ...args];
const END = [C.EVT_OP_RETURN, 0, C.EVT_OP_END, 0];

const BLUEPRINT = { block: 0x802ea000, hiddenBlock: 0x802ea040, panel: 0x802ea080, chest: 0x802ea0c0, crate: 0x802ea100, spring: 0x802ea140 };
const TYPES = new Map<number, number>([
    [BLUEPRINT.block, C.ENTITY_TYPE_YELLOW_BLOCK],
    [BLUEPRINT.hiddenBlock, C.ENTITY_TYPE_HIDDEN_YELLOW_BLOCK],
    [BLUEPRINT.panel, C.ENTITY_TYPE_HIDDEN_PANEL],
    [BLUEPRINT.chest, C.ENTITY_TYPE_CHEST],
    [BLUEPRINT.crate, C.ENTITY_TYPE_WOODEN_CRATE],
    /* not a holder of items */
    [BLUEPRINT.spring, 0x1c],
]);
const typeOf = (vram: number) => TYPES.get(vram) ?? null;
const entity = (blueprint: number, x: number, y: number, z: number, ...varargs: number[]) =>
    call(S.MakeEntity, blueprint, x, y, z, 0, ...varargs, C.MAKE_ENTITY_END);

/* an overlay of the given commands, loaded at DEST; `at(i)` is the VRAM of command i */
function overlay(commands: number[][]) {
    const words = commands.flat();
    const view = new DataView(new ArrayBuffer(words.length * 4));
    words.forEach((w, i) => view.setInt32(i * 4, w));
    return { view, start: 0, size: words.length * 4, dmaDest: DEST };
}
const vramOf = (commands: number[][], i: number) => DEST + commands.slice(0, i).flat().length * 4;
const placed = (commands: number[][]) => readPlacements(overlay(commands), typeOf);

const MUSHROOM = pm64ItemIndex('Mushroom');
const POWER_BOUNCE = pm64ItemIndex('PowerBounce');
const MYSTICAL_KEY = pm64ItemIndex('MysticalKey');
const SUPER_SHROOM = pm64ItemIndex('SuperShroom');

describe('Paper Mario EVT values', () => {
    it.each([
        ['an integer', 540, 540],
        ['a negative integer', -1865, -1865],
        ['a fixed-point number, truncated as evt_get_variable does', fixed(12.75), 12],
        ['a local variable', lvar(3), null],
        ['a game flag', gf(10), null],
    ])('reads %s as %s', (_, v, expected) => {
        expect(evtConstant(v)).toBe(expected);
    });

    it.each([
        ['GameFlag(598)', gf(598), 598],
        ['GameFlag(0)', gf(0), 0],
        ['a plain 1, passed through as the index', 1, 1],
        ['0, no record', 0, null],
    ])('reads the flag %s as %s', (_, v, expected) => {
        expect(evtGameFlag(v)).toBe(expected);
    });

    it.each([
        ['an area flag', 5 - 110000000],
        ['a local variable', lvar(0)],
        ['a game flag past SaveData.globalFlags', gf(2048)],
        ['a negative plain number', -1],
    ])('refuses %s as an item flag', (_, v) => {
        expect(() => evtGameFlag(v)).toThrow(/not a game flag/);
    });

    /* get_global_flag: globalFlags[flag / 32] & (1 << flag % 32), on big-endian s32 words */
    it.each([
        [0, 3, 0x01],
        [7, 3, 0x80],
        [8, 2, 0x01],
        [31, 0, 0x80],
        [32, 7, 0x01],
        [598, 0x49, 0x40],
        [2047, 0xfc, 0x80],
    ])('finds game flag %i at byte %i, mask %i', (flag, index, mask) => {
        expect(gameFlagBit(flag)).toEqual({ index, mask });
    });

    it('refuses a game flag outside SaveData.globalFlags', () => {
        expect(() => gameFlagBit(2048)).toThrow(/out of range/);
        expect(() => gameFlagBit(-1)).toThrow(/out of range/);
    });
});

describe('Paper Mario item placements', () => {
    const one = (commands: number[][]): Pm64Placement => {
        const { placements } = placed(commands);
        const [p, ...rest] = placements;
        if (!p || rest.length > 0) throw new Error(`${placements.length} placements, not one`);
        return p;
    };

    it.each([
        ['FIXED_NEVER_VANISH', C.ITEM_SPAWN_MODE_FIXED_NEVER_VANISH, 700],
        ['FALL_NEVER_VANISH', C.ITEM_SPAWN_MODE_FALL_NEVER_VANISH, 700],
        ['KEY', C.ITEM_SPAWN_MODE_KEY, 700],
        /* make_item_entity checks no flag in these modes, so the item comes back every visit */
        ['DECORATION', 1, null],
        ['FALL_SPAWN_ALWAYS', 0xc, null],
    ])('reads MakeItemEntity in the %s spawn mode with the flag the game checks: %s', (_, mode, flag) => {
        expect(one([call(S.MakeItemEntity, STAR_PIECE, 10, 20, -30, mode, gf(700))])).toEqual({ holder: 'field', item: STAR_PIECE, x: 10, y: 20, z: -30, flag });
    });

    it('takes the item id from under a visibility group (ITEM_VIS_GROUP)', () => {
        expect(one([call(S.MakeItemEntity, (1 << 16) | MUSHROOM, 0, 0, 0, C.ITEM_SPAWN_MODE_FIXED, gf(5))]).item).toBe(MUSHROOM);
    });

    it('reads fixed-point positions, and counts an item or position held in a variable as unread', () => {
        expect(one([call(S.MakeItemEntity, MUSHROOM, fixed(1.5), 0, 0, C.ITEM_SPAWN_MODE_FIXED, gf(5))]).x).toBe(1);
        expect(placed([call(S.MakeItemEntity, lvar(1), 0, 0, 0, C.ITEM_SPAWN_MODE_FIXED, gf(5))])).toEqual({ placements: [], unread: 1 });
        expect(placed([call(S.MakeItemEntity, MUSHROOM, lvar(2), 0, 0, C.ITEM_SPAWN_MODE_FIXED, gf(5))])).toEqual({ placements: [], unread: 1 });
    });

    it.each([
        ['a block', BLUEPRINT.block, 'block'],
        ['a hidden block', BLUEPRINT.hiddenBlock, 'hidden-block'],
    ] as const)("reads %s's item and the flag AssignBlockFlag gives it next", (_, blueprint, holder) => {
        expect(one([entity(blueprint, 5, 60, 7, POWER_BOUNCE), call(S.AssignBlockFlag, gf(81))])).toEqual({ holder, item: POWER_BOUNCE, x: 5, y: 60, z: 7, flag: 81 });
    });

    it("gives a block no flag when the next call isn't its AssignBlockFlag (it respawns its item every visit)", () => {
        expect(one([entity(BLUEPRINT.block, 0, 0, 0, MUSHROOM)]).flag).toBeNull();
        expect(one([entity(BLUEPRINT.block, 0, 0, 0, MUSHROOM), call(S.AssignPanelFlag, gf(81))]).flag).toBeNull();
        expect(one([entity(BLUEPRINT.block, 0, 0, 0, MUSHROOM), END, call(S.AssignBlockFlag, gf(81))]).flag).toBeNull();
    });

    it('reads a hidden panel as a Star Piece unless its second vararg names an item (entity_HiddenPanel_init)', () => {
        expect(one([entity(BLUEPRINT.panel, 1, 2, 3, 0x55), call(S.AssignPanelFlag, gf(40))])).toEqual({ holder: 'panel', item: STAR_PIECE, x: 1, y: 2, z: 3, flag: 40 });
        expect(one([entity(BLUEPRINT.panel, 1, 2, 3, 0x55, MUSHROOM), call(S.AssignPanelFlag, gf(40))]).item).toBe(MUSHROOM);
    });

    it("reads a small chest's item from the script AssignScript gives it: Set(LVarA, item) or a call that gives one", () => {
        const setScript = [entity(BLUEPRINT.chest, 0, 0, 0, 0), call(S.AssignChestFlag, gf(900)), call(S.AssignScript, 0), END, [C.EVT_OP_SET, 2, lvar(10), POWER_BOUNCE], END];
        setScript[2] = call(S.AssignScript, vramOf(setScript, 4));
        expect(one(setScript)).toEqual({ holder: 'chest', item: POWER_BOUNCE, x: 0, y: 0, z: 0, flag: 900 });

        const keyScript = [entity(BLUEPRINT.chest, 0, 0, 0, 0), call(S.AssignChestFlag, gf(901)), call(S.AssignScript, 0), END, [C.EVT_OP_SET, 2, gf(901), 1], call(S.AddKeyItem, MYSTICAL_KEY), END];
        keyScript[2] = call(S.AssignScript, vramOf(keyScript, 4));
        expect(one(keyScript).item).toBe(MYSTICAL_KEY);
    });

    it('reads a giant chest by its vararg, and a chest that gives nothing (a trap) as no placement', () => {
        expect(one([entity(BLUEPRINT.chest, 0, 0, 0, MYSTICAL_KEY), call(S.AssignChestFlag, gf(1))]).item).toBe(MYSTICAL_KEY);
        const trap = [entity(BLUEPRINT.chest, 0, 0, 0, 0), call(S.AssignChestFlag, gf(902)), call(S.AssignScript, 0), END, call(S.MakeEntity, 0, 0, 0, 0, 0, C.MAKE_ENTITY_END), END];
        trap[2] = call(S.AssignScript, vramOf(trap, 4));
        expect(placed(trap).placements).toEqual([]);
    });

    it("reads a wooden crate's item and AssignCrateFlag, and an empty crate (-1) as no placement", () => {
        expect(one([entity(BLUEPRINT.crate, 0, 0, 0, SUPER_SHROOM), call(S.AssignCrateFlag, gf(965))])).toMatchObject({ holder: 'crate', item: SUPER_SHROOM, flag: 965 });
        expect(placed([entity(BLUEPRINT.crate, 0, 0, 0, -1), call(S.AssignCrateFlag, gf(966))]).placements).toEqual([]);
    });

    it("ignores entities that hold no item, blueprints outside the entity segment, and calls to functions it doesn't know", () => {
        expect(placed([entity(BLUEPRINT.spring, 0, 0, 0, MUSHROOM), call(S.AssignBlockFlag, gf(3))]).placements).toEqual([]);
        expect(placed([entity(0x80245000, 0, 0, 0, MUSHROOM), call(S.AssignBlockFlag, gf(3))]).placements).toEqual([]);
        expect(placed([call(0x80241234, MUSHROOM, 0, 0, 0, C.ITEM_SPAWN_MODE_FIXED, gf(5))]).placements).toEqual([]);
    });

    it('refuses an item whose flag is not a game flag', () => {
        expect(() => placed([call(S.MakeItemEntity, MUSHROOM, 0, 0, 0, C.ITEM_SPAWN_MODE_FIXED, 5 - 110000000)])).toThrow(/not a game flag/);
    });
});

describe('Paper Mario entity blueprints', () => {
    it("reads a blueprint's entityType from the entity segment, and nothing outside it", () => {
        const view = new DataView(new ArrayBuffer(ENTITY_SEGMENT.rom + 0x10000));
        const blueprint = 0x802ea07c;
        view.setUint8(blueprint - ENTITY_SEGMENT.vram + ENTITY_SEGMENT.rom + O['EntityBlueprint.entityType'], C.ENTITY_TYPE_YELLOW_BLOCK);
        const typeOfRom = blueprintTypeReader(view);
        expect(typeOfRom(blueprint)).toBe(C.ENTITY_TYPE_YELLOW_BLOCK);
        expect(typeOfRom(ENTITY_SEGMENT.vram - 4)).toBeNull();
        expect(typeOfRom(ENTITY_SEGMENT.vramEnd - SIZES.EntityBlueprint + 4)).toBeNull();
    });
});
