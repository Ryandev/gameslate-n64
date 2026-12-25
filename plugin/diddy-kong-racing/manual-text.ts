/*
 * The Ref manual's text (manual.ts wires when each part of the story shows), in our own words,
 * written from a list of facts two or more of the sources the commit names agree on;
 * `gameslate-plugin overlap` finds no run of 6 or more words shared with them. Names of people
 * and places only; no game text (no line of dialogue, no sign, no booklet sentence).
 */
import type { ReferenceRow } from '@gameslate/sdk';
import type { DkrWorld } from './tracks.js';

type DoorWorld = Exclude<DkrWorld, 'central' | 'future'>;

/** A part of The Story So Far: the start, each door world's boss beaten once and twice, then Wizpig. */
export type DkrStoryPart = 'start' | `boss_${DoorWorld}` | `rematch_${DoorWorld}` | 'wizpig_door' | 'wizpig_lost' | 'future';

export interface DkrManualText {
    readonly title: string;
    readonly summary: string;
    readonly notes: readonly string[];
}

/** A character: a Where line and a one-line summary; all are named from the start. */
export interface DkrPerson {
    readonly id: string;
    readonly title: string;
    readonly summary: string;
    readonly where: string;
    readonly notes?: readonly string[];
}

export interface DkrHowTo {
    readonly id: string;
    readonly title: string;
    readonly summary?: string;
    readonly rows?: readonly ReferenceRow[];
    readonly notes?: readonly string[];
}

export const DKR_BACKSTORY: ReadonlyArray<{ readonly id: string } & DkrManualText> = [
    {
        id: 'island',
        title: 'Timber in charge',
        summary: 'Timber’s parents are off visiting the Kongs, so the island is his to look after.',
        notes: [],
    },
    {
        id: 'wizpig',
        title: 'The island taken',
        summary: 'Wizpig, a pig who works magic and comes from another world, has claimed the island as his own.',
        notes: [
            'Four islanders now race for him under a spell, one guarding each world: Tricky (a triceratops), Bluey (a walrus), Bubbler (an octopus) and Smokey (a dragon).',
            'The tracks are locked. Golden Balloons open the doors.',
        ],
    },
    {
        id: 'drumstick',
        title: 'A missing racer',
        summary: 'Drumstick, the best driver the island had, went to race Wizpig and never came home.',
        notes: [],
    },
    {
        id: 'help',
        title: 'Who came to help',
        summary: 'A team of racers has come together to drive Wizpig out.',
        notes: [
            'From the island itself: Timber, Pipsy the mouse, Bumper the badger and Tiptup the turtle. From further off: Diddy Kong, who came when Timber asked, and Banjo and Conker, who got the news through Diddy’s parrot Squawks.',
            'Krunch, a Kremling who doesn’t trust Diddy, tagged along to keep an eye on him.',
            'Two helpers stay off the grid. Taj, an elephant genie, wants Wizpig gone and backs any racer who will face him. T.T., a stopwatch, keeps the times on every course.',
        ],
    },
];

