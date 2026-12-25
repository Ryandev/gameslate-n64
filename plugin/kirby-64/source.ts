import type { Bytes, EnemyActor, GameState, NpcActor, PlacedActor } from '@gameslate/sdk';
import { foeHealth, gaugeHealth } from './foe-health.js';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { ABILITY_BY_ID, isAbilityValue } from './abilities.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { buildRoomPath, projectToRoomMap, type RawPathNode, type RoomPath } from './path.js';
import { SHARD_BYTES, SHARD_SET, SHARDS_PER_STAGE, shardSlot } from './shards.js';
import { LEVEL_NAMES, levelId, STAGES, WORLDS } from './stages.js';

export { LEVEL_NAMES, levelId, SHARD_BYTES, SHARDS_PER_STAGE, STAGES, WORLDS };

/*
 * Kirby 64: The Crystal Shards, US (ROM header NK4E, version 0). The farisawan-2000/kirby64
 * decompilation builds this ROM (sha1 6cea2d46…). Named symbols and struct offsets come from
 * tools/k64-addresses.json through `gameslate-plugin addresses`; splat `D_<address>` globals cite
 * the exact decomp file and line where the game reads or writes them.
 */

export const GAME_ID = 'kirby-64';

export const ADDRESSES = {
    /** s32, symbol_addrs.txt; the state machine in game_tick (src/ovl1/game.c) */
    gGameState: S.gGameState,
    /** s32, the world being played or picked, from 0 (game.c:212: D_800BE500 = D_800D6B98) */
    currentWorld: 0x800d6b98,
    /** s32, the level in it, from 0 (game.c:213: D_800BE504 = D_800D6B9C) */
    currentLevel: 0x800d6b9c,
    /** s32, active in-stage substate (ovl2.c:61-115: 1=gameplay, 2=room warp) */
    stageSubstate: 0x800be4f8,
    /** s32, active in-stage world (ovl2_2.c:446; updated by Boss Rush too) */
    activeWorld: 0x800be500,
    /** s32, active in-stage level (ovl2_2.c:446) */
    activeLevel: 0x800be504,
    /** s32, active room / StageArea index 0..11 (ovl2_2.c:448) */
    activeRoom: 0x800be508,
    /** s32, > 0 while paused via Start in a stage (ovl2.c:237-256) */
    pauseState: 0x800be544,
    /** struct StageArea *, active room entry (ovl2_2.c:448) */
    activeStageAreaPtr: 0x801290d8,
    /** struct NodeHeader *, active room's relocated spline header in RAM (ovl2_2.c:464-486) */
    activeNodeHeaderPtr: 0x80129114,
    /** s32, symbol_addrs.txt */
    gKirbyLives: S.gKirbyLives,
    /** f32, symbol_addrs.txt; 6.0 is full (func_800A34C8) */
    gKirbyHp: S.gKirbyHp,
    /** s32, persistent copy ability / power combo 0..35 (ovl1_13.c:144 & plylib.c:1374). The decomp
     * names it only by address (D_800D6E54, in no symbol file), so it can't come from addresses.ts */
    gKirbyAbility: 0x800d6e54,
    /** s32, symbol_addrs.txt */
    gKirbyStars: S.gKirbyStars,
    /** s32, symbol_addrs.txt; the file's percentage */
    savePercentComplete: S.savePercentComplete,
    /** u8[24]: the file's shard bits, set at pickup (shards.ts) */
    shards: 0x800d6bc8,
    /** u8 a world, 1 once its boss is beaten (func_801532FC_ovl4, ovl4_2.c; set by func_800B9D60, ovl1 save_file) */
    bossesBeaten: 0x800d6bc0,
    /** SOA track arrays (0x70 = 112 slots; slot 0 is Kirby, slots 1..111 are room entities; track.c:14-153) */
    trackJobs: 0x800dd710,
    trackGObjs: 0x800de350,
    trackPosX: S.gEntitiesNextPosXArray,
    trackPosY: S.gEntitiesNextPosYArray,
    trackPosZ: S.gEntitiesNextPosZArray,
    trackAngleY: S.gEntitiesAngleYArray,
    trackPathNode: 0x800e5f90,
    trackFacing: 0x800e6a10,
    trackBankId: 0x800e7730,
    trackEntityId: 0x800e77a0,
    trackAction: 0x800e7880,
    trackSaveIdx: S.D_800E91E0,
    /** f32 a slot: its health, given at spawn (func_80198DBC_ovl7, ovl7/enelib.c) */
    trackHp: 0x800e7b20,
    /** a pointer a slot: what func_80198914_ovl7 set the entity up from (foe-health.ts) */
    trackSetup: 0x800e1b50,
    /** f32 left, f32 full: the HUD's boss gauge; full is 0 with none up (func_800BC11C, func_800BC1FC, ovl1_13.c) */
    bossGauge: 0x800d6e58,
} as const;

