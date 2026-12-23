import { n64Theme } from '../n64-theme.js';
import type { GamePack, GameState } from '@gameslate/sdk';
import { CATALOGUE_ITEMS, countId, ITEMS, SUB_WEAPON_NAMES } from './items.js';
import { CVLOD_MANUAL } from './manual.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { EVENT_FLAGS_SET, SAVE_FLAGS_SET } from './pins.js';
import { PLACES, STAGES } from './places.js';
import { CHARACTERS, characterName, GAME_ID, HEALTH_MAX, NO_SUB_WEAPON, POWER_UP_MAX, STATUS_POISON, STATUS_VAMP } from './source.js';

/*
 * What Castlevania: Legacy of Darkness means to GameSlate: the stage, the character, health, the status, red jewels, gold, the
 * sub-weapon and its power-up, the clock and the items the runs named (source.ts, items.ts). Every condition names an id this file declares.
 */

export function placeName(id: string): string {
    const name = PLACES.get(id);
    if (name === undefined) throw new Error(`${id} is not a Legacy of Darkness place`);
    return name;
}

/*
 * The HUD clock face's sun shows from 06:00 and its moon from 18:00 (addresses.ts `hour`: poked
 * 05:59 and 17:59 kept the old icon, 06:00 and 18:00 changed it).
 */
export const DAY_STARTS_HOUR = 6;
export const NIGHT_STARTS_HOUR = 18;

/*
 * The Status line, by the status counter (source.ts `statusOf`), in our words. With both bits the
 * HUD shows one combined word, vampirism first (the poke run of 2026-12-08), and the health bar
 * drains as with poison alone.
 */
export const STATUS_NAMES: Readonly<Record<string, string>> = {
    '0': 'Good',
    [STATUS_POISON]: 'Poisoned',
    [STATUS_VAMP]: 'Vampire bite',
    [STATUS_POISON | STATUS_VAMP]: 'Vampire bite and poisoned',
};

/* the chip's threshold: a third of the bar */
const LOW_HEALTH = Math.floor(HEALTH_MAX / 3);

/* play sends the character, its story scenes included; the opening and the menus don't */
function describeCharacter(state: GameState): string[] {
    const character = state.counters?.character;
    if (character === undefined) return [];
    return [`playing as ${characterName(character)}`];
}

function describeVitals(state: GameState): string {
    const { health, jewels, gold } = state.counters ?? {};
    if (health === undefined || jewels === undefined || gold === undefined) throw new Error('a stage has health, jewels and gold');
    return `health ${Math.round((health / HEALTH_MAX) * 100)}%, ${jewels} red jewels, ${gold} gold`;
}

function describeStatus(state: GameState): string {
    const status = state.counters?.status;
    if (status === undefined) throw new Error('a stage has its status read');
    const name = STATUS_NAMES[String(status)];
    if (name === undefined) throw new Error(`status ${status} is not one the pack names`);
    return `status: ${name.toLowerCase()}`;
}

function describeClock(state: GameState): string {
    const { hour, minute } = state.counters ?? {};
    if (hour === undefined || minute === undefined) throw new Error("a stage has the game's clock");
    const part = hour >= DAY_STARTS_HOUR && hour < NIGHT_STARTS_HOUR ? 'day' : 'night';
    return `time of day ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} (${part})`;
}

/* the items carried with their counts; the inventory is read in every stage */
function describeItems(state: GameState): string {
    if (state.inventory === undefined) throw new Error('a stage has its items read');
    const inventory = state.inventory;
    const held = ITEMS.filter(item => inventory.includes(item.id)).map(item => {
        const count = state.counters?.[countId(item)];
        if (count === undefined) throw new Error(`${item.label} is carried without a count`);
        return `${item.label} ×${count}`;
    });
    return held.length === 0 ? 'carrying none of the items GameSlate reads' : `carrying ${held.join(', ')}`;
}

function describeSubWeapon(state: GameState): string {
    const { subWeapon, powerUp } = state.counters ?? {};
    if (subWeapon === undefined) throw new Error('a stage has a sub-weapon box');
    if (subWeapon === NO_SUB_WEAPON) return 'no sub-weapon';
    /* an id past the four is the game's own (a hacked save): named by its number */
    const name = SUB_WEAPON_NAMES[String(subWeapon)] ?? `sub-weapon #${subWeapon}`;
    if (powerUp === undefined) throw new Error('a sub-weapon has a power-up digit');
    return `sub-weapon: ${name}, power-up ${powerUp} of ${POWER_UP_MAX}`;
}

