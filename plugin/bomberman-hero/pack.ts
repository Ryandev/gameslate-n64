import type { GamePack, GameState } from '@gameslate/sdk';
import { GAME_ID } from './source.js';
import { STAGE_MISSIONS, STAGE_STATE, STAGES, STAGES_CLEARED } from './stages.js';

/*
 * What Bomberman Hero means to GameSlate: the HUD's health bar, bombs, fire, gems and score, and
 * the planet, area and stage the map belongs to, and each stage's clear (source.ts, stages.ts).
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
    if ([health, healthMax, bombs, fire, gems, score].some(v => v === undefined))
        throw new Error('Bomberman Hero in play has a full HUD');
    return `health ${health}/${healthMax}, ${bombs} bombs, fire ${fire}, ${gems} gems, score ${score}`;
}

function describeProgress(state: GameState): string {
    const { stagesCleared, clearPoints } = state.counters ?? {};
    if (stagesCleared === undefined || clearPoints === undefined) throw new Error('Bomberman Hero always reads its stage table');
    return `${stagesCleared} of ${STAGES.length} stages cleared, ${clearPoints} clear points of ${STAGES.length * STAGE_STATE.maxPoints}`;
}

export const bhPack: GamePack = {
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
            { id: 'clearPoints', label: 'Clear points', max: STAGES.length * STAGE_STATE.maxPoints },
        ],
        /* the stage table, as cleared or not (source.ts) */
        flagSets: [STAGES_CLEARED],
        inventoryLayouts: [
            { kind: 'counters', id: 'hud', title: 'HUD', counters: ['health', 'bombs', 'fire', 'gems', 'score'] },
            { kind: 'counters', id: 'place', title: 'Where', counters: ['planet', 'area', 'stage'] },
            { kind: 'counters', id: 'progress', title: 'Progress', counters: ['stagesCleared', 'clearPoints'] },
        ],
        /* one a stage, done once the game's stage table counts it cleared (stages.ts) */
        missions: STAGE_MISSIONS,
        collectibles: [],
        reference: [],
        chips: [
            {
                id: 'last-segment',
                label: 'One hit left',
                prompt: 'In Bomberman Hero I am down to my last health segment. How do I get health back?',
                when: { counter: 'health', gte: 1, lte: 1 },
            },
        ],
        pinRules: [],
    },
    describeState: state => (state.phase === 'title' ? [describePlace(state)] : [describePlace(state), describeHud(state), describeProgress(state)]),
};
