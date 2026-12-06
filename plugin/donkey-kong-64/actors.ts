/*! Derived from Unstripped/decomp_dk64 (CC0 1.0, its contributors), with actor names from Isotarge/ScriptHawk (MIT, Copyright (c) 2022 Isaac Miell); see THIRD_PARTY_NOTICES.md */
import type { Bytes, EnemyActor, NpcActor } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { OFFSETS as O, SYMBOLS as S } from './addresses.js';

/*
 * The live actors: gActorTable, every actor the game has allocated (src/global/7CA80_actor_manager.c).
 * actorAllocate heap-allocates each Actor and actorTableInsert appends its pointer, then
 * actorTableSort sorts the words ascending in place and recounts gActorTableCount (an s16) up to
 * the first -1; actorFreeImmediate's actorTableRemove writes -1 over the freed actor's word and
 * sorts again. gActiveActors, the 64-entry update list beside it, leaves out actors taken off the
 * update list (actorDeregisterActive), so it isn't read. Struct offsets come from the probe; the
 * names come from ScriptHawk (below), checked against the ROM's placements (actors.test.ts).
 */

/* actorTableInsert faults past 256 words, and gActorTableCount sits right after them */
export const ACTOR_TABLE_CAPACITY = 256;
/* gActorUpdateFuncs[345] (7BBD0_actor_collision.c): the update loop indexes it by actorType, so
 * no live actor's type is past it */
export const ACTOR_TYPE_COUNT = 345;
/* one read per actor, from instanceId through yaw */
const WINDOW_START = O['Actor.instanceId'];
const WINDOW_BYTES = O['Actor.yaw'] + 2 - WINDOW_START;
/* yaw is a 12-bit angle, as the player's (source.ts) */
const YAW_TURN = 4096;
/* a sample is retried when the game changed the table between its reads */
const ACTOR_READ_ATTEMPTS = 3;
/* the samples since the game last changed the table, steady but impossible, that make it no
 * tear: one alone may be an actor the game was still writing */
const STEADY_ODD_SAMPLES = 2;
/* KSEG0 RDRAM, with the Expansion Pak's 8 MB the game needs */
const RDRAM_START = 0x80000000;
const RDRAM_END = 0x80800000;

/** One allocated actor, as read. */
export interface Dk64ActorSlot {
    /** Actor.instanceId: gActorNextInstanceId at its allocation, counted from 0 at each map load (actorInit) */
    instanceId: number;
    actorType: number;
    x: number;
    y: number;
    z: number;
    /** the 12-bit yaw, 0-4095 */
    yaw: number;
}

/*
 * The characters shown on the map, by actor type. Names come from ScriptHawk's DK64 module
 * (github.com/Isotarge/ScriptHawk, games/dk64.lua, MIT), a lead: every placed one was checked
 * against the US ROM's own placements (actors.test.ts), and where the decomp names a type the two
 * agree (the five kongs to free, the three shops, Army Dillo, the Kasplats as
 * ACTOR_KONG_ITEM_ENEMY_*), except for the bosses, settled by the boss maps that place them: the
 * decomp's ACTOR_DOGADON (294) is placed only on K. Rool's Tiny fight, and 236 on both Dogadon
 * maps. Everything else the table holds (collectibles, barrels, projectiles, controllers,
 * scenery) is left out.
 */
export const ENEMIES: ReadonlyMap<number, string> = new Map([
    [175, 'Kaboom'],
    [178, 'Beaver'],
    [212, 'Gold Beaver'],
    [180, 'Krash'],
    [181, 'Book'],
    [182, 'Klobber'],
    [183, 'Zinger'],
    [206, 'Zinger'],
    [185, 'Army Dillo'],
    [187, 'Klump'],
    [204, 'Mad Jack'],
    [205, 'Klaptrap'],
    [208, 'Purple Klaptrap'],
    [209, 'Red Klaptrap'],
    [211, 'Skeleton Klaptrap'],
    [328, 'Klaptrap'],
    [331, 'Klaptrap'],
    [216, 'Puftoss'],
    [224, 'Mushroom Man'],
    [235, 'Robo-Kremling'],
    [236, 'Dogadon'],
    [238, 'Kremling'],
    [186, 'Kremling'],
    [241, 'Kasplat (Donkey)'],
    [242, 'Kasplat (Diddy)'],
    [243, 'Kasplat (Lanky)'],
    [244, 'Kasplat (Tiny)'],
    [245, 'Kasplat (Chunky)'],
    [251, 'Spider'],
    [276, 'Spiderling'],
    [259, 'Guard'],
    [261, 'Robo-Zinger'],
    [262, 'Krossbones'],
    [267, 'Shuri'],
    [268, 'Gimpfish'],
    [269, 'Mr. Dice'],
    [271, 'Mr. Dice'],
    [270, 'Sir Domino'],
    [273, 'Fireball'],
    [281, 'K. Rool'],
    [292, 'K. Rool'],
    [293, 'K. Rool'],
    [294, 'K. Rool'],
    [295, 'K. Rool'],
    [227, "K. Rool's foot"],
    [285, 'Bat'],
    [286, 'Giant Clam'],
    [288, 'Tomato'],
    [164, 'Ice Tomato'],
    [289, 'Kritter-in-a-Sheet'],
    [290, 'Puftup'],
    [291, 'Kosha'],
    [340, 'Bug'],
    [330, 'Bug'],
]);

