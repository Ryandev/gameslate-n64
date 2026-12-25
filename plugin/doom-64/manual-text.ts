/*
 * The Ref manual's text (manual.ts lays it out), in our own words, written from a list of bare
 * facts with the sources shut; each fact is held by two sources that agree or by the game's code
 * (the buttons, every amount and time, what a password keeps). Names of things only; no game text:
 * the pickup messages and the story screens stay in the game.
 *
 * Shown from the start, so it tells only the setup: not where the demons lead the marine, nor what
 * is raising them, nor the weapon the game adds and what powers it, nor how it ends. Every
 * weapon, key, ammo kind, pickup and skill is named as the pack's slots and pins name it
 * (labels.ts, pickups.ts).
 */

import { guardNotNull } from '@gameslate/sdk';
import type { ManualText } from '../manual-entry.js';
import { AMMO_LABELS, LABELS, SKILL_NAMES } from './labels.js';
import { PICKUPS } from './pickups.js';

/* a pickup by the doomednum a level's THINGS give it, as its map pin names it */
export function pickupName(doomednum: number): string {
    const p = PICKUPS.get(doomednum);
    guardNotNull(p, `pickups.ts names no pickup ${doomednum}`);
    return p.pin.label;
}

const W = LABELS;
const A = AMMO_LABELS;

export const D64_BACKSTORY: readonly ManualText[] = [
    {
        id: 'setup',
        title: 'Why you’re back',
        summary: 'Demons fill the base you cleared once before.',
        rows: [
            { label: 'You', detail: 'The marine who fought them the first time.' },
            { label: 'Where', detail: 'The same installations, closed off ever since.' },
            { label: 'Why now', detail: 'Something left behind is raising them.' },
        ],
    },
];

