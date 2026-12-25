/*
 * The Ref manual's text (manual.ts wires when each entry shows), in our own words, written from a
 * list of bare facts, each backed by two of the sources the commit names or by the decomp (the
 * buttons, dates and numbers), with the sources shut; `gameslate-plugin overlap` finds no run of 6
 * or more words shared with them. Names of people, places, items and festivals only; no game text.
 * Nothing here tells how a festival, a rival or the father's visit turns out.
 */

import type { ManualText } from '../manual-entry.js';

export type Hm64ManualText = ManualText;

export const HM64_BACKSTORY: readonly Hm64ManualText[] = [
    {
        id: 'start',
        title: 'Where it begins',
        summary: 'Your grandfather has died, and his farm is yours.',
        rows: [
            { label: 'Day one', detail: 'Spring 3, year 1, with a walk round the village led by the Mayor.' },
            { label: 'The house', detail: "Grandpa's own, small and old." },
            { label: 'Company', detail: "A dog of your own." },
            { label: 'The land', detail: 'Stumps, stones and weeds all over it.' },
            { label: 'Neighbours', detail: 'Green Ranch, and Flower Bud Village.' },
            { label: 'Year 3', detail: 'On Summer 1 your father comes to see what you have made of the farm.' },
        ],
    },
    {
        id: 'new_game',
        title: 'Starting a game',
        summary: 'One player; four save files on the cartridge.',
        rows: [
            { label: 'You name', detail: 'Yourself, the farm and the dog.' },
            { label: 'Birthday', detail: 'The 25th of a season you pick.' },
        ],
    },
];

/* the five the game lets you marry, by the pack's own names (source.ts BACHELORETTES) */
export const HM64_BACHELORETTES: readonly Hm64ManualText[] = [
    {
        id: 'maria',
        title: 'Maria, the librarian',
        summary: 'At the desk of the village library.',
        where: "The library, or the Mayor's house.",
        rows: [{ label: 'Family', detail: 'The Mayor and his wife.' }],
    },
    {
        id: 'popuri',
        title: "Popuri, the florist's daughter",
        summary: 'Often by the flower shop.',
        where: 'In or beside the flower shop.',
        rows: [{ label: 'Family', detail: 'Lillia and Basil.' }],
    },
    {
        id: 'elli',
        title: "Elli, the baker's helper",
        summary: 'Behind the counter at the bakery.',
        where: 'The bakery, which is also her home.',
        rows: [{ label: 'Family', detail: 'Ellen, her grandmother.' }],
    },
    {
        id: 'ann',
        title: "Ann, the rancher's daughter",
        summary: 'Out with the animals on Green Ranch.',
        where: 'Green Ranch.',
        rows: [{ label: 'Family', detail: 'Doug, her father, and Gray, her brother.' }],
    },
    {
        id: 'karen',
        title: 'Karen, the barmaid',
        summary: 'Serves at the bar in the evening.',
        where: 'The vineyard by day, the bar at night.',
        rows: [{ label: 'Family', detail: 'Gotz and Sasha, who run the vineyard.' }],
    },
];

/*
 * The rest of the village, each by the name the map's dots give them (exits.ts HM64_NPC_NAMES),
 * grouped by where they live. One shape for all: the role, what they do for you, the place, the
 * family; no character traits, which are the sources' own telling.
 */
