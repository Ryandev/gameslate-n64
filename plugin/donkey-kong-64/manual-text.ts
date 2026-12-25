/*
 * The Ref manual's text (manual.ts wires when each entry shows), in our own words from the
 * sources the commit names; `gameslate-plugin overlap` finds no run of 6 or more words shared with
 * them. Names of characters, places, moves and enemies only; no game text, and none of the game's
 * costs (what B. Locker, Scoff and the shops ask: data-licensing.md, ruled 2026-12-06).
 */
import type { ReferenceRow } from '@gameslate/sdk';

/** A part of the story: DK Isles (the start), the seven levels and Hideout Helm, then the last battle. */
export type Dk64StoryStage =
    | 'dk-isles'
    | 'jungle-japes'
    | 'angry-aztec'
    | 'frantic-factory'
    | 'gloomy-galleon'
    | 'fungi-forest'
    | 'crystal-caves'
    | 'creepy-castle'
    | 'hideout-helm'
    | 'last-battle';

/** The four kongs to free, by their save item's id (`kong-<id>`). */
export type Dk64CagedKong = 'diddy' | 'lanky' | 'tiny' | 'chunky';

/**
 * When someone is first safe to name: from the start (the booklet's cast), once a part of the
 * story opens, once a kong is freed, or once the first Banana Fairy is photographed.
 */
export type Dk64Meeting = 'start' | Dk64StoryStage | `freed-${Dk64CagedKong}` | 'first-fairy';

export interface Dk64ManualText {
    readonly title: string;
    readonly summary: string;
    readonly notes: readonly string[];
}

/** A person, boss or enemy: a Where line and a one-line summary that names no level, kong or boss. */
export interface Dk64Person {
    readonly id: string;
    readonly title: string;
    readonly metIn: Dk64Meeting;
    readonly summary: string;
    readonly where: string;
    readonly notes?: readonly string[];
}

export interface Dk64HowTo {
    readonly id: string;
    readonly title: string;
    readonly summary?: string;
    readonly rows?: readonly ReferenceRow[];
    readonly notes?: readonly string[];
}

/** One kong's own kit: their shooter, instrument and Cranky's three potions, with the buttons. */
export interface Dk64KongKit {
    readonly title: string;
    readonly summary: string;
    readonly rows: readonly ReferenceRow[];
}

export const DK64_BACKSTORY: ReadonlyArray<{ readonly id: string } & Dk64ManualText> = [
    {
        id: 'island',
        title: 'A fortress that floats',
        summary: 'K. Rool has a weapon pointed at the Kongs’ island, and it isn’t working yet.',
        notes: ['The weapon is the Blast-o-Matic, and it rides on Crocodile Isle, the king’s mechanical island fortress. It got damaged before it could fire, and his Kremlings are mending it.'],
    },
    {
        id: 'raid',
        title: 'The Kongs are taken',
        summary: 'Until the gun is fixed, K. Rool wants Donkey Kong too busy to stop him.',
        notes: ['That is why the golden bananas are gone and Donkey Kong’s friends are locked up. Every banana and every Kong won back takes him a step nearer the gun.'],
    },
];

