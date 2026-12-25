import type { Condition, ReferenceEntry, ReferenceSection } from '@gameslate/sdk';
import { held, levelReveal } from './levels.js';
import {
    DK64_BACKSTORY,
    DK64_BOSSES,
    DK64_CAMERA,
    DK64_ENEMIES,
    DK64_HOW_TO_PLAY,
    DK64_KONG_KITS,
    DK64_PEOPLE,
    DK64_STORY,
    type Dk64CagedKong,
    type Dk64HowTo,
    type Dk64Meeting,
    type Dk64Person,
    type Dk64StoryStage,
} from './manual-text.js';
import { KEY_FLAGS, LEVELS } from './save.js';

/*
 * The Ref page read like a game's manual (the maintainer, 2026-12-21: "think of [the Ref page] a
 * little like the manuals that used to come with some games"): the backstory, the story so far,
 * the characters, how to play, the bosses and the enemies. The text is manual-text.ts; this file
 * says when each entry is safe to show, from what the pack already reads of the save:
 *  - a level's part of the story opens as its Levels entry and mission do (levels.ts'
 *    levelReveal: one of its golden bananas found, Hideout Helm once the seventh key is won), and
 *    Jungle Japes, shown from the start there, once its first golden banana is found;
 *  - a freed kong's entries open on their freed flag, which no run has seen set (README), so they
 *    also wait for the part of the level they were caged in: a misread flag can only hold the
 *    entry back, and the entry's level is never named before its own reveal;
 *  - the last battle opens on all eight keys with every level's part: the eighth key's flag
 *    hasn't been seen set either;
 *  - the Banana Fairy Princess and the camera she hands over once a fairy is photographed.
 * The booklet's own cast (Donkey Kong, Cranky, Funky, Candy, Wrinkly, Snide, Troff 'n' Scoff,
 * K. Lumsy, K. Rool) shows from the start, at the booklet's depth.
 */

/** The story's parts, in order: DK Isles, the seven levels, Hideout Helm, the last battle. */
export const DK64_STORY_ORDER: readonly Dk64StoryStage[] = [
    'dk-isles',
    'jungle-japes',
    'angry-aztec',
    'frantic-factory',
    'gloomy-galleon',
    'fungi-forest',
    'crystal-caves',
    'creepy-castle',
    'hideout-helm',
    'last-battle',
];

/* the first level shows from the start in the Levels list; its part waits for its first golden banana, as the others' reveals do */
const firstLevelBegun = (level: string): Condition => ({ counter: `gb-${level}`, gte: 1 });

function levelPart(level: string): Condition {
    if (level === LEVELS[0]?.id) return firstLevelBegun(level);
    const reveal = levelReveal(level);
    /* every level but the first has a reveal (levels.ts): a miss is a bug */
    if (reveal === undefined) throw new Error(`DK64: level ${level} has no reveal`);
    return reveal;
}

const LAST_BATTLE: Condition = {
    all: [...KEY_FLAGS.map((_, i) => held(`key-${i + 1}`)), ...LEVELS.map(l => levelPart(l.id))],
};

/** When each part of the story is safe to tell (undefined: from the start). */
export function storyReach(stage: Dk64StoryStage): Condition | undefined {
    switch (stage) {
        case 'dk-isles':
            return undefined;
        case 'last-battle':
            return LAST_BATTLE;
        case 'jungle-japes':
        case 'angry-aztec':
        case 'frantic-factory':
        case 'gloomy-galleon':
        case 'fungi-forest':
        case 'crystal-caves':
        case 'creepy-castle':
        case 'hideout-helm':
            return levelPart(stage);
    }
}

/** The level each kong is caged in (levels.ts' "Freed here" rows). */
export const KONG_CAGES: Readonly<Record<Dk64CagedKong, Dk64StoryStage>> = {
    diddy: 'jungle-japes',
    lanky: 'angry-aztec',
    tiny: 'angry-aztec',
    chunky: 'frantic-factory',
};

/** A kong is freed: their flag, with the part of the level they were caged in. */
export function kongFreed(kong: Dk64CagedKong): Condition {
    const cage = storyReach(KONG_CAGES[kong]);
    /* every cage is in a level, and every level's part has a reach */
    if (cage === undefined) throw new Error(`DK64: ${kong}'s cage has no reach`);
    return { all: [held(`kong-${kong}`), cage] };
}

/* the Princess hands over the camera before the first photo, so a fairy counted means she's met */
const FIRST_FAIRY: Condition = { counter: 'fairies', gte: 1 };