const TRACK_SLOTS = 0x70;
const KSEG0_START = 0x80000000;
const KSEG0_END = 0x80800000;
const MAX_COORD = 25000;
const JOB_KIRBY = 0x12;
const JOB_ENEMY = 0x17;
const JOB_CHAR_BOSS = 0x18;
const JOB_WORLD_BOSS = 0x19;
const JOB_ITEM = 0x1c;
const JOB_HELPER = 0x20;
const JOB_MINIBOSS = 0x21;

const HELPER_NAMES: Readonly<Record<number, string>> = {
    0: 'Waddle Dee',
    1: 'Adeleine',
    2: 'King Dedede',
};

/** gGameState values (game_tick, src/ovl1/game.c; live 2026-11-30) */
export const STATE = {
    /** 1..9: the title, with attract demos at 4, 6 and 8 (func_800A3150) */
    TITLE_FIRST: 1,
    TITLE_LAST: 9,
    FILE_SELECT: 10,
    /** the world map (a new file's opening storybook plays here first) */
    WORLD_MAP: 11,
    LEVEL_SELECT: 12,
    /** the how-to-play lessons, for a file that hasn't cleared Pop Star 1 (func_800A3408) */
    INSTRUCTIONS: 14,
    /** a level is running (func_800F6AD4) */
    LEVEL: 15,
    GAME_OVER_A: 16,
    GAME_OVER_B: 17,
    ENDING_A: 18,
    ENDING_B: 19,
    CUTSCENE: 21,
    /** the boss rush: each boss's level in turn (func_800A34C8) */
    BOSS_RUSH: 33,
    /** cutscenes played in turn (func_800A36C0) */
    CUTSCENES: 34,
    /** 22..32: overlay-5 screens (options, the theater, the boss rush's end), most opened from
     * the file select and returning to it (game_tick) */
    OVERLAY_FIRST: 22,
    OVERLAY_LAST: 32,
} as const;

const FILE_STATES: ReadonlySet<number> = new Set([
    STATE.WORLD_MAP,
    STATE.LEVEL_SELECT,
    STATE.INSTRUCTIONS,
    STATE.LEVEL,
    STATE.GAME_OVER_A,
    STATE.GAME_OVER_B,
    STATE.ENDING_A,
    STATE.ENDING_B,
]);

const HUD_LIVES_OFFSET = 1;

export interface Kirby64TrackActor {
    slot: number;
    kind: 'enemy' | 'npc';
    label: string;
    x: number;
    y: number;
    z: number;
    pathNode: number;
    health?: EnemyActor['health'];
    boss?: true;
}

export interface Kirby64LiveRoom {
    room: number;
    paused: boolean;
    roomPath: RoomPath;
    kirby?: {
        x: number;
        y: number;
        z: number;
        pathNode: number;
        facingDir: number;
        yawRad: number;
    };
    actors: Kirby64TrackActor[];
}

/** What one poll reads. */
export interface Kirby64Raw {
    state: number;
    world: number;
    level: number;
    lives: number;
    hp: number;
    stars: number;
    percent: number;
    shards: number[];
    /** a byte for each world with shards: its boss beaten */
    bosses: number[];
    /** 0 none, else an id in abilities.ts */
    ability: number;
    liveRoom?: Kirby64LiveRoom;
}

