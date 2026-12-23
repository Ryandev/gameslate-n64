import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { BOARDS, CHARACTERS, MINIGAME_NAMES, OVERLAYS } from './data.js';

/*
 * Mario Party 3, US (ROM header NMVE, version 0). The mariopartyrd/marioparty3 decompilation
 * builds this ROM (sha1 6beb80ff…); addresses, offsets and struct sizes come from
 * tools/mp3-addresses.json through `gameslate-plugin addresses`, names from tools/gen-mp3-data.mjs.
 *
 * Live board positions:
 * - In `ovl_80_shared_board` (`gTotalSpaces` @ 0x80105210: u16 totalSpaces, u16 totalChains,
 *   SpaceData* @ +4, LinkData* @ +8; `FA250.c:1584-1606`) and `ovl_81_name` (`0x801050A0`..`+8`;
 *   `D1190.c:4-40`), `SpaceData.coords` holds 0.5 × rawMasuCoord (`5.0f * MBBackMdlScaleGet()`).
 * - Caching `{ locationId, spaces, chains }` in the session keeps P1..P4 and the active Millennium
 *   Star (`SpaceData.space_type == 14`) placed at `chains[clink][cidx]` even while `board-event` /
 *   `duel-event` overlays (`koopa`, `last5`, `chancetime`, `mgenter`, `mgresultboard`) swap out
 *   the board overlay. While walking on the board itself, `2 × player_obj->coords` tracks smooth
 *   step-by-step motion between spaces.
 */

export const GAME_ID = 'mario-party-3';
export const PLAYERS = [1, 2, 3, 4] as const;
const ITEM_SLOTS = 3;
const DUEL_MASU_GLOBALS = 0x801050a0;
const KSEG0_START = 0x80000000;
const KSEG0_END = 0x80800000;
/* MBMasuCreate scales RawMasuSpace coords by 5.0 * 0.1 = 0.5; multiply by 2 to match ROM maps */
const RAM_TO_MASU_SCALE = 2;
const SPACE_TYPE_START = 0;
const SPACE_TYPE_STAR = 14;
const DUEL_P1_BASE = 9;
const DUEL_P2_BASE = 7;
const CO_LOCATED_SPREAD = 14;
/*
 * GW_SYSTEM.playMode: bit 0x04 is Story play (gamework_data.h's comment), 0x01 a board and 0x02 a
 * duel. The mode select (modesel) writes 1 before a new or resumed Battle Royal and 2 before a
 * resumed duel and the duel tutorial; msetup and storyresult write 5 and 6 for a Story board and
 * duel. Nothing clears the Story bit on leaving Story Mode: the mode select's other duel path and
 * the board tutorial write (playMode & 4) | 2 and | 1, keeping whatever bit they find.
 */
const PLAY_MODE_BOARD = 0x01;
const PLAY_MODE_DUEL = 0x02;
const PLAY_MODE_STORY = 0x04;
/* Story Mode's 12 stages (GW_STORY.unk3[12], six boards and six duels) and the final battle (unkF, LAST) */
const STORY_STAGES = 12;
/* Story Mode's characters: the per-character records are GW_STORY.unk10[6][12], unk58[6], unk5E[6] */
export const STORY_CHARACTERS = 6;
/*
 * Each Story stage's map (current_board_index: a board, or a duel map's index) and kind, by
 * GW_STORY.unk0, the final battle last. msetup's Story stage setup (0x80108F74) reads them from
 * its tables at 0x80119478 and 0x80119488 (ids, checked against the ROM in map.test.ts); the TAS
 * replay (8696S) played every stage on these maps.
 */
export const STORY_STAGE_MAPS = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 5] as const;
export const STORY_STAGE_KINDS = [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 0, 2] as const;
/* stage kind 1 is a duel; 0 (a board) and 2 (the final battle, Stardust Battle) are Story board play */
export const STAGE_KIND_DUEL = 1;
export const STAGE_KIND_FINAL = 2;
/*
 * A stage's rank in GW_STORY.unk3/unkF, 0 before it's played. The TAS replay (8696S) ended with
 * seven 4s and six 3s, and its final screen showed seven S and six A. No run has shown 1 or 2:
 * they rank below A, but which letter each is isn't known, so they count together.
 */
