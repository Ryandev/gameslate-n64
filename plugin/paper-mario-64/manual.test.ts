import { createEvaluationContext, evaluate, referenceFound, spoilerProblems, spoilerView, type GameState, type ReferenceEntry } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS } from './addresses.js';
import { PM64_PARTNER_ABILITIES } from './manual-text.js';
import { PM64_STORY_ORDER, PM64_STORY_SECTION_ID, storyEntryId } from './manual.js';
import { pm64Pack } from './pack.js';
import { PM64_STORY } from './story.js';

const cat = pm64Pack.catalogue;
const section = (id: string) => {
    const s = cat.reference.find(x => x.id === id);
    if (!s) throw new Error(`no Ref section ${id}`);
    return s;
};
const entry = (sectionId: string, id: string) => {
    const e = section(sectionId).entries.find(x => x.id === id);
    if (!e) throw new Error(`no Ref entry ${sectionId}/${id}`);
    return e;
};
const story = () => section(PM64_STORY_SECTION_ID).entries;

/* a file in play at this story progress, holding these partners, with these boots */
const save = (storyValue: number, partners: readonly string[] = [], boots = 0): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 1 },
    locationId: 'toad-town',
    position: null,
    objectives: {},
    inventory: partners.map(p => `partner_${p}`),
    flags: {},
    counters: { story: storyValue, boots },
});
/* the title and file select: no file is chosen, so no story, partner or boots is known */
const UNREAD: GameState = { phase: 'menu', provenance: { source: 'ram', asOf: 1 }, locationId: 'menus', position: null, objectives: {}, flags: {}, counters: {} };
/* the value a new file starts on (STORY_INTRO, read in the live route, verify/pm64-peachs-castle.json) */
const NEW_FILE = save(-128);
const EVERY_PARTNER = Object.keys(PM64_PARTNER_ABILITIES);

const reveal = (e: ReferenceEntry, s: GameState) => (e.revealWhen ? evaluate(e.revealWhen, s, createEvaluationContext(cat, s)) : 'met');
const views = (e: ReferenceEntry, s: GameState) => {
    const ctx = createEvaluationContext(cat, s);
    return (['found', 'left', 'all'] as const).map(level =>
        spoilerView(level, { found: referenceFound(e, s, ctx), safe: e.revealWhen ? evaluate(e.revealWhen, s, ctx) : undefined, kind: 'title' }),
    );
};
const openIn = (sectionId: string, s: GameState) =>
    section(sectionId)
        .entries.filter(e => reveal(e, s) === 'met')
        .map(e => e.id);

/* the end and the power that wins it, and the Star Powers the Spirits give once freed */
const TWISTS = ['Star Beam', 'Peach Beam', 'Star Ship'];
const STAR_POWERS = ['Focus', 'Refresh', 'Lullaby', 'Star Storm', 'Chill Out', 'Smooch', 'Time Out', 'Up & Away'];