function phaseOf(state: number, paused = false): GameState['phase'] {
    if (state >= STATE.TITLE_FIRST && state <= STATE.TITLE_LAST) return 'title';
    if (state === STATE.LEVEL || state === STATE.BOSS_RUSH) return paused ? 'paused' : 'in_stage';
    if (state === STATE.INSTRUCTIONS || state === STATE.CUTSCENE || state === STATE.CUTSCENES) return 'cutscene';
    if (state === STATE.ENDING_A || state === STATE.ENDING_B) return 'cutscene';
    if (state === STATE.FILE_SELECT || state === STATE.WORLD_MAP || state === STATE.LEVEL_SELECT) return 'menu';
    if (state === STATE.GAME_OVER_A || state === STATE.GAME_OVER_B) return 'menu';
    if (state >= STATE.OVERLAY_FIRST && state <= STATE.OVERLAY_LAST) return 'menu';
    return 'loading';
}

/** The worlds whose boss the file counts: every one but Dark Star. */
const BOSS_WORLDS = WORLDS.slice(0, -1);
export const bossFlag = (worldId: string) => `boss_${worldId}`;

const shardBits = (byte: number) => (byte & 1) + ((byte >> 1) & 1) + ((byte >> 2) & 1);

function shardCounters(shards: readonly number[]): Record<string, number> {
    const perStage = STAGES.map(s => [`shards_${s.id}`, shardBits(shards[shardSlot(s.world, s.level)] ?? 0)] as const);
    const perWorld = WORLDS.slice(0, -1).map((world, w) => [
        `shards_${world.id}`,
        perStage.filter((_, i) => STAGES[i]?.world === w).reduce((sum, [, n]) => sum + n, 0),
    ] as const);
    return {
        ...Object.fromEntries(perStage),
        ...Object.fromEntries(perWorld),
        shards: perStage.reduce((sum, [, n]) => sum + n, 0),
    };
}

function buildStageEntities(live: Kirby64LiveRoom | undefined): Pick<GameState, 'position' | 'enemies' | 'npcs'> {
    if (!live?.kirby) return { position: null };
    const k = live.kirby;
    const [mx, my, mz] = projectToRoomMap(live.roomPath, k.x, k.y, k.z, k.pathNode);
    const headingDeg = live.roomPath.topDown
        ? Number.isFinite(k.yawRad)
            ? (((k.yawRad * 180) / Math.PI) % 360 + 360) % 360
            : 0
        : k.facingDir < 0
          ? 270
          : 90;

    const enemies: EnemyActor[] = [];
    const npcs: NpcActor[] = [];
    for (const a of live.actors) {
        const [ax, ay, az] = projectToRoomMap(live.roomPath, a.x, a.y, a.z, a.pathNode);
        const item: PlacedActor = {
            id: `${a.kind}-${a.slot}`,
            label: a.label,
            x: ax,
            y: ay,
            z: az,
            roomId: live.room,
            ...(a.health ? { health: a.health } : {}),
            ...(a.boss ? { boss: true } : {}),
        };
        if (a.kind === 'enemy') enemies.push(item);
        else npcs.push(item);
    }

    return {
        position: { x: mx, y: my, z: mz, headingDeg, roomId: live.room },
        ...(enemies.length > 0 ? { enemies } : {}),
        ...(npcs.length > 0 ? { npcs } : {}),
    };
}