export const DKR_STORY: Readonly<Record<DkrStoryPart, DkrManualText>> = {
    start: {
        title: 'Racers on the shore',
        summary: 'The racers are on the island, and Taj waits in the middle of it.',
        notes: [
            'Taj is in Central Area, the hub in the middle of the island. He is the one to ask about your vehicle.',
            'Golden Balloons are what open the doors to the worlds, so collecting them is the whole plan for now.',
        ],
    },
    boss_dino: {
        title: 'Tricky’s first defeat',
        summary: 'Tricky has lost the first race in Dino Domain.',
        notes: [
            'Dino Domain’s track doors now ask for more balloons than before.',
            'Every track here also offers a silver coin challenge: pick up eight coins and win the race.',
            'Tricky will take you on once more when all eight of this world’s balloons are in.',
        ],
    },
    rematch_dino: {
        title: 'Tricky’s amulet piece',
        summary: 'Tricky has lost twice, and one amulet piece is yours.',
        notes: ['Tricky handed it over after that loss, and Dino Domain’s trophy race is now open.'],
    },
    boss_snowflake: {
        title: 'Bluey’s first defeat',
        summary: 'Bluey has lost the first race in Snowflake Mountain.',
        notes: [
            'Snowflake Mountain’s track doors now ask for more balloons than before.',
            'Every track here also offers a silver coin challenge: pick up eight coins and win the race.',
            'Bluey will take you on once more when all eight of this world’s balloons are in.',
        ],
    },
    rematch_snowflake: {
        title: 'Bluey’s amulet piece',
        summary: 'Bluey has lost twice, and one amulet piece is yours.',
        notes: ['Bluey handed it over after the loss, and Snowflake Mountain’s trophy race is now open.'],
    },
    boss_sherbet: {
        title: 'Bubbler’s first defeat',
        summary: 'Bubbler has lost the first race in Sherbet Island.',
        notes: [
            'Sherbet Island’s track doors now ask for more balloons than before.',
            'Every track here also offers a silver coin challenge: pick up eight coins and win the race.',
            'Bubbler will take you on once more when all eight of this world’s balloons are in.',
        ],
    },
    rematch_sherbet: {
        title: 'Bubbler’s amulet piece',
        summary: 'Bubbler has lost twice, and one amulet piece is yours.',
        notes: ['Bubbler handed it over after the loss, and Sherbet Island’s trophy race is now open.'],
    },
    boss_dragon: {
        title: 'Smokey’s first defeat',
        summary: 'Smokey has lost the first race in Dragon Forest.',
        notes: [
            'Dragon Forest’s track doors now ask for more balloons than before.',
            'Every track here also offers a silver coin challenge: pick up eight coins and win the race.',
            'Smokey will take you on once more when all eight of this world’s balloons are in.',
        ],
    },
    rematch_dragon: {
        title: 'Smokey’s amulet piece',
        summary: 'Smokey has lost twice, and one amulet piece is yours.',
        notes: ['Smokey handed it over after the loss, and Dragon Forest’s trophy race is now open.'],
    },
    wizpig_door: {
        title: 'The mouth of stone',
        summary: 'Every amulet piece is in, and a stone head is gaping.',
        notes: [
            'All four pieces are in. The huge stone head up on the Central Area mountain has swung its mouth wide.',
            'Take the plane in through the mouth and Wizpig is waiting.',
        ],
    },
    wizpig_lost: {
        title: 'A rooster in trouble',
        summary: 'Wizpig has lost his race on the island, and it is plain now what became of Drumstick.',
        notes: ['Drumstick never came back because Wizpig had turned him into a frog.'],
    },
    future: {
        title: 'Lift-off from the coast',
        summary: 'The racers have left the island for Wizpig’s home planet.',
        notes: [
            'The lighthouse became a rocket, and it carried the racers to Future Fun Land, on Wizpig’s home planet.',
        ],
    },
};

