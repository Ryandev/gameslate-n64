/*! Derived from banjo.decomp/banjo-kazooie (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import type { Bytes, EnemyActor, NpcActor } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';

/*
 * The live actors: suBaddieActorArray (code_9E370.c), a heap ActorArray of `cnt` Actors packed
 * from slot 0 (actor_new appends, __actor_free moves the last actor into the freed slot). Its
 * layout is offsetof/sizeof from the probe (ActorArray.cnt 0, data 8; Actor 0x180, position 4).
 * Two bitfields share the word at Actor + 0x44, read as actorArray_findActorFromActorId's
 * compiled code reads them (llvm-objdump -dr code_9E370.c.o): the actor id, modelCacheIndex, is
 * `(w << 8) >>> 22` (bits 23-14), and despawn_flag is `w << 28` tested for sign (bit 3).
 */

/* the array itself grows without limit (actor_new reallocs it), but every actor takes a marker
 * from a pool of 0xE0 (func_803329AC, code_A5BC0.c), so no more actors than that can live */
export const ACTOR_CAPACITY = 0xe0;
/* Actor + 0x44 holds unk44_31:8, modelCacheIndex:10, unk44_14:10, despawn_flag:1, ... */
const ACTOR_FLAGS_WORD = 0x44;
const ACTOR_ID_SHIFT = 14;
const ACTOR_ID_MASK = 0x3ff;
const DESPAWN_BIT = 1 << 3;
/* the highest actor_e the decomp defines; no ActorInfo names a higher id */
const LAST_ACTOR_ID = C.ACTOR_3CB_UNKNOWN;
/* a sample is retried when the game moved the array between its reads */
const ACTOR_READ_ATTEMPTS = 3;
/* KSEG0 RDRAM, with the Expansion Pak's 8 MB */
const RDRAM_START = 0x80000000;
const RDRAM_END = 0x80800000;

/** One used slot of the actor array. */
export interface BkActorSlot {
    /** the actor's ActorMarker, a guest address */
    marker: number;
    actorId: number;
    /** marker_despawn sets it; the actor is freed at the end of the frame (func_803283D4) */
    despawned: boolean;
    x: number;
    y: number;
    z: number;
}

/* the characters shown on the map, by actor_e; everything else the array holds (collectibles,
 * switches, doors, effects, controllers) is left out */