function abilityInventory(ability: number): string[] {
    const def = ABILITY_BY_ID.get(ability);
    return def ? [`ability_${def.slug}`] : [];
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function kirby64State(raw: Kirby64Raw, asOf: number): GameState {
    const phase = phaseOf(raw.state, raw.liveRoom?.paused ?? false);
    const playing = phase === 'in_stage' || phase === 'paused';
    const level = playing ? levelId(raw.world, raw.level) : null;
    const entities = playing ? buildStageEntities(raw.liveRoom) : { position: null };
    /* the ability, in play only: none there is a known none, elsewhere left out (not tracked); a
     * value past the combo matrix (a hacked game's) is left out of the inventory, its counter raw */
    const inventory = playing && isAbilityValue(raw.ability) ? { inventory: abilityInventory(raw.ability) } : {};
    const counters: Record<string, number> = {};
    if (playing) {
        counters.lives = raw.lives - HUD_LIVES_OFFSET;
        counters.hp = raw.hp;
        counters.stars = raw.stars;
        counters.ability = raw.ability;
    }
    /* the file's shard bits are its own only once a file is loaded (not the title, its demos, the
     * file select or the boss rush); elsewhere the pins read unknown */
    const fileLoaded = FILE_STATES.has(raw.state);
    if (fileLoaded) {
        counters.percent = raw.percent;
        Object.assign(counters, shardCounters(raw.shards));
    }
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId: playing ? (level ?? `world-${raw.world}-${raw.level}`) : 'menus',
        ...entities,
        ...(fileLoaded ? { flagSets: { [SHARD_SET]: [...raw.shards] } } : {}),
        ...inventory,
        objectives: {},
        flags: fileLoaded ? Object.fromEntries(BOSS_WORLDS.map((w, i) => [bossFlag(w.id), (raw.bosses[i] ?? 0) !== 0])) : {},
        counters,
    };
}

const at = (address: number) => BigInt(address);
const isRamPtr = (ptr: number) => ptr >= KSEG0_START && ptr < KSEG0_END;
const validCoord = (n: number) => Number.isFinite(n) && Math.abs(n) <= MAX_COORD;

/* Reads the relocated NodeHeader from RAM (`D_80129114`, `ovl2_2.c:464-537`); returns null if mid-relocation. */
function readRamRoomPath(memory: GameMemory): RoomPath | null {
    const areaPtr = memory.read(at(ADDRESSES.activeStageAreaPtr), 4)?.readUInt32BE(0) ?? 0;
    const stageContents = isRamPtr(areaPtr)
        ? (memory.read(at(areaPtr + O['struct StageArea.stageContents']), 2)?.readUInt16BE(0) ?? 0)
        : 0;
    if (stageContents === C.FINAL_BOSS) {
        return buildRoomPath([], true);
    }

    const nhPtr = memory.read(at(ADDRESSES.activeNodeHeaderPtr), 4)?.readUInt32BE(0) ?? 0;
    if (!isRamPtr(nhPtr)) return null;
    const nhBuf = memory.read(at(nhPtr), SIZES['struct NodeHeader']);
    if (!nhBuf) return null;

    const nodeCount = nhBuf.readUInt32BE(O['struct NodeHeader.pathNodeCount']);
    const phBase = nhBuf.readUInt32BE(O['struct NodeHeader.pathHeader']);
    if (nodeCount === 0 || nodeCount > 32 || !isRamPtr(phBase)) {
        return null;
    }
    const phBuf = memory.read(at(phBase), nodeCount * SIZES['struct PathNodeHeader']);
    if (!phBuf) return null;

    const rawNodes: RawPathNode[] = [];
    for (let n = 0; n < nodeCount; n++) {
        const base = n * SIZES['struct PathNodeHeader'];
        const ftrPtr = phBuf.readUInt32BE(base + O['struct PathNodeHeader.footer']);
        const connPtr = phBuf.readUInt32BE(base + O['struct PathNodeHeader.connections']);
        const connCount = phBuf.readUInt16BE(base + O['struct PathNodeHeader.connectionCount']);
        const selfConn = phBuf.readUInt16BE(base + O['struct PathNodeHeader.isSelfConnected']);
        if (!isRamPtr(ftrPtr)) return null;
        const ftrBuf = memory.read(at(ftrPtr), SIZES['struct PathNodeFooter']);
        if (!ftrBuf) return null;

        const flags = ftrBuf.readUInt16BE(O['struct PathNodeFooter.FlagUnk']);
        const secCount = ftrBuf.readUInt16BE(O['struct PathNodeFooter.unk2']);
        const mtxPtr = ftrBuf.readUInt32BE(O['struct PathNodeFooter.Position_Matrix']);
        if (secCount === 0 || secCount > 64 || !isRamPtr(mtxPtr)) return null;

        const firstKnot = (flags & 0x200) !== 0 ? 1 : 0;
        const mtxBuf = memory.read(at(mtxPtr + firstKnot * 12), secCount * 12);
        if (!mtxBuf) return null;
        const knots: Array<[number, number, number]> = [];
        for (let k = 0; k < secCount; k++) {
            const kx = mtxBuf.readFloatBE(k * 12);
            const ky = mtxBuf.readFloatBE(k * 12 + 4);
            const kz = mtxBuf.readFloatBE(k * 12 + 8);
            if (validCoord(kx) && validCoord(ky) && validCoord(kz)) knots.push([kx, ky, kz]);
        }

        let prevNode: number | null = null;
        let nextNode: number | null = null;
        if (connCount > 0 && connCount <= 16) {
            if (!isRamPtr(connPtr)) return null;
            const connBuf = memory.read(at(connPtr), connCount * 4);
            if (!connBuf) return null;
            for (let c = 0; c < connCount; c++) {
                const myKnot = connBuf.readUInt8(c * 4);
                const otherNode = connBuf.readUInt8(c * 4 + 2);
                if (otherNode < nodeCount && otherNode !== n) {
                    if (myKnot === 0 && prevNode === null) prevNode = otherNode;
                    else if (myKnot > 0 && nextNode === null) nextNode = otherNode;
                }
            }
        }
        rawNodes.push({ index: n, knots, prevNode, nextNode, isLoop: selfConn !== 0 });
    }
    return buildRoomPath(rawNodes, false);
}

