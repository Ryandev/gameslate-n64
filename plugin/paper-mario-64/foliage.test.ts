import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SYMBOLS as S } from './addresses.js';
import { foliageScriptKind, readDrops, readFoliageDrops } from './foliage.js';
import { pm64ItemIndex, STAR_PIECE, type Pm64Overlay } from './placements.js';

/*
 * Hand-made overlays, loaded at DEST: setup scripts at SETUP, the tree and bush scripts and a plain
 * script at fixed spots, configs from CONFIGS and drop lists from LISTS. Layouts come from the probe
 * (addresses.ts), not from the decomp's text.
 */
const DEST = 0x80240000;
const SIZE = 0x800;
const AT = { setup: 0x000, tree: 0x100, bush: 0x200, plain: 0x300, configs: 0x400, lists: 0x500 } as const;
const vram = (off: number) => DEST + off;

const gf = (n: number) => n - C.EVT_GAME_FLAG_OFFSET;
const lvar = (n: number) => n - C.EVT_LOCAL_VAR_OFFSET;
const call = (fn: number, ...args: number[]) => [C.EVT_OP_CALL, args.length + 1, fn, ...args];
const set0 = (value: number) => [C.EVT_OP_SET, 2, lvar(0), value];
const bind = (script: number) => [C.EVT_OP_BIND_TRIGGER, 5, script, 0x1000, 3, 1, 0];
const exec = (script: number) => [C.EVT_OP_EXEC, 1, script];
const op = (code: number) => [code, 0];
const END = [C.EVT_OP_RETURN, 0, C.EVT_OP_END, 0];
const DROP_THREAD = [call(S.DropItemEntity, lvar(5), lvar(6), lvar(7), lvar(8), lvar(9), lvar(10)), END];
const USE_BUF = [C.EVT_OP_USE_BUF, 1, lvar(0)];
const READ4 = [C.EVT_OP_BUF_READ4, 4, lvar(1), lvar(2), lvar(3), lvar(4)];
const READ1 = [C.EVT_OP_BUF_READ1, 1, lvar(5)];
const PLAYER_POS = call(S.GetPlayerPos, lvar(6), lvar(15), lvar(8));
const TREE_SCRIPT = [[C.EVT_OP_SET_TIMESCALE, 1, 0x40000000], USE_BUF, READ4, READ1, PLAYER_POS, ...DROP_THREAD];
const BUSH_SCRIPT = [USE_BUF, READ4, PLAYER_POS, ...DROP_THREAD];
/* reads its buffer like a bush but drops nothing */
const PLAIN_SCRIPT = [USE_BUF, READ4, PLAYER_POS, END];

const DROP_FIELDS = {
    item: O['FoliageDropList.drops[0].itemID'] - O['FoliageDropList.drops'],
    pos: O['FoliageDropList.drops[0].pos'] - O['FoliageDropList.drops'],
    mode: O['FoliageDropList.drops[0].spawnMode'] - O['FoliageDropList.drops'],
    flag: O['FoliageDropList.drops[0].pickupFlag'] - O['FoliageDropList.drops'],
};
const STRIDE = O['FoliageDropList.drops[1]'] - O['FoliageDropList.drops'];
interface Drop {
    item: number;
    pos: [number, number, number];
    mode: number;
    flag: number;
}

function words(view: DataView, off: number, commands: number[][]) {
    commands.flat().forEach((w, i) => view.setInt32(off + i * 4, w));
}