export const cvlodPack: GamePack = {
    /* the menu's dark red and the grey weathered wood of its pak prompt's plate */
    theme: n64Theme({ base: '#140605', accent: '#d9b46a', page: ['#c2c4bc', '#90938a'] }),
    id: GAME_ID,
    title: 'Castlevania: Legacy of Darkness',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: CATALOGUE_ITEMS,
        counters: [
            { id: 'character', label: 'Character', display: CHARACTERS },
            { id: 'health', label: 'Health', role: 'health', max: HEALTH_MAX, format: 'percent' },
            { id: 'status', label: 'Status', display: STATUS_NAMES },
            { id: 'jewels', label: 'Red jewels' },
            { id: 'gold', label: 'Gold' },
            { id: 'subWeapon', label: 'Sub-weapon', display: SUB_WEAPON_NAMES },
            /* a quantity held (health, ammo, money, a level), not progress toward a whole (design rule 12) */
            { id: 'powerUp', label: 'Power-up', max: POWER_UP_MAX, amount: true },
            { id: 'hour', label: 'Hour' },
            { id: 'minute', label: 'Minute' },
            ...ITEMS.map(item => ({ id: countId(item), label: item.label })),
        ],
        flagSets: [EVENT_FLAGS_SET, SAVE_FLAGS_SET],
        inventoryLayouts: [
            { kind: 'counters', id: 'vitals', title: 'Vitals', counters: ['character', 'health', 'status', 'jewels', 'gold', 'subWeapon', 'powerUp'], hideMissing: true },
            { kind: 'counters', id: 'clock', title: 'Clock', counters: ['hour', 'minute'], hideMissing: true },
            { kind: 'slotGrid', id: 'items', title: 'Items', columns: 4, slots: ITEMS.map(item => item.id) },
        ],
        missions: [],
        collectibles: [],
        reference: [
            {
                id: 'stages',
                title: 'Stages',
                entries: [
                    {
                        id: 'names',
                        title: 'Stages GameSlate names',
                        notes: [...new Set(STAGES.values())],
                    },
                ],
            },
            /* the manual (manual.ts), held by manual.test.ts */
            ...CVLOD_MANUAL,
        ],
        chips: [
            {
                id: 'low-health',
                label: 'Healing nearby?',
                prompt: 'In Castlevania: Legacy of Darkness I am low on health in {location}. Where can I heal or buy healing items?',
                when: { counter: 'health', lte: LOW_HEALTH },
            },
            {
                id: 'poisoned',
                label: 'Cure poison?',
                prompt: 'In Castlevania: Legacy of Darkness I am poisoned in {location}. What cures it, and where can I find it?',
                /* the counter holds 8 or 12 with the poison bit (STATUS_NAMES) */
                when: { counter: 'status', gte: STATUS_POISON },
            },
            {
                id: 'vampire-bite',
                label: 'Cure the bite?',
                prompt: 'In Castlevania: Legacy of Darkness a vampire has bitten me in {location}. What cures it, and where can I find it?',
                /* the counter holds 4 or 12 with the vampirism bit (STATUS_NAMES) */
                when: { any: [{ counter: 'status', gte: STATUS_VAMP, lte: STATUS_VAMP }, { counter: 'status', gte: STATUS_POISON | STATUS_VAMP }] },
            },
        ],
        pinRules: [],
        pinCategories: [
            { id: PIN_CATEGORIES.keys, label: 'Keys', shownByDefault: true, icon: 'key' },
            { id: PIN_CATEGORIES.items, label: 'Items', shownByDefault: true, icon: 'item' },
            { id: PIN_CATEGORIES.unidentified, label: 'Unidentified', shownByDefault: true, icon: 'item' },
            { id: PIN_CATEGORIES.exits, label: 'Exits', shownByDefault: true, icon: 'exit' },
        ],
    },
    describeState: state => {
        const place = placeName(state.locationId);
        if (state.phase !== 'in_stage') return [place, ...describeCharacter(state)];
        if (state.counters?.character === undefined) throw new Error('a stage has its character read');
        return [place, ...describeCharacter(state), describeVitals(state), describeSubWeapon(state), describeClock(state), describeItems(state), describeStatus(state)];
    },
};