export const ENEMIES: ReadonlyMap<number, string> = new Map([
    [C.ACTOR_4_BIGBUTT, 'Bigbutt'],
    [C.ACTOR_E_SMALL_BULL, 'Bigbutt'],
    [C.ACTOR_5_TERMITE, 'Ticker'],
    [C.ACTOR_6_GRUBLIN, 'Grublin'],
    [C.ACTOR_8_CONGA, 'Conga'],
    [C.ACTOR_56_SHRAPNEL, 'Shrapnel'],
    [C.ACTOR_67_SNIPPET, 'Snippet'],
    [C.ACTOR_F2_BLACK_SNIPPET, 'Black Snippet'],
    [C.ACTOR_F5_MUTIE_SNIPPET, 'Mutie Snippet'],
    [C.ACTOR_68_SNACKER, 'Snacker'],
    [C.ACTOR_69_CLAM, 'Clam'],
    [C.ACTOR_CA_TEEHEE, 'Tee-hee'],
    [C.ACTOR_3C1_PURPLE_TEEHEE, 'Tee-hee'],
    [C.ACTOR_117_NIPPER, 'Nipper'],
    [C.ACTOR_118_GRABBA, 'Grabba'],
    [C.ACTOR_11C_HISTUP, 'Histup'],
    [C.ACTOR_120_SLAPPA, 'Slappa'],
    [C.ACTOR_124_SIR_SLUSH, 'Sir Slush'],
    [C.ACTOR_133_FLIBBIT_RED, 'Flibbit'],
    [C.ACTOR_137_FLIBBIT_YELLOW, 'Flibbit'],
    [C.ACTOR_134_BUZZBOMB, 'Buzzbomb'],
    [C.ACTOR_163_BAT, 'Bat'],
    [C.ACTOR_164_COLLYWOBBLE_THE_CAULIFLOWER_A, 'Colliwobble'],
    [C.ACTOR_36D_COLLYWOBBLE_B, 'Colliwobble'],
    [C.ACTOR_165_BAWL_THE_ONION_A, 'Bawl'],
    [C.ACTOR_36E_BAWL_THE_ONION_B, 'Bawl'],
    [C.ACTOR_166_TOPPER_THE_CARROT_A, 'Topper'],
    [C.ACTOR_36F_TOPPER_THE_CARROT_B, 'Topper'],
    [C.ACTOR_16F_QUARRIE, 'Quarrie'],
    [C.ACTOR_1C6_GRIMLET, 'Grimlet'],
    [C.ACTOR_1CC_GRILLE_CHOMPA, 'Grille Chompa'],
    [C.ACTOR_381_PORTRAIT_CHOMPA, 'Portrait Chompa'],
    [C.ACTOR_1E9_SNARE_BEAR, 'Snarebear'],
    [C.ACTOR_28A_CLANKER_WHIPCRACK, 'Whipcrack'],
    [C.ACTOR_30F_WHIPCRACK, 'Whipcrack'],
    [C.ACTOR_29B_ZUBBA, 'Zubba'],
    [C.ACTOR_29F_CLUCKER, 'Clucker'],
    [C.ACTOR_337_TWINKLY_MUNCHER, 'Twinkly Muncher'],
    [C.ACTOR_34E_LIMBO, 'Limbo'],
    [C.ACTOR_34F_MUMMUM, 'Mum-mum'],
    [C.ACTOR_350_SEAMAN_GRUBLIN, 'Seaman Grublin'],
    [C.ACTOR_375_GRUBLIN_HOOD, 'Grublin Hood'],
    [C.ACTOR_380_SCARAB_BEETLE, 'Scarab Beetle'],
    [C.ACTOR_367_GRUNTLING_RED, 'Gruntling'],
    [C.ACTOR_3BF_GRUNTLING_BLUE, 'Gruntling'],
    [C.ACTOR_3C0_GRUNTLING_BLACK, 'Gruntling'],
    [C.ACTOR_38B_GRUNTILDA_FINAL_BOSS, 'Gruntilda'],
]);

export const NPCS: ReadonlyMap<number, string> = new Map([
    [C.ACTOR_7_MUMBO, 'Mumbo Jumbo'],
    [C.ACTOR_12B_TUTORIAL_BOTTLES, 'Bottles'],
    [C.ACTOR_37A_BOTTLES, 'Bottles'],
    [C.ACTOR_5E_JINJO_YELLOW, 'Yellow Jinjo'],
    [C.ACTOR_5F_JINJO_ORANGE, 'Orange Jinjo'],
    [C.ACTOR_60_JINJO_BLUE, 'Blue Jinjo'],
    [C.ACTOR_61_JINJO_PINK, 'Pink Jinjo'],
    [C.ACTOR_62_JINJO_GREEN, 'Green Jinjo'],
    [C.ACTOR_F_CHIMPY, 'Chimpy'],
    [C.ACTOR_1E_LEAKY, 'Leaky'],
    [C.ACTOR_E6_GLOOP, 'Gloop'],
    [C.ACTOR_E8_TANKTUP, 'Tanktup'],
    [C.ACTOR_115_BLUBBER, 'Blubber'],
    [C.ACTOR_11B_RUBEE, 'Rubee'],
    [C.ACTOR_12E_GOBI_1, 'Gobi'],
    [C.ACTOR_131_GOBI_2, 'Gobi'],
    [C.ACTOR_135_GOBI_3, 'Gobi'],
    [C.ACTOR_29E_CCW_GOBI, 'Gobi'],
    [C.ACTOR_132_TRUNKER, 'Trunker'],
    [C.ACTOR_13A_MR_VILE, 'Mr. Vile'],
    [C.ACTOR_147_ANCIENT_ONE, 'Ancient One'],
    [C.ACTOR_160_BOGGY_1, 'Boggy'],
    [C.ACTOR_C8_BOGGY_2, 'Boggy'],
    [C.ACTOR_1EA_POLAR_BEAR_CUB_BLUE, 'Polar bear cub'],
    [C.ACTOR_1EB_POLAR_BEAR_CUB_GREEN, 'Polar bear cub'],
    [C.ACTOR_1EC_POLAR_BEAR_CUB_RED, 'Polar bear cub'],
    [C.ACTOR_1F3_WOZZA, 'Wozza'],
    [C.ACTOR_33F_WOZZA_IN_CAVE, 'Wozza'],
    [C.ACTOR_1F7_JINXY, 'Jinxy'],
    [C.ACTOR_1C8_SNORKEL, 'Snorkel'],
    [C.ACTOR_27A_TIPTUP, 'Tiptup'],
    [C.ACTOR_2A1_EEYRIE_BABY, 'Eyrie'],
    [C.ACTOR_2A3_EEYRIE_ADULT, 'Eyrie'],
    [C.ACTOR_2A8_NABNUT, 'Nabnut'],
    [C.ACTOR_2AA_GNAWTY_SWIMMING, 'Gnawty'],
    [C.ACTOR_2AB_GNAWTY_SUMMER, 'Gnawty'],
    [C.ACTOR_31A_INDOORS_GNAWTY, 'Gnawty'],
    [C.ACTOR_348_BRENTILDA, 'Brentilda'],
    [C.ACTOR_37F_LOGGO, 'Loggo'],
]);

