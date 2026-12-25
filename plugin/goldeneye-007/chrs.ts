import type { GameMemory } from '@gameslate/sdk/plugin';
import type { PlacedActor } from '@gameslate/sdk';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { enemyFight, type GeFighter } from './enemy-health.js';

/*
 * The stage's characters: g_ChrSlots[g_NumChrSlots] (chr.c), a slot in use when its model is set
 * (chrFindByLiteralId and the other walks skip a NULL model). Each one's place is its prop's
 * pos, and its room the stand tile under it (prop->stan->room), as for Bond. Offsets from the
 * probe (tools/ge-addresses.json), checked in the compiled code: chrFindByLiteralId steps 0x1DC
 * (sizeof ChrRecord) and tests lw 28 (model); chrGetDistanceToBond loads lw 24 (prop) then
 * lwc1 8/12/16 (pos); chrTestHit compares lb 7 (actiontype, a bitfield the probe can't take
 * offsetof) with ACT_DEAD; triggered_on_shot_hit tests bit 20 of lw 20 (chrflags,
 * CHRFLAG_COUNT_DEATH_AS_CIVILIAN); sub_GAME_7F03FAB0 reads lw 20 (prop->stan), then lbu 3
 * (stan->room).
 */

/* ChrRecord.actiontype: `ACT_TYPE actiontype : 8` at 0x7 (bondtypes.h; lb 7 in chrTestHit) */
const CHR_ACTIONTYPE = 0x7;
/* the slot table is allocated for the stage; more than this is a pointer read mid-load */
const MAX_CHR_SLOTS = 256;

const RAM_START = 0x80000000;
const RAM_END = 0x80800000;
const inRam = (p: number) => p >= RAM_START && p < RAM_END;

/** One character in use, as read. */
export interface GeChr extends GeFighter {
    slot: number;
    /** ChrRecord.chrnum: the setup's id for it */
    chrnum: number;
    actionType: number;
    flags: number;
    pos: [number, number, number];
    /** the room of the stand tile under it, when it has one */
    room?: number;
}

/** A character for the map. */
export interface GeActor extends PlacedActor {
    side: 'enemy' | 'npc';
}

/* bodies the game gives named characters (BODIES), by name */
const NAMED_BODIES: Readonly<Record<number, string>> = {
    [C.BODY_Boris]: 'Boris',
    [C.BODY_Ourumov]: 'Ourumov',
    [C.BODY_Trevelyan_Janus]: 'Trevelyan',
    [C.BODY_Trevelyan_006]: 'Trevelyan',
    [C.BODY_Valentin_]: 'Valentin',
    [C.BODY_Xenia]: 'Xenia',
    [C.BODY_Baron_Samedi]: 'Baron Samedi',
    [C.BODY_Jaws]: 'Jaws',
    [C.BODY_Mayday]: 'Mayday',
    [C.BODY_Oddjob]: 'Oddjob',
    [C.BODY_Natalya_Skirt]: 'Natalya',
    [C.BODY_Natalya_Jungle_Fatigues]: 'Natalya',
};
/* the ones on Bond's side: Natalya (her death fails the mission's objectives) and Valentin */
const ALLY_BODIES: ReadonlySet<number> = new Set([C.BODY_Natalya_Skirt, C.BODY_Natalya_Jungle_Fatigues, C.BODY_Valentin_]);

/* dying or dead, or Bond's own body (the intro, his death, multiplayer) */
const GONE_OR_BOND: ReadonlySet<number> = new Set([C.ACT_DIE, C.ACT_DEAD, C.ACT_BONDINTRO, C.ACT_BONDDIE, C.ACT_BONDMULTI]);

/**
 * The characters worth a mark: alive and not hidden. Civilians are the ones the game counts as
 * such when they die (CHRFLAG_COUNT_DEATH_AS_CIVILIAN: scientists, bystanders); they and the
 * allies are npcs, everyone else an enemy, with their health (never a friend's).
 */
export function classifyChrs(chrs: readonly GeChr[], stageNum: number): GeActor[] {
    return chrs.flatMap((c): GeActor[] => {
        if (GONE_OR_BOND.has(c.actionType)) return [];
        if ((c.flags & C.CHRFLAG_HIDDEN) !== 0) return [];
        const civilian = (c.flags & C.CHRFLAG_COUNT_DEATH_AS_CIVILIAN) !== 0;
        const named = NAMED_BODIES[c.bodynum];
        const npc = civilian || ALLY_BODIES.has(c.bodynum);
        const [x, y, z] = c.pos;
        return [{
            side: npc ? 'npc' : 'enemy',
            id: `chr-${c.chrnum}`,
            label: named ?? (civilian ? 'Civilian' : 'Guard'),
            x,
            y,
            z,
            ...(c.room === undefined ? {} : { roomId: c.room }),
            ...(npc ? {} : enemyFight(c, stageNum)),
        }];
    });
}

/** The room of a prop's stand tile (prop->stan->room): undefined with no tile, null when it
 * can't be read. */
export function readPropRoom(memory: GameMemory, prop: number): number | undefined | null {
    const stan = memory.read(BigInt(prop + O['PropRecord.stan']), 4)?.readUInt32BE(0);
    if (stan === undefined) return null;
    if (!inRam(stan)) return undefined;
    return memory.read(BigInt(stan + O['StandTile.room']), 1)?.readUInt8(0) ?? null;
}

/** The characters in use; undefined while the stage hasn't set up its table (not known, not
 * none), null when it can't be read. */
export function readChrs(memory: GameMemory): GeChr[] | undefined | null {
    const table = memory.read(BigInt(S.g_ChrSlots), 4)?.readUInt32BE(0);
    const count = memory.read(BigInt(S.g_NumChrSlots), 4)?.readInt32BE(0);
    if (table === undefined || count === undefined) return null;
    if (!inRam(table) || count <= 0 || count > MAX_CHR_SLOTS) return undefined;
    const slots = memory.read(BigInt(table), count * SIZES.ChrRecord);
    if (!slots) return null;
    const out: GeChr[] = [];
    for (let slot = 0; slot < count; slot++) {
        const at = slot * SIZES.ChrRecord;
        const model = slots.readUInt32BE(at + O['ChrRecord.model']);
        const prop = slots.readUInt32BE(at + O['ChrRecord.prop']);
        if (model === 0 || !inRam(prop)) continue;
        const pos = memory.read(BigInt(prop + O['PropRecord.pos']), 12);
        if (!pos) return null;
        const xyz: [number, number, number] = [pos.readFloatBE(0), pos.readFloatBE(4), pos.readFloatBE(8)];
        if (!xyz.every(Number.isFinite)) continue;
        const room = readPropRoom(memory, prop);
        if (room === null) return null;
        out.push({
            slot,
            chrnum: slots.readInt16BE(at + O['ChrRecord.chrnum']),
            bodynum: slots.readInt8(at + O['ChrRecord.bodynum']),
            actionType: slots.readInt8(at + CHR_ACTIONTYPE),
            flags: slots.readUInt32BE(at + O['ChrRecord.chrflags']),
            damage: slots.readFloatBE(at + O['ChrRecord.damage']),
            maxDamage: slots.readFloatBE(at + O['ChrRecord.maxdamage']),
            pos: xyz,
            ...(room === undefined ? {} : { room }),
        });
    }
    return out;
}
