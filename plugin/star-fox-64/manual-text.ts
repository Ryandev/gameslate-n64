/*
 * The Ref manual's text (manual.ts wires when each part of the story shows), in our own words,
 * written from a list of facts two or more of the sources the commit names agree on;
 * `gameslate-plugin overlap` finds no run of 6 or more words shared with them. Names of people,
 * craft and places only; no game text (no line of radio chatter, no briefing, no booklet sentence).
 */
import type { ReferenceRow } from '@gameslate/sdk';
import type { SaveSlotId } from './data.js';

/** A part of The Story So Far: the start, a planet cleared on the way from Corneria, and Venom ahead. */
export type Sf64StoryPlanet = Exclude<SaveSlotId, 'venom-no-medal' | 'venom'>;
export type Sf64StoryPart = 'start' | Sf64StoryPlanet | 'venom_ahead';

export interface Sf64ManualText {
    readonly title: string;
    readonly summary: string;
    readonly notes: readonly string[];
}

/** Who a person is met with: from the start, or once the save shows the team got there. */
export type Sf64Meeting = 'start' | 'katina' | 'zoness' | 'star_wolf';

/** A character: "Name, the description", a Where line and a one-line summary. */
export interface Sf64Person {
    readonly id: string;
    readonly title: string;
    readonly summary: string;
    readonly where: string;
    readonly met: Sf64Meeting;
    readonly notes?: readonly string[];
}

export interface Sf64HowTo {
    readonly id: string;
    readonly title: string;
    readonly summary?: string;
    readonly rows?: readonly ReferenceRow[];
    readonly notes?: readonly string[];
}

export const SF64_BACKSTORY: ReadonlyArray<{ readonly id: string } & Sf64ManualText> = [
    {
        id: 'team',
        title: 'Star Fox',
        summary: 'You fly as Fox McCloud, head of a four-pilot squadron for hire.',
        notes: ['Falco Lombardi, Peppy Hare and Slippy Toad fly with him; ROB 64, a robot, runs their mothership, Great Fox.'],
    },
    {
        id: 'job',
        title: 'The job',
        summary: 'Corneria’s General Pepper is paying Star Fox to beat Andross back.',
        notes: [],
    },
    {
        id: 'personal',
        title: 'Why it’s personal',
        summary: 'Fox lost his father to Andross.',
        notes: [
            'Peppy is all that is left of the old crew: James McCloud led it, and Pigma Dengar sold it out on Venom.',
            'Andross, now at war with all of Lylat, was once Corneria’s own: a maker of living weapons whom Pepper banished to Venom after he used one at home.',
        ],
    },
];

