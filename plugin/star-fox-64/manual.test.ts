import { createEvaluationContext, evaluate, referenceFound, spoilerView, type GameState, type ReferenceEntry } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { PATHS } from './data.js';
import { SF64_BACKSTORY, SF64_HOW_TO_PLAY, SF64_PEOPLE, SF64_STORY, type Sf64StoryPart } from './manual-text.js';
import { SF64_STORY_SECTION_ID, storyEntryId } from './manual.js';
import { sf64Pack } from './pack.js';
import { sf64State } from './source.js';

const cat = sf64Pack.catalogue;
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
const story = () => section(SF64_STORY_SECTION_ID).entries;
const part = (p: Sf64StoryPart) => entry(SF64_STORY_SECTION_ID, storyEntryId(p));
const person = (id: string) => entry('people', `person_${id}`);

/*
 * The save as the source reads it (SaveData.planet, a byte per slot), decoded through sf64State on
 * the map between levels. The slot order and the bits are the test's own copy, from the decomp
 * (sSaveSlotFromLevel's slots; tools/probe-sf64.c's PlanetData bytes).
 */
const SLOTS = [
    'meteo',
    'area-6',
    'bolse',
    'sector-z',
    'sector-x',
    'sector-y',
    'katina',
    'macbeth',
    'zoness',
    'corneria',
    'titania',
    'aquas',
    'fortuna',
    'solar',
    'venom-no-medal',
    'venom',
] as const;
type Slot = (typeof SLOTS)[number];
const NORMAL_CLEAR = 0x01;
const NORMAL_MEDAL = 0x02;
const PLAYED = 0x04;
const EXPERT_CLEAR = 0x08;

const RAW = { gameState: 4, level: 0, lives: 3, hits: 0, bombs: 3, goldRings: 0, laser: 0, falco: 255, slippy: 255, peppy: 255, expert: 0, missionNumber: 1 };
const saveOf = (cleared: Iterable<Slot>, bits = NORMAL_CLEAR): number[] => {
    const set = new Set(cleared);
    return SLOTS.map(s => (set.has(s) ? bits : 0));
};
const state = (cleared: Iterable<Slot>, bits = NORMAL_CLEAR): GameState => sf64State({ ...RAW, planets: saveOf(cleared, bits) }, 0);
const FRESH = state([]);
/* the save not read (a failed read leaves it out): every gated part reads unknown */
const UNREAD = sf64State(RAW, 0);

/* every route from Corneria to Venom on the map's paths, as save slots; Venom's slot is by its medal, not the way in: the sweep takes one each way */
const SLOT_BY_NAME: Readonly<Record<string, Slot>> = {
    Corneria: 'corneria',
    Meteo: 'meteo',
    'Sector Y': 'sector-y',
    Fortuna: 'fortuna',
    Katina: 'katina',
    Aquas: 'aquas',
    'Sector X': 'sector-x',
    Solar: 'solar',
    Zoness: 'zoness',
    Titania: 'titania',
    Macbeth: 'macbeth',
    'Sector Z': 'sector-z',
    Bolse: 'bolse',
    'Area 6': 'area-6',
};
const asSlot = (name: string, before: string): Slot => {
    if (name === 'Venom') return before === 'Bolse' ? 'venom' : 'venom-no-medal';
    const s = SLOT_BY_NAME[name];
    if (!s) throw new Error(`no slot for ${name}`);
    return s;
};
function routes(): Slot[][] {
    const found: string[][] = [];
    const walk = (r: string[]) => {
        const at = r[r.length - 1] ?? '';
        if (at === 'Venom') found.push(r);
        else for (const [, from, to] of PATHS) if (from === at) walk([...r, to]);
    };
    walk(['Corneria']);
    return found.map(r => r.map((n, i) => asSlot(n, r[i - 1] ?? '')));
}
const ROUTES = routes();
const routeName = (r: readonly Slot[]) => r.join(' > ');

