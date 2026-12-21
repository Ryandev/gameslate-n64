/*
 * The Ref manual's text (manual.ts wires when each entry shows), in our own words from the
 * sources the commit names; `gameslate-plugin overlap` finds no run of 6 or more words shared with
 * them. Names of characters, places, moves and enemies only; no game text.
 */

/**
 * A part of the story: the castle (the start, with Bob-omb Battlefield behind its first door), then
 * each door or key that opens more of it, in the order a first play usually reaches them, and the
 * courtyard's haunted house. Each part stands alone: the doors can open in another order.
 */
export type Sm64StoryStage = 'castle' | 'wf' | 'jrb' | 'ccm' | 'bitdw' | 'bbh' | 'basement' | 'ddd' | 'upstairs' | 'third-floor' | 'sky';

export interface Sm64ManualText {
    readonly title: string;
    readonly summary: string;
    readonly notes: readonly string[];
}

/** Someone the story meets, or an enemy: shown once the part they are first met in is reached. */
export interface Sm64Person {
    readonly id: string;
    readonly title: string;
    readonly metIn: Sm64StoryStage;
    readonly summary: string;
    readonly where: string;
    readonly notes?: readonly string[];
}

/** A cap, by its switch's item id (pack.ts): what it does, how to get it, where its switch is. */
export interface Sm64CapText {
    readonly title: string;
    readonly summary: string;
    readonly how: string;
    readonly where: string;
}

export interface Sm64HowTo {
    readonly id: string;
    readonly title: string;
    readonly summary?: string;
    readonly rows?: ReadonlyArray<{ readonly label: string; readonly detail: string }>;
    readonly notes?: readonly string[];
}

export const SM64_BACKSTORY: ReadonlyArray<{ readonly id: string } & Sm64ManualText> = [
    {
        id: 'invitation',
        title: 'A note from the princess',
        summary: 'Princess Toadstool asks Mario round to her castle, and he sets off at once.',
        notes: [
            'Mario gets a note from the princess asking him to visit. He puts on his best clothes and heads for her castle.',
        ],
    },
    {
        id: 'empty-castle',
        title: 'Nobody is home',
        summary: 'The castle is silent, and a rough voice tells Mario to clear off.',
        notes: [
            'Inside, Mario finds no one. Instead of the princess, a gruff voice greets him and orders him out.',
            'The voice belongs to Bowser.',
        ],
    },
    {
        id: 'stolen-stars',
        title: 'The stars are gone',
        summary: 'Bowser has taken the Power Stars and hidden them inside the paintings.',
        notes: [
            'The Power Stars are what keep the castle safe. Bowser stole them and hid them in the worlds behind the paintings on its walls, hoping to use their power.',
            'The princess and her Toads are missing too. Mario must jump into the paintings and bring the stars back.',
        ],
    },
];

