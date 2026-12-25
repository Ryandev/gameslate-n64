import type { Condition, ReferenceEntry, ReferenceSection } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';
import { CHAPTERS } from './data.js';
import {
    PM64_BACKSTORY,
    PM64_BOOT_MOVES,
    PM64_BOSSES,
    PM64_ENEMIES,
    PM64_HOW_TO_PLAY,
    PM64_PARTNER_ABILITIES,
    PM64_PEOPLE,
    PM64_STORY,
    type Pm64Person,
    type Pm64StoryStage,
} from './manual-text.js';
import { PM64_STORY as STORY_VALUES } from './story.js';

/*
 * The Ref page read like a game's manual (the maintainer, 2026-12-21: "think of [the Ref page] a
 * little like the manuals that used to come with some games"): the backstory, the story so far,
 * the characters, how to play, the bosses and the enemies. The text is manual-text.ts; this file
 * says when each entry is safe to show, from the save's story progress byte
 * (SaveData.globalBytes[0], read at STORY_INTRO in the live Gopher64 route, verify/pm64-peachs-castle.json; its values are
 * the decomp's enum StoryProgress, addresses.ts): a part of the story once the story reaches it,
 * a partner once the story has them join and their slot is set, a boss once the story has it
 * beaten, an enemy once the chapter it is first met in begins.
 */

const storyAt = (value: number): Condition => ({ counter: 'story', gte: value });

/** The first story value of a chapter (0 is the prologue): the chapter has begun. */
export function chapterBegun(chapter: number): number {
    const first = STORY_VALUES[chapter]?.[0];
    /* story.ts lists nine chapters (manual.test.ts): a miss is a bug */
    if (first === undefined) throw new Error(`Paper Mario: no story values for chapter ${chapter}`);
    return first;
}

/** The story's parts, in the order the game tells them. */
export const PM64_STORY_ORDER: readonly Pm64StoryStage[] = ['opening', 'prologue', 'star-summit', 'chapter-1', 'chapter-2', 'chapter-3', 'chapter-4', 'chapter-5', 'chapter-6', 'chapter-7', 'chapter-8'];

/** When each part of the story is safe to tell: once the story progress byte reaches it. */
export const PM64_STORY_REACH: ReadonlyMap<Pm64StoryStage, number> = new Map<Pm64StoryStage, number>([
    /* the party at the castle, which a new file opens on */
    ['opening', C.STORY_INTRO],
    ['prologue', chapterBegun(0)],
    ['star-summit', C.STORY_CH0_MET_STAR_SPIRITS],
    ...CHAPTERS.slice(1).map((c, i) => [c.id, chapterBegun(i + 1)] as const),
]);

function storyValueOf(stage: Pm64StoryStage): number {
    const value = PM64_STORY_REACH.get(stage);
    /* PM64_STORY_REACH holds every stage (manual.test.ts): a miss is a bug */
    if (value === undefined) throw new Error(`Paper Mario: no reach for ${stage}`);
    return value;
}

/*
 * A partner's slot (PlayerData.partners) hasn't been seen set in a run, so it is taken with the
 * story value at which that partner joins: a misread slot can only hold the entry back.
 */
const PARTNER_JOINS: Readonly<Record<string, number>> = {
    goombario: C.STORY_CH0_GOOMBARIO_JOINED_PARTY,
    kooper: C.STORY_CH1_KOOPER_JOINED_PARTY,
    bombette: C.STORY_CH1_BOMBETTE_JOINED_PARTY,
    parakarry: C.STORY_CH2_PARAKARRY_JOINED_PARTY,
    bow: C.STORY_CH3_BOW_JOINED_PARTY,
    watt: C.STORY_CH4_WATT_JOINED_PARTY,
    sushie: C.STORY_CH5_SUSHIE_JOINED_PARTY,
    lakilester: C.STORY_CH6_LAKILESTER_JOINED_PARTY,
};

export function partnerJoined(id: string): Condition {
    const joins = PARTNER_JOINS[id];
    /* every joining partner has a join value (manual.test.ts): a miss is a typo */
    if (joins === undefined) throw new Error(`Paper Mario: no join value for partner ${id}`);
    return { all: [{ has: `partner_${id}` }, storyAt(joins)] };
}

