/*! Derived from Unstripped/decomp_dk64 (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import type { CollectibleEntry, CollectibleSet } from '@gameslate/sdk';
import { MAP_HOLDINGS, type GoldenHow, type GoldenKong, type MapHoldings } from './collectible-places.js';
import type { Dk64IconId } from './hud-icons.js';
import { goldenChecklist, held, heldFlag, levelReveal } from './levels.js';
import { getMap } from './maps.js';
import { BANANA_LEVELS, BLUEPRINT_FLAG_BASE, CROWN_FLAGS, FAIRY_FLAGS, gridFlag, KEY_FLAGS, KONGS, LEVELS, MEDAL_LEVELS } from './save.js';
import { ARENA_CROWNS } from './scripted.js';

/*
 * The checklists Items' progress counts open (design rule 12). A row is ticked by the save flag
 * its count counts (save.ts), and says which map it is on (collectible-places.ts). A level's rows
 * wait for the level's own reveal (levels.ts), as its mission, layout and Ref entry do.
 */

const PINNED = 'The Map pins it there.';

/** The one map holding a collectible. */
function placeOf(what: string, holds: (h: MapHoldings) => boolean): { map: number; level: string } {
    const found = [...MAP_HOLDINGS].filter(([, h]) => holds(h));
    const [first] = found;
    if (!first || found.length > 1) throw new Error(`DK64 ${what} is on ${found.length} maps`);
    return { map: first[0], level: first[1].level };
}

/* a map known only by its id is some place inside its level (maps.ts) */
function mapName(id: number): string {
    const map = getMap(id);
    return map.idOnly ? `${map.name}, off the level's main map` : map.name;
}

const levelName = (id: string) => {
    const level = [...BANANA_LEVELS, ...MEDAL_LEVELS].find(l => l.id === id);
    if (!level) throw new Error(`DK64 has no level ${id}`);
    return level.name;
};

/** A row of a level: its heading, and the reveal it waits for. */
function inLevel(level: string): Pick<CollectibleEntry, 'locationName' | 'revealWhen'> {
    const reveal = levelReveal(level);
    return { locationName: levelName(level), ...(reveal ? { revealWhen: reveal } : {}) };
}

/* how a golden banana not standing there is got, in the words of its pin (scripted.ts) */
const HOW: Readonly<Record<GoldenHow, string>> = {
    barrel: 'Won in a bonus barrel.',
    minecart: 'Handed over at the end of the ride, for enough coins.',
    race: 'Won in this race.',
    boulder: 'Throw the boulder there: it appears where that breaks.',
    bird: 'A bird there carries it.',
    cutscene: 'A cutscene there hands it over.',
};
const ANY_KONG = 'It counts for the kong who takes it.';

function goldenRows(level: string): CollectibleEntry[] {
    const placed = [...MAP_HOLDINGS].filter(([, h]) => h.level === level).flatMap(([map, h]) => (h.golden ?? []).map(([flag, kong, how]) => ({ map, flag, kong, how })));
    const rowsFor = (kong: GoldenKong, heading: string): CollectibleEntry[] =>
        placed
            .filter(g => g.kong === kong)
            .map((g, i) => ({
                id: `golden_${g.flag.toString(16)}`,
                name: `Golden banana ${i + 1}`,
                locationName: heading,
                where: [`In ${mapName(g.map)}.`, ...(g.how ? [HOW[g.how]] : []), ...(kong === 'any' ? [ANY_KONG] : []), PINNED].join(' '),
                collectedBy: heldFlag(g.flag),
            }));
    return [
        ...KONGS.flatMap(kong => [
            ...rowsFor(kong.id, kong.name),
            {
                id: `golden_snide_${kong.id}`,
                name: "Snide's golden banana",
                locationName: kong.name,
                where: "From Snide at his HQ, for this kong's blueprint from this level. It has no pin.",
                collectedBy: held(`blueprint-turned-${level}-${kong.id}`),
            },
        ]),
        ...rowsFor('any', 'Any kong'),
    ];
}

