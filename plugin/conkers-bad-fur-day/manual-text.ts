/*
 * The Ref manual's text (manual.ts wires when each entry shows), in our own words, written from a
 * list of facts two or more of the sources the commit names agree on; `gameslate-plugin overlap`
 * finds no run of 6 or more words shared with them. Names of people and places only; no game text
 * (no line of dialogue, no sign, no booklet sentence). The game is for adults: this says what
 * happens, plainly.
 */
import type { ReferenceRow } from '@gameslate/sdk';
import type { ChapterSlug } from './chapters.js';

export interface ConkerManualText {
    readonly title: string;
    readonly summary: string;
    readonly notes: readonly string[];
}

/** A character: a Where line and a one-line summary; `metIn` the chapter they first turn up in. */
export interface ConkerPerson {
    readonly id: string;
    readonly title: string;
    readonly metIn: 'start' | ChapterSlug;
    readonly summary: string;
    readonly where: string;
    readonly notes?: readonly string[];
}

export interface ConkerHowTo {
    readonly id: string;
    readonly title: string;
    readonly summary?: string;
    readonly rows?: readonly ReferenceRow[];
    readonly notes?: readonly string[];
}

export const CONKER_BACKSTORY: ReadonlyArray<{ readonly id: string } & ConkerManualText> = [
    {
        id: 'night_before',
        title: 'The night before',
        summary: 'Conker drank far too much at his local, and left for home much too late.',
        notes: [
            'Berri, his girlfriend, was expecting him back.',
            'A war is on as well: the Tediz have invaded the grey squirrels’ country, and Conker’s drinking friends have been called up.',
        ],
    },
    {
        id: 'lost',
        title: 'Where he wakes up',
        summary: 'Morning finds him in the Panther King’s land, a long way from home.',
        notes: ['Getting back is the whole plan. It doesn’t stay that simple.'],
    },
    {
        id: 'legends',
        title: 'Old stories',
        summary: 'Squirrel legend says the Panther King won his throne long ago by betraying the Kulas of Conk.',
        notes: [],
    },
];

export const CONKER_STORY: Readonly<Record<ChapterSlug, ConkerManualText>> = {
    training: {
        title: 'Waking up lost',
        summary: 'Conker has to find his feet before he can find his way home.',
        notes: [
            'Birdy the scarecrow, drunk as ever, shows him how a B pad works, and one of them cures his hangover.',
            'Then comes a climb up the cliffs, where jumping comes back to him, with his frying pan as his only weapon.',
        ],
    },
    windy: {
        title: 'Favours for strangers',
        summary: 'The road home runs through a valley of paths, and everyone on them wants a job done first.',
        notes: [
            'A queen bee’s hive has been carried off by wasps, and she wants it back.',
            'Birdy turns up again, selling a lesson in the slingshot, and a row of dung beetles stands between Conker and a door.',
        ],
    },
    barn: {
        title: 'Trouble on the farm',
        summary: 'Past that door is a barn that won’t let Conker in.',
        notes: [
            'Outside, a mouse is after cheese, and feeding him is the way up onto the roof.',
            'Inside, a pitchfork with a temper and a floor of bouncing haystacks wait.',
            'In the field, a king bee his queen has thrown out has his eye on a shy sunflower.',
        ],
    },
    'bats-tower': {
        title: 'The catfish’s money',
        summary: 'Draining the lake has opened the tower beside it, where some catfish want their savings back.',
        notes: [
            'Getting the lake drained took Conker back to the windmill: a beetle in the poo cabin trades a dung ball for help with the cows, and that ball, rolled onto the lake’s guard, set it off.',
            'A pill there gave him the nerve to swim underwater at last.',
            'The catfish’s money is locked in a safe with the Bullfish chained beside it, and they offer Conker a cut if he deals with him. In the tower, the cogs that work the chain are three short.',
        ],
    },
    sewer: {
        title: 'Into Poo Mountain',
        summary: 'More dung balls break open the mountain’s door, and something below it sings.',
        notes: [
            'Conker left the tower with the safe’s whole contents, and no catfish left to share them with: the Bullfish got loose.',
            'Something living in the sewage has been eating the beetles, and it seems to want feeding.',
        ],
    },
    'uga-buga': {
        title: 'Down the drain',
        summary: 'Flushing the sewer has opened pipes that carry Conker down to a land of cavemen.',
        notes: [
            'On the way, two weasels want $1,000 before they let anyone past.',
            'To get anywhere among the cavemen, the Ugas, Conker needs some of them on his side, and their club, the Rock Solid, has a doorman who turns him away.',
        ],
    },
    spooky: {
        title: 'Night falls',
        summary: 'A barrel’s ride down the hill, bought for $2,110, takes Conker underground to a graveyard.',
        notes: [
            'Among the cavemen, Conker found Berri and met the weasels’ boss, who sent him to drop a bomb on the Ugas, and riding a raptor got him past their champion.',
            'Back at the hill, the queen bee lost her hive a second time, and this time Conker named a bigger price.',
            'Here the dead are walking. Gregg lends him a shotgun: only a shot to the head puts them down. A house stands past the graves.',
        ],
    },
    war: {
        title: 'Called up',
        summary: 'Back on the hill, the war the grey squirrels talked of has arrived, and Conker is in uniform.',
        notes: [
            'Count Batula, a vampire of his own family, bit him in the house and made a bat of him for a while, and Mr. Barrel rolled him out again.',
            'A shot-down plane blocks the harbour, and past it a landing craft carries the squirrels onto a beach under fire.',
            'Private Rodent, in armour no bullet goes through, is a prisoner of the Tediz.',
        ],
    },
    heist: {
        title: 'One last job',
        summary: 'With the fighting over and the windmill in pieces, the weasels’ boss has a bank to rob.',
        notes: [
            'Conker got off the beach alive, after bringing down the giant machine the Tediz had built.',
            'Rodent is waiting by the wreck of the windmill, and the way to the Feral Reserve runs under it.',
            'Berri is on the job too, the pair of them in matching outfits.',
        ],
    },
};