/* configs[i] sits at CONFIGS + i * 0x20 with its drop list (if any) at LISTS + i * 0x80 */
function overlay(setup: number[][], configs: Array<{ kind: 'tree' | 'bush'; drops: Drop[] | null }> = []): Pm64Overlay {
    const view = new DataView(new ArrayBuffer(SIZE));
    words(view, AT.setup, setup);
    words(view, AT.tree, TREE_SCRIPT);
    words(view, AT.bush, BUSH_SCRIPT);
    words(view, AT.plain, PLAIN_SCRIPT);
    configs.forEach(({ kind, drops }, i) => {
        const cfg = AT.configs + i * 0x20;
        const list = AT.lists + i * 0x80;
        if (!drops) return;
        view.setUint32(cfg + (kind === 'tree' ? O['ShakeTreeConfig.drops'] : O['SearchBushConfig.drops']), vram(list));
        view.setInt32(list + O['FoliageDropList.count'], drops.length);
        drops.forEach((d, j) => {
            const at = list + O['FoliageDropList.drops'] + j * STRIDE;
            view.setInt32(at + DROP_FIELDS.item, d.item);
            d.pos.forEach((v, k) => view.setInt32(at + DROP_FIELDS.pos + k * 4, v));
            view.setInt32(at + DROP_FIELDS.mode, d.mode);
            view.setInt32(at + DROP_FIELDS.flag, d.flag);
        });
    });
    return { view, start: 0, size: SIZE, dmaDest: DEST };
}
const config = (i: number) => vram(AT.configs + i * 0x20);
const TREE = vram(AT.tree);
const BUSH = vram(AT.bush);

const GOOMNUT = pm64ItemIndex('Goomnut');
const COCONUT = pm64ItemIndex('Coconut');
const starPiece = (flag: number, mode: number = C.ITEM_SPAWN_MODE_FALL_NEVER_VANISH): Drop => ({ item: STAR_PIECE, pos: [11, 22, -33], mode, flag });

describe('Paper Mario tree and bush scripts', () => {
    const o = overlay([]);
    it.each([
        ['the shake script (SetTimescale, UseBuf(LVar0), BufRead4, BufRead1) as a tree', TREE, 'tree'],
        ['the search script (UseBuf(LVar0), BufRead4) as a bush', BUSH, 'bush'],
        ['a script that unpacks a buffer but drops nothing as neither', vram(AT.plain), null],
        ["a script that doesn't start by unpacking LVar0 as neither", vram(AT.tree + 12 * 4), null],
        ['a script outside the overlay as neither', DEST + SIZE, null],
        ['a script below the overlay as neither', DEST - 0x100, null],
    ])('reads %s', (_, script, kind) => {
        expect(foliageScriptKind(o, script)).toBe(kind);
    });

    it("reads a tree whose shake script doesn't change the timescale", () => {
        const view = new DataView(new ArrayBuffer(SIZE));
        words(view, 0, TREE_SCRIPT.slice(1));
        expect(foliageScriptKind({ view, start: 0, size: SIZE, dmaDest: DEST }, DEST)).toBe('tree');
    });

    const script = (commands: number[][], size = SIZE) => {
        const view = new DataView(new ArrayBuffer(size));
        words(view, 0, commands);
        return foliageScriptKind({ view, start: 0, size, dmaDest: DEST }, DEST);
    };

    it('needs the buffer to be LVar0, the variable the config is handed in', () => {
        expect(script([[C.EVT_OP_USE_BUF, 1, lvar(1)], ...BUSH_SCRIPT.slice(1)])).toBeNull();
    });

    it.each([
        ['neither BufRead1 nor GetPlayerPos after BufRead4', [USE_BUF, READ4, [C.EVT_OP_SET, 2, lvar(6), 0], ...DROP_THREAD]],
        ['BufRead1 not followed by GetPlayerPos', [USE_BUF, READ4, READ1, [C.EVT_OP_SET, 2, lvar(6), 0], ...DROP_THREAD]],
        ['a run out of the overlay before END', [USE_BUF, READ4, PLAYER_POS]],
    ])('reads a script that unpacks a config and drops items but has %s as unreadable, not as no foliage', (_, commands) => {
        expect(script(commands, commands.flat().length * 4)).toBe('unreadable');
    });

    it('reads a script that runs past the commands looked at (400) without END as unreadable', () => {
        const nops = Array.from({ length: 400 }, () => [C.EVT_OP_SET, 2, lvar(6), 0]);
        expect(script([USE_BUF, READ4, PLAYER_POS, ...nops, ...DROP_THREAD], 0x4000)).toBe('unreadable');
    });
});

