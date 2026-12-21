/*
 * The Ref manual's text (manual.ts wires when each entry shows), in our own words from the
 * sources the commit names; `gameslate-plugin overlap` finds no run of 6 or more words shared with
 * them. Names of characters, places, moves and enemies only; no game text.
 */

/**
 * A part of the story: Spiral Mountain (the start), the nine worlds in the order their pictures
 * open them (WORLD_ENTRANCES' slugs), the quiz behind the 765 note door, then the climb to the top.
 */
export type BkStoryStage = 'spiral-mountain' | 'mm' | 'ttc' | 'cc' | 'bgs' | 'fp' | 'gv' | 'mmm' | 'rbb' | 'ccw' | 'furnace-fun' | 'last-climb';

export interface BkManualText {
    readonly title: string;
    readonly summary: string;
    readonly notes: readonly string[];
}

/** Someone the story meets, or an enemy: shown once the part they are first met in is reached. */
export interface BkPerson {
    readonly id: string;
    readonly title: string;
    readonly metIn: BkStoryStage;
    readonly summary: string;
    readonly where: string;
    readonly notes?: readonly string[];
}

/** One of Mumbo's transformations: shown once the world where he casts it opens. */
export interface BkForm {
    readonly title: string;
    readonly metIn: BkStoryStage;
    readonly summary: string;
    readonly where: string;
    readonly notes?: readonly string[];
}

/** A learnt move (source.ts's MOVES, by id): how to do it and who teaches it. */
export interface BkMoveText {
    readonly summary: string;
    readonly how: string;
    readonly where: string;
}

export interface BkHowTo {
    readonly id: string;
    readonly title: string;
    readonly summary?: string;
    readonly rows?: ReadonlyArray<{ readonly label: string; readonly detail: string }>;
    readonly notes?: readonly string[];
}

export const BK_BACKSTORY: ReadonlyArray<{ readonly id: string } & BkManualText> = [
    {
        id: 'witch',
        title: 'A witch who wants a prettier face',
        summary: 'Gruntilda learns she is not the fairest of them all, and decides to fix that.',
        notes: [
            'The witch is tired of her looks. She asks her cauldron who the prettiest girl around is, and it names a young bear cub, Tooty.',
            'Gruntilda has built a machine that can pull the beauty out of one person and pour it into another. She means to use it on Tooty.',
        ],
    },
    {
        id: 'kidnap',
        title: 'Tooty is carried off',
        summary: 'The witch swoops in, grabs Tooty and flies home, and Banjo and Kazooie give chase.',
        notes: [
            'Tooty is chatting with her friend the mole when Gruntilda arrives and snatches her away to the lair above their mountain.',
            'Banjo is still asleep. Kazooie, shut in the backpack, finally wakes him, and the pair set out to bring Tooty back.',
        ],
    },
];

