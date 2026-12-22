/*
 * The Ref manual's text (manual.ts wires when each entry shows), in our own words from the
 * sources the commit names; `gameslate-plugin overlap` finds no run of 6 or more words shared with
 * them. Names of characters, places, moves and enemies only; no game text.
 */

/**
 * A part of the story: the opening at the party, the prologue in Goomba Village, the Star Spirits'
 * plea on Shooting Star Summit, then one part per chapter (pack.ts's chapter ids), each telling
 * only how the chapter starts: where Mario is sent and why, never who waits at its end.
 */
export type Pm64StoryStage =
    | 'opening'
    | 'prologue'
    | 'star-summit'
    | 'chapter-1'
    | 'chapter-2'
    | 'chapter-3'
    | 'chapter-4'
    | 'chapter-5'
    | 'chapter-6'
    | 'chapter-7'
    | 'chapter-8';

export interface Pm64ManualText {
    readonly title: string;
    readonly summary: string;
    readonly notes: readonly string[];
}

/** Someone the story meets, a boss or an enemy: manual.ts says when each is shown. */
export interface Pm64Person {
    readonly id: string;
    readonly title: string;
    readonly summary: string;
    readonly where: string;
    readonly notes?: readonly string[];
}

export interface Pm64HowTo {
    readonly id: string;
    readonly title: string;
    readonly summary?: string;
    readonly rows?: ReadonlyArray<{ readonly label: string; readonly detail: string }>;
    readonly notes?: readonly string[];
}

/** A partner's ability outside battle, by partner id (data.ts). */
export interface Pm64PartnerAbility {
    readonly title: string;
    readonly summary: string;
    readonly how: string;
}

export const PM64_BACKSTORY: ReadonlyArray<{ readonly id: string } & Pm64ManualText> = [
    {
        id: 'star-haven',
        title: 'Star Haven',
        summary: 'Seven Star Spirits look after the world from high above the clouds.',
        notes: ['Their home is Star Haven, a sanctuary set high over the Mushroom Kingdom.', 'From there they guard the kingdom, drawing on a treasure that grants wishes.'],
    },
    {
        id: 'star-rod',
        title: 'The Star Rod',
        summary: 'Bowser seizes the Star Rod and locks the Spirits away.',
        notes: [
            'That treasure is the Star Rod. Bowser and Kammy Koopa break into Star Haven, take it, and imprison all seven Spirits.',
            'Each captive is left with a different one of Bowser’s underlings.',
        ],
    },
    {
        id: 'invitation',
        title: 'An invitation',
        summary: 'Peach asks Mario and Luigi to a party at her castle.',
        notes: ['Down on the ground, nobody knows any of this. Princess Peach has written to Mario: she is holding a party at her castle, and Luigi is coming too.'],
    },
];

/** The story’s parts; a chapter's part is titled "Chapter N begins" (manual.ts). */
export const PM64_STORY: Readonly<Record<Pm64StoryStage, { readonly title?: string; readonly summary: string; readonly notes: readonly string[] }>> = {
    opening: {
        title: 'A party at the castle',
        summary: 'Bowser crashes Peach’s party and sends Mario flying.',
        notes: [
            'Guests have come from all over the kingdom, and Mario goes to find the princess.',
            'Bowser interrupts, lifts the whole castle into the sky and uses the Star Rod to make himself unbeatable.',
            'Mario is knocked about and thrown out of the castle.',
        ],
    },
    prologue: {
        summary: 'Mario wakes in a village of Goombas that has a blocked gate.',
        notes: [
            'A Goomba family finds Mario and takes him in.',
            'A big block now shuts the way out of the village, and only a hammer can break it.',
            'Getting hold of one is the first job.',
        ],
    },
    'star-summit': {
        title: 'The Star Spirits’ plea',
        summary: 'The Spirits ask Mario on Shooting Star Summit to free them.',
        notes: [
            'On the summit, the Spirits show themselves and explain what Bowser did.',
            'Each is sealed inside a card, and Bowser has handed the cards out among his followers.',
            'Once all seven are free and working together, they can overcome the Star Rod, so every one of them must be found.',
        ],
    },
    'chapter-1': {
        summary: 'A Star Spirit is held in a fortress beyond Toad Town.',
        notes: []
    },
    'chapter-2': {
        summary: 'The next Star Spirit is rumoured to be in the desert ruins.',
        notes: ['The ruins lie somewhere out in Dry Dry Desert.'],
    },
    'chapter-3': {
        summary: 'The next Star Spirit is tied up with a giant who frightens ghosts.',
        notes: ['The giant is Tubba Blubba, and the path to him runs through Forever Forest.'],
    },
    'chapter-4': {
        summary: 'Masked thieves raid Toad Town, and one of them holds a Star Spirit.',
        notes: [],
    },
    'chapter-5': {
        summary: 'Mario sails to a volcanic island where a Star Spirit is held.',
        notes: ['The island’s volcano is on the point of erupting.'],
    },
    'chapter-6': {
        summary: 'Four Magical Seeds have opened the way into the Flower Fields.',
        notes: ['One of the Spirits is held somewhere in the fields.'],
    },
    'chapter-7': {
        summary: 'A mystery in icy Shiver City stands in Mario’s way.',
        notes: ['The town’s mayor is in trouble, and Mario is drawn into it.'],
    },
    'chapter-8': {
        summary: 'With every Star Spirit free, Mario goes after Bowser.',
        notes: ['The Spirits lend their power, and Mario heads for the castle in the sky where Bowser waits.'],
    },
};