const RANK_A = 3;
const RANK_S = 4;
/* Unlettered tallies the cleared stages whose rank is none of the letters (a hacked save's, HACKED-03) */
export const STORY_RANK_COUNTERS = ['S', 'A', 'BelowA', 'Unlettered'] as const;
/*
 * GW_STORY.unk2 (DIF): msetup copies it into each CPU opponent's GW_PLAYER.cpu_difficulty, enum
 * CPU_DIFFICULTY (CPU_EASY .. CPU_VERY_HARD), and the mode select shows one of four labels for it
 * (the pack's DIFFICULTIES).
 */

/** what an overlay is: the party boards and duel maps are play; their calls and results are
 * board events; the rest are menus, the title and the game's own debug screens */
export type OverlayKind =
    | 'minigame'
    | 'board'
    | 'duel'
    | 'board-event'
    | 'duel-event'
    | 'story'
    | 'menu'
    | 'title'
    | 'credits'
    | 'other';

const BOARD_OVERLAYS = new Set(['ChillyWaters', 'w02', 'w03', 'w04', 'w05', 'w06', 'w10']);
const BOARD_EVENTS = new Set([
    'boardcall',
    'boardresult',
    'boardresult2',
    'koopa',
    'last5',
    'majinlamp',
    'opboard',
    'opboardtutorial',
    'chancetime',
    'mgenter',
    'inst',
    'mgresultboard',
    'mgresultdealer',
    'mgresultduel',
    'mgresultbattle',
]);
const DUEL_EVENTS = new Set(['duelcall', 'duelresult', 'duelresult2', 'opduel', 'opdueltutorial']);
const DUEL_MAPS = [1, 2, 3, 4, 5, 6, 10] as const;
const DUEL_PLAYERS = 2;
const TUTORIAL_BOARD = 6;
const MENUS = new Set(['selmenu', 'selmenu2', 'modesel', 'msetup', 'filesel', 'option', 'mchar', 'mchar2', 'mgmode', 'name_7E']);

export function overlayKind(name: string | undefined): OverlayKind {
    if (name === undefined) return 'other';
    if (MINIGAME_NAMES.has(name)) return 'minigame';
    if (BOARD_OVERLAYS.has(name)) return 'board';
    if (/^duel\d\d$/.test(name)) return 'duel';
    if (BOARD_EVENTS.has(name)) return 'board-event';
    if (DUEL_EVENTS.has(name)) return 'duel-event';
    if (name === 'storycall' || name === 'storyresult' || /^mstory\d$/.test(name)) return 'story';
    if (MENUS.has(name)) return 'menu';
    if (name === 'opening') return 'title';
    if (name === 'staff') return 'credits';
    return 'other';
}

const PHASES: Readonly<Record<OverlayKind, GameState['phase']>> = {
    minigame: 'in_stage',
    board: 'in_stage',
    duel: 'in_stage',
    'board-event': 'cutscene',
    'duel-event': 'cutscene',
    story: 'cutscene',
    menu: 'menu',
    title: 'title',
    credits: 'cutscene',
    other: 'loading',
};

export interface Mp3SpaceRuntime {
    spaceType: number;
    x: number;
    y: number;
    z: number;
}

export interface Mp3BoardRuntime {
    spaces: Mp3SpaceRuntime[];
    chains: number[][];
}

/** One duel partner; id is enum PARTNERS (C.PARTNER_NONE for an empty slot). */
export interface Mp3Partner {
    id: number;
    hp: number;
    power: number;
    cost: number;
}

export interface Mp3Player {
    chr: number;
    stat: number;
    coins: number;
    stars: number;
    items: number[];
    /** gamePrize: coins won in minigames, for the Minigame Star */
    minigameCoins: number;
    /** coinPrize: the most coins held, for the Coin Star */
    mostCoins: number;
    /** stats.prize.hatenaPrize: Happening spaces landed on, for the Happening Star */
    happening: number;
    /** stats.partners: in a duel, the union holds the two partners (a board's prize stats otherwise) */
    partners: { front: Mp3Partner; back: Mp3Partner };
    clink?: number;
    cidx?: number;
    rev?: number;
    livePos?: [number, number, number];
}

