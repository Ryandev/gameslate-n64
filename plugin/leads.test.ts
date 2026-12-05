import { describe, expect, it } from 'vitest';
import { raNote } from './leads.js';
import { MK64_FIELDS } from './mario-kart-64/source.js';

/*
 * The address translation, pinned where it can be checked: Mario Kart 64's decompilation builds
 * the US ROM byte-identical, so where an RA note and a decomp symbol describe the same variable,
 * the translated note must land on it (README: RetroAchievements).
 */
describe('RA notes, translated, land on the decompilation\'s variables', () => {
    it.each([
        ['laps (s32)', raNote(0x164390, 4), MK64_FIELDS.laps.guest],
        ['currentRank (s16 in Player)', raNote(0x0f6996, 2), MK64_FIELDS.rank.guest],
        ['gCharacterSelections[0] (s8)', raNote(0x0e86ab, 1), 0x800e86a8],
        ['gCupSelection (s8)', raNote(0x18ee0a, 1), 0x8018ee09],
    ])('%s', (_, note, guest) => {
        expect(note.guest).toBe(guest);
    });
});