/** The map's actors: enemies and NPCs the tables name, less those despawning. Each is keyed by
 * its marker (a pooled struct the actor keeps when __actor_free moves it into a freed slot). */
export function bkActors(slots: readonly BkActorSlot[]): { enemies: EnemyActor[]; npcs: NpcActor[] } {
    const enemies: EnemyActor[] = [];
    const npcs: NpcActor[] = [];
    for (const slot of slots) {
        if (slot.despawned) continue;
        const dot = (label: string) => ({ id: `actor-${slot.marker.toString(16)}`, label, x: slot.x, y: slot.y, z: slot.z });
        const enemy = ENEMIES.get(slot.actorId);
        if (enemy !== undefined) enemies.push(dot(enemy));
        const npc = NPCS.get(slot.actorId);
        if (npc !== undefined) npcs.push(dot(npc));
    }
    return { enemies, npcs };
}

function readSlot(bytes: Bytes, index: number): BkActorSlot {
    const at = index * SIZES.Actor;
    const flags = bytes.readUInt32BE(at + ACTOR_FLAGS_WORD);
    const position = at + O['Actor.position'];
    return {
        marker: bytes.readUInt32BE(at + O['Actor.marker']),
        actorId: (flags >>> ACTOR_ID_SHIFT) & ACTOR_ID_MASK,
        despawned: (flags & DESPAWN_BIT) !== 0,
        x: bytes.readFloatBE(position),
        y: bytes.readFloatBE(position + 4),
        z: bytes.readFloatBE(position + 8),
    };
}

/* what is wrong with a slot, if anything: a value no live actor can hold */
function slotProblem(slot: BkActorSlot, index: number): string | null {
    if (![slot.x, slot.y, slot.z].every(Number.isFinite)) return `slot ${index} has no finite position`;
    if (slot.actorId > LAST_ACTOR_ID) return `slot ${index} has actor id 0x${slot.actorId.toString(16)}, past actor_e's last (0x${LAST_ACTOR_ID.toString(16)})`;
    return null;
}

const inRdram = (address: number) => address >= RDRAM_START && address < RDRAM_END;

/*
 * Every live actor holds its own marker. Two slots sharing one is a copy caught mid-move:
 * __actor_free copies the last actor into the freed slot before it lowers cnt, and never clears
 * the old slot, which actor_new then counts before writing it.
 */
