import { createEvaluationContext, evaluate, referenceFound, spoilerProblems, spoilerView, type GameState, type ReferenceEntry } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C } from './addresses.js';
import { STAGES } from './data.js';
import { GE_HIDDEN, GE_PEOPLE, GE_VILLAINS, type GeStage } from './manual-text.js';
import { GE_STORY_SECTION_ID, storyEntryId } from './manual.js';
import { gePack } from './pack.js';
import { geState, type GeRaw } from './source.js';

const cat = gePack.catalogue;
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
const story = () => section(GE_STORY_SECTION_ID).entries;
const part = (stage: GeStage) => entry(GE_STORY_SECTION_ID, storyEntryId(stage));

/*
 * A folder's save as the source streams it: per mission (STAGES' order), a bit per difficulty
 * completed (1 << DIFFICULTY), decoded through geState on the mission select, as the live pack
 * reads it.
 */
const A = 1 << C.DIFFICULTY_AGENT;
const SA = 1 << C.DIFFICULTY_SECRET;
const OO = 1 << C.DIFFICULTY_00;
const MENU: GeRaw = {
    stageNum: C.LEVELID_TITLE,
    menu: C.MENU_MISSION_SELECT,
    gameMode: C.GAMEMODE_SOLO,
    selectedStage: C.LEVELID_DAM,
    difficulty: C.DIFFICULTY_AGENT,
    cameraMode: C.CAMERAMODE_NONE,
    demo: false,
    completed: undefined,
    times: undefined,
    bond: undefined,
    objectives: [],
    chrs: undefined,
};
const save = (completed: readonly number[]): GameState => geState({ ...MENU, completed: STAGES.map((_, i) => completed[i] ?? 0) }, 1);
/** The first `n` missions completed with `bits`, the rest not. */
const firstN = (n: number, bits: number) => STAGES.map((_, i) => (i < n ? bits : 0));
/* the file select: no folder chosen, so no save is read */
const UNREAD = geState(MENU, 1);
const FRESH = save([]);
const index = (stage: GeStage) => STAGES.findIndex(s => s.id === stage);
const CRADLE = index('cradle');
const AZTEC = index('aztec');
const EGYPT = index('egypt');

const reveal = (e: ReferenceEntry, s: GameState) => (e.revealWhen ? evaluate(e.revealWhen, s, createEvaluationContext(cat, s)) : 'met');
const views = (e: ReferenceEntry, s: GameState) => {
    const ctx = createEvaluationContext(cat, s);
    return (['found', 'left', 'all'] as const).map(level =>
        spoilerView(level, { found: referenceFound(e, s, ctx), safe: e.revealWhen ? evaluate(e.revealWhen, s, ctx) : undefined, kind: 'title' }),
    );
};

const MANUAL_SECTIONS = ['backstory', GE_STORY_SECTION_ID, 'people', 'villains', 'hidden_villains', 'how_to_play'];
const manual = () => cat.reference.filter(s => MANUAL_SECTIONS.includes(s.id));
const texts = (e: ReferenceEntry) => [e.title, e.summary ?? '', e.where ?? '', ...(e.notes ?? []), ...(e.rows ?? []).flatMap(r => [r.label, r.detail])];
const wordIn = (name: string) => new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu');