export const SF64_STORY: Readonly<Record<Sf64StoryPart, Sf64ManualText>> = {
    start: {
        title: 'The way through Lylat',
        summary: 'Each world cleared opens one or more ways on.',
        notes: ['The map between levels draws every way from Corneria to Venom: blue for the easy path, yellow and red for the harder ones.'],
    },
    corneria: {
        title: 'Corneria under attack',
        summary: 'Fox’s first mission: drive Andross’s army off the capital.',
        notes: ['The fighting runs over the city, along its coast and out to sea.'],
    },
    meteo: {
        title: 'Through Meteo',
        summary: 'Fox’s way through the asteroid belt can end in a warp to Katina, if he finds it.',
        notes: ['Andross has a huge ship breaking up rocks out there.'],
    },
    'sector-y': {
        title: 'The fleets at Sector Y',
        summary: 'Cornerian warships are losing ground to Andross’s armoured robots.',
        notes: ['Fox’s team joins the fight between the two fleets.'],
    },
    fortuna: {
        title: 'The base on Fortuna',
        summary: 'Star Wolf, mercenaries flying for Andross, show up to stop Fox.',
        notes: ['Below, in the snow, a captured Cornerian base has a bomb ticking inside.'],
    },
    katina: {
        title: 'The siege of Katina',
        summary: 'Bill Grey, Fox’s friend, and his squadron are holding an outpost against a huge saucer.',
        notes: [],
    },
    solar: {
        title: 'Across Solar',
        summary: 'Fox flies low over a planet of lava, and the heat wears at his shield.',
        notes: [],
    },
    'sector-x': {
        title: 'The wreck in Sector X',
        summary: 'Sector X hides a warp to Sector Z, and an out-of-control war machine that has already smashed its own base.',
        notes: [],
    },
    titania: {
        title: 'Down on Titania',
        summary: 'Slippy went down on this desert world after Sector X, and Fox drives in after him.',
        notes: ['It’s a tank job: the sand is crawling with hostile things.'],
    },
    macbeth: {
        title: 'Macbeth’s supply line',
        summary: 'Fox rolls in by tank beside a train hauling Andross’s arms out of the planet’s factories.',
        notes: ['The track switches can be thrown as the train goes by.'],
    },
    aquas: {
        title: 'Under the sea of Aquas',
        summary: 'In the Blue-Marine, Fox goes below the surface of a planet that is all sea, where poisoned water has bred monsters.',
        notes: [],
    },
    zoness: {
        title: 'The poisoned sea of Zoness',
        summary: 'Fox crosses a sea Andross has poisoned, watched from the water by searchlights.',
        notes: ['Katt Monroe, a friend of Falco’s, cuts in to fly alongside the team for a while.'],
    },
    'sector-z': {
        title: 'Great Fox in Sector Z',
        summary: 'Out in deep space, a wave of missiles closes in on Great Fox, and only the Arwings can stop them.',
        notes: [],
    },
    'area-6': {
        title: 'The blockade at Area 6',
        summary: 'Wave after wave of Andross’s warships stand between the team and Venom.',
        notes: ['Great Fox moves up behind the Arwings and lends its own guns.'],
    },
    bolse: {
        title: 'The guns of Bolse',
        summary: 'Venom’s guard in orbit: shoot out the core powering the satellite.',
        notes: [],
    },
    venom_ahead: {
        title: 'Venom ahead',
        summary: 'The way to Andross’s planet is open.',
        notes: ['What waits there is for the team to find out.'],
    },
};

export const SF64_PEOPLE: readonly Sf64Person[] = [
    {
        id: 'fox',
        title: 'Fox McCloud, the leader',
        summary: 'Leads the squadron, and is the one you fly as.',
        where: 'In every craft: Arwing, Landmaster and Blue-Marine.',
        met: 'start',
    },
    {
        id: 'falco',
        title: 'Falco Lombardi, the hotshot',
        summary: 'Picks fights with his own team, then out-flies all of them.',
        where: 'Fox’s wing. He finds the harder ways on.',
        met: 'start',
    },
    {
        id: 'peppy',
        title: 'Peppy Hare, the veteran',
        summary: 'Flew beside Fox’s father; now he flies beside Fox.',
        where: 'Fox’s wing, with advice over the radio.',
        met: 'start',
    },
    {
        id: 'slippy',
        title: 'Slippy Toad, the mechanic',
        summary: 'The team’s tinkerer, and the first to call for help when chased.',
        where: 'Fox’s wing. He reads a boss’s shield onto the screen.',
        met: 'start',
    },
    {
        id: 'rob',
        title: 'ROB 64, the ship’s robot',
        summary: 'Flies Great Fox and drops supplies when Fox answers its call.',
        where: 'Aboard Great Fox.',
        met: 'start',
    },
    {
        id: 'pepper',
        title: 'General Pepper, the commander',
        summary: 'Hired Star Fox for this war; years ago he sent Andross away.',
        where: 'Over the radio, from Corneria, whose forces he heads.',
        met: 'start',
    },
    {
        id: 'james',
        title: 'James McCloud, Fox’s father',
        summary: 'Founded Star Fox and never came back from Venom.',
        where: 'In the backstory.',
        met: 'start',
    },
    {
        id: 'pigma',
        title: 'Pigma Dengar, the turncoat',
        summary: 'Once flew with James; gave his teammates up to Andross.',
        where: 'In the backstory.',
        met: 'start',
    },
    {
        id: 'andross',
        title: 'Andross, the exile',
        summary: 'Banished for his weapons, now at war to bring all of Lylat under him.',
        where: 'On Venom.',
        met: 'start',
    },
    {
        id: 'bill',
        title: 'Bill Grey, the squadron leader',
        summary: 'Trained with Fox; now he flies for Corneria.',
        where: 'Katina, with its base’s fighters.',
        met: 'katina',
    },
    {
        id: 'katt',
        title: 'Katt Monroe, the free flyer',
        summary: 'Takes no one’s orders; she knows Falco from his gang days.',
        where: 'Zoness, in a fighter of her own.',
        met: 'zoness',
    },
    {
        id: 'wolf',
        title: 'Wolf O’Donnell, the rival',
        summary: 'Andross pays him; beating Fox is what he’d do for free.',
        where: 'At the head of Star Wolf, mercenaries hired by Andross.',
        met: 'star_wolf',
    },
    {
        id: 'leon',
        title: 'Leon Powalski, the chameleon',
        summary: 'Wolf’s cruellest wingman.',
        where: 'With Star Wolf.',
        met: 'star_wolf',
    },
    {
        id: 'andrew',
        title: 'Andrew Oikonny, the nephew',
        summary: 'Rides along with Star Wolf because his uncle is Andross.',
        where: 'With Star Wolf.',
        met: 'star_wolf',
        notes: ['Pigma flies with Star Wolf now too.'],
    },
];