export const DK64_STORY: Readonly<Record<Dk64StoryStage, Dk64ManualText>> = {
    'dk-isles': {
        title: 'Home, and a first lesson',
        summary: 'Alone on the isles, Donkey Kong learns his first move and finds a friendly prisoner.',
        notes: [
            'You start as Donkey Kong alone, with no bananas and none of the other Kongs.',
            'Cranky’s lab is close by. The first move he teaches, the Simian Slam, is what the switch out of Donkey Kong’s corner of the isles needs.',
            'K. Lumsy, a huge Kremling caged on an island of his own, is on your side. Each boss key you bring him opens one of his locks, and when it opens he jumps for joy hard enough to open up another level.',
            'Talk to him to open the first level, Jungle Japes.',
        ],
    },
    'jungle-japes': {
        title: 'A first jungle',
        summary: 'The first level: one caged Kong, and the first boss key.',
        notes: [
            'Diddy Kong is the Kong to find here. Once he is out, the two can swap places at Tag Barrels.',
            'Funky and Cranky both trade in this level, so coins can be spent without leaving.',
            'A crate here turns Donkey Kong into Rambi, a rhino who charges through huts and crates.',
            'Troff ’n’ Scoff’s door leads to the boss, Army Dillo, who holds the first boss key.',
        ],
    },
    'angry-aztec': {
        title: 'Temples in the sand',
        summary: 'Two more Kongs to set loose, each from a temple of their own.',
        notes: [
            'Lanky and Tiny are both shut up in this level, in different temples.',
            'Klaptraps snap at the Kongs’ heels all over it.',
            'Diddy Kong is the one to send against the boss, Dogadon, a dragon that flies and spits fire.',
        ],
    },
    'frantic-factory': {
        title: 'Toys that bite back',
        summary: 'The last caged Kong is in the Kremlings’ toy factory.',
        notes: [
            'Let Chunky Kong out here and all five Kongs are together at last.',
            'Tiny Kong takes on the boss, Mad Jack, an oversized jack-in-the-box.',
        ],
    },
    'gloomy-galleon': {
        title: 'Under the lagoons',
        summary: 'A level spent mostly in the water, with a lighthouse that needs fixing.',
        notes: [
            'Lanky Kong can find a crate that makes him Enguarde, a swordfish, which helps with all the swimming.',
            'Puffer fish and starfish both hurt, so give them room.',
            'The fight with the boss, Puftoss, is Lanky Kong’s.',
        ],
    },
    'fungi-forest': {
        title: 'A forest that keeps time',
        summary: 'Day turns to night at a switch, and what you can reach changes with it.',
        notes: [
            'If a door here won’t open, it may only open at the other time of day: the switches on the clock at the centre swap one for the other.',
            'The giant mushroom has an inside worth climbing. After dark, watch for bats.',
            'Chunky Kong gets a turn against the desert’s flying boss, back for another round.',
        ],
    },
    'crystal-caves': {
        title: 'Frozen halls',
        summary: 'Icy caverns, igloos and cabins, with falling rocks overhead.',
        notes: [
            'The ceiling of Crystal Caves keeps shedding rocks; standing still is a bad idea.',
            'Challenges are hidden in its igloo and in each of its cabins, all through a cold, glittering cavern.',
            'Donkey Kong gets a rematch with the armoured boss from the jungle, who has learnt some new tricks.',
        ],
    },
    'creepy-castle': {
        title: 'A haunted keep',
        summary: 'A spooky castle of crypts, a ballroom, a museum and a library.',
        notes: [
            'Getting in starts with a climb up round the outside walls. Inside there are a ballroom, a museum and a library, and crypts underneath.',
            'Books come alive and flap about the halls.',
            'King Kut Out, a cardboard double of the king that keeps popping up in a new place, is the boss. Lanky Kong takes the first turn.',
        ],
    },
    'hideout-helm': {
        title: 'The last fortress',
        summary: 'K. Rool’s stronghold, where a clock runs from the moment you step in.',
        notes: [
            'The Blast-o-Matic itself is housed in here.',
            'The moment the Kongs enter, a timer starts running down; each blueprint they gave Snide along the way adds time to it.',
            'Every one of the five Kongs is needed, each to pass a challenge of their own.',
        ],
    },
    'last-battle': {
        title: 'The last keys',
        summary: 'With every key won, K. Lumsy is free and K. Rool has nowhere left to hide.',
        notes: [
            'K. Lumsy, out of his cage at last, is the one who brings the king within reach.',
            'All five Kongs are needed for the last fight, each taking a turn against K. Rool, Donkey Kong first.',
        ],
    },
};