/** What one poll reads. */
export interface Mp3Raw {
    overlay: number;
    board: number;
    totalTurns: number;
    turn: number;
    currentPlayer: number;
    /** GwSystem.bank_coins: the Koopa Bank's coins */
    bankCoins: number;
    players: Mp3Player[];
    boardRuntime?: Mp3BoardRuntime;
    /** GwSystem.playMode: PLAY_MODE_BOARD, _DUEL and _STORY bits */
    playMode: number;
    /**
     * Whether this session has seen the party's board or duel map since the last menu. Until the
     * board starts, GW_SYSTEM and GW_PLAYER keep the last game's counters (the board's init resets
     * them, ovl_80_shared_board 10C230.c), so boardcall's first frames would show them.
     */
    partyStarted: boolean;
    /** GwStory, read on every poll (all zeros before a save is loaded) */
    story: Mp3Story;
}

/** Story Mode's progress (GW_STORY; the storydebug screen labels its first bytes INDEX, CHR, DIF and LAST) */
export interface Mp3Story {
    /** unk0, INDEX: the stages cleared, 0..12 */
    stagesCleared: number;
    /** unk1, CHR: the player's character */
    character: number;
    /** unk3[12]: each stage's rank, 0 before it's played */
    stageRanks: number[];
    /** unkF, LAST: the final battle's rank */
    finalRank: number;
    /** unk2, DIF: enum CPU_DIFFICULTY, copied into the CPU opponents' cpu_difficulty */
    difficulty: number;
    /** each character's kept story, by character */
    records: Mp3StoryRecord[];
}

/**
 * A character's kept story (GW_STORY.unk10[c], unk58[c], unk5E[c]). On clearing a story,
 * storyresult (0x80107140) copies its 12 stage ranks, final rank and difficulty here, after asking
 * whether to replace a record already there. All zero: that character has no story kept.
 */
export interface Mp3StoryRecord {
    stageRanks: number[];
    finalRank: number;
    difficulty: number;
}

function locationOf(kind: OverlayKind, name: string, raw: Mp3Raw): string {
    if (kind === 'minigame') return name.replace(/_/g, '-');
    if (kind === 'duel') return `duel-map-${Number(name.slice('duel'.length))}`;
    if (kind === 'duel-event') return `duel-map-${DUEL_MAPS[raw.board] ?? raw.board + 1}`;
    if (kind === 'board' || kind === 'board-event') {
        if (raw.board === TUTORIAL_BOARD) return 'tutorial-board';
        return BOARDS[raw.board]?.id ?? `board-${raw.board}`;
    }
    return 'menus';
}

function partyCounters(raw: Mp3Raw, duel: boolean): Record<string, number> {
    const counters: Record<string, number> = {
        turn: raw.turn,
        totalTurns: raw.totalTurns,
        currentPlayer: raw.currentPlayer + 1,
        ...(duel ? {} : { bankCoins: raw.bankCoins }),
    };
    playersIn(raw, duel).forEach((p, i) => {
        const n = i + 1;
        counters[`p${n}Character`] = p.chr;
        counters[`p${n}Coins`] = p.coins;
        /* a duel's star field may hold another stat (DFD60.c treats it as damage), so it isn't shown */
        if (!duel) {
            counters[`p${n}Stars`] = p.stars;
            counters[`p${n}MinigameCoins`] = p.minigameCoins;
            counters[`p${n}MostCoins`] = p.mostCoins;
            counters[`p${n}Happening`] = p.happening;
        }
        p.items.forEach((item, slot) => {
            if (item !== C.ITEM_NONE) counters[`p${n}Item${slot + 1}`] = item;
        });
        if (duel) Object.assign(counters, partnerCounters(n, p.partners));
    });
    return counters;
}

function partnerCounters(n: number, partners: Mp3Player['partners']): Record<string, number> {
    const counters: Record<string, number> = {};
    for (const [slot, partner] of [['Front', partners.front], ['Back', partners.back]] as const) {
        if (partner.id === C.PARTNER_NONE) continue;
        /* enum PARTNERS ends at 11: another id is shown raw (fail-loud.md, "The game's own value") */
        const id = `p${n}${slot}Partner`;
        counters[id] = partner.id;
        counters[`${id}Hp`] = partner.hp;
        counters[`${id}Power`] = partner.power;
        counters[`${id}Cost`] = partner.cost;
    }
    return counters;
}

