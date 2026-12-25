/*
 * The Ref manual's text (manual.ts wires when each entry shows), in our own words, written from a
 * list of bare facts two or more of the sources the commit names agree on, with the sources shut;
 * `gameslate-plugin overlap` finds no run of 6 or more words shared with them. Names of people,
 * places and items only; no game text (no line of dialogue, no booklet sentence). The pack reads
 * no story progress (README, Limitations), so there is no story so far here: nothing tells a turn
 * past the opening.
 */

import type { ManualText } from '../manual-entry.js';

export type CvlodManualText = ManualText;

export const CVLOD_BACKSTORY: readonly CvlodManualText[] = [
    {
        id: 'start',
        title: 'Where it begins',
        summary: 'Cornell, Dracula’s castle, the year 1844.',
        rows: [
            { label: 'Who', detail: 'Cornell, a man-beast.' },
            { label: 'Missing', detail: 'Ada, his younger sister.' },
            { label: 'Whose castle', detail: 'Count Dracula’s, newly returned.' },
            { label: 'First stop', detail: 'A lake under fog.' },
        ],
    },
    {
        id: 'quests',
        title: 'What you play',
        summary: 'Cornell’s quest first; more open after it.',
        rows: [
            { label: 'Players', detail: 'One.' },
            { label: 'At a new game', detail: 'The difficulty, then the character.' },
        ],
    },
];

/* the people the booklet introduces, safe from the start at its depth */
export const CVLOD_PEOPLE: readonly CvlodManualText[] = [
    {
        id: 'cornell',
        title: 'Cornell, the man-beast',
        summary: 'The hero, who can take a wolf’s form.',
        where: 'Played from the start.',
        rows: [
            { label: 'His people', detail: 'The man-beasts, who keep their power sealed.' },
            { label: 'His own', detail: 'Unsealed by a year of hard training.' },
            { label: 'Wolf form fuel', detail: 'Red jewels, spent until there are none.' },
            { label: 'Wolf form', detail: 'Tougher, and stronger in a fight.' },
        ],
    },
    {
        id: 'ada',
        title: 'Ada, Cornell’s sister',
        summary: 'Younger than Cornell; taken when the village burned.',
        where: 'Somewhere in the castle.',
    },
    {
        id: 'ortega',
        title: 'Ortega, Cornell’s rival',
        summary: 'A man-beast, Cornell’s friend from boyhood.',
        where: 'One of Cornell’s own people.',
        rows: [{ label: 'Fights', detail: 'Martial arts.' }],
    },
    {
        id: 'dracula',
        title: 'Count Dracula, the castle’s lord',
        summary: 'The vampire lord; the castle is his.',
        where: 'At the heart of his castle.',
    },
    {
        id: 'renon',
        title: 'Renon, the salesman',
        summary: 'A trader in the castle who takes gold.',
        where: 'Wherever a contract lies; touch it and he comes.',
        rows: [{ label: 'His stock', detail: 'Food, cures, a healing kit, Sun and Moon cards.' }],
    },
];

/* the three a finished quest opens, each told only while a save of theirs is in play (manual.ts) */
export const CVLOD_LATER_PEOPLE: Readonly<Record<'henry' | 'reinhardt' | 'carrie', CvlodManualText>> = {
    henry: {
        id: 'henry',
        title: 'Henry, the knight',
        summary: 'Knight of the Church, on a rescue.',
        where: 'His own quest.',
        rows: [
            { label: 'His task', detail: 'Six children are missing in the castle; he has seven days to bring them out.' },
            { label: 'His gun', detail: 'Six shots, then a pause to reload.' },
        ],
    },
    reinhardt: {
        id: 'reinhardt',
        title: 'Reinhardt Schneider, the hunter',
        summary: 'Belmont, vampire hunter, whip.',
        where: 'His own quest.',
        rows: [
            { label: 'Up close', detail: 'A short sword.' },
            { label: 'At range', detail: 'The whip, stronger with each power-up.' },
        ],
    },
    carrie: {
        id: 'carrie',
        title: 'Carrie Fernandez, the young witch',
        summary: 'Witch; orbs of magic.',
        where: 'Her own quest.',
        rows: [
            { label: 'Up close', detail: 'Rings.' },
            { label: 'At range', detail: 'Orbs that home in; hold the button to charge one.' },
        ],
    },
};

