import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { recordState, type SsbRecord } from './records.js';
import { FIGHTERS, GAME_ID, PLATFORMS_FIRST, SSB_ITEMS, SSB_UNLOCKS, STAGES, TARGETS_FIRST } from './data.js';

/*
 * Super Smash Bros., US (ROM header NALE, version 0). The VetriTheRetri/ssb-decomp-re decomp
 * builds this ROM (sha1 e2929e10…); addresses, offsets and constants come from
 * tools/ssb64-addresses.json through `gameslate-plugin addresses` (US symbol table, C89 probe,
 * sizes checked against the symbol table's spacing). gSCManagerBattleState is a pointer to the
 * battle being played, which the opening movies also set: only a battle scene is play.
 */

export { FIGHTERS, GAME_ID, STAGES } from './data.js';

export function stageId(gkind: number): string {
    const stage = STAGES[gkind];
    if (stage) return stage.id;
    if (gkind >= TARGETS_FIRST && gkind < PLATFORMS_FIRST) return 'break-the-targets';
    if (gkind >= PLATFORMS_FIRST && gkind < PLATFORMS_FIRST + FIGHTERS.length) return 'board-the-platforms';
    return `stage-${gkind}`;
}

/* the scenes a battle is played in, and what kind */
const BATTLES = new Map<number, string>([
    [C.nSCKindVSBattle, 'vs'],
    [C.nSCKind1PGame, '1p'],
    [C.nSCKind1PBonusStage, 'bonus'],
    [C.nSCKind1PTrainingMode, 'training'],
]);
const TITLE_SCENES = new Set<number>([C.nSCKindTitle, C.nSCKindStartup, C.nSCKindAutoDemo]);
const CUTSCENES = new Set<number>([
    C.nSCKindExplain,
    C.nSCKindEnding,
    C.nSCKindStaffroll,
    C.nSCKindCongra,
    C.nSCKind1PIntro,
    C.nSCKind1PChallenger,
    C.nSCKind1PStageClear,
    C.nSCKindUnknownMario,
]);
const isOpening = (scene: number) => scene >= C.nSCKindOpeningRoom && scene <= C.nSCKindOpeningNewcomers;

/* SCPlayerData.pkind: 0 human, 1 computer, anything else an empty port */
const HUMAN = 0;
const COMPUTER = 1;
/* SCBattleState.game_rules: 0x1 time, 0x2 stock, 0x8 the 1P game */
const RULE_TIME = 0x1;
const RULE_STOCK = 0x2;
const RULE_1P = 0x8;
const TICS_PER_SECOND = 60;

/** One port's player. */
export interface SsbPlayer {
    pkind: number;
    fkind: number;
    stocks: number;
    falls: number;
    kos: number;
    damage: number;
    /** where the fighter stands (stage units, +y up) and which way it faces, while it's on stage */
    body?: SsbBody;
}

/** A fighter or item on the stage: DObj translate (x, y) and facing (lr: -1 left, 1 right). */
export interface SsbBody {
    x: number;
    y: number;
    lr: number;
}

/** A live item (ITKind) on the stage, keyed by its GObj's address while it lives. */
export interface SsbItem extends SsbBody {
    kind: number;
    gobj: number;
}

/** What one poll reads. */
export interface SsbRaw {
    scene: number;
    scenePrev: number;
    /** where gSCManagerBattleState points */
    battlePointer: number;
    /** the battle state, when the pointer points at one */
    battle: {
        gkind: number;
        rules: number;
        /** minutes, or SCBATTLE_TIMELIMIT_INFINITE (the HUD then shows no timer) */
        timeLimit: number;
        timeRemain: number;
        players: SsbPlayer[];
    } | null;
    /** SCCommonData.player: the 1P game's human port */
    player: number;
    /** items on the stage, from the item link list */
    items?: SsbItem[];
    /** LBBackupData.unlock_mask, once the save has loaded (its signature reads 666) */
    unlockMask?: number;
    /** LBBackupData.spgame_records, by fighter, once the save has loaded */
    records?: SsbRecord[];
}

/* the fighter kinds an unlock names: the four secret fighters */
const SECRET_FIGHTER_KINDS: ReadonlySet<number> = new Set(SSB_UNLOCKS.flatMap(u => (u.fkind === undefined ? [] : [u.fkind])));