export const SF64_HOW_TO_PLAY: readonly Sf64HowTo[] = [
    {
        id: 'controls',
        title: 'The controller',
        summary: 'Each button the Arwing uses.',
        rows: [
            { label: 'Control Stick', detail: 'Steer like a plane: pull back to climb, push forward to dive.', buttons: ['stick'], short: 'Steer' },
            { label: 'A Button', detail: 'Shoots the laser.', buttons: ['A'], short: 'Shoot the laser' },
            { label: 'A Button, held', detail: 'Builds a charged shot, which homes in if the sights pass over an enemy first (lock on).', buttons: ['A'], when: ['held'], short: 'Charged shot' },
            { label: 'B Button', detail: 'Launch a Smart Bomb. A locked-on bomb homes in.', buttons: ['B'], short: 'Launch a Smart Bomb' },
            { label: 'B Button, again', detail: 'Set the bomb off early.', buttons: ['B'], short: 'Set the bomb off early' },
            { label: 'Z Button / R Button, held', detail: 'Tilt the Arwing on its side toward it, for narrow gaps.', buttons: ['Z', 'R'], when: ['held'], short: 'Tilt on its side' },
            { label: 'Z Button / R Button, twice', detail: 'Tap one twice to barrel roll and knock shots away.', buttons: ['Z', 'R'], when: ['tapped twice'], short: 'Barrel roll' },
            { label: 'C Button left', detail: 'Boost, while the gauge at the top right has charge.', buttons: ['cleft'], short: 'Boost' },
            { label: 'C Button down', detail: 'Brake, from the same gauge.', buttons: ['cdown'], short: 'Brake' },
            { label: 'C Button up', detail: 'Switch the camera, behind the Arwing or in the cockpit.', buttons: ['cup'], short: 'Switch the camera' },
            { label: 'C Button right', detail: 'Answer ROB when its call sign flashes.', buttons: ['cright'], short: 'Answer ROB' },
            { label: 'START', detail: 'Pause, and see how the team is holding up.', buttons: ['start'], short: 'Pause' },
        ],
    },
    {
        id: 'moves',
        title: 'Loops and turns',
        summary: 'Two ways to shake off someone on your tail.',
        rows: [
            { label: 'Somersault', detail: 'Stick back plus boost (C left): a full loop that ends on the chaser’s tail.', buttons: ['cleft'], with: ['stick'] },
            { label: 'U-turn', detail: 'Stick back plus brake (C down): a half loop that points the Arwing the other way. All-Range Mode only.', buttons: ['cdown'], with: ['stick'] },
        ],
    },
    {
        id: 'modes',
        title: 'Corridor and All-Range',
        summary: 'Two kinds of level, and some have both.',
        notes: [
            'Corridor: a fixed track forward. Steer around the screen; there’s no turning back.',
            'All-Range: an open arena with no track. Fly off its edge and the Arwing swings back in.',
        ],
    },
    {
        id: 'vehicles',
        title: 'The three craft',
        rows: [
            { label: 'Arwing', detail: 'The team’s fighter, for every level in the air or in space.' },
            { label: 'Landmaster', detail: 'A tank for Titania and Macbeth. Hold Z and R together to hover on its jets. Its roll dodges but doesn’t knock shots away.', buttons: ['Z'], with: ['R'], short: 'Hover, in the Landmaster' },
            { label: 'Blue-Marine', detail: 'A submarine for Aquas. Its torpedoes never run out and light the water ahead; its laser can’t be charged.' },
        ],
    },
    {
        id: 'items',
        title: 'Rings and pick-ups',
        summary: 'Shot-down enemies and hidden spots drop these.',
        rows: [
            { label: 'Silver ring', detail: 'A little shield back.' },
            { label: 'Silver star', detail: 'More shield back.' },
            { label: 'Gold ring', detail: 'Shield back. Every third lifts the shield’s limit for the rest of that level, and three more make an extra Arwing. Rings left over carry into the next level.' },
            { label: 'Checkpoint', detail: 'A ring partway through: shield back, and the place to restart if the Arwing is lost.' },
            { label: 'Laser upgrade', detail: 'Steps the laser up a grade, twin then hyper, kept into the next level unless a wing breaks or the Arwing is lost.' },
            { label: 'Wing repair', detail: 'Mends a broken wing.' },
            { label: 'Bomb', detail: 'One more Smart Bomb. Nine is the most the Arwing can carry.' },
            { label: '1-Up', detail: 'One more Arwing.' },
        ],
        notes: ['ROB’s supply drops come in a container that has to be shot open.'],
    },
    {
        id: 'wingmen',
        title: 'Your wingmen',
        summary: 'Keep Falco, Peppy and Slippy flying: each one helps in a way of their own.',
        notes: [
            'When one calls for help, shoot down whoever is on their tail. A wingman shot up too badly heads back to Great Fox and usually sits out the next level while it’s mended.',
            'Each one lost costs something: Peppy’s tips, Falco’s shortcuts to the hard routes, Slippy’s read-out of a boss’s shield.',
            'A medal needs all three still flying at the end of the level, as well as its hits (the Medals section).',
        ],
    },
    {
        id: 'routes',
        title: 'Routes to Venom',
        summary: 'Every run starts at Corneria and ends at Venom; the worlds in between change.',
        notes: [
            'Most levels hide a task (a set of arches, a time limit, a target count) that sends the team the harder way on. The Routes section lists where each world leads.',
            'From the map, Retry Course replays the level just flown at the cost of a life; Change Course switches to another path where there is one.',
        ],
    },
    {
        id: 'saving',
        title: 'Saving',
        summary: 'Nothing to do: the planets ever cleared, the medals won and the best ten scores stay on the Game Pak by themselves.',
        notes: [
            'A run in progress isn’t kept: every new game begins at Corneria.',
            'Medals across the worlds open Expert, a harder way through the same game (the Medals section says which).',
        ],
    },
    {
        id: 'other_modes',
        title: 'Training and Vs.',
        rows: [
            { label: 'Training', detail: 'A practice run to learn the Arwing, a step at a time.' },
            { label: 'Vs.', detail: 'Two to four players on a split screen, in three modes: Battle Royal (last one flying), Point Match (first to down a set number of rivals) and Time Trial.' },
        ],
    },
];