const ctxOf = (s: GameState) => createEvaluationContext(cat, s);
const reveal = (e: ReferenceEntry, s: GameState) => (e.revealWhen ? evaluate(e.revealWhen, s, ctxOf(s)) : 'met');
const views = (e: ReferenceEntry, s: GameState) => {
    const ctx = ctxOf(s);
    return (['found', 'left', 'all'] as const).map(level =>
        spoilerView(level, { found: referenceFound(e, s, ctx), safe: e.revealWhen ? evaluate(e.revealWhen, s, ctx) : undefined, kind: 'title' }),
    );
};

const MANUAL_SECTIONS = ['backstory', SF64_STORY_SECTION_ID, 'people', 'how_to_play'];
const manual = () => cat.reference.filter(s => MANUAL_SECTIONS.includes(s.id));
const texts = (e: ReferenceEntry) => [e.title, e.summary ?? '', e.where ?? '', ...(e.notes ?? []), ...(e.rows ?? []).flatMap(r => [r.label, r.detail])];
const wordIn = (name: string) => new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu');

/* the planets with a part of their own, and the slots that open nothing (Venom's clears are the ending) */
const STORY_PLANETS = ['corneria', 'meteo', 'sector-y', 'fortuna', 'katina', 'aquas', 'sector-x', 'solar', 'zoness', 'titania', 'macbeth', 'sector-z', 'bolse', 'area-6'] as const;
type StoryPlanet = (typeof STORY_PLANETS)[number];
const isStoryPlanet = (s: Slot): s is StoryPlanet => (STORY_PLANETS as readonly Slot[]).includes(s);