export const CVLOD_HOW_TO_PLAY: readonly CvlodManualText[] = [
    {
        id: 'controls',
        title: 'The buttons',
        summary: 'The first button setting; Options has two more.',
        rows: [
            { label: 'Control Stick', detail: 'Walk, or push further to run; flick back to turn around.', buttons: ['stick'], short: 'Walk or run' },
            { label: 'A Button', detail: 'Jump, standing or on the move.', buttons: ['A'], short: 'Jump' },
            { label: 'A Button, at a ledge', detail: 'Climb: catch the ledge mid-jump, push on.', buttons: ['A'], when: ['in the air'], short: 'Catch a ledge' },
            { label: 'B Button', detail: 'Strike at range.', buttons: ['B'], short: 'Strike at range' },
            { label: 'C Left', detail: 'Strike up close.', buttons: ['cleft'], short: 'Strike up close' },
            { label: 'C Down', detail: 'Throw the sub-weapon.', buttons: ['cdown'], short: 'Throw the sub-weapon' },
            { label: 'C Right', detail: 'Talk to people, take items, search, work doors and levers.', buttons: ['cright'], short: 'Talk, take, search, open' },
            { label: 'C Up', detail: 'Switch the camera mode.', buttons: ['cup'], short: 'Switch the camera mode' },
            { label: 'C Up, held', detail: 'Tilt the stick to look around.', buttons: ['cup'], when: ['held'], short: 'Look around' },
            { label: 'Z Button', detail: 'Crouch.', buttons: ['Z'], short: 'Crouch' },
            { label: 'Z Button, at a run', detail: 'Slide, which can hurt an enemy.', buttons: ['Z'], when: ['running'], short: 'Slide' },
            { label: 'R Button', detail: 'Bring the camera behind you.', buttons: ['R'], short: 'Camera behind you' },
            { label: 'R Button, held', detail: 'Lock on to the nearest enemy.', buttons: ['R'], when: ['held'], short: 'Lock on' },
            { label: 'L Button', detail: 'Turn into the werewolf (Cornell alone).', buttons: ['L'], short: 'Turn werewolf (Cornell)' },
            { label: '+Control Pad', detail: 'Step the camera: close, middle or far.', buttons: ['dpad'], short: 'Step the camera' },
            { label: 'START', detail: 'The items screen.', buttons: ['start'], short: 'Items screen' },
        ],
        notes: ['Auto, Battle and Action are the camera modes; boss fights and some scenes pick one for you.'],
    },
    {
        id: 'health',
        title: 'Health and harm',
        summary: 'An empty bar ends the game, and so can a fall.',
        rows: [
            { label: 'Takes health', detail: 'Enemies, traps, long drops.' },
            { label: 'Ends it at once', detail: 'A cliff, some floors, deep or bottomless water.' },
            { label: 'Poison', detail: 'Health ebbs away. Cure: a Cure ampoule.' },
            { label: 'Vampire bite', detail: 'Blocks healing items and the ranged strike. Cure: Purifying. Untreated, you turn, and the game ends.' },
            { label: 'Healing', detail: 'Roast beef heals more than roast chicken.' },
        ],
    },
    {
        id: 'jewels',
        title: 'Red jewels and sub-weapons',
        summary: 'Jewels are what the sub-weapons and the werewolf spend.',
        rows: [
            { label: 'Small red jewel', detail: 'Worth 5.' },
            { label: 'Large red jewel', detail: 'Worth 10.' },
            { label: 'Found in', detail: 'Candles and torches, and what beaten enemies leave.' },
            { label: 'Knife', detail: 'Straight line, and fast.' },
            { label: 'Axe', detail: 'An arc.' },
            { label: 'Holy water', detail: 'Holy fire where it lands.' },
            { label: 'Cross', detail: 'A circling path.' },
            { label: 'Levels', detail: '1 to 3, the digit in the box; a second of the same kind raises it.' },
            { label: 'Higher levels', detail: 'Fire on the knife, thunder and a shock wave on the axe, up to three hit by the cross, harder holy water.' },
            { label: 'PowerUp', detail: 'Up to two held; the ranged strike gets stronger.' },
        ],
    },
    {
        id: 'clock',
        title: 'Day and night',
        summary: 'The game keeps a clock: the sun by day, the moon by night.',
        rows: [
            { label: 'Day', detail: 'From 06:00.' },
            { label: 'Night', detail: 'From 18:00. Vampires come out after dark.' },
            { label: 'Sun card', detail: 'Moves the clock on to 06:00.' },
            { label: 'Moon card', detail: 'Moves the clock on to 18:00.' },
        ],
        notes: ['Some doors and devices work only by day, others only by night.'],
    },
    {
        id: 'shop',
        title: 'Gold, Renon and keys',
        summary: 'Gold buys from Renon; keys open their doors.',
        rows: [
            { label: 'Gold', detail: 'From beaten enemies, and in bags of gold.' },
            { label: 'The contract', detail: 'Left in several places. Touch it to call Renon and buy.' },
            { label: 'Keys', detail: 'Spent by the door each one fits, when you open it.' },
        ],
    },
    {
        id: 'saving',
        title: 'Saving and continuing',
        summary: 'Save at a White Jewel; it needs a Controller Pak.',
        rows: [
            { label: 'White Jewel', detail: 'Touch one and answer yes: the game goes into the file you loaded.' },
            { label: 'No Pak', detail: 'Play goes on, but the White Jewels can’t save.' },
            { label: 'Kept', detail: 'What has happened so far, the clock, your gold and items.' },
            { label: 'Game over', detail: 'Pick up again from the last save, or from the stage’s start.' },
        ],
    },
];