export const DK64_PEOPLE: readonly Dk64Person[] = [
    {
        id: 'donkey-kong',
        title: 'Donkey Kong',
        metIn: 'start',
        summary: 'The leader of the Kongs, and the one you play first.',
        where: 'He starts at his tree house; later you can swap to him at a Tag Barrel.',
        notes: ['He gathers yellow bananas and coins.', 'His shooter fires coconuts, and he plays the bongos.'],
    },
    {
        id: 'cranky',
        title: 'Cranky Kong',
        metIn: 'start',
        summary: 'A grumpy old professor who sells potions that teach new moves.',
        where: 'His lab is near Donkey Kong’s tree house, and another stands in nearly every level.',
        notes: [
            'Some potions work anywhere; others need a pad or a barrel to work on.',
            'A Kong’s face on a pad or barrel means it is that Kong’s alone.',
        ],
    },
    {
        id: 'funky',
        title: 'Funky Kong',
        metIn: 'start',
        summary: 'Sells each Kong a shooter, ammo and upgrades.',
        where: 'His shop stands in nearly every level.',
        notes: ['Upgrades hold more ammo, add homing shots and fit a sniper scope.'],
    },
    {
        id: 'candy',
        title: 'Candy Kong',
        metIn: 'start',
        summary: 'Sells each Kong an instrument, and upgrades to match.',
        where: 'Her music shop stands in nearly every level.',
        notes: ['Playing an instrument clears nearby foes, but it uses up music energy; her headphones and her shop top it back up.'],
    },
    {
        id: 'wrinkly',
        title: 'Wrinkly Kong',
        metIn: 'start',
        summary: 'A ghostly Kong who gives hints from behind special doors.',
        where: 'Doors bearing her face stand in the level lobbies.',
        notes: ['Her hints are for when you are stuck.'],
    },
    {
        id: 'snide',
        title: 'Snide',
        metIn: 'start',
        summary: 'Trades blueprint pieces for golden bananas.',
        where: 'His HQ stands in each level and on DK Isles.',
        notes: [
            'He once worked for K. Rool and now helps the Kongs.',
            'Each level has Kremlings holding pieces of his blueprint, matched by hair colour to a Kong.',
        ],
    },
    {
        id: 'troff-n-scoff',
        title: "Troff 'n' Scoff",
        metIn: 'start',
        summary: 'The pair at every boss door: one small pig, and a hippo who must be fed.',
        where: 'Behind portals in the levels; every portal in a level leads to the same room.',
        notes: [
            'Troff the pig wants to unlock the boss’s door but can’t reach, so Scoff the hippo has to be fed bananas until he balances the scales.',
            'The bananas every Kong has gathered count together, and he wants more with each new level.',
        ],
    },
    {
        id: 'k-lumsy',
        title: 'K. Lumsy',
        metIn: 'start',
        summary: 'A huge Kremling on the Kongs’ side, caged on an island of his own.',
        where: 'His prison stands on an island across the water from Donkey Kong’s home.',
        notes: [
            'Every boss key is one lock off his cage, and each time his delight opens another level.',
        ],
    },
    {
        id: 'k-rool',
        title: 'King K. Rool',
        metIn: 'start',
        summary: 'The crocodile king behind the whole scheme.',
        where: 'Aboard his floating fortress, Crocodile Isle.',
        notes: ['An old enemy of the Kongs, back with a new fortress and a new weapon.'],
    },
    {
        id: 'diddy',
        title: 'Diddy Kong',
        metIn: 'freed-diddy',
        summary: 'A fast, agile chimp who flies by rocket barrel.',
        where: 'He was caged in the cliffs of Jungle Japes.',
        notes: ['He gathers red bananas and coins.', 'His shooter fires peanuts, and he plays the guitar.'],
    },
    {
        id: 'lanky',
        title: 'Lanky Kong',
        metIn: 'freed-lanky',
        summary: 'A clownish Kong whose long arms reach far.',
        where: 'He was locked in a temple in Angry Aztec.',
        notes: ['He gathers blue bananas and coins.', 'His shooter fires grapes, and he plays the trombone.'],
    },
    {
        id: 'tiny',
        title: 'Tiny Kong',
        metIn: 'freed-tiny',
        summary: 'Dixie’s younger sister, who can shrink and twirl her ponytails.',
        where: 'She was locked in another temple in Angry Aztec.',
        notes: ['She gathers purple bananas and coins.', 'Her shooter fires feathers, and she plays the saxophone.'],
    },
    {
        id: 'chunky',
        title: 'Chunky Kong',
        metIn: 'freed-chunky',
        summary: 'The big one: slow, strong and good at lifting.',
        where: 'He was caged high up in the Frantic Factory.',
        notes: ['He gathers green bananas and coins.', 'His shooter fires pineapples, and he plays the triangle.'],
    },
    {
        id: 'rambi',
        title: 'Rambi',
        metIn: 'jungle-japes',
        summary: 'Donkey Kong’s heavy charging form, with a horn for anything in the way.',
        where: 'An animal crate in Jungle Japes; only Donkey Kong can turn into him.',
        notes: ['His charge breaks things nothing else can, such as huts and wooden walls.'],
    },
    {
        id: 'enguarde',
        title: 'Enguarde',
        metIn: 'gloomy-galleon',
        summary: 'Lanky’s underwater form, with a pointed snout for prising chests open.',
        where: 'An animal crate in Gloomy Galleon; only Lanky Kong can turn into him.',
        notes: ['A good run up lets him leap out of the sea, to things a swimmer couldn’t get at.'],
    },
    {
        id: 'fairy-princess',
        title: 'The Banana Fairy Princess',
        metIn: 'first-fairy',
        summary: 'Rules the banana fairies and hands over the camera.',
        where: 'On Fairy Island, near DK Isles; Tiny Kong has to shrink to get inside.',
        notes: ['She gives the Kongs a camera for photographing her lost fairies, and a charged attack: hold B, then let go.'],
    },
];

