import { n64Theme } from '../n64-theme.js';
import { noLabelsContext, type CatalogueItem, type CatalogueMission, type GamePack } from '@gameslate/sdk';
import { PIN_CATEGORIES } from './pin-categories.js';
import { GAME_ID, MAX_WEDGES, type Sm64SaveFlag } from './source.js';
import { ACTS_PER_COURSE, CASTLE_STARS, castleStarFlag, MAIN_COURSE_COUNT, SM64_COURSES, starFlag, TOTAL_STARS } from './stars.js';

/*
 * What Super Mario 64 means to GameSlate: Mario's power meter, lives, coins and stars, the course
 * and act he's in, the 120 Power Stars as missions (one per star, under its course), the cap
 * switches and castle keys, and the doors stars open. Every condition names an id this file or
 * source.ts declares.
 */

const ITEMS: CatalogueItem[] = [
    { id: 'wing-cap', label: 'Wing Cap switch', category: 'caps', short: 'Wing', source: 'Tower of the Wing Cap' },
    { id: 'metal-cap', label: 'Metal Cap switch', category: 'caps', short: 'Metal', source: 'Cavern of the Metal Cap' },
    { id: 'vanish-cap', label: 'Vanish Cap switch', category: 'caps', short: 'Vanish', source: 'Vanish Cap under the Moat' },
    { id: 'basement-key', label: 'Basement key', category: 'keys', short: 'Key 1', source: 'Bowser in the Dark World' },
    { id: 'upstairs-key', label: 'Upstairs key', category: 'keys', short: 'Key 2', source: 'Bowser in the Fire Sea' },
];

/** The heading over the three courses named for a cap: a course's own name would give its cap away. */
export const CAP_COURSES_SECTION = 'Cap switch courses';

/*
 * A course named for its cap holds its star back with the cap's Ref entry, on the cap switch
 * (the item whose source it is), and sits under a heading naming no cap: a section heading is
 * drawn whatever its quests keep back (SPOILERS-17).
 */
for (const cap of ITEMS.filter(i => i.category === 'caps')) {
    if (!SM64_COURSES.some(c => c.name === cap.source)) throw new Error(`Super Mario 64: no course is ${cap.id}'s source "${cap.source}"`);
}

const courseMissions: CatalogueMission[] = SM64_COURSES.flatMap(course => {
    const cap = ITEMS.find(i => i.category === 'caps' && i.source === course.name);
    if (cap) {
        return course.stars.map((_, bit) => ({
            id: starFlag(course.slug, bit),
            title: course.name,
            group: 'side' as const,
            section: CAP_COURSES_SECTION,
            location: course.slug,
            done: { flag: starFlag(course.slug, bit) },
            revealWhen: { has: cap.id },
        }));
    }
    return course.stars.map((title, bit) => ({
        id: starFlag(course.slug, bit),
        title,
        group: course.num <= MAIN_COURSE_COUNT ? ('main' as const) : ('side' as const),
        section: course.num <= MAIN_COURSE_COUNT ? `${course.num}. ${course.name}` : course.name,
        location: course.slug,
        done: { flag: starFlag(course.slug, bit) },
    }));
});

const castleMissions: CatalogueMission[] = CASTLE_STARS.map((title, bit) => ({
    id: castleStarFlag(bit),
    title,
    group: 'side',
    section: 'Castle secret stars',
    done: { flag: castleStarFlag(bit) },
}));

/* Star doors: the stars each needs (oBhvParams >> 24) and the save flag its unlocking sets, from
 * get_door_save_file_flag and interact_door (interaction.c); the endless stairs set none */
