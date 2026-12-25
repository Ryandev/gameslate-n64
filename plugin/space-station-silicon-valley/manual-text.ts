/*
 * The Ref manual's text (manual.ts wires when each entry shows), in our own words, written from a
 * list of bare facts with the sources shut; each fact is backed by two sources or by the decomp
 * (the buttons, the regions' order, the suit pieces). Names of places, animals and people only; no
 * game text: the mission briefs and the terminals' animal data stay in the game. Nothing here
 * tells who runs the station or how the last zone ends.
 */

import type { ManualText } from '../manual-entry.js';

export type SsvManualText = ManualText;

export const SSV_BACKSTORY: readonly SsvManualText[] = [
    {
        id: 'job',
        title: 'The job',
        summary: 'Find out why a lost space station is bearing down on Earth.',
        rows: [
            { label: 'Who goes', detail: 'Dan Danger and his robot partner, Evo.' },
            { label: 'Silicon Valley', detail: 'A station stocked with robot animals in 2001, lost a thousand years from its first day up.' },
            { label: 'Seen again', detail: 'Out past Uranus.' },
        ],
    },
    {
        id: 'regions',
        title: 'The four regions',
        summary: 'Four lands under one roof, cleared zone by zone.',
        rows: [
            { label: 'Euro Eden', detail: 'Ten zones, from Smashing Start.' },
            { label: 'Arctic Kingdom', detail: 'Seven zones, from Snow Joke.' },
            { label: 'Jungle Safari', detail: 'Six zones, from Jungle Japes.' },
            { label: 'Desert Adventure', detail: 'Seven zones, from Fun In The Sun.' },
        ],
    },
];

export type SsvStoryPart = 'start' | 'euro' | 'arctic' | 'jungle' | 'desert' | 'whole';

export const SSV_STORY: Readonly<Record<SsvStoryPart, SsvManualText>> = {
    start: {
        id: 'start',
        title: 'After the crash',
        summary: 'The landing wrecks the ship and leaves Evo a bare chip.',
        rows: [
            { label: 'Evo, landed', detail: 'Left no bigger than a microchip.' },
            { label: 'Dan, landed', detail: 'Stuck fast in the wreck.' },
            { label: 'Lost', detail: 'Evo’s shell suit, broken up and spread about the station.' },
            { label: 'First stop', detail: 'Smashing Start, in Euro Eden.' },
        ],
    },
    euro: {
        id: 'euro',
        title: 'Euro Eden crossed',
        summary: 'All ten of its zones behind Evo.',
        rows: [
            { label: 'From', detail: 'Smashing Start.' },
            { label: 'To', detail: 'Give A Dog A Bonus, flown as a flying dog.' },
            { label: 'On the way', detail: 'Fat Bear Mountain, The Engine Room and a rat-run of sewers.' },
        ],
    },
    arctic: {
        id: 'arctic',
        title: 'Arctic Kingdom crossed',
        summary: 'All seven of its zones behind Evo.',
        rows: [
            { label: 'From', detail: 'Snow Joke.' },
            { label: 'To', detail: 'Walrace 64, a race with Evo as one of the walruses.' },
            { label: 'On the way', detail: 'Pinball Blizzard, Hoppa Choppa and Something Fishy.' },
        ],
    },
    jungle: {
        id: 'jungle',
        title: 'Jungle Safari crossed',
        summary: 'All six of its zones behind Evo.',
        rows: [
            { label: 'From', detail: 'Jungle Japes.' },
            { label: 'To', detail: 'Evo’s Escape.' },
            { label: 'On the way', detail: 'Swamp Of Eternal Stench and Weight For It!' },
        ],
    },
    desert: {
        id: 'desert',
        title: 'Desert Adventure crossed',
        summary: 'All seven of its zones behind Evo.',
        rows: [
            { label: 'From', detail: 'Fun In The Sun.' },
            { label: 'To', detail: 'Punch up Pyramid, a boxing ring.' },
            { label: 'On the way', detail: 'Borassic Park, Whirlwind Tour and Shifting Sands.' },
        ],
    },
    whole: {
        id: 'whole',
        title: 'Evo in one piece',
        summary: 'The four regions are cleared, and the suit is whole.',
        rows: [
            { label: 'Shell suit', detail: 'Torso, head, arms and legs, each back from a region’s last zone.' },
            { label: 'Open now', detail: 'Big Celebration Parade.' },
            { label: 'Suit colour', detail: 'Bronze with under 200 power cells kept, silver with under 390, gold with all 390.' },
        ],
    },
};