/** Each level's boss once its part opens (the Levels entry already names it there), and the last fight. */
export const DK64_BOSSES: readonly Dk64Person[] = [
    {
        id: 'army-dillo',
        title: 'Army Dillo',
        metIn: 'jungle-japes',
        summary: 'A rolling, armoured boss that fires from cannons on his back.',
        where: 'Jungle Japes, through Troff ’n’ Scoff’s door; Donkey Kong fights him.',
        notes: ['The prize is a boss key, which K. Lumsy needs.'],
    },
    {
        id: 'dogadon',
        title: 'Dogadon',
        metIn: 'angry-aztec',
        summary: 'A flying boss that spits balls of fire.',
        where: 'Angry Aztec, through Troff ’n’ Scoff’s door; Diddy Kong fights him.',
        notes: ['The prize is a boss key, which K. Lumsy needs.'],
    },
    {
        id: 'mad-jack',
        title: 'Mad Jack',
        metIn: 'frantic-factory',
        summary: 'A jack-in-the-box that hops from square to square.',
        where: 'Frantic Factory, through Troff ’n’ Scoff’s door; Tiny Kong fights him.',
        notes: ['The prize is a boss key, which K. Lumsy needs.'],
    },
    {
        id: 'puftoss',
        title: 'Puftoss',
        metIn: 'gloomy-galleon',
        summary: 'The boss waiting at the end of the watery level.',
        where: 'Gloomy Galleon, through Troff ’n’ Scoff’s door; Lanky Kong fights him.',
        notes: ['The prize is a boss key, which K. Lumsy needs.'],
    },
    /* the rematches are titled apart: "Dogadon" in a title gated on a later level would read as naming the first entry */
    {
        id: 'dogadon-again',
        title: 'The forest rematch',
        metIn: 'fungi-forest',
        summary: 'A second bout with the fire-spitting flyer, with more tricks.',
        where: 'Fungi Forest, through Troff ’n’ Scoff’s door; Chunky Kong fights him.',
        notes: ['The prize is a boss key, which K. Lumsy needs.'],
    },
    {
        id: 'army-dillo-again',
        title: 'The cavern rematch',
        metIn: 'crystal-caves',
        summary: 'A second bout with the rolling boss, now with new tricks.',
        where: 'Crystal Caves, through Troff ’n’ Scoff’s door; Donkey Kong fights him.',
        notes: ['The prize is a boss key, which K. Lumsy needs.'],
    },
    {
        id: 'king-kut-out',
        title: 'King Kut Out',
        metIn: 'creepy-castle',
        summary: 'A lookalike of the king that keeps appearing in new places.',
        where: 'Creepy Castle, through Troff ’n’ Scoff’s door; Lanky Kong takes the first turn.',
        notes: ['The prize is a boss key, which K. Lumsy needs.'],
    },
    {
        id: 'k-rool-ring',
        title: 'K. Rool’s ring',
        metIn: 'last-battle',
        summary: 'The final match, with one round for each Kong.',
        where: 'In a ring reached once K. Lumsy is free; Donkey Kong goes first.',
        notes: ['Each Kong has a way of their own to hurt him.'],
    },
];

