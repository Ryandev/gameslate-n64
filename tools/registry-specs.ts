#!/usr/bin/env node
/*
 * Writes the registry entry (plugin/registry/games/<id>/manifest.json, and an empty hints.json
 * when there is none) of each game whose locations come from this plugin's own data. The build
 * ships plugin/registry, and the core serves it at /registry/games/<id>/. Run it after changing a
 * game's places, and commit what it writes (registry-specs.test.ts fails while they differ):
 *
 *   node tools/registry-specs.ts [registry dir, default plugin/registry]
 *
 * Imports only data modules (no package imports), so plain node runs it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { COURSES } from '../plugin/f-zero-x/data.ts';
import { HM64_MAPS } from '../plugin/harvest-moon-64/maps.ts';
import { levelId, WORLDS } from '../plugin/kirby-64/stages.ts';
import { BOARDS, MINIGAME_NAMES, OVERLAYS } from '../plugin/mario-party-3/data.ts';
import { findDuelMapName } from '../plugin/mario-party-3/duel-maps.ts';
import { Q64_MAPS } from '../plugin/quest-64/maps.ts';
import { STAGES as GE_STAGES } from '../plugin/goldeneye-007/data.ts';
import { SSB_LOCATION_SPECS } from '../plugin/smash-bros-64/data.ts';
import { SM64_COURSES } from '../plugin/super-mario-64/stars.ts';
import { DKR_PLACES } from '../plugin/diddy-kong-racing/tracks.ts';
import { BK_LOCATIONS } from '../plugin/banjo-kazooie/maps.ts';
import { PLACES as CONKER_PLACES } from '../plugin/conkers-bad-fur-day/levels.ts';
import { PLACES as DK64_PLACES } from '../plugin/donkey-kong-64/maps.ts';
import { PLACES as PPL_PLACES } from '../plugin/pokemon-puzzle-league/places.ts';
import { ALL_MINIGAMES as MP1_MINIGAMES, BOARDS as MP1_BOARDS } from '../plugin/mario-party/data.ts';
import { COURSES as WR64_COURSES } from '../plugin/wave-race-64/data.ts';
import { LEVELS_PER_PAGE, PAGES } from '../plugin/yoshis-story/addresses.ts';
import { PLACES as CVLOD_PLACES } from '../plugin/castlevania-legacy-of-darkness/places.ts';
import { PLACES as D64_PLACES } from '../plugin/doom-64/places.ts';
import { PLACES as SSV_PLACES } from '../plugin/space-station-silicon-valley/levels.ts';
import { COURSES as MG_COURSES } from '../plugin/mario-golf/data.ts';
import { PLACES as MT_PLACES, ON_COURT_PLACES as MT_ON_COURT } from '../plugin/mario-tennis/places.ts';
import { COURT_SVG_FILE, courtMap, courtSvg } from '../plugin/mario-tennis/court.ts';
import { PLACES as STADIUM_PLACES } from '../plugin/pokemon-stadium/places.ts';
import { PLACES as BH_PLACES } from '../plugin/body-harvest/places.ts';
import { PLACES as BMH_PLACES } from '../plugin/bomberman-hero/places.ts';

type Locations = Record<string, { name: string; map?: unknown }>;
/* a spec's committed drawings: file name in maps/ → SVG text */
type Maps = Readonly<Record<string, string>>;
const CAPABILITIES = ['location', 'stats', 'chat_chips'];

function fromMap(map: ReadonlyMap<number, readonly [string, string]>): Locations {
    const out: Locations = {};
    for (const [id, name] of map.values()) out[id] ??= { name };
    return out;
}

type Places = ReadonlyMap<string, string> | Readonly<Record<string, string>>;

/* `instanceof Map` alone narrows to Map<any, any> */
const isPlaceMap = (places: Places): places is ReadonlyMap<string, string> => places instanceof Map;