/* each Star Spirit by the chapter that frees it (chapter 5's spirit leaves Mario as it ends) */
export const PM64_STAR_SPIRITS = ['eldstar', 'mamar', 'skolar', 'muskular', 'misstar', 'klevar', 'kalmar'] as const;

/** The story value past which chapter `chapter` (1 to 7) has freed its Star Spirit. */
export function spiritFreed(chapter: number): Condition {
    const c = CHAPTERS[chapter];
    /* CHAPTERS lists chapters 1 to 7 (data.ts): a miss is a bug */
    if (c === undefined) throw new Error(`Paper Mario: no chapter ${chapter}`);
    return storyAt(c.endsAt);
}

/**
 * When each person is safe to name: the booklet's cast from the start (null), the rest as the
 * story meets them.
 */
export const PM64_PEOPLE_REACH: ReadonlyMap<string, Condition | null> = new Map<string, Condition | null>([
    ...['mario', 'peach', 'bowser', 'kammy-koopa', 'luigi', 'twink', 'star-spirits'].map(id => [id, null] as const),
    ...Object.keys(PARTNER_JOINS).map(id => [id, partnerJoined(id)] as const),
    /* he picks a fight in the prologue; the story keeps no "met" value, so he waits for his own beating */
    ['jr-troopa', storyAt(C.STORY_CH0_DEFEATED_JR_TROOPA)],
    ...PM64_STAR_SPIRITS.map((id, i) => [id, spiritFreed(i + 1)] as const),
]);

/** Each chapter's boss, once the story has it beaten (the game keeps no "met" value for them). */
export const PM64_BOSS_REACH: ReadonlyMap<string, number> = new Map([
    ['goomba-king', C.STORY_CH0_DEFEATED_GOOMBA_KING],
    ['koopa-bros', C.STORY_CH1_DEFEATED_KOOPA_BROS],
    ['tutankoopa', C.STORY_CH2_DEFEATED_TUTANKOOPA],
    ['tubba-blubba', C.STORY_CH3_DEFEATED_TUBBA_BLUBBA],
    ['general-guy', C.STORY_CH4_DEFEATED_GENERAL_GUY],
    ['lava-piranha', C.STORY_CH5_DEFEATED_LAVA_PIRANHA],
    ['huff-n-puff', C.STORY_CH6_DEFEATED_HUFF_N_PUFF],
    ['crystal-king', C.STORY_CH7_DEFEATED_CRYSTAL_KING],
]);

/** Each enemy by the part of the story it is first met in. */
export const PM64_ENEMY_MET_IN: ReadonlyMap<string, Pm64StoryStage> = new Map<string, Pm64StoryStage>([
    ['goomba', 'prologue'],
    ['koopa-troopa', 'chapter-1'],
    ['bob-omb', 'chapter-1'],
    ['pokey', 'chapter-2'],
    ['clubba', 'chapter-3'],
    ['shy-guy', 'chapter-4'],
    ['lakitu', 'chapter-6'],
]);

/*
 * The boots' level (PlayerData.bootsLevel) was read at 0 in the route, never above: each boot move
 * also waits for the story value at which the Super Boots are found.
 */
type BootMove = keyof typeof PM64_BOOT_MOVES;
const BOOT_MOVE_ORDER: readonly BootMove[] = ['spin-jump', 'tornado-jump'];
const BOOT_MOVE_REACH: Readonly<Record<BootMove, Condition>> = {
    'spin-jump': { all: [{ counter: 'boots', gte: 1 }, storyAt(C.STORY_CH3_GOT_SUPER_BOOTS)] },
    'tornado-jump': { all: [{ counter: 'boots', gte: 2 }, storyAt(C.STORY_CH3_GOT_SUPER_BOOTS)] },
};

function getReach<V>(map: ReadonlyMap<string, V>, key: string, what: string): V {
    const reach = map.get(key);
    /* every entry of manual-text.ts has its reach here (manual.test.ts): a miss is a typo */
    if (reach === undefined) throw new Error(`Paper Mario: no reach for ${what} ${key}`);
    return reach;
}

const withReveal = (c: Condition | null) => (c ? { revealWhen: c } : {});

export const PM64_STORY_SECTION_ID = 'story_so_far';
export const storyEntryId = (stage: Pm64StoryStage) => `story_${stage}`;