const person = (id: string, title: string, summary: string, where: string, notes?: readonly string[]): Pm64Person => ({ id, title, summary, where, ...(notes ? { notes } : {}) });

/** The people: the booklet’s cast first, then the partners, Jr. Troopa and the Star Spirits. */
export const PM64_PEOPLE: readonly Pm64Person[] = [
    person('mario', 'Mario', 'The plumber hero you control, handy with boots and a hammer.', 'Mushroom Kingdom', [
        'He jumps and swings his hammer through the field, and a partner walks beside him.',
    ]),
    person('peach', 'Princess Peach', 'The kingdom’s princess, and a frequent target of Bowser’s schemes.', 'Peach’s Castle', [
        'She hosts the party the story opens with.',
        'Between chapters you play as her, sneaking about her own castle with Twink.',
    ]),
    person('bowser', 'Bowser', 'King of the Koopas, now armed with the Star Rod.', 'Bowser’s Castle', ['He stole the Star Rod and locked up the Star Spirits.']),
    person('kammy-koopa', 'Kammy Koopa', 'Bowser’s assistant, a Magikoopa witch who casts spells at Mario.', 'At Bowser’s side', ['She helped him take the Star Rod.']),
    person('luigi', 'Luigi', 'Mario’s younger brother, invited to the party as well.', 'Mario’s House'),
    person('twink', 'Twink', 'A young Star Kid who runs errands between Peach and Mario.', 'Peach’s Castle', [
        'He carries the Lucky Star that makes Action Commands possible.',
    ]),
    person('star-spirits', 'The Star Spirits', 'Seven guardians of Star Haven, held captive across the kingdom.', 'Star Haven', [
        'Bowser’s henchmen each keep one of them prisoner.',
        'Each one Mario frees adds a new power to his battles.',
    ]),
    person('goombario', 'Goombario', 'A bright village kid, full of facts about the kingdom.', 'Goomba Village', ['His Tattle tells you about people, places and enemies.']),
    person('kooper', 'Kooper', 'A shelled adventurer whose shell flies out and returns.', 'Koopa Village', ['He joins once his shell is returned to him.']),
    person('bombette', 'Bombette', 'A Bob-omb whose blasts break weak walls.', 'Koopa Bros. Fortress', ['She is locked in the fortress’s cell when Mario drops in, and blasts them both out.']),
    person('parakarry', 'Parakarry', 'A Paratroopa mailman who flies Mario over wide gaps.', 'Mt. Rugged'),
    person('bow', 'Bow', 'A noble Boo who can hide Mario from view.', 'Boo’s Mansion', ['She is the lady of a ghostly mansion deep in Forever Forest.']),
    person('watt', 'Watt', 'A Li’l Sparky who lights up dark places.', 'Shy Guy’s Toy Box', ['She was trapped in a lantern until Mario freed her.']),
    person('sushie', 'Sushie', 'A Cheep Cheep from Lavalava Island who carries Mario through water.', 'Lavalava Island', ['She joins Mario on the island.']),
    person('lakilester', 'Lakilester', 'A cloud-riding turtle who carries Mario over dangerous ground.', 'Flower Fields', ['He is the last partner to join.']),
    person('jr-troopa', 'Jr. Troopa', 'A young Koopa bully who keeps challenging the hero.', 'Goomba Village', ['He turns up again and again as the story goes on.']),
    person('eldstar', 'Eldstar', 'The first Spirit freed, who lends Focus and Refresh.', 'Koopa Bros. Fortress', ['Focus spends a turn to restore some Star Power.']),
    person('mamar', 'Mamar', 'The second Spirit freed, who lends Lullaby.', 'Dry Dry Ruins', ['Lullaby can send enemies to sleep.']),
    person('skolar', 'Skolar', 'The third Spirit freed, who lends Star Storm.', 'Tubba Blubba’s Castle', ['Star Storm strikes every enemy at once.']),
    person('muskular', 'Muskular', 'The fourth Spirit freed, who lends Chill Out.', 'Shy Guy’s Toy Box'),
    person('misstar', 'Misstar', 'The fifth Spirit freed, who lends Smooch.', 'Mt. Lavalava'),
    person('klevar', 'Klevar', 'The sixth Spirit freed, who lends Time Out.', 'Flower Fields'),
    person('kalmar', 'Kalmar', 'The seventh Spirit freed, who lends Up & Away.', 'Crystal Palace'),
];

