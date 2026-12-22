/*
 * The Ref manual's text (manual.ts wires when each entry shows), in our own words from the
 * sources the commit names; `gameslate-plugin overlap` finds no run of 6 or more words shared with
 * them. Names of characters, places, moves and enemies only; no game text.
 */

/** A part of the story: the start on Pop Star, each planet after it, then Dark Star. */
export type K64StoryStage = 'pop-star' | 'rock-star' | 'aqua-star' | 'neo-star' | 'shiver-star' | 'ripple-star' | 'dark-star';

/** The three friends Kirby frees on Pop Star, in the order the stages meet them. */
export type K64Friend = 'waddle-dee' | 'adeleine' | 'king-dedede';

/** When someone is first safe to name: from the start, once freed, or once a part of the story opens. */
export type K64Meeting = 'start' | `freed-${K64Friend}` | K64StoryStage;

export interface K64ManualText {
    readonly title: string;
    readonly summary: string;
    readonly notes: readonly string[];
}

/** A person, boss or enemy: a Where line and a one-line summary. */
export interface K64Person {
    readonly id: string;
    readonly title: string;
    readonly metIn: K64Meeting;
    readonly summary: string;
    readonly where: string;
    readonly notes?: readonly string[];
}

export interface K64HowTo {
    readonly id: string;
    readonly title: string;
    readonly summary?: string;
    readonly rows?: ReadonlyArray<{ readonly label: string; readonly detail: string }>;
    readonly notes?: readonly string[];
}

export const K64_BACKSTORY: ReadonlyArray<{ readonly id: string } & K64ManualText> = [
    {
        id: 'ripple-star',
        title: 'What the Dark Matter wants',
        summary: 'The fairies’ crystal, kept on Ripple Star.',
        notes: ['Dark Matter, a living black cloud, has smothered Ripple Star, home of the fairies, to get at the crystal they keep there.'],
    },
    {
        id: 'shattered',
        title: 'Why the shards are everywhere',
        summary: 'Ribbon got the crystal away, but not in one piece.',
        notes: ['Ribbon, one of the fairies, flew off with the crystal before the cloud could take it. Bits of the cloud caught up with her in space, the crystal broke, and its shards landed on planet after planet.'],
    },
];

export const K64_STORY: Readonly<Record<K64StoryStage, K64ManualText>> = {
    'pop-star': {
        title: 'Pop Star: help Ribbon find the shards',
        summary: 'Kirby meets Ribbon at home and agrees to help.',
        notes: [
            'Kirby meets Ribbon when she crash-lands on Pop Star, his home planet, and he signs up to gather the shards with her.',
            'Three of Pop Star’s stages close with a fight against someone the cloud has taken hold of. Win, and they come along.',
        ],
    },
    'rock-star': {
        title: 'Rock Star: search the desert and ruins',
        summary: 'Sand, old ruins and a pyramid.',
        notes: ['Kirby and his new friends head to Rock Star next: desert stages, ruins and caves, and a pyramid at the end where Pix waits.', 'King Dedede lends his strength in the caves.'],
    },
    'aqua-star': {
        title: 'Aqua Star: cross the shores and rivers',
        summary: 'The water planet.',
        notes: ['Most of Aqua Star is spent in or beside water, and some stages take Kirby under the sea. Waddle Dee steers a raft in one of them. Acro waits at the end.'],
    },
    'neo-star': {
        title: 'Neo Star: climb through jungle and volcano',
        summary: 'Jungle stages and a volcano.',
        notes: ['Neo Star mixes jungle stages with a ride on a mine cart and a volcano, where Magman waits.'],
    },
    'shiver-star': {
        title: 'Shiver Star: cross the frozen planet',
        summary: 'Snow outside, a shop and a factory inside.',
        notes: ['Shiver Star’s stages run through snowfields, a shopping building and a factory underground. A giant robot, HR-H, waits at the end.'],
    },
    'ripple-star': {
        title: 'Ripple Star: go home with Ribbon',
        summary: 'Ribbon’s own planet, still under the cloud.',
        notes: ['The group brings Ribbon home to Ripple Star, the heart-shaped planet of the fairies, which the dark cloud still covers.', 'Miracle Matter waits at the end.'],
    },
    'dark-star': {
        title: 'Dark Star: reach the last stage',
        summary: 'With every shard found, one short stage opens.',
        notes: ['Dark Star is a world made of Dark Matter itself. It holds just one short stage, and 0² waits at the end of it.'],
    },
};