const playersIn = (raw: Mp3Raw, duel: boolean) => (duel ? raw.players.slice(0, DUEL_PLAYERS) : raw.players);

function playerBoardPlacement(
    p: Mp3Player,
    playerIdx: number,
    raw: Mp3Raw,
    rt: Mp3BoardRuntime,
    duel: boolean,
    liveOverlay: boolean,
): { x: number; y: number; z: number; headingDeg: number; spaceIdx: number } | null {
    const chain = p.clink !== undefined && raw.turn >= 1 ? rt.chains[p.clink] : undefined;
    const chainedIdx = chain && p.cidx !== undefined ? chain[p.cidx] : undefined;
    const fallbackType = duel ? (playerIdx === 0 ? DUEL_P1_BASE : DUEL_P2_BASE) : SPACE_TYPE_START;
    const startIdx = rt.spaces.findIndex(s => s.spaceType === fallbackType);
    const spaceIdx = chainedIdx ?? (startIdx >= 0 ? startIdx : -1);
    const space = rt.spaces[spaceIdx];
    if (!space) return null;

    /* Next space along the chain gives the arrow's direction of travel */
    let headingDeg = 0;
    if (chain && p.cidx !== undefined) {
        const step = (p.rev ?? 0) & 1 ? -1 : 1;
        const nextSpace = rt.spaces[chain[p.cidx + step] ?? -1];
        if (nextSpace && (nextSpace.x !== space.x || nextSpace.z !== space.z)) {
            const deg = (Math.atan2(nextSpace.x - space.x, -(nextSpace.z - space.z)) * 180) / Math.PI;
            headingDeg = ((deg % 360) + 360) % 360;
        }
    }

    if (liveOverlay && raw.turn >= 1 && p.livePos) {
        const [lx, ly, lz] = p.livePos;
        /* Trust Object.coords when reasonably near the board (avoids intro camera/cutscene props) */
        if (Math.hypot(lx - space.x, lz - space.z) <= 260) {
            return { x: lx, y: ly, z: lz, headingDeg, spaceIdx };
        }
    }
    return { x: space.x, y: space.y, z: space.z, headingDeg, spaceIdx };
}