export const BK_STORY: Readonly<Record<BkStoryStage, BkManualText>> = {
    'spiral-mountain': {
        title: 'Training on the home mountain',
        summary: 'Bottles the mole teaches the basics before Banjo may enter the witch’s lair.',
        notes: [
            'The mountain Banjo calls home is also a practice ground. Bottles pops up from the molehills and teaches the moves one at a time; press B beside any molehill and he comes up to talk.',
            'Hidden honeycomb pieces lie around the grounds, so training also stretches Banjo’s energy bar.',
            'When Banjo is ready, he follows the winding path up to the summit, where Bottles waits to say whether he thinks Banjo has learnt enough.',
        ],
    },
    mm: {
        title: 'The shaman’s mountain',
        summary: 'The first picture opens onto Mumbo’s home turf, with a hilltop village and a termite mound.',
        notes: [
            'A village crowns the mountain, and Mumbo lives in a skull-shaped hut there. He casts his first spell here: a termite.',
            'Further down are a termite mound and an ancient ring of standing stones.',
            'Conga the gorilla pelts visitors with oranges, and Chimpy the monkey would love one for himself.',
            'Bottles has several molehills on the mountain, and three of his lessons are given here.',
        ],
    },
    ttc: {
        title: 'The beach of crabs and sharks',
        summary: 'A sunny island of sand and surf, with a shipwrecked captain and a shell the size of a house.',
        notes: [
            'Crabs and snapping shellfish scuttle along the sand. Nipper, a giant hermit crab, guards his shell close to where Banjo arrives.',
            'Captain Blubber has lost his gold and keeps his ship, the Salty Hippo, off the island. A lighthouse and a sand castle stand on the island too.',
            'Snacker the shark patrols the waters, so think twice before a long swim.',
            'Bottles teaches the first flying lesson and the springy jump here.',
        ],
    },
    cc: {
        title: 'The rusty pipe works',
        summary: 'Old pipes and murky water, with a lot of swimming and a giant machine in the middle.',
        notes: [
            'Most of this world is underwater, so keep an eye on the air meter.',
            'Clanker, a huge machine Gruntilda uses to crush her rubbish, lies chained at the bottom of the big pool and is not happy about it.',
            'Bottles has a lesson to give here too.',
        ],
    },
    bgs: {
        title: 'The murky swamp',
        summary: 'Piranha water, snapping frogs and a greedy crocodile fill this gloomy swamp.',
        notes: [
            'Piranhas make the swamp water dangerous. Bottles shows Banjo the boots that let Kazooie wade through it.',
            'Mumbo’s hut waits at the end of a maze, and his spell here turns the pair into a small crocodile.',
            'Tiptup leads a choir inside a huge turtle named Tanktup, and Mr. Vile the crocodile loves eating contests.',
        ],
    },
    fp: {
        title: 'The icy slopes',
        summary: 'Snow, ice and sledge runs, with snowmen who throw snowballs at you.',
        notes: [
            'The lake is cold enough to sting, so Mumbo’s walrus spell is handy here.',
            'Boggy the polar bear loves a sledge race, and Wozza the walrus hides in an ice cave.',
            'Strings of fairy lights, called Twinklies, hop up a ramp towards a giant tree. Snowmen throw snowballs at passers-by.',
        ],
    },
    gv: {
        title: 'The scorching desert',
        summary: 'Hot sand, ancient pyramids and a camel who has had enough of the heat.',
        notes: [
            'Gobi the camel wanders the valley, and a thirsty palm named Trunker grows near the start. The sphinx Jinxy sits among the pyramids.',
            'Bottles hands out the running shoes here, and many tasks in this world are against the clock.',
        ],
    },
    mmm: {
        title: 'The haunted house at night',
        summary: 'It is always night at the mansion, where ghosts, skeletons and bats roam.',
        notes: [
            'The grounds hold a graveyard, a church and a cellar, and the mansion itself is full of rooms to search.',
            'Motzand plays the church organ, and Napper the ghost sleeps in the house.',
            'Mumbo’s hut stands beside the mansion, and his spell here turns Banjo into a pumpkin.',
        ],
    },
    rbb: {
        title: 'The ship in the harbour',
        summary: 'Gruntilda’s own ship, with funnels to scale and engines that do not like visitors.',
        notes: [
            'The ship sits in a harbour of oily water. Its funnels, propellers and engine room all need exploring.',
        ],
    },
    ccw: {
        title: 'The giant tree through the seasons',
        summary: 'One enormous tree, visited again in spring, summer, autumn and winter.',
        notes: [
            'Each season shows the tree and its surroundings differently, and each has its own puzzles.',
            'Nabnut the squirrel needs his acorns gathered, a young eagle named Eyrie waits in a nest high up, and Gnawty the beaver lives in a lodge by the pond.',
            'Mumbo’s hut here, in spring, turns Banjo into a bee.',
        ],
    },
    'furnace-fun': {
        title: 'The witch’s game show',
        summary: 'Gruntilda hosts a quiz about herself, and her sister’s gossip is the way to win.',
        notes: [
            'The 765 note door leads to a stage where the witch runs a game show, and every question concerns her own life.',
            'Brentilda’s gossip, picked up on the way through the lair, is what gives the answers. Tooty is the prize.',
        ],
    },
    'last-climb': {
        title: 'Back up the lair',
        summary: 'The party ends early, so Banjo and Kazooie return to the lair and head for the roof.',
        notes: [
            'Tooty is rescued, but the witch is still free and the celebration is cut short. Banjo and Kazooie go back into the lair.',
            'A row of doors asks for huge numbers of notes, and one more picture needs jigsaw pieces.',
            'A cauldron named Dingpot then carries them up to the roof.',
        ],
    },
};

const person = (id: string, metIn: BkStoryStage, title: string, summary: string, where: string, notes?: readonly string[]): BkPerson => ({
    id,
    title,
    metIn,
    summary,
    where,
    ...(notes ? { notes } : {}),
});