export const K64_PEOPLE: readonly K64Person[] = [
    {
        id: 'kirby',
        title: 'Kirby',
        metIn: 'start',
        summary: 'Round pink hero who borrows his enemies’ powers.',
        where: 'Pop Star, playable from the start',
        notes: ['He inhales enemies and objects, then swallows them to copy a power or spits them back out.', 'In this game he can also mix two powers into a Power Combo.'],
    },
    {
        id: 'ribbon',
        title: 'Ribbon',
        metIn: 'start',
        summary: 'Young fairy who takes each shard Kirby finds.',
        where: 'Pop Star, where she lands on Kirby at the start',
        notes: ['She comes from Ripple Star and arrives holding a single shard. She stays near Kirby and collects every shard he finds.'],
    },
    {
        id: 'dark-matter',
        title: 'Dark Matter',
        metIn: 'start',
        summary: 'A black cloud that takes over whoever holds a shard.',
        where: 'Ripple Star first, then Pop Star and beyond',
        notes: ['It covered Ripple Star and went after the crystal. Pieces of it followed Ribbon and now take over anyone who picks up a shard, so Kirby must fight them to set them free.'],
    },
    {
        id: 'waddle-dee',
        title: 'Waddle Dee',
        metIn: 'freed-waddle-dee',
        summary: 'Kirby’s helper, who drives rafts, carts and lifts.',
        where: 'Pop Star, freed at the end of the first stage',
        notes: ['He found a shard and was taken over until Kirby won the fight. Later he turns up in some stages to give Kirby a ride, such as a raft, a boat or a mine cart.'],
    },
    {
        id: 'adeleine',
        title: 'Adeleine',
        metIn: 'freed-adeleine',
        summary: 'A painter whose pictures turn into clues and items.',
        where: 'Pop Star, freed at the end of the second stage',
        notes: ['A painter visiting Pop Star. When the cloud holds her, the things she paints fight Kirby.', 'Once free, she turns up in stages to paint a clue to a nearby shard, or something useful such as food or an extra life.'],
    },
    {
        id: 'king-dedede',
        title: 'King Dedede',
        metIn: 'freed-king-dedede',
        summary: 'Kirby’s old rival, now a hammer-swinging ally.',
        where: 'Pop Star, freed at the end of the third stage, in his castle',
        notes: ['The cloud seizes him over a shard, and Kirby faces him in his own castle.', 'Afterwards he helps with brute force: in some places Kirby rides on his back, and you steer the king while his hammer clears the way.'],
    },
];

export const K64_HOW_TO_PLAY: readonly K64HowTo[] = [
    {
        id: 'controls',
        title: 'Controls',
        summary: 'What each button does on the Nintendo 64 controller.',
        rows: [
            { label: '+ Control Pad', detail: 'Move. Press twice quickly to run.' },
            { label: 'A', detail: 'Jump. Press again in the air to puff up and fly. Under water, it swims upward.' },
            { label: 'Down + A', detail: 'Slide.' },
            { label: 'Down', detail: 'Crouch. On a ledge or thin platform, drop through it.' },
            { label: 'B', detail: 'Inhale. Press again to spit out what you hold. With a power copied, it uses that power.' },
            { label: 'Down after inhaling', detail: 'Swallow. If the enemy had a power, you copy it.' },
            { label: 'L or R', detail: 'Lift an inhaled enemy or a Power Star overhead, ready to throw with B.' },
            { label: 'START', detail: 'Pause the game.' },
        ],
    },
    {
        id: 'copy',
        title: 'Copy abilities',
        summary: 'Swallow an enemy with a power to borrow it.',
        notes: [
            'Inhale an enemy that has a power, then swallow it. Its symbol appears in the corner of the screen, and B uses the power. Plain enemies and objects give nothing.',
            'A hit can knock the power out of Kirby as a star. Swallow that star again to get it back.',
            'Seven powers can be copied: Burning, Ice, Stone, Needle, Spark, Bomb and Cutter. Each one’s slot under Items says what it does.',
        ],
    },
    {
        id: 'combos',
        title: 'Power Combos',
        summary: 'Hold two powers at once for a new attack.',
        notes: [
            'Three ways to make one. Spit an enemy that has a power into another enemy with a power. Or lift an enemy or a Power Star and throw it at one. Or inhale two powered enemies in one breath.',
            'The two that collide turn into a combo star, and swallowing it gives you the combo. Two of the same power make a stronger version of it.',
            'The Power Combos section above lists all 28.',
        ],
    },
    {
        id: 'shards',
        title: 'Crystal Shards',
        summary: 'The pieces of the crystal that Kirby is out to find.',
        notes: [
            'Every regular stage hides three shards. Some lie in plain sight, others behind obstacles or in hidden corners.',
            'Some can only be reached with a certain power or combo, so you can return to any cleared stage and try again with the right one.',
            'Every shard is needed to reach the final boss.',
        ],
    },
    {
        id: 'pickups',
        title: 'Pickups',
        summary: 'What to grab along the way.',
        rows: [
            { label: 'Food', detail: 'Eat it to win back health.' },
            { label: 'Yellow stars', detail: 'Gather enough of them and you earn an extra life.' },
            { label: '1-Up', detail: 'An extra life.' },
            { label: 'Invincibility candy', detail: 'Makes Kirby unhurtable for a short while.' },
            { label: 'Enemy Info Card', detail: 'A card about an enemy, kept under Enemy Info in the options.' },
        ],
        notes: ['Most stages end in a bonus game: Kirby jumps toward one of the prizes laid out on a blanket, such as food, stars, a life or a card.'],
    },
];