function boardMapEntities(raw: Mp3Raw, kind: OverlayKind, duel: boolean): Pick<GameState, 'position' | 'npcs'> {
    const rt = raw.boardRuntime;
    if (!rt) return { position: null };
    const liveOverlay = kind === 'board' || kind === 'duel';
    const active = playersIn(raw, duel);
    const placements = active.map((p, i) => playerBoardPlacement(p, i, raw, rt, duel, liveOverlay));
    const p1 = placements[0];
    if (!p1) return { position: null };

    const npcs: NonNullable<GameState['npcs']> = [];
    /* Spread co-located players slightly so P2..P4 don't stack invisibly under P1 at Start */
    const offsets: ReadonlyArray<[number, number]> = [
        [0, 0],
        [CO_LOCATED_SPREAD, -CO_LOCATED_SPREAD],
        [-CO_LOCATED_SPREAD, CO_LOCATED_SPREAD],
        [CO_LOCATED_SPREAD, CO_LOCATED_SPREAD],
    ];
    active.slice(1).forEach((p, idx) => {
        const i = idx + 1;
        const spot = placements[i];
        if (!spot) return;
        const sameAsEarlier = placements.slice(0, i).some(prev => prev && Math.hypot(prev.x - spot.x, prev.z - spot.z) < 4);
        const [ox, oz] = sameAsEarlier ? (offsets[i] ?? [0, 0]) : [0, 0];
        const chrName = CHARACTERS[String(p.chr)] ?? `Player ${i + 1}`;
        const turnTag = raw.currentPlayer === i ? ' (turn)' : '';
        npcs.push({
            id: `p${i + 1}`,
            label: `P${i + 1} ${chrName}${turnTag}`,
            x: spot.x + ox,
            y: spot.y,
            z: spot.z + oz,
        });
    });

    if (!duel && (raw.turn >= 1 || raw.board === TUTORIAL_BOARD)) {
        rt.spaces.forEach((s, idx) => {
            if (s.spaceType === SPACE_TYPE_STAR) {
                npcs.push({ id: `star-${idx}`, label: 'Millennium Star', x: s.x, y: s.y, z: s.z });
            }
        });
    }

    return {
        position: { x: p1.x, y: p1.y, z: p1.z, headingDeg: p1.headingDeg },
        ...(npcs.length > 0 ? { npcs } : {}),
    };
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function mp3State(raw: Mp3Raw, asOf: number): GameState {
    const name = OVERLAYS[raw.overlay];
    const kind = overlayKind(name);
    const duel = kind === 'duel' || kind === 'duel-event';
    /* before the board starts, an event overlay (boardcall) would show the last game's counters */
    const party = (kind === 'board' || kind === 'duel' || ((kind === 'board-event' || kind === 'duel-event') && raw.partyStarted));
    const entities = party ? boardMapEntities(raw, kind, duel) : { position: null };
    return {
        phase: PHASES[kind],
        provenance: { source: 'ram', asOf },
        locationId: name === undefined ? 'menus' : locationOf(kind, name, raw),
        ...(kind === 'minigame' || kind === 'board' || kind === 'duel' ? { variant: kind } : {}),
        ...entities,
        objectives: {},
        flags: party
            ? Object.fromEntries(playersIn(raw, duel).map((p, i) => [`p${i + 1}Cpu`, (p.stat & C.PLAYER_IS_CPU) !== 0]))
            : {},
        counters: {
            ...(party ? partyCounters(raw, duel) : {}),
            ...(storyShown(raw, raw.story, kind) ? storyCounters(raw.story) : {}),
            ...(kind === 'menu' || kind === 'story' ? recordCounters(raw.story.records) : {}),
        },
    };
}

/*
 * Story progress shows in Story play. The Story bit can outlive Story Mode (PLAY_MODE_STORY), so
 * during play the map and kind must also be the current stage's ('stage'); on menus and Story's
 * own screens the bit alone decides ('bit'). The title (Story's opening runs it, TAS frame 1857)
 * and the staff roll after the final battle are Story's too. An unnamed overlay ('other') may sit
 * between boards in a later party, so it takes the stage check.
 */
const STORY_GATES: Readonly<Record<OverlayKind, 'stage' | 'bit'>> = {
    minigame: 'stage',
    board: 'stage',
    duel: 'stage',
    'board-event': 'stage',
    'duel-event': 'stage',
    other: 'stage',
    story: 'bit',
    menu: 'bit',
    title: 'bit',
    credits: 'bit',
};

function storyShown(raw: Mp3Raw, story: Mp3Story, kind: OverlayKind): boolean {
    if ((raw.playMode & PLAY_MODE_STORY) === 0) return false;
    if (STORY_GATES[kind] === 'bit') return true;
    const stage = story.stagesCleared;
    /* a key into the stage tables: one past them leaves the story's progress out, not the state */
    if (stage > STORY_STAGES) return false;
    const playBit = STORY_STAGE_KINDS[stage] === STAGE_KIND_DUEL ? PLAY_MODE_DUEL : PLAY_MODE_BOARD;
    return STORY_STAGE_MAPS[stage] === raw.board && (raw.playMode & (PLAY_MODE_BOARD | PLAY_MODE_DUEL)) === playBit;
}

/** S, A, below-A and unlettered tallies of the ranks given, each from zero. A rank that is none of
 * the letters (0 or past S on a cleared stage, a hacked save's) is tallied as Unlettered, so the
 * tallies still add up to the stages cleared (HACKED-03) */
function rankTally(ranks: readonly number[], prefix: string): Record<string, number> {
    const counters: Record<string, number> = Object.fromEntries(STORY_RANK_COUNTERS.map(r => [`${prefix}${r}`, 0]));
    for (const rank of ranks) {
        const letter = rank < 1 || rank > RANK_S ? 'Unlettered' : rank === RANK_S ? 'S' : rank === RANK_A ? 'A' : 'BelowA';
        const id = `${prefix}${letter}`;
        counters[id] = (counters[id] ?? 0) + 1;
    }
    return counters;
}

/* storyRecords counts the characters with a kept story, so "none kept" differs from "not read" */
function recordCounters(records: readonly Mp3StoryRecord[]): Record<string, number> {
    if (records.length !== STORY_CHARACTERS) throw new Error(`Mario Party 3 Story Mode records must be ${STORY_CHARACTERS}, read ${records.length}`);
    const counters: Record<string, number> = { storyRecords: 0 };
    records.forEach((record, chr) => {
        if (record.stageRanks.length !== STORY_STAGES) throw new Error(`Mario Party 3 Story Mode record ranks must be ${STORY_STAGES}, read ${record.stageRanks.length}`);
        const ranks = [...record.stageRanks, record.finalRank];
        if (ranks.every(r => r === 0) && record.difficulty === 0) return;
        /* a kept story's 0 is a stage it holds no rank for (a gap), not a cleared stage */
        const cleared = ranks.filter(r => r !== 0);
        /* a difficulty past the four labels (a hacked save's) is sent as held: the panel shows its number */
        Object.assign(counters, { [`storyRecord${chr}Difficulty`]: record.difficulty }, rankTally(cleared, `storyRecord${chr}Ranks`));
        counters.storyRecords = (counters.storyRecords ?? 0) + 1;
    });
    return counters;
}

function storyCounters(story: Mp3Story): Record<string, number> {
    if (story.stageRanks.length !== STORY_STAGES) throw new Error(`Mario Party 3 Story Mode stage ranks must be ${STORY_STAGES}, read ${story.stageRanks.length}`);
    /* only the stages cleared so far count, so an earlier story's bytes past them can't. A count past
     * the stage tables (a hacked save's) is shown as held, with the ranks of every stage it holds */
    const finalCleared = story.stagesCleared >= STORY_STAGES && story.finalRank !== 0;
    const ranked = [...story.stageRanks.slice(0, story.stagesCleared), ...(finalCleared ? [story.finalRank] : [])];
    /* stages the count holds past the rank tables have no rank byte: each is a stage with no letter */
    const ranks = [...ranked, ...Array<number>(Math.max(0, story.stagesCleared - ranked.length)).fill(0)];
    return {
        /* the character and difficulty are keys into labels: one past them (a hacked save's) is sent as held, the panel showing its number */
        storyCharacter: story.character,
        storyDifficulty: story.difficulty,
        storyStages: ranks.length,
        ...rankTally(ranks, 'storyRanks'),
        storyStagesTotal: STORY_STAGES + 1,
    };
}

const at = (address: number) => BigInt(address);
const isRamPtr = (ptr: number) => ptr >= KSEG0_START && ptr < KSEG0_END;
const SYS = 'GW_SYSTEM';
const PL = 'GW_PLAYER';
const SYSTEM_BYTES = O[`${SYS}.bank_coins`] + 2;

function readBoardRuntime(memory: GameMemory, globalsAddr: number): Mp3BoardRuntime | undefined {
    const hdr = memory.read(at(globalsAddr), 12);
    if (!hdr) return undefined;
    const totalSpaces = hdr.readUInt16BE(0);
    const totalChains = hdr.readUInt16BE(2);
    const spacesPtr = hdr.readUInt32BE(4);
    const linksPtr = hdr.readUInt32BE(8);
    if (
        totalSpaces === 0 ||
        totalSpaces > 256 ||
        totalChains === 0 ||
        totalChains > 64 ||
        !isRamPtr(spacesPtr) ||
        !isRamPtr(linksPtr)
    ) {
        return undefined;
    }
    const spaceBuf = memory.read(at(spacesPtr), totalSpaces * SIZES.SpaceData);
    const linkBuf = memory.read(at(linksPtr), totalChains * SIZES.LinkData);
    if (!spaceBuf || !linkBuf) return undefined;

    const spaces: Mp3SpaceRuntime[] = [];
    for (let i = 0; i < totalSpaces; i++) {
        const base = i * SIZES.SpaceData;
        const cOff = base + O['SpaceData.coords'];
        const x = spaceBuf.readFloatBE(cOff) * RAM_TO_MASU_SCALE;
        const y = spaceBuf.readFloatBE(cOff + 4) * RAM_TO_MASU_SCALE;
        const z = spaceBuf.readFloatBE(cOff + 8) * RAM_TO_MASU_SCALE;
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || Math.abs(x) > 4096 || Math.abs(z) > 4096) {
            return undefined;
        }
        spaces.push({ spaceType: spaceBuf.readUInt8(base + O['SpaceData.space_type']), x, y, z });
    }

    const chains: number[][] = [];
    for (let c = 0; c < totalChains; c++) {
        const base = c * SIZES.LinkData;
        const len = linkBuf.readInt16BE(base + O['LinkData.chainIndicies']);
        const ptr = linkBuf.readUInt32BE(base + O['LinkData.spaces']);
        if (len <= 0 || len > 128 || !isRamPtr(ptr)) return undefined;
        const idxBuf = memory.read(at(ptr), len * 2);
        if (!idxBuf) return undefined;
        const chain: number[] = [];
        for (let k = 0; k < len; k++) {
            const idx = idxBuf.readInt16BE(k * 2);
            if (idx < 0 || idx >= totalSpaces) return undefined;
            chain.push(idx);
        }
        chains.push(chain);
    }
    return { spaces, chains };
}

