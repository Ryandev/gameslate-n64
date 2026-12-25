import type { EnemyActor } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';

/*
 * Who else is flying: gActors[60] and gBosses[4] (include/sf64context.h), read whole each poll and
 * sorted into friendly wingmen/allies (npc) and hostile foes (enemy).
 *
 * - Wingmen & allies: all-range teammates/allies (`OBJ_ACTOR_ALLRANGE`, `aiType` Falco/Slippy/Peppy,
 *   Katt, Bill, Great Fox, and Katina's `animFrame == 1` Cornerian fighters), boss teammates
 *   (`OBJ_ACTOR_TEAM_BOSS`), on-rails scripted teammates (`OBJ_ACTOR_EVENT` `EVID_TEAMMATE` /
 *   `EVID_ME_SLIPPY` / `EVID_BILL` / `EVID_KATT` / `EVID_TI_GREAT_FOX`), and stage ally actors
 *   (`OBJ_ACTOR_JAMES`, `OBJ_ACTOR_SX_SLIPPY`, `OBJ_ACTOR_TI_GREAT_FOX`).
 * - Enemies: bosses (`OBJ_BOSS_*` except Sector Z's Great Fox and Katina's frontline base),
 *   all-range fighters/Star Wolf/missiles (`OBJ_ACTOR_ALLRANGE`), stage enemies (`OBJ_ACTOR_*`
 *   176..285 in `include/sf64object.h`), and active on-rails scripted enemies (`OBJ_ACTOR_EVENT`
 *   in `include/sf64event.h`, skipping non-enemy walls, debris, crates and `EVID_EVENT_HANDLER`).
 *
 * Struct layouts verified by `tools/probe-sf64.c`.
 */

/* Object: u8 status, u16 id, Vec3f pos (0x04), Vec3f rot (0x10 -> rot.y at 0x14) */
const OBJ_STATUS = 0x0;
const OBJ_ID = 0x2;
const OBJ_POS = 0x4;
const OBJ_ROT_Y = 0x10 + 4;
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

/* Special Actor ObjectIds (include/sf64object.h) */
const OBJ_ACTOR_ALLRANGE = 197;
const OBJ_ACTOR_TEAM_BOSS = 198;
const OBJ_ACTOR_JAMES = 199;
const OBJ_ACTOR_EVENT = 200;
const OBJ_ACTOR_SX_SLIPPY = 203;
const OBJ_ACTOR_TI_GREAT_FOX = 234;
/* EventActorId allies (include/sf64event.h) */
const EVID_ME_SLIPPY = 2;
const EVID_FIREBIRD = 6;
const EVID_TEAMMATE = 43;
const EVID_TI_GREAT_FOX = 56;
const EVID_BILL = 85;
const EVID_KATT = 86;
/* AllRangeAi */
const AI_ENEMY = 10;
const AI_GREAT_FOX = 100;
const AI_MISSILE = 200;
/* Katina's spawners (fox_ka.c) give its allies animFrame 1, its enemies 0 */
const KATINA = 'katina';
const SOLAR = 'solar';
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

/* Hostile stage ObjectIds 176..285 (include/sf64object.h); scenery/debris/switches omitted */
const STAGE_ENEMIES: Readonly<Record<number, string>> = {
    176: 'Garuda',
    177: 'Garuda',
    178: 'Garuda',
    186: 'Laser cannon',
    187: 'Laser cannon',
    190: 'Missile',
    191: 'Missile',
    192: 'Skibot',
    193: 'Radar',
    194: 'Mora',
    196: 'Mole missile',
    202: 'Hopbot',
    204: 'Robot',
    205: 'Locomotive',
    207: 'Mechbeth',
    208: 'Missile car',
    209: 'Train robot',
    212: 'Cannon car',
    225: 'Landmine',
    226: 'Desert rover',
    227: 'Delphor',
    228: 'Delphor',
    229: 'Desert crawler',
    231: 'Bomb',
    232: 'Rasco',
    233: 'Fekuda',
    235: 'Bird',
    236: 'Dodora',
    238: 'Fish',
    240: 'Z-Gull',
    242: 'Troika',
    243: 'Shrimp',
    244: 'Obnema',
    246: 'Mine',
    250: 'Tanker',
    252: 'Searchlight',
    254: 'Searchlight',
    255: 'Sanada',
    256: 'Column',
    257: 'Barnacle',
    259: 'Anglerfish',
    260: 'Garoa',
    261: 'Sculpin',
    262: 'Spindlyfish',
    263: 'Squid',
    267: 'Jellyfish',
    270: 'Oyster',
    271: 'Shield reactor',
    272: 'Laser cannon',
    273: 'Radar',
    279: 'Prominence',
    285: 'Laser emitter',
};