export const DK64_ENEMIES: readonly Dk64Person[] = [
    {
        id: 'gnawty',
        title: 'Gnawty',
        metIn: 'jungle-japes',
        summary: 'A small beaver that rushes at you.',
        where: 'Jungle Japes, in the tunnels and clearings.',
    },
    {
        id: 'kasplat',
        title: 'Kasplat',
        metIn: 'jungle-japes',
        summary: 'A Kremling carrying part of a plan that Snide wants back.',
        where: 'Every level has five, one for each Kong; the hair colour shows whose piece it is.',
        notes: ['Use the Kong whose colour it wears, then hand what it drops to Snide.'],
    },
    {
        id: 'klaptrap',
        title: 'Klaptrap',
        metIn: 'angry-aztec',
        summary: 'A snapping, crocodile-like pest that chases you.',
        where: 'Angry Aztec, and in many later places.',
    },
    {
        id: 'tomato',
        title: 'Tomato',
        metIn: 'fungi-forest',
        summary: 'Angry tomatoes that crowd round a worm’s apple.',
        where: 'Fungi Forest; Chunky Kong deals with them, once grown big.',
    },
    {
        id: 'bats',
        title: 'Bats',
        metIn: 'fungi-forest',
        summary: 'Night fliers that fill the dark; a shooter picks them off.',
        where: 'Fungi Forest, mostly after dark.',
    },
    {
        id: 'starfish',
        title: 'Starfish',
        metIn: 'gloomy-galleon',
        summary: 'Angry starfish that charge at swimmers.',
        where: 'Gloomy Galleon, under the water.',
        notes: ['Steer clear of them.'],
    },
    {
        id: 'puffer-fish',
        title: 'Puffer fish',
        metIn: 'gloomy-galleon',
        summary: 'Puffer fish that blow up if you swim too close.',
        where: 'Gloomy Galleon, in the water.',
    },
    {
        id: 'haunted-books',
        title: 'Haunted books',
        metIn: 'creepy-castle',
        summary: 'Books on the wing that hurt anyone who walks into them.',
        where: 'Creepy Castle, in the library and the halls leading to it.',
        notes: ['Donkey Kong gets past them with his Strong Kong potion.'],
    },
];

