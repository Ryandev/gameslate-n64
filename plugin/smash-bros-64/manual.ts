import { guardNotNull, type Condition, type ReferenceSection } from '@gameslate/sdk';
import { FIGHTER_SLUGS, FIGHTERS, SSB_UNLOCKS } from './data.js';
import { SSB_BACKSTORY, SSB_FIGHTERS, SSB_HOW_TO_PLAY, type SsbFighterSlug } from './manual-text.js';

/*
 * The Ref page read like a game's manual (the maintainer, 2026-12-21: "think of [the Ref page] a
 * little like the manuals that used to come with some games"): the backstory, the fighters, how
 * to play. The text is manual-text.ts. A fighting game has no story to hold back; what it holds
 * back is who the four secret fighters are. Each opens on the save's own unlock bit for them
 * (LBBackupData.unlock_mask, data.ts's SSB_UNLOCKS), which the pack already reads; before the
 * save has loaded the bit is unread, so the fighter stays back.
 */

export const FIGHTERS_SECTION_ID = 'fighters';
export const fighterEntryId = (slug: SsbFighterSlug) => slug;

/** The unlock flag of each secret fighter, by the fighter kind its unlock names. */
const SECRET_FLAG: ReadonlyMap<number, string> = new Map(SSB_UNLOCKS.flatMap(u => (u.fkind === undefined ? [] : [[u.fkind, u.flag] as const])));

/** When a fighter may be named: always for a starter, once unlocked for a secret one. */
export function fighterReveal(fkind: number): Condition | undefined {
    const flag = SECRET_FLAG.get(fkind);
    return flag === undefined ? undefined : { flag };
}

/* starters first, then the secret four (by fighter kind): what's open from the start comes first */
const FIGHTER_ORDER: readonly number[] = [
    ...FIGHTERS.map((_, k) => k).filter(k => !SECRET_FLAG.has(k)),
    ...FIGHTERS.map((_, k) => k).filter(k => SECRET_FLAG.has(k)),
];

const reveal = (when: Condition | undefined): { revealWhen?: Condition } => (when ? { revealWhen: when } : {});

function fighters(): ReferenceSection {
    return {
        id: FIGHTERS_SECTION_ID,
        title: 'Fighters',
        defaultOpen: true,
        intro: 'Eight to start with. Four more are secret: each joins once beaten in a challenge.',
        entries: FIGHTER_ORDER.map(k => {
            const slug = FIGHTER_SLUGS[k];
            guardNotNull(slug, `Smash 64 has no slug for fighter ${k}`);
            const t = SSB_FIGHTERS[slug];
            return {
                id: fighterEntryId(slug),
                title: t.title,
                summary: t.summary,
                rows: t.specials.map(r => ({ ...r })),
                ...(t.notes.length > 0 ? { notes: [...t.notes] } : {}),
                ...reveal(fighterReveal(k)),
            };
        }),
    };
}

/** The manual's sections, in the order a manual reads. */
export function manualSections(): ReferenceSection[] {
    return [
        {
            id: 'backstory',
            title: 'Backstory',
            entries: SSB_BACKSTORY.map(b => ({ id: `backstory_${b.id}`, title: b.title, summary: b.summary, ...(b.notes.length > 0 ? { notes: [...b.notes] } : {}) })),
        },
        fighters(),
        {
            id: 'how_to_play',
            pad: 'n64',
            title: 'How to Play',
            intro: 'The controller, damage and knock-offs, attacking and defending, items, the rules and the modes.',
            entries: SSB_HOW_TO_PLAY.map(h => ({
                id: `how_${h.id}`,
                title: h.title,
                summary: h.summary,
                ...(h.rows ? { rows: h.rows.map(r => ({ ...r })) } : {}),
                ...(h.notes ? { notes: [...h.notes] } : {}),
            })),
        },
    ];
}

export const SSB_MANUAL: ReferenceSection[] = manualSections();