/* Hostile on-rails EventActorId values (include/sf64event.h); walls/handlers/crates omitted */
const EVENT_ENEMIES: Readonly<Record<number, string>> = {
    0: 'Venom fighter',
    1: 'Venom fighter',
    3: 'Spy Eye',
    4: 'Granga fighter',
    5: 'Granga fighter',
    6: 'Firebird',
    8: 'Venom tank',
    9: 'Tripod',
    10: 'Attacker',
    11: 'Attacker',
    12: 'Attacker',
    15: 'Commander',
    16: 'Spider',
    17: 'Cruiser',
    18: 'Spy Eye',
    19: 'Canine',
    20: 'Space mine',
    21: 'Missile',
    22: 'Rocket',
    23: 'Venom fighter',
    27: 'Laser turret',
    28: 'Watch post',
    29: 'Space mine',
    30: 'Frigate',
    33: 'Cruiser gun',
    36: 'Bomber',
    37: 'Borzoi fighter',
    41: 'Enemy ship',
    42: 'Enemy ship',
    44: 'Enemy ship',
    46: 'Patrol boat',
    48: 'Robot',
    49: 'Robot',
    50: 'Robot',
    52: 'Sarumarine',
    54: 'Andross fighter',
    55: 'Andross fighter',
    58: 'Saruzin',
    64: 'Rock Gull',
    67: 'Flip Bot',
    68: 'Laser turret',
    73: 'Enemy ship',
    77: 'Missile',
    79: 'Bird',
    82: 'Laser turret',
    83: 'Oyster',
    88: 'Starfish',
    89: 'Shell',
    105: 'Warp enemy',
    106: 'Killer Bee',
    200: 'Mora',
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
    /** orient.y for all-range actors, obj.rot.y for on-rails actors; bosses have none */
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
    health?: EnemyActor['health'];
    boss?: true;
}

/* Actors face the opposite way to Fox: the radar marks them at orient.y + 180° and Fox at rot.y */
const ACTOR_HEADING_TURN = 180;

function eventActorWho(a: RawActor, levelId: string): { name: string; side: 'npc' | 'enemy' } | null {
    if (a.eventType === EVID_TEAMMATE) return teammate(a.teamId);
    if (a.eventType === EVID_ME_SLIPPY) return { name: 'Slippy', side: 'npc' };
    if (a.eventType === EVID_TI_GREAT_FOX) return { name: 'Great Fox', side: 'npc' };
    if (a.eventType === EVID_BILL) return { name: 'Bill', side: 'npc' };
    if (a.eventType === EVID_KATT) return { name: 'Katt', side: 'npc' };
    if (a.eventType === EVID_FIREBIRD && levelId === SOLAR) return { name: 'Gore', side: 'enemy' };
    const foe = EVENT_ENEMIES[a.eventType];
    return foe ? { name: foe, side: 'enemy' } : null;
}

function actorWho(a: RawActor, levelId: string): { name: string; side: 'npc' | 'enemy' } | null {
    if (a.boss) {
        const name = BOSS_NAMES[a.id] ?? 'Boss';
        return { name, side: FRIENDLY_BOSSES.has(a.id) ? 'npc' : 'enemy' };
    }
    if (a.id === OBJ_ACTOR_EVENT) return eventActorWho(a, levelId);
    if (a.id === OBJ_ACTOR_TEAM_BOSS) return teammate(a.aiType);
    if (a.id === OBJ_ACTOR_JAMES) return { name: 'James', side: 'npc' };
    if (a.id === OBJ_ACTOR_SX_SLIPPY) return { name: 'Slippy', side: 'npc' };
    if (a.id === OBJ_ACTOR_TI_GREAT_FOX) return { name: 'Great Fox', side: 'npc' };
    const stageFoe = STAGE_ENEMIES[a.id];
    if (stageFoe) return { name: stageFoe, side: 'enemy' };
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
        const id = a.readUInt16BE(at + OBJ_ID);
        const rawYaw = a.readFloatBE(at + (id === OBJ_ACTOR_ALLRANGE ? ACTOR_ORIENT_Y : OBJ_ROT_Y));
        out.push({
            slot,
            boss: false,
            id,
            aiType: a.readInt16BE(at + ACTOR_AI_TYPE),
            eventType: a.readInt16BE(at + ACTOR_EVENT_TYPE),
            teamId: a.readInt32BE(at + ACTOR_TEAM_ID),
            animFrame: a.readInt16BE(at + ACTOR_ANIM_FRAME),
            pos,
            ...(Number.isFinite(rawYaw) ? { yaw: rawYaw } : {}),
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