export const CONKER_PEOPLE: readonly ConkerPerson[] = [
    { id: 'conker', title: 'Conker', metIn: 'start', summary: 'A red squirrel, fond of a drink and fonder of cash.', where: 'Every chapter' },
    { id: 'berri', title: 'Berri', metIn: 'start', summary: 'His girlfriend, who expects him home tonight.', where: 'Home' },
    {
        id: 'birdy',
        title: 'Birdy',
        metIn: 'start',
        summary: 'A scarecrow who teaches Conker how things work here.',
        where: 'The fields, and wherever a lesson is due',
    },
    { id: 'panther_king', title: 'The Panther King', metIn: 'start', summary: 'Ruler of this land, and the tyrant of the old tales.', where: 'On his throne' },
    { id: 'tediz', title: 'The Tediz', metIn: 'start', summary: 'Teddy bears at war with the grey squirrels.', where: 'The grey squirrels’ country' },
    { id: 'queen_bee', title: 'The queen bee', metIn: 'windy', summary: 'Wasps keep stealing her hive, and she pays to have it back.', where: 'The windmill’s valley' },
    {
        id: 'gregg',
        title: 'Gregg, the Grim Reaper',
        metIn: 'windy',
        summary: 'Death himself: short, bony and strict about lives.',
        where: 'Wherever Conker dies',
        notes: ['By his rules, every squirrel tail Conker finds is one more life.'],
    },
    { id: 'marvin', title: 'Marvin', metIn: 'barn', summary: 'A mouse with a taste for cheese.', where: 'Outside the barn' },
    { id: 'franky', title: 'Franky, the pitchfork', metIn: 'barn', summary: 'Wants Conker out of the barn.', where: 'Inside the barn' },
    { id: 'king_bee', title: 'The king bee', metIn: 'barn', summary: 'Shut out of his own hive, with eyes for a sunflower.', where: 'The barn’s field' },
    { id: 'catfish', title: 'The catfish ladies', metIn: 'bats-tower', summary: 'A club of rich fish who can’t reach their own savings.', where: 'The lake by the tower' },
    { id: 'bullfish', title: 'The Bullfish', metIn: 'bats-tower', summary: 'A huge fish on a chain, guarding a safe.', where: 'The lake by the tower' },
    { id: 'poo', title: 'The Great Mighty Poo', metIn: 'sewer', summary: 'A heap living in the sewage who sings opera.', where: 'Inside Poo Mountain' },
    { id: 'ugas', title: 'The Ugas', metIn: 'uga-buga', summary: 'The cavemen of the valley below the sewer.', where: 'Below Poo Mountain' },
    { id: 'fangy', title: 'Fangy, the raptor', metIn: 'uga-buga', summary: 'A young dinosaur strong enough to carry Conker.', where: 'The cavemen’s valley' },
    { id: 'buga', title: 'Buga the Knut', metIn: 'uga-buga', summary: 'The biggest of the cavemen, and their champion.', where: 'The arena' },
    { id: 'weaso', title: 'Don Weaso', metIn: 'uga-buga', summary: 'Boss of the weasels’ mob, in dark glasses.', where: 'A private room at the Rock Solid' },
    { id: 'batula', title: 'Count Batula', metIn: 'spooky', summary: 'A vampire, and a relative of Conker’s.', where: 'The house past the graveyard' },
    { id: 'barrel', title: 'Mr. Barrel', metIn: 'spooky', summary: 'Gives rides downhill, for a steep price.', where: 'The top of the hill' },
    { id: 'rodent', title: 'Private Rodent', metIn: 'war', summary: 'A squirrel soldier whose armour stops bullets.', where: 'The war' },
];

