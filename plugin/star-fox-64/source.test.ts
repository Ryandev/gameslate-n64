import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { EXPERT_UNLOCKED, sf64Pack } from './pack.js';
import { SF64_LEADS, sf64Source, sf64State } from './source.js';
import { console64 } from '../fake-console.js';

const SF64_FLYING = {
    gameState: 7,
    level: 0,
    lives: 3,
    hits: 42,
    bombs: 2,
    goldRings: 1,
    laser: 1,
    falco: 255,
    slippy: 100,
    peppy: -1,
    expert: 0,
    missionNumber: 0,
};
/* US 1.0 addresses: rev1 symbols less 0xA190 */
const SF64_SAVE = 0x8016e6e0;
const SF64_PLAYER = 0x8016e0f0;
const SF64_MISSION_MEDALS = 0x8016da20;
/* save slots (sf64-data SAVE_SLOTS) */
const SLOT = { meteo: 0, corneria: 9, venomNoMedal: 14, venom: 15 } as const;

describe('Star Fox 64', () => {
    it.each([
        ['flying Corneria', SF64_FLYING, { phase: 'in_stage', locationId: 'corneria', counters: { lives: 3, hits: 42, falco: 255, slippy: 100 } }],
        ['the map', { ...SF64_FLYING, gameState: 4 }, { phase: 'menu', locationId: 'map' }],
        ['the title', { ...SF64_FLYING, gameState: 2 }, { phase: 'title' }],
        ['an unknown level id', { ...SF64_FLYING, level: 42 }, { locationId: 'level-42' }],
    ])('%s', (_, raw, expected) => {
        expect(sf64State(raw, 0)).toMatchObject(expected);
        /* the pack reads no item list anywhere: inventory is left out (not tracked), not "holds nothing" */
        expect(sf64State(raw, 0)).not.toHaveProperty('inventory');
    });

    it('leaves a wingman who is down untracked, not at 0', () => {
        expect(sf64State(SF64_FLYING, 0).counters).not.toHaveProperty('peppy');
    });

    it('reads the save: clears, medals and expert by planet', () => {
        /* Corneria cleared with a medal on normal, cleared on expert; Meteo only played */
        const planets = Array<number>(16).fill(0);
        planets[SLOT.corneria] = 0x01 | 0x02 | 0x04 | 0x08;
        planets[SLOT.meteo] = 0x04;
        const state = sf64State({ ...SF64_FLYING, planets }, 0);
        expect(state.flags).toMatchObject({
            sf_corneria_normalClear: true,
            sf_corneria_normalMedal: true,
            sf_corneria_expertClear: true,
            sf_corneria_expertMedal: false,
            sf_meteo_played: true,
            sf_meteo_normalClear: false,
        });
        expect(state.counters).toMatchObject({ medals: 1, expertMedals: 0 });
    });

    it.each([
        ['every medal, none on the slot for a Venom finish without one', SLOT.venomNoMedal, 'met'],
        ['every medal but Corneria', SLOT.corneria, 'unmet'],
    ])('opens Expert with %s', (_, missing, expected) => {
        const planets = Array<number>(16).fill(0x02);
        planets[missing] = 0;
        expect(evaluate(EXPERT_UNLOCKED, sf64State({ ...SF64_FLYING, planets }, 0))).toBe(expected);
    });

    it.each([
        ['medals', 'medals'],
        ['expert_medals', 'expertMedals'],
    ])('%s ticks the planets its counter %s counts, and only those (design rule 12)', (setId, counterId) => {
        const set = sf64Pack.catalogue.collectibles.find(s => s.id === setId);
        expect(set?.counter).toBe(counterId);
        /* Venom has one medal, in the second of its two slots; the first holds a finish without it */
        expect(set?.entries).toHaveLength(15);
        expect(set?.entries?.filter(e => e.name.startsWith('Venom')).map(e => e.name)).toEqual(['Venom']);
        /* a normal medal on Meteo and Corneria, an Expert one on Corneria and Venom,
         * and every other bit set on Meteo: a row reading the clear or the wrong medal fails */
        const planets = Array<number>(16).fill(0x01 | 0x04 | 0x08);
        planets[SLOT.meteo] = 0x01 | 0x02 | 0x04 | 0x08;
        planets[SLOT.corneria] = 0x02 | 0x10;
        planets[SLOT.venom] = 0x10;
        const state = sf64State({ ...SF64_FLYING, planets }, 0);
        const ticked = (set?.entries ?? []).filter(e => e.collectedBy && evaluate(e.collectedBy, state) === 'met');
        expect(ticked).toHaveLength(state.counters?.[counterId] ?? -1);
        expect(ticked.map(e => e.name)).toEqual(setId === 'medals' ? ['Meteo', 'Corneria'] : ['Corneria', 'Venom']);
    });

    it("SF64MEDAL-01: leaves a planet's mission open while it's cleared without its medal", () => {
        const state = sf64State({ ...SF64_FLYING, planets: Array<number>(16).fill(0x01 | 0x04 | 0x08) }, 0);
        const missions = sf64Pack.catalogue.missions.filter(m => /^(planet|expert)_/.test(m.id));
        expect(missions.map(m => m.done && evaluate(m.done, state))).toEqual(missions.map(() => 'unmet'));
        expect(missions.map(m => m.steps?.map(s => evaluate(s.done, state)))).toEqual(missions.map(() => ['met', 'unmet']));
    });

    it('SF64MEDAL-01: holds the Expert missions back until Expert opens, and asks for a medal in the levels that mark one', () => {
        const expert = sf64Pack.catalogue.missions.filter(m => m.section === 'Expert');
        expect(expert.filter(m => m.availableWhen !== EXPERT_UNLOCKED).map(m => m.id)).toEqual([]);
        const runs = sf64Pack.catalogue.missions.filter(m => m.id.startsWith('medal_run_')).map(m => m.location);
        /* Venom's surface from Bolse marks none: its hits go on to Andross */
        expect(runs.filter(l => l?.startsWith('venom'))).toEqual(['venom-andross', 'venom-2']);
        expect(runs).toHaveLength(16);
    });

    it("SF64MEDAL-01: reads a file with every medal the game gives as finished: both counts full, every planet's mission done", () => {
        const planets = Array<number>(16).fill(0x01 | 0x02 | 0x04 | 0x08 | 0x10);
        /* as a shared save has it: Venom also finished without the medal, in the slot that never holds one */
        planets[SLOT.venomNoMedal] = 0x01 | 0x04 | 0x08;
        const state = sf64State({ ...SF64_FLYING, planets }, 0);
        const max = (id: string) => sf64Pack.catalogue.counters.find(c => c.id === id)?.max;
        expect([state.counters?.medals, state.counters?.expertMedals]).toEqual([max('medals'), max('expertMedals')]);
        const missions = sf64Pack.catalogue.missions.filter(m => /^(planet|expert)_/.test(m.id));
        expect(missions).toHaveLength(30);
        expect(missions.filter(m => !m.done || evaluate(m.done, state) !== 'met').map(m => m.id)).toEqual([]);
        /* and a hacked file with that medal set counts no more than there are rows */
        planets[SLOT.venomNoMedal] = 0x12;
        expect(sf64State({ ...SF64_FLYING, planets }, 0).counters).toMatchObject({ medals: max('medals'), expertMedals: max('expertMedals') });
    });

    it.each([
        ['without the medal, in Normal', SLOT.venomNoMedal, 0x01 | 0x04, 'planet', ['met', 'unmet']],
        ['with the medal, in Normal', SLOT.venom, 0x01 | 0x02 | 0x04, 'planet', ['met', 'met']],
        ['without the medal, in Expert', SLOT.venomNoMedal, 0x08 | 0x04, 'expert', ['met', 'unmet']],
        ['with the medal, in Expert', SLOT.venom, 0x08 | 0x10 | 0x04, 'expert', ['met', 'met']],
    ])('SF64MEDAL-01: has one Venom, cleared by a finish %s, whichever way Fox came', (_, slot, bits, mode, expected) => {
        const planets = Array<number>(16).fill(0);
        planets[slot] = bits;
        const state = sf64State({ ...SF64_FLYING, planets }, 0);
        const venom = sf64Pack.catalogue.missions.filter(m => /^(planet|expert)_/.test(m.id) && m.title.startsWith('Venom'));
        expect(venom.map(m => m.title)).toEqual(['Venom', 'Venom (Expert)']);
        const steps = (id: string) => venom.find(m => m.id === id)?.steps?.map(s => s.done && evaluate(s.done, state));
        expect(steps(`${mode}_venom`)).toEqual(expected);
        /* the mission is the medal's, not the clear's */
        const done = venom.find(m => m.id === `${mode}_venom`)?.done;
        expect(done && evaluate(done, state)).toBe(expected[1]);
        expect(steps(`${mode === 'planet' ? 'expert' : 'planet'}_venom`)).toEqual(['unmet', 'unmet']);
    });

    it('says on each Expert row, and no other, what opens Expert; each row its hits', () => {
        const rows = (id: string) => sf64Pack.catalogue.collectibles.find(s => s.id === id)?.entries ?? [];
        expect(rows('medals').every(e => e.needs === undefined)).toBe(true);
        expect(rows('expert_medals').map(e => e.needs)).toEqual(rows('expert_medals').map(() => [['Expert, which opens with a medal on every planet']]));
        expect(rows('medals').find(e => e.name === 'Fortuna')?.where).toBe('50 hits, with Falco, Slippy and Peppy still flying at the end.');
    });

    it('reports expert mode as the difficulty', () => {
        expect(sf64State({ ...SF64_FLYING, expert: 1 }, 0).difficulty).toBe('expert');
        expect(sf64State(SF64_FLYING, 0).difficulty).toBe('normal');
    });

    it.each([
        ['without gold rings', 2, 255],
        ['with three gold rings', 3, 383],
    ])("gives Fox's shield its maximum %s", (_, goldRings, max) => {
        const state = sf64State({ ...SF64_FLYING, goldRings, shields: 200 }, 0);
        expect(state.counters).toMatchObject({ shields: 200, shieldMax: max });
    });

    it("counts the run's stage and medals on the map, and not on the title", () => {
        const run = { ...SF64_FLYING, gameState: 4, missionNumber: 2, runMedals: [1, 0, 1, 0, 0, 0, 0] };
        /* the third medal belongs to a stage not yet flown (left from an earlier run) */
        expect(sf64State(run, 0).counters).toMatchObject({ stage: 3, runMedals: 1 });
        expect(sf64State({ ...run, gameState: 2 }, 0).counters).not.toHaveProperty('stage');
    });

    it.each([
        ['on pace', { hits: 150, falco: 10, slippy: 10, peppy: 10 }, 'met'],
        ['short of hits', { hits: 149, falco: 10, slippy: 10, peppy: 10 }, 'unmet'],
        ['with Peppy down', { hits: 200, falco: 10, slippy: 10, peppy: -1 }, 'unknown'],
    ])("tracks Corneria's medal while flying it: %s", (_, raw, expected) => {
        const mission = sf64Pack.catalogue.missions.find(m => m.id === 'medal_run_corneria');
        const state = sf64State({ ...SF64_FLYING, ...raw }, 0);
        expect(mission && evaluate(mission.done, state)).toBe(expected);
        expect(mission?.availableWhen && evaluate(mission.availableWhen, state)).toBe('met');
    });

    it("reads the save, the run's medals and Fox's shield through gPlayer", () => {
        const c = console64('NFXE.0');
        c.write(SF64_LEADS.gameState.guest, 4, 7);
        c.write(SF64_SAVE + SLOT.corneria, 1, 0x03);
        c.write(SF64_LEADS.missionNumber.guest, 4, 1);
        c.write(SF64_MISSION_MEDALS, 4, 1);
        c.write(SF64_PLAYER, 4, 0x80200000);
        c.write(0x80200000 + 0x264, 4, 180);
        expect(sf64Source.createSession(c.memory)?.poll()).toMatchObject({
            flags: { sf_corneria_normalMedal: true },
            counters: { shields: 180, stage: 2, runMedals: 1, medals: 1 },
        });
    });

    /* TAS replay, 2026-12-01: at each stage start gPlayer points into RAM but not yet at Fox, and
     * the shield read 1122722366 (a float's bits); a shield is 0..383 */
    it('leaves the shield out while gPlayer points at something that is not yet Fox', () => {
        const c = console64('NFXE.0');
        c.write(SF64_LEADS.gameState.guest, 4, 7);
        c.write(SF64_PLAYER, 4, 0x80200000);
        c.write(0x80200000 + 0x264, 4, 1122722366);
        expect(sf64Source.createSession(c.memory)?.poll()?.counters).not.toHaveProperty('shields');
    });

    it('leaves the shield out while gPlayer points nowhere', () => {
        const c = console64('NFXE.0');
        c.write(SF64_LEADS.gameState.guest, 4, 7);
        expect(sf64Source.createSession(c.memory)?.poll()?.counters).not.toHaveProperty('shields');
    });

    it('reads the leads big-endian at their translated addresses', () => {
        const c = console64('NFXE.0');
        c.write(SF64_LEADS.gameState.guest, 4, 7);
        c.write(SF64_LEADS.level.guest, 4, 16);
        c.write(SF64_LEADS.lives.guest, 2, 4);
        c.write(SF64_LEADS.goldRings.guest, 1, 2);
        expect(sf64Source.createSession(c.memory)?.poll()).toMatchObject({
            locationId: 'katina',
            counters: { lives: 4, goldRings: 2 },
        });
    });
});
