import { describe, expect, it } from 'vitest';
import { STORY_RANK_COUNTERS, mp3Source, mp3State, overlayKind, type Mp3Raw, type Mp3Story } from './source.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { mp3Pack } from './pack.js';
import { OVERLAYS } from './data.js';
import { console64 } from '../fake-console.js';

const NO_PARTNERS = { front: { id: C.PARTNER_NONE, hp: 0, power: 0, cost: 0 }, back: { id: C.PARTNER_NONE, hp: 0, power: 0, cost: 0 } };

const ovl = (name: string) => {
    const i = OVERLAYS.indexOf(name);
    if (i < 0) throw new Error(`no overlay ${name}`);
    return i;
};

/* GwStory before any save is loaded: all zeros */
const ZERO_STORY: Mp3Story = {
    stagesCleared: 0,
    character: 0,
    difficulty: 0,
    stageRanks: Array.from({ length: 12 }, () => 0),
    finalRank: 0,
    records: Array.from({ length: 6 }, () => ({ stageRanks: Array.from({ length: 12 }, () => 0), finalRank: 0, difficulty: 0 })),
};

/* live, 2026-12-01: a new Battle Royal on Chilly Waters, turn 1 of 20, everyone on 10 coins */
const RAW: Mp3Raw = {
    overlay: ovl('ChillyWaters'),
    board: 0,
    totalTurns: 20,
    turn: 1,
    currentPlayer: 0,
    bankCoins: 5,
    playMode: 1,
    partyStarted: true,
    story: ZERO_STORY,
    players: [
        { chr: 2, stat: 0, coins: 10, stars: 0, items: [C.ITEM_NONE, C.ITEM_NONE, C.ITEM_NONE], minigameCoins: 0, mostCoins: 10, happening: 0, partners: NO_PARTNERS },
        { chr: 0, stat: C.PLAYER_IS_CPU, coins: 10, stars: 0, items: [0, C.ITEM_NONE, C.ITEM_NONE], minigameCoins: 20, mostCoins: 31, happening: 2, partners: NO_PARTNERS },
        { chr: 1, stat: C.PLAYER_IS_CPU, coins: 10, stars: 1, items: [C.ITEM_NONE, C.ITEM_NONE, C.ITEM_NONE], minigameCoins: 0, mostCoins: 10, happening: 0, partners: NO_PARTNERS },
        { chr: 3, stat: C.PLAYER_IS_CPU, coins: 10, stars: 0, items: [C.ITEM_NONE, C.ITEM_NONE, C.ITEM_NONE], minigameCoins: 0, mostCoins: 10, happening: 0, partners: NO_PARTNERS },
    ],
};

