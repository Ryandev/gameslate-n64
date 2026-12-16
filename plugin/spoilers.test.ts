import { spoilerProblems } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { LEVEL_CHIPS, LEVEL_LAYOUTS } from './donkey-kong-64/levels.js';
import plugin from './live.js';

/* the levels held back until reached: Jungle Japes and DK Isles show from the start */
const gatedLevels = LEVEL_LAYOUTS.filter(l => l.revealWhen !== undefined).map(l => l.id);

/*
 * Always-drawn text (a title, a chip) names nothing a pack gates with revealWhen: the core's
 * spoiler level would hold the gated thing back and the text would give it away (design rule 11,
 * the sdk template's pack test).
 *
 * Problems left for a later pass, each with why it isn't fixed here. The list may only shrink:
 * a listed key that no longer has a problem fails, so it's taken off when it's fixed.
 */
const PENDING: Readonly<Record<string, readonly { keys: readonly string[]; why: string }[]>> = {
    'donkey-kong-64': [
        {
            /* LEVEL_LAYOUTS carry their level's revealWhen, but sdk 0.6.0's spoilerProblems
             * draws every layout title with no gate */
            keys: gatedLevels.map(id => `layout ${id}`),
            why: "spoilerProblems doesn't read a layout's revealWhen",
        },
        {
            /* a chip has no revealWhen; these show only while Kong is in their level (`when`), and
             * their prompts need the level's name, which {location} (a map) doesn't give */
            keys: LEVEL_CHIPS.filter(c => gatedLevels.includes(c.id)).map(c => `chip ${c.id}`),
            why: 'a chip shown only inside its level names it',
        },
    ],
};

const keyOf = (problem: string) => problem.slice(0, problem.indexOf(':'));

describe('DESIGN-13: spoilerProblems', () => {
    for (const pack of plugin.packs) {
        const pending = new Set((PENDING[pack.id] ?? []).flatMap(p => p.keys));
        it(`${pack.id}: no always-drawn text names what revealWhen holds back`, () => {
            const problems = spoilerProblems(pack.catalogue);
            expect(problems.filter(p => !pending.has(keyOf(p)))).toEqual([]);
            /* every pending key still has its problem: a fixed one comes off the list */
            expect([...pending].filter(k => !problems.some(p => keyOf(p) === k))).toEqual([]);
        });
    }
});
