import { Bytes, evaluate, findCounterChecklist, progressCountProblems, type CollectibleEntry } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C } from './addresses.js';
import { DK64_CHECKLISTS } from './checklists.js';
import { dk64Pack } from './pack.js';
import { MAP_HOLDINGS } from './collectible-places.js';
import { SLOT_BUFFER_BYTES } from './save.js';
import { dk64State, type Dk64Raw } from './source.js';

const LEVEL_IDS = ['jungle-japes', 'angry-aztec', 'frantic-factory', 'gloomy-galleon', 'fungi-forest', 'crystal-caves', 'creepy-castle', 'dk-isles'];
const KONG_IDS = ['dk', 'diddy', 'lanky', 'tiny', 'chunky'];
const perKongWorld = () => KONG_IDS.map(() => Array.from({ length: 14 }, () => 0));

/** A file with these flags set and these golden bananas counted, `gb[kong][world]`. */
function rawWith(flags: readonly number[], goldenBananas = perKongWorld(), map: number = C.MAP_JUNGLE_JAPES): Dk64Raw {
    const save = new Uint8Array(SLOT_BUFFER_BYTES);
    for (const f of flags) save[f >> 3] = (save[f >> 3] ?? 0) | (1 << (f & 7));
    return {
        map,
        world: 0,
        gameMode: C.GAME_MODE_PLAY,
        menuMode: 6,
        pauseFlags: 0,
        renderFlags: 0,
        fadeProgress: 0,
        playerCount: 1,
        character: C.CHARACTER_DONKEY,
        inventory: {
            health: 4,
            melons: 1,
            ammo: 0,
            throwAmmo: 0,
            abilityEnergy: 0,
            cameraFilm: 0,
            coins: [0, 0, 0, 0, 0, 0, 0, 0],
            bought: { moveLevel: [0, 0, 0, 0, 0], weaponFlags: [0, 0, 0, 0, 0], instrumentFlags: [0, 0, 0, 0, 0], slamLevel: 0, ammoBeltLevel: 0 },
            goldenBananas,
            coloredBananas: perKongWorld(),
            bananasDelivered: perKongWorld(),
        },
        player: null,
        save: { modelCount: 1700, currentSlot: 0, sectors: [0, 1, 2, 3], buffer: new Bytes(save) },
        actors: null,
    };
}

const stateOf = (raw: Dk64Raw) => {
    const state = dk64State(raw, 0);
    if (!state) throw new Error('no state');
    return state;
};
const rowsOf = (id: string): CollectibleEntry[] => {
    const set = DK64_CHECKLISTS.find(s => s.id === id);
    if (!set) throw new Error(`no checklist ${id}`);
    return set.entries ?? [];
};
const ticked = (id: string, raw: Dk64Raw) => rowsOf(id).filter(e => e.collectedBy && evaluate(e.collectedBy, stateOf(raw)) === 'met').map(e => `${e.locationName}: ${e.name}`);