export const SM64_STORY: Readonly<Record<Sm64StoryStage, Sm64ManualText>> = {
    castle: {
        title: 'The castle and its first painting',
        summary: 'Mario walks into an empty castle and jumps into the first painting.',
        notes: [
            'The castle is deserted: no princess, no Toads. The Lakitu Bros. follow Mario with a camera the whole way.',
            'Doors marked with a star stay shut until Mario holds enough Power Stars. The more he collects, the more of the castle opens.',
            'The first painting sits up a few steps off the front hall, behind a door that needs no stars. It leads to Bob-omb Battlefield.',
            'Bob-omb Battlefield is a green countryside around a tall winding mountain. The friendly Bob-omb Buddies are fighting the black Bob-ombs; talk to a Buddy and it opens a cannon for you.',
            'King Bob-omb waits at the summit, and Koopa the Quick will race you up there. A Chain Chomp is chained in front of a cave, so keep clear of its lunge.',
        ],
    },
    wf: {
        title: 'A fortress in the clouds',
        summary: 'A stone fortress on a sky-high mountain, ruled by the Whomp King.',
        notes: [
            'The way up is lined with Thwomps, Piranha Plants and Bullet Bills, and some of the platforms give way under Mario.',
            'The Whomp King holds the highest point. A Bob-omb Buddy lives here too, so look for a cannon.',
        ],
    },
    jrb: {
        title: 'The sunken ship cove',
        summary: 'A sea cove with a wrecked ship, a giant eel and a room of treasure chests.',
        notes: [
            'Most of the cove is underwater, so keep an eye on the air and come up for breath when you need it.',
            'Unagi, the eel, nests inside the sunken ship and stirs when Mario swims close.',
            'A cave off the main pool holds treasure chests, and the order you open them in matters.',
        ],
    },
    ccm: {
        title: 'The snowy mountain',
        summary: 'A frozen mountain of penguins and snowmen, with a cabin and an ice slide.',
        notes: [
            'A mother penguin waits at the foot of the mountain. She has lost her chick somewhere on the slopes.',
            'A snowman at the top has lost his body and needs it back. Spindrifts and snowball-throwing snowmen roam the slopes.',
            'The cabin near the peak hides a long slide.',
        ],
    },
    bitdw: {
        title: 'Bowser’s first lair',
        summary: 'A path through the dark, ending at the first meeting with Bowser.',
        notes: [
            'The route to Bowser winds over moving floors and tilting platforms, with Amps in the way.',
            'To win, Mario grabs Bowser by the tail, swings him round and throws him into a bomb at the edge of the arena.',
            'Bowser drops a key when he is beaten. A locked door in the castle is waiting for it.',
        ],
    },
    bbh: {
        title: 'The haunted house',
        summary: 'The courtyard behind the castle is full of ghosts, and one hides a house.',
        notes: [
            'Boos drift around the courtyard. One of them carries a tiny cage, and touching it takes Mario into the haunted house.',
            'The house is full of hostile furniture: pianos that bite, and watching eyeballs. Big Boo haunts the place.',
        ],
    },
    basement: {
        title: 'The castle basement',
        summary: 'A torch-lit cellar of new paintings, with a moat room and a quick golden rabbit.',
        notes: [
            'The key opens the way down. The basement leads to Hazy Maze Cave, Lethal Lava Land and Shifting Sand Land.',
            'Hazy Maze Cave is a maze of toxic gas, and the gentle sea serpent Dorrie lives in its underground lake.',
            'A golden rabbit named MIPS scampers through the corridors. Catch it and it gives Mario a star.',
            'A pool room has two brick pillars in it. Pound each one and the moat outside drains.',
        ],
    },
    ddd: {
        title: 'The deep docks',
        summary: 'A great drowned dock with a whirlpool, then a second meeting with Bowser.',
        notes: [
            'Dire, Dire Docks is deep water with sharks and a manta ray circling a whirlpool. Bowser’s submarine is moored here.',
            'A large star door in the basement leads to the docks. Past them lies a second, tougher fight with Bowser, across narrow paths over lava.',
            'Mario beats him the same way as before, swinging him by the tail into the bombs. Another key is the prize.',
        ],
    },
    upstairs: {
        title: 'The second floor',
        summary: 'A new key opens the upper floor and four more worlds.',
        notes: [
            'Four worlds wait up here: Snowman’s Land, Wet-Dry World, Tiny-Huge Island and Tall, Tall Mountain.',
            'Snowman’s Land is built around a giant snowman, with an igloo and icy ponds. Wet-Dry World is a town where the water level changes.',
            'Tall, Tall Mountain is a steep climb past giant mushrooms and a huge waterfall. Tiny-Huge Island has two versions of itself, one tiny and one giant.',
        ],
    },
    'third-floor': {
        title: 'Clocks and rainbows',
        summary: 'A big star door high in the castle opens two more courses.',
        notes: [
            'Tick Tock Clock is a climb up the inside of a clock. The platforms’ speed depends on the minute hand’s position when Mario goes in.',
            'Rainbow Ride floats in the sky, with magic carpets gliding along rainbows between its platforms.',
        ],
    },
    sky: {
        title: 'The last climb',
        summary: 'With enough stars and the second key, a climb leads to Bowser’s final lair.',
        notes: [
            'Seventy Power Stars and the upstairs key are what Mario needs to climb to Bowser’s last stand.',
            'The final fight is much like the first two: swing Bowser by the tail into the bombs, and watch for the shockwave when he lands.',
        ],
    },
};

const person = (id: string, metIn: Sm64StoryStage, title: string, summary: string, where: string, notes?: readonly string[]): Sm64Person => ({
    id,
    title,
    metIn,
    summary,
    where,
    ...(notes ? { notes } : {}),
});