/* the two people; the animals follow, by region, each by a name the map's dots give (manual.test.ts holds it, Kangaroo standing for both of the dots' kinds) */
export const SSV_PEOPLE: readonly SsvManualText[] = [
    {
        id: 'evo',
        title: 'Evo, the robot',
        summary: 'You: a robot riding the animals.',
        where: 'In whichever animal you have taken over.',
    },
    {
        id: 'dan',
        title: 'Dan Danger, the human partner',
        summary: 'Sets each zone’s goals over the radio.',
        where: 'In the wreck of their ship.',
    },
];

export type SsvRegion = 'euro' | 'arctic' | 'jungle' | 'desert';

export interface SsvCreatureText extends SsvManualText {
    readonly region: SsvRegion;
}

const REGION_NAME: Readonly<Record<SsvRegion, string>> = {
    euro: 'Euro Eden.',
    arctic: 'Arctic Kingdom.',
    jungle: 'Jungle Safari.',
    desert: 'Desert Adventure.',
};

/* how each kind gets about and copes with water, as the decomp's stats table (animals/stats.c) sets them */
const MOVES = {
    foot: 'Goes on foot.',
    wheels: 'Rolls or slides rather than walks.',
    spring: 'Bounces about on a spring.',
    wings: 'Flaps into the air.',
    plane: 'Flies like a plane.',
    rotor: 'Flies on a rotor.',
    fins: 'Lives in the water.',
} as const;
const WATER = {
    floats: 'Floats.',
    swims: 'Swims.',
    sinks: 'Sinks, and walks the bottom.',
    sinksWheels: 'Sinks.',
    harms: 'Floats, but the water harms it.',
} as const;

const creature = (region: SsvRegion, id: string, title: string, moves: keyof typeof MOVES, water?: keyof typeof WATER, kin?: string): SsvCreatureText => ({
    id,
    region,
    title,
    summary: MOVES[moves],
    where: REGION_NAME[region],
    rows: [...(water ? [{ label: 'In water', detail: WATER[water] }] : []), ...(kin ? [{ label: 'Kin', detail: kin }] : [])],
});

export const SSV_CREATURES: readonly SsvCreatureText[] = [
    creature('euro', 'dog', 'Dog, the farm dog', 'foot', 'floats'),
    creature('euro', 'sheep', 'Sheep, the woolly one', 'foot', 'floats'),
    creature('euro', 'ram', 'Ram, the horned sheep', 'foot', 'floats', 'On a spring: the springy ram.'),
    creature('euro', 'mouse', 'Racing mouse, the mouse racer', 'wheels', 'harms'),
    creature('euro', 'racing_dog', 'Racing dog, the dog on wheels', 'wheels', 'floats'),
    creature('euro', 'racing_fox', 'Racing fox, the fox on wheels', 'wheels', 'floats'),
    creature('euro', 'bear', 'Bear, the brown bear', 'foot', 'harms'),
    creature('euro', 'rat', 'Rat, the sewer rat', 'wheels', 'sinksWheels'),
    creature('euro', 'king_rat', 'King rat, the rats’ king', 'wheels', 'sinksWheels'),
    creature('euro', 'flying_dog', 'Flying dog, the dog with wings', 'plane'),
    creature('arctic', 'penguin', 'Penguin, the flightless bird', 'foot', 'floats'),
    creature('arctic', 'king_penguin', 'King penguin, the penguins’ king', 'foot', 'floats'),
    creature('arctic', 'husky', 'Husky, the sled dog', 'foot', 'floats', 'On skis: the ski husky, which the water harms.'),
    creature('arctic', 'rabbit', 'Rabbit, the snow hopper', 'spring', 'floats', 'With a rotor: the heli-rabbit.'),
    creature('arctic', 'walrus', 'Walrus, the tusker', 'wheels', 'floats'),
    creature('arctic', 'cod', 'Cool cod, the fish', 'fins', 'swims'),
    creature('arctic', 'polar_bear', 'Polar bear, the white bear', 'foot', 'sinks', 'On tank tracks: the polar tank.'),
    creature('arctic', 'seagull', 'Seagull, the sea bird', 'wings', 'floats'),
    creature('jungle', 'elephant', 'Elephant, the tusked giant', 'foot', 'sinks'),
    creature('jungle', 'tortoise', 'Tortoise tank, the tortoise on tracks', 'wheels', 'sinksWheels', 'Built for speed: the racing tortoise.'),
    creature('jungle', 'hyena', 'Hyena, the scavenger', 'foot', 'floats', 'On a motorbike: the hyena biker.'),
    creature('jungle', 'piranha', 'Piranha, the river fish', 'fins', 'swims'),
    creature('jungle', 'hippo', 'Hippo, the river horse', 'foot', 'sinks'),
    creature('jungle', 'gorilla', 'Gorilla, the great ape', 'foot', 'floats'),
    creature('jungle', 'lion', 'Lion, the big cat', 'foot', 'floats'),
    creature('jungle', 'parrot', 'Parrot, the jungle bird', 'wings', 'floats'),
    creature('jungle', 'chameleon', 'Chameleon, the lizard', 'foot', 'harms'),
    creature('desert', 'desert_fox', 'Desert fox, the sand fox', 'foot', 'harms', 'Armed: the armed desert fox.'),
    creature('desert', 'vulture', 'Vulture, the carrion bird', 'wings', 'floats'),
    creature('desert', 'camel', 'Camel, the humped one', 'foot', 'floats', 'With a gun on its back: the cannon camel.'),
    creature('desert', 'scorpion', 'Scorpion, the desert crawler', 'foot', 'harms'),
    creature('desert', 'kangaroo', 'Kangaroo, the pogo jumper', 'spring', 'floats', 'In the ring: the boxing kangaroo.'),
];

