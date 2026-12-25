/*
 * The Ref manual's text (manual.ts wires when each entry shows), in our own words from the
 * sources the commit names; `gameslate-plugin overlap` finds no run of 6 or more words shared with
 * them. Names of characters, places, moves and enemies only; no game text.
 */
import type { ReferenceRow } from '@gameslate/sdk';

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
    /** how it is done, a row for each use of a button */
    readonly rows: readonly ReferenceRow[];
    readonly where: string;
}

export interface BkHowTo {
    readonly id: string;
    readonly title: string;
    readonly summary?: string;
    readonly rows?: readonly ReferenceRow[];
    readonly notes?: readonly string[];
}

export const BK_BACKSTORY: ReadonlyArray<{ readonly id: string } & BkManualText> = [
    {
        id: 'witch',
        title: 'A witch who wants a prettier face',
        summary: 'Gruntilda can’t bear that someone is better looking, so she plans to take their looks.',
        notes: [
            'The someone is Tooty, Banjo’s little sister, and a machine up in the witch’s lair is meant to move Tooty’s looks over to Gruntilda.',
        ],
    },
    {
        id: 'kidnap',
        title: 'Tooty is carried off',
        summary: 'The witch makes off with Tooty, and the bear and the bird set out to fetch her back.',
        notes: [
            'It happens while Banjo is fast asleep at home. Tooty was out talking to her mole friend when the witch dropped out of the sky and flew off with her.',
            'Kazooie has to shake him awake from inside the backpack before the two of them can set off up the mountain.',
        ],
    },
];

