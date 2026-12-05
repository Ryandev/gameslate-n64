import type { EnemyActor, NpcActor } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { PM64_SPRITES } from './sprites.js';

/*
 * Paper Mario field actors from `gWorldNpcList` and `gCurrentEncounter` (`npc.c`, `encounter.c`).
 * Every spawned room NPC/enemy creates an `Npc` in `gWorldNpcList`; `gCurrentEncounter` pairs each
 * `Enemy.npcID` with its `ENEMY_FLAG_*` bits (`!(flags & ENEMY_FLAG_PASSIVE)` means touching it
 * triggers a battle). Hidden, partner, and `NPC_DISPOSE_LOCATION` (`y = -1000`) entries are omitted.
 */

const RAM_START = 0x80000000;
const RAM_END = 0x80800000;
const MAX_ENCOUNTERS = 24;
const MAX_ENCOUNTER_ENEMIES = 16;
const NPC_READ_BYTES = O['Npc.hideAlpha'] + 1;
const ENEMY_READ_BYTES = O['Enemy.npcID'] + 2;
const DISPOSE_FLOOR_Y = -500;
const MAX_WORLD_XZ = 10000;

const inRam = (ptr: number): boolean => ptr >= RAM_START && ptr < RAM_END && (ptr & 3) === 0;
const at = (address: number) => BigInt(address);

export interface Pm64RawNpc {
    slot: number;
    npcId: number;
    flags: number;
    spriteIndex: number;
    alpha: number;
    hideAlpha: number;
    pos: [number, number, number];
    yawDeg: number;
    hostile: boolean;
}

const HIDDEN_NPC_FLAGS =
    C.NPC_FLAG_INVISIBLE |
    C.NPC_FLAG_INACTIVE |
    C.NPC_FLAG_SUSPENDED |
    C.NPC_FLAG_HAS_NO_SPRITE |
    C.NPC_FLAG_PARTNER;

const round1 = (v: number): number => Math.round(v * 10) / 10;

export function classifyPm64Npcs(
    npcs: readonly Pm64RawNpc[],
    roomId: number,
): { enemies: EnemyActor[]; npcs: NpcActor[] } {
    const enemies: EnemyActor[] = [];
    const outNpcs: NpcActor[] = [];
    for (const n of npcs) {
        if ((n.flags & C.NPC_FLAG_ENABLED) === 0) continue;
        if ((n.flags & HIDDEN_NPC_FLAGS) !== 0) continue;
        if (n.alpha === 0 || n.hideAlpha === 0) continue;
        const [x, y, z] = n.pos;
        if (
            !Number.isFinite(x) ||
            !Number.isFinite(y) ||
            !Number.isFinite(z) ||
            !Number.isFinite(n.yawDeg) ||
            y <= DISPOSE_FLOOR_Y ||
            Math.abs(x) > MAX_WORLD_XZ ||
            Math.abs(z) > MAX_WORLD_XZ
        ) {
            continue;
        }
        const spriteName = PM64_SPRITES[n.spriteIndex] || (n.hostile ? 'Enemy' : 'NPC');
        const actor = {
            id: `npc_${n.slot}`,
            label: spriteName,
            x: round1(x),
            y: round1(y),
            z: round1(z),
            headingDeg: round1(((n.yawDeg % 360) + 360) % 360),
            roomId,
        };
        if (n.hostile) enemies.push(actor);
        else outNpcs.push(actor);
    }
    return { enemies, npcs: outNpcs };
}

function readHostileNpcIds(memory: GameMemory, area: number, map: number): Set<number> {
    const hostile = new Set<number>();
    const headerBytes = O['EncounterStatus.encounterList'] + MAX_ENCOUNTERS * 4;
    const enc = memory.read(at(S.gCurrentEncounter), headerBytes);
    if (!enc) return hostile;
    const curArea = enc.readInt8(O['EncounterStatus.curAreaIndex']);
    const curMap = enc.readUInt8(O['EncounterStatus.curMapIndex']);
    const numEncounters = enc.readInt8(O['EncounterStatus.numEncounters']);
    if (curArea !== area || curMap !== map || numEncounters <= 0 || numEncounters > MAX_ENCOUNTERS) {
        return hostile;
    }
    for (let i = 0; i < numEncounters; i++) {
        const encPtr = enc.readUInt32BE(O['EncounterStatus.encounterList'] + i * 4);
        if (!inRam(encPtr)) continue;
        const group = memory.read(at(encPtr), SIZES.Encounter);
        if (!group) continue;
        const count = group.readInt32BE(O['Encounter.count']);
        if (count <= 0 || count > MAX_ENCOUNTER_ENEMIES) continue;
        for (let j = 0; j < count; j++) {
            const enemyPtr = group.readUInt32BE(O['Encounter.enemy'] + j * 4);
            if (!inRam(enemyPtr)) continue;
            const enemy = memory.read(at(enemyPtr), ENEMY_READ_BYTES);
            if (!enemy) continue;
            const flags = enemy.readInt32BE(O['Enemy.flags']);
            if ((flags & (C.ENEMY_FLAG_PASSIVE | C.ENEMY_FLAG_SKIP_BATTLE)) === 0) {
                hostile.add(enemy.readInt16BE(O['Enemy.npcID']));
            }
        }
    }
    return hostile;
}

export function readWorldNpcs(memory: GameMemory, area: number, map: number): Pm64RawNpc[] {
    const list = memory.read(at(S.gWorldNpcList), C.MAX_NPCS * 4);
    if (!list) return [];
    const hostileIds = readHostileNpcIds(memory, area, map);
    const out: Pm64RawNpc[] = [];
    for (let slot = 0; slot < C.MAX_NPCS; slot++) {
        const ptr = list.readUInt32BE(slot * 4);
        if (!inRam(ptr)) continue;
        const b = memory.read(at(ptr), NPC_READ_BYTES);
        if (!b) continue;
        const npcId = b.readInt8(O['Npc.npcID']);
        const curAnim = b.readUInt32BE(O['Npc.curAnim']);
        const p = O['Npc.pos'];
        out.push({
            slot,
            npcId,
            flags: b.readInt32BE(O['Npc.flags']),
            spriteIndex: (curAnim >>> 16) & 0xff,
            alpha: b.readUInt8(O['Npc.alpha']),
            hideAlpha: b.readUInt8(O['Npc.hideAlpha']),
            pos: [b.readFloatBE(p), b.readFloatBE(p + 4), b.readFloatBE(p + 8)],
            yawDeg: b.readFloatBE(O['Npc.yaw']),
            hostile: hostileIds.has(npcId),
        });
    }
    return out;
}
