import { spoilerProblems, type ReferenceEntry } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { COURSES, courseName, CUPS, DRIVERS } from './data.js';
import { MK64_ICONS } from './hud-icons.js';
import { MK64_WEIGHTS } from './manual-text.js';
import { mk64Pack } from './pack.js';

const cat = mk64Pack.catalogue;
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
const texts = (e: ReferenceEntry) => [e.title, ...(e.summary === undefined ? [] : [e.summary]), ...(e.notes ?? []), ...(e.rows ?? []).flatMap(r => [r.label, r.detail])];
const MANUAL_SECTIONS = ['how_to_play', 'drivers', 'cups', 'modes'];
const wordIn = (name: string) => new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu');

describe("MK64REF-01: Ref reads like the game's manual", () => {
    it('MK64REF-01: reads How to Play, Drivers, Cups and courses, Classes and modes, then Items', () =>
        expect(cat.reference.map(s => s.id)).toEqual([...MANUAL_SECTIONS, 'items']));

    it('MK64REF-01: leaves no TODO and no empty line in any entry, and every manual entry says something past its title', () => {
        for (const s of cat.reference) for (const e of s.entries) for (const t of texts(e)) expect(t, e.id).toMatch(/^(?!.*TODO)\S/);
        for (const s of cat.reference.filter(x => MANUAL_SECTIONS.includes(x.id))) for (const e of s.entries) expect(texts(e).length, e.id).toBeGreaterThan(1);
    });

    /* a racer has no story to hold back, and Extra is listed from the start (pack.ts, decided 2026-12-01) */
    it('MK64REF-01: holds nothing back: no entry takes a revealWhen, and spoilerProblems finds nothing', () => {
        expect(cat.reference.flatMap(s => s.entries.filter(e => e.revealWhen !== undefined).map(e => e.id))).toEqual([]);
        expect(spoilerProblems(cat)).toEqual([]);
    });
});

describe('MK64REF-02: How to Play', () => {
    it('MK64REF-02: gives the controller, the start, sliding and mini-turbos, items and recovery, each with a summary', () => {
        const hows = section('how_to_play').entries;
        expect(hows.map(e => e.id)).toEqual(['how_controls', 'how_start', 'how_sliding', 'how_items', 'how_tricks']);
        for (const e of hows) expect(e.summary, e.id).toMatch(/^[^\n]{1,90}$/);
    });

    it('MK64REF-02: gives each use of a button a row of its own', () =>
        expect((entry('how_to_play', 'how_controls').rows ?? []).map(r => r.label)).toEqual(['Control Stick', 'A Button', 'B Button', 'B Button, stick back', 'R Button', 'R Button, held through a turn', 'Z Button or C down', 'Z Button or C down, aimed', 'A and B', 'C up', 'C right', 'START']));

    it('MK64REF-02: tells the mini-turbo through its smoke, white, yellow then red, released on red', () => {
        const notes = (entry('how_to_play', 'how_sliding').notes ?? []).join(' ');
        const at = (w: string) => notes.search(wordIn(w));
        expect([at('white'), at('yellow'), at('red')].every(i => i >= 0)).toBe(true);
        expect(at('white')).toBeLessThan(at('yellow'));
        expect(at('yellow')).toBeLessThan(at('red'));
        expect(notes).toMatch(/Red is the only colour worth releasing R on/);
    });

    const all = (id: string) => texts(entry('how_to_play', id)).join(' ');
    it('MK64REF-02: the getaway tells the timed press of A, three laps and Lakitu putting you back', () => {
        expect(all('how_start')).toMatch(/press of A/);
        expect(all('how_start')).toMatch(/three laps/);
        expect(all('how_start')).toMatch(/Lakitu lifts you back on/);
    });

    it('MK64REF-02: item boxes tell towing an item behind as a shield, and that the window takes another box meanwhile', () => {
        expect(all('how_items')).toMatch(/keep Z down/);
        expect(all('how_items')).toMatch(/trailing behind the kart and blocks shots from the rear/);
        expect(all('how_items')).toMatch(/free for another box/);
    });

    it('MK64REF-02: out of trouble tells the banana brake, only on a straight, and reversing; the controller the pivot and aiming', () => {
        expect(all('how_tricks')).toMatch(/On a straight, a tap of B/);
        expect(all('how_tricks')).toMatch(/never saves you mid-turn/);
        expect(all('how_tricks')).toMatch(/back out/);
        expect(all('how_controls')).toMatch(/pivot the kart/);
        expect(all('how_controls')).toMatch(/up throws a banana ahead, down sends a green shell back/);
    });
});

