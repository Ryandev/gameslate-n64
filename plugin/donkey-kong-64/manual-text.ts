/*
 * The Ref manual's text (manual.ts wires when each entry shows), in our own words from the
 * sources the commit names; `gameslate-plugin overlap` finds no run of 6 or more words shared with
 * them. Names of characters, places, moves and enemies only; no game text, and none of the game's
 * costs (what B. Locker, Scoff and the shops ask: data-licensing.md, ruled 2026-12-06).
 */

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
    readonly rows?: ReadonlyArray<{ readonly label: string; readonly detail: string }>;
    readonly notes?: readonly string[];
}

/** One kong's own kit: their shooter, instrument and Cranky's three potions, with the buttons. */
export interface Dk64KongKit {
    readonly title: string;
    readonly summary: string;
    readonly rows: ReadonlyArray<{ readonly label: string; readonly detail: string }>;
}

export const DK64_BACKSTORY: ReadonlyArray<{ readonly id: string } & Dk64ManualText> = [
    {
        id: 'island',
        title: 'A fortress that floats',
        summary: 'K. Rool’s island stronghold carries a weapon that doesn’t work yet.',
        notes: [
            'King K. Rool has built Crocodile Isle, a floating fortress, to carry one giant weapon: the Blast-o-Matic, aimed at the Kongs’ home.',
            'Bad steering puts the fortress on the rocks as soon as it arrives. The weapon comes out damaged and cannot fire, and the king wants it mended before anything else.',
        ],
    },
    {
        id: 'raid',
        title: 'The Kongs are taken',
        summary: 'The Kremlings lock up the Kongs and carry off the golden bananas.',
        notes: [
            'With the weapon out of order, K. Rool wants the Kongs kept occupied while the repairs go on.',
            'His Kremlings lock the Kongs away and empty the stock of golden bananas, so the Kongs will be too busy to stop him.',
        ],
    },
];