interface RoomPathCache {
    key: string;
    nhPtr: number;
    path: RoomPath;
}

const BOSS_JOBS: ReadonlySet<number> = new Set([JOB_WORLD_BOSS, JOB_CHAR_BOSS]);

/*
 * The slot the boss gauge is about. A boss and its parts share a job; the body is the one whose action
 * is 0 (Rock Star's takes the last slot), or, once it moves on from that (Pop Star's), the first.
 * A mini-boss's own slot is only the fight's fixed marker: the monster is the first enemy slot, whose
 * health is the gauge's (in all eight fights of TASVideos 7288M), and later ones begin with more than
 * their kind's record says.
 */
function gaugeHolder(jobs: Bytes, gobjs: Bytes, actions: Bytes, hps: Bytes, gauge: Bytes): number | undefined {
    const live = Array.from({ length: TRACK_SLOTS }, (_, i) => i).filter(i => gobjs.readUInt32BE(i * 4) !== 0);
    const bosses = live.filter(i => BOSS_JOBS.has(jobs.readInt32BE(i * 4)));
    if (bosses.length > 0) return bosses.find(i => actions.readUInt8(i) === 0) ?? bosses[0];
    const monster = live.find(i => jobs.readInt32BE(i * 4) === JOB_ENEMY);
    return monster !== undefined && hps.readFloatBE(monster * 4) === gauge.readFloatBE(0) ? monster : undefined;
}