export const BK_PEOPLE: readonly BkPerson[] = [
    person('banjo', 'spiral-mountain', 'Banjo', 'A sleepy honey bear who would sooner nap than fight.', 'Spiral Mountain, where he lives', [
        'Kazooie rides in his backpack.',
        'He is slow to wake but brave and resourceful once he is up.',
    ]),
    person('kazooie', 'spiral-mountain', 'Kazooie', 'A loud, boastful red-crested breegull who rides in Banjo’s backpack.', 'Banjo’s backpack', [
        'Her wings and legs let the pair attack and reach places Banjo could not alone.',
    ]),
    person('tooty', 'spiral-mountain', 'Tooty', 'Banjo’s sweet little sister, who is carried off by the witch.', 'Spiral Mountain, then the witch’s lair', [
        'The witch wants her looks, and getting her back is the point of the whole adventure.',
    ]),
    person('bottles', 'spiral-mountain', 'Bottles', 'A near-sighted mole who teaches new moves and gives hints.', 'Molehills on Spiral Mountain, in the lair and in every world', [
        'Press B beside one of his molehills and he pops up with a lesson or a tip.',
        'He is a good friend of Tooty’s.',
    ]),
    person('gruntilda', 'spiral-mountain', 'Gruntilda', 'A jealous witch who wants someone else’s looks for her own.', 'Her lair, high above Spiral Mountain', [
        'She has built a machine that draws a person’s beauty out of them and gives it to her.',
    ]),
    person('mumbo', 'mm', 'Mumbo Jumbo, the shaman', 'Turns bear and bird into creatures for a price in tokens.', 'Skull-shaped huts in several worlds, the first in the village on the first mountain', [
        'Pay for a spell once and he casts it again for free.',
        'The price of his next spell is posted on a sign in the hut.',
    ]),
    person('jinjos', 'mm', 'Jinjos, the captives', 'Five hide in each world; freeing all five wins a jigsaw piece.', 'Every world, five in each'),
    person('conga', 'mm', 'Conga, the gorilla', 'Hurls oranges at visitors from his hillside.', 'Mumbo’s Mountain, beside his orange tree', [
        'Dodge the oranges, then answer with eggs.',
    ]),
    person('chimpy', 'mm', 'Chimpy, the monkey', 'A hungry little monkey who would love an orange.', 'Mumbo’s Mountain, near Conga’s tree'),
    person('brentilda', 'ttc', 'Brentilda, the good sister', 'Gruntilda’s kind sister, who loves to share gossip about the witch.', 'Alcoves around the lair', [
        'Write down what she tells you: it matters much later.',
    ]),
    person('blubber', 'ttc', 'Captain Blubber, the pirate hippo', 'A ship’s captain who has lost his gold and wants it back.', 'Treasure Trove Cove, aboard the Salty Hippo', [
        'Some of his gold lies in the ship, and the rest is under the water.',
    ]),
    person('nipper', 'ttc', 'Nipper, the hermit crab', 'A giant hermit crab who guards his shell on the beach.', 'Treasure Trove Cove, on the beach near where you arrive', [
        'Strike at his face in the pause after his claws go still.',
    ]),
    person('clanker', 'cc', 'Clanker, the trash compactor', 'A huge, unhappy machine chained down in the big pool.', 'Clanker’s Cavern, in the main pool', [
        'The witch uses him to crush her rubbish, and he is not pleased about it.',
        'You can swim inside him and ride a bolt up from his back.',
    ]),
    person('cheato', 'bgs', 'Cheato, the spell book', 'A magic tome that hands out secret codes to raise your limits.', 'Hidden in three places in the lair; the first behind Bubblegloop Swamp’s entrance', [
        'Each code he gives raises how much of an item you can carry.',
        'He turns up more than once before the end.',
    ]),
    person('tiptup', 'bgs', 'Tiptup, the choir leader', 'Leads a choir that sings short tunes for you to copy.', 'Bubblegloop Swamp, inside Tanktup’s mouth'),
    person('mr-vile', 'bgs', 'Mr. Vile, the crocodile', 'A greedy reptile who loves an eating contest.', 'Bubblegloop Swamp, inside the giant crocodile head', [
        'Only the small crocodile fits through the nostril to reach him.',
    ]),
    person('tanktup', 'bgs', 'Tanktup, the giant turtle', 'A huge turtle who has a choir living inside him.', 'Bubblegloop Swamp', [
        'Stomp on his feet and he pulls them into his shell.',
    ]),
    person('boggy', 'fp', 'Boggy, the polar bear', 'A bear who loves sledge races and challenges you to them.', 'Freezeezy Peak, on the slopes', [
        'There is a race on a sledge and another on foot.',
    ]),
    person('wozza', 'fp', 'Wozza, the walrus', 'A wary walrus who hides in an ice cave.', 'Freezeezy Peak, in an ice cave'),
    person('gobi', 'gv', 'Gobi, the camel', 'A tired camel who is feeling the heat of the desert.', 'Gobi’s Valley, around the oasis', [
        'He moves about the valley, so you will meet him more than once.',
    ]),
    person('trunker', 'gv', 'Trunker, the palm tree', 'A thirsty palm that shoots upward when it is watered.', 'Gobi’s Valley, at the oasis', [
        'Gobi has to spit up the water for him.',
    ]),
    person('jinxy', 'gv', 'Jinxy, the sphinx', 'A giant sphinx who sneezes when eggs go up his nose.', 'Gobi’s Valley'),
    person('motzand', 'mmm', 'Motzand, the organist', 'A ghostly musician who plays the church organ.', 'Mad Monster Mansion, in the church', [
        'Listen to his tunes and follow them.',
    ]),
    person('napper', 'mmm', 'Napper, the sleeper', 'A sleeping ghost who wakes when he hears your steps.', 'Mad Monster Mansion, in the mansion', [
        'Stay off his creaky floor.',
    ]),
    person('nabnut', 'ccw', 'Nabnut, the squirrel', 'A fat squirrel who needs help gathering his acorns.', 'Click Clock Wood, in a house in the tree'),
    person('eyrie', 'ccw', 'Eyrie, the eagle', 'A young bird in a nest who needs feeding.', 'Click Clock Wood, in the nest high in the tree', [
        'He grows up over the four seasons.',
    ]),
    person('gnawty', 'ccw', 'Gnawty, the beaver', 'A beaver whose lodge is blocked by a boulder.', 'Click Clock Wood, in a lodge by the pond'),
    person('dingpot', 'last-climb', 'Dingpot, the cauldron', 'A cauldron that launches you up to the lair’s roof.', 'Gruntilda’s lair, in the chambers near the top', [
        'He gives the lift once you are ready for the fight.',
    ]),
];