/** Shown from the start: the controller and what every kong can do. */
export const DK64_HOW_TO_PLAY: readonly Dk64HowTo[] = [
    {
        id: 'controls',
        title: 'The controller',
        summary: 'What each Nintendo 64 button does.',
        rows: [
            { label: 'Control Stick', detail: 'Moves your Kong; the further you push, the faster they go. It also moves the cursor in menus.', buttons: ['stick'], short: 'Move' },
            { label: 'A Button', detail: 'Jump. Keep it held for a higher jump.', buttons: ['A'], short: 'Jump' },
            { label: 'B Button', detail: 'Attack.', buttons: ['B'], short: 'Attack' },
            { label: 'B Button, with a shooter out', detail: 'Fire it.', buttons: ['B'], when: ['holding something'], short: 'Fire your shooter' },
            { label: 'Z Button', detail: 'Crouch. Most special moves start from a Z press.', buttons: ['Z'], short: 'Crouch' },
            { label: 'Z Button, on a Kong pad', detail: 'Triggers the pad’s move.', buttons: ['Z'], when: ['at the right spot'], short: 'Use a Kong pad' },
            { label: 'R Button', detail: 'Swings the camera back behind your Kong.', buttons: ['R'], short: 'Camera behind you' },
            { label: 'R Button, held', detail: 'Keep the camera there.', buttons: ['R'], when: ['held'], short: 'Keep the camera behind you' },
            { label: 'C Left, C Right', detail: 'Turn the camera to the left or to the right.', buttons: ['cleft', 'cright'], short: 'Turn the camera' },
            { label: 'C Up', detail: 'First-person view; look around with the stick.', buttons: ['cup'], short: 'First-person view' },
            { label: 'C Down', detail: 'Zoom the camera out, or back from first person.', buttons: ['cdown'], short: 'Zoom the camera out' },
            { label: 'START', detail: 'Pause, and open the status pages.', buttons: ['start'], short: 'Pause' },
            { label: 'Z + C Left', detail: 'Take out or put away your shooter.', buttons: ['cleft'], with: ['Z'], short: 'Shooter out or away' },
            { label: 'Z + C Left, in a barrel move', detail: 'End the move.', buttons: ['cleft'], with: ['Z'], short: 'End a barrel move' },
            { label: 'Z + C Up', detail: 'Play your instrument.', buttons: ['cup'], with: ['Z'], short: 'Play your instrument' },
            { label: 'Z + C Right', detail: 'Throw an orange.', buttons: ['cright'], with: ['Z'], short: 'Throw an orange' },
        ],
    },
    {
        id: 'moves',
        title: 'Moves every Kong knows',
        summary: 'Climbing, swimming and the jumps and attacks all the Kongs share.',
        rows: [
            { label: 'Climbing', detail: 'Leap at anything climbable (trees, vines, ladders, poles) and push the stick up or down.', buttons: ['stick'], when: ['at the right spot'], short: 'Climb' },
            { label: 'Swimming', detail: 'On the surface the stick paddles.', buttons: ['stick'], when: ['in water'], short: 'Paddle' },
            { label: 'Swimming faster', detail: 'On the surface, B gives extra speed.', buttons: ['B'], when: ['in water'], short: 'Swim faster' },
            { label: 'Diving', detail: 'Press Z to go under.', buttons: ['Z'], when: ['in water'], short: 'Dive' },
            { label: 'Quick stroke', detail: 'Below the surface, press A.', buttons: ['A'], when: ['in water'], short: 'Quick stroke underwater' },
            { label: 'Slow stroke', detail: 'Below the surface, press B.', buttons: ['B'], when: ['in water'], short: 'Slow stroke underwater' },
            { label: 'Running attack', detail: 'Run, then press B.', buttons: ['B'], when: ['running'] },
            { label: 'Jumping attack', detail: 'Jump, then hit B while airborne.', buttons: ['B'], when: ['in the air'] },
            { label: 'Backflip', detail: 'Press A while crouching.', buttons: ['A'], when: ['crouching'] },
            { label: 'Long jump', detail: 'Sprint, then tap Z and A in quick succession.', buttons: ['A'], when: ['running'], short: 'Long jump: Z, then A' },
            { label: 'Simian Slam', detail: 'Jump, then press Z in the air. It squashes foes and presses switches bearing a Kong’s face; Cranky teaches it first.', buttons: ['Z'], when: ['in the air'] },
        ],
    },
    {
        id: 'tag',
        title: 'Switching Kongs',
        summary: 'Tag Barrels swap you to any Kong you have freed.',
        notes: [
            'Tag Barrels stand around every level. Jump in, then pick a Kong with the stick and A.',
            'Each Kong can do things the others can’t, so every one of them is needed.',
        ],
    },
    {
        id: 'potions',
        title: 'Cranky’s potions',
        summary: 'Potions that teach moves; some need a pad or a barrel.',
        notes: [
            'Cranky sells his potions for coins. Each Kong has three of their own.',
            'A pad move: stand on the pad with your Kong’s face and press Z.',
            'A barrel move: jump into the barrel with your Kong’s face. It runs on Crystal Coconuts, and the move ends when they do.',
            'A special move can be used at any time, by its button press.',
        ],
    },
    {
        id: 'shooters',
        title: 'Funky’s shooters',
        summary: 'Each Kong’s shooter hits switches and foes from a distance.',
        notes: [
            'Funky sells every Kong a different shooter, and each one fires its own kind of fruit.',
            'Ammo comes from supply crates in the levels, and from Funky himself.',
            'Press Z + C Left to take it out, B to fire, and C Up to look through the sights, moving them with the stick. Press Z + C Left again to put it away.',
            'Many switches show a fruit and answer only to that Kong’s shooter.',
        ],
    },
    {
        id: 'instruments',
        title: 'Candy’s instruments',
        summary: 'Each Kong’s instrument opens things on music pads or scares off foes.',
        notes: [
            'Candy sells every Kong a different instrument.',
            'Stand on a music pad showing your Kong’s instrument, hold Z, and press C Up to play it. Something nearby then opens or changes.',
            'Playing it away from a pad clears foes close by, at the cost of music energy. Candy’s headphones in the levels, and her shop, refill it.',
        ],
    },
    {
        id: 'collect',
        title: 'What to collect',
        summary: 'The prizes that fill the levels, and who can take them.',
        rows: [
            { label: 'Golden bananas', detail: 'The main prize. You need plenty to open the way into new levels.' },
            { label: 'Bananas', detail: 'One colour per Kong: green is Chunky’s and blue is Lanky’s, with purple for Tiny, red for Diddy and yellow for Donkey Kong. They are food for Troff ’n’ Scoff.' },
            { label: 'Banana Bunch Coins', detail: 'The same five colours. They pay for Cranky’s, Funky’s and Candy’s goods.' },
            { label: 'Oranges', detail: 'Carry them, then lob one with Z + C Right. They burst like grenades, even on tough Kremlings.' },
            { label: 'Crystal Coconuts', detail: 'Power the barrel moves.' },
            { label: 'Melons', detail: 'Slices of melon are your health. Beaten foes and melon crates give them back.' },
            { label: 'Blueprints', detail: 'Held by Kremlings, five to a level. Snide pays a golden banana for each one.' },
            { label: 'Boss keys', detail: 'One for each padlock on K. Lumsy’s cage; beating a boss wins one.' },
            { label: 'Banana medals', detail: 'Gather enough of your Kong’s bananas in one level and you earn a medal.' },
            { label: 'Battle crowns', detail: 'Awarded for coming out on top in a Kremling arena.' },
            { label: 'Banana fairies', detail: 'Hidden around the levels, and worth the search.' },
            { label: 'Rareware and Nintendo coins', detail: 'Two rare coins tucked away where only a skilled player finds them.' },
        ],
    },
    {
        id: 'getting-around',
        title: 'Getting around',
        summary: 'Gateways, pads and barrels you will meet in the levels.',
        rows: [
            { label: 'DK portals', detail: 'Portals in each lobby that take you into the level, and back.' },
            { label: 'Wrinkly doors', detail: 'In the lobbies; hints from Wrinkly are behind them.' },
            { label: 'Tag Barrels', detail: 'Swap to another Kong you have freed.' },
            { label: 'Bananaport pads', detail: 'Pads come in numbered pairs; once both are found, press Z on one to arrive at its twin.', buttons: ['Z'], when: ['at the right spot'], short: 'Use a Bananaport' },
            { label: 'Kong pads and barrels', detail: 'Cranky’s pads (press Z on them) and barrels (jump in) carry a Kong’s face, and work for that Kong.' },
            { label: 'Animal crates', detail: 'A crate that turns whoever enters it into an animal friend.' },
            { label: 'Troff ’n’ Scoff portals', detail: 'Several to a level, all leading to the same room by the boss’s door.' },
            { label: 'Battle arena pads', detail: 'A pad that, with a press of Z, takes you to a fighting arena run by Kremlings.', buttons: ['Z'], when: ['at the right spot'], short: 'Enter a battle arena' },
            { label: 'Music pads', detail: 'Show an instrument; play the right one on it.' },
        ],
    },
];

