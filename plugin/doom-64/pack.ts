import { mix, n64Theme } from '../n64-theme.js';
import type { CatalogueItem, GamePack, GameState } from '@gameslate/sdk';
import { D64_CHECKLISTS } from './checklists.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { isSecretMap, mapId, mapNumber, MAPS, PLACES } from './places.js';
import { AMMO, ARMOR_MAX, CARDS, GAME_ID, HEALTH_MAX, SKILLS, WEAPONS } from './source.js';
import { AMMO_LABELS, LABELS, SKILL_NAMES, type Labelled } from './labels.js';
import { D64_MANUAL } from './manual.js';
import { D64_ICON_SPRITES, type D64IconId } from './sprite.js';
import { rawKeyName, rawValueOf } from '../table-key.js';

/*
 * What Doom 64 means to GameSlate: the level and skill, the status bar, the keys and weapons held,
 * the level's kills, items and secrets as shares of its totals (source.ts), and the map's pins
 * (pins.ts). Every condition names an id this file declares.
 */

/* a skill past the four (a hacked gameskill, streamed raw) is named by its number (HACKED-02) */
function skillName(difficulty: string | undefined): string {
    const skill = SKILLS.find(s => s === difficulty);
    if (skill) return SKILL_NAMES[skill];
    const raw = difficulty === undefined ? undefined : rawValueOf(difficulty, 'skill');
    if (raw === undefined) throw new Error(`${difficulty ?? 'no skill'} is not a Doom 64 skill`);
    return rawKeyName('skill', raw);
}

const isLabelled = (id: string): id is Labelled => id in LABELS;
const label = (id: string) => {
    if (!isLabelled(id)) throw new Error(`no label for ${id}`);
    return LABELS[id];
};

const hasSprite = (id: string): id is D64IconId => Object.hasOwn(D64_ICON_SPRITES, id);
/* an item with a pickup sprite shows it, built from the player's ROM (assets.ts) */
const withIcon = (item: CatalogueItem): CatalogueItem => (hasSprite(item.id) ? { ...item, icon: item.id } : item);

const ITEMS: CatalogueItem[] = [
    ...WEAPONS.map(w => withIcon({ id: `weapon_${w}`, label: label(w), category: 'Weapons' })),
    ...CARDS.map(k => withIcon({ id: `key_${k}`, label: label(k), category: 'Keys' })),
    ...[1, 2, 3].map(n => withIcon({ id: `artifact_${n}`, label: `Artifact ${n}`, category: 'Artifacts' })),
    withIcon({ id: 'backpack', label: 'Backpack', category: 'Gear' }),
];

export function placeName(id: string): string {
    const name = PLACES.get(id);
    if (name === undefined) throw new Error(`${id} is not a Doom 64 place`);
    return name;
}

const LEVELS = MAPS.map((name, i) => ({ map: i + 1, name }));
const OPEN_LEVELS = LEVELS.filter(l => !isSecretMap(l.map));
const SECRET_LEVELS = LEVELS.filter(l => isSecretMap(l.map));

/* one medikit's worth (p_inter.c gives 25). Not the game's "REALLY need" line: it tests health
 * after the medikit is added, so it never shows. */
const LOW_HEALTH = 25;

/* the level's counts, each out of its total so far (the intermission's percentages) */
const LEVEL_COUNTS = [
    { id: 'kills', label: 'Kills this level', noun: 'kills' },
    { id: 'items', label: 'Items this level', noun: 'items' },
    { id: 'secrets', label: 'Secrets this level', noun: 'secrets found' },
] as const;

function describeKeys(inventory: readonly string[]): string {
    const keys = inventory.filter(i => i.startsWith('key_')).map(i => label(i.slice('key_'.length)));
    return keys.length ? `keys: ${keys.join(', ')}` : 'no keys';
}

/* the keys only where the inventory is read: an unread one says nothing, not "no keys" */
function describeLevel(state: GameState): string[] {
    const c = state.counters ?? {};
    const counter = (id: string) => {
        const value = c[id];
        if (value === undefined) throw new Error(`a Doom 64 level has its ${id} counter`);
        return value;
    };
    const [health, armor] = ['health', 'armor'].map(counter);
    const level = LEVEL_COUNTS.map(({ id, noun }) => `${counter(id)} of ${counter(`${id}Total`)} ${noun}`).join(', ');
    const skill = skillName(state.difficulty);
    const ammo = AMMO.map(a => `${counter(a)} ${a}`).join(', ');
    return [
        `${placeName(state.locationId)} on ${skill}`,
        `health ${health}, armor ${armor}; ${ammo}`,
        `this level: ${level}`,
        ...(state.inventory ? [describeKeys(state.inventory)] : []),
    ];
}