/** Every FTKind a battle can hold, by kind: the playable fighters, then the 1P game's own. */
export function fighterName(fkind: number): string | undefined {
    const playable = FIGHTERS[fkind];
    if (playable) return playable;
    if (fkind === C.nFTKindBoss) return 'Master Hand';
    if (fkind === C.nFTKindMMario) return 'Metal Mario';
    if (fkind >= C.nFTKindNStart && fkind <= C.nFTKindNNess) {
        /* the polygon team holds a polygon of all twelve, unlocked or not (sc1pgame.c's Zako
         * stage), so a secret fighter's polygon goes unnamed: the name would tell who it is */
        const of = SECRET_FIGHTER_KINDS.has(fkind - C.nFTKindNStart) ? undefined : FIGHTERS[fkind - C.nFTKindNStart];
        return of ? `Polygon ${of}` : 'Fighting Polygon';
    }
    if (fkind === C.nFTKindGDonkey) return 'Giant Donkey Kong';
    return undefined;
}

/*
 * The kind of battle being played, or undefined for none. A 1P Game battle runs with scene_curr
 * still Title: the 1P intro sets it as its way out (sc1pintro.c) and sc1PManagerUpdateScene starts
 * the battle without changing it (live, 2026-11-30: a battle against Link read scene 1, previous
 * 14). So that's a battle only when the battle pointer is the 1P Game's own state.
 */
function battleKind(raw: SsbRaw): string | undefined {
    const kind = BATTLES.get(raw.scene);
    if (kind) return kind;
    /* a challenger fight leaves its "Challenger approaching" screen the same way
     * (sc1pchallenger.c), with scene_prev 1PChallenger */
    return onePlayerScreen(raw) === 'battle' ? '1p' : undefined;
}

/* The 1P game's battle, or the Continue screen after it, both running with scene Title */
function onePlayerScreen(raw: SsbRaw): 'battle' | 'continue' | undefined {
    const inOnePlayer =
        raw.scene === C.nSCKindTitle &&
        (raw.scenePrev === C.nSCKind1PIntro || raw.scenePrev === C.nSCKind1PChallenger) &&
        raw.battlePointer === S.gSCManager1PGameBattleState;
    if (!inOnePlayer) return undefined;
    return onePlayerLost(raw) ? 'continue' : 'battle';
}

/* The "Continue?" screen after a lost 1P stage runs with the battle's scene and state unchanged
 * (sc1pmanager.c): the stage is lost when the 1P player has no stocks or the time ran out, the
 * test sc1PManagerUpdateScene itself uses. */
function onePlayerLost(raw: SsbRaw): boolean {
    const me = raw.battle?.players[raw.player];
    if (!raw.battle || !me) return false;
    const timed = (raw.battle.rules & RULE_TIME) !== 0 && raw.battle.timeLimit !== C.SCBATTLE_TIMELIMIT_INFINITE;
    return me.stocks === -1 || (timed && raw.battle.timeRemain === 0);
}

function phaseOf(raw: SsbRaw): GameState['phase'] {
    const scene = raw.scene;
    if (battleKind(raw)) return 'in_stage';
    if (onePlayerScreen(raw) === 'continue') return 'menu';
    if (TITLE_SCENES.has(scene) || isOpening(scene)) return 'title';
    if (CUTSCENES.has(scene)) return 'cutscene';
    return 'menu';
}

/* per port: p1Damage, p1Stocks, p1Falls, p1Kos, p1Fighter; an empty port is left out. Stocks
 * only where they count (the stock rule or the 1P game): a timed match keeps the menu's stock
 * setting, which never goes down and the HUD doesn't show. */
function portCounters(players: readonly SsbPlayer[], withStocks: boolean): Record<string, number> {
    return Object.fromEntries(
        players.flatMap((p, i) =>
            p.pkind === HUMAN || p.pkind === COMPUTER
                ? [
                      [`p${i + 1}Damage`, p.damage],
                      ...(withStocks ? [[`p${i + 1}Stocks`, p.stocks + 1] as const] : []),
                      [`p${i + 1}Falls`, p.falls],
                      [`p${i + 1}Kos`, p.kos],
                      [`p${i + 1}Fighter`, p.fkind],
                  ]
                : [],
        ),
    );
}

/* The map layer a stage is drawn on: each bonus stage location has one room per fighter */
export function stageRoom(gkind: number): number {
    if (gkind >= PLATFORMS_FIRST) return gkind - PLATFORMS_FIRST;
    if (gkind >= TARGETS_FIRST) return gkind - TARGETS_FIRST;
    return 0;
}

/* Smash's 2D (x, y), +y up, as the map's world (x, y, z): its maps draw world z downwards */
function toWorld(b: SsbBody, roomId: number) {
    return { x: b.x, y: b.y, z: -b.y, headingDeg: b.lr < 0 ? 270 : 90, roomId };
}

/* The port the companion follows: the 1P game's player, otherwise the first human port */
function followedPort(raw: SsbRaw, kind: string): number {
    const players = raw.battle?.players ?? [];
    if (kind === '1p' || kind === 'bonus') return raw.player;
    return players.findIndex(p => p.pkind === HUMAN);
}

const ITEM_NAMES = new Map(SSB_ITEMS.map(i => [i.kind, i.name]));

