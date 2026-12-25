/*
 * The Ref manual's text (manual.ts lays it out), in our own words from the sources the commit
 * names, written from a list of facts two or more of them agree on; `gameslate-plugin overlap`
 * finds no run of 6 or more words shared with them. Names of drivers, courses, items and the
 * game's hazards only; no game text (no menu line, no booklet sentence).
 */
import type { ReferenceRow } from '@gameslate/sdk';
import type { CUPS, DRIVERS } from './data.js';

export type Mk64Driver = (typeof DRIVERS)[number]['id'];
export type Mk64Cup = (typeof CUPS)[number]['id'];
export type Mk64Weight = 'light' | 'middle' | 'heavy';

export interface Mk64HowTo {
    readonly id: string;
    readonly title: string;
    readonly summary: string;
    readonly rows?: readonly ReferenceRow[];
    readonly notes?: readonly string[];
}

export const MK64_HOW_TO_PLAY: readonly Mk64HowTo[] = [
    {
        id: 'controls',
        title: 'The controller',
        summary: 'The buttons a race uses; the menus take the Control Stick and A.',
        rows: [
            { label: 'Control Stick', detail: 'Steer. Small pushes cost less speed than a hard lock.', buttons: ['stick'], short: 'Steer' },
            { label: 'A Button', detail: 'The throttle: keep it held nearly all the time.', buttons: ['A'], short: 'Accelerate' },
            { label: 'B Button', detail: 'Brake.', buttons: ['B'], short: 'Brake' },
            { label: 'B Button, stick back', detail: 'Hold it and pull the stick back to reverse; the steering works backwards.', buttons: ['B'], when: ['held', 'with a direction'], short: 'Reverse' },
            { label: 'R Button', detail: 'Hop.', buttons: ['R'], short: 'Hop' },
            { label: 'R Button, held through a turn', detail: 'Slide.', buttons: ['R'], when: ['held', 'with a direction'], short: 'Slide' },
            { label: 'Z Button or C down', detail: 'Stops the item roulette, then fires or drops the item.', buttons: ['Z', 'cdown'], short: 'Use your item' },
            { label: 'Z Button or C down, aimed', detail: 'Aim with the stick as you fire: up throws a banana ahead, down sends a green shell back.', buttons: ['Z', 'cdown'], when: ['with a direction'], short: 'Aim your item' },
            { label: 'A and B', detail: 'Held together with a direction, they pivot the kart where it stands: handy for pointing an item at a rival in Battle.', buttons: ['A'], with: ['B'], when: ['with a direction'], short: 'Pivot on the spot' },
            { label: 'C up', detail: 'Swaps between a near and a far camera.', buttons: ['cup'], short: 'Near or far camera' },
            { label: 'C right', detail: 'Changes what the corner of the screen shows: course map, speedometer or the racers’ order.', buttons: ['cright'], short: 'Map, speed or order' },
            { label: 'START', detail: 'Pause.', buttons: ['start'], short: 'Pause' },
        ],
    },
    {
        id: 'start',
        title: 'Getting away',
        summary: 'A well-timed press of A is worth a boost off the line.',
        notes: [
            'The press that counts comes just as the countdown’s final light shows. Any earlier and the kart sits spinning its wheels while the field leaves.',
            'A race runs three laps. Drop off the course and Lakitu lifts you back on, costing a few seconds.',
        ],
    },
    {
        id: 'sliding',
        title: 'Sliding and the mini-turbo',
        summary: 'Sliding is how a corner is taken at speed.',
        notes: [
            'Hold R from the hop into the bend, with A still down, and the kart drifts round with white smoke behind it.',
            'Each quick flick of the stick against the drift and back again changes the smoke: yellow after the first, red after the second. Red is the only colour worth releasing R on, for a brief surge forward.',
            'Too much stick in either direction ends the drift or spins the kart.',
        ],
    },
    {
        id: 'items',
        title: 'Item boxes',
        summary: 'Floating boxes fill the window up top; Z picks and fires.',
        notes: [
            'To guard your back, keep Z down: a shell, banana or Fake Item Box stays trailing behind the kart and blocks shots from the rear, and the window is free for another box meanwhile.',
            'What a box gives depends on your place, and the strongest items go to those at the back.',
            'Lightning shrinks everyone but you, though a racer under a Star or a Boo is untouched by it.',
        ],
    },
    {
        id: 'tricks',
        title: 'Out of trouble',
        summary: 'For a kart about to spin, or stuck.',
        notes: [
            'Banana ahead and no way round? On a straight, a tap of B as you hit it can save the spin, and a music note shows it worked. It never saves you mid-turn.',
            'Wedged against a wall, back out rather than wrestle the steering.',
        ],
    },
];

export interface Mk64WeightText {
    readonly notes: readonly string[];
}

/* The three weights, from the sources the commit names; where they disagree on which weight
 * gets going slowest, the text says only what they share. */