/**
 * Each chapter’s boss. The two the chapter titles name are titled apart ("Koopa Bros., …"), or
 * spoilerProblems would read those always-drawn titles as naming a gated entry.
 */
export const PM64_BOSSES: readonly Pm64Person[] = [
    person('goomba-king', 'Goomba King', 'A huge, bossy brute who brings two smaller ones to the fight.', 'Goomba Region', ['The two lackeys, Red and Blue, fight beside him.']),
    person('koopa-bros', 'Koopa Bros., the four brothers', 'Four Koopa siblings who hold their own fortress.', 'Koopa Bros. Fortress'),
    person('tutankoopa', 'Tutankoopa', 'The Koopa lord of a buried desert ruin.', 'Dry Dry Ruins'),
    person('tubba-blubba', 'Tubba Blubba, the invincible bully', 'A towering ghost-eater who seems impossible to hurt.', 'Tubba Blubba’s Castle', [
        'His heart is kept away from his body: deal with the heart first, and he can be hurt.',
    ]),
    person('general-guy', 'General Guy', 'Commander of the toy box’s troops, who rides a toy tank.', 'Shy Guy’s Toy Box', ['He sends his squads in first, then fights from the tank.']),
    person('lava-piranha', 'Lava Piranha', 'A giant fiery plant at the bottom of a volcano.', 'Mt. Lavalava', ['Its Lava Buds fight alongside it.']),
    person('huff-n-puff', 'Huff N. Puff', 'A giant cloud that smothers the fields in gloom.', 'Flower Fields', ['Hitting him shakes loose little clouds called Tuff Puffs.']),
    person('crystal-king', 'Crystal King', 'The icy ruler lurking at the back of a glittering palace.', 'Crystal Palace', ['Crystal Bits join him in the fight.']),
];

export const PM64_ENEMIES: readonly Pm64Person[] = [
    person('goomba', 'Goombas', 'A small walking foe, with a spiked cousin to watch out for.', 'Goomba Village', ['Jumping on a spiked one hurts you: use the hammer.']),
    person('koopa-troopa', 'Koopa Troopa', 'A shelled turtle that shrugs off weak hits.', 'Pleasant Path'),
    person('bob-omb', 'Bob-ombs', 'A walking bomb that goes off if left alone.', 'Koopa Bros. Fortress'),
    person('pokey', 'Pokey', 'A walking cactus that roams the sand.', 'Dry Dry Desert'),
    person('clubba', 'Clubba', 'A club-swinging guard of a giant’s castle.', 'Tubba Blubba’s Castle'),
    person('shy-guy', 'Shy Guys', 'A troublemaker whose hideout is a hidden toy box.', 'Shy Guy’s Toy Box'),
    person('lakitu', 'Lakitu', 'A Koopa that rides a cloud.', 'Flower Fields'),
];