/** The camera, once the first fairy is photographed (the Princess hands it over). */
export const DK64_CAMERA: Dk64HowTo = {
    id: 'camera',
    title: 'Photographing fairies',
    summary: 'The camera that finds the lost banana fairies.',
    rows: [
        { label: 'Bring the camera out', detail: 'Z + C Down.', buttons: ['cdown'], with: ['Z'] },
        { label: 'Take the shot', detail: 'Aim with the stick, then press B.', buttons: ['B'], when: ['aiming'], short: 'Take a photo' },
    ],
    notes: [
        'Camera film turns up in the levels. Photographed fairies unlock bonus features outside the adventure.',
    ],
};

/** Each kong's kit: Donkey Kong's from the start, the others' once freed. */
export const DK64_KONG_KITS: Readonly<Record<'dk' | Dk64CagedKong, Dk64KongKit>> = {
    dk: {
        title: 'Playing as Donkey Kong',
        summary: 'A shooter, bongos and three potions, one of them for levers.',
        rows: [
            { label: 'Coconut Shooter', detail: 'Funky’s shooter for him; it fires coconuts. Z + C Left to take it out, B to fire.' },
            { label: 'Bongo Blast', detail: 'Candy’s bongos. Z + C Up to play them.' },
            { label: 'Baboon Blast', detail: 'A pad move: stand on a Donkey Kong pad and press Z to be launched into a course of barrel cannons.', buttons: ['Z'], when: ['at the right spot'] },
            { label: 'Strong Kong', detail: 'A barrel move: jump into a Donkey Kong barrel to walk through danger unharmed while the Crystal Coconuts last. Z + C Left ends it.' },
            { label: 'Gorilla Grab', detail: 'A special move: beside a lever, press B to haul it.', buttons: ['B'], when: ['at the right spot'] },
        ],
    },
    diddy: {
        title: 'Playing as Diddy Kong',
        summary: 'A shooter, a guitar and three potions for charging, flying and bouncing.',
        rows: [
            { label: 'Peanut Popgun', detail: 'Funky’s shooters for him; they fire peanuts. Z + C Left to take them out, B to fire.' },
            { label: 'Guitar Gazump', detail: 'Candy’s guitar. Z + C Up to play it.' },
            { label: 'Chimpy Charge', detail: 'A special move: hold Z, then press B to charge into gongs and switches.', buttons: ['B'], with: ['Z'] },
            { label: 'Rocketbarrel Boost', detail: 'A barrel move: jump into a Diddy barrel to fly while the Crystal Coconuts last. Z + C Left ends it.' },
            { label: 'Simian Spring', detail: 'A pad move: stand on a Diddy pad and press Z to bounce high on his tail.', buttons: ['Z'], when: ['at the right spot'] },
        ],
    },
    lanky: {
        title: 'Playing as Lanky Kong',
        summary: 'A shooter, a trombone and three potions for slopes, floating and sprinting.',
        rows: [
            { label: 'Grape Shooter', detail: 'Funky’s shooter for him; it fires grapes. Z + C Left to take it out, B to fire.' },
            { label: 'Trombone Tremor', detail: 'Candy’s trombone. Z + C Up to play it.' },
            { label: 'OrangStand', detail: 'A special move: press Z then B, and keep Z held to walk on his hands up steep slopes.', buttons: ['B'], with: ['Z'] },
            { label: 'Baboon Balloon', detail: 'A pad move: stand on a Lanky pad and press Z to float up for a short while.', buttons: ['Z'], when: ['at the right spot'] },
            { label: 'OrangSprint', detail: 'A barrel move: jump into a Lanky barrel to run on his hands at speed while the Crystal Coconuts last.' },
        ],
    },
    tiny: {
        title: 'Playing as Tiny Kong',
        summary: 'A shooter, a saxophone and three potions for shrinking, gliding and warping.',
        rows: [
            { label: 'Feather Bow', detail: 'Funky’s shooter for her; it fires feathers. Z + C Left to take it out, B to fire.' },
            { label: 'Saxophone Slam', detail: 'Candy’s saxophone. Z + C Up to play it.' },
            { label: 'Mini-Monkey', detail: 'A barrel move: jump into a Tiny barrel to shrink and fit through tiny gaps while the Crystal Coconuts last. Z + C Left ends it.' },
            { label: 'Pony Tail Twirl', detail: 'A special move: jump, then press and hold A in the air to glide down slowly on her twirling ponytails.', buttons: ['A'], when: ['held', 'in the air'] },
            { label: 'Monkeyport', detail: 'A pad move: stand on a Tiny pad and press Z to jump to another Tiny pad.', buttons: ['Z'], when: ['at the right spot'] },
        ],
    },
    chunky: {
        title: 'Playing as Chunky Kong',
        summary: 'A shooter, a triangle and three potions for growing, punching and vanishing.',
        rows: [
            { label: 'Pineapple Launcher', detail: 'Funky’s shooter for him; it fires pineapples. Z + C Left to take it out, B to fire.' },
            { label: 'Triangle Trample', detail: 'Candy’s triangle. Z + C Up to play it.' },
            { label: 'Hunky Chunky', detail: 'A barrel move: jump into a Chunky barrel to grow huge and shift bigger things while the Crystal Coconuts last.' },
            { label: 'Primate Punch', detail: 'A special move: hold Z, then press B for a punch that breaks weak walls and flattens most foes.', buttons: ['B'], with: ['Z'] },
            { label: 'Gorilla Gone', detail: 'A pad move: stand on a Chunky pad and press Z to turn invisible.', buttons: ['Z'], when: ['at the right spot'] },
        ],
    },
};