export const K64_BOSSES: readonly K64Person[] = [
    {
        id: 'whispy-woods',
        title: 'Whispy Woods',
        metIn: 'pop-star',
        summary: 'Apple-spitting tree that guards Pop Star.',
        where: 'Pop Star, the last stage',
        notes: ['Inhale the apples it spits and fire them back at it.', 'In the second half, watch for roots rising along the ground.'],
    },
    {
        id: 'pix',
        title: 'Pix',
        metIn: 'rock-star',
        summary: 'Three coloured diamonds that defend the pyramid.',
        where: 'Rock Star, the top of the pyramid',
        notes: ['The fight starts on a rising lift: nothing hurts them yet, so dodge their beams.', 'At the top, match colours: spit something back at the diamond of its colour.'],
    },
    {
        id: 'acro',
        title: 'Acro',
        metIn: 'aqua-star',
        summary: 'An orca that leaps about and spits out objects.',
        where: 'Aqua Star, the last stage',
        notes: ['Send back what it spits out by inhaling it.', 'Later the fight turns into a climb up a narrow channel, with Acro still after you.'],
    },
    {
        id: 'magman',
        title: 'Magman',
        metIn: 'neo-star',
        summary: 'A creature of living lava inside the volcano.',
        where: 'Neo Star, the volcano at the end',
        notes: ['Use what jumps out of the lava as ammunition: inhale it and spit it at him.', 'His face is the place to aim.'],
    },
    {
        id: 'hr-h',
        title: 'HR-H',
        metIn: 'shiver-star',
        summary: 'Giant robot that changes shape halfway through.',
        where: 'Shiver Star, the last stage',
        notes: ['Its own missiles are the best weapon against it: inhale one and fire it back.', 'Partway through, it rebuilds itself as HR-E, and the same trick still works.'],
    },
    {
        id: 'miracle-matter',
        title: 'Miracle Matter',
        metIn: 'ripple-star',
        summary: 'Many-sided shape that takes the form of each copy power.',
        where: 'Ripple Star, the last stage',
        notes: ['Each of its forms stands for one of the seven powers. Hit a form with that power, or a combo that has it in.'],
    },
    {
        id: 'zero-two',
        title: '0²',
        metIn: 'dark-star',
        summary: 'The last foe, a winged shape wearing a halo.',
        where: 'Dark Star, the only stage',
        notes: ['Stay on the move: what comes from its eye bursts, and it also gives off a green cloud.'],
    },
];

export const K64_ENEMIES: readonly K64Person[] = [
    {
        id: 'bouncy',
        title: 'Bouncy',
        metIn: 'pop-star',
        summary: 'Pink creature on a spring that hops in place.',
        where: 'Pop Star, the second stage',
        notes: ['It gives no power. A giant one blocks a room: inhale the small Bouncys and spit them at it.'],
    },
    {
        id: 'kacti',
        title: 'Kacti',
        metIn: 'rock-star',
        summary: 'Hopping cactus found across the desert.',
        where: 'Rock Star, the first stage',
        notes: ['On its first planet a giant one stands between Kirby and a shard; it poses little threat.'],
    },
    {
        id: 'kany',
        title: 'Kany',
        metIn: 'aqua-star',
        summary: 'Red crab that scuttles from side to side.',
        where: 'Aqua Star, the second stage',
        notes: ['Its giant cousin holds a room shut until it falls; stay clear of the claws.'],
    },
    {
        id: 'kapar',
        title: 'Kapar',
        metIn: 'aqua-star',
        summary: 'Green creature that throws a ring-shaped disc.',
        where: 'Aqua Star, the third stage',
        notes: ['Watch for the disc when a giant one blocks a room.'],
    },
    {
        id: 'blowfish',
        title: 'Blowfish',
        metIn: 'aqua-star',
        summary: 'Round sea creature that circles a room.',
        where: 'Aqua Star, the fourth stage',
        notes: ['The room with the giant one also holds Glunks: they make good ammunition.'],
    },
    {
        id: 'galbo',
        title: 'Galbo',
        metIn: 'neo-star',
        summary: 'Red legless dragon that breathes flames.',
        where: 'Neo Star, the first stage',
        notes: ['Keep out of the flames when a giant one bars the way.'],
    },
];