function personEntry(prefix: string, p: Pm64Person, reach: Condition | null): ReferenceEntry {
    return {
        id: `${prefix}_${p.id}`,
        title: p.title,
        summary: p.summary,
        where: p.where,
        ...(p.notes ? { notes: [...p.notes] } : {}),
        ...withReveal(reach),
    };
}

function storyTitle(stage: Pm64StoryStage, own: string | undefined): string {
    if (own !== undefined) return own;
    const chapter = CHAPTERS.find(c => c.id === stage);
    /* a part with no title of its own is a chapter's (manual.test.ts) */
    if (chapter === undefined) throw new Error(`Paper Mario: story part ${stage} has no title`);
    /* not the chapter's own title: that is the mission's, drawn before the part opens, and
     * spoilerProblems would read it as naming the gated part */
    return `${chapter.title.split(':')[0] ?? chapter.title} begins`;
}

/** The manual's sections, in the order a manual reads. */
export function manualSections(): ReferenceSection[] {
    const story: ReferenceEntry[] = PM64_STORY_ORDER.map(stage => {
        const t = PM64_STORY[stage];
        return { id: storyEntryId(stage), title: storyTitle(stage, t.title), summary: t.summary, notes: [...t.notes], revealWhen: storyAt(storyValueOf(stage)) };
    });
    const partnerAbilities: ReferenceEntry[] = Object.entries(PM64_PARTNER_ABILITIES).map(([id, a]) => ({
        id: `how_partner_${id}`,
        title: a.title,
        item: `partner_${id}`,
        summary: a.summary,
        rows: [{ label: 'How', detail: a.how, buttons: ['cdown'], ...(a.when ? { when: [...a.when] } : {}) }],
        revealWhen: partnerJoined(id),
    }));
    const bootMoves: ReferenceEntry[] = BOOT_MOVE_ORDER.map(key => {
        const h = PM64_BOOT_MOVES[key];
        return {
            id: `how_${h.id}`,
            title: h.title,
            ...(h.summary ? { summary: h.summary } : {}),
            ...(h.notes ? { notes: [...h.notes] } : {}),
            revealWhen: BOOT_MOVE_REACH[key],
        };
    });
    return [
        {
            id: 'backstory',
            title: 'Backstory',
            entries: PM64_BACKSTORY.map(b => ({ id: `backstory_${b.id}`, title: b.title, summary: b.summary, notes: [...b.notes] })),
        },
        {
            id: PM64_STORY_SECTION_ID,
            title: 'The Story So Far',
            intro: 'Each part opens as the story reaches it, and tells only how that chapter begins.',
            entries: story,
        },
        {
            id: 'people',
            title: 'Characters',
            intro: 'Each is named once the story meets them: a partner once they join, a Star Spirit once freed.',
            entries: PM64_PEOPLE.map(p => personEntry('person', p, getReach(PM64_PEOPLE_REACH, p.id, 'person'))),
        },
        {
            id: 'how_to_play',
            pad: 'n64',
            title: 'How to Play',
            intro: 'The Nintendo 64 controller, battles and badges. Each partner’s skill is told once they join, each boot move once Mario has the boots.',
            entries: [
                ...PM64_HOW_TO_PLAY.map(h => ({
                    id: `how_${h.id}`,
                    title: h.title,
                    ...(h.summary ? { summary: h.summary } : {}),
                    ...(h.rows ? { rows: h.rows.map(r => ({ ...r })) } : {}),
                    ...(h.notes ? { notes: [...h.notes] } : {}),
                })),
                ...partnerAbilities,
                ...bootMoves,
            ],
        },
        {
            id: 'bosses',
            title: 'Bosses',
            intro: 'Each is named once Mario has beaten it.',
            entries: PM64_BOSSES.map(b => personEntry('boss', b, storyAt(getReach(PM64_BOSS_REACH, b.id, 'boss')))),
        },
        {
            id: 'enemies',
            title: 'Enemies',
            intro: 'Each is named once the chapter it is first met in begins.',
            entries: PM64_ENEMIES.map(e => personEntry('enemy', e, storyAt(storyValueOf(getReach(PM64_ENEMY_MET_IN, e.id, 'enemy'))))),
        },
    ];
}

export const PM64_MANUAL: ReferenceSection[] = manualSections();