export const NPCS: ReadonlyMap<number, string> = new Map([
    [196, 'Donkey Kong'],
    [197, 'Diddy Kong'],
    [198, 'Lanky Kong'],
    [199, 'Tiny Kong'],
    [200, 'Chunky Kong'],
    [189, 'Cranky'],
    [190, 'Funky'],
    [191, 'Candy'],
    [184, 'Snide'],
    [226, 'Troff'],
    [234, 'Scoff'],
    [275, 'K. Lumsy'],
    [163, 'Banana Fairy'],
    [248, 'Banana Fairy'],
    [195, 'Squawks'],
    [233, 'Squawks'],
    [249, 'Squawks'],
    [277, 'Squawks'],
    [192, 'Beetle'],
    [193, 'Mermaid'],
    [194, 'Vulture'],
    [207, 'Vulture'],
    [201, 'Llama'],
    [247, 'Seal'],
    [308, 'Seal'],
    [250, 'Owl'],
    [252, 'Rabbit'],
    [272, 'Rabbit'],
]);

/** The map's actors: enemies and NPCs the tables name, keyed by instance id (each allocation's own). */
export function dk64Actors(slots: readonly Dk64ActorSlot[]): { enemies: EnemyActor[]; npcs: NpcActor[] } {
    const enemies: EnemyActor[] = [];
    const npcs: NpcActor[] = [];
    for (const slot of slots) {
        const dot = (label: string) => ({
            id: `actor-${slot.instanceId}`,
            label,
            x: slot.x,
            y: slot.y,
            z: slot.z,
            headingDeg: (slot.yaw * 360) / YAW_TURN,
        });
        const enemy = ENEMIES.get(slot.actorType);
        if (enemy !== undefined) enemies.push(dot(enemy));
        const npc = NPCS.get(slot.actorType);
        if (npc !== undefined) npcs.push(dot(npc));
    }
    return { enemies, npcs };
}

const inRdram = (address: number) => address >= RDRAM_START && address < RDRAM_END;
const hex = (n: number) => `0x${n.toString(16)}`;

function readSlot(window: Bytes): Dk64ActorSlot {
    const at = (field: number) => field - WINDOW_START;
    return {
        instanceId: window.readInt32BE(at(O['Actor.instanceId'])),
        actorType: window.readUInt32BE(at(O['Actor.actorType'])),
        x: window.readFloatBE(at(O['Actor.x'])),
        y: window.readFloatBE(at(O['Actor.y'])),
        z: window.readFloatBE(at(O['Actor.z'])),
        yaw: window.readUInt16BE(at(O['Actor.yaw'])) % YAW_TURN,
    };
}

/* what is wrong with the table, if anything: a word no sorted table of live actors holds */
function tableProblem(pointers: readonly number[]): string | null {
    for (const [index, pointer] of pointers.entries()) {
        if (!inRdram(pointer)) return `word ${index} is ${hex(pointer)}, outside RDRAM`;
        const before = pointers[index - 1];
        if (before !== undefined && pointer <= before) return `word ${index} (${hex(pointer)}) doesn't follow ${hex(before)} in order`;
    }
    return null;
}

