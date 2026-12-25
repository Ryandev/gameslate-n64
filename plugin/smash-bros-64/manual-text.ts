/*
 * The Ref manual's text (manual.ts wires when each fighter shows), in our own words, written from
 * a list of facts two or more of the sources the commit names agree on; `gameslate-plugin
 * overlap` finds no run of 6 or more words shared with them. Names of fighters, moves, items,
 * modes and series only; no game text (no fighter profile).
 */
import type { ReferenceRow } from '@gameslate/sdk';
import type { FIGHTER_SLUGS } from './data.js';

export type SsbFighterSlug = (typeof FIGHTER_SLUGS)[number];

export interface SsbManualText {
    readonly title: string;
    readonly summary: string;
    readonly notes: readonly string[];
}

export interface SsbRow {
    readonly label: string;
    readonly detail: string;
}

/** A fighter: "Name, the description", a line on where they come from and how they fight, and their three special moves. */
export interface SsbFighterText {
    readonly title: string;
    readonly summary: string;
    readonly specials: readonly [SsbRow, SsbRow, SsbRow];
    readonly notes: readonly string[];
}

export interface SsbHowTo {
    readonly id: string;
    readonly title: string;
    readonly summary: string;
    readonly rows?: readonly ReferenceRow[];
    readonly notes?: readonly string[];
}

const specials = (b: string, up: string, down: string): readonly [SsbRow, SsbRow, SsbRow] => [
    { label: 'B', detail: b },
    { label: 'Up + B', detail: up },
    { label: 'Down + B', detail: down },
];

export const SSB_BACKSTORY: ReadonlyArray<{ readonly id: string } & SsbManualText> = [
    {
        id: 'toys',
        title: 'Toys on a desk',
        summary: 'The opening is set on a desk, among books, pencils and a lamp. A giant hand puts a toy figure down, and the toys spring to life.',
        notes: ['Every fight after that is the toys at play, on stages drawn from their own games.'],
    },
];

export const SSB_FIGHTERS: Readonly<Record<SsbFighterSlug, SsbFighterText>> = {
    mario: {
        title: 'Mario, the all-rounder',
        summary: 'From the Super Mario games. Even across the board: no stat stands out either way.',
        specials: specials('Fire Ball: a ranged shot.', 'Super Jump Punch: recovery, straight up.', 'Mario Tornado: a close-range spin.'),
        notes: [],
    },
    fox: {
        title: 'Fox, the quick pilot',
        summary: 'From Star Fox. Quick on the ground.',
        specials: specials('Blaster: rapid fire, from range.', 'Fire Fox: recovery, in flames.', 'Reflector: a counter to shots.'),
        notes: [],
    },
    'donkey-kong': {
        title: 'Donkey Kong, the heavyweight',
        summary: 'From the Donkey Kong games. Heaviest of the twelve; big, long-armed and slow.',
        specials: specials('Giant Punch: a charged finisher.', 'Spinning Kong: recovery, more across than up.', 'Hand Slap: a slam into the floor.'),
        notes: [],
    },
    samus: {
        title: 'Samus, the armoured gunner',
        summary: 'From Metroid. Power suit on; strongest when the fight is at range.',
        specials: specials('Charge Shot: charged, and a part-charge is kept for later.', 'Screw Attack: recovery that hits many times.', 'Bomb: a small blast.'),
        notes: [],
    },
    link: {
        title: 'Link, the swordsman',
        summary: 'From The Legend of Zelda. Sword, boomerang and bombs: one for keeping his distance.',
        specials: specials('Boomerang: ranged, and returns.', 'Spin Attack: recovery, sword out.', 'Bomb: an item to throw.'),
        notes: [],
    },
    yoshi: {
        title: 'Yoshi, the egg thrower',
        summary: 'From the Yoshi games. Eggs, both for catching and for throwing.',
        specials: specials('Egg Lay: catches a foe in an egg.', 'Egg Throw: a lobbed shot.', 'A stomp: straight down from the air.'),
        notes: [],
    },
    kirby: {
        title: 'Kirby, the copycat',
        summary: 'From the Kirby games. Small and light, with a string of mid-air jumps.',
        specials: specials('Swallow: copies a foe’s B move.', 'Final Cutter: recovery with a blade.', 'Stone: a heavy landing.'),
        notes: [],
    },
    pikachu: {
        title: 'Pikachu, the electric Pokémon',
        summary: 'From Pokémon. Small, fast and light.',
        specials: specials('Thunder Jolt: ranged, along the floor.', 'Quick Attack: recovery, a steerable zip.', 'Thunder: a strike from overhead.'),
        notes: [],
    },
    luigi: {
        title: 'Luigi, the high jumper',
        summary: 'From the Super Mario games. A higher jump than Mario’s, and much the same special moves.',
        specials: specials('Fire Ball: a ranged shot, flying level.', 'Super Jump Punch: recovery, straight up.', 'A spin: close range.'),
        notes: [],
    },
    'captain-falcon': {
        title: 'Captain Falcon, the racer',
        summary: 'A pilot from the F-Zero races. Power and speed together, and fire in his blows.',
        specials: specials('Falcon Punch: a finisher with a long wind-up.', 'Falcon Dive: recovery.', 'Falcon Kick: a dash of fire.'),
        notes: [],
    },
    jigglypuff: {
        title: 'Jigglypuff, the floating Pokémon',
        summary: 'From Pokémon. Light enough to fly off early, floaty enough to stay up with jump after jump.',
        specials: specials('Pound: a slap, and help getting back.', 'Sing: a lullaby for whoever is close.', 'Rest: a nap that leaves it open.'),
        notes: [],
    },
    ness: {
        title: 'Ness, the psychic boy',
        summary: 'From EarthBound. PSI powers; his smash attacks swing a bat and a yo-yo.',
        specials: specials('PK Fire: ranged, with a burst of flame.', 'PK Thunder: recovery, by aiming the bolt back at Ness.', 'PSI Magnet: for energy shots.'),
        notes: ['His recovery takes practice.'],
    },
};

