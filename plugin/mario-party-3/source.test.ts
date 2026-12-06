import { describe, expect, it } from 'vitest';
import { mp3Source, mp3State, overlayKind, type Mp3Raw } from './source.js';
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

/* live, 2026-12-01: a new Battle Royal on Chilly Waters, turn 1 of 20, everyone on 10 coins */
const RAW: Mp3Raw = {
    overlay: ovl('ChillyWaters'),
    board: 0,
    totalTurns: 20,
    turn: 1,
    currentPlayer: 0,
    bankCoins: 5,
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

    it('refuses a partner id that enum PARTNERS does not have', () => {
        const raw = { ...DUEL, players: DUEL.players.map((p, i) => (i === 0 ? { ...p, partners: { ...NO_PARTNERS, back: { id: 20, hp: 1, power: 1, cost: 1 } } } : p)) };
        expect(() => mp3State(raw, 0)).toThrow(/P1 back partner 20 is not in enum PARTNERS/);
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

    /* TAS replay (8696S), the final save screen: Luigi, all 12 stages and the final battle, seven S and six A */
    const STORY = { stagesCleared: 12, character: 1, stageRanks: [3, 4, 3, 4, 3, 4, 3, 4, 3, 4, 4, 3], finalRank: 4 };
    const NONE = Array.from({ length: 12 }, () => 0);

    it('counts Story Mode progress on its screens, each rank from zero', () => {
        expect(mp3State({ ...RAW, overlay: ovl('modesel'), story: STORY }, 0).counters).toEqual({
            storyCharacter: 1,
            storyStages: 13,
            storyStagesTotal: 13,
            storyRanksS: 7,
            storyRanksA: 6,
            storyRanksBelowA: 0,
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
        expect(mp3State({ ...RAW, overlay: ovl('modesel'), story }, 0).counters).toMatchObject(expected);
    });

    it('refuses Story Mode values the game never writes, as the read is wrong', () => {
        const at = (story: typeof STORY) => () => mp3State({ ...RAW, story }, 0);
        expect(at({ ...STORY, stagesCleared: 13 })).toThrow(/stage 13 is past its 12/);
        /* review: Story Mode's per-character records hold six, so Waluigi and Daisy aren't Story characters */
        expect(at({ ...STORY, character: 6 })).toThrow(/character 6 is not one of its 6/);
        expect(at({ ...STORY, stageRanks: [5, ...STORY.stageRanks.slice(1)] })).toThrow(/rank 5/);
        expect(at({ ...STORY, stageRanks: [0, ...STORY.stageRanks.slice(1)] })).toThrow(/rank 0 for a cleared stage/);
        expect(at({ ...STORY, stageRanks: STORY.stageRanks.slice(1) })).toThrow(/stage ranks must be 12/);
        expect(mp3State({ ...RAW, story: { ...STORY, character: 5 } }, 0).counters).toMatchObject({ storyCharacter: 5 });
    });

    it('describes Story Mode progress for the AI, between stages, on a board and in a minigame', () => {
        const line = 'Story Mode as Luigi: 13 of 13 stages cleared, ranked 7 S, 6 A';
        expect(mp3Pack.describeState?.(mp3State({ ...RAW, overlay: ovl('storycall'), story: STORY }, 0))).toEqual([line]);
        expect(mp3Pack.describeState?.(mp3State({ ...RAW, story: STORY }, 0)).at(-1)).toBe(line);
        expect(mp3Pack.describeState?.(mp3State({ ...RAW, overlay: ovl('ice_rink_risk'), story: STORY }, 0)).at(-1)).toBe(line);
        expect(mp3Pack.describeState?.(mp3State({ ...RAW, overlay: ovl('storycall') }, 0))).toEqual([]);
        const low = mp3State({ ...RAW, overlay: ovl('storycall'), story: { ...STORY, stagesCleared: 1, stageRanks: [2, ...NONE.slice(1)], finalRank: 0 } }, 0);
        expect(mp3Pack.describeState?.(low)).toEqual(['Story Mode as Luigi: 1 of 13 stages cleared, ranked 1 below A']);
    });

    /* the TAS read 0x5 on Story boards and 0x6 in Story duels */
    it.each([
        [0x0, false],
        [0x1, false],
        [0x2, false],
        [0x5, true],
        [0x6, true],
    ])('reads GwStory at the decomp\'s offsets only in Story play: playMode %i gives a story: %s', (playMode, story) => {
        const c = console64('NMVE.0');
        c.write(S.omovl, 4, ovl('ChillyWaters'));
        c.write(S.GwSystem + O['GW_SYSTEM.playMode'], 1, playMode);
        c.write(S.GwStory + O['GW_STORY.unk0'], 1, 12);
        c.write(S.GwStory + O['GW_STORY.unk1'], 1, 5);
        /* DIF beside LAST: a read of the wrong byte as the final rank would count it */
        c.write(S.GwStory + O['GW_STORY.unk2'], 1, 3);
        for (let i = 0; i < 12; i++) c.write(S.GwStory + O['GW_STORY.unk3'] + i, 1, i < 2 ? 4 : 3);
        const counters = mp3Source.createSession(c.memory)?.poll()?.counters;
        if (!story) return expect(counters).not.toHaveProperty('storyStages');
        expect(counters).toMatchObject({ storyCharacter: 5, storyStages: 12, storyRanksS: 2, storyRanksA: 10 });
        c.write(S.GwStory + O['GW_STORY.unkF'], 1, 4);
        expect(mp3Source.createSession(c.memory)?.poll()?.counters).toMatchObject({ storyStages: 13, storyRanksS: 3 });
    });
});