function readLiveRoom(
    memory: GameMemory,
    world: number,
    level: number,
    cache: RoomPathCache | null,
): { liveRoom: Kirby64LiveRoom | undefined; nextCache: RoomPathCache | null } {
    const A = ADDRESSES;
    const roomWord = memory.read(at(A.activeRoom), 4);
    const pauseWord = memory.read(at(A.pauseState), 4);
    const substateWord = memory.read(at(A.stageSubstate), 4);
    const room = Math.max(0, roomWord?.readInt32BE(0) ?? 0);
    const paused = (pauseWord?.readInt32BE(0) ?? 0) > 0;
    const substate = substateWord?.readInt32BE(0) ?? 0;

    const nhPtr = memory.read(at(A.activeNodeHeaderPtr), 4)?.readUInt32BE(0) ?? 0;
    const key = `${world}:${level}:${room}`;
    let roomPath: RoomPath;
    let nextCache = cache;
    if (cache && cache.key === key && cache.nhPtr === nhPtr && nhPtr !== 0) {
        roomPath = cache.path;
    } else {
        const parsedPath = readRamRoomPath(memory);
        if (parsedPath) {
            roomPath = parsedPath;
            nextCache = { key, nhPtr, path: parsedPath };
        } else {
            roomPath = { topDown: false, nodes: [], segments: [], totalLength: 0 };
        }
    }

    const jobs = memory.read(at(A.trackJobs), TRACK_SLOTS * 4);
    const gobjs = memory.read(at(A.trackGObjs), TRACK_SLOTS * 4);
    const xs = memory.read(at(A.trackPosX), TRACK_SLOTS * 4);
    const ys = memory.read(at(A.trackPosY), TRACK_SLOTS * 4);
    const zs = memory.read(at(A.trackPosZ), TRACK_SLOTS * 4);
    const angles = memory.read(at(A.trackAngleY), TRACK_SLOTS * 4);
    const nodes = memory.read(at(A.trackPathNode), TRACK_SLOTS * 4);
    const facings = memory.read(at(A.trackFacing), TRACK_SLOTS * 4);
    const banks = memory.read(at(A.trackBankId), TRACK_SLOTS);
    const entityIds = memory.read(at(A.trackEntityId), TRACK_SLOTS * 2);
    const actions = memory.read(at(A.trackAction), TRACK_SLOTS);
    const saveIdxs = memory.read(at(A.trackSaveIdx), TRACK_SLOTS * 4);
    const hps = memory.read(at(A.trackHp), TRACK_SLOTS * 4);
    const setups = memory.read(at(A.trackSetup), TRACK_SLOTS * 4);
    const gauge = memory.read(at(A.bossGauge), 8);

    if (!jobs || !gobjs || !xs || !ys || !zs || !angles || !nodes || !facings || !hps || !setups || !gauge || !actions) {
        return { liveRoom: paused ? { room, paused, roomPath, actors: [] } : undefined, nextCache };
    }

    let kirby: Kirby64LiveRoom['kirby'];
    if (jobs.readInt32BE(0) === JOB_KIRBY && gobjs.readUInt32BE(0) !== 0) {
        const kx = xs.readFloatBE(0);
        const ky = ys.readFloatBE(0);
        const kz = zs.readFloatBE(0);
        if (validCoord(kx) && validCoord(ky) && validCoord(kz)) {
            kirby = {
                x: kx,
                y: ky,
                z: kz,
                pathNode: nodes.readInt32BE(0),
                facingDir: facings.readFloatBE(0),
                yawRad: angles.readFloatBE(0),
            };
        }
    }

    const actors: Kirby64TrackActor[] = [];
    const roomActive = substate === 1 || substate === 2 || kirby !== undefined;
    if (roomActive) {
        const holder = gaugeHolder(jobs, gobjs, actions, hps, gauge);
        for (let i = 1; i < TRACK_SLOTS; i++) {
            const job = jobs.readInt32BE(i * 4);
            const gobj = gobjs.readUInt32BE(i * 4);
            if (job < 0 || gobj === 0) continue;
            const ax = xs.readFloatBE(i * 4);
            const ay = ys.readFloatBE(i * 4);
            const az = zs.readFloatBE(i * 4);
            if (!validCoord(ax) || !validCoord(ay) || !validCoord(az)) continue;
            const pathNode = nodes.readInt32BE(i * 4);

            if (job === JOB_ENEMY || job === JOB_CHAR_BOSS || job === JOB_WORLD_BOSS || job === JOB_MINIBOSS) {
                const label =
                    job === JOB_WORLD_BOSS
                        ? 'Boss'
                        : job === JOB_CHAR_BOSS
                          ? 'Rival Boss'
                          : job === JOB_MINIBOSS
                            ? 'Mini-Boss'
                            : 'Enemy';
                const own = job === JOB_ENEMY ? foeHealth(memory, hps.readFloatBE(i * 4), setups.readUInt32BE(i * 4)) : undefined;
                /* against a wave the gauge counts the foes left: the last one-point foe isn't its monster */
                const inWave = own?.full === 1;
                const health = (i === holder && !inWave ? gaugeHealth(gauge) : undefined) ?? own;
                const boss = health !== undefined && job !== JOB_ENEMY;
                actors.push({ slot: i, kind: 'enemy', label, x: ax, y: ay, z: az, pathNode, ...(health ? { health } : {}), ...(boss ? { boss } : {}) });
            } else if (job === JOB_HELPER) {
                const eid = entityIds?.readUInt16BE(i * 2) ?? 0;
                actors.push({
                    slot: i,
                    kind: 'npc',
                    label: HELPER_NAMES[eid] ?? 'Friend',
                    x: ax,
                    y: ay,
                    z: az,
                    pathNode,
                });
            } else if (job === JOB_ITEM && banks && entityIds) {
                const bankId = banks.readUInt8(i);
                const entityId = entityIds.readUInt16BE(i * 2);
                const action = actions.readUInt8(i);
                /* ovl7_16.c:79,235: [3, 7] with action < 3 is an uncollected Crystal Shard! */
                if (bankId === 3 && entityId === 7 && action < 3) {
                    const saveIdx = saveIdxs?.readInt32BE(i * 4) ?? -1;
                    const num = saveIdx >= 0 ? (saveIdx % 3) + 1 : 1;
                    actors.push({
                        slot: i,
                        kind: 'npc',
                        label: `Crystal Shard ${num}`,
                        x: ax,
                        y: ay,
                        z: az,
                        pathNode,
                    });
                }
            }
        }
    }

    if (!kirby && !paused && actors.length === 0) return { liveRoom: undefined, nextCache };
    return {
        liveRoom: {
            room,
            paused,
            roomPath,
            ...(kirby ? { kirby } : {}),
            actors,
        },
        nextCache,
    };
}