function named(places: Places): Locations {
    const entries = isPlaceMap(places) ? [...places] : Object.entries(places);
    return Object.fromEntries(entries.map(([id, name]) => [id, { name }] as const));
}

function kirbyLocations(): Locations {
    const out: Locations = {};
    WORLDS.forEach((w, wi) => {
        for (let l = 0; l < w.levels; l++) {
            const id = levelId(wi, l);
            if (!id) throw new Error(`no id for world ${wi} level ${l}`);
            out[id] = { name: w.levels === 1 ? w.name : l === w.levels - 1 ? `${w.name} boss` : `${w.name} ${l + 1}` };
        }
    });
    return out;
}

function fzxLocations(): Locations {
    const out: Locations = {};
    for (const c of COURSES) out[c.id] = { name: c.name };
    /* the X Cup's six courses are generated per run; edit courses are the player's own */
    for (let i = 1; i <= 6; i++) {
        out[`x-cup-${i}`] = { name: `X Cup race ${i}` };
        out[`edit-course-${i}`] = { name: `Edit course ${i}` };
    }
    out['death-race'] = { name: 'Death Race' };
    return out;
}

/* the storybook's levels as yoshis-story.ts's levelId names them (`p1-1` … `p6-4`; a test checks
 * they agree, as this file can't import the reader under plain node) */
function ysLocations(): Locations {
    const out: Locations = { storybook: { name: 'Storybook' } };
    for (let page = 0; page < PAGES; page++) {
        for (let level = 0; level < LEVELS_PER_PAGE; level++) {
            out[`p${page + 1}-${level + 1}`] = { name: `Page ${page + 1}, level ${level + 1}` };
        }
    }
    return out;
}

function mp3Locations(): Locations {
    const out: Locations = {};
    for (const b of BOARDS) out[b.id] = { name: b.name };
    /* the w10 overlay, board index 6: the tutorial board */
    out['tutorial-board'] = { name: 'Tutorial board' };
    for (const o of OVERLAYS) {
        const m = o.match(/^duel(\d\d)$/);
        if (!m) continue;
        const id = `duel-map-${Number(m[1])}`;
        const name = findDuelMapName(id);
        if (!name) throw new Error(`no name for Mario Party 3's ${o}`);
        out[id] = { name };
    }
    for (const [o, name] of MINIGAME_NAMES) out[o.replace(/_/g, '-')] = { name };
    return out;
}

