import { guard, guardNotNull, type Condition, type ReferenceSection } from '@gameslate/sdk';
import { PATHS, SAVE_SLOTS, type SaveSlotId } from './data.js';
import { SF64_BACKSTORY, SF64_HOW_TO_PLAY, SF64_PEOPLE, SF64_STORY, type Sf64Meeting, type Sf64StoryPart, type Sf64StoryPlanet } from './manual-text.js';
import { planetFlag } from './source.js';

/*
 * The Ref page read like a game's manual (the maintainer, 2026-12-21: "think of [the Ref page] a
 * little like the manuals that used to come with some games"): the backstory, the story so far,
 * the characters, how to play. The text is manual-text.ts; this file says when each part is safe
 * to show, from the one thing the pack reads of progress: the save's clear bits per planet
 * (SaveData.planet, set when a level is cleared, in Normal or in Expert: fox_map.c's
 * Map_SaveProgress, fox_hud.c's Bolse and Area 6 save).
 *
 * The save keeps every planet ever cleared, not one run's route, and Star Fox 64 branches. So a
 * planet's part opens on its own clear bit with a chain of cleared planets back to Corneria along
 * the map's paths (sPaths, data.ts): the save then shows a way the team really flew there, and a
 * misread bit can only hold a part back. No part opens on Venom's own clear: that is the ending.
 */

export const SF64_STORY_SECTION_ID = 'story_so_far';
export const storyEntryId = (part: Sf64StoryPart) => `story_${part}`;

/* the map's planet names (PATHS) as the save's slots; Venom is two slots, by the way in */
const SLOT_BY_NAME: Readonly<Record<string, SaveSlotId>> = Object.fromEntries(SAVE_SLOTS.map(s => [s.name, s.id]));
const VENOM_FROM: Readonly<Record<string, SaveSlotId>> = { Bolse: 'venom-bolse', 'Area 6': 'venom-area-6' };
/* a path's end as a slot: Venom's by the planet the path leaves */
const slotOf = (name: string, from: string): SaveSlotId => {
    const slot = name === 'Venom' ? VENOM_FROM[from] : SLOT_BY_NAME[name];
    guardNotNull(slot, `Star Fox 64 path ${from} -> ${name} names no save slot`);
    return slot;
};

/** The slots a path leads into each slot from: the map's paths, warps included. */
export const PREDECESSORS: ReadonlyMap<SaveSlotId, readonly SaveSlotId[]> = (() => {
    const into = new Map<SaveSlotId, SaveSlotId[]>();
    for (const [, from, to] of PATHS) {
        const target = slotOf(to, from);
        into.set(target, [...(into.get(target) ?? []), slotOf(from, from)]);
    }
    return into;
})();

export const FIRST_PLANET: SaveSlotId = 'corneria';

/** A planet's clear bit, set by a Normal or an Expert clear. */
export const planetCleared = (slot: SaveSlotId): Condition => ({
    any: [{ flag: planetFlag(slot, 'normalClear') }, { flag: planetFlag(slot, 'expertClear') }],
});

/*
 * One gate per slot, built once: spoilerProblems compares gates by their JSON, so each planet's
 * gate must read the same wherever it is used, and the recursion doesn't rebuild shared chains.
 */
const reachedCache = new Map<SaveSlotId, Condition>();
/* the slots being resolved: a cycle in the paths fails naming its planet, not as a stack overflow */
const resolving = new Set<SaveSlotId>();

/** The planet cleared, and a cleared planet before it on the map's paths, back to Corneria. */
export function planetReached(slot: SaveSlotId): Condition {
    const known = reachedCache.get(slot);
    if (known) return known;
    const before = PREDECESSORS.get(slot) ?? [];
    guard(slot === FIRST_PLANET || before.length > 0, `Star Fox 64 planet ${slot} has no path into it`);
    guard(!resolving.has(slot), `Star Fox 64 paths loop back to ${slot}`);
    resolving.add(slot);
    const gate: Condition = slot === FIRST_PLANET ? planetCleared(slot) : { all: [planetCleared(slot), { any: before.map(planetReached) }] };
    resolving.delete(slot);
    reachedCache.set(slot, gate);
    return gate;
}

/** Venom's way in open: Bolse or Area 6 reached. Venom's own clear opens nothing. */
export const venomAhead: Condition = { any: [planetReached('bolse'), planetReached('area-6')] };

/** Star Wolf met: Fortuna or Bolse reached (both fight them), or Venom from Area 6 cleared. */
export const starWolfMet: Condition = { any: [planetReached('fortuna'), planetReached('bolse'), planetReached('venom-area-6')] };

export function storyGate(part: Sf64StoryPart): Condition | undefined {
    if (part === 'start') return undefined;
    if (part === 'venom_ahead') return venomAhead;
    return planetReached(part);
}

export function meetingGate(met: Sf64Meeting): Condition | undefined {
    switch (met) {
        case 'start':
            return undefined;
        case 'katina':
            return planetReached('katina');
        case 'zoness':
            return planetReached('zoness');
        case 'star_wolf':
            return starWolfMet;
    }
}

/** The order the parts are listed in: the map's columns, left to right, then Venom. */
export const STORY_PLANETS: readonly Sf64StoryPlanet[] = [
    'corneria',
    'meteo',
    'sector-y',
    'fortuna',
    'katina',
    'aquas',
    'sector-x',
    'solar',
    'zoness',
    'titania',
    'macbeth',
    'sector-z',
    'bolse',
    'area-6',
];
export const STORY_ORDER: readonly Sf64StoryPart[] = ['start', ...STORY_PLANETS, 'venom_ahead'];

const reveal = (when: Condition | undefined): { revealWhen?: Condition } => (when ? { revealWhen: when } : {});

/** The manual's sections, in the order a manual reads. */
export function manualSections(): ReferenceSection[] {
    return [
        {
            id: 'backstory',
            title: 'Backstory',
            entries: SF64_BACKSTORY.map(b => ({ id: `backstory_${b.id}`, title: b.title, summary: b.summary, ...(b.notes.length > 0 ? { notes: [...b.notes] } : {}) })),
        },
        {
            id: SF64_STORY_SECTION_ID,
            title: 'The Story So Far',
            intro: 'Each world’s part opens once the save shows it cleared on a way from Corneria. Routes branch, so only the worlds flown open.',
            entries: STORY_ORDER.map(part => {
                const t = SF64_STORY[part];
                return { id: storyEntryId(part), title: t.title, summary: t.summary, ...(t.notes.length > 0 ? { notes: [...t.notes] } : {}), ...reveal(storyGate(part)) };
            }),
        },
        {
            id: 'people',
            title: 'Characters',
            intro: 'The team, its friends and its enemies, each named once the save has met them.',
            entries: SF64_PEOPLE.map(p => ({
                id: `person_${p.id}`,
                title: p.title,
                summary: p.summary,
                where: p.where,
                ...(p.notes ? { notes: [...p.notes] } : {}),
                ...reveal(meetingGate(p.met)),
            })),
        },
        {
            id: 'how_to_play',
            title: 'How to Play',
            intro: 'The controller, the Arwing’s moves, the three craft, pick-ups, wingmen, routes and saving.',
            entries: SF64_HOW_TO_PLAY.map(h => ({
                id: `how_${h.id}`,
                title: h.title,
                ...(h.summary ? { summary: h.summary } : {}),
                ...(h.rows ? { rows: h.rows.map(r => ({ ...r })) } : {}),
                ...(h.notes ? { notes: [...h.notes] } : {}),
            })),
        },
    ];
}

export const SF64_MANUAL: ReferenceSection[] = manualSections();
