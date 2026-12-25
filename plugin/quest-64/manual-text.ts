/*
 * The Ref manual's text (manual.ts wires when each entry shows), in our own words, written from a
 * list of facts two or more of the sources the commit names agree on; `gameslate-plugin overlap`
 * finds no run of 6 or more words shared with them. Names of people, places and items only; no
 * game text (no line of dialogue, no booklet sentence).
 */
import type { ReferenceRow } from '@gameslate/sdk';

/** A part of the story: the start, or the road to a boss (manual.ts PART_BOSS), then what follows the castle. */
export type Q64StoryPart = 'start' | 'connor' | 'windward' | 'lake' | 'tunnel' | 'boil-hole' | 'castle' | 'throne' | 'beyond';

export interface Q64ManualText {
    readonly title: string;
    readonly summary: string;
    readonly notes: readonly string[];
}

/** A person: a Where line and a one-line summary; `met` the part they first turn up in. */
export interface Q64Person {
    readonly id: string;
    readonly title: string;
    readonly met: Q64StoryPart;
    readonly summary: string;
    readonly where: string;
    readonly notes?: readonly string[];
}

export interface Q64HowTo {
    readonly id: string;
    readonly title: string;
    readonly summary?: string;
    readonly rows?: readonly ReferenceRow[];
    readonly notes?: readonly string[];
}

export const Q64_BACKSTORY: ReadonlyArray<{ readonly id: string } & Q64ManualText> = [
    {
        id: 'search',
        title: 'Why Brian leaves home',
        summary: 'Who leaves: Brian, an apprentice of Melrode Monastery. Whom he seeks: his father.',
        notes: ['Lord Bartholomy is a Spirit Tamer, away after the Eletale Book.'],
    },
    {
        id: 'book',
        title: 'The Eletale Book',
        summary: 'The monastery’s great book of nature magic, now stolen.',
        notes: ['Animals across Celtland have turned savage since it went.'],
    },
    {
        id: 'celtland',
        title: 'Spirit Tamers and Celtland',
        summary: 'Brian’s home island, split between Kennishire, Carmagh and Highland.',
        notes: ['Spirit Tamers like Bartholomy work their magic through Earth, Fire, Water and Wind.'],
    },
];

export const Q64_STORY: Readonly<Record<Q64StoryPart, Q64ManualText>> = {
    start: {
        title: 'Leaving the monastery',
        summary: 'Brian’s road: Melrode, by the monastery, then Dondoran.',
        notes: ['Shannon, a fellow traveller, is at the Melrode inn.'],
    },
    connor: {
        title: 'An orb to get back',
        summary: 'Dondoran’s potters need Connor Forest safe again.',
        notes: [
            'Missing from Dondoran Castle: King Scottfort’s Earth Orb, with a reward from Princess Flora for its return.',
            'Holding it: Solvaring, in Connor Fortress. Locked till then: the gates to Dondoran Flats.',
        ],
    },
    windward: {
        title: 'A village without wind',
        summary: 'The Earth Orb is back in Dondoran, and the gates are open.',
        notes: [
            'Brian’s road: the ferry to Larapool, then Cull Hazard, then Normoon, a windmill village where the wind has died.',
            'Wanted by Micah: the Wind Jade, in Windward Forest. Holding it: Zelse, a vagabond lately in Normoon.',
        ],
    },
    lake: {
        title: 'A jewel under the loch',
        summary: 'The Wind Jade is won, and the windmills turn again.',
        notes: [
            'Brian’s road: the Crystal Well, the Blue Cave, and Crystal Valley, where Epona the seer lives; then Loch Kilderey on Kiliac’s ship, and the Isle of Skye.',
            'Missing from Colleen’s house on Skye: the Water Jewel. Holding it: Nepty, on the bed of Loch Kilderey.',
        ],
    },
    tunnel: {
        title: 'The trail of a ruby',
        summary: 'With the Water Jewel won, Brian holds three of the four stones.',
        notes: [
            'In Limelin, Queen Deanna asks for Fargo to be dealt with: a convict holding the Fire Ruby in a mine near the city.',
            'Waiting in Baragoon Tunnel, on the way: the sorceress Shilf.',
        ],
    },
    'boil-hole': {
        title: 'Out into the Dindom Dries',
        summary: 'Shilf is beaten in Baragoon Tunnel.',
        notes: [
            'Shilf’s master: Mammon, not yet met.',
            'Brian’s road: the Dindom Dries desert, Greenoch (burned by King Beigis of Highland), and Boil Hole, where Fargo keeps the Fire Ruby.',
        ],
    },
    castle: {
        title: 'At the walls of Brannoch',
        summary: 'With the Fire Ruby won, all four stones are Brian’s.',
        notes: [
            'Brian’s road: Baragoon Moor, the town of Brannoch, and Brannoch Castle, the seat of Beigis.',
            'Guarding the castle: the Rose Knights, and Guilty, the henchman of Beigis who made them.',
        ],
    },
    throne: {
        title: 'Into the throne room',
        summary: 'Waiting in the throne room: Shannon, holding Bartholomy.',
        notes: ['Fought there: Beigis.'],
    },
    beyond: {
        title: 'The book changes hands',
        summary: 'After Beigis, Shannon gives the Eletale Book to Brian.',
        notes: ['Next, for Brian: Mammon.'],
    },
};