/** Enemies, each in the part of the story it is first met in. */
export const BK_ENEMIES: readonly BkPerson[] = [
    person('snippet', 'ttc', 'Snippet, the crab', 'A snapping crab that scuttles about the beach.', 'Treasure Trove Cove, on the beach', [
        'A stomp from above deals with a slow crab.',
    ]),
    person('snacker', 'ttc', 'Snacker, the shark', 'A hungry shark that hunts anyone who swims.', 'Treasure Trove Cove, in the sea around the island'),
    person('shrapnel', 'ttc', 'Shrapnel, the mine', 'A big mine drifting in a pool high on the island.', 'Treasure Trove Cove, in the pool up the hillside', [
        'Dive down quickly and keep clear of it.',
    ]),
    person('mutie-snippet', 'cc', 'Mutie Snippet, the mutant crab', 'A mutant crab that lurks in a chamber off the main pool.', 'Clanker’s Cavern, in a side chamber', [
        'A stomp from above cracks their shells.',
    ]),
    person('flibbit', 'bgs', 'Flibbit, the frog', 'A swamp frog that hops at anyone who comes near.', 'Bubblegloop Swamp'),
    person('twinkly-muncher', 'fp', 'Twinkly Muncher, the light-eater', 'A green gobbler that eats the Twinklies hopping up the ramp.', 'Freezeezy Peak, around the big tree', [
        'Knock them down before they reach the Twinklies.',
    ]),
];

