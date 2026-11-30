import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './ssb64-addresses.js';

/*
 * Super Smash Bros., US (ROM header NALE, version 0). The VetriTheRetri/ssb-decomp-re decomp
 * builds this ROM (sha1 e2929e10…); addresses, offsets and constants come from
 * tools/ssb64-addresses.json through `gameslate-plugin addresses` (US symbol table, C89 probe,
 * sizes checked against the symbol table's spacing). gSCManagerBattleState is a pointer to the
 * battle being played, which the opening movies also set: only a battle scene is play.
 */

export const GAME_ID = 'smash-bros-64';

/** FTKind, the playable fighters */
export const FIGHTERS = [
    'Mario',
    'Fox',
    'Donkey Kong',
    'Samus',
    'Luigi',
    'Link',
    'Yoshi',
    'Captain Falcon',
    'Kirby',
    'Pikachu',
    'Jigglypuff',
    'Ness',
] as const;

/** GRKind: the stages a battle is on, by id (bonus stages after these) */
export const STAGES = [
    { id: 'peachs-castle', name: "Peach's Castle" },
    { id: 'sector-z', name: 'Sector Z' },
    { id: 'congo-jungle', name: 'Congo Jungle' },
    { id: 'planet-zebes', name: 'Planet Zebes' },
    { id: 'hyrule-castle', name: 'Hyrule Castle' },
    { id: 'yoshis-island', name: "Yoshi's Island" },
    { id: 'dream-land', name: 'Dream Land' },
    { id: 'saffron-city', name: 'Saffron City' },
    { id: 'mushroom-kingdom', name: 'Mushroom Kingdom' },
    { id: 'dream-land-beta', name: 'Dream Land (beta)' },
    { id: 'test-stage', name: 'Test stage' },
    { id: 'how-to-play', name: 'How to Play' },
    { id: 'yoshis-island-small', name: "Yoshi's Island (1P)" },
    { id: 'meta-crystal', name: 'Meta Crystal' },
    { id: 'duel-zone', name: 'Duel Zone' },
    { id: 'race-to-the-finish', name: 'Race to the Finish' },
    { id: 'final-destination', name: 'Final Destination' },
] as const;
/* GRKind: Break the Targets per fighter, then Board the Platforms per fighter */
const TARGETS_FIRST = STAGES.length;
const PLATFORMS_FIRST = TARGETS_FIRST + FIGHTERS.length;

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
}

/** Every FTKind a battle can hold, by kind: the playable fighters, then the 1P game's own. */
export function fighterName(fkind: number): string | undefined {
    const playable = FIGHTERS[fkind];
    if (playable) return playable;
    if (fkind === C.nFTKindBoss) return 'Master Hand';
    if (fkind === C.nFTKindMMario) return 'Metal Mario';
    if (fkind >= C.nFTKindNStart && fkind <= C.nFTKindNNess) {
        const of = FIGHTERS[fkind - C.nFTKindNStart];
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

/** Raw values in, a GameState out (pure: the tests drive it). */
export function ssbState(raw: SsbRaw, asOf: number): GameState {
    const phase = phaseOf(raw);
    const battle = phase === 'in_stage' ? raw.battle : null;
    const kind = battleKind(raw);
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId: battle ? stageId(battle.gkind) : 'menus',
        ...(battle && kind ? { variant: kind } : {}),
        position: null,
        inventory: [],
        objectives: {},
        flags: battle ? Object.fromEntries(battle.players.map((p, i) => [`p${i + 1}Cpu`, p.pkind === COMPUTER])) : {},
        counters: battle
            ? {
                  ...portCounters(battle.players, (battle.rules & (RULE_STOCK | RULE_1P)) !== 0),
                  /* no timer when the time rule's limit is infinite (ifcommon.c draws none) */
                  ...(battle.rules & RULE_TIME && battle.timeLimit !== C.SCBATTLE_TIMELIMIT_INFINITE
                      ? { timeLeft: Math.ceil(battle.timeRemain / TICS_PER_SECOND) }
                      : {}),
              }
            : {},
    };
}

/* KSEG0, where a live pointer into the console's RAM lands */
const RAM_START = 0x80000000;
const RAM_END = 0x80800000;
const P = 'SCPlayerData';

function readBattle(memory: GameMemory, pointer: number | undefined): SsbRaw['battle'] {
    if (pointer === undefined || pointer < RAM_START || pointer >= RAM_END) return null;
    const b = memory.read(BigInt(pointer), SIZES.SCBattleState);
    if (!b) return null;
    const players = Array.from({ length: C.GMCOMMON_PLAYERS_MAX }, (_, i): SsbPlayer => {
        const at = O['SCBattleState.players'] + i * SIZES.SCPlayerData;
        const kos = Array.from({ length: C.GMCOMMON_PLAYERS_MAX }, (_, k) =>
            b.readInt32BE(at + O[`${P}.total_kos_players`] + k * 4),
        ).reduce((sum, n) => sum + n, 0);
        return {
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
    return {
        scene: scene.readUInt8(O['SCCommonData.scene_curr']),
        scenePrev: scene.readUInt8(O['SCCommonData.scene_prev']),
        battlePointer: pointer,
        player: scene.readUInt8(O['SCCommonData.player']),
        battle: readBattle(memory, pointer),
    };
}

export const ssbSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'stats', 'chat_chips'],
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