export const HM64_TOWNSFOLK: readonly Hm64ManualText[] = [
    {
        id: 'mayor',
        title: "Mayor, the village's head",
        summary: 'Shows you round the village on day one.',
        where: "The Mayor's house, or out in town.",
        rows: [{ label: 'Family', detail: 'His wife, and Maria.' }],
    },
    {
        id: 'mayors_wife',
        title: "Mayor's Wife, Maria's mother",
        summary: 'Wife of the Mayor.',
        where: "The Mayor's house.",
        rows: [{ label: 'Family', detail: 'The Mayor, and Maria.' }],
    },
    {
        id: 'lillia',
        title: 'Lillia, the florist',
        summary: 'Owns the flower shop.',
        where: 'The flower shop.',
        rows: [{ label: 'Family', detail: 'Basil, and Popuri.' }],
    },
    {
        id: 'basil',
        title: 'Basil, the botanist',
        summary: 'Plants are his study.',
        where: 'The flower shop.',
        rows: [{ label: 'Family', detail: 'Lillia, and Popuri.' }],
    },
    {
        id: 'jeff',
        title: 'Jeff, the baker',
        summary: 'Cakes, pies and cookies are his.',
        where: 'The bakery.',
    },
    {
        id: 'ellen',
        title: "Ellen, Elli's grandmother",
        summary: 'The bakery is her home too.',
        where: 'The bakery.',
        rows: [{ label: 'Family', detail: 'Elli.' }],
    },
    {
        id: 'rick',
        title: 'Rick, the tool seller',
        summary: 'Owns the tool shop.',
        where: 'The tool shop.',
        rows: [{ label: 'Stock', detail: 'Brush, milker, shears and furniture; later a blue feather.' }, { label: 'Family', detail: 'Cousin to Ann and Gray.' }],
    },
    {
        id: 'saibara',
        title: 'Saibara, the craftsman',
        summary: 'Keeps the shop of crafts next to Rick.',
        where: 'The craft shop.',
    },
    {
        id: 'doug',
        title: "Doug, the ranch's owner",
        summary: 'Sells: livestock, feed, animal medicine.',
        where: 'Green Ranch.',
        rows: [{ label: 'Family', detail: 'Ann and Gray.' }],
    },
    {
        id: 'gray',
        title: 'Gray, the ranch hand',
        summary: 'Tends the animals at Green Ranch.',
        where: 'Green Ranch.',
        rows: [{ label: 'Family', detail: 'Doug, and Ann.' }],
    },
    {
        id: 'gotz',
        title: 'Gotz, the vintner',
        summary: 'Owns the vineyard.',
        where: 'The vineyard.',
        rows: [{ label: 'Family', detail: 'Sasha, and Karen.' }],
    },
    {
        id: 'sasha',
        title: "Sasha, Karen's mother",
        summary: 'Lives at the vineyard.',
        where: 'The vineyard house.',
        rows: [{ label: 'Family', detail: 'Gotz, and Karen.' }],
    },
    {
        id: 'kai',
        title: 'Kai, the vineyard hand',
        summary: 'Works the vines for Gotz.',
        where: 'The vineyard.',
    },
    {
        id: 'potion_master',
        title: 'Potion Master, the herb doctor',
        summary: 'Sells medicine.',
        where: 'The potion shop.',
        rows: [{ label: 'Family', detail: 'Kent and Stu, his grandsons.' }],
    },
    {
        id: 'kent',
        title: 'Kent, the boy',
        summary: 'One of two brothers.',
        where: 'The potion shop.',
        rows: [{ label: 'Family', detail: 'Stu, and the Potion Master.' }],
    },
    {
        id: 'stu',
        title: "Stu, Kent's brother",
        summary: 'The other brother.',
        where: 'The potion shop.',
        rows: [{ label: 'Family', detail: 'Kent, and the Potion Master.' }],
    },
    {
        id: 'midwife',
        title: "Midwife, May's grandmother",
        summary: 'Delivers babies.',
        where: 'Her own house in the village.',
        rows: [{ label: 'Family', detail: 'The Shipper, her son, and May.' }],
    },
    {
        id: 'may',
        title: 'May, the little girl',
        summary: 'The youngest in that house.',
        where: "The Midwife's house.",
        rows: [{ label: 'Family', detail: 'The Shipper, and the Midwife.' }],
    },
    {
        id: 'shipper',
        title: 'Shipper, the buyer',
        summary: 'Empties your shipping bins and pays you for them.',
        where: 'Your farm, each evening.',
        rows: [{ label: 'Family', detail: 'The Midwife, and May.' }],
    },
    {
        id: 'pastor',
        title: 'Pastor, the minister',
        summary: 'The church is his.',
        where: 'The church.',
    },
    {
        id: 'duke',
        title: 'Duke, the barkeeper',
        summary: 'Pours the drinks.',
        where: 'The bar.',
    },
    {
        id: 'harris',
        title: 'Harris, the mail carrier',
        summary: 'Brings the post.',
        where: 'His round, all over the valley.',
    },
    {
        id: 'cliff',
        title: 'Cliff, the wanderer',
        summary: 'Has a falcon, Cain.',
        where: 'No fixed place.',
        rows: [{ label: 'Family', detail: "Karen's cousin." }],
    },
    {
        id: 'greg',
        title: 'Greg, the fisherman',
        summary: 'The fishing pole comes from him.',
        where: 'A tent by the river.',
    },
    {
        id: 'master_carpenter',
        title: 'Master Carpenter, the builder',
        summary: 'Adds rooms to the house for gold and lumber.',
        where: 'The carpenters’ cabin on the mountain.',
        rows: [{ label: 'Crew', detail: 'Two carpenters.' }],
    },
];