function battleEntities(raw: SsbRaw, kind: string, gkind: number): Pick<GameState, 'position' | 'enemies' | 'npcs'> {
    const roomId = stageRoom(gkind);
    const players = raw.battle?.players ?? [];
    const me = followedPort(raw, kind);
    const myBody = players[me]?.body;
    const enemies = players.flatMap((p, i) => {
        const name = fighterName(p.fkind);
        return i !== me && p.body && name && (p.pkind === HUMAN || p.pkind === COMPUTER)
            ? [{ id: `p${i + 1}`, label: `P${i + 1} ${name}`, ...toWorld(p.body, roomId) }]
            : [];
    });
    /* an ITKind outside the enum is a list read mid-update, not an item */
    const npcs = (raw.items ?? []).flatMap(item => {
        const label = ITEM_NAMES.get(item.kind);
        return label ? [{ id: `item-${item.gobj.toString(16)}`, label, ...toWorld(item, roomId) }] : [];
    });
    return {
        position: myBody ? toWorld(myBody, roomId) : null,
        ...(enemies.length > 0 ? { enemies } : {}),
        ...(npcs.length > 0 ? { npcs } : {}),
    };
}

/* unlock_<id> per LBBackupUnlock bit, only once the save is loaded (unknown is not false) */
function unlockFlags(mask: number | undefined): Record<string, boolean> {
    if (mask === undefined) return {};
    return Object.fromEntries(SSB_UNLOCKS.map(u => [u.flag, (mask & (1 << u.unlockBit)) !== 0]));
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function ssbState(raw: SsbRaw, asOf: number): GameState {
    const phase = phaseOf(raw);
    const battle = phase === 'in_stage' ? raw.battle : null;
    const kind = battleKind(raw);
    const records = recordState(raw.records);
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId: battle ? stageId(battle.gkind) : 'menus',
        ...(battle && kind ? { variant: kind } : {}),
        ...(battle && kind ? battleEntities(raw, kind, battle.gkind) : { position: null }),
        objectives: {},
        flags: {
            ...unlockFlags(raw.unlockMask),
            ...records.flags,
            ...(battle ? Object.fromEntries(battle.players.map((p, i) => [`p${i + 1}Cpu`, p.pkind === COMPUTER])) : {}),
        },
        counters: {
            ...records.counters,
            ...(battle
                ? {
                      ...portCounters(battle.players, (battle.rules & (RULE_STOCK | RULE_1P)) !== 0),
                      /* no timer when the time rule's limit is infinite (ifcommon.c draws none) */
                      ...(battle.rules & RULE_TIME && battle.timeLimit !== C.SCBATTLE_TIMELIMIT_INFINITE
                          ? { timeLeft: Math.ceil(battle.timeRemain / TICS_PER_SECOND) }
                          : {}),
                  }
                : {}),
        },
    };
}

/* KSEG0, where a live pointer into the console's RAM lands */
const RAM_START = 0x80000000;
const RAM_END = 0x80800000;
const P = 'SCPlayerData';
const inRam = (pointer: number | undefined): pointer is number =>
    pointer !== undefined && pointer >= RAM_START && pointer < RAM_END;
/* more items than a battle can hold: a cap against a list read mid-update looping */
const ITEMS_MAX = 64;
const BACKUP_SIGNATURE = 666;

/* A GObj's DObj translate and its user struct's facing (FTStruct.lr or ITStruct.lr) */
function readBody(memory: GameMemory, gobj: number, lrOffset: number): SsbBody | undefined {
    const g = memory.read(BigInt(gobj), SIZES.GObj);
    const dobj = g?.readUInt32BE(O['GObj.obj']);
    const user = g?.readUInt32BE(O['GObj.user_data']);
    if (!inRam(dobj) || !inRam(user)) return undefined;
    const vec = memory.read(BigInt(dobj + O['DObj.translate.vec.f']), 8);
    const lr = memory.read(BigInt(user + lrOffset), 4);
    if (!vec || !lr) return undefined;
    return { x: vec.readFloatBE(0), y: vec.readFloatBE(4), lr: lr.readInt32BE(0) };
}

/* gGCCommonLinks[nGCCommonLinkIDItem], followed by GObj.link_next */
function readItems(memory: GameMemory): SsbItem[] {
    const head = memory.read(BigInt(S.gGCCommonLinks + C.nGCCommonLinkIDItem * 4), 4)?.readUInt32BE(0);
    const items: SsbItem[] = [];
    for (let gobj = head; inRam(gobj) && items.length < ITEMS_MAX; ) {
        const g = memory.read(BigInt(gobj), SIZES.GObj);
        if (!g) break;
        const user = g.readUInt32BE(O['GObj.user_data']);
        const kind = inRam(user) ? memory.read(BigInt(user + O['ITStruct.kind']), 4)?.readInt32BE(0) : undefined;
        const body = readBody(memory, gobj, O['ITStruct.lr']);
        if (kind !== undefined && body && (g.readUInt32BE(O['GObj.flags']) & C.GOBJ_FLAG_HIDDEN) === 0) {
            items.push({ kind, gobj, ...body });
        }
        gobj = g.readUInt32BE(O['GObj.link_next']);
    }
    return items;
}

