import type { K64ShardPin } from './level.js';
import { SHARDS_PER_STAGE } from './shards.js';
import type { Rom } from '../rom.js';
import type { Vec3 } from '../topdown.js';

/*
 * The 17 Crystal Shards that aren't placed spawns in a room's entity list: the game's code spawns
 * them (`func_800FCD14`, a Crystal Shard, bank 3 entity 7) when something is done. Their save
 * indexes and where they appear are read from the player's US ROM (`NK4E.0`); the decomp leaves
 * every routine here as asm, so the offsets below were found by searching the ROM for `jal`s to
 * the spawn routine and to the save helper `func_800B9CB4`.
 * - Enemy waves (`enemies`): a bank 8 entity locks the room and sends waves (ovl18,
 *   `func_8021ED3C`). Once every wave is beaten it spawns the shard of its row in the ovl18 table
 *   `D_80229594[21]` (row = the entity's id, `D_8022BC90`), whose address the routine loads with
 *   `lui`/`addiu` at ROM 0x231AF8. Byte 0xC is the save index: 0 is none (`lbu` 0xC then `beqz`
 *   past the spawn, ROM 0x231B34). The float at 0x10 is how far along the path from the entity, in
 *   world units: `func_800F9974` adds it × 0.1 / the node's `Node_Length` to the 0..1 point along
 *   the node, and `Node_Length` is in tenths (Rock Star 1's enemy-wave node: 48 for a 480-long
 *   span). The float at 0x14 is added to the entity's height.
 * - Minibosses (`miniboss`, bank 1: one in each of Pop Star 1-3): the beaten miniboss (ovl10)
 *   drops bank 3 entity 8, whose pickup (ovl7) saves a fixed index per action: 2, 5 or 8, one for
 *   each stage, so the stage's ordinal picks it. It appears where the miniboss falls.
 * - Adeleine (`adeleine`, bank 7 entities 3-5 in action 1: her second room in Rock Star 4, Neo
 *   Star 3 and Shiver Star 3; ovl19 `func_8022054C`, `func_80220B40`, `func_802211A0`) spawns it
 *   with a constant save index: at her own place, or (Rock Star 4) at a constant path node, point
 *   along it and height.
 * The miniboss and Adeleine values are instruction immediates; reading one checks the whole
 * instruction word's top half (opcode and registers), so a different ROM or a wrong offset throws.
 */

const ENEMY_WAVES_BANK = 8;
/* `lui $t1, %hi(D_80229594)` and `addiu $t1, $t1, %lo(D_80229594)` in func_8021ED3C */
const ENEMY_WAVES_TABLE_HI: Immediate = { rom: 0x00231af8, top: 0x3c09 };
const ENEMY_WAVES_TABLE_LO: Immediate = { rom: 0x00231afc, top: 0x2529 };
const ENEMY_WAVES_TABLE_VRAM = 0x80229594;
const OVL18_ROM = 0x002308c0;
const OVL18_VRAM = 0x8021df20;
const ENEMY_WAVES_ROWS = 21;
const ENEMY_WAVES_ROW_BYTES = 28;
const ENEMY_WAVES_SAVE_AT = 0xc;
const ENEMY_WAVES_ALONG_AT = 0x10;
const ENEMY_WAVES_ABOVE_AT = 0x14;

const MINIBOSS_BANK = 1;
/* `addiu $a1, $zero, n` before each `jal func_800B9CB4` in the ovl7 pickup's switch */
const ADDIU_A1 = 0x2405;
const MINIBOSS_SAVE_INDEXES_ROM = [0x00164e20, 0x00164e54, 0x00164e88];

const HELPER_BANK = 7;
const ADELEINE_SHARD_ACTION = 1;

interface Immediate {
    rom: number;
    /** the instruction word's top 16 bits: opcode and registers */
    top: number;
}

interface AdeleineShard {
    save: Immediate;
    /** absent: the shard appears where Adeleine stands */
    fixed?: { node: Immediate; along: Immediate; height: Immediate };
}