const DOORS: ReadonlyArray<{ id: string; stars: number; opens: string; flag?: Sm64SaveFlag }> = [
    { id: 'pss', stars: 1, opens: "The Princess's Secret Slide", flag: 'pssDoorUnlocked' },
    { id: 'wf', stars: 1, opens: "Whomp's Fortress", flag: 'wfDoorUnlocked' },
    { id: 'jrb', stars: 3, opens: 'Jolly Roger Bay', flag: 'jrbDoorUnlocked' },
    { id: 'ccm', stars: 3, opens: 'Cool, Cool Mountain', flag: 'ccmDoorUnlocked' },
    { id: 'bitdw', stars: 8, opens: 'Bowser in the Dark World', flag: 'bitdwDoorUnlocked' },
    { id: 'bitfs', stars: 30, opens: 'Dire, Dire Docks and Bowser in the Fire Sea', flag: 'bitfsDoorUnlocked' },
    { id: 'third-floor', stars: 50, opens: 'The third floor', flag: 'fiftyStarDoor' },
    { id: 'endless-stairs', stars: 70, opens: 'The endless stairs to Bowser in the Sky' },
];

const LOCATIONS: Readonly<Record<string, string>> = {
    menus: 'the menus',
    ending: 'the ending',
    'castle-inside': 'inside the castle',
    'castle-grounds': 'the castle grounds',
    'castle-courtyard': 'the castle courtyard',
    ...Object.fromEntries(SM64_COURSES.map(c => [c.slug, c.name])),
};

export const placeName = (locationId: string) => LOCATIONS[locationId] ?? locationId;

/* the act and the star it is for: act a is the course's star a (star_select.c); the reader
 * reports gCurrActNum as the game holds it, and only 1..6 has a star */
function actFact(act: number, slug: string, titleOf: (slug: string, bit: number) => string): string {
    return act >= 1 && act <= ACTS_PER_COURSE ? `act ${act}, for ${titleOf(slug, act - 1)}` : `act ${act}`;
}

