import type { Condition, ReferenceEntry, ReferenceSection } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';
import { STAGES } from './data.js';
import { GE_BACKSTORY, GE_HIDDEN, GE_HOW_TO_PLAY, GE_PEOPLE, GE_STORY, GE_VILLAINS, type GePerson, type GeStage } from './manual-text.js';

/*
 * The Ref page read like a game's manual (the maintainer, 2026-12-21: "think of [the Ref page] a
 * little like the manuals that used to come with some games"): the backstory, the story so far,
 * the characters, how to play. The text is manual-text.ts; this file says when each entry is safe
 * to show, from the one thing the pack reads of the save: which missions the selected folder has
 * completed, and on which difficulty (source.ts, `completed`).
 *  - A mission's part opens once the mission is open to play: every mission before it completed
 *    on some difficulty (fileIsStageUnlockedAtDifficulty, file2.c: a mission opens on the one
 *    before it completed, and that one could only be played with the one before it done). Asking
 *    for the whole chain rather than the last mission alone means a misread save byte can open a
 *    part only if every earlier mission's time reads set too.
 *  - Aztec opens with every mission from Dam to Cradle completed on Secret Agent, or every one on
 *    00 Agent; Egypt with every one from Dam to Aztec on 00 Agent (the same function: a bonus
 *    mission is LOCKED below its difficulty, and opens only through the all-before-it loop).
 *  - The save read is the decomp's (byte-identical build, `saves` at the linker map's address)
 *    and no run has yet watched a completion set it: the README lists it under Caveats.
 * Off a chosen folder (title, file select) no save is read, so every gated part reads unknown.
 */

/** A difficulty's bit in a mission's `completed` byte (source.ts: 1 << DIFFICULTY). */
const BIT_AGENT = 1 << C.DIFFICULTY_AGENT;
const BIT_SECRET = 1 << C.DIFFICULTY_SECRET;
const BIT_00 = 1 << C.DIFFICULTY_00;
const ANY_SAVED = BIT_AGENT | BIT_SECRET | BIT_00;

const AZTEC = STAGES.findIndex(s => s.id === 'aztec');
const EGYPT = STAGES.findIndex(s => s.id === 'egypt');

/** Every mission before `index` (STAGES' order) completed on a difficulty in `mask`. */
function everyBefore(index: number, mask: number): Condition {
    if (index < 1) throw new Error(`GoldenEye 007: no mission before ${index}`);
    return { all: STAGES.slice(0, index).map((_, i) => ({ bit: { set: 'completed', index: i, mask } })) };
}

/** When a mission's part (and those first met in it) is safe to tell; undefined: from the start. */
export function missionOpen(stage: GeStage): Condition | undefined {
    const index = STAGES.findIndex(s => s.id === stage);
    if (index < 0) throw new Error(`GoldenEye 007: no mission ${stage}`);
    if (index === 0) return undefined;
    if (index === AZTEC) return { any: [everyBefore(AZTEC, BIT_SECRET), everyBefore(AZTEC, BIT_00)] };
    if (index === EGYPT) return everyBefore(EGYPT, BIT_00);
    return everyBefore(index, ANY_SAVED);
}

const withReveal = (c: Condition | undefined) => (c ? { revealWhen: c } : {});

export const GE_STORY_SECTION_ID = 'story_so_far';
export const storyEntryId = (stage: GeStage) => `story_${stage}`;

function personEntry(prefix: string, p: GePerson): ReferenceEntry {
    return {
        id: `${prefix}_${p.id}`,
        title: p.title,
        summary: p.summary,
        where: p.where,
        ...(p.notes ? { notes: [...p.notes] } : {}),
        ...withReveal(p.metIn === 'start' ? undefined : missionOpen(p.metIn)),
    };
}

/** The manual's sections, in the order a manual reads. */
export function manualSections(): ReferenceSection[] {
    const story: ReferenceEntry[] = STAGES.map(s => {
        const t = GE_STORY[s.id];
        return { id: storyEntryId(s.id), title: t.title, summary: t.summary, notes: [...t.notes], ...withReveal(missionOpen(s.id)) };
    });
    return [
        {
            id: 'backstory',
            title: 'Backstory',
            entries: GE_BACKSTORY.map(b => ({ id: `backstory_${b.id}`, title: b.title, summary: b.summary, notes: [...b.notes] })),
        },
        {
            id: GE_STORY_SECTION_ID,
            title: 'The Story So Far',
            intro: 'Each part opens once its mission is open in the chosen folder: every mission before it completed.',
            entries: story,
        },
        { id: 'people', title: 'Characters', intro: 'Bond’s side, as the briefings introduce them.', entries: GE_PEOPLE.map(p => personEntry('person', p)) },
        { id: 'villains', title: 'Villains', intro: 'Who Bond is up against, as the briefings introduce them.', entries: GE_VILLAINS.map(p => personEntry('villain', p)) },
        {
            id: 'hidden_villains',
            title: 'Hidden Villains',
            intro: 'Each is named once the mission they wait in is open.',
            entries: GE_HIDDEN.map(p => personEntry('hidden', p)),
        },
        {
            id: 'how_to_play',
            pad: 'n64',
            title: 'How to Play',
            intro: 'The Nintendo 64 controller, the watch and what a mission asks.',
            entries: GE_HOW_TO_PLAY.map(h => ({
                id: `how_${h.id}`,
                title: h.title,
                ...(h.summary ? { summary: h.summary } : {}),
                ...(h.rows ? { rows: h.rows.map(r => ({ ...r })) } : {}),
                ...(h.notes ? { notes: [...h.notes] } : {}),
            })),
        },
    ];
}

export const GE_MANUAL: ReferenceSection[] = manualSections();