export const SM64_PEOPLE: readonly Sm64Person[] = [
    person('mario', 'castle', 'Mario', 'The plumber you play, called to the castle by a note.', 'Everywhere'),
    person('princess', 'castle', 'Princess Toadstool (Peach)', 'The castle’s ruler, who sent the note and is now missing.', 'The castle'),
    person('toad', 'castle', 'Toad', 'One of the castle’s mushroom-headed helpers, gone with the princess.', 'The castle'),
    person('bowser', 'castle', 'Bowser', 'King of the Koopas, who stole the stars and hid them away.', 'Behind the whole plot'),
    person('lakitu-bros', 'castle', 'Lakitu Bros.', 'The camera crew; you steer them with the C buttons.', 'Following Mario everywhere', [
        'Their cameraman’s view is yours: press the C buttons to turn it, and R to swap between the two camera modes.',
    ]),
    person('bob-omb-buddy', 'castle', 'Bob-omb Buddy', 'A friendly pink Bob-omb who opens cannons.', 'Bob-omb Battlefield and most courses', [
        'Talk to one and it unlocks the cannon in its course, which stays open afterwards.',
    ]),
    person('king-bob-omb', 'castle', 'King Bob-omb', 'A huge, crowned Bob-omb who rules the mountain top.', 'Top of Bob-omb Battlefield', [
        'He grabs and throws Mario. Circle round, lift him from behind, and fling him down.',
    ]),
    person('koopa-the-quick', 'castle', 'Koopa the Quick', 'A boastful racer who bets he can reach the summit first.', 'Bob-omb Battlefield, near the start', [
        'Talk to him to agree to a race.',
    ]),
    person('whomp-king', 'wf', 'Whomp King', 'A giant stone slab who guards the fortress top.', 'Whomp’s Fortress, at the top'),
    person('unagi', 'jrb', 'Unagi', 'A giant eel who nests in the sunken ship.', 'Jolly Roger Bay'),
    person('penguin', 'ccm', 'Mother Penguin', 'A penguin who has lost her chick on the mountain.', 'Cool, Cool Mountain, at the base', [
        'Bring her baby back and she rewards Mario.',
    ]),
    person('snowman', 'ccm', 'The snowman’s head', 'A snowman who has lost his body and wants it back.', 'Cool, Cool Mountain, near the top'),
    person('big-boo', 'bbh', 'Big Boo, the ghost of the house', 'A large, floating ghost who haunts the house.', 'Big Boo’s Haunt'),
    person('mips', 'basement', 'MIPS', 'A golden rabbit, fast, who gives a star if caught.', 'The basement corridors'),
    person('dorrie', 'basement', 'Dorrie', 'A gentle sea serpent you can ride across its lake.', 'Hazy Maze Cave, underground lake'),
    person('wiggler', 'upstairs', 'Wiggler', 'A big, grumpy caterpillar who lives inside the island.', 'Tiny-Huge Island'),
    person('ukiki', 'upstairs', 'Ukiki', 'A mischievous monkey who loves to steal Mario’s cap.', 'Tall, Tall Mountain'),
];