const ADELEINE_SHARDS: Readonly<Record<number, AdeleineShard>> = {
    3: {
        save: { rom: 0x00240eac, top: 0x2419 },
        fixed: {
            node: { rom: 0x00240ed8, top: 0x2405 },
            along: { rom: 0x00240edc, top: 0x3c06 },
            height: { rom: 0x00240de4, top: 0x3c01 },
        },
    },
    4: { save: { rom: 0x00241400, top: 0x240b } },
    5: { save: { rom: 0x00241b1c, top: 0x240e } },
};

export type K64ShardSource = 'placed' | 'enemies' | 'miniboss' | 'adeleine';

/** An entity of a bank that can give a shard, as its room's entity list places it. */
export interface K64ShardGiver {
    bankId: number;
    entityId: number;
    action: number;
    nodeIndex: number;
    pos: Vec3;
}

/** Whether an entity can give a shard: an enemy-wave room, a miniboss, or Adeleine in her second room. */
export function canGiveShard(g: K64ShardGiver): boolean {
    if (g.bankId === ENEMY_WAVES_BANK || g.bankId === MINIBOSS_BANK) return true;
    return g.bankId === HELPER_BANK && g.action === ADELEINE_SHARD_ACTION && g.entityId in ADELEINE_SHARDS;
}

function immediate(rom: Rom, { rom: at, top }: Immediate): number {
    const word = rom.view.getUint32(at);
    if (word >>> 16 !== top) {
        throw new Error(`Kirby 64 ROM 0x${at.toString(16)}: expected an instruction 0x${top.toString(16)}xxxx, found 0x${word.toString(16)}`);
    }
    return word & 0xffff;
}

/* a `lui` immediate is the top half of a float constant */
function luiFloat(rom: Rom, at: Immediate): number {
    const view = new DataView(new ArrayBuffer(4));
    view.setUint32(0, immediate(rom, at) << 16);
    return view.getFloat32(0);
}

/** The point `along` (0..1) a path node's knots, by length in (X, Z), at `height`. */
export function pointAlongNode(knots: readonly Vec3[], along: number, height: number): Vec3 {
    const spans = knots.slice(1).map((b, i) => ({ a: knots[i] ?? b, b }));
    const length = (s: { a: Vec3; b: Vec3 }) => Math.hypot(s.b[0] - s.a[0], s.b[2] - s.a[2]);
    let left = along * spans.reduce((sum, s) => sum + length(s), 0);
    for (const [i, span] of spans.entries()) {
        const len = length(span);
        const last = i === spans.length - 1;
        /* on the last span, float drift can leave `left` a hair past its length */
        if ((left <= len || last) && len > 0) {
            const t = Math.min(1, left / len);
            return [span.a[0] + (span.b[0] - span.a[0]) * t, height, span.a[2] + (span.b[2] - span.a[2]) * t];
        }
        left -= len;
    }
    throw new Error(`Kirby 64 path node with ${knots.length} knots has no point ${along} along it`);
}

function enemyWavesTableRom(rom: Rom): number {
    const hi = immediate(rom, ENEMY_WAVES_TABLE_HI);
    const lo = immediate(rom, ENEMY_WAVES_TABLE_LO);
    /* addiu sign-extends its immediate */
    const vram = ((hi << 16) + (lo >= 0x8000 ? lo - 0x10000 : lo)) >>> 0;
    if (vram !== ENEMY_WAVES_TABLE_VRAM) {
        throw new Error(`Kirby 64 enemy-wave routine loads 0x${vram.toString(16)}, not the enemy-wave table 0x${ENEMY_WAVES_TABLE_VRAM.toString(16)}`);
    }
    const at = vram - OVL18_VRAM + OVL18_ROM;
    if (at + ENEMY_WAVES_ROWS * ENEMY_WAVES_ROW_BYTES > rom.bytes.length) {
        throw new Error(`Kirby 64 enemy-wave table at ROM 0x${at.toString(16)} runs past the ROM's end`);
    }
    return at;
}

