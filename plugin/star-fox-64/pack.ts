import { n64Theme } from '../n64-theme.js';
import type { CollectibleEntry, Condition, GamePack } from '@gameslate/sdk';
import { PIN_CATEGORIES } from './pin-categories.js';
import { GAME_ID, planetFlag } from './source.js';
import { EXPERT_EXEMPT_SLOT, LASERS, MEDAL_LEVEL, PATHS, SAVE_SLOTS } from './data.js';
import { SF64_MANUAL } from './manual.js';

/*
 * What Star Fox 64 means to GameSlate: Fox's and the team's shields, the run's stage and
 * medals, a mission per planet from the save (clear, medal, and the same in Expert), the live
 * medal target for the level being flown, and a reference to medals and the map's routes. Every
 * condition names an id this file declares (the contract test checks).
 */

const WINGMEN = [
    { id: 'falco', name: 'Falco' },
    { id: 'slippy', name: 'Slippy' },
    { id: 'peppy', name: 'Peppy' },
] as const;

/* a medal needs the hits and every wingman still flying (Play_CheckMedalStatus) */
const wingmenUp: Condition[] = WINGMEN.map(w => ({ counter: w.id, gte: 1 }));

/* Expert opens with a normal medal on every planet but Venom from Bolse */
export const EXPERT_UNLOCKED: Condition = {
    all: SAVE_SLOTS.filter(s => s.id !== EXPERT_EXEMPT_SLOT).map(s => ({
        flag: planetFlag(s.id, 'normalMedal'),
    })),
};

const planetMissions = SAVE_SLOTS.flatMap(slot => [
    {
        id: `planet_${slot.id}`,
        title: slot.name,
        group: 'main' as const,
        section: 'Planets',
        detail: `Medal: ${slot.medalHits} hits.`,
        done: { flag: planetFlag(slot.id, 'normalMedal') },
        steps: [
            { id: 'clear', label: 'Cleared', done: { flag: planetFlag(slot.id, 'normalClear') } },
            { id: 'medal', label: 'Medal', done: { flag: planetFlag(slot.id, 'normalMedal') } },
        ],
        ask: `How do I get the medal on ${slot.name} in Star Fox 64?`,
    },
    {
        id: `expert_${slot.id}`,
        title: `${slot.name} (Expert)`,
        group: 'side' as const,
        section: 'Expert',
        done: { flag: planetFlag(slot.id, 'expertMedal') },
        availableWhen: EXPERT_UNLOCKED,
        steps: [
            { id: 'clear', label: 'Cleared', done: { flag: planetFlag(slot.id, 'expertClear') } },
            { id: 'medal', label: 'Medal', done: { flag: planetFlag(slot.id, 'expertMedal') } },
        ],
        ask: `How do I get the Expert medal on ${slot.name} in Star Fox 64?`,
    },
]);

/*
 * The 16 planets' medals, the checklists Items' "Medals" and "Expert medals" open (design rule
 * 12): a row is ticked by the save's medal bit for it, as the counters count them, in the order
 * the missions list the planets. The Expert rows say what opens Expert.
 */
const medalRows = (medal: 'normalMedal' | 'expertMedal'): CollectibleEntry[] =>
    SAVE_SLOTS.map(slot => ({
        id: `${medal}_${slot.id}`,
        name: slot.name,
        where: `${slot.medalHits} hits, with Falco, Slippy and Peppy still flying at the end.`,
        ...(medal === 'expertMedal' ? { needs: [['Expert, which opens with a medal on every planet but Venom (from Bolse)']] } : {}),
        collectedBy: { flag: planetFlag(slot.id, medal) },
    }));

/* while flying a level that decides a medal: the hits it needs and the team it needs flying */
const medalRunMissions = SAVE_SLOTS.flatMap(slot => {
    const level = MEDAL_LEVEL[slot.id];
    if (!level) return [];
    return [
        {
            id: `medal_run_${level}`,
            title: `Medal on ${slot.name}`,
            group: 'side' as const,
            section: 'This level',
            location: level,
            availableWhen: { at: level },
            done: { all: [{ counter: 'hits', gte: slot.medalHits }, ...wingmenUp] },
            progress: { counter: 'hits', target: slot.medalHits },
            steps: [
                { id: 'hits', label: `${slot.medalHits} hits`, done: { counter: 'hits', gte: slot.medalHits } },
                ...WINGMEN.map(w => ({ id: w.id, label: `${w.name} flying`, done: { counter: w.id, gte: 1 } })),
            ],
        },
    ];
});

const routesFrom = (planet: string) =>
    PATHS.filter(([, from]) => from === planet).map(([kind, , to]) => ({ label: to, detail: kind }));

const ROUTE_PLANETS = [...new Set(PATHS.map(([, from]) => from))];