export const SM64_ENEMIES: readonly Sm64Person[] = [
    person('goomba', 'castle', 'Goomba', 'A walking mushroom; stomp or punch it.', 'Bob-omb Battlefield, and most courses'),
    person('bob-omb', 'castle', 'Bob-omb', 'A black walking bomb that chases Mario and explodes.', 'Bob-omb Battlefield', [
        'Run off until it goes bang, or lift it and toss it.',
    ]),
    person('koopa-troopa', 'castle', 'Koopa Troopa', 'A walking turtle; its shell can be taken and ridden.', 'Bob-omb Battlefield and other courses'),
    person('chain-chomp', 'castle', 'Chain Chomp', 'A big iron ball on a chain, with a bite to match.', 'Bob-omb Battlefield', [
        'Stay out of its reach, and pound the post it is chained to.',
    ]),
    person('piranha-plant', 'wf', 'Piranha Plant', 'A biting plant; some doze until you come near.', 'Whomp’s Fortress'),
    person('thwomp', 'wf', 'Thwomp', 'A stone block with a scowl that slams down.', 'Whomp’s Fortress', ['Keep out from under it.']),
    person('whomp', 'wf', 'Whomps', 'A slab that tips over flat to crush intruders.', 'Whomp’s Fortress', [
        'Stand in front until it wobbles, step aside, then stomp its back.',
    ]),
    person('bullet-bill', 'wf', 'Bullet Bill', 'A big black bullet, fired from a blaster, that flies at Mario.', 'Whomp’s Fortress'),
    person('spindrift', 'ccm', 'Spindrift', 'A flower-like flyer; jump on it for a boost.', 'Cool, Cool Mountain'),
    person('mr-blizzard', 'ccm', 'Mr. Blizzard', 'A snowman that throws snowballs.', 'Cool, Cool Mountain'),
    person('amp', 'bitdw', 'Amp', 'A floating electric orb; a touch shocks Mario.', 'Bowser in the Dark World'),
    person('boo', 'bbh', 'Boos', 'A ghost that drifts around, and vanishes when hit.', 'Big Boo’s Haunt, and the courtyard'),
    person('mr-i', 'bbh', 'Mr. I', 'A huge floating eyeball that shoots.', 'Big Boo’s Haunt'),
    person('mad-piano', 'bbh', 'Mad Piano', 'A piano that charges at Mario.', 'Big Boo’s Haunt'),
    person('swoop', 'basement', 'Swoop', 'A bat that dives at Mario.', 'Hazy Maze Cave'),
    person('monty-mole', 'basement', 'Monty Mole', 'A mole that pops from a hole and throws rocks.', 'Hazy Maze Cave'),
    person('bully', 'basement', 'Bully', 'A horned bruiser who shoves Mario into the lava.', 'Lethal Lava Land'),
    person('klepto', 'basement', 'Klepto', 'A vulture that circles overhead with a prize.', 'Shifting Sand Land'),
    person('sushi', 'ddd', 'Sushi', 'A shark that bites and bumps Mario.', 'Dire, Dire Docks'),
    person('manta-ray', 'ddd', 'Manta Ray', 'A ray that swims in a ring and bumps Mario.', 'Dire, Dire Docks'),
    person('skeeter', 'upstairs', 'Skeeter', 'A water skimmer; jump on it or punch it.', 'Wet-Dry World'),
    person('chuckya', 'upstairs', 'Chuckya', 'A grabber that hurls Mario away.', 'Tall, Tall Mountain', [
        'Creep round behind it, then lift and toss it.',
    ]),
];

/** The three caps, by their switch's item id (pack.ts ITEMS). */
export const SM64_CAPS: Readonly<Record<'wing-cap' | 'metal-cap' | 'vanish-cap', Sm64CapText>> = {
    'wing-cap': {
        title: 'Wing Cap',
        summary: 'Lets Mario fly for a short time.',
        how: 'Break open a red block, then take off with a triple jump or from a cannon. Pull the stick back to climb, push forward to dive, and press Z to land.',
        where: 'The tower in the sky: once Mario has enough stars, stand on the sun in the main hall’s floor, look up into the light, and hit the red switch.',
    },
    'metal-cap': {
        title: 'Metal Cap',
        summary: 'Turns Mario into a heavy, tough man of steel.',
        how: 'Break open a green block. Metal Mario walks along the seabed, shrugs off gas and flames, and is not hurt by enemies, but cannot swim.',
        where: 'A cave behind the underground lake in the basement’s cave maze: ride Dorrie to the far door, jump into the metal pool and hit the green switch. The fast current can sweep Mario out.',
    },
    'vanish-cap': {
        title: 'Vanish Cap',
        summary: 'Turns Mario see-through, so he can pass wire and walls.',
        how: 'Break open a blue block. See-through Mario walks through wire mesh and some walls, and enemies cannot touch him.',
        where: 'Under the castle moat: in the basement pool room, pound both brick pillars to drain the moat, then drop into the hole in the moat floor and hit the blue switch.',
    },
};