function readLiveObjectPos(memory: GameMemory, objPtr: number): [number, number, number] | undefined {
    if (!isRamPtr(objPtr)) return undefined;
    const vec = memory.read(at(objPtr + O['Object.coords']), 12);
    if (!vec) return undefined;
    const x = vec.readFloatBE(0) * RAM_TO_MASU_SCALE;
    const y = vec.readFloatBE(4) * RAM_TO_MASU_SCALE;
    const z = vec.readFloatBE(8) * RAM_TO_MASU_SCALE;
    return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) && Math.abs(x) <= 4096 && Math.abs(z) <= 4096
        ? [x, y, z]
        : undefined;
}

type MemoryBytes = NonNullable<ReturnType<GameMemory['read']>>;

function readPartner(players: MemoryBytes, base: number, slot: 'front' | 'back'): Mp3Partner {
    const field = (name: 'ID' | 'Hp' | 'Power' | 'Cost') => players.readInt8(base + O[`${PL}.stats.partners.${slot}${name}`]);
    return { id: field('ID'), hp: field('Hp'), power: field('Power'), cost: field('Cost') };
}

/** What a session carries between polls: the board graph, and whether the party's board has started */
interface Mp3Session {
    cache: { locationId: string; runtime: Mp3BoardRuntime } | null;
    partyStarted: boolean;
}

