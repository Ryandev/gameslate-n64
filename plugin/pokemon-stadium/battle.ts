import type { Bytes } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { OFFSETS as O, SIZES as Z, SYMBOLS } from './addresses.js';

/*
 * A battle in Pokémon Stadium, from the triage-pokestadium decomp (commit 6995f32).
 *
 * Every battle, in every mode and in the title screen's demo, runs inside one overlay: fragment62
 * ("battle system code" in pokestadium-us.yaml), loaded by FRAGMENT_LOAD_AND_CALL just before the
 * fight and freed after it (29BA0.c), between the team-picking fragments 63 and 64. A loaded
 * fragment's base sits in gFragments[FRAGMENT_ID] (memmap.c), and freeing its pool block clears it
 * (func_80004364 in 3FB0.c), so a non-null slot means "in a battle".
 *
 * The battle's sides live in main RAM, in D_800AE540 (29BA0.h):
 * - unk_1194[side].unk_04 points at the side's Pokémon out now: fragment62's func_84302148 sets
 *   it to &trainer->unk_01C[slot] (the decomp types it as a trainer pointer; the code stores a
 *   party member). func_8002B5C0 clears it to null only when a mode sets up its battles, so from
 *   a mode's second battle on it still names the last battle's Pokémon while the next one loads.
 *   It's read only once fragment62 has set the battle up (setupDone below).
 * - unk_0004[4] are the trainers, unk_01C[6] each trainer's party of unk_func_80026268_arg0.
 * The party struct's fields, named by the code that fills them (22630.c), with the Game Boy
 * struct (pret/pokered's box_struct) it copies from:
 * - unk_00.unk_00: the species, as the national dex number: CalculateStatValue's speciesId,
 *   indexing the base stats in dex order (D_80070F84);
 * - unk_02: the current HP (box_struct's hp, func_80021D9C). The battle reads it live:
 *   func_84308164 returns it for the faint checks (`== 0`) in fragment62_309ED0.c;
 * - unk_24: the level (func_80022338 passes it as CalculateStatValue's level);
 * - unk_26: the maximum HP (CalculateStatValue(STAT_HP, …)), which the game caps at 999.
 */

/* fragment62 links at 0x84300000 (build/pokestadium-us.map: fragment62_TEXT_START = .); its slot
 * is FRAGMENT_ID (include/macros.h): ((vram & 0x0FF00000) >> 0x14) - 0x10 */
const BATTLE_FRAGMENT_VRAM = 0x84300000;
export const BATTLE_FRAGMENT_ID = ((BATTLE_FRAGMENT_VRAM & 0x0ff00000) >>> 20) - 0x10;
/* every fragment's header carries this at Fragment.magic (memmap.h) */
const FRAGMENT_MAGIC = 'FRAGMENT';

/* fragment62's D_8438E7A0 (a static of fragment62_2EA8E0.c), at its offset in the loaded overlay */
const SETUP_FLAG_OFFSET = SYMBOLS.D_8438E7A0 - BATTLE_FRAGMENT_VRAM;

/* D_800AE540's arrays, as 29BA0.h declares them */
const SIDES = 2;
const TRAINERS = 4;
const PARTY_SIZE = 6;
/* unk_D_800AE540_1194.unk_08: up to two trainers a side */
const TRAINERS_PER_SIDE = 2;
/* the flag counts on by one each time func_84300DC0 finds Pokémon newly fainted, which it marks
 * so each counts once: at most every party member of both sides */
const SETUP_FLAG_MAX = 1 + SIDES * TRAINERS_PER_SIDE * PARTY_SIZE;
/* Memmap_RelocateFragment's types (memmap.h): R_MIPS_32, _26, _HI16, _LO16 */
const RELOCATION_TYPES: readonly number[] = [2, 4, 5, 6];

/** Whether fragment62 has set its battle up, from its setup flag D_8438E7A0.
 * - The overlay's .bss starts where its relocation table sits in the loaded image, and
 *   Memmap_RelocateFragment zeroes that stretch (relocOffset to sizeInRam) once it has applied
 *   it: the flag reads a relocation entry while the overlay is still being relocated (the slot in
 *   gFragments is set first), then 0, every load.
 * - func_84301430, the battle's setup, ends with `D_8438E7A0 = 1` (its last store, after it has
 *   rebuilt the parties and set the side pointers); func_84300DC0 adds one per round of faints.
 * Anything else means the read is wrong. */
