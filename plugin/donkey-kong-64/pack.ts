import { n64Theme } from '../n64-theme.js';
import type { GamePack } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';
import { LEVEL_CHIPS, LEVEL_COUNTERS, LEVEL_LAYOUTS, LEVEL_MISSIONS, LEVEL_REFERENCE } from './levels.js';
import { getWorld, ID_ONLY_PLACES, PLACES, WORLDS } from './maps.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { FILE_FLAG_SET, KONGS, SAVE_ITEMS, SAVE_TOTALS } from './save.js';
import { GAME_ID } from './source.js';
import type { Dk64IconId } from './hud-icons.js';

/*
 * What Donkey Kong 64 means to GameSlate: where the kong is, which kong, the melons (health) and
 * the HUD's counts: coins, ammo, oranges, crystal coconuts, film and the golden bananas; and the
 * save file's totals as the pause menu shows them (save.ts), its golden and coloured bananas per
 * level and kong, its blueprints and medals, and each level as a mission (levels.ts). Every
 * condition names an id this file declares.
 */

const LOW_HEALTH = 1;

const DK64_BASE = '#1a0d03';
const SEEDED_THEME = n64Theme({ base: DK64_BASE, accent: '#f5c518', page: ['#8a5a2a', '#5a3410'] });

const KONG_NAMES: Readonly<Record<string, string>> = {
    [C.CHARACTER_DONKEY]: 'Donkey Kong',
    [C.CHARACTER_DIDDY]: 'Diddy Kong',
    [C.CHARACTER_LANKY]: 'Lanky Kong',
    [C.CHARACTER_TINY]: 'Tiny Kong',
    [C.CHARACTER_CHUNKY]: 'Chunky Kong',
    [C.CHARACTER_KRUSHA]: 'Krusha',
    [C.CHARACTER_RAMBI]: 'Rambi',
    [C.CHARACTER_ENGUARDE]: 'Enguarde',
};

const ITEMS = SAVE_ITEMS.map(({ flag: _flag, ...item }) => item);
const idsIn = (category: string) => ITEMS.filter(i => i.category === category).map(i => i.id);

export function placeName(locationId: string): string {
    const name = PLACES[locationId];
    if (name === undefined) throw new Error(`DK64 location ${locationId} is not a place`);
    return name;
}

/* the source sends the world for every map known only by its id (source.ts) */
function worldOf(index: number | undefined): string {
    if (index === undefined) throw new Error("DK64's state is at a map known only by its id but has no world");
    return getWorld(index).name;
}

export function kongName(character: number): string {
    const name = KONG_NAMES[String(character)];
    if (name === undefined) throw new Error(`DK64 character ${character} has no name`);
    return name;
}