export const BK_STORY: Readonly<Record<BkStoryStage, BkManualText>> = {
    'spiral-mountain': {
        title: 'Training on the home mountain',
        summary: 'Before the lair, Bottles makes sure Banjo knows his moves.',
        notes: [
            'This is the place to learn. Bottles lives in the molehills dotted about; stand by one and press B, and he comes out with the next lesson.',
            'Some honeycomb pieces are tucked away on the slopes as well, and finding them makes Banjo’s energy bar longer.',
            'The path winds up to the top, and Bottles meets you there to check you are ready before you head into the witch’s lair.',
        ],
    },
    mm: {
        title: 'The shaman’s mountain',
        summary: 'The first world, and the first of Mumbo’s spells.',
        notes: [
            'Bottles teaches three moves here.',
            'Mumbo’s skull-faced hut is up in the village; his termite spell is what gets the pair inside the big termite mound.',
            'Oranges matter on this mountain: Conga the gorilla throws them, and Chimpy the monkey wants one.',
        ],
    },
    ttc: {
        title: 'The beach of crabs and sharks',
        summary: 'Where Banjo and Kazooie first learn to fly.',
        notes: [
            'Bottles’ two lessons here are flying and the springy jump.',
            'Keep swims short: Snacker the shark goes after anyone in deep water.',
            'Captain Blubber wants his gold back, and Nipper the hermit crab picks a fight close to where Banjo lands.',
        ],
    },
    cc: {
        title: 'The rusty pipe works',
        summary: 'Long swims, and a machine at the heart of it all to set loose.',
        notes: [
            'Watch the air meter: much of this world is spent below the surface.',
            'The machine is Clanker, chained down in the big pool, and freeing him is one of the jobs here.',
            'Bottles has a lesson here too.',
        ],
    },
    bgs: {
        title: 'The murky swamp',
        summary: 'Banjo can’t swim here, so Kazooie does the walking.',
        notes: [
            'Bottles teaches the boots that let Kazooie wade across the swamp water; Banjo in it gets bitten.',
            'Mumbo’s spell in this world is the crocodile, which fits where a bear can’t.',
            'Tiptup’s choir sings inside Tanktup the turtle, and Mr. Vile wants an eating contest.',
        ],
    },
    fp: {
        title: 'The icy slopes',
        summary: 'An ice world where the water hurts and a walrus spell helps.',
        notes: [
            'Mumbo’s walrus can swim in the lake that Banjo can’t, and Wozza, a walrus in an ice cave, only trusts his own kind.',
            'Boggy, a polar bear, is up for a race, and the Twinklies need guarding on their way to the tree.',
        ],
    },
    gv: {
        title: 'The scorching desert',
        summary: 'Lots of timed tasks, so this is where the running shoes come in.',
        notes: [
            'Bottles teaches the running shoes here.',
            'Gobi the camel, Trunker the palm and Jinxy the sphinx each need something from the pair.',
        ],
    },
    mmm: {
        title: 'The haunted house at night',
        summary: 'Mumbo’s pumpkin spell is the key to this world.',
        notes: [
            'The pumpkin is small enough for the pipes and holes a bear can’t use.',
            'Motzand wants tunes copied on the church organ, and Napper, a ghost, has to stay asleep while you search his room.',
        ],
    },
    rbb: {
        title: 'The ship in the harbour',
        summary: 'Gruntilda’s own ship, with funnels to scale and engines that do not like visitors.',
        notes: [
            'Oil slicks the water of the harbour where it is moored. Search the funnels, the propellers and the engine room.',
        ],
    },
    ccw: {
        title: 'The giant tree through the seasons',
        summary: 'One place, four visits: come back as the year turns.',
        notes: [
            'Each season has its own door. A job started in one season often finishes in a later one.',
            'Nabnut, Eyrie and Gnawty each need help at some point in the year.',
            'Come in spring to find Mumbo, who sells the bee spell.',
        ],
    },
    'furnace-fun': {
        title: 'The witch’s game show',
        summary: 'Behind the 765 note door, Tooty is the prize in a quiz about the witch.',
        notes: [
            'Get it right and Tooty goes free; get it wrong and it is the bear and the bird who suffer.',
            'Brentilda’s gossip about her sister, collected all through the lair, is the answer key.',
        ],
    },
    'last-climb': {
        title: 'Back up the lair',
        summary: 'Tooty is safe, but the witch got away, so it’s back into the lair and up to the roof.',
        notes: [
            'The job isn’t done while Gruntilda is still loose at the top of her lair.',
            'Doors wanting huge numbers of notes, and one last picture, stand in the way.',
            'Dingpot gives the final lift to the roof.',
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
    person('tooty', 'spiral-mountain', 'Tooty', 'Banjo’s little sister, and the reason he sets out at all.', 'Spiral Mountain, then the witch’s lair', [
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
    person('chimpy', 'mm', 'Chimpy, the monkey', 'A small monkey on the hill, hoping someone brings him fruit.', 'Mumbo’s Mountain, near Conga’s tree'),
    person('brentilda', 'ttc', 'Brentilda, the good sister', 'Gruntilda’s kind sister, who loves to share gossip about the witch.', 'Alcoves around the lair', [
        'Write down what she tells you: it matters much later.',
    ]),
    person('blubber', 'ttc', 'Captain Blubber, the pirate hippo', 'A ship’s captain who has lost his gold and wants it back.', 'Treasure Trove Cove, aboard the Salty Hippo', [
        'Some of his gold lies in the ship, and the rest is under the water.',
    ]),
    person('nipper', 'ttc', 'Nipper, the hermit crab', 'A crab far too big for the beach, very protective of his shell.', 'Treasure Trove Cove, on the beach near where you arrive', [
        'Strike at his face in the pause after his claws go still.',
    ]),
    person('clanker', 'cc', 'Clanker, the trash compactor', 'A huge machine held down by a chain in the big pool.', 'Clanker’s Cavern, in the main pool', [
        'The witch’s rubbish goes into him.',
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
        'He tucks in any foot Banjo jumps on.',
    ]),
    person('boggy', 'fp', 'Boggy, the polar bear', 'A bear who loves sledge races and challenges you to them.', 'Freezeezy Peak, on the slopes', [
        'There is a race on a sledge and another on foot.',
    ]),
    person('wozza', 'fp', 'Wozza, the walrus', 'A shy one who keeps to his cave and only trusts his own kind.', 'Freezeezy Peak, in an ice cave'),
    person('gobi', 'gv', 'Gobi, the camel', 'A camel who wanders the valley; his water matters to more than one task.', 'Gobi’s Valley, around the oasis', [
        'He moves about the valley, so you will meet him more than once.',
    ]),
    person('trunker', 'gv', 'Trunker, the palm tree', 'A thirsty palm that shoots upward when it is watered.', 'Gobi’s Valley, at the oasis', [
        'Gobi has to spit up the water for him.',
    ]),
    person('jinxy', 'gv', 'Jinxy, the sphinx', 'A giant sphinx who sneezes when eggs go up his nose.', 'Gobi’s Valley'),
    person('motzand', 'mmm', 'Motzand, the organist', 'A ghost at the keyboard; copy the notes he plays.', 'Mad Monster Mansion, in the church', [
        'Each tune he plays is one to repeat on the keys.',
    ]),
    person('napper', 'mmm', 'Napper, the sleeper', 'A sleeping ghost who wakes when he hears your steps.', 'Mad Monster Mansion, in the mansion', [
        'Stay off his creaky floor.',
    ]),
    person('nabnut', 'ccw', 'Nabnut, the squirrel', 'A squirrel who needs his acorns found before winter.', 'Click Clock Wood, in a house in the tree'),
    person('eyrie', 'ccw', 'Eyrie, the eagle', 'A young bird in a nest who needs feeding.', 'Click Clock Wood, in the nest high in the tree', [
        'He grows up over the four seasons.',
    ]),
    person('gnawty', 'ccw', 'Gnawty, the beaver', 'His home has a rock wedged in its door.', 'Click Clock Wood, in a lodge by the pond'),
    person('dingpot', 'last-climb', 'Dingpot, the cauldron', 'A cauldron that launches you up to the lair’s roof.', 'Gruntilda’s lair, in the chambers near the top', [
        'He gives the lift once you are ready for the fight.',
    ]),
];

/** Enemies, each in the part of the story it is first met in. */
export const BK_ENEMIES: readonly BkPerson[] = [
    person('snippet', 'ttc', 'Snippet, the crab', 'A small red nipper on the sand.', 'Treasure Trove Cove, on the beach', [
        'A stomp from above deals with a slow crab.',
    ]),
    person('snacker', 'ttc', 'Snacker, the shark', 'He circles the island and goes for anyone in the water.', 'Treasure Trove Cove, in the sea around the island'),
    person('shrapnel', 'ttc', 'Shrapnel, the mine', 'A big mine drifting in a pool high on the island.', 'Treasure Trove Cove, in the pool up the hillside', [
        'Dive down quickly and keep clear of it.',
    ]),
    person('mutie-snippet', 'cc', 'Mutie Snippet, the mutant crab', 'A mutant crab that lurks in a chamber off the main pool.', 'Clanker’s Cavern, in a side chamber', [
        'A stomp from above cracks their shells.',
    ]),
    person('flibbit', 'bgs', 'Flibbit, the frog', 'A swamp frog that hops at anyone who comes near.', 'Bubblegloop Swamp'),
    person('twinkly-muncher', 'fp', 'Twinkly Muncher, the light-eater', 'A green, hungry gobbler that goes after the Twinklies on the ramp.', 'Freezeezy Peak, around the big tree', [
        'Knock them down before they reach the Twinklies.',
    ]),
];

/** Mumbo's spells, by FORMS' slug (progress.ts). */
export const BK_FORMS: Readonly<Record<'termite' | 'crocodile' | 'walrus' | 'pumpkin' | 'bee', BkForm>> = {
    termite: {
        title: 'The termite',
        metIn: 'mm',
        summary: 'Small enough to crawl inside a mound, and sure-footed on steep ground.',
        where: 'Mumbo’s hut in the village at the top of the first mountain',
        notes: ['It can walk up steep slopes and go inside the termite mound.'],
    },
    crocodile: {
        title: 'The crocodile',
        metIn: 'bgs',
        summary: 'Small, scaly and able to squeeze into tight spots.',
        where: 'Mumbo’s hut at the end of the maze in Bubblegloop Swamp',
        notes: ['It slips through the nostrils of the giant crocodile and other tight passages.'],
    },
    walrus: {
        title: 'The walrus',
        metIn: 'fp',
        summary: 'Thick-skinned enough for freezing water.',
        where: 'Mumbo’s hut on Freezeezy Peak',
        notes: ['The icy lake doesn’t hurt it, so it can swim where Banjo can’t.'],
    },
    pumpkin: {
        title: 'The pumpkin',
        metIn: 'mmm',
        summary: 'Round, orange and harmless.',
        where: 'Mumbo’s hut beside the mansion in Mad Monster Mansion',
        notes: ['It cannot attack, but it rolls through pipes and holes too small for a bear.'],
    },
    bee: {
        title: 'The bee',
        metIn: 'ccw',
        summary: 'A buzzing flyer that needs no feathers.',
        where: 'Mumbo’s hut in Click Clock Wood, in spring',
        notes: ['Flying as a bee uses up no red feathers.'],
    },
};

const move = (summary: string, rows: readonly ReferenceRow[], where: string): BkMoveText => ({ summary, rows, where });

/** Each learnt move's text, by source.ts's MOVES id. */
export const BK_MOVES: Readonly<Record<string, BkMoveText>> = {
    'move-barge': move(
        'A shoulder charge that bashes armoured foes and smashes obstacles.',
        [
            { label: 'How', detail: 'Hold Z, then press B.', buttons: ['B'], with: ['Z'] },
        ],
        'Bottles teaches it on Spiral Mountain.',
    ),
    'move-beak-bomb': move(
        'A missile-fast strike for Kazooie, used only in the air.',
        [
            { label: 'How', detail: 'While flying, press B. Each use costs one red feather.', buttons: ['B'], when: ['flying'] },
        ],
        'Bottles teaches it on Freezeezy Peak.',
    ),
    'move-beak-buster': move(
        'A slam from the air that pounds switches and smashes things below.',
        [
            { label: 'How', detail: 'Jump, then press Z in mid-air. It also works during flight.', buttons: ['Z'], when: ['in the air'] },
        ],
        'Bottles teaches it on Mumbo’s Mountain.',
    ),
    'move-claw-swipe': move(
        'Banjo’s quick punch.',
        [
            { label: 'How', detail: 'Press B while standing still or moving slowly.', buttons: ['B'], when: ['standing still'] },
        ],
        'Bottles teaches it.',
    ),
    'move-climb': move(
        'Scrambles up trees, poles and pipes.',
        [
            { label: 'How', detail: 'Jump onto it, then push the Control Stick up or down.', buttons: ['stick'], when: ['at the right spot'] },
            { label: 'Let go', detail: 'Press A.', buttons: ['A'], when: ['at the right spot'], short: 'Let go of a tree or pole' },
        ],
        'Bottles teaches it on Spiral Mountain.',
    ),
    'move-eggs': move(
        'Kazooie fires blue eggs at enemies and switches.',
        [
            { label: 'Ahead', detail: 'Hold Z, then press top C.', buttons: ['cup'], with: ['Z'], short: 'Fire eggs ahead' },
            { label: 'Backwards', detail: 'Hold Z, then press bottom C.', buttons: ['cdown'], with: ['Z'], short: 'Fire eggs backwards' },
        ],
        'Bottles teaches it on Mumbo’s Mountain.',
    ),
    'move-feathery-flap': move(
        'A second flap of the wings in mid-air for extra distance.',
        [
            { label: 'How', detail: 'Press A to jump, then A again in the air.', buttons: ['A'], when: ['in the air'] },
            { label: 'Slow the drop', detail: 'Hold A while falling.', buttons: ['A'], when: ['held', 'in the air'] },
        ],
        'Bottles teaches it on Spiral Mountain.',
    ),
    'move-flap-flip': move(
        'A somersault that lifts Banjo to ledges a normal jump can’t reach.',
        [
            { label: 'How', detail: 'Hold Z to crouch, then press A. Hold A longer to go higher, and steer with the stick.', buttons: ['A'], with: ['Z'] },
        ],
        'Bottles teaches it on Spiral Mountain.',
    ),
    'move-flight': move(
        'Takes off from a red pad to fly, using red feathers.',
        [
            { label: 'Take off', detail: 'Stand on a Flight Pad and press A.', buttons: ['A'], when: ['at the right spot'] },
            { label: 'Steer', detail: 'Use the stick.', buttons: ['stick'], when: ['flying'], short: 'Steer in flight' },
            { label: 'Turn sharply', detail: 'Use R.', buttons: ['R'], when: ['flying'] },
            { label: 'Flap higher', detail: 'Press A in flight.', buttons: ['A'], when: ['flying'] },
        ],
        'Bottles teaches it in Treasure Trove Cove.',
    ),
    'move-jump-higher': move(
        'Holding the jump button carries Banjo higher.',
        [
            { label: 'How', detail: 'Hold A during a jump.', buttons: ['A'], when: ['held'] },
        ],
        'Bottles teaches it on Spiral Mountain.',
    ),
    'move-rat-a-tat-rap': move(
        'Kazooie pecks rapidly while Banjo hops, hitting foes above and at a distance.',
        [
            { label: 'How', detail: 'Press A to jump, then B in mid-air.', buttons: ['B'], when: ['in the air'] },
        ],
        'Bottles teaches it on Spiral Mountain.',
    ),
    'move-roll': move(
        'A running tumble that knocks enemies over.',
        [
            { label: 'How', detail: 'Get up to speed, then press B.', buttons: ['B'], when: ['running'] },
        ],
        'Bottles teaches it.',
    ),
    'move-shock-jump': move(
        'A huge leap from a green pad.',
        [
            { label: 'How', detail: 'Stand on a Shock Spring pad and hold A. Steer in the air, and let go of A early for a lower jump.', buttons: ['A'], when: ['held', 'at the right spot'] },
        ],
        'Bottles teaches it in Treasure Trove Cove.',
    ),
    'move-wading-boots': move(
        'Boots that carry Banjo across harmful water or ground for a while.',
        [
            { label: 'Put them on', detail: 'Walk up to a pair.' },
            { label: 'Take them off early', detail: 'Press B.', buttons: ['B'], short: 'Take the boots off early' },
        ],
        'Bottles explains them near the start of Bubblegloop Swamp.',
    ),
    'move-dive': move(
        'Banjo goes under the surface to swim.',
        [
            { label: 'How', detail: 'In deep water, press B.', buttons: ['B'], when: ['in water'] },
            { label: 'Swim below', detail: 'A kicks at a steady pace.', buttons: ['A'], when: ['in water'], short: 'Kick underwater' },
            { label: 'Go faster below', detail: 'B gives a boost from Kazooie.', buttons: ['B'], when: ['in water'], short: 'Swim faster underwater' },
        ],
        'Bottles teaches it on Spiral Mountain.',
    ),
    'move-talon-trot': move(
        'Kazooie carries Banjo at speed and up steeper slopes.',
        [
            { label: 'How', detail: 'Hold Z, then press a C button, and keep Z held to keep trotting.', buttons: ['C'], with: ['Z'] },
        ],
        'Bottles teaches it on Mumbo’s Mountain.',
    ),
    'move-turbo-talon': move(
        'A burst of speed from a pair of running shoes.',
        [
            { label: 'Put them on', detail: 'Step into the shoes. It runs out by itself.' },
            { label: 'Stop early', detail: 'Press B.', buttons: ['B'], short: 'Stop the shoes early' },
        ],
        'Bottles teaches it in Gobi’s Valley.',
    ),
    'move-wonderwing': move(
        'Kazooie’s feathers form a shield that makes Banjo invulnerable.',
        [
            { label: 'How', detail: 'Hold Z and press right C. It uses up gold feathers while it lasts.', buttons: ['cright'], with: ['Z'] },
        ],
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
            { label: 'Control Stick', detail: 'Walk, run or tiptoe, depending on how far you push it. It also steers in the water and the air.', buttons: ['stick'], short: 'Walk, run or tiptoe' },
            { label: 'A', detail: 'Jump. Hold it longer for more height.', buttons: ['A'], short: 'Jump' },
            { label: 'B', detail: 'Attack. Banjo punches when he is still or moving slowly.', buttons: ['B'], short: 'Attack' },
            { label: 'Z', detail: 'Crouch. Holding it with another button starts many special moves.', buttons: ['Z'], short: 'Crouch' },
            { label: 'R', detail: 'Press once to bring the camera behind Banjo.', buttons: ['R'], short: 'Camera behind Banjo' },
            { label: 'R, held', detail: 'Lock the camera there.', buttons: ['R'], when: ['held'], short: 'Lock the camera' },
            { label: 'Top C', detail: 'See through Banjo’s eyes and look around with the stick. Press again to return.', buttons: ['cup'], short: 'Look around' },
            { label: 'Bottom C', detail: 'Switch between two camera distances.', buttons: ['cdown'], short: 'Camera distance' },
            { label: 'Left and right C', detail: 'Turn the camera around Banjo.', buttons: ['cleft', 'cright'], short: 'Turn the camera' },
            { label: 'Start', detail: 'Open the pause menu.', buttons: ['start'], short: 'Open the pause menu' },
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
            { label: 'Jigsaw pictures', detail: 'Step onto the pad on the floor before it. A finished picture opens a way into a world.' },
            { label: 'Place one jigsaw piece', detail: 'On that pad, press A.', buttons: ['A'], when: ['at the right spot'] },
            { label: 'Place all you hold', detail: 'On that pad, press Z.', buttons: ['Z'], when: ['at the right spot'], short: 'Place every jigsaw piece' },
            { label: 'Leave a picture', detail: 'On that pad, press B.', buttons: ['B'], when: ['at the right spot'] },
            { label: 'Note doors', detail: 'The number carved over a door tells you the note total it wants. They lead to the inner rooms.' },
            { label: 'Warp cauldrons', detail: 'They come in pairs. Wake both, then jump into one to come out of the other.' },
            { label: 'Molehills', detail: 'Step up to one and press B to call Bottles for a lesson or a hint.', buttons: ['B'], when: ['at the right spot'], short: 'Call Bottles' },
            { label: 'Spell books', detail: 'The witch dropped some of her magic books along the way. Finding one rewards you with magic that helps later.' },
            { label: 'Witch switches', detail: 'Each world has one. Stomp it from above and a jigsaw piece appears somewhere in the lair, so watch the cut scene.' },
        ],
    },
];
