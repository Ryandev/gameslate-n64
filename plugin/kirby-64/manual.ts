import type { Condition, ReferenceEntry, ReferenceSection } from '@gameslate/sdk';
import {
    K64_BACKSTORY,
    K64_BOSSES,
    K64_ENEMIES,
    K64_HOW_TO_PLAY,
    K64_PEOPLE,
    K64_STORY,
    type K64Friend,
    type K64HowTo,
    type K64Meeting,
    type K64Person,
    type K64StoryStage,
} from './manual-text.js';
import { SHARDS_PER_STAGE, shardCollectedBy } from './shards.js';
import { STAGES, WORLDS } from './stages.js';

/*
 * The Ref page read like a game's manual (the maintainer, 2026-12-21: "think of [the Ref page] a
 * little like the manuals that used to come with some games"): the backstory, the story so far,
 * the characters, how to play, the bosses and the enemies. The text is manual-text.ts; this file
 * says when each entry is safe to show, from the one thing the pack reads of the save: the file's
 * Crystal Shard bits (shards.ts, checked against TASVideos 7288M's snapshots: README).
 *  - Stages open one after another and planets one after another, so a shard counted in a stage
 *    proves every stage before it reached: a planet's part opens once a shard is counted on it or
 *    any planet after it. Pop Star's part, where the game starts, shows from the start.
 *  - Each friend holds the last shard of their Pop Star stage and gives it up once freed (the
 *    miniboss shards, save indexes 2, 5 and 8: given-shards.ts), so a friend opens on that bit, or
 *    on a shard in any later stage, which can't be reached without beating them.
 *  - Dark Star and its boss open only with every shard: the true final boss waits for them.
 */

export const K64_STORY_ORDER: readonly K64StoryStage[] = ['pop-star', 'rock-star', 'aqua-star', 'neo-star', 'shiver-star', 'ripple-star', 'dark-star'];

const TOTAL_SHARDS = STAGES.length * SHARDS_PER_STAGE;

/** A shard counted in the stage at `ordinal` (STAGES' order) or any stage after it. */
function reachedFrom(ordinal: number): Condition {
    const later = STAGES.slice(ordinal).map(s => ({ counter: `shards_${s.id}`, gte: 1 }));
    if (later.length === 0) throw new Error(`Kirby 64: no shard stage at or after ${ordinal}`);
    return { any: later };
}

function planetReached(planet: K64StoryStage): Condition {
    const world = WORLDS.findIndex(w => w.id === planet);
    const first = STAGES.findIndex(s => s.world === world);
    if (first < 0) throw new Error(`Kirby 64: ${planet} has no shard stage`);
    return reachedFrom(first);
}

const EVERY_SHARD: Condition = { counter: 'shards', gte: TOTAL_SHARDS };

/** When each part of the story is safe to tell (undefined: from the start). */
export function storyReach(stage: K64StoryStage): Condition | undefined {
    switch (stage) {
        case 'pop-star':
            return undefined;
        case 'dark-star':
            return EVERY_SHARD;
        case 'rock-star':
        case 'aqua-star':
        case 'neo-star':
        case 'shiver-star':
        case 'ripple-star':
            return planetReached(stage);
    }
}

/** The Pop Star stage each friend waits at the end of (0-based, STAGES' order). */
export const FRIEND_STAGES: Readonly<Record<K64Friend, number>> = { 'waddle-dee': 0, adeleine: 1, 'king-dedede': 2 };
/** The bit of a Pop Star stage's byte that the friend's shard sets (save index stage * 3 + 2). */
const FRIEND_SHARD_BIT = 2;

/** A friend is freed: their shard, or a shard in any stage after theirs. */
export function friendFreed(friend: K64Friend): Condition {
    const stage = FRIEND_STAGES[friend];
    return { any: [shardCollectedBy(0, stage, FRIEND_SHARD_BIT), reachedFrom(stage + 1)] };
}

/** When someone first met as `metIn` is safe to name (undefined: from the start). */
export function meetingReach(metIn: K64Meeting): Condition | undefined {
    switch (metIn) {
        case 'start':
            return undefined;
        case 'freed-waddle-dee':
            return friendFreed('waddle-dee');
        case 'freed-adeleine':
            return friendFreed('adeleine');
        case 'freed-king-dedede':
            return friendFreed('king-dedede');
        case 'pop-star':
        case 'rock-star':
        case 'aqua-star':
        case 'neo-star':
        case 'shiver-star':
        case 'ripple-star':
        case 'dark-star':
            return storyReach(metIn);
    }
}

const withReveal = (c: Condition | undefined) => (c ? { revealWhen: c } : {});

export const K64_STORY_SECTION_ID = 'story_so_far';
export const storyEntryId = (stage: K64StoryStage) => `story_${stage}`;

function personEntry(prefix: string, p: K64Person): ReferenceEntry {
    return {
        id: `${prefix}_${p.id}`,
        title: p.title,
        summary: p.summary,
        where: p.where,
        ...(p.notes ? { notes: [...p.notes] } : {}),
        ...withReveal(meetingReach(p.metIn)),
    };
}

function howToEntry(h: K64HowTo): ReferenceEntry {
    return {
        id: `how_${h.id}`,
        title: h.title,
        ...(h.summary ? { summary: h.summary } : {}),
        ...(h.rows ? { rows: h.rows.map(r => ({ ...r })) } : {}),
        ...(h.notes ? { notes: [...h.notes] } : {}),
    };
}

/** The manual's sections, in the order a manual reads. */
export function manualSections(): ReferenceSection[] {
    const story: ReferenceEntry[] = K64_STORY_ORDER.map(stage => {
        const t = K64_STORY[stage];
        return { id: storyEntryId(stage), title: t.title, summary: t.summary, notes: [...t.notes], ...withReveal(storyReach(stage)) };
    });
    return [
        {
            id: 'backstory',
            title: 'Backstory',
            entries: K64_BACKSTORY.map(b => ({ id: `backstory_${b.id}`, title: b.title, summary: b.summary, notes: [...b.notes] })),
        },
        {
            id: K64_STORY_SECTION_ID,
            title: 'The Story So Far',
            intro: 'Each part opens as the story reaches it: a planet once a Crystal Shard is found there.',
            entries: story,
        },
        {
            id: 'people',
            title: 'Characters',
            intro: 'Kirby, Ribbon and the cloud behind it all from the start; each friend once Kirby has set them free.',
            entries: K64_PEOPLE.map(p => personEntry('person', p)),
        },
        { id: 'how_to_play', pad: 'n64', title: 'How to Play', intro: 'The Nintendo 64 controller and what Kirby can do.', entries: K64_HOW_TO_PLAY.map(howToEntry) },
        { id: 'bosses', title: 'Bosses', intro: 'Each is told once its planet opens; the last only with every Crystal Shard.', entries: K64_BOSSES.map(b => personEntry('boss', b)) },
        { id: 'enemies', title: 'Enemies', intro: 'Each is named once the planet it is first met on opens.', entries: K64_ENEMIES.map(e => personEntry('enemy', e)) },
    ];
}

export const K64_MANUAL: ReferenceSection[] = manualSections();