export const sm64Pack: GamePack = {
    /* the title's navy and the Power Star */
    theme: {
        ...n64Theme({ base: '#0b1230', accent: '#ffd23f', page: ['#ffd23f', '#c99a12'] }),
        /* the HUD's own glyphs (hud-icons.ts); the app's stand in until the player's assets are built */
        tabIcons: { missions: 'power_star', inventory: 'mario_head' },
    },
    id: GAME_ID,
    title: 'Super Mario 64',
    world: { unitsPerMeter: 100 },
    catalogue: {
        items: ITEMS,
        counters: [
            { id: 'wedges', label: 'Power', max: MAX_WEDGES, role: 'health' },
            { id: 'lives', label: 'Lives', icon: 'mario_head' },
            { id: 'coins', label: 'Coins', icon: 'coin' },
            { id: 'stars', label: 'Stars', max: TOTAL_STARS, icon: 'power_star' },
            { id: 'savedStars', label: 'Stars saved', max: TOTAL_STARS },
            /* where the player stands now, not progress toward a whole: there is nothing to list (design rule 12) */
            { id: 'act', label: 'Act', max: 6, amount: true },
            { id: 'coinScore', label: 'Best coins here' },
        ],
        flagSets: [],
        inventoryLayouts: [
            /* the power meter shows the wedges already (role 'health'): a counter of them would say it twice */
            { kind: 'counters', id: 'mario', title: 'Mario', counters: ['lives', 'coins', 'stars'] },
            { kind: 'counters', id: 'course', title: 'This course', counters: ['act', 'coinScore'] },
            { kind: 'slotGrid', id: 'switches', title: 'Cap switches and keys', columns: 5, slots: ['wing-cap', 'metal-cap', 'vanish-cap', 'basement-key', 'upstairs-key'] },
        ],
        missions: [...courseMissions, ...castleMissions],
        collectibles: [],
        reference: [
            {
                id: 'star-doors',
                title: 'Star doors',
                /* said once, not on every door; the endless stairs, which keep no flag, say theirs */
                intro: 'A door stays unlocked once Mario opens it with enough stars.',
                entries: DOORS.map(d => ({
                    id: `door-${d.id}`,
                    title: d.opens,
                    needsText: `${d.stars} ${d.stars === 1 ? 'star' : 'stars'}`,
                    ...(d.flag ? {} : { notes: ['Mario can climb them only with this many stars, every time.'] }),
                })),
            },
            {
                id: 'caps',
                title: 'Caps',
                entries: [
                    { id: 'wing', title: 'Wing Cap', notes: ['Triple jump or fire from a cannon to fly.'], revealWhen: { has: 'wing-cap' } },
                    { id: 'metal', title: 'Metal Cap', notes: ['Heavy and unhurt: walks under water and through gas and flames.'], revealWhen: { has: 'metal-cap' } },
                    { id: 'vanish', title: 'Vanish Cap', notes: ['Passes through grates and some walls; enemies cannot touch Mario.'], revealWhen: { has: 'vanish-cap' } },
                ],
            },
        ],
        chips: [
            {
                id: 'star-hint',
                label: 'Hint for this course',
                prompt: 'In Super Mario 64 I am in {location} on act {counter:act}. Give me a spoiler-light hint for a star I still need here.',
                when: { counter: 'act', gte: 1 },
            },
            {
                id: 'low-power',
                label: 'Where to heal?',
                prompt: 'In Super Mario 64 I am in {location} with {counter:wedges} of 8 power wedges. Where can I refill nearby?',
                when: { counter: 'wedges', lte: 3 },
            },
        ],
        pinRules: [],
        /* stars and secrets are what a course asks the player to find, so they wait to be shown;
         * a star's card names it and leaves how it appears to the AI */
        pinCategories: [
            { id: PIN_CATEGORIES.redCoins, label: 'Red coins', shownByDefault: true, icon: 'bonus', cardSentences: 2 },
            { id: PIN_CATEGORIES.stars, label: 'Power Stars', shownByDefault: false, icon: 'item', cardSentences: 1 },
            { id: PIN_CATEGORIES.secrets, label: 'Secrets', shownByDefault: false, icon: 'secret', cardSentences: 1 },
            { id: PIN_CATEGORIES.oneUps, label: '1-up mushrooms', shownByDefault: true, icon: 'health', cardSentences: 1 },
            { id: PIN_CATEGORIES.boxes, label: '! boxes', shownByDefault: true, icon: 'powerup', cardSentences: 2 },
            { id: PIN_CATEGORIES.cannons, label: 'Cannons', shownByDefault: true, icon: 'switch', cardSentences: 2 },
            { id: PIN_CATEGORIES.pipes, label: 'Warp pipes', shownByDefault: true, icon: 'door', cardSentences: 1 },
            { id: PIN_CATEGORIES.starDoors, label: 'Star doors', shownByDefault: true, icon: 'door', cardSentences: 1 },
        ],
    },
    /* the catalogue's titles unless the core passes the labels built from the player's ROM */
    describeState: (state, context = noLabelsContext(sm64Pack.catalogue)) => {
        const c = state.counters ?? {};
        /* no saved stars on the menus: no file has been chosen */
        const facts = [placeName(state.locationId), ...(c.savedStars !== undefined ? [`${c.savedStars} of ${TOTAL_STARS} stars saved`] : [])];
        if (state.phase !== 'in_stage' && state.phase !== 'paused') return facts;
        const course = SM64_COURSES.find(k => k.slug === state.locationId);
        const titleOf = (slug: string, bit: number) => context.missionTitle(starFlag(slug, bit));
        const missing = course ? course.stars.flatMap((_, bit) => (state.flags[starFlag(course.slug, bit)] ? [] : [titleOf(course.slug, bit)])) : [];
        return [
            ...facts,
            `power ${c.wedges ?? '?'}/8, ${c.lives ?? '?'} lives, ${c.coins ?? '?'} coins`,
            ...(c.act !== undefined && course ? [actFact(c.act, course.slug, titleOf)] : []),
            ...(course && missing.length > 0 ? [`stars still to get here: ${missing.join('; ')}`] : []),
            ...(['wing', 'metal', 'vanish'].filter(cap => state.flags[`${cap}CapOn`]).map(cap => `wearing the ${cap} cap`)),
        ];
    },
};