export const DKR_PEOPLE: readonly DkrPerson[] = [
    { id: 'diddy', title: 'Diddy Kong', summary: 'Came when Timber asked. A middleweight who does everything well.', where: 'One of the racers you choose between.' },
    { id: 'timber', title: 'Timber, the tiger', summary: 'Looks after the island while his parents are away. A middleweight.', where: 'One of the racers you choose between.' },
    { id: 'pipsy', title: 'Pipsy, the mouse', summary: 'Light: sharp in the corners and quick away, but a handful on the water.', where: 'One of the racers you choose between.' },
    { id: 'tiptup', title: 'Tiptup, the turtle', summary: 'Light and tight to steer, though racing makes him jumpy.', where: 'One of the racers you choose between.' },
    { id: 'conker', title: 'Conker, the squirrel', summary: 'A friend of Diddy’s, who arrived with Banjo.', where: 'One of the racers you choose between.' },
    { id: 'bumper', title: 'Bumper, the badger', summary: 'In it for the racing more than the cause.', where: 'One of the racers you choose between.' },
    { id: 'banjo', title: 'Banjo, the bear', summary: 'Heavy: slow to pick up speed, quick once he has it.', where: 'One of the racers you choose between.' },
    { id: 'krunch', title: 'Krunch, the Kremling', summary: 'Heavy: a high top speed, and the hardest racer to steer.', where: 'One of the racers you choose between.' },
    {
        id: 'taj',
        title: 'Taj, the genie',
        summary: 'Changes your vehicle, and races you three times for Golden Balloons.',
        where: 'Central Area, in the middle of the island.',
        notes: [
            'You race him once in the car, once in the hovercraft and once in the plane, while he flies his carpet.',
            'Honk (Z) or drive into him to get his attention.',
        ],
    },
    {
        id: 'tt',
        title: 'T.T., the stopwatch',
        summary: 'Keeps your tally, and has the Time Trial switch.',
        where: 'In the lobby of every world.',
        notes: [
            'Ask him for your status: keys, trophies, amulet pieces and balloons so far.',
            'Set a fast enough time on a track with Time Trial on and he turns up to race you.',
        ],
    },
    { id: 'drumstick', title: 'Drumstick, the rooster', summary: 'The island’s best driver, missing since he raced Wizpig.', where: 'Nowhere to be found for now.' },
    { id: 'wizpig', title: 'Wizpig, the invader', summary: 'A magic-working pig from another world.', where: 'Waits for a challenger once all four Wizpig amulet pieces are found.' },
    { id: 'tricky', title: 'Tricky, the triceratops', summary: 'One of four islanders bound by Wizpig’s spell. Races you twice.', where: 'Dino Domain.' },
    { id: 'bluey', title: 'Bluey, the walrus', summary: 'One of four islanders bound by Wizpig’s spell. Races you twice.', where: 'Snowflake Mountain.' },
    { id: 'bubbler', title: 'Bubbler, the octopus', summary: 'One of four islanders bound by Wizpig’s spell. Races you twice.', where: 'Sherbet Island.' },
    { id: 'smokey', title: 'Smokey, the dragon', summary: 'One of four islanders bound by Wizpig’s spell. Races you twice.', where: 'Dragon Forest.' },
];