export const PM64_HOW_TO_PLAY: readonly Pm64HowTo[] = [
    {
        id: 'controls',
        title: 'The controller',
        rows: [
            { label: 'Control Stick', detail: 'Move in any direction, and pick things in menus.' },
            { label: 'A', detail: 'Jump in the open; talk, read signs and open doors; confirm a choice.' },
            { label: 'B', detail: 'Swing the hammer once you have it; cancel in menus.' },
            { label: 'Z', detail: 'Spin dash, a quick burst of speed. In battle, swaps who acts first.' },
            { label: 'C-up', detail: 'Show the status bar.' },
            { label: 'C-left', detail: 'Open your list of items.' },
            { label: 'C-right', detail: 'Switch partners.' },
            { label: 'C-down', detail: 'Use your partner’s field ability.' },
            { label: 'START', detail: 'Pause and open the menu.' },
        ],
    },
    {
        id: 'status',
        title: 'HP, FP, BP and Star Points',
        summary: 'The bar along the top counts health, flower points, badge points, Star Points and coins.',
        notes: [
            'HP is your health. At zero the game ends and you carry on from your last save.',
            'FP pays for special moves and badge attacks.',
            'BP is what you spend to wear badges.',
            'Star Points come from winning battles, and every 100 raises your level.',
            'Coins buy items and badges in shops.',
        ],
    },
    {
        id: 'blocks',
        title: 'Blocks',
        summary: 'Hit blocks from below, with a jump or the hammer, to see what they hold.',
        notes: [
            'A Save Block stores your game when you hit it.',
            'A Heart Block restores your HP and FP.',
            'A ? Block holds coins or items.',
            'A Brick Block breaks, and may hide coins or an item.',
            'A Super Block raises one partner to a higher rank.',
        ],
    },
    {
        id: 'partners',
        title: 'Partners',
        summary: 'One partner walks with Mario at a time, in the field and in battle.',
        notes: [
            'Switch partners from the list that C-right opens.',
            'Each partner has their own field ability for getting past obstacles.',
            'Super Blocks raise a partner’s rank, which makes their attacks stronger.',
            'A hurt partner has no HP to lose: they sit out turns instead.',
        ],
    },
    {
        id: 'badges',
        title: 'Badges',
        summary: 'Badges give Mario new moves and perks, and each costs BP to wear.',
        notes: [
            'Your BP caps how many you can wear at once.',
            'Put them on or take them off from the pause menu.',
            'Some add attacks, some soften blows, and some help in other ways.',
            'Look for them around the kingdom, or buy them in stores.',
        ],
    },
    {
        id: 'battles',
        title: 'Battles',
        summary: 'You and your foes take turns, with one action each.',
        notes: [
            'Touching an enemy in the field starts a fight.',
            'Land the first blow with a stomp or a hammer swing and you get a First Strike.',
            'Each turn, pick a jump or hammer attack, an item, a Star Power, a partner swap or nothing at all.',
            'Where an enemy stands decides which attacks reach it: spiked ones hurt if jumped on, and flyers dodge the hammer.',
            'To run, pick Run Away and keep tapping A. You will drop a few coins on the way out.',
            'If all your HP is gone, you restart from your last save.',
        ],
    },
    {
        id: 'action-commands',
        title: 'Action Commands',
        summary: 'Press a button at the right moment to hit harder or take less damage.',
        notes: [
            'The Lucky Star, brought by Twink, is what lets you use them.',
            'On an attack, a well-timed press adds damage.',
            'On defence, press A just as the blow lands to cut the damage.',
            'Every move has its own input, such as holding, tapping fast or aiming.',
        ],
    },
    {
        id: 'star-power',
        title: 'Star Power',
        summary: 'Borrow a Star Spirit’s strength for a special attack in battle.',
        notes: [
            'Each Spirit you free adds a power and gives you a little more bar.',
            'You need a full unit of the bar to cast one.',
        ],
    },
    {
        id: 'levels',
        title: 'Levelling up',
        summary: 'Every 100 Star Points raises your level.',
        notes: [
            'You pick one of three to raise: HP, FP or BP.',
            'Partners don’t level this way: they rank up through Super Blocks.',
        ],
    },
];

/** Moves the boots give, once Mario has them (manual.ts). */
export const PM64_BOOT_MOVES: Readonly<Record<'spin-jump' | 'tornado-jump', Pm64HowTo>> = {
    'spin-jump': {
        id: 'spin-jump',
        title: 'Spin Jump',
        summary: 'A twirling jump from the Super Boots that smashes weak floors.',
        notes: ['It also shakes hidden Star Pieces loose from the ground.'],
    },
    'tornado-jump': {
        id: 'tornado-jump',
        title: 'Tornado Jump',
        summary: 'The Ultra Boots upgrade the boots’ twirling jump.',
    },
};

/** Each joining partner’s ability in the field, by partner id (data.ts). */
export const PM64_PARTNER_ABILITIES: Readonly<Record<string, Pm64PartnerAbility>> = {
    goombario: { title: 'Tattle', summary: 'Tells you about the place, or the person in front of you.', how: 'C-down' },
    kooper: { title: 'Shell kick', summary: 'Sends his shell flying to hit switches and fetch faraway items.', how: 'C-down, facing the target' },
    bombette: { title: 'Bomb blast', summary: 'Walks forward, then explodes, breaking cracked walls and rocks.', how: 'C-down, by a cracked wall' },
    parakarry: { title: 'Flight', summary: 'Flies Mario across gaps he could never clear on foot.', how: 'C-down, at the edge of a gap' },
    bow: { title: 'Invisibility', summary: 'Turns Mario see-through, so enemies and attacks pass him by.', how: 'C-down' },
    watt: { title: 'Light', summary: 'Lights up dark rooms and shows hidden blocks.', how: 'C-down' },
    sushie: { title: 'Swim', summary: 'Gives Mario a ride across water.', how: 'C-down, at the water’s edge' },
    lakilester: { title: 'Cloud ride', summary: 'His cloud carries Mario over spikes and other hazards.', how: 'C-down' },
};
