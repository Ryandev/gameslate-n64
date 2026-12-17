import { spoilerProblems } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import plugin from './live.js';

/*
 * Always-drawn text (a title, a heading, a chip) names nothing a pack gates with revealWhen: the
 * core's spoiler level would hold the gated thing back and the text would give it away (design
 * rule 11, the sdk template's pack test). No pack keeps a known problem: Donkey Kong 64's level
 * chips wait for their level's reveal (SPOILERS-26), and Super Mario 64's cap courses sit under a
 * heading naming no cap (SPOILERS-17, sdk 0.7.0 checks section headings).
 */
describe('DESIGN-13: spoilerProblems', () => {
    for (const pack of plugin.packs) {
        it(`${pack.id}: no always-drawn text names what revealWhen holds back`, () => {
            expect(spoilerProblems(pack.catalogue)).toEqual([]);
        });
    }
});