export const sf64Pack: GamePack = {
    /* space, the Arwing's silver and its orange insignia (its blue sat beside Body Harvest's; green reads as done) */
    theme: {
        ...n64Theme({ base: '#00011e', accent: '#ff8a3d', page: ['#d8dde6', '#8a93a3'] }),
        /* the HUD's own pictures (hud-icons.ts); the app's stand in until the player's assets are built */
        tabIcons: { inventory: 'arwing', missions: 'fox' },
    },
    id: GAME_ID,
    title: 'Star Fox 64',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [],
        counters: [
            { id: 'shields', label: 'Shield', role: 'health', max: 'shieldMax' },
            { id: 'shieldMax', label: 'Shield maximum' },
            { id: 'lives', label: 'Lives', icon: 'arwing' },
            { id: 'hits', label: 'Hits' },
            { id: 'bombs', label: 'Bombs', icon: 'bomb' },
            { id: 'goldRings', label: 'Gold rings', icon: 'gold_ring' },
            { id: 'laser', label: 'Laser', display: LASERS },
            /* a quantity held (health, ammo, money, a level), not progress toward a whole (design rule 12) */
            ...WINGMEN.map(w => ({ id: w.id, label: w.name, max: 255, icon: w.id, amount: true as const })),
            /* where the player stands now, not progress toward a whole: there is nothing to list (design rule 12) */
            { id: 'stage', label: 'Stage', max: 7, amount: true },
            { id: 'runMedals', label: 'Medals this run', max: 7 },
            { id: 'medals', label: 'Medals', max: SAVE_SLOTS.length },
            { id: 'expertMedals', label: 'Expert medals', max: SAVE_SLOTS.length },
        ],
        flagSets: [],
        inventoryLayouts: [
            {
                kind: 'counters',
                id: 'arwing',
                title: 'Arwing',
                counters: ['shields', 'lives', 'bombs', 'goldRings', 'laser', 'hits'],
            },
            { kind: 'counters', id: 'team', title: 'Team', counters: WINGMEN.map(w => w.id) },
            { kind: 'counters', id: 'run', title: 'This run', counters: ['stage', 'runMedals'] },
            { kind: 'counters', id: 'medals', title: 'Medals', counters: ['medals', 'expertMedals'] },
        ],
        missions: [...medalRunMissions, ...planetMissions],
        /* true of every planet's medal: said once, under the section's title */
        missionSections: [{ section: 'Planets', note: 'A medal needs its hits with Falco, Slippy and Peppy still flying.' }],
        collectibles: [
            { id: 'medals', title: 'Medals', noun: 'medal', counter: 'medals', entries: medalRows('normalMedal') },
            { id: 'expert_medals', title: 'Expert medals', noun: 'Expert medal', counter: 'expertMedals', entries: medalRows('expertMedal') },
        ],
        reference: [
            {
                id: 'medals',
                title: 'Medals',
                defaultOpen: true,
                entries: [
                    {
                        id: 'rule',
                        title: 'Earning a medal',
                        notes: [
                            "Finish the level with at least its hit count and Falco, Slippy and Peppy all still flying (none sent back to base).",
                            'A normal medal on every planet but Venom from Bolse opens Expert.',
                            "Macbeth and Aquas: the HUD's medal indicator uses 200 and 100 hits, but the level's end checks 150, and that's what the save records.",
                        ],
                    },
                    ...SAVE_SLOTS.map(slot => ({
                        id: slot.id,
                        title: slot.name,
                        badge: `${slot.medalHits} hits`,
                    })),
                ],
            },
            {
                id: 'routes',
                title: 'Routes',
                entries: [
                    {
                        id: 'colours',
                        title: 'Path colours',
                        notes: [
                            'On the map, blue paths are the easy way, yellow medium and red hard. Warps skip ahead.',
                            'Which path opens depends on what you do in the level before it.',
                        ],
                    },
                    ...ROUTE_PLANETS.map(planet => ({
                        id: planet.toLowerCase().replaceAll(' ', '_'),
                        title: `From ${planet}`,
                        rows: routesFrom(planet),
                    })),
                ],
            },
            /* the manual's sections follow the routes (manual.ts; manual.test.ts covers them) */
            ...SF64_MANUAL,
        ],
        chips: [
            {
                id: 'medal_tips',
                label: 'How do I get the medal here?',
                prompt: 'How do I earn the medal on {location} in Star Fox 64? Where are the big groups of hits?',
                when: { not: { at: 'map' } },
            },
            {
                id: 'next_route',
                label: 'How do I take the harder path?',
                prompt: 'In Star Fox 64, how do I open the other paths out of {location}?',
                when: { not: { at: 'map' } },
            },
        ],
        pinRules: [],
        pinCategories: [
            { id: PIN_CATEGORIES.supplies, label: 'Power-ups and repairs', shownByDefault: true },
            { id: PIN_CATEGORIES.checkpoints, label: 'Checkpoints', shownByDefault: true },
            { id: PIN_CATEGORIES.rings, label: 'Rings', shownByDefault: true },
        ],
    },
    describeState: state => {
        if (state.phase !== 'in_stage') return [];
        const c = state.counters ?? {};
        const down = WINGMEN.filter(w => c[w.id] === undefined).map(w => w.name);
        return [
            `flying ${state.locationId} (${state.difficulty ?? 'normal'})`,
            `${c.lives ?? '?'} lives, ${c.hits ?? '?'} hits, shield ${c.shields ?? '?'} of ${c.shieldMax ?? '?'}`,
            ...(down.length ? [`out of action: ${down.join(', ')}`] : []),
        ];
    },
};