const MANUAL_SECTIONS = ['backstory', PM64_STORY_SECTION_ID, 'people', 'how_to_play', 'bosses', 'enemies'];
const manual = () => cat.reference.filter(s => MANUAL_SECTIONS.includes(s.id));
const texts = (e: ReferenceEntry) => [e.title, e.summary ?? '', e.where ?? '', ...(e.notes ?? []), ...(e.rows ?? []).flatMap(r => [r.label, r.detail])];
/* a name as a whole word, singular or plural ("Lakitus" names "Lakitu", "Goomba" names "Goombas") */
const wordIn = (name: string) => {
    const stem = name.replace(/s$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?<![\\p{L}])${stem}(?:s|es)?(?![\\p{L}])`, 'iu');
};

describe("PMREF-01: Ref reads like the game's manual", () => {
    it('PMREF-01: reads in a manual’s order, before the areas', () => expect(cat.reference.map(s => s.id)).toEqual([...MANUAL_SECTIONS, 'areas']));

    it('PMREF-01: leaves no TODO in any entry', () =>
        expect(manual().flatMap(s => [s.title, s.intro ?? '', ...s.entries.flatMap(texts)]).filter(t => /TODO/.test(t))).toEqual([]));

    it('PMREF-01: gives every person, boss and enemy a Where line and a one-line summary that doesn’t name it', () => {
        const titled = [...section('people').entries, ...section('bosses').entries, ...section('enemies').entries];
        expect(titled.length).toBeGreaterThan(30);
        for (const e of titled) {
            expect(e.where, e.id).toBeTruthy();
            expect(e.summary, e.id).toMatch(/^[^\n]{1,80}$/);
            const name = e.title.split(',')[0]?.trim() ?? e.title;
            expect(e.summary, e.id).not.toMatch(wordIn(name));
        }
    });

    it('PMREF-01: drops the old bare partner list, which the Characters now hold', () => expect(cat.reference.map(s => s.id)).not.toContain('partners'));
});

describe('PMREF-02: the story so far opens with the story progress', () => {
    it('PMREF-02: tells the opening, the prologue, the Star Spirits’ plea, then each chapter, titled by its number', () => {
        expect(PM64_STORY_ORDER).toEqual(['opening', 'prologue', 'star-summit', 'chapter-1', 'chapter-2', 'chapter-3', 'chapter-4', 'chapter-5', 'chapter-6', 'chapter-7', 'chapter-8']);
        expect(story().map(e => e.id)).toEqual(PM64_STORY_ORDER.map(storyEntryId));
        expect(story().map(e => e.title).slice(3)).toEqual(Array.from({ length: 8 }, (_, i) => `Chapter ${i + 1} begins`));
        expect(entry(PM64_STORY_SECTION_ID, 'story_prologue').title).toBe('Prologue begins');
    });

    /* [part, the first story value it opens on]: the decomp's enum StoryProgress, written out here
     * (STORY_INTRO, STORY_CH0_WAKE_UP, STORY_CH0_MET_STAR_SPIRITS, then each chapter's first value) */
    const GATES: ReadonlyArray<readonly [string, number]> = [
        ['opening', -128],
        ['prologue', -127],
        ['star-summit', -106],
        ['chapter-1', -102],
        ['chapter-2', -72],
        ['chapter-3', -51],
        ['chapter-4', -12],
        ['chapter-5', 8],
        ['chapter-6', 42],
        ['chapter-7', 61],
        ['chapter-8', 90],
    ];

    it.each(GATES)('PMREF-02: %s opens at story value %i and stays back one short of it', (stage, value) => {
        const e = entry(PM64_STORY_SECTION_ID, `story_${stage}`);
        expect(reveal(e, save(value))).toBe('met');
        expect(reveal(e, save(value - 1))).toBe('unmet');
    });

    it('PMREF-02: a new file opens only the opening; the rest is "?" at level 2 and left out at level 1', () => {
        expect(openIn(PM64_STORY_SECTION_ID, NEW_FILE)).toEqual(['story_opening']);
        for (const e of story().slice(1)) expect(views(e, NEW_FILE), e.id).toEqual(['withheld', 'masked', 'shown']);
    });

    it('PMREF-02: no part tells an end: no boss, Star Spirit, Star Power or twist, and no one beaten or freed', () => {
        const ends = [
            ...section('bosses').entries.map(e => e.title.split(',')[0]?.trim() ?? e.title),
            ...section('people').entries.filter(e => /^person_(eldstar|mamar|skolar|muskular|misstar|klevar|kalmar|jr-troopa)$/.test(e.id)).map(e => e.title),
            ...STAR_POWERS,
            ...TWISTS,
        ];
        expect(ends).toHaveLength(8 + 8 + STAR_POWERS.length + TWISTS.length);
        /* the chapter titles name two bosses' places, drawn anyway: a part may name the place, as its title does */
        const placeNames = ['Koopa Bros.', 'Tubba Blubba'];
        for (const e of story())
            for (const t of texts(e)) {
                for (const n of ends.filter(x => !placeNames.includes(x))) expect(t, e.id).not.toMatch(wordIn(n));
                expect(t, e.id).not.toMatch(/\b(beats?|beaten|defeat\w*|frees|freed|rescue\w*)\b/i);
            }
    });

    it('PMREF-02: every story value the manual gates on belongs to the chapter its name says', () => {
        const used = Object.entries(CONSTANTS).filter(([k]) => /^STORY_CH\d_/.test(k));
        expect(used.length).toBeGreaterThan(20);
        for (const [name, value] of used) expect(PM64_STORY[Number(name.charAt(8))], name).toContain(value);
    });

    it('PMREF-02: holds every part back while no file is chosen', () => {
        for (const e of story()) {
            expect(reveal(e, UNREAD), e.id).toBe('unknown');
            expect(views(e, UNREAD), e.id).toEqual(['withheld', 'masked', 'shown']);
        }
    });
});

describe('PMREF-03: characters, bosses and enemies are named as the story meets them', () => {
    it('PMREF-03: names the booklet’s cast from the start, and nobody else', () =>
        expect(section('people').entries.filter(e => e.revealWhen === undefined).map(e => e.id)).toEqual([
            'person_mario',
            'person_peach',
            'person_bowser',
            'person_kammy-koopa',
            'person_luigi',
            'person_twink',
            'person_star-spirits',
        ]));

    /* [partner, the story value they join at]: the decomp's STORY_CH<n>_<NAME>_JOINED_PARTY */
    const JOINS: ReadonlyArray<readonly [string, number]> = [
        ['goombario', -115],
        ['kooper', -92],
        ['bombette', -83],
        ['parakarry', -70],
        ['bow', -36],
        ['watt', 2],
        ['sushie', 15],
        ['lakilester', 51],
    ];

    it('PMREF-03: covers every partner who joins', () => expect(JOINS.map(([p]) => p).sort()).toEqual([...EVERY_PARTNER].sort()));

    it.each(JOINS)('PMREF-03: %s is named, and their skill told, once they join at story value %i with their slot set', (partner, value) => {
        for (const e of [entry('people', `person_${partner}`), entry('how_to_play', `how_partner_${partner}`)]) {
            expect(reveal(e, save(value, [partner])), e.id).toBe('met');
            /* the slot alone, or the story alone, holds it back */
            expect(reveal(e, save(value - 1, [partner])), e.id).toBe('unmet');
            expect(reveal(e, save(127, EVERY_PARTNER.filter(p => p !== partner))), e.id).toBe('unmet');
        }
        expect(entry('how_to_play', `how_partner_${partner}`).item).toBe(`partner_${partner}`);
    });

    /* [entry, the story value it opens on]: STORY_CH<n>_STAR_SPIRIT_RESCUED (chapter 5's spirit
     * DEPARTED), STORY_CH0_DEFEATED_JR_TROOPA and each boss's STORY_CH<n>_DEFEATED_<BOSS> */
    const BEATEN: ReadonlyArray<readonly [string, string, number]> = [
        ['people', 'person_jr-troopa', -118],
        ['people', 'person_eldstar', -77],
        ['people', 'person_mamar', -55],
        ['people', 'person_skolar', -15],
        ['people', 'person_muskular', 5],
        ['people', 'person_misstar', 39],
        ['people', 'person_klevar', 57],
        ['people', 'person_kalmar', 87],
        ['bosses', 'boss_goomba-king', -112],
        ['bosses', 'boss_koopa-bros', -78],
        ['bosses', 'boss_tutankoopa', -56],
        ['bosses', 'boss_tubba-blubba', -16],
        ['bosses', 'boss_general-guy', 4],
        ['bosses', 'boss_lava-piranha', 35],
        ['bosses', 'boss_huff-n-puff', 56],
        ['bosses', 'boss_crystal-king', 86],
    ];

    it('PMREF-03: covers every boss and Star Spirit', () => {
        const listed = BEATEN.map(([, id]) => id);
        expect(section('bosses').entries.map(e => e.id).filter(id => !listed.includes(id))).toEqual([]);
        /* the gated people are the eight partners and those listed here */
        expect(section('people').entries.filter(e => e.revealWhen !== undefined).length).toBe(EVERY_PARTNER.length + BEATEN.filter(([s]) => s === 'people').length);
    });

    it.each(BEATEN)('PMREF-03: %s/%s opens at story value %i and not one short', (sectionId, id, value) => {
        const e = entry(sectionId, id);
        expect(reveal(e, save(value))).toBe('met');
        expect(reveal(e, save(value - 1))).toBe('unmet');
    });

    /* [enemy, the story value of the part it is first met in] */
    const ENEMIES: ReadonlyArray<readonly [string, number]> = [
        ['goomba', -127],
        ['koopa-troopa', -102],
        ['bob-omb', -102],
        ['pokey', -72],
        ['clubba', -51],
        ['shy-guy', -12],
        ['lakitu', 42],
    ];

    it('PMREF-03: covers every enemy', () => expect(section('enemies').entries.map(e => e.id)).toEqual(ENEMIES.map(([id]) => `enemy_${id}`)));

    it.each(ENEMIES)('PMREF-03: the %s is named once story value %i begins its chapter', (id, value) => {
        const e = entry('enemies', `enemy_${id}`);
        expect(reveal(e, save(value))).toBe('met');
        expect(reveal(e, save(value - 1))).toBe('unmet');
    });

    it('PMREF-03: holds every gated person, boss, enemy, partner skill and boot move back while no file is chosen', () => {
        for (const s of ['people', 'bosses', 'enemies', 'how_to_play'])
            for (const e of section(s).entries.filter(x => x.revealWhen !== undefined)) expect(reveal(e, UNREAD), e.id).toBe('unknown');
    });
});

describe('PMREF-04: How to Play tells the controls, battles and badges from the start, and each boot move once Mario has the boots', () => {
    it('PMREF-04: shows the controller, stats, blocks, partners, badges, battles, Action Commands, Star Power and levels from the start', () =>
        expect(section('how_to_play').entries.filter(e => e.revealWhen === undefined).map(e => e.id)).toEqual([
            'how_controls',
            'how_status',
            'how_blocks',
            'how_partners',
            'how_badges',
            'how_battles',
            'how_action-commands',
            'how_star-power',
            'how_levels',
        ]));

    /* the Super Boots are found at STORY_CH3_GOT_SUPER_BOOTS (-40); bootsLevel 1 is the Super Boots, 2 the Ultra Boots */
    it('PMREF-04: tells the Spin Jump with the Super Boots past their story value, never on the boots alone', () => {
        const e = entry('how_to_play', 'how_spin-jump');
        expect(reveal(e, save(-40, [], 1))).toBe('met');
        expect(reveal(e, save(-41, [], 1))).toBe('unmet');
        expect(reveal(e, save(127, [], 0))).toBe('unmet');
    });

    it('PMREF-04: tells the Tornado Jump with the Ultra Boots only', () => {
        const e = entry('how_to_play', 'how_tornado-jump');
        expect(reveal(e, save(127, [], 2))).toBe('met');
        expect(reveal(e, save(127, [], 1))).toBe('unmet');
        expect(reveal(e, save(-41, [], 2))).toBe('unmet');
    });
});

describe('PMREF-05: always-shown text gives nothing away', () => {
    const gated = manual().flatMap(s => s.entries.filter(e => e.revealWhen !== undefined));
    const always = manual().flatMap(s => s.entries.filter(e => e.revealWhen === undefined));
    /* what the end holds and the power that wins it */
    /* what the pack draws at every level anyway: a name there is no secret (items and partners'
     * slots, the counters, the chapter titles, the areas) */
    const drawnAnyway = [
        ...cat.items.map(i => i.label),
        ...cat.counters.map(c => c.label),
        ...cat.missions.filter(m => m.revealWhen === undefined).map(m => m.title),
        ...cat.missions.flatMap(m => (m.section ? [m.section] : [])),
        ...section('areas').entries.map(e => e.title),
    ];
    const shortNames = gated.filter(e => !e.id.startsWith('story_')).map(e => e.title.split(',')[0]?.trim() ?? e.title);
    const names = [...new Set([...TWISTS, ...STAR_POWERS, ...shortNames.filter(n => !drawnAnyway.some(t => wordIn(n).test(t)))])];

    it('PMREF-05: the names checked include gated bosses’ and spirits’ own names, and not what the pack draws anyway', () => {
        expect(names).toEqual(expect.arrayContaining(['Star Beam', 'Goomba King', 'Tutankoopa', 'Crystal King', 'Eldstar', 'Kalmar', 'Jr. Troopa', 'Pokey', 'Lakitu', 'Focus', 'Smooch']));
        /* the partners' slots, the chapter titles and the areas (Goomba Region, Shy Guy's Toy Box) draw these at every level */
        expect(shortNames.filter(n => drawnAnyway.some(t => wordIn(n).test(t))).sort()).toEqual(
            ['Bombette', 'Bow', 'Goombario', 'Goombas', 'Kooper', 'Koopa Bros.', 'Lakilester', 'Parakarry', 'Shy Guys', 'Sushie', 'Tubba Blubba', 'Watt'].sort(),
        );
    });

    it.each(names)('PMREF-05: no always-shown entry names “%s”', name => {
        for (const e of always) for (const t of texts(e)) expect(t, e.id).not.toMatch(wordIn(name));
    });

    it('PMREF-05: the section intros name no gated title, and spoilerProblems finds nothing', () => {
        for (const s of manual()) for (const n of names) expect(s.intro ?? '', s.id).not.toMatch(wordIn(n));
        expect(spoilerProblems(cat)).toEqual([]);
    });
});