const keyRows: CollectibleEntry[] = KEY_FLAGS.map((_, i) => {
    const boss = LEVELS[i];
    return {
        id: `key_${i + 1}`,
        name: `Boss Key ${i + 1}`,
        ...inLevel(boss?.id ?? 'hideout-helm'),
        where: boss ? `Dropped by the level's boss, behind Troff 'n' Scoff's door. ${PINNED}` : `In Hideout Helm. ${PINNED}`,
        collectedBy: held(`key-${i + 1}`),
    };
});

const crownRows: CollectibleEntry[] = [...ARENA_CROWNS]
    .map(([arena, flag]) => ({ arena, flag, ...placeOf(`crown ${flag}`, h => h.crown === flag) }))
    .sort((a, b) => CROWN_FLAGS.findIndex(f => f === a.flag) - CROWN_FLAGS.findIndex(f => f === b.flag))
    .map(c => ({
        id: `crown_${c.flag.toString(16)}`,
        name: getMap(c.arena).name,
        ...inLevel(c.level),
        where: `Last until the timer runs out in the arena its pad leads to, in ${mapName(c.map)}. The Map pins the pad.`,
        collectedBy: heldFlag(c.flag),
    }));

const medalRows: CollectibleEntry[] = MEDAL_LEVELS.flatMap(level =>
    KONGS.map(kong => ({
        id: `medal_${level.id}_${kong.id}`,
        name: `${kong.name}'s banana medal`,
        ...inLevel(level.id),
        where: level.id === 'hideout-helm' ? `In Hideout Helm. ${PINNED}` : "Won by gathering enough of this kong's coloured bananas in the level.",
        collectedBy: held(`medal-${level.id}-${kong.id}`),
    })),
);

const fairyRows: CollectibleEntry[] = FAIRY_FLAGS.map(flag => ({ flag, ...placeOf(`fairy ${flag}`, h => h.fairies?.includes(flag) === true) })).map((f, _, all) => ({
    id: `fairy_${f.flag.toString(16)}`,
    name: `Banana fairy ${all.filter(o => o.level === f.level).indexOf(f) + 1}`,
    ...inLevel(f.level),
    where: `In ${mapName(f.map)}. The Map pins it there, with Banana fairies shown.`,
    collectedBy: heldFlag(f.flag),
}));

const blueprintRows: CollectibleEntry[] = BANANA_LEVELS.flatMap(level =>
    KONGS.map((kong, k) => {
        const flag = gridFlag(BLUEPRINT_FLAG_BASE, level.world, k);
        const place = placeOf(`blueprint ${flag}`, h => h.kasplats?.includes(flag) === true);
        return {
            id: `blueprint_${level.id}_${kong.id}`,
            name: `${kong.name}'s blueprint`,
            ...inLevel(level.id),
            where: `Its Kasplat is in ${mapName(place.map)}, pinned on the Map; then hand it to Snide at his HQ.`,
            collectedBy: held(`blueprint-turned-${level.id}-${kong.id}`),
        };
    }),
);

const icon = (id: Dk64IconId) => id;

export const DK64_CHECKLISTS: CollectibleSet[] = [
    { id: 'boss-keys', title: 'Boss keys', noun: 'boss key', counter: 'keys', icon: icon('boss_key'), entries: keyRows },
    { id: 'battle-crowns', title: 'Battle crowns', noun: 'battle crown', counter: 'crowns', icon: icon('battle_crown'), entries: crownRows },
    { id: 'banana-medals', title: 'Banana medals', noun: 'banana medal', counter: 'medals', icon: icon('banana_medal'), entries: medalRows },
    { id: 'banana-fairies', title: 'Banana fairies', noun: 'banana fairy', counter: 'fairies', icon: icon('banana_fairy'), entries: fairyRows },
    { id: 'blueprints-turned-in', title: 'Blueprints turned in', noun: 'blueprint', counter: 'blueprints', icon: icon('blueprint_dk'), entries: blueprintRows },
    ...BANANA_LEVELS.map((level): CollectibleSet => {
        const reveal = levelReveal(level.id);
        return {
            id: goldenChecklist(level.id),
            title: `${level.name}: golden bananas`,
            noun: 'golden banana',
            counter: `gb-${level.id}`,
            icon: icon('golden_banana'),
            ...(reveal ? { revealWhen: reveal } : {}),
            entries: goldenRows(level.id),
        };
    }),
];