export const Q64_PEOPLE: readonly Q64Person[] = [
    { id: 'brian', title: 'Brian, the apprentice', met: 'start', summary: 'Sets out after a lost parent and a stolen book.', where: 'With you all the way, starting at Melrode Monastery.' },
    {
        id: 'bartholomy',
        title: 'Lord Bartholomy, the missing father',
        met: 'start',
        summary: 'A Spirit Tamer who went after the Eletale Book.',
        where: 'Away from the monastery.',
    },
    { id: 'abbott', title: 'Grand Abbott, the head of Melrode Monastery', met: 'start', summary: 'Brian’s superior among the monks.', where: 'At the monastery.' },
    { id: 'shannon', title: 'Shannon, the traveller', met: 'start', summary: 'Stops at inns along the road and has a hint or two.', where: 'First at the Melrode inn.' },
    { id: 'scottfort', title: 'King Scottfort, the ruler at Dondoran', met: 'connor', summary: 'Rules Kennishire, and has lost his Earth Orb.', where: 'Dondoran Castle.' },
    { id: 'flora', title: 'Flora, the princess', met: 'connor', summary: 'The king’s daughter, who promises a reward if the orb comes home.', where: 'Upstairs in Dondoran Castle.' },
    { id: 'solvaring', title: 'Solvaring, the orb’s holder', met: 'connor', summary: 'Fights with earth magic and sits on the castle’s lost treasure.', where: 'Connor Fortress, in Connor Forest.' },
    { id: 'leila', title: 'Leila, the water sorceress', met: 'windward', summary: 'Sends Brian on to Normoon from Larapool.', where: 'Upstairs at the Larapool inn.' },
    { id: 'micah', title: 'Micah, the Normoon villager', met: 'windward', summary: 'Wants the Wind Jade brought out of Windward Forest.', where: 'Normoon.' },
    { id: 'leonardo', title: 'Leonardo, the magician', met: 'windward', summary: 'A spellcaster Brian first runs into at the Normoon inn.', where: 'Normoon.' },
    { id: 'zelse', title: 'Zelse, the missing vagabond', met: 'windward', summary: 'Has the Wind Jade and fights with the power of wind.', where: 'Windward Forest.' },
    { id: 'epona', title: 'Epona, the seer', met: 'lake', summary: 'A wise woman living in a cottage.', where: 'Crystal Valley, beyond the Blue Cave.' },
    { id: 'colleen', title: 'Colleen, the sorceress of Skye', met: 'lake', summary: 'Has been robbed of the Water Jewel.', where: 'Her house on the Isle of Skye.' },
    { id: 'kiliac', title: 'Kiliac, the pirate', met: 'lake', summary: 'Runs a ship out on the loch.', where: 'On Loch Kilderey and about the Isle of Skye.' },
    { id: 'nepty', title: 'Nepty, the lake dweller', met: 'lake', summary: 'Keeps the Water Jewel on the bottom and fights with water.', where: 'Under Loch Kilderey, by way of a stone circle.' },
    { id: 'deanna', title: 'Queen Deanna, the ruler of Carmagh', met: 'tunnel', summary: 'Wants Fargo dealt with.', where: 'Limelin Castle.' },
    { id: 'fargo', title: 'Fargo, the escaped prisoner', met: 'tunnel', summary: 'A convict holding the Fire Ruby.', where: 'A mine near Limelin, to begin with.' },
    { id: 'shilf', title: 'Shilf, the sorceress in the tunnel', met: 'tunnel', summary: 'Lies in wait underground and attacks with wind.', where: 'Baragoon Tunnel.' },
    { id: 'beigis', title: 'King Beigis, the ruler of Highland', met: 'boil-hole', summary: 'Burned the town of Greenoch.', where: 'His seat is Brannoch Castle.' },
    { id: 'mammon', title: 'Mammon, the master of Shilf', met: 'boil-hole', summary: 'A name, and nothing more yet.', where: 'Not yet met.' },
    { id: 'guilty', title: 'Guilty, the henchman of Beigis', met: 'castle', summary: 'Created the Rose Knights and bars the way inside.', where: 'Brannoch Castle.' },
];