describe('Mario Party 3', () => {
    it('places the overlays it knows (ovl_48_ChillyWaters is index 0x48; boot read opening)', () => {
        expect(ovl('ChillyWaters')).toBe(0x48);
        expect(ovl('hand_line_sinker')).toBe(1);
        expect(OVERLAYS[122]).toBe('opening');
    });

    it.each([
        ['ChillyWaters', 'board'],
        ['w06', 'board'],
        ['duel03', 'duel'],
        ['ice_rink_risk', 'minigame'],
        ['dizzy_dinghies', 'minigame'],
        ['boardcall', 'board-event'],
        ['mgresultboard', 'board-event'],
        ['mstory2', 'story'],
        ['modesel', 'menu'],
        ['opening', 'title'],
        ['staff', 'credits'],
        ['sldebug', 'other'],
        [undefined, 'other'],
    ])('calls the overlay %s a %s', (name, kind) => {
        expect(overlayKind(name)).toBe(kind);
    });

    it.each([
        ['a board', RAW, { phase: 'in_stage', locationId: 'chilly-waters', variant: 'board' }],
        ['another board', { ...RAW, overlay: ovl('w06'), board: 5 }, { locationId: 'waluigis-island' }],
        ['a duel map', { ...RAW, overlay: ovl('duel02') }, { phase: 'in_stage', locationId: 'duel-map-2', variant: 'duel' }],
        [
            'a minigame',
            { ...RAW, overlay: ovl('ice_rink_risk') },
            { phase: 'in_stage', locationId: 'ice-rink-risk', variant: 'minigame', counters: {} },
        ],
        ['the board intro', { ...RAW, overlay: ovl('opboard') }, { phase: 'cutscene', locationId: 'chilly-waters' }],
        ['the mode select', { ...RAW, overlay: ovl('modesel') }, { phase: 'menu', locationId: 'menus', counters: {} }],
        ['the opening', { ...RAW, overlay: ovl('opening') }, { phase: 'title', locationId: 'menus' }],
        ['an overlay past the table', { ...RAW, overlay: 500 }, { phase: 'loading', locationId: 'menus' }],
        /* review 2026-12-01: in a duel current_board_index is the duel map's (opduel's 6-entry table) */
        ['the duel intro', { ...RAW, overlay: ovl('opduel'), board: 2 }, { phase: 'cutscene', locationId: 'duel-map-3' }],
        ['the last duel map', { ...RAW, overlay: ovl('duelresult'), board: 6 }, { locationId: 'duel-map-10' }],
        /* review: w10 is board index 6, which board.h's enum doesn't name; live it's the tutorial */
        ['the tutorial board', { ...RAW, overlay: ovl('w10'), board: 6 }, { phase: 'in_stage', locationId: 'tutorial-board' }],
        ['a board index past the enum', { ...RAW, board: 7 }, { locationId: 'board-7' }],
    ])('reads %s', (_, raw, expected) => {
        expect(mp3State(raw, 0)).toMatchObject(expected);
        /* the pack reads no item list anywhere: inventory is left out (not tracked), not "holds nothing" */
        expect(mp3State(raw, 0)).not.toHaveProperty('inventory');
    });

    it("counts each player's character, coins, stars and items, and who's a CPU", () => {
        const state = mp3State(RAW, 0);
        expect(state.counters).toMatchObject({
            turn: 1,
            totalTurns: 20,
            currentPlayer: 1,
            p1Character: 2,
            p1Coins: 10,
            p2Item1: 0,
            p3Stars: 1,
        });
        expect(state.counters).not.toHaveProperty('p1Item1');
        expect(state.flags).toMatchObject({ p1Cpu: false, p2Cpu: true });
    });

    /* the end-of-game bonus stars: minigame coins won (mgresultboard 4E6DC0.c:88), the most coins
     * held (shared_board 105D50.c:150), Happening spaces landed on (10C230.c:2659) */
    it('tracks the bonus-star races and the bank on a board', () => {
        expect(mp3State(RAW, 0).counters).toMatchObject({
            bankCoins: 5,
            p2MinigameCoins: 20,
            p2MostCoins: 31,
            p2Happening: 2,
            p1MostCoins: 10,
        });
    });

    it('has no bonus-star races or bank in a duel (that union holds partners there)', () => {
        const counters = mp3State({ ...RAW, overlay: ovl('duel02') }, 0).counters;
        expect(counters).not.toHaveProperty('bankCoins');
        expect(counters).not.toHaveProperty('p1MostCoins');
        expect(counters).not.toHaveProperty('p1Happening');
    });

    /* review 2026-12-01: a duel has two players (MBD_MAX_PLAYERS); GwPlayer[2..3] keep the last
     * party's values, and a duel's star field may be another stat, so it isn't shown */
    it('shows only the two duellists, without stars', () => {
        const state = mp3State({ ...RAW, overlay: ovl('duel02') }, 0);
        expect(state.counters).toMatchObject({ p1Coins: 10, p2Coins: 10 });
        expect(state.counters).not.toHaveProperty('p3Character');
        expect(state.counters).not.toHaveProperty('p1Stars');
        expect(state.flags).not.toHaveProperty('p3Cpu');
        expect(mp3Pack.describeState?.(state)).toEqual([
            'Arrowhead, turn 1 of 20, player 1 to go',
            'P1 Peach: 10 coins',
            'P2 Mario (CPU): 10 coins',
        ]);
    });

    it('describes the board and the players', () => {
        expect(mp3Pack.describeState?.(mp3State(RAW, 0))).toEqual([
            'Chilly Waters, turn 1 of 20, player 1 to go',
            'P1 Peach: 0 stars, 10 coins',
            'P2 Mario (CPU): 0 stars, 10 coins',
            'P3 Luigi (CPU): 1 stars, 10 coins',
            'P4 Yoshi (CPU): 0 stars, 10 coins',
        ]);
        expect(mp3Pack.describeState?.(mp3State({ ...RAW, overlay: ovl('ice_rink_risk') }, 0))).toEqual([
            'playing the minigame Ice Rink Risk',
        ]);
    });

    const DUEL: Mp3Raw = {
        ...RAW,
        overlay: ovl('duel02'),
        players: RAW.players.map((p, i) =>
            i === 0
                ? { ...p, partners: { front: { id: 9, hp: 3, power: 2, cost: 1 }, back: { id: 0, hp: 1, power: 1, cost: 0 } } }
                : i === 1
                  ? { ...p, partners: { ...NO_PARTNERS, front: { id: 11, hp: 2, power: 3, cost: 2 } } }
                  : p,
        ),
    };

    it("shows each duellist's partners, and none for an empty slot", () => {
        const state = mp3State(DUEL, 0);
        expect(state.counters).toMatchObject({
            p1FrontPartner: 9,
            p1FrontPartnerHp: 3,
            p1FrontPartnerPower: 2,
            p1FrontPartnerCost: 1,
            p1BackPartner: 0,
            p2FrontPartner: 11,
        });
        expect(state.counters).not.toHaveProperty('p2BackPartner');
        expect(mp3Pack.describeState?.(state)).toEqual([
            'Arrowhead, turn 1 of 20, player 1 to go',
            'P1 Peach: 10 coins; partners: front Thwomp (3 HP), back Koopa (1 HP)',
            'P2 Mario (CPU): 10 coins; partners: front Baby Bowser (2 HP)',
        ]);
    });

    /* a hacked value is shown as the game holds it (fail-loud.md, "The game's own value", HACKED-01, decided 2026-12-17) */
    it('shows a partner id that enum PARTNERS does not have, raw', () => {
        const raw = { ...DUEL, players: DUEL.players.map((p, i) => (i === 0 ? { ...p, partners: { ...NO_PARTNERS, back: { id: 20, hp: 1, power: 1, cost: 1 } } } : p)) };
        const state = mp3State(raw, 0);
        expect(state.phase).toBe('in_stage');
        expect(state.counters).toMatchObject({ p1BackPartner: 20, p1BackPartnerHp: 1 });
        expect(mp3Pack.describeState?.(state)?.[1]).toMatch(/back \? \(1 HP\)/);
    });

    /* the partner fields share a union with the board's prize stats, so a board shows none */
    it('shows no partners on a party board', () => {
        const counters = mp3State({ ...DUEL, overlay: ovl('ChillyWaters') }, 0).counters;
        expect(Object.keys(counters ?? {}).filter(k => k.includes('Partner'))).toEqual([]);
    });

    it("reads a duellist's partners at the decomp's offsets", () => {
        const c = console64('NMVE.0');
        c.write(S.omovl, 4, ovl('duel04'));
        const p1 = S.GwPlayer;
        c.write(p1 + O['GW_PLAYER.stats.partners.frontID'], 1, 7);
        c.write(p1 + O['GW_PLAYER.stats.partners.frontHp'], 1, 2);
        c.write(p1 + O['GW_PLAYER.stats.partners.frontPower'], 1, 3);
        c.write(p1 + O['GW_PLAYER.stats.partners.frontCost'], 1, 2);
        c.write(p1 + O['GW_PLAYER.stats.partners.backID'], 1, 0xff);
        const counters = mp3Source.createSession(c.memory)?.poll()?.counters;
        expect(counters).toMatchObject({ p1FrontPartner: 7, p1FrontPartnerHp: 2, p1FrontPartnerPower: 3, p1FrontPartnerCost: 2 });
        expect(counters).not.toHaveProperty('p1BackPartner');
    });

    it("reads the console at the decomp's addresses", () => {
        const c = console64('NMVE.0');
        c.write(S.omovl, 4, ovl('w03'));
        c.write(S.GwSystem + O['GW_SYSTEM.current_board_index'], 1, 2);
        c.write(S.GwSystem + O['GW_SYSTEM.total_turns'], 1, 35);
        c.write(S.GwSystem + O['GW_SYSTEM.current_turn'], 1, 12);
        c.write(S.GwSystem + O['GW_SYSTEM.current_player_index'], 1, 3);
        const p2 = S.GwPlayer + SIZES.GW_PLAYER;
        c.write(p2 + O['GW_PLAYER.chr'], 1, 6);
        c.write(p2 + O['GW_PLAYER.coin'], 2, 47);
        c.write(p2 + O['GW_PLAYER.star'], 1, 3);
        c.write(p2 + O['GW_PLAYER.itemNo'] + 1, 1, 13);
        c.write(p2 + O['GW_PLAYER.coinPrize'], 2, 52);
        c.write(p2 + O['GW_PLAYER.stats.prize.hatenaPrize'], 1, 4);
        c.write(S.GwSystem + O['GW_SYSTEM.bank_coins'], 2, 15);
        expect(mp3Source.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'in_stage',
            locationId: 'spiny-desert',
            counters: {
                turn: 12,
                totalTurns: 35,
                currentPlayer: 4,
                p2Character: 6,
                p2Coins: 47,
                p2Stars: 3,
                p2Item2: 13,
                p2MostCoins: 52,
                p2Happening: 4,
                bankCoins: 15,
            },
        });
    });

    const NONE = Array.from({ length: 12 }, () => 0);
    const NO_RECORD = { stageRanks: NONE, finalRank: 0, difficulty: 0 };
    const NO_RECORDS = Array.from({ length: 6 }, () => NO_RECORD);
    /* TAS replay (8696S), the final save screen: Luigi on very hard (DIF 3), all 12 stages and the final battle, seven S and six A */
    const STORY: Mp3Story = { stagesCleared: 12, character: 1, difficulty: 3, stageRanks: [3, 4, 3, 4, 3, 4, 3, 4, 3, 4, 4, 3], finalRank: 4, records: NO_RECORDS };
    /* Story play on a Story board, as the TAS read it (playMode 5) */
    const STORY_RAW: Mp3Raw = { ...RAW, playMode: 5 };
    /* the same replay's save kept Luigi's earlier story: on hard, eleven S and an A, then an S in the final battle */
    const LUIGI_RECORD = { stageRanks: [4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 3], finalRank: 4, difficulty: 2 };
    const withLuigi = (record: typeof NO_RECORD) => NO_RECORDS.map((r, chr) => (chr === 1 ? record : r));

    it('counts Story Mode progress on its screens, each rank from zero', () => {
        expect(mp3State({ ...STORY_RAW, overlay: ovl('modesel'), story: STORY }, 0).counters).toEqual({
            storyCharacter: 1,
            storyDifficulty: 3,
            storyStages: 13,
            storyStagesTotal: 13,
            storyRanksS: 7,
            storyRanksA: 6,
            storyRanksBelowA: 0,
            storyRanksUnlettered: 0,
            storyRecords: 0,
        });
    });

    it.each([
        ['a new story', { ...STORY, stagesCleared: 0, stageRanks: NONE, finalRank: 0 }, { storyStages: 0, storyRanksS: 0, storyRanksA: 0 }],
        ['the final battle not yet won', { ...STORY, finalRank: 0 }, { storyStages: 12, storyRanksS: 6, storyRanksA: 6 }],
        /* review: no run has shown ranks 1 or 2, so they aren't named */
        ['ranks below A', { ...STORY, stagesCleared: 2, stageRanks: [2, 1, ...NONE.slice(2)], finalRank: 0 }, { storyStages: 2, storyRanksBelowA: 2, storyRanksA: 0 }],
        /* review: an earlier story's bytes past the stages cleared don't count */
        ['a new story over an old one', { ...STORY, stagesCleared: 1 }, { storyStages: 1, storyRanksA: 1, storyRanksS: 0 }],
    ])('counts Story Mode progress: %s', (_, story, expected) => {
        expect(mp3State({ ...STORY_RAW, overlay: ovl('modesel'), story }, 0).counters).toMatchObject(expected);
    });

    /* enum CPU_DIFFICULTY, which msetup copies DIF into for the CPU opponents; the TAS showed 2 (the save's story) and 3 */
    it.each([
        [0, 'Easy'],
        [1, 'Normal'],
        [2, 'Hard'],
        [3, 'Very hard'],
    ])('names Story Mode difficulty %i %s', (difficulty, name) => {
        const counters = mp3State({ ...STORY_RAW, overlay: ovl('storycall'), story: { ...STORY, difficulty } }, 0).counters;
        expect(counters).toMatchObject({ storyDifficulty: difficulty });
        const counter = mp3Pack.catalogue.counters.find(c => c.id === 'storyDifficulty');
        expect(counter?.display?.[String(difficulty)]).toBe(name);
    });

    it('refuses Story Mode ranks it read short', () => {
        const at = (story: Mp3Story) => () => mp3State({ ...STORY_RAW, overlay: ovl('modesel'), story }, 0);
        expect(at({ ...STORY, stageRanks: STORY.stageRanks.slice(1) })).toThrow(/stage ranks must be 12/);
        expect(mp3State({ ...STORY_RAW, overlay: ovl('modesel'), story: { ...STORY, character: 5 } }, 0).counters).toMatchObject({ storyCharacter: 5 });
    });

    /* HACKED-01..03: a hacked story is shown as the game holds it, a key past its table by its number,
     * and the rank tallies add up to the stages cleared */
    it.each<[string, Partial<Mp3Story>, Record<string, number>, string]>([
        ['a character past the six with stories', { character: 6 }, { storyCharacter: 6, storyStages: 13 }, 'Story Mode as Waluigi on Very hard: 13 of 13 stages cleared, ranked 7 S, 6 A'],
        ['a character past the eight', { character: 9 }, { storyCharacter: 9, storyStages: 13 }, 'Story Mode as character #9 on Very hard: 13 of 13 stages cleared, ranked 7 S, 6 A'],
        ['a rank past S', { stageRanks: [5, ...STORY.stageRanks.slice(1)] }, { storyStages: 13, storyRanksS: 7, storyRanksA: 5, storyRanksUnlettered: 1 }, 'Story Mode as Luigi on Very hard: 13 of 13 stages cleared, ranked 7 S, 5 A, 1 with no letter'],
        ['rank 0 on a cleared stage', { stageRanks: [0, ...STORY.stageRanks.slice(1)] }, { storyStages: 13, storyRanksA: 5, storyRanksUnlettered: 1 }, 'Story Mode as Luigi on Very hard: 13 of 13 stages cleared, ranked 7 S, 5 A, 1 with no letter'],
        ['a difficulty past the four', { difficulty: 4 }, { storyCharacter: 1, storyStages: 13, storyDifficulty: 4 }, 'Story Mode as Luigi on difficulty #4: 13 of 13 stages cleared, ranked 7 S, 6 A'],
        ['stages cleared one past the stage tables', { stagesCleared: 13 }, { storyStages: 13, storyRanksS: 7, storyRanksA: 6, storyRanksUnlettered: 0 }, 'Story Mode as Luigi on Very hard: 13 of 13 stages cleared, ranked 7 S, 6 A'],
        ['stages cleared past the tables', { stagesCleared: 14 }, { storyCharacter: 1, storyDifficulty: 3, storyStages: 14, storyRanksS: 7, storyRanksA: 6, storyRanksUnlettered: 1 }, 'Story Mode as Luigi on Very hard: 14 of 13 stages cleared, ranked 7 S, 6 A, 1 with no letter'],
        ['stages cleared past the tables, the final unranked', { stagesCleared: 14, finalRank: 0 }, { storyStages: 14, storyRanksUnlettered: 2 }, 'Story Mode as Luigi on Very hard: 14 of 13 stages cleared, ranked 6 S, 6 A, 2 with no letter'],
    ])('HACKED-02: shows Story Mode with %s', (_, change, counters, line) => {
        const state = mp3State({ ...STORY_RAW, overlay: ovl('modesel'), story: { ...STORY, ...change } }, 0);
        expect(state.phase).toBe('menu');
        expect(state.counters).toMatchObject(counters);
        expect(mp3Pack.describeState?.(state)?.[0]).toBe(line);
    });

    it.each([
        ['ranks no letter covers', 12, 4, { storyRanksUnlettered: 3, storyRanksBelowA: 2 }],
        ['a count past the tables', 200, 4, { storyStages: 200, storyRanksUnlettered: 190 }],
        ['a count past the tables, the final unranked', 200, 0, { storyStages: 200, storyRanksUnlettered: 191 }],
    ])('HACKED-03: tallies every cleared stage once, so the ranks add up to the stages cleared (%s)', (_, stagesCleared, finalRank, expected) => {
        const ranks = [5, 0, 1, 2, 3, 4, 4, 3, 9, 4, 3, 4];
        const state = mp3State({ ...STORY_RAW, overlay: ovl('modesel'), story: { ...STORY, stagesCleared, finalRank, stageRanks: ranks } }, 0);
        const c = state.counters ?? {};
        const tallied = STORY_RANK_COUNTERS.reduce((sum, r) => sum + (c[`storyRanks${r}`] ?? 0), 0);
        expect(tallied).toBe(c.storyStages);
        expect(c).toMatchObject(expected);
        const story = mp3Pack.catalogue.inventoryLayouts.find(l => l.id === 'story');
        expect(story?.kind === 'counters' ? story.counters : []).toContain('storyRanksUnlettered');
    });

    it('leaves Story progress out on a board when the stages cleared are past the tables', () => {
        const state = mp3State({ ...STORY_RAW, overlay: ovl('ChillyWaters'), playMode: 5, board: 0, story: { ...STORY, stagesCleared: 13 } }, 0);
        expect(state.phase).toBe('in_stage');
        expect(state.counters).not.toHaveProperty('storyStages');
        expect(state.counters).toHaveProperty('turn');
    });

    /*
     * The Story bit outlives Story Mode (the mode select's duel path and the board tutorial keep it),
     * so in play the map and kind must be the stage's: msetup's stage tables, as the TAS played them.
     */
    it.each([
        ['a Story board on its map', 'ChillyWaters', 5, 0, 0, true],
        ['the Story duel on its map', 'duel01', 6, 0, 1, true],
        ['a Story board event', 'mgresultboard', 5, 2, 4, true],
        ['a minigame on a Story board', 'ice_rink_risk', 5, 2, 4, true],
        ['the final battle', 'stardust_battle', 5, 5, 12, true],
        ['a duel on another map after Story Mode', 'duel04', 6, 3, 1, false],
        ['a duel where the stage is a board', 'duel01', 6, 0, 0, false],
        ['the board tutorial after Story Mode', 'w10', 5, 6, 4, false],
        ['a board event on another map after Story Mode', 'mgresultboard', 5, 3, 4, false],
        ['a duel event on another map after Story Mode', 'duelresult', 6, 4, 1, false],
        ['a minigame on another map after Story Mode', 'ice_rink_risk', 5, 0, 4, false],
        ['the duel call on the stage\'s own map', 'duelcall', 6, 0, 1, true],
        ['an unnamed overlay on another map after Story Mode', 'sldebug', 5, 3, 4, false],
        ['the title with the Story bit', 'opening', 5, 3, 4, true],
        ['a party without the Story bit', 'ChillyWaters', 1, 0, 0, false],
        ['the mode select with the Story bit', 'modesel', 6, 3, 1, true],
        ['the mode select without it', 'modesel', 2, 3, 1, false],
    ])('shows Story Mode progress on %s: %s', (_, overlay, playMode, board, stagesCleared, shown) => {
        const story = { ...STORY, stagesCleared, finalRank: 0 };
        const counters = mp3State({ ...RAW, overlay: ovl(overlay), playMode, board, story }, 0).counters;
        if (shown) expect(counters).toMatchObject({ storyCharacter: 1, storyStages: stagesCleared });
        else expect(counters).not.toHaveProperty('storyStages');
    });

    it("shows each character's kept story on the menus, and none for a character without one", () => {
        const counters = mp3State({ ...RAW, overlay: ovl('msetup'), story: { ...STORY, records: withLuigi(LUIGI_RECORD) } }, 0).counters;
        expect(counters).toEqual({ storyRecords: 1, storyRecord1Difficulty: 2, storyRecord1RanksS: 12, storyRecord1RanksA: 1, storyRecord1RanksBelowA: 0, storyRecord1RanksUnlettered: 0 });
        /* and on Story's own screens, between stages */
        expect(mp3State({ ...STORY_RAW, overlay: ovl('storyresult'), story: { ...STORY, records: withLuigi(LUIGI_RECORD) } }, 0).counters).toMatchObject({ storyRecords: 1, storyRecord1RanksS: 12 });
        expect(mp3State({ ...RAW, story: { ...STORY, records: withLuigi(LUIGI_RECORD) } }, 0).counters).not.toHaveProperty('storyRecord1Difficulty');
        expect(mp3State({ ...RAW, overlay: ovl('msetup'), story: STORY }, 0).counters).toEqual({ storyRecords: 0 });
    });

    it.each<[string, typeof NO_RECORD, Record<string, number>, string]>([
        ['a gap in its ranks', { ...LUIGI_RECORD, finalRank: 0 }, { storyRecord1RanksS: 11, storyRecord1RanksA: 1 }, "Luigi's kept story: cleared on Hard, ranked 11 S, 1 A"],
        ['a rank past S', { ...LUIGI_RECORD, stageRanks: [5, ...LUIGI_RECORD.stageRanks.slice(1)] }, { storyRecord1RanksS: 11, storyRecord1RanksUnlettered: 1 }, "Luigi's kept story: cleared on Hard, ranked 11 S, 1 A, 1 with no letter"],
        ['a difficulty past the four', { ...LUIGI_RECORD, difficulty: 4 }, { storyRecord1RanksS: 12, storyRecord1Difficulty: 4 }, "Luigi's kept story: cleared on difficulty #4, ranked 12 S, 1 A"],
        ['a difficulty and no ranks', { ...NO_RECORD, difficulty: 2 }, { storyRecord1Difficulty: 2, storyRecord1RanksS: 0 }, "Luigi's kept story: cleared on Hard, ranked "],
    ])('shows a kept story with %s as the game holds it', (_, record, counters, line) => {
        const state = mp3State({ ...RAW, overlay: ovl('msetup'), story: { ...STORY, records: withLuigi(record) } }, 0);
        expect(state.counters).toMatchObject({ storyRecords: 1, ...counters });
        expect(mp3Pack.describeState?.(state)).toContain(line);
    });

    it('describes Story Mode progress for the AI, between stages, on a board and in a minigame', () => {
        const line = 'Story Mode as Luigi on Very hard: 13 of 13 stages cleared, ranked 7 S, 6 A';
        const none = 'No character has a kept Story Mode story';
        expect(mp3Pack.describeState?.(mp3State({ ...STORY_RAW, overlay: ovl('storycall'), story: STORY }, 0))).toEqual([line, none]);
        const onStage = { ...STORY, stagesCleared: 4, finalRank: 0 };
        const stageLine = 'Story Mode as Luigi on Very hard: 4 of 13 stages cleared, ranked 2 S, 2 A';
        expect(mp3Pack.describeState?.(mp3State({ ...STORY_RAW, overlay: ovl('w03'), board: 2, story: onStage }, 0)).at(-1)).toBe(stageLine);
        expect(mp3Pack.describeState?.(mp3State({ ...STORY_RAW, overlay: ovl('ice_rink_risk'), board: 2, story: onStage }, 0)).at(-1)).toBe(stageLine);
        expect(mp3Pack.describeState?.(mp3State({ ...RAW, overlay: ovl('storycall') }, 0))).toEqual([none]);
        /* the title reads no records: that's "not read", not "none kept" */
        expect(mp3Pack.describeState?.(mp3State({ ...RAW, overlay: ovl('opening') }, 0))).toEqual(['Story Mode records not read']);
        const low = mp3State({ ...STORY_RAW, overlay: ovl('storycall'), story: { ...STORY, difficulty: 0, stagesCleared: 1, stageRanks: [2, ...NONE.slice(1)], finalRank: 0 } }, 0);
        expect(mp3Pack.describeState?.(low)).toEqual(['Story Mode as Luigi on Easy: 1 of 13 stages cleared, ranked 1 below A', none]);
        const records = mp3State({ ...STORY_RAW, overlay: ovl('msetup'), story: { ...STORY, records: withLuigi(LUIGI_RECORD) } }, 0);
        expect(mp3Pack.describeState?.(records)).toEqual([line, "Luigi's kept story: cleared on Hard, ranked 12 S, 1 A"]);
    });

    it('HACKED-02: describes a Story Mode difficulty it has no name for by its number', () => {
        const state = mp3State({ ...STORY_RAW, overlay: ovl('storycall'), story: STORY }, 0);
        expect(mp3Pack.describeState?.({ ...state, counters: { ...state.counters, storyDifficulty: 7 } })?.[0]).toMatch(/^Story Mode as Luigi on difficulty #7: /);
    });

    it('lays out only the kept stories, hiding the rest', () => {
        const layout = mp3Pack.catalogue.inventoryLayouts.find(l => l.id === 'story-records');
        expect(layout).toMatchObject({ kind: 'counters', hideMissing: true });
    });

    /*
     * Until the board's init runs, boardcall shows the last game's counters (the TAS read turn 16 of
     * 15 there): they wait for the board's own overlay, and a menu puts them back to waiting.
     */
    it.each([
        ['boardcall before the board starts', 'boardcall', false, false],
        ['boardcall between board events', 'boardcall', true, true],
        ['duelcall before the duel starts', 'duelcall', false, false],
        ['the board itself', 'ChillyWaters', false, true],
    ])('shows the party counters on %s: %s', (_, overlay, partyStarted, shown) => {
        const state = mp3State({ ...RAW, overlay: ovl(overlay), partyStarted }, 0);
        if (shown) expect(state.counters).toHaveProperty('turn');
        else {
            expect(state.counters).toEqual({});
            expect(state.flags).toEqual({});
        }
    });

    it('leaves out the last game\'s counters until the board starts, through a session', () => {
        const c = console64('NMVE.0');
        const poll = (session: ReturnType<typeof mp3Source.createSession>, overlay: string) => {
            c.write(S.omovl, 4, ovl(overlay));
            return session?.poll()?.counters ?? {};
        };
        c.write(S.GwSystem + O['GW_SYSTEM.total_turns'], 1, 15);
        c.write(S.GwSystem + O['GW_SYSTEM.current_turn'], 1, 16);
        const session = mp3Source.createSession(c.memory);
        expect(poll(session, 'msetup')).not.toHaveProperty('turn');
        expect(poll(session, 'boardcall')).not.toHaveProperty('turn');
        c.write(S.GwSystem + O['GW_SYSTEM.current_turn'], 1, 1);
        expect(poll(session, 'ChillyWaters')).toMatchObject({ turn: 1, totalTurns: 15 });
        expect(poll(session, 'boardcall')).toMatchObject({ turn: 1 });
        expect(poll(session, 'mgresultboard')).toMatchObject({ turn: 1 });
        expect(poll(session, 'modesel')).not.toHaveProperty('turn');
        expect(poll(session, 'boardcall')).not.toHaveProperty('turn');
        /* a Story screen between stages ends the party too */
        expect(poll(session, 'ChillyWaters')).toMatchObject({ turn: 1 });
        expect(poll(session, 'storycall')).not.toHaveProperty('turn');
        expect(poll(session, 'boardcall')).not.toHaveProperty('turn');
        /* a duel's intro starts it: the TAS read turn 1 there, and the last duel's turn in duelcall before it */
        expect(poll(session, 'duelcall')).not.toHaveProperty('turn');
        expect(poll(session, 'opduel')).toMatchObject({ turn: 1 });
        expect(poll(session, 'duelcall')).toMatchObject({ turn: 1 });
        /* attached mid-party, the counters wait for the board too */
        expect(poll(mp3Source.createSession(c.memory), 'koopa')).not.toHaveProperty('turn');
    });

    /* the TAS read 0x5 on Story boards and 0x6 in Story duels */
    it.each([
        [0x0, false],
        [0x1, false],
        [0x2, false],
        [0x5, true],
        [0x6, true],
    ])("reads GwStory at the decomp's offsets only in Story play: playMode %i gives a story: %s", (playMode, story) => {
        const c = console64('NMVE.0');
        c.write(S.omovl, 4, ovl('storycall'));
        c.write(S.GwSystem + O['GW_SYSTEM.playMode'], 1, playMode);
        c.write(S.GwStory + O['GW_STORY.unk0'], 1, 12);
        c.write(S.GwStory + O['GW_STORY.unk1'], 1, 5);
        c.write(S.GwStory + O['GW_STORY.unk2'], 1, 2);
        for (let i = 0; i < 12; i++) c.write(S.GwStory + O['GW_STORY.unk3'] + i, 1, i < 2 ? 4 : 3);
        const counters = mp3Source.createSession(c.memory)?.poll()?.counters;
        if (!story) return expect(counters).not.toHaveProperty('storyStages');
        expect(counters).toMatchObject({ storyCharacter: 5, storyDifficulty: 2, storyStages: 12, storyRanksS: 2, storyRanksA: 10 });
        c.write(S.GwStory + O['GW_STORY.unkF'], 1, 4);
        expect(mp3Source.createSession(c.memory)?.poll()?.counters).toMatchObject({ storyStages: 13, storyRanksS: 3 });
    });

    it("reads each character's kept story at the decomp's offsets", () => {
        const c = console64('NMVE.0');
        c.write(S.omovl, 4, ovl('msetup'));
        /* DK (5), the last record: a read off by a row or a character would miss it */
        for (let i = 0; i < 12; i++) c.write(S.GwStory + O['GW_STORY.unk10'] + 5 * 12 + i, 1, i < 3 ? 2 : 4);
        c.write(S.GwStory + O['GW_STORY.unk58'] + 5, 1, 1);
        c.write(S.GwStory + O['GW_STORY.unk5E'] + 5, 1, 1);
        expect(mp3Source.createSession(c.memory)?.poll()?.counters).toEqual({
            storyRecords: 1,
            storyRecord5Difficulty: 1,
            storyRecord5RanksS: 9,
            storyRecord5RanksA: 0,
            storyRecord5RanksBelowA: 4,
            storyRecord5RanksUnlettered: 0,
        });
    });
});