describe('Paper Mario tree and bush drops', () => {
    it("reads a tree's drops once, though its hammer and bomb triggers both bind it, each with the game flag the game checks", () => {
        const o = overlay([set0(config(0)), bind(TREE), bind(TREE), END], [{ kind: 'tree', drops: [starPiece(gf(302)), { item: GOOMNUT, pos: [41, 52, -63], mode: C.ITEM_SPAWN_MODE_FALL, flag: gf(48) }] }]);
        expect(readFoliageDrops(o)).toEqual({
            placements: [
                { holder: 'tree', item: STAR_PIECE, x: 11, y: 22, z: -33, flag: 302 },
                { holder: 'tree', item: GOOMNUT, x: 41, y: 52, z: -63, flag: 48 },
            ],
            unread: 0,
        });
    });

    it("reads a bush an Exec starts (a cutscene's search), at the bush config's drops field", () => {
        const o = overlay([set0(config(0)), exec(BUSH), END], [{ kind: 'bush', drops: [starPiece(gf(611), C.ITEM_SPAWN_MODE_TOSS_NEVER_VANISH)] }]);
        expect(readFoliageDrops(o)).toEqual({ placements: [{ holder: 'bush', item: STAR_PIECE, x: 11, y: 22, z: -33, flag: 611 }], unread: 0 });
    });

    it.each([
        ['ExecWait', [C.EVT_OP_EXEC_WAIT, 1, BUSH], 0],
        ['a BindTrigger with the wrong argument count (not a bind)', [C.EVT_OP_BIND_TRIGGER, 4, BUSH, 0x1000, 3, 1], -1],
    ])('reads a Set(LVar0, config) before %s', (_, start, flag) => {
        const o = overlay([set0(config(0)), start, END], [{ kind: 'bush', drops: [starPiece(gf(12))] }]);
        expect(readFoliageDrops(o)).toEqual(flag === 0 ? { placements: [expect.objectContaining({ flag: 12 })], unread: 0 } : { placements: [], unread: 0 });
    });

    it('counts a bind as unread when more than an Else, a Set and an EndIf come between it and the Set', () => {
        const endIf = op(C.EVT_OP_END_IF);
        expect(readFoliageDrops(overlay([set0(config(0)), endIf, endIf, endIf, endIf, endIf, bind(TREE), END], [{ kind: 'tree', drops: [starPiece(gf(13))] }]))).toEqual({
            placements: [],
            unread: 1,
        });
    });

    it('counts a bind of a script that drops items but reads as neither tree nor bush as unread', () => {
        const o = overlay([set0(config(0)), bind(vram(AT.plain)), END], [{ kind: 'bush', drops: [starPiece(gf(14))] }]);
        words(o.view, AT.plain, [USE_BUF, READ4, [C.EVT_OP_SET, 2, lvar(6), 0], ...DROP_THREAD]);
        expect(readFoliageDrops(o)).toEqual({ placements: [], unread: 1 });
    });

    it('counts a drop list naming a negative item as unread (a misread), and item 0 as an empty slot', () => {
        expect(readFoliageDrops(overlay([set0(config(0)), bind(TREE), END], [{ kind: 'tree', drops: [starPiece(gf(15)), { ...starPiece(gf(16)), item: -2 }] }]))).toEqual({
            placements: [],
            unread: 1,
        });
    });

    it.each([
        ['pickupFlag 0 (berries, coconuts: no record)', { item: COCONUT, pos: [0, 0, 0], mode: C.ITEM_SPAWN_MODE_FALL_SPAWN_ONCE, flag: 0 }, null],
        ['a spawn mode make_item_entity checks no flag in', { item: COCONUT, pos: [0, 0, 0], mode: 1, flag: gf(9) }, null],
        ['a plain index (evt_get_variable_index passes it through)', { item: COCONUT, pos: [0, 0, 0], mode: C.ITEM_SPAWN_MODE_FALL, flag: 9 }, 9],
    ] as const)('reads a drop with %s as flag %s', (_, drop, flag) => {
        const o = overlay([set0(config(0)), bind(TREE), END], [{ kind: 'tree', drops: [{ ...drop, pos: [...drop.pos] }] }]);
        expect(readFoliageDrops(o).placements.map(p => p.flag)).toEqual([flag]);
    });

    it('leaves out an empty drop slot (item 0), and reads a tree with no drop list as dropping nothing', () => {
        expect(readFoliageDrops(overlay([set0(config(0)), bind(TREE), END], [{ kind: 'tree', drops: [{ ...starPiece(0), item: 0 }] }]))).toEqual({ placements: [], unread: 0 });
        expect(readFoliageDrops(overlay([set0(config(0)), bind(TREE), END], [{ kind: 'tree', drops: null }]))).toEqual({ placements: [], unread: 0 });
    });

    it('reads both configs a room chooses between in the arms of an If, for the one bind after EndIf', () => {
        const o = overlay(
            [set0(config(0)), op(C.EVT_OP_ELSE), set0(config(1)), op(C.EVT_OP_END_IF), bind(TREE), bind(TREE), END],
            [
                { kind: 'tree', drops: [starPiece(gf(1252))] },
                { kind: 'tree', drops: [{ item: COCONUT, pos: [1, 2, 3], mode: C.ITEM_SPAWN_MODE_FALL, flag: gf(1253) }] },
            ],
        );
        expect(readFoliageDrops(o).placements.map(p => p.flag)).toEqual([1252, 1253]);
    });

    it('reads only the last of two Sets in a row (the first never reaches the bind)', () => {
        const o = overlay([set0(config(0)), set0(config(1)), bind(TREE), END], [{ kind: 'tree', drops: [starPiece(gf(1))] }, { kind: 'tree', drops: [starPiece(gf(2))] }]);
        expect(readFoliageDrops(o)).toEqual({ placements: [expect.objectContaining({ flag: 2 })], unread: 0 });
    });

    it('ignores a Set whose next bind is a script that drops nothing', () => {
        expect(readFoliageDrops(overlay([set0(config(0)), bind(vram(AT.plain)), END], [{ kind: 'bush', drops: [starPiece(gf(3))] }]))).toEqual({ placements: [], unread: 0 });
    });

    it('counts a tree bind no Set(LVar0, config) reaches as unread (its config comes from a variable or another command)', () => {
        const other = call(S.AddItem, GOOMNUT);
        expect(readFoliageDrops(overlay([set0(config(0)), other, bind(TREE), bind(TREE), END], [{ kind: 'tree', drops: [starPiece(gf(4))] }]))).toEqual({ placements: [], unread: 2 });
        expect(readFoliageDrops(overlay([bind(BUSH), END]))).toEqual({ placements: [], unread: 1 });
    });

    it('counts a config held in a variable or outside the overlay, a drop list outside it, or a drop list running past it, as unread', () => {
        expect(readFoliageDrops(overlay([set0(DEST + SIZE), bind(TREE), END]))).toEqual({ placements: [], unread: 1 });
        expect(readFoliageDrops(overlay([set0(lvar(3)), bind(TREE), END]))).toEqual({ placements: [], unread: 1 });
        const o = overlay([set0(config(0)), bind(TREE), END], [{ kind: 'tree', drops: [starPiece(gf(5))] }]);
        o.view.setUint32(AT.configs + O['ShakeTreeConfig.drops'], DEST + SIZE);
        expect(readFoliageDrops(o)).toEqual({ placements: [], unread: 1 });
        const long = overlay([set0(config(0)), bind(TREE), END], [{ kind: 'tree', drops: [starPiece(gf(5))] }]);
        long.view.setInt32(AT.lists + O['FoliageDropList.count'], 60);
        expect(readFoliageDrops(long)).toEqual({ placements: [], unread: 1 });
        long.view.setInt32(AT.lists + O['FoliageDropList.count'], -1);
        expect(readFoliageDrops(long)).toEqual({ placements: [], unread: 1 });
    });

    it('refuses a config bound as both a tree and a bush, and a pickup flag that is not a game flag', () => {
        expect(() => readFoliageDrops(overlay([set0(config(0)), bind(TREE), set0(config(0)), bind(BUSH), END], [{ kind: 'tree', drops: null }]))).toThrow(/both a tree and a bush/);
        expect(() => readFoliageDrops(overlay([set0(config(0)), bind(TREE), END], [{ kind: 'tree', drops: [starPiece(lvar(2))] }]))).toThrow(/not a game flag/);
    });

    it("reads a config's drops field by its kind (SearchBushConfig's is the second pointer, ShakeTreeConfig's the third)", () => {
        const o = overlay([], [{ kind: 'bush', drops: [starPiece(gf(6))] }]);
        expect(readDrops(o, config(0), 'bush')).toHaveLength(1);
        expect(readDrops(o, config(0), 'tree')).toEqual([]);
    });
});