export const CONKER_HOW_TO_PLAY: readonly ConkerHowTo[] = [
    {
        id: 'controls',
        title: 'The controller',
        summary: 'What each button does on foot; rides and guns change some of them.',
        rows: [
            { label: 'Control Stick', detail: 'Move Conker.', buttons: ['stick'], short: 'Move' },
            { label: 'A Button', detail: 'Jump.', buttons: ['A'], short: 'Jump' },
            { label: 'A Button, again in mid-air', detail: 'Keep it held, and his tail spins like a rotor so he floats down slowly; it gives out after a short while.', buttons: ['A'], when: ['held', 'in the air'], short: 'Float down' },
            { label: 'Z Button', detail: 'Crouch.', buttons: ['Z'], short: 'Crouch' },
            { label: 'A Button, from a crouch', detail: 'Jump higher.', buttons: ['A'], when: ['crouching'], short: 'Jump higher' },
            { label: 'B Button', detail: 'Swing the frying pan.', buttons: ['B'], short: 'Swing the frying pan' },
            { label: 'B Button, on a B pad', detail: 'Do whatever the pad offers.', buttons: ['B'], when: ['at the right spot'], short: 'Use a B pad' },
            { label: 'R Button', detail: 'Aim, once he has a gun out.', buttons: ['R'], when: ['holding something'], short: 'Aim a gun' },
            { label: 'START', detail: 'Pause.', buttons: ['start'], short: 'Pause' },
            { label: 'On a rope, chain or ladder', detail: 'Jump on, then push the stick up or down.', buttons: ['stick'], when: ['at the right spot'], short: 'Climb' },
            { label: 'Off a rope, chain or ladder', detail: 'A lets go.', buttons: ['A'], when: ['at the right spot'], short: 'Let go of a rope or ladder' },
            { label: 'B Button, in water', detail: 'Dive, later on; at first he only paddles about on top.', buttons: ['B'], when: ['in water'], short: 'Dive, later on' },
            { label: 'B Button, held underwater', detail: 'Swim along.', buttons: ['B'], when: ['held', 'in water'], short: 'Swim underwater' },
        ],
    },
    {
        id: 'pads',
        title: 'B pads',
        summary: 'When a lightbulb shows over Conker’s head, press B.',
        notes: ['It shows on the pads marked with a B, and in a few spots with none, mid-jump included. What he does then depends on the place.'],
    },
    {
        id: 'health',
        title: 'Chocolate and tails',
        summary: 'Chocolate is health; squirrel tails are lives.',
        notes: [
            'Hits take away chocolate, and pieces lying about put it back. A short drop costs some too; a long fall costs a life outright.',
            'Squirrel tails hang from hooks, and every tail picked up is a life in hand.',
        ],
    },
    {
        id: 'cash',
        title: 'Cash',
        summary: 'Money is found lying about or paid as a reward.',
        notes: ['Some characters won’t let Conker past until he pays, and one fee late on is $2,110, so pick up every wad you see.'],
    },
    {
        id: 'saving',
        title: 'Saving and Chapters',
        summary: 'The game starts in a pub, the Cock and Plucker, which holds the menus.',
        notes: [
            'Pick a save slot by walking through one of its three doors. Play is saved automatically.',
            'Its Chapters menu replays any part already reached, and nothing done there changes the save. GameSlate follows only a game played from a save slot.',
        ],
    },
];