/* a field of the save that won't read once its signature has: the mapping is wrong, not the save */
function readSaved(memory: GameMemory, offset: number, byteLength: number, what: string) {
    const bytes = memory.read(BigInt(S.gSCManagerBackupData + offset), byteLength);
    if (!bytes) throw new Error(`Smash 64's save signature read but its ${what} did not`);
    return bytes;
}

/** The save's unlocks and 1P records, once it has loaded (its signature reads 666). */
function readBackup(memory: GameMemory): Pick<SsbRaw, 'unlockMask' | 'records'> {
    const signature = memory.read(BigInt(S.gSCManagerBackupData + O['LBBackupData.signature']), 2)?.readUInt16BE(0);
    if (signature !== BACKUP_SIGNATURE) return {};
    const unlockMask = readSaved(memory, O['LBBackupData.unlock_mask'], 1, 'unlock mask').readUInt8(0);
    const r = readSaved(memory, O['LBBackupData.spgame_records'], SIZES.LBBackup1PRecord * C.GMCOMMON_FIGHTERS_PLAYABLE_NUM, '1P records');
    const R = 'LBBackup1PRecord';
    return {
        unlockMask,
        records: Array.from({ length: C.GMCOMMON_FIGHTERS_PLAYABLE_NUM }, (_, i) => {
            const o = i * SIZES.LBBackup1PRecord;
            return {
                complete: r.readUInt8(o + O[`${R}.is_spgame_complete`]) !== 0,
                targets: r.readUInt8(o + O[`${R}.bonus1_task_count`]),
                platforms: r.readUInt8(o + O[`${R}.bonus2_task_count`]),
            };
        }),
    };
}

function readBattle(memory: GameMemory, pointer: number | undefined): SsbRaw['battle'] {
    if (!inRam(pointer)) return null;
    const b = memory.read(BigInt(pointer), SIZES.SCBattleState);
    if (!b) return null;
    const players = Array.from({ length: C.GMCOMMON_PLAYERS_MAX }, (_, i): SsbPlayer => {
        const at = O['SCBattleState.players'] + i * SIZES.SCPlayerData;
        const kos = Array.from({ length: C.GMCOMMON_PLAYERS_MAX }, (_, k) =>
            b.readInt32BE(at + O[`${P}.total_kos_players`] + k * 4),
        ).reduce((sum, n) => sum + n, 0);
        const gobj = b.readUInt32BE(at + O[`${P}.fighter_gobj`]);
        const body = inRam(gobj) ? readBody(memory, gobj, O['FTStruct.lr']) : undefined;
        return {
            ...(body ? { body } : {}),
            pkind: b.readUInt8(at + O[`${P}.pkind`]),
            fkind: b.readUInt8(at + O[`${P}.fkind`]),
            stocks: b.readInt8(at + O[`${P}.stock_count`]),
            falls: b.readInt32BE(at + O[`${P}.falls`]),
            kos,
            damage: b.readInt32BE(at + O[`${P}.stock_damage_all`]),
        };
    });
    return {
        gkind: b.readUInt8(O['SCBattleState.gkind']),
        rules: b.readUInt8(O['SCBattleState.game_rules']),
        timeLimit: b.readUInt8(O['SCBattleState.time_limit']),
        timeRemain: b.readUInt32BE(O['SCBattleState.time_remain']),
        players,
    };
}

function readRaw(memory: GameMemory): SsbRaw | null {
    const scene = memory.read(BigInt(S.gSCManagerSceneData), O['SCCommonData.player'] + 1);
    const pointer = memory.read(BigInt(S.gSCManagerBattleState), 4)?.readUInt32BE(0);
    if (!scene || pointer === undefined) return null;
    const battle = readBattle(memory, pointer);
    const backup = readBackup(memory);
    const items = battle ? readItems(memory) : [];
    return {
        ...backup,
        ...(items.length > 0 ? { items } : {}),
        scene: scene.readUInt8(O['SCCommonData.scene_curr']),
        scenePrev: scene.readUInt8(O['SCCommonData.scene_prev']),
        battlePointer: pointer,
        player: scene.readUInt8(O['SCCommonData.player']),
        battle,
    };
}

export const ssbSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'map_2d', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NALE.0', { region: 'ssb64-us (decomp, matching sha1)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? ssbState(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};