/** Mumbo's spells, by FORMS' slug (progress.ts). */
export const BK_FORMS: Readonly<Record<'termite' | 'crocodile' | 'walrus' | 'pumpkin' | 'bee', BkForm>> = {
    termite: {
        title: 'The termite',
        metIn: 'mm',
        summary: 'Mumbo turns bear and bird into a tiny insect.',
        where: 'Mumbo’s hut in the village at the top of the first mountain',
        notes: ['It can walk up steep slopes and go inside the termite mound.'],
    },
    crocodile: {
        title: 'The crocodile',
        metIn: 'bgs',
        summary: 'Mumbo turns bear and bird into a little reptile.',
        where: 'Mumbo’s hut at the end of the maze in Bubblegloop Swamp',
        notes: ['It slips through the nostrils of the giant crocodile and other tight passages.'],
    },
    walrus: {
        title: 'The walrus',
        metIn: 'fp',
        summary: 'Mumbo turns bear and bird into a small sea beast.',
        where: 'Mumbo’s hut on Freezeezy Peak',
        notes: ['It swims safely in water too cold for a bear.'],
    },
    pumpkin: {
        title: 'The pumpkin',
        metIn: 'mmm',
        summary: 'Mumbo turns bear and bird into a little vegetable.',
        where: 'Mumbo’s hut beside the mansion in Mad Monster Mansion',
        notes: ['It cannot attack, but it rolls through pipes and holes too small for a bear.'],
    },
    bee: {
        title: 'The bee',
        metIn: 'ccw',
        summary: 'Mumbo turns bear and bird into a honeybee that flies freely.',
        where: 'Mumbo’s hut in Click Clock Wood, in spring',
        notes: ['It flies without spending red feathers.'],
    },
};

const move = (summary: string, how: string, where: string): BkMoveText => ({ summary, how, where });

/** Each learnt move's text, by source.ts's MOVES id. */
export const BK_MOVES: Readonly<Record<string, BkMoveText>> = {
    'move-barge': move(
        'A shoulder charge that bashes armoured foes and smashes obstacles.',
        'Hold Z, then press B.',
        'Bottles teaches it on Spiral Mountain.',
    ),
    'move-beak-bomb': move(
        'A missile-fast strike for Kazooie, used only in the air.',
        'While flying, press B. Each use costs one red feather.',
        'Bottles teaches it on Freezeezy Peak.',
    ),
    'move-beak-buster': move(
        'A slam from the air that pounds switches and smashes things below.',
        'Jump, then press Z in mid-air. It also works during flight.',
        'Bottles teaches it on Mumbo’s Mountain.',
    ),
    'move-claw-swipe': move('Banjo’s quick punch.', 'Press B while standing still or moving slowly.', 'Bottles teaches it.'),
    'move-climb': move(
        'Scrambles up trees, poles and pipes.',
        'Jump onto it, then push the Control Stick up or down. Press A to let go.',
        'Bottles teaches it on Spiral Mountain.',
    ),
    'move-eggs': move(
        'Kazooie fires blue eggs at enemies and switches.',
        'Hold Z, then press top C to fire ahead or bottom C to fire backwards.',
        'Bottles teaches it on Mumbo’s Mountain.',
    ),
    'move-feathery-flap': move(
        'A second flap of the wings in mid-air for extra distance.',
        'Press A to jump, then A again in the air. Hold A while falling to slow the drop.',
        'Bottles teaches it on Spiral Mountain.',
    ),
    'move-flap-flip': move(
        'A somersault that lifts Banjo to ledges a normal jump can’t reach.',
        'Hold Z to crouch, then press A. Hold A longer to go higher, and steer with the stick.',
        'Bottles teaches it on Spiral Mountain.',
    ),
    'move-flight': move(
        'Takes off from a red pad to fly, using red feathers.',
        'Stand on a Flight Pad and press A. Steer with the stick, use R for sharp turns, and press A in flight to flap higher.',
        'Bottles teaches it in Treasure Trove Cove.',
    ),
    'move-jump-higher': move(
        'Holding the jump button carries Banjo higher.',
        'Hold A during a jump.',
        'Bottles teaches it on Spiral Mountain.',
    ),
    'move-rat-a-tat-rap': move(
        'Kazooie pecks rapidly while Banjo hops, hitting foes above and at a distance.',
        'Press A to jump, then B in mid-air.',
        'Bottles teaches it on Spiral Mountain.',
    ),
    'move-roll': move('A running tumble that knocks enemies over.', 'Get up to speed, then press B.', 'Bottles teaches it.'),
    'move-shock-jump': move(
        'A huge leap from a green pad.',
        'Stand on a Shock Spring pad and hold A. Steer in the air, and let go of A early for a lower jump.',
        'Bottles teaches it in Treasure Trove Cove.',
    ),
    'move-wading-boots': move(
        'Boots that carry Banjo across harmful water or ground for a while.',
        'Walk up to a pair to put them on. Press B to take them off early.',
        'Bottles explains them near the start of Bubblegloop Swamp.',
    ),
    'move-dive': move(
        'Banjo goes under the surface to swim.',
        'In deep water, press B. Then A kicks at a steady pace and B gives a boost from Kazooie.',
        'Bottles teaches it on Spiral Mountain.',
    ),
    'move-talon-trot': move(
        'Kazooie carries Banjo at speed and up steeper slopes.',
        'Hold Z, then press a C button, and keep Z held to keep trotting.',
        'Bottles teaches it on Mumbo’s Mountain.',
    ),
    'move-turbo-talon': move(
        'A burst of speed from a pair of running shoes.',
        'Step into the shoes. It runs out by itself, or press B to stop early.',
        'Bottles teaches it in Gobi’s Valley.',
    ),
    'move-wonderwing': move(
        'Kazooie’s feathers form a shield that makes Banjo invulnerable.',
        'Hold Z and press right C. It uses up gold feathers while it lasts.',
        'Bottles teaches it in Clanker’s Cavern.',
    ),
};