export const SSB_HOW_TO_PLAY: readonly SsbHowTo[] = [
    {
        id: 'controls',
        title: 'The controller',
        summary: 'The same buttons do the same things for every fighter.',
        rows: [
            { label: 'Control Stick', detail: 'Tilt to walk, flick to dash.', buttons: ['stick'], short: 'Walk or dash' },
            { label: 'Control Stick, flicked up', detail: 'Jump.', buttons: ['stick'], short: 'Jump' },
            { label: 'Control Stick, flicked down', detail: 'Crouch, or drop through a thin platform.', buttons: ['stick'], short: 'Crouch or drop through' },
            { label: 'A', detail: 'Attack. Hold a direction for a different attack.', buttons: ['A'], short: 'Attack' },
            { label: 'B', detail: 'Special move: alone, with up, or with down. Each fighter has three.', buttons: ['B'], short: 'Special move' },
            { label: 'C buttons', detail: 'Jump, from the ground or once more in mid-air: all four do it.', buttons: ['C'], short: 'Jump' },
            { label: 'Z', detail: 'Shield. With a flick left or right, roll; with A, grab.', buttons: ['Z'], short: 'Shield' },
            { label: 'R', detail: 'Grab a foe in front.', buttons: ['R'], short: 'Grab' },
            { label: 'R, holding an item', detail: 'Let go of it.', buttons: ['R'], when: ['holding something'], short: 'Let go of an item' },
            { label: 'L', detail: 'Taunt.', buttons: ['L'], short: 'Taunt' },
            { label: 'Start', detail: 'Pause.', buttons: ['start'], short: 'Pause' },
        ],
    },
    {
        id: 'damage',
        title: 'Damage and knock-offs',
        summary: 'Win by knocking everyone else off the screen.',
        rows: [
            { label: 'Percent', detail: 'One per fighter, along the foot of the screen; every hit raises it.' },
            { label: 'Knockback', detail: 'The bigger the percent, the further a hit throws you.' },
            { label: 'Knocked off', detail: 'Thrown past any edge of the screen.' },
            { label: 'Getting back', detail: 'Mid-air jump, then up + B, then catch the ledge.', buttons: ['B'], when: ['in the air', 'with a direction'], short: 'Get back to the stage' },
        ],
    },
    {
        id: 'attacks',
        title: 'Attacks',
        summary: 'A with the stick held one way is a different hit from A with it flicked.',
        rows: [
            { label: 'Tilt + A', detail: 'A quick hit in that direction.', buttons: ['A'], when: ['with a direction'], short: 'Tilt attack' },
            { label: 'Flick the stick + A, together', detail: 'A smash attack: much stronger, sideways, up or down.', buttons: ['A'], when: ['with a direction'], short: 'Smash attack, stick flicked' },
            { label: 'A in the air', detail: 'An aerial attack, set by the direction held.', buttons: ['A'], when: ['in the air'], short: 'Aerial attack' },
        ],
    },
    {
        id: 'defence',
        title: 'Shield and rolls',
        summary: 'Z for cover, and a way out of a crowd.',
        rows: [
            { label: 'Stunned', detail: 'What a popped shield costs: seconds unable to act, fewer the more damage you carry.' },
            { label: 'Shield', detail: 'Z, held. Each hit taken wears it down.' },
            { label: 'Roll', detail: 'Hold Z and flick the stick sideways.', buttons: ['stick'], with: ['Z'] },
            { label: 'Getting up', detail: 'Z just as you land after being thrown.', buttons: ['Z'], when: ['in the air'], short: 'Get up as you land' },
        ],
    },
    {
        id: 'grabs',
        title: 'Grabs and throws',
        summary: 'Up close, a grab gets you a throw.',
        rows: [
            { label: 'R near a foe', detail: 'Grab.' },
            { label: 'A, shield up', detail: 'Grab, with Z held.', buttons: ['A'], with: ['Z'], short: 'Grab from a shield' },
            { label: 'Stick, foe held', detail: 'Throw, forward or back.', buttons: ['stick'], when: ['holding something'], short: 'Throw a foe' },
        ],
    },
    {
        id: 'items',
        title: 'Items',
        summary: 'Items fall onto the stage all fight long.',
        rows: [
            { label: 'Z + A and a flick', detail: 'Throw what you hold.', buttons: ['A'], with: ['Z'], when: ['holding something', 'with a direction'], short: 'Throw an item' },
            { label: 'A, by an item', detail: 'Pick it up.', buttons: ['A'], when: ['at the right spot'], short: 'Pick up an item' },
            { label: 'A, holding an item', detail: 'Use it.', buttons: ['A'], when: ['holding something'], short: 'Use an item' },
            { label: 'Z + A', detail: 'Put it down, as R does.', buttons: ['A'], with: ['Z'], when: ['holding something'], short: 'Put an item down' },
            { label: 'Carriers', detail: 'Crates, barrels, capsules and Chansey’s eggs hold more items: break or throw them open.' },
            { label: 'Poké Ball', detail: 'Throw it to let a Pokémon out; it never hurts the thrower.' },
            { label: 'Healing', detail: 'A Heart Container clears all your damage; a Maxim Tomato, up to 100% of it.' },
            { label: 'Starman', detail: 'Nothing can hurt you for a short while.' },
            { label: 'Hammer', detail: 'Swings by itself while you move.' },
        ],
    },
    {
        id: 'rules',
        title: 'Stock and time',
        summary: 'A match is played for stock or for time, everyone for themselves or in teams.',
        rows: [
            { label: 'Stock', detail: 'Winner: the last fighter with a life left. A KO tally means nothing here.' },
            { label: 'Time', detail: 'Plus one for each KO, minus one for each fall; falls of your own count against you too.' },
            { label: 'Teams', detail: 'In team stock, Start takes a spare life off a teammate. Three colours: red, green, blue.', buttons: ['start'], short: 'Take a teammate’s spare life' },
            { label: 'Sudden Death', detail: '300%, one life each: how a tie is settled.' },
        ],
    },
    {
        id: 'one_player',
        title: 'The 1P Game',
        summary: 'A set ladder of fights, the same every time, with two bonus stages on the way and a boss at the top.',
        rows: [
            { label: 'Before you start', detail: '1 to 5 lives; Very Easy up to Very Hard.' },
            { label: 'Continue', detail: 'Restarts the stage you lost on, for half your score.' },
            { label: 'Challengers', detail: 'Three ways to finish bring out a hidden fighter, and a fourth waits in Bonus Practice. Beat one and they join; Missions lists the ways.' },
        ],
    },
    {
        id: 'practice',
        title: 'Bonus Practice and Training',
        summary: 'From the 1P menu, play either bonus stage alone: each fighter has their own layout of each.',
        rows: [
            { label: 'Break the Targets', detail: 'Smash all ten targets, against the clock.' },
            { label: 'Board the Platforms', detail: 'Land on all ten platforms, against the clock.' },
            { label: 'Training', detail: 'Slow motion as slow as a quarter, items on demand, a foe that stands or fights: any fighter, any stage.' },
        ],
    },
    {
        id: 'vs',
        title: 'VS Mode',
        summary: 'Fights for up to four, with your own rules.',
        rows: [
            { label: 'Players', detail: 'Any seat can be the computer, at a level of its own.' },
            { label: 'Options', detail: 'Knockback strength, team hits on or off, and handicaps.' },
        ],
    },
    {
        id: 'saving',
        title: 'Saving',
        summary: 'Kept on the cartridge without asking: VS records, bonus times, high scores and every unlock.',
        notes: ['Options → Backup Clear wipes any of it.'],
    },
];