/* what is wrong with the actors, if anything: a value no live actor holds */
function slotsProblem(slots: readonly Dk64ActorSlot[]): string | null {
    const seen = new Set<number>();
    for (const [index, slot] of slots.entries()) {
        if (![slot.x, slot.y, slot.z].every(Number.isFinite)) return `actor ${index} has no finite position`;
        if (slot.actorType >= ACTOR_TYPE_COUNT) return `actor ${index} has type ${slot.actorType}, past gActorUpdateFuncs' ${ACTOR_TYPE_COUNT}`;
        if (slot.instanceId < 0) return `actor ${index} has instance id ${slot.instanceId}, below the first (0)`;
        if (seen.has(slot.instanceId)) return `actor ${index} shares instance id ${slot.instanceId} with an earlier actor`;
        seen.add(slot.instanceId);
    }
    return null;
}

/* actorTableClear fills the table with -1, and actorTableSort counts up to the first one */
const END_WORD = 0xffffffff;

interface Table {
    count: number;
    pointers: number[];
    /** the word at index `count`, the -1 that ends a table below capacity; null for a full or impossible count */
    end: number | null;
}

function readTable(memory: GameMemory): Table {
    const head = memory.read(BigInt(S.gActorTableCount), 2);
    if (!head) throw new Error("DK64's gActorTableCount doesn't read");
    const count = head.readInt16BE(0);
    if (count < 0 || count > ACTOR_TABLE_CAPACITY) return { count, pointers: [], end: null };
    const ended = count < ACTOR_TABLE_CAPACITY;
    const words = memory.read(BigInt(S.gActorTable), (ended ? count + 1 : count) * 4);
    if (!words) throw new Error(`DK64's ${count}-word gActorTable doesn't read`);
    return {
        count,
        pointers: Array.from({ length: count }, (_, i) => words.readUInt32BE(i * 4)),
        end: ended ? words.readUInt32BE(count * 4) : null,
    };
}

const sameTable = (a: Table, b: Table) => a.count === b.count && a.end === b.end && a.pointers.every((p, i) => p === b.pointers[i]);

type Sample = { kind: 'read'; slots: Dk64ActorSlot[] } | { kind: 'moved' } | { kind: 'odd'; why: string };

function readSlots(memory: GameMemory, pointers: readonly number[]): Dk64ActorSlot[] {
    return pointers.map(pointer => {
        const window = memory.read(BigInt(pointer + WINDOW_START), WINDOW_BYTES);
        if (!window) throw new Error(`DK64's actor at ${hex(pointer)} doesn't read`);
        return readSlot(window);
    });
}

function sampleOnce(memory: GameMemory): Sample {
    const table = readTable(memory);
    let slots: Dk64ActorSlot[] = [];
    let why: string | null = null;
    if (table.count < 0 || table.count > ACTOR_TABLE_CAPACITY) {
        why = `holds ${table.count} actors, outside 0-${ACTOR_TABLE_CAPACITY}`;
    } else {
        /* actorTableSort zeroes the count and counts back up: a read inside that loop sees a
         * short count whose next word is a live pointer, not the -1 */
        why = table.end !== null && table.end !== END_WORD ? `word ${table.count} past the count is ${hex(table.end)}, not the -1 that ends it` : tableProblem(table.pointers);
        if (why === null) {
            slots = readSlots(memory, table.pointers);
            why = slotsProblem(slots);
        }
    }
    if (!sameTable(table, readTable(memory))) return { kind: 'moved' };
    return why === null ? { kind: 'read', slots } : { kind: 'odd', why };
}

/**
 * The allocated actors, sampled like a seqlock: the count and the table (with the -1 after it),
 * each actor, then the count and the table again. A sample the game changed under it (an allocation or a free, which
 * re-sort the table) or one with an impossible value (a table mid-sort, an actor still being
 * written) is retried. Throws when the samples since the table last changed were all impossible,
 * at least two of them; otherwise, out of attempts, the actors are unknown (null).
 */
export function readActorSlots(memory: GameMemory): Dk64ActorSlot[] | null {
    let sinceMove: string[] = [];
    for (let attempt = 0; attempt < ACTOR_READ_ATTEMPTS; attempt++) {
        const sample = sampleOnce(memory);
        if (sample.kind === 'read') return sample.slots;
        sinceMove = sample.kind === 'moved' ? [] : [...sinceMove, sample.why];
    }
    const last = sinceMove[sinceMove.length - 1];
    if (sinceMove.length >= STEADY_ODD_SAMPLES && last !== undefined) throw new Error(`DK64's actor table ${last}`);
    memory.log?.(`actors unknown this poll: the actor table ${last ?? `changed under ${ACTOR_READ_ATTEMPTS} samples`}`);
    return null;
}