/** How to Play's entries before the moves, shown from the start. */
export const BK_HOW_TO_PLAY: readonly BkHowTo[] = [
    {
        id: 'controls',
        title: 'The controller',
        summary: 'What each button does before the special moves are learnt.',
        rows: [
            { label: 'Control Stick', detail: 'Walk, run or tiptoe, depending on how far you push it. It also steers in the water and the air.' },
            { label: 'A', detail: 'Jump. Hold it longer for more height.' },
            { label: 'B', detail: 'Attack. Banjo punches when he is still or moving slowly.' },
            { label: 'Z', detail: 'Crouch. Holding it with another button starts many special moves.' },
            { label: 'R', detail: 'Press once to bring the camera behind Banjo. Hold it to lock the camera there.' },
            { label: 'Top C', detail: 'See through Banjo’s eyes and look around with the stick. Press again to return.' },
            { label: 'Bottom C', detail: 'Switch between two camera distances.' },
            { label: 'Left and right C', detail: 'Turn the camera around Banjo.' },
            { label: 'Start', detail: 'Open the pause menu.' },
            { label: 'L', detail: 'Not used.' },
        ],
    },
    {
        id: 'collect',
        title: 'What to pick up',
        summary: 'The things scattered through the lair and the worlds.',
        rows: [
            { label: 'Jigsaw pieces', detail: 'Ten in each world, with a few more in the lair. They fill the pictures that open the way to new worlds.' },
            { label: 'Musical notes', detail: 'A hundred in each world. Totals open the numbered note doors. Notes start over when you go back into a world.' },
            { label: 'Honeycomb energy', detail: 'Restores a piece of Banjo’s energy bar. Beaten foes leave some, and a beehive gives three.' },
            { label: 'Empty honeycomb pieces', detail: 'Two hidden in each world. Six of them add a segment to the energy bar.' },
            { label: 'Blue eggs', detail: 'Kazooie’s ammunition, and a tool for many puzzles. Banjo can hold a hundred at most.' },
            { label: 'Red feathers', detail: 'Spent one at a time to flap in the air. Up to fifty can be carried.' },
            { label: 'Gold feathers', detail: 'Used up to shield Banjo from harm. Up to ten can be carried.' },
            { label: 'Mumbo tokens', detail: 'Skull-shaped coins that pay for Mumbo’s spells. A sign in his hut shows the price.' },
            { label: 'Jinjos', detail: 'Five little creatures are hidden in each world. Free all five for a jigsaw piece.' },
            { label: 'Extra lives', detail: 'Little golden figures of Banjo, tucked away in odd places.' },
        ],
    },
    {
        id: 'lair',
        title: 'Finding your way around the lair',
        summary: 'The doors, pads and cauldrons that link the worlds together.',
        rows: [
            {
                label: 'Jigsaw pictures',
                detail: 'Step onto the pad on the floor before it. A places one piece, Z places all you hold, and B leaves. A finished picture opens a way into a world.',
            },
            { label: 'Note doors', detail: 'The number carved over a door tells you the note total it wants. They lead to the inner rooms.' },
            { label: 'Warp cauldrons', detail: 'They come in pairs. Wake both, then jump into one to come out of the other.' },
            { label: 'Molehills', detail: 'Step up to one and press B to call Bottles for a lesson or a hint.' },
            { label: 'Spell books', detail: 'The witch dropped some of her magic books along the way. Finding one rewards you with magic that helps later.' },
            { label: 'Witch switches', detail: 'Each world has one. Stomp it from above and a jigsaw piece appears somewhere in the lair, so watch the cut scene.' },
        ],
    },
];
