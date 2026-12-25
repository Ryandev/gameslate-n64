/*
 * The Ref manual's text (manual.ts wires when each entry shows), in our own words from the
 * sources the commit names; `gameslate-plugin overlap` finds no run of 6 or more words shared with
 * them. Names of characters, places, moves and enemies only; no game text.
 */
import type { ReferenceRow } from '@gameslate/sdk';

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
    /** how to use it, a row for each use of a button */
    readonly rows: readonly ReferenceRow[];
    readonly where: string;
}

export interface Sm64HowTo {
    readonly id: string;
    readonly title: string;
    readonly summary?: string;
    readonly rows?: readonly ReferenceRow[];
    readonly notes?: readonly string[];
}

export const SM64_BACKSTORY: ReadonlyArray<{ readonly id: string } & Sm64ManualText> = [
    {
        id: 'invitation',
        title: 'A note from the princess',
        summary: 'Mario is at the castle because Princess Toadstool wrote and asked him.',
        notes: ['He goes straight over.'],
    },
    {
        id: 'empty-castle',
        title: 'Nobody is home',
        summary: 'No princess comes to meet Mario, and Bowser’s voice tells him to leave.',
        notes: ['The castle is far too quiet. The princess is nowhere to be seen, and it is Bowser who answers, telling Mario to go home.'],
    },
    {
        id: 'stolen-stars',
        title: 'The stars are gone',
        summary: 'Every Power Star in the castle is missing, and Bowser is the thief.',
        notes: [
            'The stars kept the castle safe. Bowser has stashed them a few at a time in the worlds that open from its paintings.',
            'So the job is the stars first: each one Mario wins back opens more of the castle, and the princess is somewhere at the end of it.',
        ],
    },
];

