import type { ReferenceSection } from '@gameslate/sdk';
import { manualEntry } from '../manual-entry.js';
import { D64_BACKSTORY, D64_HOW_TO_PLAY } from './manual-text.js';

/*
 * The Ref page read like a game's manual (the maintainer, 2026-12-21: "think of [the Ref page] a
 * little like the manuals that used to come with some games"): the backstory and how to play,
 * after the pack's own Levels. The text is manual-text.ts.
 *
 * Every entry shows from the start, and there is no Story So Far: the pack reads only the level
 * being played (gamemap) and what the player holds in it, all lost at the title, and no record of
 * levels finished (the game keeps none but the password). A part opened by the live level would
 * close again on the title. The README's Limitations say so (D64REF-02).
 */

/** The manual's sections, in the order a manual reads. */
export const D64_MANUAL: ReferenceSection[] = [
    {
        id: 'backstory',
        title: 'Backstory',
        intro: 'How things stand as the game opens.',
        entries: D64_BACKSTORY.map(t => manualEntry('backstory', t)),
    },
    {
        id: 'how_to_play',
        pad: 'n64',
        title: 'How to Play',
        intro: 'Starting, the buttons, getting about, weapons, health, dangers, secrets and saving.',
        entries: D64_HOW_TO_PLAY.map(t => manualEntry('how', t)),
    },
];