describe('MK64REF-03: the drivers and their weights', () => {
    /* pinned as literals: the three groups the sources agree on */
    const WEIGHTS = { mario: 'middle', luigi: 'middle', yoshi: 'light', toad: 'light', dk: 'heavy', wario: 'heavy', peach: 'light', bowser: 'heavy' } as const;
    const WORD = { light: 'Lightweight', middle: 'Middleweight', heavy: 'Heavyweight' } as const;
    /* what each weight means, pinned apart from the text so a swap of two weights' notes fails */
    const WEIGHT_FACTS = {
        light: [/gets away first/, /quicker on a straight/, /bigger karts bounce around/, /without a slide bleeds its speed/],
        middle: [/does nothing badly/],
        heavy: [/Contact goes this kart’s way/, /holds speed round a bend/, /slow getaway/, /grass or sand/],
    } as const;

    it('MK64REF-03: one entry per driver, in the game’s order, with the portrait the ROM builds', () => {
        const ds = section('drivers').entries;
        expect(ds.map(e => [e.id, e.title, e.icon])).toEqual(DRIVERS.map(d => [`driver_${d.id}`, d.name, `driver_${d.id}`]));
        for (const e of ds) expect(Object.keys(MK64_ICONS), e.id).toContain(e.icon);
    });

    it.each(DRIVERS.map(d => [d.id, d.name] as const))('MK64REF-03: %s leads with their weight, names the rest of it, and carries its notes', (id, name) => {
        const e = entry('drivers', `driver_${id}`);
        const weight = WEIGHTS[id];
        expect(e.summary).toMatch(new RegExp(`^${WORD[weight]}\\b`));
        expect(e.notes).toEqual(MK64_WEIGHTS[weight].notes);
        for (const fact of WEIGHT_FACTS[weight]) expect((e.notes ?? []).join(' '), `${id}: ${weight}`).toMatch(fact);
        const mates = DRIVERS.filter(d => d.id !== id && WEIGHTS[d.id] === weight).map(d => d.name);
        for (const m of mates) expect(e.summary, `${id} names ${m}`).toMatch(wordIn(m));
        expect(e.summary).not.toMatch(wordIn(name));
        for (const d of DRIVERS.filter(x => WEIGHTS[x.id] !== weight)) expect(e.summary, `${id} names ${d.name}`).not.toMatch(wordIn(d.name));
    });
});

describe('MK64REF-04: the cups and their courses', () => {
    it.each(CUPS.map(c => [c.id] as const))('MK64REF-04: the %s cup lists its four races in order, with a note on each course in the same order', cupId => {
        const cup = CUPS.find(c => c.id === cupId);
        if (!cup) throw new Error(`no cup ${cupId}`);
        const e = entry('cups', cup.id);
        expect(e.rows).toEqual(cup.courses.map((id, i) => ({ label: `Race ${i + 1}`, detail: courseName(id) })));
        expect(e.notes).toHaveLength(4);
        cup.courses.forEach((id, i) => {
            const name = courseName(id);
            expect(e.notes?.[i], name).toContain(name);
            for (const other of cup.courses.filter(o => o !== id)) expect(e.notes?.[i], `${name} names ${courseName(other)}`).not.toContain(courseName(other));
        });
    });

    it('MK64REF-04: names the four battle arenas, and no race course, under Battle arenas', () => {
        const battle = texts(entry('cups', 'battle_courses')).join(' ');
        const arenas = COURSES.slice(15, 20).filter(c => c.id !== 'dks-jungle-parkway').map(c => c.name);
        expect(arenas).toEqual(['Block Fort', 'Skyscraper', 'Double Deck', 'Big Donut']);
        for (const a of arenas) expect(battle).toContain(a);
        for (const cup of CUPS) for (const id of cup.courses) expect(battle).not.toContain(courseName(id));
    });
});

describe('MK64REF-05: classes and modes', () => {
    it('MK64REF-05: gives the classes and Grand Prix scoring, then each of the four modes', () =>
        expect(section('modes').entries.map(e => e.id)).toEqual(['classes', 'grand_prix', 'mode_mario_gp', 'mode_time_trials', 'mode_vs', 'mode_battle']));

    it('MK64REF-05: names the classes and Grand Prix scoring', () => {
        const classes = texts(entry('modes', 'classes')).join(' ');
        for (const c of ['50cc', '100cc', '150cc', 'Extra']) expect(classes).toContain(c);
        expect(texts(entry('modes', 'grand_prix')).join(' ')).toMatch(/9, 6, 3, 1 for 1st to 4th/);
    });

    it('MK64REF-05: tells Extra’s unlock as the Missions section note does: a 150cc gold trophy in every cup', () => {
        const ref = (entry('modes', 'classes').notes ?? []).join(' ');
        const note = cat.missionSections?.find(m => /Extra/.test(m.section))?.note ?? '';
        for (const word of [/150cc/, /gold trophy/, /every/]) {
            expect(ref).toMatch(word);
            expect(note).toMatch(word);
        }
    });

    it('MK64REF-05: gives each mode a summary and a note, Mario GP its retry rule, Time Trials its Triple Mushroom, VS its Mini Bomb Karts', () => {
        for (const id of ['mode_mario_gp', 'mode_time_trials', 'mode_vs', 'mode_battle']) {
            const e = entry('modes', id);
            expect(e.summary, id).toBeTruthy();
            expect(e.notes?.length, id).toBeGreaterThan(0);
        }
        expect(texts(entry('modes', 'mode_mario_gp')).join(' ')).toMatch(/fifth or worse/);
        expect(texts(entry('modes', 'mode_time_trials')).join(' ')).toMatch(/Triple Mushroom/);
        expect(texts(entry('modes', 'mode_vs')).join(' ')).toMatch(/Mini Bomb Karts/);
    });

    it('MK64REF-05: tells Battle’s three balloons and the Mini Bomb Kart', () => {
        const battle = texts(entry('modes', 'mode_battle')).join(' ');
        expect(battle).toMatch(/three balloons/);
        expect(battle).toMatch(/Mini Bomb Kart/);
    });
});
