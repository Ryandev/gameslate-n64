import { n64Theme } from '../n64-theme.js';
import type { GamePack, GameState } from '@gameslate/sdk';
import { CLEAR_POINTS_CHECKLIST, STAGE_CHECKLISTS } from './checklists.js';
import { GOLD_BOMB_COUNT, GOLD_BOMB_SET, GOLD_BOMBS_SET, TREASURE_COUNT, TREASURE_SET, TREASURES_SET } from './collectibles.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { REFERENCE } from './reference.js';
import { GAME_ID } from './source.js';
import { STAGE_MISSIONS, STAGE_STATE, STAGE_STATES, STAGES, STAGES_CLEARED } from './stages.js';

/*
 * What Bomberman Hero means to GameSlate: the HUD's health bar, bombs, fire, gems and score, and
 * the planet, area and stage the map belongs to, and each stage's clear (source.ts, stages.ts); the
 * planets, clear points and pickups for the Ref panel (reference.ts); the save slot's gold bombs and
 * treasures, with their pins (collectibles.ts, placements.ts).
 * Every condition names an id this file declares.
 */

function describePlace(state: GameState): string {
    if (state.phase === 'title') return 'at the start-up screens, before a game is started';
    const { planet, area, stage } = state.counters ?? {};
    if (planet === undefined || area === undefined || stage === undefined) throw new Error('Bomberman Hero always reads its map record');
    const where = `planet ${planet}, area ${area}, stage ${stage}`;
    if (state.phase === 'cutscene') return `watching a scene (${where})`;
    if (state.phase === 'loading') return `between screens (${where})`;
    return `on ${where}`;
}

function describeHud(state: GameState): string {
    const { health, healthMax, bombs, fire, gems, score } = state.counters ?? {};
    if ([health, healthMax, bombs, fire, gems].some(v => v === undefined))
        throw new Error('Bomberman Hero in play has a full HUD');
    /* the score is left out on boss and bonus maps, where the HUD's number is a timer (source.ts) */
    return `health ${health}/${healthMax}, ${bombs} bombs, fire ${fire}, ${gems} gems${score === undefined ? '' : `, score ${score}`}`;
}

function describeProgress(state: GameState): string {
    const { stagesCleared, clearPoints, goldBombs } = state.counters ?? {};
    if (stagesCleared === undefined || clearPoints === undefined || goldBombs === undefined) throw new Error('Bomberman Hero always reads its stage table and save slot');
    return `${stagesCleared} of ${STAGES.length} stages cleared, ${clearPoints} clear points of ${STAGES.length * STAGE_STATE.maxPoints}, ${goldBombs} of ${GOLD_BOMB_COUNT} gold bombs`;
}

export const bhPack: GamePack = {
    /* the intro's royal blue swirl, the snowfield and Bomberman's pink antenna ball */
    theme: n64Theme({ base: '#04145c', accent: '#ff8fc8', page: ['#eef4ff', '#b4c8e8'] }),
    id: GAME_ID,
    title: 'Bomberman Hero',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [],
        counters: [
            { id: 'health', label: 'Health', role: 'health', max: 'healthMax' },
            { id: 'healthMax', label: 'Health bar' },
            { id: 'bombs', label: 'Bombs' },
            { id: 'fire', label: 'Fire' },
            { id: 'gems', label: 'Gems' },
            { id: 'score', label: 'Score' },
            { id: 'planet', label: 'Planet' },
            { id: 'area', label: 'Area' },
            { id: 'stage', label: 'Stage' },
            { id: 'stagesCleared', label: 'Stages cleared', max: STAGES.length },
            { id: 'clearPoints', label: 'Clear points', max: STAGES.length * STAGE_STATE.maxPoints, opens: { checklist: CLEAR_POINTS_CHECKLIST } },
            { id: 'goldBombs', label: 'Gold bombs', max: GOLD_BOMB_COUNT },
            { id: 'treasures', label: 'Treasures', max: TREASURE_COUNT },
        ],
        /* the stage table, as cleared or not and as it stands, and the save slot's gold bomb and treasure bytes (source.ts) */
        flagSets: [STAGES_CLEARED, STAGE_STATES, GOLD_BOMBS_SET, TREASURES_SET],
        inventoryLayouts: [
            { kind: 'counters', id: 'hud', title: 'HUD', counters: ['health', 'bombs', 'fire', 'gems', 'score'] },
            { kind: 'counters', id: 'place', title: 'Where', counters: ['planet', 'area', 'stage'] },
            { kind: 'counters', id: 'progress', title: 'Progress', counters: ['stagesCleared', 'clearPoints', 'goldBombs', 'treasures'] },
        ],
        /* one a stage, done once the game's stage table counts it cleared (stages.ts) */
        missions: STAGE_MISSIONS,
        collectibles: [...STAGE_CHECKLISTS, GOLD_BOMB_SET, TREASURE_SET],
        reference: REFERENCE,
        chips: [
            {
                id: 'last-segment',
                label: 'One hit left',
                prompt: 'In Bomberman Hero I am down to my last health segment. How do I get health back?',
                when: { counter: 'health', gte: 1, lte: 1 },
            },
        ],
        pinRules: [],
        pinCategories: [
            { id: PIN_CATEGORIES.goldBombs, label: 'Gold bombs', shownByDefault: true, icon: 'item' },
            { id: PIN_CATEGORIES.treasures, label: 'Treasures', shownByDefault: true, icon: 'item' },
            { id: PIN_CATEGORIES.powerUps, label: 'Power-ups and hearts', shownByDefault: true, icon: 'powerup' },
            /* a stage holds many: off until asked for */
            { id: PIN_CATEGORIES.gems, label: 'Gems', shownByDefault: false, icon: 'bonus' },
        ],
    },
    describeState: state => (state.phase === 'title' ? [describePlace(state)] : [describePlace(state), describeHud(state), describeProgress(state)]),
};