describe("Donkey Kong 64's checklists (design rule 12)", () => {
    /* two or three flags a list, with a neighbour of another list's beside them */
    it.each([
        ['boss-keys', 'keys', 8, [0x1a, 0x8a, 0x17c], ['Jungle Japes: Boss Key 1', 'Frantic Factory: Boss Key 3', 'Hideout Helm: Boss Key 8']],
        ['battle-crowns', 'crowns', 10, [0x261, 0x266, 0x267, 0x26a], ['Jungle Japes: Beaver Brawl', 'DK Isles: Forest Fracas', 'Hideout Helm: Shockwave Showdown', 'DK Isles: Bish Bash Brawl']],
        ['banana-medals', 'medals', 40, [0x225, 0x22b, 0x24c], ["Jungle Japes: Donkey Kong's banana medal", "Angry Aztec: Diddy Kong's banana medal", "Hideout Helm: Chunky Kong's banana medal"]],
        ['banana-fairies', 'fairies', 20, [0x24d, 0x24e, 0x257, 0x260], ['Jungle Japes: Banana fairy 1', 'Jungle Japes: Banana fairy 2', 'Hideout Helm: Banana fairy 2']],
        ['blueprints-turned-in', 'blueprints', 40, [0x1fd, 0x224], ["Jungle Japes: Donkey Kong's blueprint", "DK Isles: Chunky Kong's blueprint"]],
    ])('%s ticks the rows its counter %s counts, and only those', (id, counter, rows, flags, names) => {
        const raw = rawWith(flags);
        expect(findCounterChecklist(dk64Pack.catalogue, counter)?.id).toBe(id);
        expect(rowsOf(id)).toHaveLength(rows);
        expect(ticked(id, raw)).toEqual(expect.arrayContaining(names));
        expect(ticked(id, raw)).toHaveLength(flags.length);
        expect(stateOf(raw).counters?.[counter]).toBe(flags.length);
        /* and no other list reads those flags, but Snide's golden bananas, which are the blueprints' own */
        const others = DK64_CHECKLISTS.filter(s => s.id !== id && !(id === 'blueprints-turned-in' && s.id.startsWith('golden-')));
        expect(others.flatMap(s => ticked(s.id, raw))).toEqual([]);
    });

    it("doesn't tick a blueprint only picked up", () => {
        expect(ticked('blueprints-turned-in', rawWith([0x1d5]))).toEqual([]);
    });

    it("ticks a level's golden bananas under their kong, Snide's by the blueprint turned in", () => {
        /* Donkey's 4 and 3 (his first, and the one off the main map), Tiny's 9 (hers after the main map's three), and Diddy's blueprint of the level */
        expect(ticked('golden-jungle-japes', rawWith([0x4, 0x3, 0x9, 0x1fe]))).toEqual([
            'Donkey Kong: Golden banana 1',
            'Donkey Kong: Golden banana 4',
            "Diddy Kong: Snide's golden banana",
            'Tiny Kong: Golden banana 4',
        ]);
        expect(ticked('golden-angry-aztec', rawWith([0x4, 0x3, 0x9, 0x1fe]))).toEqual([]);
    });

    it.each(LEVEL_IDS)("lists as many golden bananas as %s's count goes to, opened from it and from each kong's", level => {
        const set = DK64_CHECKLISTS.find(s => s.counter === `gb-${level}`);
        const counter = dk64Pack.catalogue.counters.find(c => c.id === `gb-${level}`);
        expect(set?.entries).toHaveLength(level === 'dk-isles' ? 26 : 25);
        expect(counter?.max).toBe(set?.entries?.length);
        for (const kong of KONG_IDS) {
            expect(findCounterChecklist(dk64Pack.catalogue, `gb-${level}-${kong}`)?.id).toBe(set?.id);
        }
    });

    /* collectible-places.ts against the save's own tables, for a machine without the ROM (map.test.ts checks every id) */
    it("keeps each Kasplat in the level its blueprint's flag belongs to", () => {
        const levelOf = (flag: number) => [...MAP_HOLDINGS.values()].filter(h => h.kasplats?.includes(flag)).map(h => h.level);
        /* 0x1d5: Donkey Kong's in Jungle Japes, then five a level */
        const FIRST_BLUEPRINT = 0x1d5;
        expect(LEVEL_IDS.map((_, w) => KONG_IDS.map((__, k) => levelOf(FIRST_BLUEPRINT + w * KONG_IDS.length + k)))).toEqual(LEVEL_IDS.map(level => KONG_IDS.map(() => [level])));
    });

    it("lists each kong's own five (Tiny six in DK Isles), one short only where any kong may take the race's", () => {
        const KONG_NAMES = ['Donkey Kong', 'Diddy Kong', 'Lanky Kong', 'Tiny Kong', 'Chunky Kong'];
        const sizes = (level: string) => [...KONG_NAMES, 'Any kong'].map(name => rowsOf(`golden-${level}`).filter(e => e.locationName === name).length);
        expect(Object.fromEntries(LEVEL_IDS.map(level => [level, sizes(level)]))).toEqual({
            'jungle-japes': [5, 5, 5, 5, 5, 0],
            'angry-aztec': [5, 5, 5, 5, 5, 0],
            'frantic-factory': [5, 5, 5, 5, 5, 0],
            'gloomy-galleon': [4, 5, 5, 5, 5, 1],
            'fungi-forest': [5, 5, 5, 5, 4, 1],
            'crystal-caves': [5, 5, 5, 5, 5, 0],
            'creepy-castle': [5, 5, 5, 4, 5, 1],
            'dk-isles': [5, 5, 5, 6, 5, 0],
        });
    });

    it('lists every flag once, and opens a list from every count toward a whole', () => {
        const golden = DK64_CHECKLISTS.filter(s => s.id.startsWith('golden-')).flatMap(s => (s.entries ?? []).map(e => JSON.stringify(e.collectedBy)));
        expect(golden).toHaveLength(201);
        expect(new Set(golden).size).toBe(201);
        expect(progressCountProblems(dk64Pack.catalogue)).toEqual([]);
    });

    it('leaves every row not tracked off a file', () => {
        const state = stateOf(rawWith([0x1a], perKongWorld(), C.MAP_MAIN_MENU));
        const rows = DK64_CHECKLISTS.flatMap(s => s.entries ?? []);
        expect(rows).toHaveLength(8 + 10 + 40 + 20 + 40 + 201);
        expect(rows.filter(e => !e.collectedBy || evaluate(e.collectedBy, state) !== 'unknown').map(e => e.id)).toEqual([]);
    });

    it("holds a later level's rows and list back until it is begun, and the first level's not", () => {
        const aztec = perKongWorld();
        const dk = aztec[0];
        if (!dk) throw new Error('no kong');
        dk[1] = 1;
        const key = rowsOf('boss-keys')[1];
        const set = DK64_CHECKLISTS.find(s => s.id === 'golden-angry-aztec');
        for (const gated of [key, set]) {
            if (!gated?.revealWhen) throw new Error('not gated');
            expect(evaluate(gated.revealWhen, stateOf(rawWith([])))).toBe('unmet');
            expect(evaluate(gated.revealWhen, stateOf(rawWith([], aztec)))).toBe('met');
        }
        expect(rowsOf('boss-keys')[0]?.revealWhen).toBeUndefined();
    });

    it.each([
        ['golden-jungle-japes', 'golden_4', 'In Jungle Japes. The Map pins it there.'],
        ['golden-jungle-japes', 'golden_18', 'In the Jungle Japes minecart ride. Handed over at the end of the ride, for enough coins. The Map pins it there.'],
        ['golden-angry-aztec', 'golden_3c', "In map 0x17, off the level's main map. Won in a bonus barrel. The Map pins it there."],
        ['golden-creepy-castle', 'golden_145', 'In the Creepy Castle race. Won in this race. It counts for the kong who takes it. The Map pins it there.'],
        ['golden-dk-isles', 'golden_snide_tiny', "From Snide at his HQ, for this kong's blueprint from this level. It has no pin."],
        ['boss-keys', 'key_2', "Dropped by the level's boss, behind Troff 'n' Scoff's door. The Map pins it there."],
        ['boss-keys', 'key_8', 'In Hideout Helm. The Map pins it there.'],
        ['battle-crowns', 'crown_266', 'Last until the timer runs out in the arena its pad leads to, in the Fungi Forest lobby. The Map pins the pad.'],
        ['banana-fairies', 'fairy_251', 'In the Frantic Factory lobby. The Map pins it there, with Banana fairies shown.'],
        ['blueprints-turned-in', 'blueprint_angry-aztec_tiny', "Its Kasplat is in Angry Aztec, pinned on the Map; then hand it to Snide at his HQ."],
    ])('says where: %s %s', (set, id, where) => {
        expect(rowsOf(set).find(e => e.id === id)?.where).toBe(where);
    });
});