/*
 * A duel's intro runs before its map, and has started it: in all six duels the TAS replay (8696S)
 * played, opduel's first snapshot read turn 1 while duelcall before it read the last duel's turn.
 */
const DUEL_INTRO = 'opduel';

/* the board's own overlay (or a duel's intro) starts a party; a menu, title or Story screen ends it */
const PARTY_STEPS: Readonly<Record<OverlayKind, 'start' | 'end' | 'keep'>> = {
    board: 'start',
    duel: 'start',
    menu: 'end',
    title: 'end',
    story: 'end',
    credits: 'end',
    'board-event': 'keep',
    'duel-event': 'keep',
    minigame: 'keep',
    other: 'keep',
};

function partyStartedAfter(kind: OverlayKind, name: string | undefined, before: boolean): boolean {
    if (name === DUEL_INTRO) return true;
    const step = PARTY_STEPS[kind];
    return step === 'keep' ? before : step === 'start';
}

function readStory(story: MemoryBytes): Mp3Story {
    const bytes = (offset: number, length: number) => Array.from({ length }, (_, i) => story.readUInt8(offset + i));
    return {
        stagesCleared: story.readUInt8(O['GW_STORY.unk0']),
        character: story.readUInt8(O['GW_STORY.unk1']),
        difficulty: story.readUInt8(O['GW_STORY.unk2']),
        stageRanks: bytes(O['GW_STORY.unk3'], STORY_STAGES),
        finalRank: story.readUInt8(O['GW_STORY.unkF']),
        records: Array.from({ length: STORY_CHARACTERS }, (_, chr) => ({
            stageRanks: bytes(O['GW_STORY.unk10'] + chr * STORY_STAGES, STORY_STAGES),
            finalRank: story.readUInt8(O['GW_STORY.unk58'] + chr),
            difficulty: story.readUInt8(O['GW_STORY.unk5E'] + chr),
        })),
    };
}