export const MK64_WEIGHTS: Readonly<Record<Mk64Weight, Mk64WeightText>> = {
    light: {
        notes: [
            'Of the three weights, this one gets away first and is a touch quicker on a straight.',
            'It is also the one bigger karts bounce around, and a corner taken without a slide bleeds its speed.',
        ],
    },
    middle: {
        notes: ['Sitting between the other two, it does nothing badly, and builds its speed steadily rather than fast.'],
    },
    heavy: {
        notes: [
            'Contact goes this kart’s way, and it holds speed round a bend, slid or not.',
            'The price is a slow getaway, and real trouble on grass or sand.',
        ],
    },
};

export interface Mk64DriverText {
    readonly weight: Mk64Weight;
    readonly summary: string;
}

/* DRIVERS' order; the weights as the sources the commit names group them. */
export const MK64_DRIVERS: Readonly<Record<Mk64Driver, Mk64DriverText>> = {
    mario: { weight: 'middle', summary: 'Middleweight, in a pair with Luigi.' },
    luigi: { weight: 'middle', summary: 'Middleweight, in a pair with Mario.' },
    yoshi: { weight: 'light', summary: 'Lightweight, alongside Peach and Toad.' },
    toad: { weight: 'light', summary: 'Lightweight, alongside Peach and Yoshi.' },
    dk: { weight: 'heavy', summary: 'Heavyweight, alongside Bowser and Wario.' },
    wario: { weight: 'heavy', summary: 'Heavyweight, alongside Bowser and Donkey Kong.' },
    peach: { weight: 'light', summary: 'Lightweight, alongside Toad and Yoshi.' },
    bowser: { weight: 'heavy', summary: 'Heavyweight, alongside Donkey Kong and Wario.' },
};

/* What to watch for on each course, a sentence each in race order (CUPS' order): hazards two
 * sources name. */
export const MK64_COURSE_NOTES: Readonly<Record<Mk64Cup, readonly [string, string, string, string]>> = {
    mushroom: [
        'Luigi Raceway, the very first race, is a broad circuit with long straights.',
        'On Moo Moo Farm, moles popping out of the ground can wipe you out.',
        'Koopa Troopa Beach has crabs on its sand, and driving into one is a crash.',
        'Trains run across Kalimari Desert: stop at the crossing or be knocked flying.',
    ],
    flower: [
        "Toad's Turnpike runs you through busy traffic, and any vehicle you clip is a crash.",
        'Snowmen stand in the road on Frappe Snowland, and running into one is a crash.',
        'On Choco Mountain, boulders tumble down from the cliff onto the road.',
        'Piranha Plants beside the track on Mario Raceway spin out a kart that brushes them.',
    ],
    star: [
        'Wario Stadium is a long dirt circuit of humps and jumps.',
        'Sherbet Land is slippery ice, with penguins sliding across it.',
        'Royal Raceway, one of the longest courses, runs up to Peach’s castle.',
        "Thwomps guard Bowser's Castle, some slamming down, some sliding across.",
    ],
    special: [
        "Any trip off the road on D.K.'s Jungle Parkway brings stones raining down from the trees.",
        'Yoshi Valley splits into many paths, with porcupines in the way and a giant egg rolling about.',
        'Bats rush you in Banshee Boardwalk’s haunted hall, and the boards run over dark water.',
        'No course is longer than Rainbow Road, and Chomps roam it.',
    ],
};

export const MK64_BATTLE = {
    summary: 'Battle never uses a race course: it has four arenas made for it.',
    notes: ['They are Block Fort, Skyscraper, Double Deck and Big Donut. Falling off an arena’s edge costs a balloon.'],
} as const;

export interface Mk64ModeText {
    readonly id: string;
    readonly title: string;
    readonly summary: string;
    readonly notes: readonly string[];
}

export const MK64_MODES: readonly Mk64ModeText[] = [
    {
        id: 'mario_gp',
        title: 'Mario GP',
        summary: 'One or two players and computer drivers, eight karts in all, race a cup of four courses.',
        notes: [
            'Finish fifth or worse and you take no points and must run that race again. With two players, one in the top four is enough to go on.',
        ],
    },
    {
        id: 'time_trials',
        title: 'Time Trials',
        summary: 'One player against the clock, three laps of any of the sixteen courses.',
        notes: [
            'The track has no item boxes; you start with a Triple Mushroom instead.',
            'Run a course again and a ghost of your best try drives beside you. A Controller Pak can keep a ghost for another day.',
        ],
    },
    {
        id: 'vs',
        title: 'VS',
        summary: 'VS drops the computer drivers: just two to four people racing on any course they choose.',
        notes: ['Mini Bomb Karts roam the course here, and hitting one is a crash.'],
    },
    {
        id: 'battle',
        title: 'Battle',
        summary: 'Two to four players, three balloons each: lose them all and you are out.',
        notes: [
            'A balloon is lost to a hit from an item, a slip on a banana, a crash into a rival or a fall from the edge.',
            'With three or four players, a player out of balloons drives on as a Mini Bomb Kart, good for one explosion against whoever is still in.',
        ],
    },
];