export const DKR_HOW_TO_PLAY: readonly DkrHowTo[] = [
    {
        id: 'controls',
        title: 'The controller',
        summary: 'Steer with the stick, hold A to go, and use Z and R for tricks.',
        rows: [
            { label: 'Control Stick', detail: 'Steers.', buttons: ['stick'], short: 'Steer' },
            { label: 'Control Stick, in the plane', detail: 'Push up to dive and pull back to climb.', buttons: ['stick'], when: ['flying'], short: 'Dive or climb' },
            { label: 'A Button', detail: 'Accelerates.', buttons: ['A'], short: 'Accelerate' },
            { label: 'B Button', detail: 'Brakes, whichever vehicle you’re in.', buttons: ['B'], short: 'Brake' },
            { label: 'Z Button', detail: 'Sounds the horn (honk beside Taj to call him).', buttons: ['Z'], short: 'Sound the horn' },
            { label: 'Z Button, with a power-up', detail: 'Sets off the one you hold.', buttons: ['Z'], when: ['holding something'], short: 'Use your power-up' },
            { label: 'R Button, in the car', detail: 'Slides hard round a corner.', buttons: ['R'], short: 'Slide the car' },
            { label: 'R Button, in the hovercraft', detail: 'Hop, and turn while in the air.', buttons: ['R'], short: 'Hop the hovercraft' },
            { label: 'R Button, in the plane', detail: 'Bank harder, and loop or roll.', buttons: ['R'], when: ['flying'], short: 'Bank, loop or roll' },
            { label: 'START', detail: 'Pauses.', buttons: ['start'], short: 'Pause' },
        ],
    },
    {
        id: 'vehicles',
        title: 'Car, hovercraft and plane',
        summary: 'Three vehicles, each good somewhere different.',
        rows: [
            { label: 'Car', detail: 'The all-rounder. It crawls over sand and water unless you have a boost.' },
            {
                label: 'Hovercraft',
                detail: 'Made for water and sand. It has hardly any brakes and swings round too easily. Heavier racers manage it better.',
            },
            { label: 'Plane', detail: 'Flies, climbs and dives. Use R to bank sharply.' },
        ],
        notes: [
            'Taj swaps your vehicle in Central Area as often as you like. Some doors can only be reached in one particular vehicle, and each track offers the vehicles it allows.',
        ],
    },
    {
        id: 'balloons',
        title: 'Balloons',
        summary: 'Burst a coloured balloon on the track to pick up its power-up; Z sets it off.',
        rows: [
            { label: 'Red', detail: 'Missiles. One red: a single straight shot. Two in a row: a homing missile. Three: ten at once.' },
            { label: 'Green', detail: 'Traps to leave behind: one is an oil slick, two a mine, three a bubble that holds whoever drives in.' },
            { label: 'Yellow', detail: 'A shield. Nothing hurts you while it lasts, and rivals who bump you spin.' },
            { label: 'Blue', detail: 'A speed boost, stronger with each blue in a row: orange, then blue, then purple.' },
            { label: 'Rainbow', detail: 'A magnet that pulls you up to a racer in front.' },
        ],
        notes: ['Pop the same colour again before using it and it gets stronger, up to three times. Hit a different colour and you swap to that one instead.'],
    },
    {
        id: 'bananas',
        title: 'Bananas',
        summary: 'The more bananas you hold, up to ten, the faster you go.',
        notes: ['A hit from a missile or a mine knocks two loose. Picking them up also keeps them from your rivals.'],
    },
    {
        id: 'zippers',
        title: 'Zippers',
        summary: 'Pads that give you a burst of speed.',
        notes: [
            'They sit on the road, on water and in the air. Touch or fly through one to fire off.',
            'Lift off A just before you reach one for a stronger boost.',
        ],
    },
    {
        id: 'adventure',
        title: 'Golden Balloons and doors',
        summary: 'Golden Balloons open the doors, and winning races earns them.',
        notes: [
            'Doors in Central Area take you into the worlds; doors in a lobby take you onto its tracks. A number on every door tells you how many balloons it needs.',
            'Each track win puts one more balloon in your pocket. Win all four of a world’s tracks and the boss’s door opens.',
            'The boss races you twice. Win the first race and every track in that world offers a silver coin challenge: pick up eight coins and finish in front, for a second balloon on each track.',
            'With all eight of a world’s balloons in, the boss races you again. Winning that earns one of the Wizpig amulet’s four pieces and opens the world’s trophy race, where you run all four tracks back to back for points. Gold goes to the most points.',
        ],
    },
    {
        id: 'keys',
        title: "Keys and T.T.'s arenas",
        summary: 'Each world hides a key that opens T.T.’s challenge arena.',
        rows: [
            {
                label: 'Fire Mountain',
                detail: 'Carry eggs from the middle to your own nest. Hatch three before anyone else; unhatched eggs can be stolen.',
            },
            { label: 'Icicle Pyramid', detail: 'A battle in an ice maze. Hits knock bananas off everyone’s stock of eight; run dry and you’re out.' },
            { label: 'Darkwater Beach', detail: 'The pyramid’s battle again, out on the sand.' },
            { label: 'Smokey Castle', detail: 'Bring ten bananas to your chest, carrying two at a time.' },
        ],
        notes: [
            'Each arena’s prize is a piece of T.T.’s amulet, for coming out on top against three rivals.',
            'Where the keys are, away from the racing line: Ancient Lake (Dino Domain), Snowball Valley (Snowflake Mountain), Crescent Island (Sherbet Island), Boulder Canyon (Dragon Forest). Once it’s in your hands the arena is open, so you can leave that race straight away.',
        ],
    },
    {
        id: 'saving',
        title: 'Saving',
        summary: 'Room for three files, and no need to save by hand.',
        notes: [
            'The cartridge itself has room for three adventure files.',
            'The game writes to your file by itself as you play.',
            'A Controller Pak can hold copies of your files, and ghosts for Time Trial.',
        ],
    },
];