export const dk64Pack: GamePack = {
    /* the DK Rap stage's wood; banana yellow */
    theme: {
        /* the bar sits flush on the base, not 3% lighter: the current tab's plate, 13% of this dim
         * page's top, stood only 1.04:1 off a lifted bar, where the core's SHELL-16 wants 1.08 */
        ...SEEDED_THEME,
        colors: { ...SEEDED_THEME.colors, panelBg: DK64_BASE },
        /* the HUD's own pictures (hud-icons.ts); the app's stand in until the player's assets are built */
        tabIcons: { inventory: 'melon' satisfies Dk64IconId, missions: 'golden_banana' satisfies Dk64IconId },
    },
    id: GAME_ID,
    title: 'Donkey Kong 64',
    /* raw game units, as every N64 pack: no map scales them yet */
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: ITEMS,
        counters: [
            { id: 'kong', label: 'Kong', display: KONG_NAMES },
            { id: 'world', label: 'World', display: Object.fromEntries(WORLDS.map(w => [String(w.index), w.name])) },
            { id: 'level', label: 'Level', display: Object.fromEntries(WORLDS.filter(w => w.kind === 'world').map(w => [String(w.index), w.name])) },
            { id: 'health', label: 'Health', role: 'health', max: 'healthMax' },
            { id: 'healthMax', label: 'Most health' },
            { id: 'melons', label: 'Melons', icon: 'melon' satisfies Dk64IconId },
            { id: 'coins', label: 'Coins', icon: 'banana_coin' satisfies Dk64IconId },
            { id: 'ammo', label: 'Ammo' },
            { id: 'oranges', label: 'Oranges', icon: 'orange' satisfies Dk64IconId },
            { id: 'crystals', label: 'Crystal coconuts', icon: 'crystal_coconut' satisfies Dk64IconId },
            { id: 'film', label: 'Film', icon: 'film' satisfies Dk64IconId },
            { id: 'goldenBananas', label: 'Golden bananas', icon: 'golden_banana' satisfies Dk64IconId },
            { id: 'keys', label: 'Boss keys', max: SAVE_TOTALS.keys },
            { id: 'crowns', label: 'Battle crowns', max: SAVE_TOTALS.crowns },
            { id: 'medals', label: 'Banana medals', max: SAVE_TOTALS.medals },
            { id: 'fairies', label: 'Banana fairies', max: SAVE_TOTALS.fairies },
            { id: 'blueprints', label: 'Blueprints turned in', max: SAVE_TOTALS.blueprints },
            ...LEVEL_COUNTERS,
        ],
        flagSets: [FILE_FLAG_SET],
        inventoryLayouts: [
            { kind: 'counters', id: 'kong', title: 'Kong', counters: ['kong', 'health', 'melons', 'coins'] },
            { kind: 'counters', id: 'supplies', title: 'Supplies', counters: ['ammo', 'oranges', 'crystals', 'film'] },
            { kind: 'counters', id: 'progress', title: 'Progress', counters: ['goldenBananas', 'keys', 'crowns', 'medals', 'fairies', 'blueprints'] },
            { kind: 'slotGrid', id: 'keys', title: 'Boss keys', columns: 4, slots: idsIn('keys') },
            { kind: 'slotGrid', id: 'kongs', title: 'Kongs freed and coins', columns: 3, slots: [...idsIn('kongs'), ...idsIn('coins')] },
            ...LEVEL_LAYOUTS,
            /* five columns: a row a level, a kong a column */
            { kind: 'slotGrid', id: 'blueprints', title: 'Blueprints held', columns: KONGS.length, slots: idsIn('blueprints') },
            { kind: 'slotGrid', id: 'blueprints-turned-in', title: 'Blueprints turned in', columns: KONGS.length, slots: idsIn('blueprints turned in') },
            { kind: 'slotGrid', id: 'medals', title: 'Banana medals', columns: KONGS.length, slots: idsIn('medals') },
        ],
        missions: LEVEL_MISSIONS,
        collectibles: [],
        reference: [LEVEL_REFERENCE],
        chips: [
            ...LEVEL_CHIPS,
            {
                id: 'stuck',
                label: 'Where do I go next?',
                prompt: 'In Donkey Kong 64 I am in {location} with {counter:goldenBananas} golden bananas. What should I be doing here? Keep it to hints.',
                when: { counter: 'goldenBananas', gte: 0 },
            },
            {
                id: 'low-health',
                label: 'Low on melons',
                prompt: 'In Donkey Kong 64 I am in {location} with {counter:health} health left. Where can I find watermelon nearby?',
                when: { counter: 'health', lte: LOW_HEALTH },
            },
        ],
        pinRules: [],
        /* the bananas and coins are hundreds a level: shown only when the player asks */
        pinCategories: [
            { id: PIN_CATEGORIES.goldenBananas, label: 'Golden bananas', shownByDefault: true, icon: 'item' },
            { id: PIN_CATEGORIES.blueprints, label: 'Blueprints (Kasplats)', shownByDefault: true, icon: 'item' },
            { id: PIN_CATEGORIES.medals, label: 'Banana medals', shownByDefault: true, icon: 'bonus' },
            { id: PIN_CATEGORIES.crowns, label: 'Battle crowns (arena pads)', shownByDefault: true, icon: 'bonus' },
            { id: PIN_CATEGORIES.keys, label: 'Boss keys', shownByDefault: true, icon: 'item' },
            { id: PIN_CATEGORIES.fairies, label: 'Banana fairies', shownByDefault: false, icon: 'secret', cardSentences: 1 },
            { id: PIN_CATEGORIES.coins, label: 'Coins', shownByDefault: false, icon: 'bonus' },
            { id: PIN_CATEGORIES.bananas, label: 'Coloured bananas', shownByDefault: false, icon: 'bonus' },
        ],
        variants: [{ id: 'multiplayer', label: 'Multiplayer' }],
    },
    describeState: state => {
        const c = state.counters ?? {};
        const place = ID_ONLY_PLACES.has(state.locationId) ? `${placeName(state.locationId)}, in ${worldOf(c.world)}` : placeName(state.locationId);
        if (c.kong === undefined) return [place];
        if (c.health === undefined || c.healthMax === undefined || c.goldenBananas === undefined) {
            throw new Error("DK64's state has a kong but not its health and golden bananas");
        }
        return [
            place,
            `${kongName(c.kong)}: ${c.health}/${c.healthMax} health${c.coins === undefined ? '' : `, ${c.coins} coins`}, ${c.goldenBananas} golden bananas`,
        ];
    },
};