describe("GE-01: Ref reads like the game's manual", () => {
    it('GE-01: follows the Missions and Difficulties in a manual’s order', () => expect(cat.reference.map(s => s.id)).toEqual(['missions', 'difficulties', ...MANUAL_SECTIONS]));

    it('GE-01: leaves no TODO in any entry', () =>
        expect(manual().flatMap(s => [s.title, s.intro ?? '', ...s.entries.flatMap(texts)]).filter(t => /TODO/.test(t))).toEqual([]));

    it('GE-01: gives every person and villain a Where line and a one-line summary that doesn’t repeat its title', () => {
        const people = [...section('people').entries, ...section('villains').entries, ...section('hidden_villains').entries];
        expect(people.length).toBeGreaterThan(10);
        for (const e of people) {
            expect(e.where, e.id).toBeTruthy();
            expect(e.summary, e.id).toMatch(/^[^\n]{1,80}$/);
            for (const w of e.title.toLowerCase().split(/[^\p{L}\p{N}'-]+/u).filter(x => x.length > 3)) expect(e.summary?.toLowerCase(), e.id).not.toMatch(wordIn(w));
        }
    });
});

describe('GE-02: the story so far opens a mission at a time', () => {
    it('GE-02: tells one part per mission, in the save’s order', () => expect(story().map(e => e.id)).toEqual(STAGES.map(s => storyEntryId(s.id))));

    it('GE-02: on a fresh folder, draws Dam at every level and the rest as "?" at level 2, at level 1 not at all', () => {
        expect(views(part('dam'), FRESH)).toEqual(['shown', 'shown', 'shown']);
        for (const e of story().slice(1)) expect(views(e, FRESH), e.id).toEqual(['withheld', 'masked', 'shown']);
    });

    it.each(STAGES.slice(1, AZTEC).map((s, i) => [s.id, i + 1] as const))('GE-02: %s opens once every mission before it is completed, and the next stays back', (stage, at) => {
        expect(reveal(part(stage), save(firstN(at, A)))).toBe('met');
        expect(reveal(part(stage), save(firstN(at - 1, A)))).toBe('unmet');
        const next = STAGES[at + 1];
        if (next) expect(reveal(part(next.id), save(firstN(at, A))), next.id).toBe('unmet');
    });

    it('GE-02: any difficulty completes a mission for the next part: Secret Agent or 00 Agent alone opens it too', () => {
        expect(reveal(part('runway'), save([SA, OO]))).toBe('met');
        expect(reveal(part('runway'), save([A | SA, SA]))).toBe('met');
    });

    it('GE-02: the mission just before, completed with one earlier mission not, opens nothing: a misread byte can only hold a part back', () => {
        /* every mission before Statue but Surface 1 */
        const gap = firstN(index('statue'), A).map((b, i) => (i === index('surface-1') ? 0 : b));
        expect(reveal(part('statue'), save(gap))).toBe('unmet');
        expect(reveal(part('statue'), save(firstN(index('statue'), A)))).toBe('met');
        expect(reveal(part('runway'), save([A, A]))).toBe('met');
        expect(reveal(part('runway'), save([0, A]))).toBe('unmet');
    });

    it('GE-02: Aztec opens with every mission from Dam to Cradle on Secret Agent, or every one on 00 Agent, never on Agent or a mix', () => {
        expect(reveal(part('aztec'), save(firstN(CRADLE + 1, SA)))).toBe('met');
        expect(reveal(part('aztec'), save(firstN(CRADLE + 1, OO)))).toBe('met');
        expect(reveal(part('aztec'), save(firstN(CRADLE + 1, A)))).toBe('unmet');
        expect(reveal(part('aztec'), save([...firstN(CRADLE, SA), OO]))).toBe('unmet');
        expect(reveal(part('aztec'), save(firstN(CRADLE, SA)))).toBe('unmet');
    });

    it('GE-02: Egypt opens with every mission from Dam to Aztec on 00 Agent, never on Secret Agent', () => {
        expect(reveal(part('egypt'), save(firstN(AZTEC + 1, OO)))).toBe('met');
        expect(reveal(part('egypt'), save(firstN(AZTEC + 1, SA)))).toBe('unmet');
        expect(reveal(part('egypt'), save(firstN(AZTEC, OO)))).toBe('unmet');
        expect(EGYPT).toBe(AZTEC + 1);
    });

    it('GE-02: holds every later part back while no folder is chosen', () => {
        for (const e of story().slice(1)) {
            expect(reveal(e, UNREAD), e.id).toBe('unknown');
            expect(views(e, UNREAD), e.id).toEqual(['withheld', 'masked', 'shown']);
        }
    });
});

describe('GE-03: characters and villains', () => {
    /* pinned as literals: the booklet's own friends and enemies, and the two villains it only asks
     * the player to find */
    it('GE-03: names the booklet’s people from the start', () => {
        expect(GE_PEOPLE.map(p => [p.id, p.metIn])).toEqual([
            ['bond', 'start'],
            ['m', 'start'],
            ['q', 'start'],
            ['moneypenny', 'start'],
            ['trevelyan', 'start'],
            ['natalya', 'start'],
            ['valentin', 'start'],
            ['mishkin', 'start'],
        ]);
        expect(GE_VILLAINS.map(p => [p.id, p.metIn])).toEqual([
            ['janus', 'start'],
            ['ourumov', 'start'],
            ['xenia', 'start'],
            ['boris', 'start'],
        ]);
        for (const e of [...section('people').entries, ...section('villains').entries]) expect(e.revealWhen, e.id).toBeUndefined();
    });

    it('GE-03: names Jaws once Aztec is open and Baron Samedi once Egypt is', () => {
        expect(GE_HIDDEN.map(p => [p.id, p.metIn])).toEqual([
            ['jaws', 'aztec'],
            ['samedi', 'egypt'],
        ]);
        expect(entry('hidden_villains', 'hidden_jaws').revealWhen).toEqual(part('aztec').revealWhen);
        expect(entry('hidden_villains', 'hidden_samedi').revealWhen).toEqual(part('egypt').revealWhen);
        for (const e of section('hidden_villains').entries) expect(views(e, FRESH), e.id).toEqual(['withheld', 'masked', 'shown']);
    });
});

describe('GE-04: How to Play', () => {
    it('GE-04: shows the controller, the watch, objectives and difficulties, health and armour, and staying quiet, from the start', () =>
        expect(section('how_to_play').entries.map(e => [e.id, e.revealWhen])).toEqual([
            ['how_controls', undefined],
            ['how_watch', undefined],
            ['how_objectives', undefined],
            ['how_health', undefined],
            ['how_quiet', undefined],
        ]));

    it('GE-04: gives each use of a button a row of its own', () => {
        const rows = entry('how_to_play', 'how_controls').rows ?? [];
        expect(rows.map(r => r.label)).toEqual(['Control Stick', 'Z Button', 'A Button', 'B Button', 'B Button, to reload', 'C up and C down', 'C left and C right', 'L or R Button', 'START', 'Peek round a corner', 'Crouch']);
    });
});

/*
 * The turns of the story, each with the mission it happens in: a text may tell one only in a part
 * that opens once that mission is completed (a later part: parts open one after another). Pinned
 * as patterns over the words a retelling would use.
 */
const TURNS: ReadonlyArray<{ readonly id: string; readonly in: GeStage; readonly pattern: RegExp }> = [
    { id: '006 left behind at the plant', in: 'facility', pattern: /\b(shot|shoots|executed|killed|kills)\b[^.]*\b(006|Alec|Trevelyan)\b|\b(006|Alec|Trevelyan)\b[^.]*\b(shot|executed|killed|dead|dies|never got out)\b/i },
    { id: 'Bond captured with Natalya', in: 'surface-2', pattern: /\b(captured|caught|cell|cells|locked up)\b/i },
    { id: 'GoldenEye strikes Severnaya', in: 'bunker-2', pattern: /\b(hit|struck|strike|strikes|blast|attack)\b[^.:]*\bSevernaya\b|\bSevernaya\b[^.]*\b(hit|struck|gone|destroyed|survived)\b/i },
    { id: 'Trevelyan is Janus', in: 'statue', pattern: /\bJanus\b[^.]*\b(006|Alec|Trevelyan)\b|\b(006|Alec|Trevelyan)\b[^.]*\b(Janus|alive|survived|faked|staged)\b/i },
    { id: 'Natalya snatched outside the archives', in: 'archives', pattern: /\b(grabbed|seized|snatched|kidnap\w*|took)\b[^.]*\bNatalya\b|\bNatalya\b[^.]*\b(grabbed|seized|snatched|kidnapped)\b/i },
    { id: 'Ourumov falls on the train', in: 'train', pattern: /\bOurumov\b[^.]*\b(dead|dies|died|killed|falls)\b|\b(killed|kills|shoots)\b[^.]*\bOurumov\b/i },
    { id: 'Xenia falls in the jungle', in: 'jungle', pattern: /\bXenia\b[^.]*\b(dead|dies|died|killed|falls)\b|\b(killed|kills)\b[^.]*\bXenia\b/i },
    { id: 'GoldenEye brought down', in: 'control', pattern: /\bGoldenEye\b[^.]*\b(falling|fall|out of orbit|brought down|burn\w*)\b/i },
];
/* how it ends: told nowhere, Cradle's own part included (it opens before the last fight) */
const ENDING = ['defeated', 'defeats', 'beaten', 'burns up', 'burned up', 'falls to his', 'ending', 'final fight', 'credits'];
const HIDDEN_NAMES = ['Jaws', 'Baron Samedi', 'Samedi'];

/* the order the story opens in: a fresh folder, each mission to Cradle on Agent, then the bonus
 * missions' difficulties */
const PLAYTHROUGH: ReadonlyArray<{ readonly id: string; readonly state: GameState }> = [
    { id: 'new-folder', state: FRESH },
    ...STAGES.slice(0, CRADLE + 1).map((s, i) => ({ id: `${s.id}-done`, state: save(firstN(i + 1, A)) })),
    { id: 'all-secret-agent', state: save(firstN(CRADLE + 1, A | SA)) },
    { id: 'aztec-secret-agent', state: save([...firstN(CRADLE + 1, A | SA), SA]) },
    { id: 'all-00-agent', state: save(firstN(AZTEC + 1, A | SA | OO)) },
];
const shownAt = (s: GameState) => manual().flatMap(sec => sec.entries.filter(e => reveal(e, s) === 'met'));
const firstStep = (id: string) => PLAYTHROUGH.find(p => shownAt(p.state).some(e => e.id === id))?.id;

describe('GE-05: no text tells a turn of the story early', () => {
    it('GE-05: the turns are told somewhere, each in a part after its mission', () => {
        for (const t of TURNS) {
            const telling = manual().flatMap(s => s.entries.filter(e => texts(e).some(x => t.pattern.test(x))));
            expect(telling.length, t.id).toBeGreaterThan(0);
            for (const e of telling) {
                const at = story().findIndex(p => p.id === e.id);
                expect(at, `${e.id} tells ${t.id}`).toBeGreaterThan(index(t.in));
            }
        }
    });

    it.each(ENDING)('GE-05: no entry, gated or not, tells the end with “%s”', word => {
        for (const s of manual()) for (const e of s.entries) for (const t of texts(e)) expect(t, e.id).not.toMatch(wordIn(word));
    });

    it('GE-05: no always-shown entry or section heading names a hidden villain', () => {
        const always = manual().flatMap(s => s.entries.filter(e => e.revealWhen === undefined));
        for (const n of HIDDEN_NAMES) {
            for (const e of always) for (const t of texts(e)) expect(t, `${e.id} names ${n}`).not.toMatch(wordIn(n));
            for (const s of manual()) for (const t of [s.title, s.intro ?? '']) expect(t, `${s.id} names ${n}`).not.toMatch(wordIn(n));
        }
    });

    it('GE-05: spoilerProblems finds nothing', () => expect(spoilerProblems(cat)).toEqual([]));

    it('GE-05: a playthrough opens each part at its own step', () =>
        expect(Object.fromEntries(STAGES.map(s => [s.id, firstStep(storyEntryId(s.id))]))).toEqual({
            dam: 'new-folder',
            facility: 'dam-done',
            runway: 'facility-done',
            'surface-1': 'runway-done',
            'bunker-1': 'surface-1-done',
            silo: 'bunker-1-done',
            frigate: 'silo-done',
            'surface-2': 'frigate-done',
            'bunker-2': 'surface-2-done',
            statue: 'bunker-2-done',
            archives: 'statue-done',
            streets: 'archives-done',
            depot: 'streets-done',
            train: 'depot-done',
            jungle: 'train-done',
            control: 'jungle-done',
            caverns: 'control-done',
            cradle: 'caverns-done',
            aztec: 'all-secret-agent',
            egypt: 'all-00-agent',
        }));

    it('GE-05: a playthrough names each hidden villain at their own step', () =>
        expect({ jaws: firstStep('hidden_jaws'), samedi: firstStep('hidden_samedi') }).toEqual({ jaws: 'all-secret-agent', samedi: 'all-00-agent' }));

    it.each(PLAYTHROUGH.map((p, i) => [p.id, i] as const))('GE-05: at %s, no shown entry tells a turn of a mission not yet completed or names a villain still hidden', (_, at) => {
        const s = PLAYTHROUGH[at]?.state;
        if (!s) throw new Error(`no step ${at}`);
        const shown = shownAt(s);
        const shownIds = new Set(shown.map(e => e.id));
        const completed = s.flagSets?.completed ?? [];
        for (const t of TURNS) {
            if ((completed[index(t.in)] ?? 0) !== 0) continue;
            for (const e of shown) for (const x of texts(e)) expect(t.pattern.test(x), `${e.id} tells ${t.id}`).toBe(false);
        }
        const held = GE_HIDDEN.filter(p => !shownIds.has(`hidden_${p.id}`)).flatMap(p => (p.id === 'samedi' ? ['Baron Samedi', 'Samedi'] : ['Jaws']));
        for (const n of held) for (const e of shown) for (const x of texts(e)) expect(x, `${e.id} names ${n}`).not.toMatch(wordIn(n));
        /* a part once shown stays shown */
        const before = at > 0 ? PLAYTHROUGH[at - 1]?.state : undefined;
        if (before) for (const e of shownAt(before)) expect(shownIds.has(e.id), e.id).toBe(true);
    });
});