export const DK64_STORY: Readonly<Record<Dk64StoryStage, Dk64ManualText>> = {
    'dk-isles': {
        title: 'Home, and a first lesson',
        summary: 'Donkey Kong hears the news, learns a move and meets a prisoner.',
        notes: [
            'Donkey Kong finds the golden bananas gone and the other Kongs missing.',
            'Cranky’s lab stands close by. His training barrels teach the basics, and the Simian Slam is his first potion for Donkey Kong.',
            'A slam on the right switch lets Donkey Kong out of his home area and into the wider world.',
            'On a round island across the water, a Kremling called K. Lumsy sits in a cage. He wants the boss keys: each one opens a padlock on his cage, and his joy shakes loose a way into another level.',
            'Speaking to him is what opens the way into Jungle Japes, the first level.',
        ],
    },
    'jungle-japes': {
        title: 'A first jungle',
        summary: 'A river valley of vines and tunnels, with a prisoner high in the cliffs.',
        notes: [
            'Freeing Diddy Kong, caged up in the cliffs, is the first job.',
            'A river runs through the valley; tunnels link its clearings, and the trees and vines are there to climb.',
            'A crate lets Donkey Kong turn into Rambi, who smashes huts and crates.',
            'Coins found here can go straight to Funky’s shop and Cranky’s lab, both in the level.',
            'Gnawty beavers are the commonest foe.',
            'Army Dillo is the level’s boss. Troff ’n’ Scoff guard the way to him, and the prize for beating him is a boss key.',
        ],
    },
    'angry-aztec': {
        title: 'Temples in the sand',
        summary: 'Hot ruins under a sandstorm, with two captives in separate temples.',
        notes: [
            'Lanky and Tiny are both prisoners here, each inside a different temple.',
            'The temples of Angry Aztec stand in open desert, swept by sandstorms.',
            'Watch your ankles: Klaptraps are common.',
            'Dogadon, the level’s boss, is a fire-spitting flyer. Diddy Kong takes him on.',
        ],
    },
    'frantic-factory': {
        title: 'Toys that bite back',
        summary: 'A Kremling toy works, with one last Kong inside.',
        notes: [
            'Chunky Kong, the last Kong to free, is locked up inside.',
            'The Kremlings make toys in Frantic Factory, and the toys fight back.',
            'Mad Jack, a jack-in-the-box, is the boss. He hops from square to square, and Tiny Kong faces him.',
        ],
    },
    'gloomy-galleon': {
        title: 'Under the lagoons',
        summary: 'Dark water, sunken ships and a lighthouse that needs fixing.',
        notes: [
            'Gloomy Galleon is mostly water: lagoons with the wrecks of old ships beneath, and a lighthouse on the shore.',
            'A crate here lets Lanky Kong become Enguarde the swordfish.',
            'Starfish and puffer fish share the water; keep your distance from both.',
            'Puftoss is the boss, and Lanky Kong is the one to fight him.',
        ],
    },
    'fungi-forest': {
        title: 'A forest that keeps time',
        summary: 'Day turns to night at a switch, and what you can reach changes with it.',
        notes: [
            'At the middle of Fungi Forest, switches on a clock tower flip the time between day and night.',
            'Which doors open depends on the time: some only by day, some only by night.',
            'Look inside the huge mushroom, the barn and the mill.',
            'Bats fill the night air. Tomatoes crowd round a worm’s apple.',
            'The desert’s flying boss is back for a second bout, this time against Chunky Kong.',
        ],
    },
    'crystal-caves': {
        title: 'Frozen halls',
        summary: 'Icy caverns, igloos and cabins, with falling rocks overhead.',
        notes: [
            'Rocks keep dropping from the roof of Crystal Caves, so keep moving.',
            'Its igloo and its cabins each hold challenges, and the cavern is cold and glittering throughout.',
            'The armoured boss from the jungle is back with new tricks, and Donkey Kong fights him again.',
        ],
    },
    'creepy-castle': {
        title: 'A haunted keep',
        summary: 'A spooky castle of crypts, a ballroom, a museum and a library.',
        notes: [
            'Creepy Castle’s rooms include a library, a ballroom and a museum, with crypts below; the way in starts with a climb round its walls.',
            'Haunted books flap about in the halls.',
            'King Kut Out is the boss, a lookalike of the king that keeps turning up in new spots. Lanky Kong starts the fight.',
        ],
    },
    'hideout-helm': {
        title: 'The last fortress',
        summary: 'K. Rool’s stronghold, where a clock runs from the moment you step in.',
        notes: [
            'Hideout Helm is K. Rool’s fortress and the home of the Blast-o-Matic.',
            'A countdown begins as soon as the Kongs go in. Each blueprint handed over to Snide earlier buys more time on it.',
            'All five Kongs have to take part, each with a challenge of their own.',
        ],
    },
    'last-battle': {
        title: 'The last keys',
        summary: 'With every key won, K. Lumsy is free and K. Rool has nowhere left to hide.',
        notes: [
            'The final key goes to K. Lumsy, and he is free at last. He sets off after K. Rool’s flying craft.',
            'The Kongs follow to a ring where K. Rool awaits. Each Kong gets a turn against him, with Donkey Kong going first.',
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
            'The potions fall into three groups: ones used on pads, ones used in barrels, and ones used anywhere.',
            'Pads and barrels bear a Kong’s face, and only that Kong can use them.',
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
        summary: 'A pig and a hippo guarding the door to each level’s boss.',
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
        summary: 'A huge Kremling whom K. Rool keeps under lock and key.',
        where: 'In a prison on a round island across the water from Donkey Kong’s home.',
        notes: [
            'Each boss key opens one padlock on his cage, and his delight shakes open a way into another level.',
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
        summary: 'A rhino that smashes through huts, crates and foes.',
        where: 'An animal crate in Jungle Japes; only Donkey Kong can turn into him.',
        notes: ['His charge breaks things nothing else can, such as huts and wooden walls.'],
    },
    {
        id: 'enguarde',
        title: 'Enguarde',
        metIn: 'gloomy-galleon',
        summary: 'A swordfish whose bill breaks open sunken chests.',
        where: 'An animal crate in Gloomy Galleon; only Lanky Kong can turn into him.',
        notes: ['He can jump clear of the water to get at items above the surface.'],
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
        summary: 'A Kremling guarding a piece of Snide’s blueprint.',
        where: 'Every level has five, one for each Kong; the hair colour shows whose piece it is.',
        notes: ['Beat it with the right Kong and take the blueprint to Snide.'],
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
        summary: 'Flapping books that only a Strong Kong can pass.',
        where: 'Creepy Castle, in the library and the halls leading to it.',
        notes: ['Donkey Kong walks through them using Strong Kong.'],
    },
];

/** Shown from the start: the controller and what every kong can do. */
export const DK64_HOW_TO_PLAY: readonly Dk64HowTo[] = [
    {
        id: 'controls',
        title: 'The controller',
        summary: 'What each Nintendo 64 button does.',
        rows: [
            { label: 'Control Stick', detail: 'Moves your Kong; the further you push, the faster they go. It also moves the cursor in menus.' },
            { label: 'A Button', detail: 'Jump. Keep it held for a higher jump.' },
            { label: 'B Button', detail: 'Attack. With a shooter out, it fires.' },
            { label: 'Z Button', detail: 'Crouch. Most special moves start from a Z press, and it triggers the move on a Kong pad.' },
            { label: 'R Button', detail: 'Swings the camera back behind your Kong; hold it to keep it there.' },
            { label: 'C Left, C Right', detail: 'Turn the camera to the left or to the right.' },
            { label: 'C Up', detail: 'First-person view; look around with the stick.' },
            { label: 'C Down', detail: 'Zoom the camera out, or back from first person.' },
            { label: 'START', detail: 'Pause, and open the status pages.' },
            { label: 'Z + C Left', detail: 'Take out or put away your shooter; also ends a barrel move.' },
            { label: 'Z + C Up', detail: 'Play your instrument.' },
            { label: 'Z + C Right', detail: 'Throw an orange.' },
        ],
    },
    {
        id: 'moves',
        title: 'Moves every Kong knows',
        summary: 'Climbing, swimming and the jumps and attacks all the Kongs share.',
        rows: [
            { label: 'Climbing', detail: 'Leap at anything climbable (trees, vines, ladders, poles) and push the stick up or down.' },
            { label: 'Swimming', detail: 'On the surface the stick paddles, with B for extra speed. Press Z to go under; below, A is the quick stroke and B the slow one.' },
            { label: 'Running attack', detail: 'Run, then press B.' },
            { label: 'Jumping attack', detail: 'Jump, then hit B while airborne.' },
            { label: 'Backflip', detail: 'Press A while crouching.' },
            { label: 'Long jump', detail: 'Sprint, then tap Z and A in quick succession.' },
            { label: 'Simian Slam', detail: 'Jump, then press Z in the air. It squashes foes and presses switches bearing a Kong’s face; Cranky teaches it first.' },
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
            { label: 'Bananaport pads', detail: 'Pads come in numbered pairs; once both are found, press Z on one to arrive at its twin.' },
            { label: 'Kong pads and barrels', detail: 'Cranky’s pads (press Z on them) and barrels (jump in) carry a Kong’s face, and work for that Kong.' },
            { label: 'Animal crates', detail: 'A crate that turns whoever enters it into an animal friend.' },
            { label: 'Troff ’n’ Scoff portals', detail: 'Several to a level, all leading to the same room by the boss’s door.' },
            { label: 'Battle arena pads', detail: 'A pad that, with a press of Z, takes you to a fighting arena run by Kremlings.' },
            { label: 'Music pads', detail: 'Show an instrument; play the right one on it.' },
        ],
    },
];

/** The camera, once the first fairy is photographed (the Princess hands it over). */
export const DK64_CAMERA: Dk64HowTo = {
    id: 'camera',
    title: 'Photographing fairies',
    summary: 'The camera that finds the lost banana fairies.',
    notes: [
        'Z + C Down brings the camera out; aim with the stick, then B takes the shot.',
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
            { label: 'Baboon Blast', detail: 'A pad move: stand on a Donkey Kong pad and press Z to be launched into a course of barrel cannons.' },
            { label: 'Strong Kong', detail: 'A barrel move: jump into a Donkey Kong barrel to walk through danger unharmed while the Crystal Coconuts last. Z + C Left ends it.' },
            { label: 'Gorilla Grab', detail: 'A special move: beside a lever, press B to haul it.' },
        ],
    },
    diddy: {
        title: 'Playing as Diddy Kong',
        summary: 'A shooter, a guitar and three potions for charging, flying and bouncing.',
        rows: [
            { label: 'Peanut Popgun', detail: 'Funky’s shooters for him; they fire peanuts. Z + C Left to take them out, B to fire.' },
            { label: 'Guitar Gazump', detail: 'Candy’s guitar. Z + C Up to play it.' },
            { label: 'Chimpy Charge', detail: 'A special move: hold Z, then press B to charge into gongs and switches.' },
            { label: 'Rocketbarrel Boost', detail: 'A barrel move: jump into a Diddy barrel to fly while the Crystal Coconuts last. Z + C Left ends it.' },
            { label: 'Simian Spring', detail: 'A pad move: stand on a Diddy pad and press Z to bounce high on his tail.' },
        ],
    },
    lanky: {
        title: 'Playing as Lanky Kong',
        summary: 'A shooter, a trombone and three potions for slopes, floating and sprinting.',
        rows: [
            { label: 'Grape Shooter', detail: 'Funky’s shooter for him; it fires grapes. Z + C Left to take it out, B to fire.' },
            { label: 'Trombone Tremor', detail: 'Candy’s trombone. Z + C Up to play it.' },
            { label: 'OrangStand', detail: 'A special move: press Z then B, and keep Z held to walk on his hands up steep slopes.' },
            { label: 'Baboon Balloon', detail: 'A pad move: stand on a Lanky pad and press Z to float up for a short while.' },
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
            { label: 'Pony Tail Twirl', detail: 'A special move: jump, then press and hold A in the air to glide down slowly on her twirling ponytails.' },
            { label: 'Monkeyport', detail: 'A pad move: stand on a Tiny pad and press Z to jump to another Tiny pad.' },
        ],
    },
    chunky: {
        title: 'Playing as Chunky Kong',
        summary: 'A shooter, a triangle and three potions for growing, punching and vanishing.',
        rows: [
            { label: 'Pineapple Launcher', detail: 'Funky’s shooter for him; it fires pineapples. Z + C Left to take it out, B to fire.' },
            { label: 'Triangle Trample', detail: 'Candy’s triangle. Z + C Up to play it.' },
            { label: 'Hunky Chunky', detail: 'A barrel move: jump into a Chunky barrel to grow huge and shift bigger things while the Crystal Coconuts last.' },
            { label: 'Primate Punch', detail: 'A special move: hold Z, then press B for a punch that breaks weak walls and flattens most foes.' },
            { label: 'Gorilla Gone', detail: 'A pad move: stand on a Chunky pad and press Z to turn invisible.' },
        ],
    },
};