/* the demo's dark brick and torch light */
const D64_BASE = '#120605';
const D64_PAGE_TOP = '#6a5a4e';
const SEEDED_THEME = n64Theme({ base: D64_BASE, accent: '#d98a3a', page: [D64_PAGE_TOP, '#3e3028'] });
/* the weapon and key sprites are dark (icons.test.ts measures them), and were lost on the dark
 * surface: their slots (and the bar's chip behind the shotgun tab icon) are the page's stone lit
 * 40% of the way to white, the darkest that keeps a missing item's greyed name at 4.5:1; the names
 * on them are the base */
const D64_SLOT_BG = mix(D64_PAGE_TOP, '#ffffff', 0.4);

export const d64Pack: GamePack = {
    theme: {
        /* the bar sits flush on the base, not 3% lighter: the current tab's plate, 13% of this dim
         * page's top, stood only 1.03:1 off a lifted bar, where the core's SHELL-16 wants 1.08 */
        ...SEEDED_THEME,
        colors: { ...SEEDED_THEME.colors, panelBg: D64_BASE, slotBg: D64_SLOT_BG, slotInk: D64_BASE },
        tabIcons: { inventory: 'weapon_shotgun' satisfies D64IconId },
    },
    id: GAME_ID,
    title: 'Doom 64',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: ITEMS,
        counters: [
            { id: 'health', label: 'Health', role: 'health', max: HEALTH_MAX },
            { id: 'armor', label: 'Armor', role: 'armor', max: ARMOR_MAX },
            ...AMMO.flatMap(a => [
                /* a quantity held (health, ammo, money, a level), not progress toward a whole (design rule 12) */
                { id: a, label: AMMO_LABELS[a], max: `${a}Max`, amount: true as const },
                { id: `${a}Max`, label: `${AMMO_LABELS[a]} carried at most` },
            ]),
            ...LEVEL_COUNTS.flatMap(({ id, label }) => [
                /* kills: the monsters alive are the map's dots, so there is no list to open (design rule 12) */
                { id, label, max: `${id}Total`, format: 'percent' as const, ...(id === 'kills' ? { amount: true as const } : {}) },
                { id: `${id}Total`, label: `${label}, in all` },
            ]),
        ],
        flagSets: [],
        inventoryLayouts: [
            { kind: 'counters', id: 'status', title: 'Status bar', counters: ['health', 'armor', ...AMMO] },
            /* four columns, which the app draws as wide rounded cards: the weapon pictures are wide
             * and sat small in round slots (ICONS-14) */
            { kind: 'slotGrid', id: 'weapons', title: 'Weapons', columns: 4, slots: WEAPONS.map(w => `weapon_${w}`) },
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
        collectibles: D64_CHECKLISTS,
        reference: [
            {
                id: 'levels',
                title: 'Levels',
                entries: [{ id: 'names', title: 'Levels by number', notes: OPEN_LEVELS.map(({ map, name }) => `${mapNumber(map)}: ${name}`) }],
            },
            /* their own section, so the open levels' header carries no count; a row opens only while
             * the player is in its level: the pack keeps no record of levels reached (README,
             * Limitations, D64REF-05) */
            {
                id: 'secret_levels',
                title: 'Secret levels',
                intro: 'Each is named while you play it.',
                entries: SECRET_LEVELS.map(({ map, name }) => ({
                    id: `secret_${map}`,
                    title: `${mapNumber(map)}: ${name}`,
                    summary: 'Reached by a secret exit.',
                    revealWhen: { at: mapId(map) },
                })),
            },
            /* the manual (manual.ts), held by manual.test.ts */
            ...D64_MANUAL,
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
        /* the small stuff starts hidden; a secret's card says only where it is */
        pinCategories: [
            { id: PIN_CATEGORIES.secrets, label: 'Secret areas', shownByDefault: true, icon: 'secret' },
            { id: PIN_CATEGORIES.keys, label: 'Keys', shownByDefault: true, icon: 'key' },
            { id: PIN_CATEGORIES.weapons, label: 'Weapons', shownByDefault: true, icon: 'weapon' },
            { id: PIN_CATEGORIES.powerups, label: 'Power-ups', shownByDefault: true, icon: 'powerup' },
            { id: PIN_CATEGORIES.health, label: 'Health', shownByDefault: true, icon: 'health' },
            { id: PIN_CATEGORIES.armor, label: 'Armor', shownByDefault: true, icon: 'armor' },
            { id: PIN_CATEGORIES.ammo, label: 'Ammo boxes', shownByDefault: true, icon: 'ammo' },
            { id: PIN_CATEGORIES.ammoSmall, label: 'Single ammo', shownByDefault: false, icon: 'ammo' },
            { id: PIN_CATEGORIES.bonuses, label: 'Health & armor bonuses', shownByDefault: false, icon: 'bonus' },
        ],
    },
    describeState: state =>
        state.phase === 'in_stage' ? describeLevel(state) : [placeName(state.locationId)],
};