function markerProblem(slots: readonly BkActorSlot[]): string | null {
    const seen = new Set<number>();
    for (const [index, slot] of slots.entries()) {
        if (!inRdram(slot.marker)) return `slot ${index} has marker 0x${slot.marker.toString(16)}, outside RDRAM`;
        if (seen.has(slot.marker)) return `slot ${index} shares marker 0x${slot.marker.toString(16)} with an earlier slot`;
        seen.add(slot.marker);
    }
    return null;
}

interface ArrayHead {
    array: number;
    count: number;
    capacity: number;
}

function readHead(memory: GameMemory): ArrayHead {
    const pointer = memory.read(BigInt(S.suBaddieActorArray), 4);
    if (!pointer) throw new Error("Banjo-Kazooie's suBaddieActorArray doesn't read");
    const array = pointer.readUInt32BE(0);
    /* NULL until actor_new's first spawn in a map, and again once actorArray_free runs */
    if (array === 0) return { array, count: 0, capacity: 0 };
    if (!inRdram(array)) throw new Error(`Banjo-Kazooie's actor array at 0x${array.toString(16)} is outside RDRAM`);
    const header = memory.read(BigInt(array), SIZES.ActorArray);
    if (!header) throw new Error(`Banjo-Kazooie's actor array at 0x${array.toString(16)} doesn't read`);
    return { array, count: header.readInt32BE(O['ActorArray.cnt']), capacity: header.readInt32BE(O['ActorArray.max_cnt']) };
}

type Sample = { kind: 'read'; slots: BkActorSlot[] } | { kind: 'moved' } | { kind: 'odd'; why: string };

function sampleOnce(memory: GameMemory): Sample {
    const head = readHead(memory);
    const { array, count, capacity } = head;
    let slots: BkActorSlot[] = [];
    let why: string | null = null;
    if (count < 0 || count > capacity || count > ACTOR_CAPACITY) {
        why = `holds ${count} of ${capacity}, past the ${ACTOR_CAPACITY} markers an actor needs`;
    } else if (count > 0) {
        const data = memory.read(BigInt(array + O['ActorArray.data']), count * SIZES.Actor);
        if (!data) throw new Error(`Banjo-Kazooie's ${count} actors at 0x${array.toString(16)} don't read`);
        slots = Array.from({ length: count }, (_, index) => readSlot(data, index));
        why = slots.map(slotProblem).find(p => p !== null) ?? markerProblem(slots);
    }
    if (array === 0) return { kind: 'read', slots };
    const again = readHead(memory);
    if (again.array !== array || again.count !== count || again.capacity !== capacity) return { kind: 'moved' };
    return why === null ? { kind: 'read', slots } : { kind: 'odd', why };
}

/* the samples since the game last moved the array, steady but impossible, that make it no tear:
 * one alone may be a slot the game was still writing */
const STEADY_ODD_SAMPLES = 2;

/**
 * The used slots of the actor array, sampled like a seqlock: the pointer and header, the slots,
 * then the pointer and header again. A sample the game changed under it (actor_new counts a slot
 * before writing it, a realloc moves the array), or one with an impossible value (a slot still
 * being written or copied), is retried. Throws when the samples since the array last moved were
 * all impossible, at least two of them; otherwise, out of attempts, the actors are unknown (null).
 */
export function readActorSlots(memory: GameMemory): BkActorSlot[] | null {
    let sinceMove: string[] = [];
    for (let attempt = 0; attempt < ACTOR_READ_ATTEMPTS; attempt++) {
        const sample = sampleOnce(memory);
        if (sample.kind === 'read') return sample.slots;
        sinceMove = sample.kind === 'moved' ? [] : [...sinceMove, sample.why];
    }
    const last = sinceMove[sinceMove.length - 1];
    if (sinceMove.length >= STEADY_ODD_SAMPLES && last !== undefined) throw new Error(`Banjo-Kazooie's actor array ${last}`);
    memory.log?.(`actors unknown this poll: the actor array changed under ${ACTOR_READ_ATTEMPTS} samples`);
    return null;
}