export const SSV_HOW_TO_PLAY: readonly SsvManualText[] = [
    {
        id: 'controls',
        title: 'The controller',
        summary: 'Your host’s two moves sit on A and B.',
        rows: [
            { label: 'Control Stick', detail: 'Move.', buttons: ['stick'], short: 'Move' },
            { label: 'A Button', detail: 'The host’s first move.', buttons: ['A'], short: 'Host’s first move' },
            { label: 'B Button', detail: 'The host’s second move.', buttons: ['B'], short: 'Host’s second move' },
            { label: 'R Button', detail: 'Jump out of the host, or into another.', buttons: ['R'], short: 'Leave or take a host' },
            { label: 'Z Button', detail: 'Look through the host’s eyes, and back.', buttons: ['Z'], short: 'See through the host’s eyes' },
            { label: 'C Up', detail: 'Pull the camera back.', buttons: ['cup'], short: 'Camera back' },
            { label: 'C Down', detail: 'Bring the camera in.', buttons: ['cdown'], short: 'Camera in' },
            { label: 'C Left / C Right', detail: 'Swing the camera round.', buttons: ['cleft', 'cright'], short: 'Swing the camera' },
            { label: 'START', detail: 'Pause.', buttons: ['start'], short: 'Pause' },
        ],
    },
    {
        id: 'hosts',
        title: 'Taking over animals',
        summary: 'Beat an animal, then hop inside it.',
        rows: [
            { label: 'How', detail: 'Knock it out, then press R to jump across to it.' },
            { label: 'Between hosts', detail: 'Keep the trip short: the bare chip is fragile.' },
            { label: 'Each kind', detail: 'Two moves of its own; some cross water, some fly, some sink.' },
            { label: 'Power', detail: 'A move may run down; the two lights on screen show what each has left.' },
            { label: 'Terminals', detail: 'The station’s file on whatever you are riding.' },
        ],
    },
    {
        id: 'energy',
        title: 'Energy',
        summary: 'Keep the green bar up.',
        rows: [
            { label: 'Refills', detail: 'Smash crates for energy power-ups, and pick up those lying about.' },
            { label: 'Their bar', detail: 'Blue, for the animal you are fighting.' },
            { label: 'Your bar', detail: 'Green; red is a warning, and out means death.' },
        ],
    },
    {
        id: 'zones',
        title: 'A zone',
        summary: 'Do what Dan’s brief asks, then leave by the exit.',
        rows: [
            { label: 'Brief', detail: 'Dan’s list of goals, shown before the zone and again from the pause menu.' },
            { label: 'Exit', detail: 'A teleporter that stays dead until Dan’s goals are all done; you arrive by another.' },
            { label: 'Power cells', detail: 'Purple, 15 in most zones; the more you keep, the better for Evo.' },
            { label: 'Souvenir', detail: 'One hidden somewhere in most zones, worth taking home.' },
            { label: 'Cameras', detail: 'In many zones, a look over the whole zone from the air.' },
        ],
    },
    {
        id: 'opening',
        title: 'Opening the station',
        summary: 'Clear three zones of a region to open the next.',
        rows: [
            { label: 'Within a region', detail: 'Each zone opens when the one before it is cleared.' },
            { label: 'The next region', detail: 'Its first zone opens after any three of the region before.' },
            { label: 'Zone select', detail: 'Pick any zone open, cleared ones too, to play again.' },
            { label: 'Last of all', detail: 'The control room, once every region is cleared.' },
        ],
    },
    {
        id: 'saving',
        title: 'Saving',
        summary: 'Each zone you clear goes into your bank at once.',
        rows: [
            { label: 'Banks', detail: 'Four save slots, picked at the start.' },
            { label: 'Copy and delete', detail: 'From the bank screen, each asking you to confirm.' },
        ],
    },
];
