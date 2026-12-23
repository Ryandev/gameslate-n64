import type { CollectibleEntry, CollectibleSet, Condition } from '@gameslate/sdk';
import { chapterListed, chapterReveal, CHAPTERS, taskDone, type ConkerChapter, type ConkerScene } from './chapters.js';
import { getLevel } from './levels.js';

/*
 * The checklists Items' Save slot counts open (design rule 12), as the Chapters menu lists them
 * (chapters.ts): a chapter once one of its scenes is listed, a scene once its task's bit is set.
 * A chapter's rows wait for it as its mission does, so none names a chapter the save hasn't reached.
 */

type Chapter = (typeof CHAPTERS)[number];

/* the menu always lists the first chapter (save_updateListPage), so with a slot in play it is reached */
const FIRST_CHAPTER_REACHED: Condition = { counter: 'chaptersReached', gte: 1 };

const ownLevelName = (ch: ConkerChapter): string => {
    const own = ch.levels[0];
    if (own === undefined) throw new Error(`Conker chapter ${ch.slug} has no level`);
    return getLevel(own).name;
};

const chapterRow = (ch: Chapter, i: number): CollectibleEntry => ({
    id: `reached-${ch.slug}`,
    name: ch.title,
    locationName: 'Chapters',
    where: `Starts: ${ownLevelName(ch)}.`,
    collectedBy: i === 0 ? FIRST_CHAPTER_REACHED : chapterListed(ch),
    ...chapterReveal(ch.slug),
});

const sceneRow = (ch: Chapter, s: ConkerScene, i: number): CollectibleEntry => ({
    id: `scene-${ch.slug}-${i + 1}`,
    name: `Scene ${i + 1}`,
    /* no locationId: the rows are headed by chapter, not by level (two chapters start scenes at the windmill) */
    locationName: ch.title,
    where: `Starts: ${getLevel(s.level).name}.`,
    collectedBy: taskDone(s.task),
    ...chapterReveal(ch.slug),
});

export const CONKER_CHECKLISTS: CollectibleSet[] = [
    { id: 'chapters-reached', title: 'Chapters', noun: 'chapter', counter: 'chaptersReached', entries: CHAPTERS.map(chapterRow) },
    { id: 'scenes-reached', title: 'Scenes', noun: 'scene', counter: 'scenesReached', entries: CHAPTERS.flatMap(ch => ch.scenes.map((s, i) => sceneRow(ch, s, i))) },
];