function readRaw(
    memory: GameMemory,
    cache: RoomPathCache | null,
): { raw: Kirby64Raw; nextCache: RoomPathCache | null } | null {
    const A = ADDRESSES;
    const words = [A.gGameState, A.currentWorld, A.currentLevel, A.gKirbyLives, A.gKirbyStars, A.savePercentComplete].map(
        a => memory.read(at(a), 4),
    );
    const hp = memory.read(at(A.gKirbyHp), 4);
    const abilityBuf = memory.read(at(A.gKirbyAbility), 4);
    const shards = memory.read(at(A.shards), SHARD_BYTES);
    const bosses = memory.read(at(A.bossesBeaten), BOSS_WORLDS.length);
    const [stateBuf, worldBuf, levelBuf, lives, stars, percent] = words;
    if (!stateBuf || !worldBuf || !levelBuf || !lives || !stars || !percent || !hp || !shards || !bosses || !abilityBuf) return null;
    const ability = abilityBuf.readInt32BE(0);

    const state = stateBuf.readInt32BE(0);
    let world = worldBuf.readInt32BE(0);
    let level = levelBuf.readInt32BE(0);
    const inStage = state === STATE.LEVEL || state === STATE.BOSS_RUSH;
    if (inStage) {
        const aw = memory.read(at(A.activeWorld), 4)?.readInt32BE(0);
        const al = memory.read(at(A.activeLevel), 4)?.readInt32BE(0);
        if (aw !== undefined && al !== undefined && (state === STATE.BOSS_RUSH || aw !== 0 || al !== 0)) {
            world = aw;
            level = al;
        }
    }

    const { liveRoom, nextCache } = inStage
        ? readLiveRoom(memory, world, level, cache)
        : { liveRoom: undefined, nextCache: null };

    return {
        raw: {
            state,
            world,
            level,
            lives: lives.readInt32BE(0),
            hp: hp.readFloatBE(0),
            stars: stars.readInt32BE(0),
            percent: percent.readInt32BE(0),
            shards: Array.from({ length: SHARD_BYTES }, (_, i) => shards.readUInt8(i)),
            bosses: BOSS_WORLDS.map((_, i) => bosses.readUInt8(i)),
            ability,
            ...(liveRoom ? { liveRoom } : {}),
        },
        nextCache,
    };
}

export const kirby64Source: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'map_2d', 'inventory', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NK4E.0', { region: 'kirby64-us (decomp, matching sha1)' }]]),
    executableHints: [],
    createSession: memory => {
        let cache: RoomPathCache | null = null;
        return {
            poll: () => {
                const res = readRaw(memory, cache);
                if (!res) return null;
                cache = res.nextCache;
                return kirby64State(res.raw, Date.now());
            },
            close: () => {
                cache = null;
            },
        };
    },
};