function enemyWavesShard(rom: Rom, giver: K64ShardGiver): K64ShardPin | null {
    if (giver.entityId >= ENEMY_WAVES_ROWS) throw new Error(`Kirby 64 enemy-wave entity ${giver.entityId} has no row`);
    const row = enemyWavesTableRom(rom) + giver.entityId * ENEMY_WAVES_ROW_BYTES;
    const saveIndex = rom.view.getUint8(row + ENEMY_WAVES_SAVE_AT);
    if (saveIndex === 0) return null;
    const [x, y, z] = giver.pos;
    return {
        saveIndex,
        source: 'enemies',
        nodeIndex: giver.nodeIndex,
        pos: [x, y + rom.view.getFloat32(row + ENEMY_WAVES_ABOVE_AT), z],
        pathOffset: rom.view.getFloat32(row + ENEMY_WAVES_ALONG_AT),
    };
}

function minibossShard(rom: Rom, giver: K64ShardGiver, stageOrdinal: number): K64ShardPin {
    const indexes = MINIBOSS_SAVE_INDEXES_ROM.map(at => immediate(rom, { rom: at, top: ADDIU_A1 }));
    const own = indexes.filter(i => Math.floor(i / SHARDS_PER_STAGE) === stageOrdinal);
    const saveIndex = own[0];
    if (saveIndex === undefined || own.length !== 1) {
        throw new Error(`Kirby 64 miniboss in shard stage ${stageOrdinal}: no single save index in ${indexes.join(', ')}`);
    }
    return { saveIndex, source: 'miniboss', nodeIndex: giver.nodeIndex, pos: giver.pos, pathOffset: 0 };
}

function adeleineShard(
    rom: Rom,
    shard: AdeleineShard,
    givers: readonly K64ShardGiver[],
    rawKnots: ReadonlyMap<number, readonly Vec3[]>,
): K64ShardPin {
    const saveIndex = immediate(rom, shard.save);
    if (!shard.fixed) {
        const giver = givers[0];
        if (!giver || givers.length !== 1) throw new Error(`Kirby 64 room has ${givers.length} shard-giving Adeleines: which gives it?`);
        return { saveIndex, source: 'adeleine', nodeIndex: giver.nodeIndex, pos: giver.pos, pathOffset: 0 };
    }
    const node = immediate(rom, shard.fixed.node);
    const knots = rawKnots.get(node);
    if (!knots) throw new Error(`Kirby 64 Adeleine's shard is on path node ${node}, which the room lacks`);
    const pos = pointAlongNode(knots, luiFloat(rom, shard.fixed.along), luiFloat(rom, shard.fixed.height));
    return { saveIndex, source: 'adeleine', nodeIndex: node, pos, pathOffset: 0 };
}

/** The shards a room's givers spawn, with save indexes and places read from the ROM. */
export function givenShards(
    rom: Rom,
    stageOrdinal: number,
    givers: readonly K64ShardGiver[],
    rawKnots: ReadonlyMap<number, readonly Vec3[]>,
): K64ShardPin[] {
    const shards: K64ShardPin[] = [];
    for (const giver of givers) {
        if (giver.bankId === ENEMY_WAVES_BANK) {
            const shard = enemyWavesShard(rom, giver);
            if (shard) shards.push(shard);
        } else if (giver.bankId === MINIBOSS_BANK) {
            shards.push(minibossShard(rom, giver, stageOrdinal));
        }
    }
    for (const [entityId, shard] of Object.entries(ADELEINE_SHARDS)) {
        const adeleines = givers.filter(
            g => g.bankId === HELPER_BANK && g.action === ADELEINE_SHARD_ACTION && g.entityId === Number(entityId),
        );
        if (adeleines.length > 0) shards.push(adeleineShard(rom, shard, adeleines, rawKnots));
    }
    return shards;
}