/** When someone first met as `metIn` is safe to name (undefined: from the start). */
export function meetingReach(metIn: Dk64Meeting): Condition | undefined {
    switch (metIn) {
        case 'start':
            return undefined;
        case 'first-fairy':
            return FIRST_FAIRY;
        case 'freed-diddy':
            return kongFreed('diddy');
        case 'freed-lanky':
            return kongFreed('lanky');
        case 'freed-tiny':
            return kongFreed('tiny');
        case 'freed-chunky':
            return kongFreed('chunky');
        case 'dk-isles':
        case 'jungle-japes':
        case 'angry-aztec':
        case 'frantic-factory':
        case 'gloomy-galleon':
        case 'fungi-forest':
        case 'crystal-caves':
        case 'creepy-castle':
        case 'hideout-helm':
        case 'last-battle':
            return storyReach(metIn);
    }
}

const withReveal = (c: Condition | undefined) => (c ? { revealWhen: c } : {});

export const DK64_STORY_SECTION_ID = 'story_so_far';
export const storyEntryId = (stage: Dk64StoryStage) => `story_${stage}`;

function personEntry(prefix: string, p: Dk64Person): ReferenceEntry {
    return {
        id: `${prefix}_${p.id}`,
        title: p.title,
        summary: p.summary,
        where: p.where,
        ...(p.notes ? { notes: [...p.notes] } : {}),
        ...withReveal(meetingReach(p.metIn)),
    };
}

function howToEntry(h: Dk64HowTo, reach?: Condition): ReferenceEntry {
    return {
        id: `how_${h.id}`,
        title: h.title,
        ...(h.summary ? { summary: h.summary } : {}),
        ...(h.rows ? { rows: h.rows.map(r => ({ ...r })) } : {}),
        ...(h.notes ? { notes: [...h.notes] } : {}),
        ...withReveal(reach),
    };
}

const CAGED: readonly Dk64CagedKong[] = ['diddy', 'lanky', 'tiny', 'chunky'];

/** The manual's sections, in the order a manual reads. */
export function manualSections(): ReferenceSection[] {
    const story: ReferenceEntry[] = DK64_STORY_ORDER.map(stage => {
        const t = DK64_STORY[stage];
        return { id: storyEntryId(stage), title: t.title, summary: t.summary, notes: [...t.notes], ...withReveal(storyReach(stage)) };
    });
    const kits: ReferenceEntry[] = (['dk', ...CAGED] as const).map(kong => {
        const k = DK64_KONG_KITS[kong];
        return {
            id: `how_kong_${kong}`,
            title: k.title,
            /* each kong's moves are drawn on a pad of their own */
            pad: 'n64' as const,
            summary: k.summary,
            rows: k.rows.map(r => ({ ...r })),
            ...(kong === 'dk' ? {} : { item: `kong-${kong}`, revealWhen: kongFreed(kong) }),
        };
    });
    return [
        {
            id: 'backstory',
            title: 'Backstory',
            entries: DK64_BACKSTORY.map(b => ({ id: `backstory_${b.id}`, title: b.title, summary: b.summary, notes: [...b.notes] })),
        },
        {
            id: DK64_STORY_SECTION_ID,
            title: 'The Story So Far',
            intro: 'Each part opens as the story reaches it: a level once its first golden banana is found.',
            entries: story,
        },
        {
            id: 'people',
            title: 'Characters',
            intro: 'The kongs and helpers the booklet introduces from the start; each kong you free once freed, and the rest once met.',
            entries: DK64_PEOPLE.map(p => personEntry('person', p)),
        },
        {
            id: 'how_to_play',
            pad: 'n64',
            title: 'How to Play',
            intro: 'The Nintendo 64 controller and what every kong can do. Each kong’s own kit is told once they are free.',
            entries: [...DK64_HOW_TO_PLAY.map(h => howToEntry(h)), ...kits, howToEntry(DK64_CAMERA, FIRST_FAIRY)],
        },
        { id: 'bosses', title: 'Bosses', intro: 'Each is told once its level opens.', entries: DK64_BOSSES.map(b => personEntry('boss', b)) },
        { id: 'enemies', title: 'Enemies', intro: 'Each is named once the level it is first met in opens.', entries: DK64_ENEMIES.map(e => personEntry('enemy', e)) },
    ];
}

export const DK64_MANUAL: ReferenceSection[] = manualSections();