function readRaw(memory: GameMemory, session: Mp3Session): { raw: Mp3Raw; next: Mp3Session } | null {
    const { cache } = session;
    const overlay = memory.read(at(S.omovl), 4);
    const sys = memory.read(at(S.GwSystem), SYSTEM_BYTES);
    const players = memory.read(at(S.GwPlayer), SIZES.GW_PLAYER * PLAYERS.length);
    const story = memory.read(at(S.GwStory), SIZES.GW_STORY);
    if (!overlay || !sys || !players || !story) return null;

    const ovlIdx = overlay.readInt32BE(0);
    const ovlName = OVERLAYS[ovlIdx];
    const kind = overlayKind(ovlName);
    const boardIdx = sys.readInt8(O[`${SYS}.current_board_index`]);
    const liveOverlay = kind === 'board' || kind === 'duel';

    const baseRaw: Mp3Raw = {
        overlay: ovlIdx,
        board: boardIdx,
        totalTurns: sys.readInt8(O[`${SYS}.total_turns`]),
        turn: sys.readInt8(O[`${SYS}.current_turn`]),
        currentPlayer: sys.readInt8(O[`${SYS}.current_player_index`]),
        bankCoins: sys.readInt16BE(O[`${SYS}.bank_coins`]),
        playMode: sys.readUInt8(O[`${SYS}.playMode`]),
        partyStarted: partyStartedAfter(kind, ovlName, session.partyStarted),
        story: readStory(story),
        players: PLAYERS.map((_, i) => {
            const base = i * SIZES.GW_PLAYER;
            const objPtr = players.readUInt32BE(base + O[`${PL}.player_obj`]);
            const livePos = liveOverlay ? readLiveObjectPos(memory, objPtr) : undefined;
            return {
                chr: players.readUInt8(base + O[`${PL}.chr`]),
                stat: players.readUInt8(base + O[`${PL}.stat`]),
                coins: players.readInt16BE(base + O[`${PL}.coin`]),
                stars: players.readInt8(base + O[`${PL}.star`]),
                items: Array.from({ length: ITEM_SLOTS }, (_, s) => players.readInt8(base + O[`${PL}.itemNo`] + s)),
                minigameCoins: players.readInt16BE(base + O[`${PL}.gamePrize`]),
                mostCoins: players.readInt16BE(base + O[`${PL}.coinPrize`]),
                happening: players.readInt8(base + O[`${PL}.stats.prize.hatenaPrize`]),
                partners: {
                    front: readPartner(players, base, 'front'),
                    back: readPartner(players, base, 'back'),
                },
                clink: players.readInt8(base + O[`${PL}.clink`]),
                cidx: players.readInt8(base + O[`${PL}.cidx`]),
                rev: players.readUInt8(base + O[`${PL}.rev`]),
                ...(livePos ? { livePos } : {}),
            };
        }),
    };

    const locId = ovlName === undefined ? 'menus' : locationOf(kind, ovlName, baseRaw);
    let nextCache = cache;
    let boardRuntime: Mp3BoardRuntime | undefined;
    if (kind === 'menu' || kind === 'title' || kind === 'credits' || kind === 'story') {
        nextCache = null;
    } else if (kind === 'board') {
        boardRuntime = readBoardRuntime(memory, S.gTotalSpaces);
        if (boardRuntime) nextCache = { locationId: locId, runtime: boardRuntime };
    } else if (kind === 'duel') {
        boardRuntime = readBoardRuntime(memory, DUEL_MASU_GLOBALS);
        if (boardRuntime) nextCache = { locationId: locId, runtime: boardRuntime };
    } else if ((kind === 'board-event' || kind === 'duel-event') && cache?.locationId === locId) {
        boardRuntime = cache.runtime;
    }

    return {
        raw: boardRuntime ? { ...baseRaw, boardRuntime } : baseRaw,
        next: { cache: nextCache, partyStarted: baseRaw.partyStarted },
    };
}

export const mp3Source: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'map_2d', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NMVE.0', { region: 'marioparty3-us (decomp, matching sha1)' }]]),
    executableHints: [],
    createSession: memory => {
        /* attached mid-party, the counters wait for the board's own overlay: they can't be told from a stale game's */
        let session: Mp3Session = { cache: null, partyStarted: false };
        return {
            poll: () => {
                const res = readRaw(memory, session);
                if (!res) return null;
                session = res.next;
                return mp3State(res.raw, Date.now());
            },
            close: () => {
                session = { cache: null, partyStarted: false };
            },
        };
    },
};