const SPECS = [
    {
        id: 'harvest-moon-64',
        title: 'Harvest Moon 64',
        /* tile-grid & collision maps come from the player's ROM (plugin/harvest-moon-64/assets.ts) */
        capabilities: [...CAPABILITIES, 'map_2d'],
        locations: fromMap(HM64_MAPS),
    },
    {
        id: 'kirby-64',
        title: 'Kirby 64: The Crystal Shards',
        capabilities: [...CAPABILITIES, 'map_2d', 'inventory'],
        locations: kirbyLocations(),
    },
    {
        id: 'quest-64',
        title: 'Quest 64',
        /* collision wall maps come from the player's ROM (plugin/quest-64/assets.ts) */
        capabilities: [...CAPABILITIES, 'map_2d'],
        locations: fromMap(Q64_MAPS),
    },
    {
        id: 'mario-party-3',
        title: 'Mario Party 3',
        capabilities: [...CAPABILITIES, 'map_2d'],
        locations: mp3Locations(),
    },
    {
        id: 'f-zero-x',
        title: 'F-Zero X',
        locations: fzxLocations(),
        /* course maps built from the player's ROM (fzx-assets.ts) */
        capabilities: ['location', 'map_2d', 'stats', 'chat_chips'],
    },
    {
        id: 'wave-race-64',
        title: 'Wave Race 64',
        /* course maps come from the player's ROM (plugin/wave-race-64/assets.ts) */
        capabilities: [...CAPABILITIES, 'map_2d'],
        locations: Object.fromEntries(WR64_COURSES.map(c => [c.id, { name: c.name }])),
    },
    {
        id: 'yoshis-story',
        title: "Yoshi's Story",
        capabilities: [...CAPABILITIES, 'map_2d', 'inventory'],
        locations: ysLocations(),
    },
    {
        id: 'super-mario-64',
        title: 'Super Mario 64',
        /* maps come from the player's ROM (plugin/super-mario-64/assets.ts) */
        capabilities: [...CAPABILITIES, 'map_2d', 'inventory', 'objectives'],
        locations: {
            menus: { name: 'Menus' },
            ending: { name: 'Ending' },
            'castle-inside': { name: 'Inside the Castle' },
            'castle-grounds': { name: 'Castle Grounds' },
            'castle-courtyard': { name: 'Castle Courtyard' },
            ...Object.fromEntries(SM64_COURSES.map(c => [c.slug, { name: c.name }])),
        },
    },
    {
        id: 'diddy-kong-racing',
        title: 'Diddy Kong Racing',
        /* maps come from the player's ROM (plugin/diddy-kong-racing/assets.ts) */
        capabilities: [...CAPABILITIES, 'map_2d', 'inventory', 'objectives'],
        locations: {
            menus: { name: 'Menus' },
            cutscene: { name: 'Cutscene' },
            ...Object.fromEntries(DKR_PLACES.filter(p => p.kind !== 'scene').map(p => [p.slug, { name: p.name }])),
        },
    },
    {
        id: 'banjo-kazooie',
        title: 'Banjo-Kazooie',
        /* maps come from the player's ROM (plugin/banjo-kazooie/assets.ts) */
        capabilities: [...CAPABILITIES, 'map_2d', 'inventory', 'objectives'],
        locations: {
            menus: { name: 'Menus' },
            cutscene: { name: 'Cutscene' },
            ...Object.fromEntries(BK_LOCATIONS.map(p => [p.slug, { name: p.name }])),
        },
    },
    {
        id: 'mario-party',
        title: 'Mario Party',
        /* board maps built from the player's ROM (mario-party/assets.ts) */
        capabilities: [...CAPABILITIES, 'map_2d'],
        locations: {
            menus: { name: 'Menus' },
            ...Object.fromEntries(MP1_BOARDS.map(b => [b.slug, { name: b.name }])),
            ...Object.fromEntries(MP1_MINIGAMES.map(m => [m.slug, { name: m.name }])),
        },
    },
    {
        id: 'conkers-bad-fur-day',
        title: "Conker's Bad Fur Day",
        /* maps come from the player's ROM (plugin/conkers-bad-fur-day/assets.ts) */
        capabilities: [...CAPABILITIES, 'map_2d'],
        locations: Object.fromEntries(Object.entries(CONKER_PLACES).map(([id, name]) => [id, { name }])),
    },
    {
        id: 'donkey-kong-64',
        title: 'Donkey Kong 64',
        /* maps come from the player's ROM (plugin/donkey-kong-64/assets.ts) */
        capabilities: [...CAPABILITIES, 'map_2d'],
        locations: Object.fromEntries(Object.entries(DK64_PLACES).map(([id, name]) => [id, { name }])),
    },
    {
        id: 'pokemon-puzzle-league',
        title: 'Pokémon Puzzle League',
        capabilities: CAPABILITIES,
        locations: Object.fromEntries(Object.entries(PPL_PLACES).map(([id, name]) => [id, { name }])),
    },
    {
        id: 'goldeneye-007',
        title: 'GoldenEye 007',
        /* stage maps come from the player's ROM (plugin/goldeneye-007/assets.ts) */
        capabilities: [...CAPABILITIES, 'map_2d'],
        locations: {
            ...Object.fromEntries(GE_STAGES.map(s => [s.id, { name: s.name }])),
            /* the end credits (LEVELID_CUBA) and every multiplayer stage */
            credits: { name: 'Credits' },
            multiplayer: { name: 'Multiplayer' },
        },
    },
    {
        id: 'smash-bros-64',
        title: 'Super Smash Bros.',
        /* stage maps come from the player's ROM (plugin/smash-bros-64/assets.ts) */
        capabilities: [...CAPABILITIES, 'map_2d'],
        locations: Object.fromEntries(SSB_LOCATION_SPECS.map(s => [s.id, { name: s.name }])),
    },
    {
        id: 'castlevania-legacy-of-darkness',
        title: 'Castlevania: Legacy of Darkness',
        /* stage maps come from the player's ROM (plugin/castlevania-legacy-of-darkness/assets.ts) */
        capabilities: [...CAPABILITIES, 'inventory', 'map_2d'],
        locations: named(CVLOD_PLACES),
    },
    {
        id: 'bomberman-hero',
        title: 'Bomberman Hero',
        capabilities: ['location', 'map_2d', 'objectives', 'stats', 'chat_chips'],
        /* one a map index; each map's planet, area and stage come from the player's ROM (plugin/bomberman-hero/places.ts) */
        locations: named(BMH_PLACES),
    },
    {
        id: 'doom-64',
        title: 'Doom 64',
        capabilities: ['location', 'map_2d', 'stats', 'inventory', 'chat_chips'],
        locations: named(D64_PLACES),
    },
    {
        id: 'space-station-silicon-valley',
        title: 'Space Station Silicon Valley',
        capabilities: ['location', 'inventory', 'stats', 'chat_chips', 'map_2d'],
        locations: named(SSV_PLACES),
    },
    {
        id: 'mario-golf',
        title: 'Mario Golf',
        capabilities: ['location', 'inventory', 'stats', 'chat_chips', 'map_2d'],
        locations: Object.fromEntries(MG_COURSES.map(c => [c.id, { name: c.name }])),
    },
    {
        id: 'mario-tennis',
        title: 'Mario Tennis',
        capabilities: ['stats', 'chat_chips', 'map_2d'],
        /* a schematic court of our own, the ITF's lines (plugin/mario-tennis/court.ts), on every place on court */
        locations: Object.fromEntries(
            [...MT_PLACES].map(([id, name]) => [id, MT_ON_COURT.some(place => place === id) ? { name, map: courtMap('mario-tennis') } : { name }]),
        ),
        maps: { [COURT_SVG_FILE]: courtSvg() },
    },
    {
        id: 'pokemon-stadium',
        title: 'Pokémon Stadium',
        capabilities: CAPABILITIES,
        locations: named(STADIUM_PLACES),
    },
    {
        id: 'body-harvest',
        title: 'Body Harvest',
        capabilities: ['location', 'map_2d', 'chat_chips', 'inventory'],
        locations: named(BH_PLACES),
    },
];

const out = process.argv[2] ?? 'plugin/registry';
for (const spec of SPECS) {
    const dir = path.join(out, 'games', spec.id);
    fs.mkdirSync(dir, { recursive: true });
    const manifest = {
        schemaVersion: 1,
        gameId: spec.id,
        requiresStateSchema: 2,
        title: spec.title,
        capabilities: spec.capabilities,
        locations: { ...spec.locations, menus: { name: 'Menus' } },
        items: {},
    };
    fs.writeFileSync(path.join(dir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    /* hints are written by hand; never overwrite them */
    const hints = path.join(dir, 'hints.json');
    if (!fs.existsSync(hints)) {
        fs.writeFileSync(hints, `${JSON.stringify({ schemaVersion: 1, gameId: spec.id, hints: [] }, null, 2)}\n`);
    }
    const maps: Maps = 'maps' in spec && spec.maps ? spec.maps : {};
    for (const [file, svg] of Object.entries(maps)) {
        fs.mkdirSync(path.join(dir, 'maps'), { recursive: true });
        fs.writeFileSync(path.join(dir, 'maps', file), svg);
    }
}
console.log(`wrote ${SPECS.length} registry entries to ${out}`);
