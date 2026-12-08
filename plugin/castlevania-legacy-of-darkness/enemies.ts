import type { Bytes, EnemyActor } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { ENEMY_ACTOR as EA, ENEMY_BODY_JOINTS, ENEMY_LIST as EL, ENEMY_TYPES, MODEL_NODE as MN, PLAYER_MODEL as PM } from './addresses.js';
import { COORD_MAX, hex, RAM_END, RAM_START } from './ram.js';

/*
 * The enemies the game itself keeps a list of (addresses.ts `ENEMY_LIST`): each entry's state and
 * actor, and the actor's model position. Only the types checked against the screen are sent
 * (addresses.ts `ENEMY_TYPES`), and only while their entry has the alive bit.
 */

/* an f32 x, y, z */
const POSITION_BYTES = 12;

/** One entry of the game's enemy list, as read. */
export interface CvlodEnemy {
    /* the actor's address: the entry's identity while the list is compacted around it */
    actor: number;
    /* the actor's u16 object id (the s16 OBJ_ID, read unsigned so ids compare as the hex the recomp lists; addresses.ts `ENEMY_TYPES`) */
    type: number;
    /* the entry's state word (addresses.ts `ENEMY_LIST.alive`) */
    state: number;
    /* the model's position, read only for an entry that is shown (`isShown`): the others' models may be gone */
    position: { x: number; y: number; z: number } | null;
}

/** An alive entry of a type checked on screen: the entries sent as dots. */
export const isShown = (e: Pick<CvlodEnemy, 'state' | 'type'>) => (e.state & EL.alive) !== 0 && ENEMY_TYPES.has(e.type);

function checkPointer(what: string, pointer: number, bytes: number): void {
    if (pointer < RAM_START || pointer + bytes > RAM_END) throw new Error(`${what} ${hex(pointer)} is outside RAM`);
}

/*
 * One entry: its state, its actor's id and, if it is shown, its model's position; undefined when a
 * read fails. The ending's entries (state 0x1000, TAS 153000 on) have actors with no model.
 */
function readEntry(memory: GameMemory, list: Bytes, at: number): CvlodEnemy | undefined {
    const state = list.readUInt32BE(at + EL.state);
    const actor = list.readUInt32BE(at + EL.actor);
    checkPointer('enemy actor', actor, EA.readBytes);
    const a = memory.read(BigInt(actor), EA.readBytes);
    if (!a) return undefined;
    const type = a.readUInt16BE(EA.id);
    if (!isShown({ state, type })) return { actor, type, state, position: null };
    const model = a.readUInt32BE(EA.model);
    checkPointer('enemy model', model, PM.position + POSITION_BYTES);
    const depth = ENEMY_BODY_JOINTS.get(type);
    const point = depth === undefined ? model + PM.position : findJointTranslation(memory, model, depth);
    if (point === undefined) return undefined;
    const m = memory.read(BigInt(point), POSITION_BYTES);
    if (!m) return undefined;
    return { actor, type, state, position: { x: m.readFloatBE(0), y: m.readFloatBE(4), z: m.readFloatBE(8) } };
}

/*
 * Where the joint `depth` first children below `model` keeps its matrix's translation (addresses.ts
 * `ENEMY_BODY_JOINTS`); undefined when a read fails. A missing child throws: every node down the
 * chain was there in each frame read.
 */
function findJointTranslation(memory: GameMemory, model: number, depth: number): number | undefined {
    let node = model;
    for (let i = 0; i < depth; i++) {
        const b = memory.read(BigInt(node + MN.child), 4);
        if (!b) return undefined;
        node = b.readUInt32BE(0);
        checkPointer('enemy joint', node, MN.translation + POSITION_BYTES);
    }
    return node + MN.translation;
}

/*
 * The list's entries in use, each actor once; undefined when a read fails. A count past the list's
 * slots throws. A live read can land while the game compacts the list, so an actor can sit in two
 * entries: the first is the one the list keeps.
 */
export function readEnemies(memory: GameMemory): CvlodEnemy[] | undefined {
    const list = memory.read(BigInt(EL.address), EL.entries + EL.slots * EL.entryBytes);
    if (!list) return undefined;
    const count = list.readInt32BE(EL.count);
    if (count < 0 || count > EL.slots) throw new Error(`the enemy list counts ${count}, outside its ${EL.slots} slots`);
    const enemies: CvlodEnemy[] = [];
    const seen = new Set<number>();
    for (let i = 0; i < count; i++) {
        const at = EL.entries + i * EL.entryBytes;
        const actor = list.readUInt32BE(at + EL.actor);
        if (seen.has(actor)) continue;
        seen.add(actor);
        const enemy = readEntry(memory, list, at);
        if (!enemy) return undefined;
        enemies.push(enemy);
    }
    return enemies;
}

/** The alive entries of the checked types, as dots in the room `roomId`. */
export function enemyDots(enemies: readonly CvlodEnemy[], roomId: number): EnemyActor[] {
    return enemies.filter(isShown).map(e => {
        const label = ENEMY_TYPES.get(e.type);
        if (label === undefined || e.position === null) throw new Error(`enemy ${hex(e.actor)} (type ${hex(e.type)}) is shown without a name or a position`);
        const { x, y, z } = e.position;
        for (const v of [x, y, z]) if (!Number.isFinite(v) || Math.abs(v) > COORD_MAX) throw new Error(`enemy ${hex(e.actor)} coordinate ${v} is outside any room`);
        return { id: `enemy-${hex(e.actor)}`, label, x, y, z, roomId };
    });
}
