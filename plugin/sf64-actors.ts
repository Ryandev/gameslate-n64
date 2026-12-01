import type { GameMemory } from '@gameslate/sdk/plugin';

/*
 * Who else is flying: gActors[60] and gBosses[4] (include/context.h), read whole each poll and
 * sorted the way the game itself tells them apart. Wingmen are the actors HUD_RadioDamage_Type
 * (fox_hud.c) counts as teammates: an all-range actor (or a team boss) with aiType Falco, Slippy
 * or Peppy, or an on-rails event actor scripted as a teammate (its iwork[EVA_TEAM_ID]).
 * Star Wolf, Katt, Bill, the Great Fox and the all-range enemies come from aiType, as the radar
 * marks them (ActorAllRange_Update, fox_360.c), and homing missiles by their ids. Katina's
 * Cornerian fighters are all-range actors with an enemy's aiType: the game tells them apart only
 * by animFrame, its model there (Katina_EnemyDraw; fox_360.c's ally checks are Katina's alone).
 * On-rails
 * enemies are scripted events the radar doesn't track; they are left out. Struct layouts from
 * tools/probe-sf64.c.
 */

/* Object: u8 status, u16 id, Vec3f pos, Vec3f rot */
const OBJ_STATUS = 0x0;
const OBJ_ID = 0x2;
const OBJ_POS = 0x4;
const OBJ_ACTIVE = 2;
/* Actor (0x2F4 bytes) */
const ACTOR_BYTES = 0x2f4;
const ACTOR_COUNT = 60;
const ACTOR_TEAM_ID = 0x80;
const ACTOR_EVENT_TYPE = 0xb4;
const ACTOR_ANIM_FRAME = 0xb6;
const ACTOR_AI_TYPE = 0xe4;
const ACTOR_ORIENT_Y = 0xf4 + 4;
/* Boss (0x408 bytes) */
const BOSS_BYTES = 0x408;
const BOSS_COUNT = 4;

/* ObjectId: the bosses' homing missiles (Granga's, live in a TAS replay), and the all-range kinds */
const OBJ_ACTOR_MISSILE_SEEK_TEAM = 190;
const OBJ_ACTOR_MISSILE_SEEK_PLAYER = 191;
const OBJ_ACTOR_ALLRANGE = 197;
const OBJ_ACTOR_TEAM_BOSS = 198;
const OBJ_ACTOR_EVENT = 200;
/* EventActorId */
const EVID_ME_SLIPPY = 2;
const EVID_TEAMMATE = 43;
/* AllRangeAi */
const AI_ENEMY = 10;
const AI_GREAT_FOX = 100;
const AI_MISSILE = 200;
/* Katina's spawners (fox_ka.c) give its allies animFrame 1, its enemies 0 */
const KATINA = 'katina';
const KA_CORNERIAN_FIGHTER = 1;

/* AllRangeAi 1..9, and TeamId 1..3 for on-rails teammates */
const AI_NAMES: Readonly<Record<number, { name: string; side: 'npc' | 'enemy' }>> = {
    1: { name: 'Falco', side: 'npc' },
    2: { name: 'Slippy', side: 'npc' },
    3: { name: 'Peppy', side: 'npc' },
    4: { name: 'Wolf', side: 'enemy' },
    5: { name: 'Leon', side: 'enemy' },
    6: { name: 'Pigma', side: 'enemy' },
    7: { name: 'Andrew', side: 'enemy' },
    8: { name: 'Katt', side: 'npc' },
    9: { name: 'Bill', side: 'npc' },
};

/* ObjectId 292..321 (OBJ_BOSS_*) */
const BOSS_NAMES: Readonly<Record<number, string>> = {
    292: 'Granga',
    293: 'Attack Carrier',
    294: 'Attack Carrier (left)',
    295: 'Attack Carrier (upper)',
    296: 'Attack Carrier (bottom)',
    297: 'Crusher',
    298: 'Crusher shield',
    302: 'Gorgon',
    303: 'Spyborg',
    304: 'Spyborg (left arm)',
    305: 'Spyborg (right arm)',
    306: 'Goras',
    307: 'Sarumarine',
    308: 'Fortuna base',
    309: 'Bolse base',
    310: 'Bolse shield',
    311: 'Bolse core',
    312: 'Venom base',
    313: 'Great Fox',
    314: 'Shogun',
    315: 'Vulkain',
    316: 'Saucerer',
    317: 'Cornerian base',
    318: 'Bacoon',
    319: 'Golemech',
    320: 'Andross',
    321: 'Andross (brain)',
};
/* boss slots on your side: the Great Fox Sector Z has you defend, and Katina's Cornerian
 * frontline base (Katina_Init places it at the arena's centre) */
const FRIENDLY_BOSSES: ReadonlySet<number> = new Set([313, 317]);

/** One active actor or boss, as read. */
export interface RawActor {
    slot: number;
    boss: boolean;
    id: number;
    aiType: number;
    eventType: number;
    teamId: number;
    /** Actor.animFrame: an all-range actor's model (on Katina, 1 is a Cornerian fighter) */
    animFrame: number;
    pos: [number, number, number];
    /** orient.y for actors (the radar draws it +180°); bosses have none */
    yaw?: number;
}