export const Q64_HOW_TO_PLAY: readonly Q64HowTo[] = [
    {
        id: 'controls',
        title: 'Buttons on the road',
        summary: 'What each one does while Brian is travelling.',
        rows: [
            { label: 'Control Stick', detail: 'Walk Brian around.', buttons: ['stick'], short: 'Walk' },
            { label: 'A Button', detail: 'Talk, read, look, and pick up items and spirits.', buttons: ['A'], short: 'Talk, read, look, pick up' },
            { label: 'Z Button', detail: 'Also opens chests and collects spirits.', buttons: ['Z'], short: 'Open chests, take spirits' },
            { label: 'B Button', detail: 'Turn the camera.', buttons: ['B'], short: 'Turn the camera' },
            { label: 'B Button, held while walking', detail: 'The camera follows.', buttons: ['B'], when: ['held', 'with a direction'], short: 'Camera follows' },
            { label: 'L Button', detail: 'A different camera angle.', buttons: ['L'], short: 'Other camera angle' },
            { label: 'R Button', detail: 'Bring up the inventory, or put it away.', buttons: ['R'], short: 'Inventory' },
            { label: 'C Buttons', detail: 'Cast the few spells that work outside a fight, such as Healing and Exit.', buttons: ['C'], short: 'Cast a spell' },
            { label: 'START', detail: 'Check Brian’s status and the options.', buttons: ['start'], short: 'Status and options' },
        ],
    },
    {
        id: 'battle',
        title: 'Battles',
        summary: 'Fights break out where Brian stands, and take turns.',
        rows: [
            { label: 'A Button / Z Button', detail: 'Act on your turn: cast, strike, or let it pass.', buttons: ['A', 'Z'], when: ['in battle'], short: 'Act on your turn' },
            { label: 'C Up', detail: 'Choose Fire.', buttons: ['cup'], when: ['in battle'], short: 'Choose Fire' },
            { label: 'C Down', detail: 'Choose Water.', buttons: ['cdown'], when: ['in battle'], short: 'Choose Water' },
            { label: 'C Left', detail: 'Choose Earth.', buttons: ['cleft'], when: ['in battle'], short: 'Choose Earth' },
            { label: 'C Right', detail: 'Choose Wind.', buttons: ['cright'], when: ['in battle'], short: 'Choose Wind' },
            { label: 'Outer ring', detail: 'The edge of the fight: get past it, or cast Escape, to run away.' },
            { label: 'Inner ring', detail: 'Brian’s reach on his turn.' },
        ],
        notes: ['Aimed spells go the way Brian faces; the staff only lands when its icon shows over an enemy.'],
    },
    {
        id: 'elements',
        title: 'Elements and spirits',
        summary: 'Spirits are how Brian’s magic grows: there are no character levels.',
        rows: [
            { label: 'Finding one', detail: 'A “?” shows over Brian’s head nearby; press A or Z.' },
            { label: 'Winning one', detail: 'Some battles end with a spirit as the prize.' },
            { label: 'Spending it', detail: 'Pick an element: it goes up by one, its spells hit harder, and at some steps a new one opens.' },
            { label: 'The limit', detail: 'A ceiling of 50 in each element.' },
        ],
    },
    {
        id: 'growth',
        title: 'Getting tougher',
        summary: 'Brian improves at whatever happens to him in fights.',
        rows: [
            { label: 'Maximum HP', detail: 'Rises from fighting with the staff.' },
            { label: 'Maximum MP', detail: 'Rises from using magic.' },
            { label: 'Defence', detail: 'Rises from taking hits.' },
            { label: 'Agility', detail: 'Rises from dodging.' },
        ],
        notes: ['Walking restores MP, and a night at an inn refills you.'],
    },
    {
        id: 'spells',
        title: 'Some of the spells',
        rows: [
            { label: 'Fire', detail: 'Power Staff, Fire Ball, Extinction and Homing Arrow, among others.' },
            { label: 'Earth', detail: 'Avalanche, Rock, Magic Barrier and Spirit Armor, among others.' },
            { label: 'Wind', detail: 'Silence, Wind Cutter, Wind Walk and Cyclone, among others.' },
            { label: 'Water', detail: 'Soul Searcher, Water Pillar, Drain Magic and Ice Wall, among others.' },
            { label: 'Healing', detail: 'A water spell that gives back HP.' },
            { label: 'Escape', detail: 'A water spell that gets Brian out of a battle.' },
            { label: 'Exit', detail: 'A water spell that takes him back to the entrance of the dungeon area.' },
        ],
    },
    {
        id: 'items',
        title: 'Items',
        summary: 'Supplies: gifts from townsfolk, monsters’ drops and treasure chests.',
        rows: [
            { label: 'Healing HP', detail: 'Fresh Bread, Honey Bread and Healing Potion; Spirit Light refills it all.' },
            { label: 'Restoring MP', detail: 'Dew Drop.' },
            { label: 'Wings', detail: 'One kind per town, each a quick trip back there.' },
        ],
        notes: ['There is no money in the game. A gift is offered again only once your stock of it is gone.'],
    },
    {
        id: 'saving',
        title: 'Saving',
        summary: 'Spend a night at an inn to save.',
        notes: ['Each save needs a Controller Pak, which takes up to 15 of them.', 'Lose every HP and the game picks up from your last save, elements and all.'],
    },
];
