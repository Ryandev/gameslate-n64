import type { CatalogueItem, GamePack, GameState } from '@gameslate/sdk';
import { MAPS, mapId } from './places.js';
import { AMMO, ARMOR_MAX, CARDS, GAME_ID, HEALTH_MAX, SKILLS, WEAPONS } from './source.js';

type Labelled = (typeof WEAPONS)[number] | (typeof CARDS)[number];

/*
 * What Doom 64 means to GameSlate in its first cut: the level and skill, the status bar, the keys
 * and weapons held, and the level's kills, items and secrets (source.ts). Every condition names an
 * id this file declares.
 */

const SKILL_NAMES: Record<(typeof SKILLS)[number], string> = {
    'be-gentle': 'Be Gentle!',
    'bring-it-on': 'Bring it on!',
    'i-own-doom': 'I own Doom!',
    'watch-me-die': 'Watch me die!',
};

const LABELS: Record<Labelled, string> = {
    chainsaw: 'Chainsaw',
    fist: 'Fist',
    pistol: 'Pistol',
    shotgun: 'Shotgun',
    super_shotgun: 'Super Shotgun',
    chaingun: 'Chaingun',
    rocket_launcher: 'Rocket Launcher',
    plasma_rifle: 'Plasma Rifle',
    bfg_9000: 'BFG 9000',
    unmaker: 'Unmaker',
    blue_card: 'Blue keycard',
    yellow_card: 'Yellow keycard',
    red_card: 'Red keycard',
    blue_skull: 'Blue skull key',
    yellow_skull: 'Yellow skull key',
    red_skull: 'Red skull key',
};
const isLabelled = (id: string): id is Labelled => id in LABELS;
const label = (id: string) => {
    if (!isLabelled(id)) throw new Error(`no label for ${id}`);
    return LABELS[id];
};

const ITEMS: CatalogueItem[] = [
    ...WEAPONS.map(w => ({ id: `weapon_${w}`, label: label(w), category: 'Weapons' })),
    ...CARDS.map(k => ({ id: `key_${k}`, label: label(k), category: 'Keys' })),
    ...[1, 2, 3].map(n => ({ id: `artifact_${n}`, label: `Artifact ${n}`, category: 'Artifacts' })),
    { id: 'backpack', label: 'Backpack', category: 'Gear' },
];

export function placeName(id: string): string {
    if (id === 'menus') return 'Menus';
    if (id === 'story') return 'The story text';
    const level = MAPS.findIndex((_, i) => mapId(i + 1) === id);
    const name = MAPS[level];
    if (name === undefined) throw new Error(`${id} is not a Doom 64 place`);
    return `${name} (MAP${String(level + 1).padStart(2, '0')})`;
}

/* one medikit's worth (p_inter.c gives 25). Not the game's "REALLY need" line: it tests health
 * after the medikit is added, so it never shows. */
const LOW_HEALTH = 25;

const AMMO_LABELS = { bullets: 'Bullets', shells: 'Shells', cells: 'Cells', rockets: 'Rockets' } as const;

function describeLevel(state: GameState): string[] {
    const c = state.counters ?? {};
    const counter = (id: string) => {
        const value = c[id];
        if (value === undefined) throw new Error(`a Doom 64 level has its ${id} counter`);
        return value;
    };
    const [health, armor, kills, items, secrets] = ['health', 'armor', 'kills', 'items', 'secrets'].map(counter);
    const skill = SKILLS.find(s => s === state.difficulty);
    if (!skill) throw new Error(`${state.difficulty} is not a Doom 64 skill`);
    const ammo = AMMO.map(a => `${counter(a)} ${a}`).join(', ');
    const keys = state.inventory.filter(i => i.startsWith('key_')).map(i => label(i.slice('key_'.length)));
    return [
        `${placeName(state.locationId)} on ${SKILL_NAMES[skill]}`,
        `health ${health}, armor ${armor}; ${ammo}`,
        `this level: ${kills} kills, ${items} items, ${secrets} secrets found`,
        keys.length ? `keys: ${keys.join(', ')}` : 'no keys',
    ];
}

export const d64Pack: GamePack = {
    id: GAME_ID,
    title: 'Doom 64',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: ITEMS,
        counters: [
            { id: 'health', label: 'Health', role: 'health', max: HEALTH_MAX },
            { id: 'armor', label: 'Armor', role: 'armor', max: ARMOR_MAX },
            ...AMMO.flatMap(a => [
                { id: a, label: AMMO_LABELS[a], max: `${a}Max` },
                { id: `${a}Max`, label: `${AMMO_LABELS[a]} carried at most` },
            ]),
            { id: 'kills', label: 'Kills this level' },
            { id: 'items', label: 'Items this level' },
            { id: 'secrets', label: 'Secrets this level' },
        ],
        flagSets: [],
        inventoryLayouts: [
            { kind: 'counters', id: 'status', title: 'Status bar', counters: ['health', 'armor', ...AMMO] },
            { kind: 'slotGrid', id: 'weapons', title: 'Weapons', columns: 5, slots: WEAPONS.map(w => `weapon_${w}`) },
            {
                kind: 'slotGrid',
                id: 'keys',
                title: 'Keys and artifacts',
                columns: 3,
                slots: [...CARDS.map(k => `key_${k}`), 'artifact_1', 'artifact_2', 'artifact_3'],
            },
            { kind: 'counters', id: 'level', title: 'This level', counters: ['kills', 'items', 'secrets'] },
        ],
        missions: [],
        collectibles: [],
        reference: [
            {
                id: 'levels',
                title: 'Levels',
                entries: [{ id: 'names', title: 'Levels by number', notes: MAPS.map((name, i) => `MAP${String(i + 1).padStart(2, '0')}: ${name}`) }],
            },
        ],
        chips: [
            {
                id: 'low-health',
                label: 'Health nearby?',
                prompt: 'In Doom 64 I am low on health on {location}. Where is the nearest health or armor?',
                /* not at 0: the dead player still lies in the level */
                when: { counter: 'health', gte: 1, lte: LOW_HEALTH },
            },
            {
                id: 'secrets',
                label: 'Secrets here?',
                prompt: 'In Doom 64, where are the secrets on {location}? I have found {counter:secrets} so far.',
                /* any level: the counter exists only in one */
                when: { counter: 'secrets', gte: 0 },
            },
        ],
        pinRules: [],
    },
    describeState: state =>
        state.phase === 'in_stage' ? describeLevel(state) : [placeName(state.locationId)],
};