export const SM64_STORY: Readonly<Record<Sm64StoryStage, Sm64ManualText>> = {
    castle: {
        title: 'The castle and its first painting',
        summary: 'Stars open doors: Mario starts with none, and one painting he can try.',
        notes: [
            'A star on a door means it won’t budge until Mario holds enough Power Stars, so the castle grows as Mario’s total does. The Toads still about have tips, and the Lakitu Bros. film the whole adventure.',
            'Bob-omb Battlefield’s painting hangs off the front hall, behind a door that needs no stars.',
            'In that course, King Bob-omb is the first boss, waiting at the summit, and Koopa the Quick offers Mario a race to the same spot.',
            'Pink Bob-ombs are friends: a chat with one gets a cannon ready. The black ones explode, and a Chain Chomp guards a star behind its stake.',
        ],
    },
    wf: {
        title: 'A fortress in the clouds',
        summary: 'Stone ramparts floating in the sky, with a living slab of stone on top.',
        notes: [
            'Expect to be shot at and squashed on the climb: Bullet Bill blasters, Thwomps dropping from above, Piranha Plants, and ledges that fall away once Mario is on them.',
            'The Whomp King tries to flatten Mario at the summit. This world’s Bob-omb Buddy has a cannon too, and it reaches places the paths don’t.',
        ],
    },
    jrb: {
        title: 'The sunken ship cove',
        summary: 'An underwater course: watch Mario’s air.',
        notes: [
            'His meter drains while he swims, and coming up for a breath fills it.',
            'Unagi, a giant eel, lives in the wreck, and one of the stars rides on his tail.',
            'Some chests here must be opened in the right order; a wrong one gives Mario a shock.',
        ],
    },
    ccm: {
        title: 'The snowy mountain',
        summary: 'Snow, a long slide, and two favours to do for the locals.',
        notes: [
            'Two locals want help. A penguin down at the bottom is missing her chick, and up top a snowman’s head is waiting for the rest of him.',
            'The cabin up near the peak is the way into a long slide. Spindrifts and snowball-throwing snowmen are about on the slopes.',
        ],
    },
    bitdw: {
        title: 'Bowser’s first lair',
        summary: 'Mario’s first fight with Bowser, at the end of a dark obstacle course.',
        notes: [
            'Getting there means riding platforms that slide and tip, with Amps hovering in the way.',
            'Bowser is beaten by his tail: grab it, spin him with the stick, and let go as he faces one of the bombs round the edge of the arena.',
            'He leaves a key behind, and a locked door back at the castle takes it.',
        ],
    },
    bbh: {
        title: 'The haunted house',
        summary: 'A ghost in the courtyard carries the way into a haunted house.',
        notes: [
            'The house is not reached by any door: a Boo in the courtyard carries it in a little cage. Beat that Boo, then walk into the cage it drops.',
            'Inside, even the furniture attacks: a piano snaps at Mario, and giant eyeballs fire at him. Big Boo is the master of the house.',
        ],
    },
    basement: {
        title: 'The castle basement',
        summary: 'The key opens a stair down to new paintings, a moat room and a rabbit.',
        notes: [
            'Three more worlds are down here: Hazy Maze Cave, Lethal Lava Land and Shifting Sand Land.',
            'Deep in Hazy Maze Cave lies a lake where Dorrie, a sea serpent with no bite, swims; in other parts of the cave the air is poison.',
            'Something gold and quick runs about the corridors: MIPS, a rabbit with a star for whoever catches him.',
            'Ground-pound both brick pillars in the room with the pool, and the water in the moat outside drains away.',
        ],
    },
    ddd: {
        title: 'The deep docks',
        summary: 'Behind the basement’s big star door: a flooded dock, then Bowser again.',
        notes: [
            'The second Bowser fight lies past the docks, on narrow walkways above lava, and he is tougher this time. The tail swing still works, and he gives up another key.',
            'Most of the docks course is deep water, with sharks about.',
        ],
    },
    upstairs: {
        title: 'The second floor',
        summary: 'The second key opens the stairs up, and four more paintings.',
        notes: [
            'They are Snowman’s Land, Tall, Tall Mountain, Wet-Dry World and Tiny-Huge Island.',
            'Two have a trick to learn. In Wet-Dry World, how high Mario jumps in on the painting sets the water level. Tiny-Huge Island hangs in more than one painting, and which one Mario uses decides whether the island is big or small.',
        ],
    },
    'third-floor': {
        title: 'Clocks and rainbows',
        summary: 'A star door near the top of the castle leads to two more courses.',
        notes: [
            'Tick Tock Clock is a climb through moving gears; the time on its face when Mario jumps in sets their pace, and at one time they stand still.',
            'Rainbow Ride is a sky course, crossed largely by magic carpet.',
        ],
    },
    sky: {
        title: 'The last climb',
        summary: 'Seventy stars and the upstairs key put Bowser’s last lair in reach.',
        notes: [
            'Mario needs both, the upstairs key and seventy Power Stars, before the way up to Bowser’s final arena will let him through.',
            'The tail swing into the bombs still wins, but now each of Bowser’s landings sends shockwaves rippling over the floor, and he takes three throws.',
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
    person('toad', 'castle', 'Toad', 'One of the castle’s mushroom-headed helpers, full of hints.', 'Around the castle'),
    person('bowser', 'castle', 'Bowser', 'King of the Koopas, who stole the stars and hid them away.', 'Behind the whole plot'),
    person('lakitu-bros', 'castle', 'Lakitu Bros.', 'The camera crew; you steer them with the C buttons.', 'Following Mario everywhere', [
        'Their cameraman’s view is yours: press the C buttons to turn it, and R to swap between the two camera modes.',
    ]),
    person('bob-omb-buddy', 'castle', 'Bob-omb Buddy', 'A pink Bob-omb on Mario’s side, in charge of a cannon.', 'Bob-omb Battlefield and most courses', [
        'Talk to one and it unlocks the cannon in its course, which stays open afterwards.',
    ]),
    person('king-bob-omb', 'castle', 'King Bob-omb', 'A huge, crowned Bob-omb who rules the mountain top.', 'Top of Bob-omb Battlefield', [
        'He grabs and throws Mario. Circle round, lift him from behind, and fling him down.',
    ]),
    person('koopa-the-quick', 'castle', 'Koopa the Quick', 'A boastful racer who bets he can reach the summit first.', 'Bob-omb Battlefield, near the start', [
        'Talk to him to agree to a race.',
    ]),
    person('whomp-king', 'wf', 'Whomp King', 'A giant stone slab who guards the fortress top.', 'Whomp’s Fortress, at the top'),
    person('unagi', 'jrb', 'Unagi', 'A huge eel that lives in the wreck and lunges at swimmers.', 'Jolly Roger Bay'),
    person('penguin', 'ccm', 'Mother Penguin', 'A worried mother whose little one has wandered off.', 'Cool, Cool Mountain, at the base', [
        'Bring her baby back and she rewards Mario.',
    ]),
    person('snowman', 'ccm', 'The snowman’s head', 'Only a head so far, hoping for a snowball to sit on.', 'Cool, Cool Mountain'),
    person('big-boo', 'bbh', 'Big Boo, the ghost of the house', 'The biggest ghost of all, and the one in charge here.', 'Big Boo’s Haunt'),
    person('mips', 'basement', 'MIPS', 'A golden rabbit, fast, who gives a star if caught.', 'The basement corridors'),
    person('dorrie', 'basement', 'Dorrie', 'A gentle sea serpent you can ride across its lake.', 'Hazy Maze Cave, underground lake'),
    person('wiggler', 'upstairs', 'Wiggler', 'A big, grumpy caterpillar who lives inside the island.', 'Tiny-Huge Island'),
    person('ukiki', 'upstairs', 'Ukiki', 'A monkey near the summit; get close and your cap may go with it.', 'Tall, Tall Mountain'),
];

export const SM64_ENEMIES: readonly Sm64Person[] = [
    person('goomba', 'castle', 'Goomba', 'A walking mushroom; stomp or punch it.', 'Bob-omb Battlefield, and most courses'),
    person('bob-omb', 'castle', 'Bob-omb', 'A black bomb on legs; it runs at Mario and blows up.', 'Bob-omb Battlefield', [
        'Run off until it goes bang, or lift it and toss it.',
    ]),
    person('koopa-troopa', 'castle', 'Koopa Troopa', 'A walking turtle; its shell can be taken and ridden.', 'Bob-omb Battlefield and other courses'),
    person('chain-chomp', 'castle', 'Chain Chomp', 'A big iron ball on a chain, with a bite to match.', 'Bob-omb Battlefield', [
        'Keep beyond its chain. Ground-pound its stake three times to set it loose.',
    ]),
    person('piranha-plant', 'wf', 'Piranha Plant', 'A biting plant; some doze until you come near.', 'Whomp’s Fortress'),
    person('thwomp', 'wf', 'Thwomp', 'A stone block with a scowl that slams down.', 'Whomp’s Fortress', ['Keep out from under it.']),
    person('whomp', 'wf', 'Whomps', 'A slab that tips over flat to crush intruders.', 'Whomp’s Fortress', [
        'Wait for it to start tipping, dodge to the side, then ground-pound its back.',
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
    person('klepto', 'basement', 'Klepto', 'A big bird that circles overhead with a prize.', 'Shifting Sand Land'),
    person('sushi', 'ddd', 'Sushi', 'A shark circling the docks, with a nasty bite.', 'Dire, Dire Docks'),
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
        rows: [
            { label: 'How', detail: 'Break open a red block, then take off with a triple jump or from a cannon.' },
            { label: 'Climb or dive', detail: 'Pull the stick back to climb, push forward to dive.', buttons: ['stick'], when: ['flying'] },
            { label: 'Land', detail: 'Press Z.', buttons: ['Z'], when: ['flying'] },
        ],
        where: 'The tower in the sky: once Mario has enough stars, stand on the sun in the main hall’s floor, look up into the light, and hit the red switch.',
    },
    'metal-cap': {
        title: 'Metal Cap',
        summary: 'Turns Mario into a heavy, tough man of steel.',
        rows: [
            { label: 'How', detail: 'Break open a green block. Metal Mario walks along the seabed, shrugs off gas and flames, and is not hurt by enemies, but cannot swim.' },
        ],
        where: 'A cave behind the underground lake in the basement’s cave maze: ride Dorrie to the far door, jump into the metal pool and hit the green switch. The fast current can sweep Mario out.',
    },
    'vanish-cap': {
        title: 'Vanish Cap',
        summary: 'Turns Mario see-through, so he can pass wire and walls.',
        rows: [
            { label: 'How', detail: 'Break open a blue block. See-through Mario walks through wire mesh and some walls, and enemies cannot touch him.' },
        ],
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
            { label: 'Control Stick', detail: 'Walk or run. The farther you tilt it, the faster Mario goes; a light tilt makes him tiptoe.', buttons: ['stick'], short: 'Walk or run' },
            { label: 'A', detail: 'Jump, and swim.', buttons: ['A'], short: 'Jump' },
            { label: 'B', detail: 'Punch, and pick up and throw things.', buttons: ['B'], short: 'Punch, pick up or throw' },
            { label: 'Z', detail: 'Crouch. Held with A or B, it gives you more moves.', buttons: ['Z'], short: 'Crouch' },
            { label: 'C buttons', detail: 'Turn and zoom the camera.', buttons: ['C'], short: 'Turn and zoom the camera' },
            { label: 'R', detail: 'Swap between the two camera modes.', buttons: ['R'], short: 'Swap the camera mode' },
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
            { label: 'Double jump', detail: 'Jump, then press A again as you land.', buttons: ['A'] },
            { label: 'Triple jump', detail: 'Run and jump, then press A as each landing happens, three times in all. It carries Mario highest and farthest.', buttons: ['A'], when: ['running'] },
            { label: 'Backward somersault', detail: 'Stand still, hold Z, and press A. A very high jump.', buttons: ['A'], with: ['Z'], when: ['standing still'] },
            { label: 'Long jump', detail: 'While running, hold Z and press A. The faster you run, the farther you go.', buttons: ['A'], with: ['Z'], when: ['running'] },
            { label: 'Side somersault', detail: 'Run, turn sharply about, and press A.', buttons: ['A'], when: ['running'] },
            { label: 'Wall kick', detail: 'Jump at a wall and press A again as you touch it.', buttons: ['A'], when: ['in the air'] },
        ],
    },
    {
        id: 'moves',
        title: 'Moves',
        summary: 'Punches, kicks and other tricks.',
        rows: [
            { label: 'Punch', detail: 'Press B facing a foe.', buttons: ['B'] },
            { label: 'Kick', detail: 'Press B while in the air.', buttons: ['B'], when: ['in the air'] },
            { label: 'Sweep kick', detail: 'Hold Z to crouch and press B.', buttons: ['B'], with: ['Z'] },
            { label: 'Ground pound', detail: 'Jump, then press Z in the air. Mario crashes down on foes, posts, boxes and pillars.', buttons: ['Z'], when: ['in the air'] },
            { label: 'Crouch and crawl', detail: 'Hold Z to crouch, and move the stick to crawl.', buttons: ['stick'], with: ['Z'], short: 'Crawl' },
            { label: 'Swim', detail: 'Tap A to swim, faster the quicker you tap.', buttons: ['A'], when: ['in water'] },
            { label: 'Climb', detail: 'Jump onto a pole or tree to hang on. Move the stick to climb and turn.', buttons: ['stick'], when: ['at the right spot'] },
            { label: 'Jump off a pole or tree', detail: 'Press A.', buttons: ['A'], when: ['at the right spot'] },
            { label: 'Grab', detail: 'Press B to pick something up.', buttons: ['B'], when: ['at the right spot'] },
            { label: 'Throw', detail: 'Press B again to throw it the way the stick leans.', buttons: ['B'], when: ['holding something'] },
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
            { label: 'Cannons', detail: 'Talk to a Bob-omb Buddy to open its cannon. Aim it with the stick to launch Mario far.', buttons: ['stick'], when: ['aiming'], short: 'Aim a cannon' },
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