/* once the pack reads the wedding (milestone_married), and the child (milestone_baby) */
export const HM64_STORY: Readonly<Record<'wedded' | 'child', Hm64ManualText>> = {
    wedded: {
        id: 'wedded',
        title: 'Wedded life',
        summary: 'There are two of you on the farm now.',
        rows: [
            { label: 'Needed for a baby', detail: 'A baby bed in the house, and a contented wife.' },
            { label: 'Earliest birth', detail: '90 days on from the wedding.' },
            { label: 'Chores', detail: 'Shared, for as long as she is content.' },
        ],
    },
    child: {
        id: 'child',
        title: 'A child at home',
        summary: 'You pick the name once the baby arrives.',
        rows: [{ label: 'At the birth', detail: 'The Midwife, in the farmhouse.' }],
    },
};

export const HM64_HOW_TO_PLAY: readonly Hm64ManualText[] = [
    {
        id: 'controls',
        title: 'The buttons',
        summary: 'Walk, act with A, swing a tool with B.',
        rows: [
            { label: 'Control Stick', detail: 'Walk, and pick in menus.', buttons: ['stick'], short: 'Walk' },
            { label: 'A Button', detail: 'Talk, pick up, open doors.', buttons: ['A'], short: 'Talk, pick up, open doors' },
            { label: 'A Button, holding something', detail: 'Give it, put it down or throw it.', buttons: ['A'], when: ['holding something'], short: 'Give, put down or throw' },
            { label: 'A Button, riding', detail: 'Get off.', buttons: ['A'], short: 'Get off the horse' },
            { label: 'B Button', detail: 'Use the tool you have out.', buttons: ['B'], short: 'Use your tool' },
            { label: 'B Button, held', detail: 'Let go for a strong swing.', buttons: ['B'], when: ['held'], short: 'Strong swing' },
            { label: 'Z Button', detail: 'Tells you what you are holding.', buttons: ['Z'], when: ['holding something'], short: 'Say what you’re holding' },
            { label: 'C Up', detail: 'Stow what you are holding in the rucksack.', buttons: ['cup'], when: ['holding something'], short: 'Stow what you hold' },
            { label: 'C Down', detail: 'Eat what you are holding.', buttons: ['cdown'], when: ['holding something'], short: 'Eat what you hold' },
            { label: 'C Left', detail: 'Whistle for the horse.', buttons: ['cleft'], short: 'Whistle for the horse' },
            { label: 'C Right', detail: 'Whistle for the dog.', buttons: ['cright'], short: 'Whistle for the dog' },
            { label: 'L and R Buttons', detail: 'Turn the view, on the farm only.', buttons: ['L', 'R'], when: ['at the right spot'], short: 'Turn the view' },
            { label: 'START', detail: 'The rucksack screen.', buttons: ['start'], short: 'Rucksack' },
        ],
    },
    {
        id: 'day',
        title: 'A day and its stamina',
        summary: 'Work tires you; bed puts you right.',
        rows: [
            { label: 'Stamina', detail: "Spent by each swing of a tool; a night's sleep fills it, food gives a little back." },
            { label: 'Falling ill', detail: 'Risked by overwork, by work in the rain, and by work late at night.' },
            { label: 'Shops', detail: 'Keep hours, and close on the daytime festivals; the bar opens in the evening.' },
            { label: 'Sunday morning', detail: 'Church service; most villagers attend.' },
        ],
    },
    {
        id: 'seasons',
        title: 'Seasons and weather',
        summary: 'Four seasons of 30 days each make a year.',
        rows: [
            { label: 'Weather', detail: 'Sun, rain, snow, and now and then a typhoon.' },
            { label: 'Rain', detail: 'Waters the fields for you.' },
            { label: 'Season’s end', detail: 'Unpicked crops die off.' },
            { label: 'Your TV', detail: 'Channel 1 the forecast, 2 the coming events, 3 farming tips.' },
        ],
    },
    {
        id: 'crops',
        title: 'Fields and crops',
        summary: 'Steps: clear, till, sow, water daily.',
        rows: [
            { label: 'Clearing', detail: 'The sickle for weeds, the hammer for stones, the axe for stumps, which give lumber.' },
            { label: 'Seed bags', detail: 'One bag sows nine squares, 3 by 3.' },
            { label: 'Seeds', detail: 'From the flower shop; each season brings its own.' },
            { label: 'Spring', detail: 'Turnips, potatoes, cabbage.' },
            { label: 'Summer', detail: 'Corn, tomatoes.' },
            { label: 'Autumn', detail: 'Eggplant.' },
            { label: 'Winter', detail: 'Nothing grows outdoors; a greenhouse lets you grow strawberries.' },
            { label: 'Grass', detail: 'Cut with the sickle, it is fodder; it grows without water.' },
            { label: 'Wild food', detail: 'Herbs, berries, fruit and mushrooms in the hills; some mushrooms make you ill.' },
            { label: 'Flowers', detail: 'For gifts and for show; they have no price.' },
        ],
    },
    {
        id: 'animals',
        title: 'Animals',
        summary: 'Dog and horse, then livestock from the ranch.',
        rows: [
            { label: 'Dog', detail: 'Yours from the first day.' },
            { label: 'Horse', detail: 'A foal, free from Green Ranch in spring of year 1; ride it once grown.' },
            { label: 'Feed first', detail: 'The ranch sells no animal to a farm without the feed for it.' },
            { label: 'Chickens', detail: 'From Green Ranch; up to six; the incubator hatches eggs.' },
            { label: 'Cows', detail: "From Green Ranch; Rick's milker milks them; a Miracle Potion means a calf in 21 days." },
            { label: 'Sheep', detail: "From Green Ranch; Rick's shears take the wool, a week between shearings." },
            { label: 'Daily care', detail: 'Food and a brushing; indoors when it rains.' },
            { label: 'A sick cow', detail: 'Medicine from Green Ranch.' },
        ],
    },
    {
        id: 'tools',
        title: 'Tools and upgrades',
        summary: 'Three levels each, shown by the colour of the tool.',
        rows: [
            { label: 'From day one', detail: 'Sickle, hoe, axe, hammer, watering can.' },
            { label: 'Colours', detail: 'Plain, silver, gold.' },
            { label: 'Raised by', detail: 'Work done with that tool.' },
            { label: 'A higher level', detail: 'Less time per job.' },
            { label: 'Carried', detail: 'Up to 8 tools and up to 8 goods.' },
            { label: 'Toolbox', detail: 'In the house, for the rest.' },
            { label: 'Watering can', detail: 'Fill it at the well.' },
        ],
    },
    {
        id: 'shipping',
        title: 'Shipping and gold',
        summary: 'What goes in a shipping bin is paid for that evening.',
        rows: [
            { label: 'Bins', detail: 'One by the fields, and more for eggs, milk and wool.' },
            { label: 'Collected by', detail: 'The Shipper, every evening.' },
            { label: 'The horse', detail: 'Its saddlebags take crops and ship them too.' },
        ],
    },
    {
        id: 'marriage',
        title: 'Marriage',
        summary: 'A church wedding, held on a Sunday.',
        rows: [
            { label: 'Candidates', detail: 'Maria, Popuri, Elli, Ann, Karen.' },
            { label: 'The day', detail: 'The first Sunday after she accepts.' },
            { label: 'Needs', detail: 'A kitchen in the house, the blue feather, and her heart at pink, its top colour.' },
            { label: 'Blue feather', detail: 'Rick’s shop, once one of the five is ready.' },
        ],
    },
    {
        id: 'festivals',
        title: 'Festivals',
        summary: 'Most fill the Town Square; the daytime ones shut the shops.',
        rows: [
            { label: 'Spring', detail: 'New Year’s Festival (from year 2), Planting Festival, Horse Race, Flower Festival.' },
            { label: 'Summer', detail: 'Fireworks, Vegetable Festival, Firefly Festival, Sea Festival.' },
            { label: 'Autumn', detail: 'Cow Festival, Harvest Festival, Egg Festival, a second Horse Race.' },
            { label: 'Winter', detail: 'Thanksgiving, Dog Race, Starry Night, Spirit Festival, New Year’s Eve.' },
            { label: 'Races', detail: 'Enter your own horse or dog, or bet on the others for medals, which buy prizes.' },
        ],
    },
    {
        id: 'saving',
        title: 'Saving',
        summary: 'The diary by the bed saves the game.',
        rows: [{ label: 'Without it', detail: 'Bed still ends the day, unsaved.' }],
    },
];