/** A map actor: who it is and which side it's on. */
export interface Sf64Actor {
    side: 'npc' | 'enemy';
    id: string;
    label: string;
    x: number;
    y: number;
    z: number;
    headingDeg?: number;
}

/* Actors face the opposite way to Fox: the radar marks them at orient.y + 180° and Fox at rot.y */
const ACTOR_HEADING_TURN = 180;

function actorWho(a: RawActor, levelId: string): { name: string; side: 'npc' | 'enemy' } | null {
    if (a.boss) {
        const name = BOSS_NAMES[a.id] ?? 'Boss';
        return { name, side: FRIENDLY_BOSSES.has(a.id) ? 'npc' : 'enemy' };
    }
    if (a.id === OBJ_ACTOR_EVENT)
        return a.eventType === EVID_TEAMMATE || a.eventType === EVID_ME_SLIPPY ? teammate(a.teamId) : null;
    if (a.id === OBJ_ACTOR_TEAM_BOSS) return teammate(a.aiType);
    if (a.id === OBJ_ACTOR_MISSILE_SEEK_TEAM || a.id === OBJ_ACTOR_MISSILE_SEEK_PLAYER) return { name: 'Missile', side: 'enemy' };
    if (a.id !== OBJ_ACTOR_ALLRANGE) return null;
    if (a.aiType === AI_GREAT_FOX) return { name: 'Great Fox', side: 'npc' };
    if (a.aiType === AI_MISSILE) return { name: 'Missile', side: 'enemy' };
    if (a.aiType >= AI_ENEMY && a.aiType < AI_GREAT_FOX)
        return levelId === KATINA && a.animFrame === KA_CORNERIAN_FIGHTER
            ? { name: 'Cornerian fighter', side: 'npc' }
            : { name: 'Enemy', side: 'enemy' };
    return AI_NAMES[a.aiType] ?? null;
}

function teammate(teamId: number) {
    const who = AI_NAMES[teamId];
    return who && who.side === 'npc' && teamId <= 3 ? who : null;
}

/** The actors worth showing on the map in a level, sorted into wingmen and friends (npc) and foes. */
export function classifyActors(raw: readonly RawActor[], levelId: string): Sf64Actor[] {
    return raw.flatMap(a => {
        const who = actorWho(a, levelId);
        if (!who) return [];
        const [x, y, z] = a.pos;
        return [{
            side: who.side,
            id: `${a.boss ? 'boss' : 'actor'}-${a.slot}`,
            label: who.name,
            x,
            y,
            z,
            ...(a.yaw === undefined ? {} : { headingDeg: a.yaw + ACTOR_HEADING_TURN }),
        }];
    });
}

const finite3 = (p: [number, number, number]) => p.every(Number.isFinite);

/** The active actors and bosses in gActors and gBosses; an array that can't be read is skipped. */
export function readActors(memory: GameMemory, actors: number, bosses: number): RawActor[] {
    const out: RawActor[] = [];
    const a = memory.read(BigInt(actors), ACTOR_BYTES * ACTOR_COUNT);
    for (let slot = 0; a && slot < ACTOR_COUNT; slot++) {
        const at = slot * ACTOR_BYTES;
        if (a.readUInt8(at + OBJ_STATUS) !== OBJ_ACTIVE) continue;
        const pos: [number, number, number] = [a.readFloatBE(at + OBJ_POS), a.readFloatBE(at + OBJ_POS + 4), a.readFloatBE(at + OBJ_POS + 8)];
        if (!finite3(pos)) continue;
        out.push({
            slot,
            boss: false,
            id: a.readUInt16BE(at + OBJ_ID),
            aiType: a.readInt16BE(at + ACTOR_AI_TYPE),
            eventType: a.readInt16BE(at + ACTOR_EVENT_TYPE),
            teamId: a.readInt32BE(at + ACTOR_TEAM_ID),
            animFrame: a.readInt16BE(at + ACTOR_ANIM_FRAME),
            pos,
            yaw: a.readFloatBE(at + ACTOR_ORIENT_Y),
        });
    }
    const b = memory.read(BigInt(bosses), BOSS_BYTES * BOSS_COUNT);
    for (let slot = 0; b && slot < BOSS_COUNT; slot++) {
        const at = slot * BOSS_BYTES;
        if (b.readUInt8(at + OBJ_STATUS) !== OBJ_ACTIVE) continue;
        const pos: [number, number, number] = [b.readFloatBE(at + OBJ_POS), b.readFloatBE(at + OBJ_POS + 4), b.readFloatBE(at + OBJ_POS + 8)];
        if (!finite3(pos)) continue;
        out.push({ slot, boss: true, id: b.readUInt16BE(at + OBJ_ID), aiType: 0, eventType: 0, teamId: 0, animFrame: 0, pos });
    }
    return out;
}