/** How to Play's entries before the caps, shown from the start: Mario has every move from the start. */
export const SM64_HOW_TO_PLAY: readonly Sm64HowTo[] = [
    {
        id: 'controls',
        title: 'The controller',
        summary: 'What each button does.',
        rows: [
            { label: 'Control Stick', detail: 'Walk or run. The farther you tilt it, the faster Mario goes; a light tilt makes him tiptoe.' },
            { label: 'A', detail: 'Jump, and swim.' },
            { label: 'B', detail: 'Punch, and pick up and throw things.' },
            { label: 'Z', detail: 'Crouch. Held with A or B, it gives you more moves.' },
            { label: 'C buttons', detail: 'Turn and zoom the camera.' },
            { label: 'R', detail: 'Swap between the two camera modes.' },
        ],
    },
    {
        id: 'meters',
        title: 'Health and lives',
        summary: 'How the power meter works.',
        rows: [
            { label: 'Power meter', detail: 'It is made of wedges. Enemies, hot things and long falls take wedges off, and when it is empty Mario passes out.' },
            { label: 'Refills', detail: 'Coins, spinning hearts and a dip in the water all refill it. A faster run through a heart refills more.' },
            { label: 'Lives', detail: 'A 1-up mushroom adds a life, and so does the right number of coins.' },
            { label: 'Losing the cap', detail: 'Some enemies steal Mario’s cap, and he is hurt more easily without it. Find it where it was lost.' },
        ],
    },
    {
        id: 'jumps',
        title: 'Jumps',
        summary: 'Every jump and its buttons.',
        rows: [
            { label: 'Double jump', detail: 'Jump, then press A again as you land.' },
            { label: 'Triple jump', detail: 'Run and jump, then press A as each landing happens, three times in all. It carries Mario highest and farthest.' },
            { label: 'Backward somersault', detail: 'Stand still, hold Z, and press A. A very high jump.' },
            { label: 'Long jump', detail: 'While running, hold Z and press A. The faster you run, the farther you go.' },
            { label: 'Side somersault', detail: 'Run, turn sharply about, and press A.' },
            { label: 'Wall kick', detail: 'Jump at a wall and press A again as you touch it.' },
        ],
    },
    {
        id: 'moves',
        title: 'Moves',
        summary: 'Punches, kicks and other tricks.',
        rows: [
            { label: 'Punch', detail: 'Press B facing a foe.' },
            { label: 'Kick', detail: 'Press B while in the air.' },
            { label: 'Sweep kick', detail: 'Hold Z to crouch and press B.' },
            { label: 'Ground pound', detail: 'Jump, then press Z in the air. Mario crashes down on foes, posts, boxes and pillars.' },
            { label: 'Crouch and crawl', detail: 'Hold Z to crouch, and move the stick to crawl.' },
            { label: 'Swim', detail: 'Tap A to swim, faster the quicker you tap.' },
            { label: 'Climb', detail: 'Jump onto a pole or tree to hang on. Move the stick to climb and turn, and press A to jump off.' },
            { label: 'Grab and throw', detail: 'Press B to pick something up, and B again to throw it the way the stick leans.' },
            { label: 'Signs and talking', detail: 'Walk up to signs and people. Signs often hold hints, and some folk speak as soon as you stop in front of them.' },
        ],
    },
    {
        id: 'collect',
        title: 'What to pick up',
        summary: 'Stars, coins and extras.',
        rows: [
            { label: 'Power Stars', detail: 'The goal. Each course hides several, and you do not need them all to move on.' },
            { label: 'Yellow coins', detail: 'Each refills one wedge. A hundred coins in a course earn a star.' },
            { label: 'Red coins', detail: 'Worth two yellow coins each. Collect all eight in a course for a star.' },
            { label: 'Blue coins', detail: 'Worth five yellow coins each. They come from blue switches and certain enemies, and fade out after a while.' },
            { label: '1-up mushrooms', detail: 'An extra life. Some run away, so be quick.' },
            { label: 'Boxes', detail: 'Break them for coins, mushrooms, or a star.' },
            { label: 'Koopa shells', detail: 'Stomp a Koopa for its shell, then ride it fast over land and water.' },
            { label: 'Cannons', detail: 'Talk to a Bob-omb Buddy to open its cannon. Aim it with the stick to launch Mario far.' },
        ],
    },
    {
        id: 'camera',
        title: 'The camera',
        summary: 'Moving the view.',
        rows: [
            { label: 'C buttons', detail: 'Turn the camera around Mario, and zoom in and out.' },
            { label: 'R', detail: 'Switch to the Mario camera, which follows him directly. Press it again to go back.' },
        ],
    },
];