export function setupDone(flag: number): boolean {
    if (flag >= 1 && flag <= SETUP_FLAG_MAX) return true;
    if (flag === 0 || RELOCATION_TYPES.includes((flag >>> 24) & 0x7f)) return false;
    throw new Error(`Pokémon Stadium: the battle's setup flag reads 0x${(flag >>> 0).toString(16)}, which fragment62 never writes`);
}

/* the game's own limits: 151 species, levels 1-100, CalculateStatValue caps stats at 999 */
const SPECIES_MAX = 151;
const LEVEL_MAX = 100;
const STAT_MAX = 999;

export interface BattlePokemon {
    /** national dex number */
    species: number;
    hp: number;
    maxHp: number;
    level: number;
}

/** Each side's Pokémon out now: side 0 is player 1, side 1 the opponent (player 2 or the COM);
 * null before a side has sent one out, and both null while the battle is still being set up. */
export type Battle = readonly [BattlePokemon | null, BattlePokemon | null];

const sideBase = (side: number) => SYMBOLS.D_800AE540 + O['unk_D_800AE540.unk_1194'] + side * Z.unk_D_800AE540_1194;
const partyBase = SYMBOLS.D_800AE540 + O['unk_D_800AE540.unk_0004'] + O['unk_D_800AE540_0004.unk_01C'];

function readOrThrow(memory: GameMemory, address: number, n: number): Bytes {
    const bytes = memory.read(BigInt(address), n);
    if (!bytes) throw new Error(`Pokémon Stadium: can't read 0x${address.toString(16)} (${n} bytes)`);
    return bytes;
}

/** The party member a side's pointer names; a pointer anywhere but on a party member throws. */
export function partyMemberAt(pointer: number): { trainer: number; slot: number } {
    const offset = pointer - partyBase;
    const trainer = Math.floor(offset / Z.unk_D_800AE540_0004);
    const inTrainer = offset - trainer * Z.unk_D_800AE540_0004;
    const slot = inTrainer / Z.unk_func_80026268_arg0;
    if (trainer < 0 || trainer >= TRAINERS || !Number.isInteger(slot) || slot >= PARTY_SIZE) {
        throw new Error(`Pokémon Stadium: a side's Pokémon pointer 0x${(pointer >>> 0).toString(16)} isn't a party member`);
    }
    return { trainer, slot };
}

function inRange(what: string, value: number, min: number, max: number): number {
    if (value < min || value > max) throw new Error(`Pokémon Stadium: a battle Pokémon's ${what} is ${value}, outside ${min}-${max}`);
    return value;
}

/** A party member's bytes (unk_func_80026268_arg0) as a battle Pokémon, bounded by the game's limits. */
export function pokemonFromBytes(bytes: Bytes): BattlePokemon {
    const maxHp = inRange('maximum HP', bytes.readUInt16BE(O['unk_func_80026268_arg0.unk_26']), 1, STAT_MAX);
    return {
        species: inRange('species', bytes.readUInt8(O['unk_func_80026268_arg0.unk_00.unk_00']), 1, SPECIES_MAX),
        hp: inRange('HP', bytes.readUInt16BE(O['unk_func_80026268_arg0.unk_02']), 0, maxHp),
        maxHp,
        level: inRange('level', bytes.readUInt8(O['unk_func_80026268_arg0.unk_24']), 1, LEVEL_MAX),
    };
}

function readSide(memory: GameMemory, side: number): BattlePokemon | null {
    const pointer = readOrThrow(memory, sideBase(side) + O['unk_D_800AE540_1194.unk_04'], 4).readUInt32BE(0);
    if (pointer === 0) return null;
    partyMemberAt(pointer);
    return pokemonFromBytes(readOrThrow(memory, pointer, Z.unk_func_80026268_arg0));
}

/** The battle on now, or null outside one (menus, team picking, results). */
export function readBattle(memory: GameMemory): Battle | null {
    const slot = SYMBOLS.gFragments + BATTLE_FRAGMENT_ID * Z['struct MemoryMap'] + O['struct MemoryMap.vaddr'];
    const base = readOrThrow(memory, slot, 4).readUInt32BE(0);
    if (base === 0) return null;
    const magic = readOrThrow(memory, base + O['Fragment.magic'], FRAGMENT_MAGIC.length).toString('latin1');
    if (magic !== FRAGMENT_MAGIC) {
        throw new Error(`Pokémon Stadium: the battle fragment's slot points at 0x${base.toString(16)}, which isn't a fragment`);
    }
    const flag = readOrThrow(memory, base + SETUP_FLAG_OFFSET, 4).readInt32BE(0);
    if (!setupDone(flag)) return [null, null];
    return [readSide(memory, 0), readSide(memory, 1)];
}