describe("SF64REF-01: Ref reads like the game's manual", () => {
    it('SF64REF-01: follows the Medals and Routes sections in a manual’s order', () => expect(cat.reference.map(s => s.id)).toEqual(['medals', 'routes', ...MANUAL_SECTIONS]));

    it('SF64REF-01: leaves no TODO in any entry', () =>
        expect(manual().flatMap(s => [s.title, s.intro ?? '', ...s.entries.flatMap(texts)]).filter(t => /TODO/.test(t))).toEqual([]));

    it('SF64REF-01: titles every character "Name, the description", with a Where line and a one-line summary that doesn’t repeat the title', () => {
        for (const e of section('people').entries) {
            expect(e.title, e.id).toMatch(/^[^,]+, the [^,]+$|^[^,]+, Fox’s father$/);
            expect(e.where, e.id).toBeTruthy();
            expect(e.summary, e.id).toMatch(/^[^\n]{1,80}$/);
            for (const w of e.title.toLowerCase().split(/[^\p{L}\p{N}'’-]+/u).filter(x => x.length > 3)) expect(e.summary?.toLowerCase(), e.id).not.toMatch(wordIn(w));
        }
    });
});

describe('SF64REF-02: the story so far opens planet by planet, along a way the save really flew', () => {
    it('SF64REF-02: lists the start, the fourteen planets with a story, then Venom ahead', () =>
        expect(story().map(e => e.id)).toEqual([
            'story_start',
            'story_corneria',
            'story_meteo',
            'story_sector-y',
            'story_fortuna',
            'story_katina',
            'story_aquas',
            'story_sector-x',
            'story_solar',
            'story_zoness',
            'story_titania',
            'story_macbeth',
            'story_sector-z',
            'story_bolse',
            'story_area-6',
            'story_venom_ahead',
        ]));

    it('SF64REF-02: the sweep walks the 25 routes the map draws, each from Corneria to Venom', () => {
        expect(ROUTES).toHaveLength(25);
        for (const r of ROUTES) {
            expect(r[0]).toBe('corneria');
            expect(r[r.length - 1]).toMatch(/^venom/);
        }
    });

    it('SF64REF-02: on a fresh save, draws the first part at every level and the rest as "?" at level 2, at level 1 not at all', () => {
        expect(views(part('start'), FRESH)).toEqual(['shown', 'shown', 'shown']);
        for (const e of story().slice(1)) expect(views(e, FRESH), e.id).toEqual(['withheld', 'masked', 'shown']);
    });

    it('SF64REF-02: holds every later part back while the save is unread', () => {
        for (const e of story().slice(1)) {
            expect(reveal(e, UNREAD), e.id).toBe('unknown');
            expect(views(e, UNREAD), e.id).toEqual(['withheld', 'masked', 'shown']);
        }
    });

    /* each route a planet at a time: the planet's part opens with the route so far, and stays back with any one link of it knocked out */
    it.each(ROUTES.map(r => [routeName(r), r] as const))('SF64REF-02: along %s, each part opens with its whole chain and not with any link missing', (_, route) => {
        const problems: string[] = [];
        route.forEach((slot, k) => {
            if (!isStoryPlanet(slot)) return;
            const chain = route.slice(0, k + 1);
            for (const bits of [NORMAL_CLEAR, EXPERT_CLEAR]) if (reveal(part(slot), state(chain, bits)) !== 'met') problems.push(`${slot} closed with ${chain.join(',')} (bits ${bits})`);
            chain.forEach((_link, j) => {
                const knocked = chain.filter((_x, i) => i !== j);
                if (reveal(part(slot), state(knocked)) !== 'unmet') problems.push(`${slot} open with link ${j} (${chain[j]}) knocked out`);
            });
        });
        expect(problems).toEqual([]);
    });

    it('SF64REF-02: a planet’s own clear alone opens its part only for Corneria, and its bits but the clear open nothing', () => {
        for (const p of STORY_PLANETS) expect(reveal(part(p), state([p])), p).toBe(p === 'corneria' ? 'met' : 'unmet');
        /* the map marks a planet played on arrival, and a medal without a clear can't be set: neither is a clear */
        for (const bits of [PLAYED, NORMAL_MEDAL]) for (const e of story().slice(1)) expect(reveal(e, state(SLOTS, bits)), `${e.id} on bits ${bits}`).toBe('unmet');
    });

    it('SF64REF-02: Venom ahead opens on Bolse or Area 6 reached, never on Venom’s own clears', () => {
        const toBolse: Slot[] = ['corneria', 'meteo', 'fortuna', 'sector-x', 'titania', 'bolse'];
        const toArea6: Slot[] = ['corneria', 'sector-y', 'aquas', 'zoness', 'sector-z', 'area-6'];
        expect(reveal(part('venom_ahead'), state(toBolse))).toBe('met');
        expect(reveal(part('venom_ahead'), state(toArea6))).toBe('met');
        expect(reveal(part('venom_ahead'), state(toBolse.slice(0, -1)))).toBe('unmet');
        for (const chain of [toBolse, toArea6])
            for (const j of chain.keys()) expect(reveal(part('venom_ahead'), state(chain.filter((_x, i) => i !== j))), `${chain.join(',')} without ${chain[j]}`).toBe('unmet');
        expect(reveal(part('venom_ahead'), state(['venom-no-medal', 'venom']))).toBe('unmet');
        /* no part of the Ref is gated on a Venom clear alone: with every planet but Venom cleared, all is open that ever opens */
        const allButVenom = SLOTS.filter(s => !s.startsWith('venom'));
        const openWithout = cat.reference.flatMap(s => s.entries).filter(e => reveal(e, state(allButVenom)) === 'met').map(e => e.id);
        const openWith = cat.reference.flatMap(s => s.entries).filter(e => reveal(e, state(SLOTS)) === 'met').map(e => e.id);
        expect(openWith).toEqual(openWithout);
    });
});

describe('SF64REF-03: characters', () => {
    it('SF64REF-03: names the team, its patrons and its foes from the start, and the rest once met', () => {
        expect(SF64_PEOPLE.map(p => p.id)).toEqual(['fox', 'falco', 'peppy', 'slippy', 'rob', 'pepper', 'james', 'pigma', 'andross', 'bill', 'katt', 'wolf', 'leon', 'andrew']);
        for (const id of ['fox', 'falco', 'peppy', 'slippy', 'rob', 'pepper', 'james', 'pigma', 'andross']) expect(person(id).revealWhen, id).toBeUndefined();
    });

    it('SF64REF-03: Bill opens with Katina reached and Katt with Zoness, each on its whole chain', () => {
        const toKatina: Slot[] = ['corneria', 'sector-y', 'katina'];
        const toZoness: Slot[] = ['corneria', 'sector-y', 'aquas', 'zoness'];
        expect(reveal(person('bill'), state(toKatina))).toBe('met');
        expect(reveal(person('bill'), state(['corneria', 'meteo', 'katina']))).toBe('met');
        expect(reveal(person('bill'), state(['katina']))).toBe('unmet');
        for (const chain of [toKatina, ['corneria', 'meteo', 'katina'] as Slot[]])
            for (const j of chain.keys()) expect(reveal(person('bill'), state(chain.filter((_x, i) => i !== j))), `${chain.join(',')} without ${chain[j]}`).toBe('unmet');
        expect(reveal(person('bill'), state(toZoness))).toBe('unmet');
        expect(reveal(person('katt'), state(toZoness))).toBe('met');
        for (const j of toZoness.keys()) expect(reveal(person('katt'), state(toZoness.filter((_x, i) => i !== j))), `link ${j}`).toBe('unmet');
        expect(reveal(person('katt'), state(toKatina))).toBe('unmet');
    });

    it('SF64REF-03: Star Wolf opens where the team fights them: Fortuna, Bolse, or Venom from Area 6', () => {
        const wolf = ['wolf', 'leon', 'andrew'];
        const met: Slot[][] = [
            ['corneria', 'meteo', 'fortuna'],
            ['corneria', 'sector-y', 'katina', 'sector-x', 'titania', 'bolse'],
            ['corneria', 'sector-y', 'aquas', 'zoness', 'sector-z', 'area-6', 'venom'],
            ['corneria', 'sector-y', 'aquas', 'zoness', 'sector-z', 'area-6', 'venom-no-medal'],
        ];
        for (const id of wolf) {
            for (const chain of met) {
                expect(reveal(person(id), state(chain)), `${id} ${chain.join(',')}`).toBe('met');
                for (const j of chain.keys()) expect(reveal(person(id), state(chain.filter((_x, i) => i !== j))), `${id} without ${chain[j]}`).toBe('unmet');
            }
            /* Venom cleared doesn't say which way in: it takes Area 6 reached too */
            expect(reveal(person(id), state(['corneria', 'meteo', 'katina', 'solar', 'macbeth', 'venom', 'venom-no-medal'])), id).toBe('unmet');
            /* Area 6 reached isn't Star Wolf met: they wait on Venom */
            expect(reveal(person(id), state(['corneria', 'sector-y', 'aquas', 'zoness', 'sector-z', 'area-6'])), id).toBe('unmet');
            expect(reveal(person(id), state(['corneria', 'meteo', 'katina', 'solar', 'macbeth'])), id).toBe('unmet');
        }
    });
});

describe('SF64REF-04: How to Play', () => {
    const how = (id: string) => entry('how_to_play', `how_${id}`);
    const row = (id: string, label: string) => (how(id).rows ?? []).find(r => r.label === label)?.detail ?? '';

    it('SF64REF-04: shows the controller, moves, modes, craft, pick-ups, wingmen, routes, saving and the other modes, from the start', () =>
        expect(section('how_to_play').entries.map(e => [e.id, e.revealWhen])).toEqual(
            ['controls', 'moves', 'modes', 'vehicles', 'items', 'wingmen', 'routes', 'saving', 'other_modes'].map(id => [`how_${id}`, undefined]),
        ));

    it('SF64REF-04: gives each use of an Arwing’s button a row of its own, the two moves, the three craft and the pick-ups', () => {
        expect((how('controls').rows ?? []).map(r => r.label)).toEqual(['Control Stick', 'A Button', 'A Button, held', 'B Button', 'B Button, again', 'Z Button / R Button, held', 'Z Button / R Button, twice', 'C Button left', 'C Button down', 'C Button up', 'C Button right', 'START']);
        expect((how('moves').rows ?? []).map(r => r.label)).toEqual(['Somersault', 'U-turn']);
        expect((how('vehicles').rows ?? []).map(r => r.label)).toEqual(['Arwing', 'Landmaster', 'Blue-Marine']);
        expect((how('items').rows ?? []).map(r => r.label)).toEqual(['Silver ring', 'Silver star', 'Gold ring', 'Checkpoint', 'Laser upgrade', 'Wing repair', 'Bomb', '1-Up']);
        expect((how('other_modes').rows ?? []).map(r => r.label)).toEqual(['Training', 'Vs.']);
    });

    /* plain facts per row, pinned as patterns, each word in its own row only: a swapped row fails */
    it('SF64REF-04: says what each button does, as the decomp maps them (boost C left, brake C down, A the laser, B the bomb)', () => {
        const WORD: Readonly<Record<string, RegExp>> = {
            'A Button': /\blaser\b/i,
            'A Button, held': /\bcharged shot\b/i,
            'B Button': /\bSmart Bomb\b/i,
            'B Button, again': /\bearly\b/i,
            'Z Button / R Button, held': /\btilt\b/i,
            'Z Button / R Button, twice': /\bbarrel roll\b/i,
            'C Button left': /\bboost\b/i,
            'C Button down': /\bbrake\b/i,
            'C Button up': /\bcamera\b/i,
            'C Button right': /\bROB\b/,
            START: /\bpause\b/i,
            'Control Stick': /\bclimb\b/i,
        };
        for (const [label, word] of Object.entries(WORD)) {
            expect(row('controls', label), label).toMatch(word);
            for (const other of Object.keys(WORD)) if (other !== label) expect(row('controls', other), `${label}'s word in ${other}`).not.toMatch(word);
        }
        expect(row('controls', 'A Button, held')).toMatch(/\block on\b/i);
        expect(row('controls', 'Control Stick')).toMatch(/pull back to climb/i);
    });

    it('SF64REF-04: the somersault boosts and the U-turn brakes, the U-turn in All-Range Mode only', () => {
        expect(row('moves', 'Somersault')).toMatch(/\bboost\b/i);
        expect(row('moves', 'Somersault')).not.toMatch(/\bbrake\b/i);
        expect(row('moves', 'U-turn')).toMatch(/\bbrake\b/i);
        expect(row('moves', 'U-turn')).not.toMatch(/\bboost\b/i);
        expect(row('moves', 'U-turn')).toMatch(/All-Range Mode only/);
    });

    it('SF64REF-04: each pick-up row, mode note and other mode says its own thing, its word in its own place only', () => {
        const ITEM: Readonly<Record<string, RegExp>> = {
            'Silver ring': /\blittle\b/i,
            'Silver star': /\bmore shield\b/i,
            'Gold ring': /\bevery third\b/i,
            Checkpoint: /\brestart\b/i,
            'Laser upgrade': /\bhyper\b/i,
            'Wing repair': /\bmends\b/i,
            Bomb: /\bSmart Bomb\b/i,
            '1-Up': /\bone more Arwing\b/i,
        };
        for (const [label, word] of Object.entries(ITEM)) {
            expect(row('items', label), label).toMatch(word);
            for (const other of Object.keys(ITEM)) if (other !== label) expect(row('items', other), `${label}'s word in ${other}`).not.toMatch(word);
        }
        const [corridor, allRange] = how('modes').notes ?? [];
        expect(corridor).toMatch(/^Corridor\b.*\bfixed track\b/);
        expect(corridor).not.toMatch(/\bopen arena\b/);
        expect(allRange).toMatch(/^All-Range\b.*\bopen arena\b/);
        expect(allRange).not.toMatch(/\bfixed track\b/);
        expect(row('other_modes', 'Training')).toMatch(/\bpractice\b/i);
        expect(row('other_modes', 'Training')).not.toMatch(/\bplayers\b/i);
        expect(row('other_modes', 'Vs.')).toMatch(/\bsplit screen\b/i);
        expect(row('other_modes', 'Vs.')).not.toMatch(/\bpractice\b/i);
    });

    it('SF64REF-04: each craft row says its own thing, the pick-ups their numbers', () => {
        expect(row('vehicles', 'Landmaster')).toMatch(/\bhover\b/i);
        expect(row('vehicles', 'Landmaster')).toMatch(/\bZ and R\b/);
        expect(row('vehicles', 'Blue-Marine')).toMatch(/\btorpedo/i);
        expect(row('vehicles', 'Blue-Marine')).toMatch(/\bAquas\b/);
        expect(row('vehicles', 'Arwing')).not.toMatch(/\bhover|torpedo/i);
        expect(row('items', 'Gold ring')).toMatch(/\bthird\b.*\bthree more\b/i);
        expect(row('items', 'Bomb')).toMatch(/\bnine\b/i);
        expect(row('items', 'Laser upgrade')).toMatch(/\btwin\b.*\bhyper\b/i);
        expect(texts(how('saving')).join(' ')).toMatch(/\bten\b/i);
        expect(texts(how('saving')).join(' ')).toMatch(/\bCorneria\b/);
        expect(texts(how('wingmen')).join(' ')).toMatch(/\bsits out the next level\b/i);
        expect(texts(how('routes')).join(' ')).toMatch(/\bRetry Course\b/);
        expect(texts(how('routes')).join(' ')).toMatch(/\bChange Course\b/);
        for (const mode of ['Point Match', 'Battle Royal', 'Time Trial']) expect(row('other_modes', 'Vs.'), mode).toContain(mode);
    });
});

/*
 * What each line of each story part tells, with the step of a run it belongs to: a line may show
 * only once its planet is reached. One pattern per line, pinned to that line by index, so a line
 * moved to an earlier part (or into always-shown text) fails the sweep. The people and Star Wolf
 * are turns of their own.
 */
type Step = StoryPlanet | 'star_wolf' | 'venom_ahead';
const LINES: Readonly<Record<StoryPlanet | 'venom_ahead', readonly RegExp[]>> = {
    corneria: [/\boff the capital\b/i, /\bover the city\b/i],
    meteo: [/\bwarp to Katina\b/i, /\bbreaking up rocks\b/i],
    'sector-y': [/\barmoured robots\b/i, /\bbetween the two fleets\b/i],
    fortuna: [/\bshow up to stop Fox\b/i, /\bbomb ticking\b/i],
    katina: [/\bhuge saucer\b/i],
    solar: [/\bplanet of lava\b/i],
    'sector-x': [/\bwar machine\b/i],
    titania: [/\bSlippy went down\b/i, /\bsand is crawling\b/i],
    macbeth: [/\btrain hauling\b/i, /\btrack switches\b/i],
    aquas: [/\bbred monsters\b/i],
    zoness: [/\bsearchlights\b/i, /\bKatt\b/],
    'sector-z': [/\bmissiles?\b[^.]*\bGreat Fox\b/i],
    'area-6': [/\bbetween the team and Venom\b/i, /\bGreat Fox\b[^.]*\bguns\b/i],
    bolse: [/\bcore powering the satellite\b/i],
    venom_ahead: [/\bway to Andross’s planet\b/i, /\bwhat waits there\b/i],
};
const TURNS: ReadonlyArray<{ readonly id: string; readonly at: Step; readonly pattern: RegExp }> = [
    ...Object.entries(LINES).flatMap(([p, lines]) => lines.map((pattern, i) => ({ id: `${p} line ${i}`, at: p as Step, pattern }))),
    { id: 'Bill named', at: 'katina', pattern: /\bBill\b/ },
    { id: 'Katt named', at: 'zoness', pattern: /\bKatt\b/ },
    { id: 'Star Wolf named', at: 'star_wolf', pattern: /\bStar Wolf\b|\bWolf O’Donnell\b|\bLeon\b|\bPowalski\b|\bAndrew\b|\bOikonny\b/ },
    { id: 'Pigma with Star Wolf', at: 'star_wolf', pattern: /\bPigma\b[^.]*\bStar Wolf\b/ },
];
/* how it ends: told in no text, gated or not */
const ENDING =
    /\b(brain|self-destruct\w*|celebrat\w*|credits|invoice|decoy|dummy|escape[sd]?|kill(s|ed)?|alive|robot (copy|version) of|di(e|es|ed)|dead|defeat\w*|destroy\w*|explod\w*|blow\w* (up|apart))\b|\bJames\b[^.]*\b(returns?|leads Fox|guides?|reappears?)\b/i;
/* how a planet's own fight came out: told in no story part (a premise line may say who is losing ground) */
const OUTCOME = /\b(shot down|beaten|wins?|won|fell|falls|sinks|sank|wrecked|destroy\w*|blows? (it |them )?(up|apart)|defeat\w*|di(e|es|ed)|explod\w*|rescued|saved|stopped|survived?)\b/i;

const isDone = (at: Step, done: ReadonlySet<Slot>): boolean => {
    if (at === 'star_wolf') return done.has('fortuna') || done.has('bolse') || (done.has('area-6') && (done.has('venom') || done.has('venom-no-medal')));
    if (at === 'venom_ahead') return done.has('bolse') || done.has('area-6');
    return done.has(at);
};

/* runs one after another, the save keeping every clear: each step is the save after one more planet */
function playthrough(runs: ReadonlyArray<readonly Slot[]>): Array<{ done: ReadonlySet<Slot>; state: GameState }> {
    const steps: Array<{ done: ReadonlySet<Slot>; state: GameState }> = [{ done: new Set(), state: FRESH }];
    const done = new Set<Slot>();
    for (const run of runs)
        for (const slot of run) {
            if (done.has(slot)) continue;
            done.add(slot);
            steps.push({ done: new Set(done), state: state(done) });
        }
    return steps;
}

function sweepProblems(runs: ReadonlyArray<readonly Slot[]>): { problems: string[]; shown: Set<string> } {
    const shown = new Set<string>();
    const problems: string[] = [];
    for (const { done, state: s } of playthrough(runs))
        for (const sec of cat.reference)
            for (const e of sec.entries) {
                const key = `${sec.id}/${e.id}`;
                if (reveal(e, s) !== 'met') {
                    if (shown.has(key)) problems.push(`${key} closed again after ${[...done].join(',')}`);
                    continue;
                }
                shown.add(key);
                const text = texts(e).join(' \n ');
                for (const t of TURNS) if (!isDone(t.at, done) && t.pattern.test(text)) problems.push(`${key} tells "${t.id}" after ${[...done].join(',')}`);
            }
    return { problems, shown };
}

describe('SF64REF-05: nothing is told before its planet, and the ending never', () => {
    it.each(ROUTES.map(r => [routeName(r), r] as const))('SF64REF-05: flying %s, no shown entry tells a turn not yet reached', (_, route) => {
        const { problems, shown } = sweepProblems([route]);
        expect(problems).toEqual([]);
        /* every part on the route opens by its end */
        for (const slot of route) if (isStoryPlanet(slot)) expect(shown.has(`${SF64_STORY_SECTION_ID}/${storyEntryId(slot)}`), slot).toBe(true);
        expect(shown.has(`${SF64_STORY_SECTION_ID}/${storyEntryId('venom_ahead')}`)).toBe(true);
    });

    /* a save that has flown one route, then another: each pair in both orders; a slow sweep, not a budget */
    it(
        'SF64REF-05: over two runs on any two routes, nothing is told early and a shown entry stays shown, and all 25 open every entry',
        () => {
            const problems = ROUTES.flatMap((a, i) => ROUTES.filter((_b, j) => j !== i).flatMap(b => sweepProblems([a, b]).problems.map(p => `${routeName(a)} then ${routeName(b)}: ${p}`)));
            expect(problems).toEqual([]);
            const { shown } = sweepProblems(ROUTES);
            expect(cat.reference.flatMap(s => s.entries.map(e => `${s.id}/${e.id}`)).filter(key => !shown.has(key))).toEqual([]);
        },
        120_000,
    );

    it('SF64REF-05: each line pattern finds its own line of its own part, by index', () => {
        for (const [p, lines] of Object.entries(LINES)) {
            const t = SF64_STORY[p as Sf64StoryPart];
            const own = [t.summary, ...t.notes];
            expect(lines.length, p).toBe(own.length);
            lines.forEach((pattern, i) => expect(own[i], `${p} line ${i}`).toMatch(pattern));
        }
        expect(texts(person('bill')).join(' ')).toMatch(/\bBill\b/);
        expect(texts(person('andrew')).join(' ')).toMatch(/\bPigma\b[^.]*\bStar Wolf\b/);
    });

    it('SF64REF-05: no text in the Ref tells how the game ends', () =>
        expect(cat.reference.flatMap(s => [s.title, s.intro ?? '', ...s.entries.flatMap(texts)]).filter(t => ENDING.test(t))).toEqual([]));

    it('SF64REF-05: the ending pattern catches the ending’s own words', () => {
        for (const t of ['Andross is a brain', 'the base self-destructs', 'a victory celebration', 'the credits roll', 'James is alive', 'Andross dies', 'James leads Fox out', 'the base blows up', 'Andross is defeated', 'the fortress explodes'])
            expect(t).toMatch(ENDING);
        for (const t of ['Fox blows it apart', 'the saucer is destroyed', 'Slippy is rescued', 'the base was saved', 'Star Wolf are shot down']) expect(t).toMatch(OUTCOME);
    });

    it('SF64REF-02: no story part tells how its own planet’s fight came out', () => {
        for (const e of story()) expect([e.title, e.summary ?? '', ...(e.notes ?? [])].filter(t => OUTCOME.test(t)), e.id).toEqual([]);
    });

    /* the rest of the pack (missions, counters, chips, layouts, sections) draws its text at every level */
    it('SF64REF-05: nothing the pack draws outside the Ref, nor any section heading or intro, tells a turn the manual holds back', () => {
        const outside = [
            ...cat.missions.flatMap(m => [m.title, m.detail ?? '', m.where ?? '', m.section ?? '', ...(m.steps ?? []).map(s => s.label)]),
            ...(cat.missionSections ?? []).map(s => s.note ?? ''),
            ...cat.counters.map(c => c.label),
            ...cat.chips.flatMap(c => [c.label, c.prompt]),
            ...cat.inventoryLayouts.map(l => l.title),
            ...cat.reference.flatMap(s => [s.title, s.intro ?? '']),
        ];
        expect(outside.filter(t => TURNS.some(x => x.pattern.test(t)) || ENDING.test(t))).toEqual([]);
        expect(outside.length).toBeGreaterThan(cat.missions.length);
    });

    it('SF64REF-05: How to Play names no one who is met later', () => {
        const how = section('how_to_play').entries.flatMap(texts).join(' \n ');
        for (const t of TURNS) expect(how, t.id).not.toMatch(t.pattern);
    });
});

/* the pack draws the module's text whole: no row, note or summary dropped on the way */
it('SF64REF-04: the pack draws How to Play, the Backstory and Characters from manual-text.ts as written', () => {
    expect(section('how_to_play').entries).toEqual(
        SF64_HOW_TO_PLAY.map(h => ({ id: `how_${h.id}`, title: h.title, ...(h.summary ? { summary: h.summary } : {}), ...(h.rows ? { rows: h.rows } : {}), ...(h.notes ? { notes: h.notes } : {}) })),
    );
    expect(section('backstory').entries).toEqual(SF64_BACKSTORY.map(b => ({ id: `backstory_${b.id}`, title: b.title, summary: b.summary, ...(b.notes.length > 0 ? { notes: b.notes } : {}) })));
    expect(section('people').entries.map(e => [e.title, e.summary, e.where, e.notes])).toEqual(SF64_PEOPLE.map(p => [p.title, p.summary, p.where, p.notes]));
});

/*
 * The always-shown story text (the start part and the Backstory) is pinned by its line counts: a
 * new line there fails until a reviewer reads it against the turns. A turn retold inside an
 * existing line in new words is beyond what patterns can see; the reviewer reads those.
 */
it('SF64REF-05: the always-shown story text has the lines it was reviewed with', () => {
    expect([SF64_STORY.start.summary, ...SF64_STORY.start.notes].map(t => t.slice(0, 20))).toEqual(['Each world cleared o', 'The map between leve']);
    expect(SF64_BACKSTORY.map(b => [b.id, b.notes.length])).toEqual([['team', 1], ['job', 0], ['personal', 2]]);
});