export const D64_HOW_TO_PLAY: readonly ManualText[] = [
    {
        id: 'new_game',
        title: 'Starting a game',
        summary: 'Press START on the title, then New Game and a skill.',
        rows: [
            { label: SKILL_NAMES['be-gentle'], detail: 'Hits on you do half damage, and ammo pickups give twice as much.' },
            { label: SKILL_NAMES['bring-it-on'], detail: 'The same monsters and items as the skill above, without its help.' },
            { label: SKILL_NAMES['i-own-doom'], detail: 'Its own mix of monsters and items.' },
            { label: SKILL_NAMES['watch-me-die'], detail: 'Another mix of its own.' },
        ],
        notes: ['With a Controller Pak in and no game note on it yet, New Game first offers to make a game note on it, to keep passwords in.'],
    },
    {
        id: 'controls',
        title: 'Controls',
        summary: 'The first of the five preset layouts.',
        rows: [
            { label: 'Control Stick or Control Pad', detail: 'Walk forward and back; turn.', buttons: ['stick', 'dpad'], short: 'Walk and turn' },
            { label: 'Z', detail: 'Fire.', buttons: ['Z'], short: 'Fire' },
            { label: 'L and R', detail: 'Sidestep left and right.', buttons: ['L', 'R'], short: 'Sidestep' },
            { label: 'C Right', detail: 'Use: doors, switches, lifts.', buttons: ['cright'], short: 'Use doors, switches, lifts' },
            { label: 'C Up', detail: 'The automap.', buttons: ['cup'], short: 'Automap' },
            { label: 'C Left, held', detail: 'Run.', buttons: ['cleft'], when: ['held'], short: 'Run' },
            { label: 'C Down, held', detail: 'Turning sidesteps instead.', buttons: ['cdown'], when: ['held'], short: 'Turning sidesteps' },
            { label: 'B', detail: 'Next weapon up.', buttons: ['B'], short: 'Next weapon up' },
            { label: 'A', detail: 'Next weapon down.', buttons: ['A'], short: 'Next weapon down' },
            { label: 'START', detail: 'Pause, and the menus.', buttons: ['start'], short: 'Pause' },
        ],
        notes: ['Options, then Control Pad, swaps to another preset or sets each button yourself.'],
    },
    {
        id: 'getting_about',
        title: 'Doors, keys and the automap',
        summary: 'Use opens most things; coloured doors want a key.',
        rows: [
            {
                label: 'Keys',
                detail: `Blue, yellow and red, each a keycard or a skull key. Either one opens its colour’s doors.`,
            },
            { label: 'Keys, after the exit', detail: 'Gone: each level’s keys are its own.' },
            { label: 'Teleporters', detail: 'Walk into one.' },
            { label: 'Automap', detail: 'Textured, then lines only, then off: one press each.' },
            { label: 'Scroll the automap', detail: 'Hold Use (C Right) and push the stick.', buttons: ['stick'], with: ['cright'] },
            { label: 'Zoom the automap in', detail: 'Hold Use (C Right) and press L.', buttons: ['L'], with: ['cright'] },
            { label: 'Zoom the automap out', detail: 'Hold Use (C Right) and press R.', buttons: ['R'], with: ['cright'] },
        ],
        notes: ['The game doesn’t stop while the automap is up.'],
    },
    {
        id: 'weapons',
        title: 'Weapons and ammo',
        summary: 'You start with the Fist and Pistol. Walk over others.',
        rows: [
            { label: 'No ammo', detail: `${W.chainsaw}, ${W.fist}.` },
            { label: A.bullets, detail: `${W.pistol}, ${W.chaingun}. Carry 200.` },
            { label: A.shells, detail: `${W.shotgun}; ${W.super_shotgun}, two a shot. Carry 50.` },
            { label: A.rockets, detail: `${W.rocket_launcher}; its blast hurts you up close. Carry 50.` },
            { label: A.cells, detail: `${W.plasma_rifle}; ${W.bfg_9000}, 40 a shot, fired after a moment’s charge. Carry 300.` },
        ],
        notes: [
            `B steps through what you hold in this order: ${[W.chainsaw, W.fist, W.pistol, W.shotgun, W.super_shotgun, W.chaingun, W.rocket_launcher, W.plasma_rifle, W.bfg_9000].join(', ')}. A steps back, but from the ${W.chainsaw} it goes to the ${W.fist}.`,
            'A new weapon goes straight to your hands; one you hold already gives its ammo.',
            `Ammo lies in small and large pickups. The ${pickupName(8)} doubles what you can carry and adds some of each.`,
        ],
    },
    {
        id: 'health',
        title: 'Health and armor',
        summary: 'You start at 100 health. At 0 you die.',
        rows: [
            { label: pickupName(2011), detail: '+10 health, up to 100.' },
            { label: pickupName(2012), detail: '+25 health, up to 100.' },
            { label: pickupName(2014), detail: '+2 health, up to 200.' },
            { label: pickupName(2013), detail: '+100 health, up to 200.' },
            { label: pickupName(2015), detail: '+2 armor, up to 200.' },
            { label: pickupName(2018), detail: 'Armor at 100; it takes a third of each hit.' },
            { label: pickupName(2019), detail: 'Armor at 200; it takes half of each hit.' },
            { label: pickupName(83), detail: 'Health and armor both at 200.' },
            { label: pickupName(2023), detail: 'Health up to 100, and a much harder punch until the level ends.' },
        ],
        notes: ['A suit stays on the floor while yours is as good or better. Armor runs down as it takes hits.'],
    },
    {
        id: 'powerups',
        title: 'Power-ups',
        summary: 'Each wears off after its time, or as the level ends.',
        rows: [
            { label: pickupName(2022), detail: '30 seconds: nothing hurts you.' },
            { label: pickupName(2024), detail: '1 minute: monsters’ shots go wide of you.' },
            { label: pickupName(2025), detail: '1 minute: harmful floors leave you be, but the worst kind can still sting.' },
            { label: pickupName(2045), detail: '2 minutes: dark places look lit.' },
            { label: pickupName(2026), detail: 'This level: the automap shows all of it.' },
        ],
    },
    {
        id: 'dangers',
        title: 'Dangers',
        summary: 'Floors, ceilings, and monsters turning on each other.',
        rows: [
            { label: 'Floors', detail: 'Ooze and the like, in three strengths, hurt for as long as you stand in them.' },
            { label: 'Ceilings', detail: 'Some come down hard on whoever is under them.' },
            { label: 'Monsters', detail: 'One hurt by another may turn on it.' },
        ],
    },
    {
        id: 'secrets',
        title: 'Secrets',
        summary: 'Each secret found counts toward the level’s share.',
        notes: [
            'A secret is a hidden area, or a pickup that counts as one. Some walls open with Use; other hidden doors answer a switch somewhere else.',
            'A few levels hide a second exit, to a level off the main run.',
            'The Map pins each secret area.',
        ],
    },
    {
        id: 'saving',
        title: 'Finishing a level, and saving',
        summary: 'Each exit gives a password for the next level.',
        rows: [
            { label: 'Each level', detail: 'Done once you reach its exit.' },
            { label: 'The tally', detail: 'Your share of the level’s kills, items and secrets, and your time.' },
            { label: 'In a password', detail: 'The level, the skill, your weapons and backpack, and your ammo, health and armor rounded.' },
            { label: 'Not in it', detail: 'Keys.' },
            { label: 'Entering one', detail: 'Options, then Password.' },
            { label: 'Controller Pak', detail: 'Keeps passwords in slots: C Left and C Right together stores one after a level, or loads one from the slot list that Password opens.', buttons: ['cleft'], with: ['cright'], when: ['in a menu'], short: 'Store or load a password' },
        ],
    },
    {
        id: 'dying',
        title: 'Dying',
        summary: 'No lives: a death starts the level over.',
        rows: [
            { label: 'The level', detail: 'From its start, every monster back.' },
            { label: 'You', detail: `100 health, the ${W.fist} and the ${W.pistol}, and 50 ${A.bullets.toLowerCase()}.` },
            { label: 'Restart Level', detail: 'On the pause menu; it does the same.' },
        ],
    },
];
