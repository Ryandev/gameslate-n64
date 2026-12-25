import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { levelId } from '../plugin/yoshis-story/source.js';
import { LEVELS_PER_PAGE, PAGES } from '../plugin/yoshis-story/addresses.js';
import { DKR_PLACES } from '../plugin/diddy-kong-racing/tracks.js';
import { BK_PLACES } from '../plugin/banjo-kazooie/maps.js';
import { bkState, type BkRaw } from '../plugin/banjo-kazooie/source.js';
import { CONSTANTS as BK } from '../plugin/banjo-kazooie/addresses.js';
import { mp1State, overlayKind } from '../plugin/mario-party/source.js';
import { LEVELS as CONKER_LEVELS } from '../plugin/conkers-bad-fur-day/levels.js';
import { conkerState, type ConkerRaw } from '../plugin/conkers-bad-fur-day/source.js';
import { LOADABLE_MAP_COUNT as DK64_MAP_COUNT, WORLDS as DK64_WORLDS } from '../plugin/donkey-kong-64/maps.js';
import { dk64State, type Dk64Raw } from '../plugin/donkey-kong-64/source.js';
import { SLOT_BUFFER_BYTES } from '../plugin/donkey-kong-64/save.js';
import { Bytes } from '@gameslate/sdk';
import { pplState, type PplRaw } from '../plugin/pokemon-puzzle-league/source.js';
import { CONSTANTS as PPL } from '../plugin/pokemon-puzzle-league/addresses.js';
import { cvlodSource, cvlodState } from '../plugin/castlevania-legacy-of-darkness/source.js';
import { MAP_MAX as CVLOD_MAP_MAX } from '../plugin/castlevania-legacy-of-darkness/places.js';
import { ITEMS as CVLOD_ITEMS } from '../plugin/castlevania-legacy-of-darkness/items.js';
import { bhSource, bhState } from '../plugin/bomberman-hero/source.js';
import { STAGE_TABLE_BYTES as BMH_STAGE_TABLE_BYTES } from '../plugin/bomberman-hero/stages.js';
import { d64Source, d64State, type D64Raw } from '../plugin/doom-64/source.js';
import { MAPS as D64_MAPS } from '../plugin/doom-64/places.js';
import { ssvSource, ssvState } from '../plugin/space-station-silicon-valley/source.js';
import { LEVELS as SSV_LEVELS } from '../plugin/space-station-silicon-valley/levels.js';
import { LEVELS_OPEN_BYTES } from '../plugin/space-station-silicon-valley/addresses.js';
import { mgSource, mgState, type MgRaw } from '../plugin/mario-golf/source.js';
import { COURSES as MG_COURSES } from '../plugin/mario-golf/data.js';
import { CONSTANTS as MG } from '../plugin/mario-golf/addresses.js';
import { mtSource, mtState, type MtRaw } from '../plugin/mario-tennis/source.js';
import { MODES as STADIUM_MODES, stadiumSource, stadiumState } from '../plugin/pokemon-stadium/source.js';
import { bodyHarvestSource, bodyHarvestState, LEVELS as BH_LEVELS, MODES as BH_MODES } from '../plugin/body-harvest/source.js';
import type { GamePlugin } from '@gameslate/sdk/plugin';
import { NO_FIGHTS } from '../plugin/doom-64/monster-health.js';

const DK64_RAW: Dk64Raw = {
    map: 1,
    world: 0,
    gameMode: 0,
    menuMode: 6,
    pauseFlags: 0,
    renderFlags: 0,
    fadeProgress: 0,
    playerCount: 1,
    character: 0,
    inventory: { health: 4, melons: 1, ammo: 0, throwAmmo: 0, abilityEnergy: 0, cameraFilm: 0, bought: { moveLevel: [0, 0, 0, 0, 0], weaponFlags: [0, 0, 0, 0, 0], instrumentFlags: [0, 0, 0, 0, 0], slamLevel: 0, ammoBeltLevel: 0 }, coins: [0, 0, 0, 0, 0, 0, 0, 0], goldenBananas: Array.from({ length: 5 }, () => Array.from({ length: 14 }, () => 0)), coloredBananas: Array.from({ length: 5 }, () => Array.from({ length: 14 }, () => 0)), bananasDelivered: Array.from({ length: 5 }, () => Array.from({ length: 14 }, () => 0)) },
    player: null,
    /* no kong placed: the save isn't read */
    save: { modelCount: 1700, currentSlot: 0, sectors: [0, 1, 2, 3], buffer: new Bytes(new Uint8Array(SLOT_BUFFER_BYTES)) },
    actors: null,
};

/* registry entries written by hand before this spec writer existed (their items, difficulties and
 * hints are richer than a spec); every later game takes its entry from a spec here */
const HAND_LISTED = ['mario-kart-64', 'star-fox-64', 'paper-mario-64', 'dr-mario-64'];

function writeSpecs(): string {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'specs-'));
    execFileSync(process.execPath, ['tools/registry-specs.ts', out], { stdio: 'pipe' });
    return out;
}

interface Spec {
    capabilities: string[];
    locations: Record<string, { name: string }>;
}

function readSpec(out: string, id: string): Spec {
    return JSON.parse(fs.readFileSync(path.join(out, 'games', id, 'manifest.json'), 'utf8'));
}

/* every location id a source reports from these inputs is in its spec, and the spec advertises
 * what the source declares */
function expectCovers(out: string, source: GamePlugin, locationIds: readonly string[]): void {
    const spec = readSpec(out, source.gameId);
    expect([...spec.capabilities].sort()).toEqual([...source.capabilities].sort());
    expect(locationIds.length).toBeGreaterThan(0);
    for (const id of locationIds) expect(spec.locations, `${source.gameId} reports ${id}`).toHaveProperty(id);
}

const D64_LEVEL: D64Raw = {
    drawerStatus: 1,
    demoPlayback: 0,
    skill: 1,
    map: 1,
    player: {
        mo: 0x80143f60,
        health: 100,
        armor: 0,
        cards: [0, 0, 0, 0, 0, 0],
        artifacts: 0,
        backpack: 0,
        weapons: [0, 1, 1, 0, 0, 0, 0, 0, 0, 0],
        ammo: { bullets: 50, shells: 0, cells: 0, rockets: 0 },
        maxAmmo: { bullets: 200, shells: 50, cells: 300, rockets: 50 },
        kills: 0,
        items: 0,
        secrets: 0,
    },
    body: { address: 0x80143f60, x: 0, y: 0, z: 0, angle: 0, flags: 0, player: 0x80063240, type: 0, state: 0, health: 100 },
    things: [],
    fights: NO_FIGHTS,
    totals: { kills: 0, items: 0, secrets: 0 },
    sectorFlags: [0],
    itemsSeen: [],
};

const MT_RAW: MtRaw = { playerMatch: 0, onCourt: 5, p1Points: 0, p2Points: 0, p1Games: 0, p2Games: 0, p1Sets: 0, p2Sets: 0, p1Aces: 0, p2Aces: 0, p1Character: 2, p2Character: 10, p3Character: 0, p4Character: 0, court: { players: [{ x: 0, y: 0, z: 180, heading: 3 }, { x: 0, y: 0, z: -180, heading: 0 }], replay: 0, ballInPlay: 1, ball: { x: 0, y: 20, z: 0 } } };

const MG_ROUND: MgRaw = {
    scene: MG.SCENE_PLAY_ROUND,
    gameMode: MG.GAME_MODE_STROKE,
    round: { courseIndex: 0, hole: { kind: 'hole', index: 0, par: 4, pars: Array.from({ length: 18 }, () => 4), cupSlot: 0, finished: false }, playerCount: 1, currentPlayer: 0, players: [{ character: 9, isComputer: false, strokes: 0, ball: [2112512, -413696, 7205888], holeStatus: 0, holes: Array.from({ length: 18 }, () => 0), lie: MG.SURFACE_TEE_UP }],
        shot: { player: 0, heading: 0, clubSlot: 0 },
        firstHole: 0,
        windSpeed: 0,
        club: MG.CLUB_TYPE_DRIVER,
    },
};

/* The spec writer runs under plain node (type stripping), which doesn't map a `.js` import to its
 * `.ts` file; vitest does, so only running it catches a data module that imports that way
 * (GoldenEye's ge-data.ts, 2026-12-01). */
describe('tools/registry-specs.ts', () => {
    it('runs under plain node and writes a spec per game', () => {
        const out = writeSpecs();
        expect(fs.readdirSync(path.join(out, 'games'))).toContain('goldeneye-007');
        /* every level id the Yoshi's Story reader can report is a registry location */
        const ys = readSpec(out, 'yoshis-story');
        for (let page = 0; page < PAGES; page++) {
            for (let level = 0; level < LEVELS_PER_PAGE; level++) {
                expect(ys.locations).toHaveProperty(levelId(page, level));
            }
        }
        expect(ys.locations).toHaveProperty('storybook');
        /* Diddy Kong Racing reports a non-scene place's slug, and `cutscene` or `menus` otherwise */
        const dkr = readSpec(out, 'diddy-kong-racing');
        for (const place of DKR_PLACES.filter(p => p.kind !== 'scene')) expect(dkr.locations).toHaveProperty(place.slug);
        expect(dkr.locations).toHaveProperty('cutscene');
        expect(dkr.locations).toHaveProperty('menus');
        /* Banjo-Kazooie reports a playable map's slug, and `cutscene` or `menus` otherwise */
        const bk = readSpec(out, 'banjo-kazooie');
        const bkRaw: BkRaw = {
            gameMode: BK.GAME_MODE_3_NORMAL,
            mapId: 0,
            items: Array.from({ length: 0x2c }, () => 0),
            noteScores: Array.from({ length: 0xe }, () => 0),
            jiggies: new Uint8Array(0xd),
            honeycombs: new Uint8Array(3),
            mumboTokens: new Uint8Array(16),
            learnedAbilities: 0,
            progressFlags: new Uint8Array(0x25),
            transformation: BK.TRANSFORM_1_BANJO,
            position: { x: 0, y: 0, z: 0 },
            yawDeg: 0,
            actors: [],
        };
        for (const place of BK_PLACES) expect(bk.locations).toHaveProperty(bkState({ ...bkRaw, mapId: place.mapId }, 0).locationId);
        expect(bk.locations).toHaveProperty(bkState({ ...bkRaw, gameMode: BK.GAME_MODE_2_UNKNOWN }, 0).locationId);
        /* Conker reports a level's slug, `cutscene` or `menus`, in play or loading */
        const conker = readSpec(out, 'conkers-bad-fur-day');
        const conkerRaw: ConkerRaw = { playerMask: 1, level: 0, levelChange: 0, frontEndState: 0, cutsceneState: 0, paused: false, multiplayer: false, lives: 3, score: 0, energy: 6, position: { x: 0, y: 0, z: 0 }, facing: 0, saveSlot: -1, taskBits: new Array<number>(0x1b).fill(0), seenText: new Array<number>(9).fill(0), cutsceneCashOffset: -1, raceCashScale: null, actors: null };
        for (const l of CONKER_LEVELS)
            for (const [levelChange, frontEndState] of [[0, 0], [3, 0], [0, 6], [0, 8]] as const) {
                const state = conkerState({ ...conkerRaw, level: l.id, levelChange, frontEndState }, 0);
                if (!state) throw new Error(`no Conker state for level ${l.id}`);
                expect(conker.locations).toHaveProperty(state.locationId);
            }
        /* DK64 reports its map's own slug, or `menus` in the attract demo */
        const dk64 = readSpec(out, 'donkey-kong-64');
        for (let map = 1; map < DK64_MAP_COUNT; map++)
            for (const w of DK64_WORLDS) {
                const state = dk64State({ ...DK64_RAW, map, world: w.index }, 0);
                if (!state) throw new Error(`no DK64 state for map ${map}`);
                expect(dk64.locations).toHaveProperty(state.locationId);
            }
        /* Puzzle League reports a mode's slug in play, `menus` otherwise */
        const ppl = readSpec(out, 'pokemon-puzzle-league');
        const pplWell = { score: 0, speedLevel: 1, game: 1, stage: 1, speed: 1, roundsWon: 0 };
        const pplRaw: PplRaw = { main: PPL.GMAIN_387, status: 0x300, selection: PPL.SELECTION_8C, totalPlayer: 2, dimension: PPL.DIMENSION_2D, hour: 0, minute: 0, second: 0, wells: [pplWell, pplWell] };
        const pplSelections = [PPL.SELECTION_64, PPL.SELECTION_6E, PPL.SELECTION_78, PPL.SELECTION_82, PPL.SELECTION_8C, PPL.SELECTION_96, PPL.SELECTION_A0, PPL.SELECTION_AA, PPL.SELECTION_B4, PPL.SELECTION_BE, PPL.SELECTION_C8];
        for (const change of [{ main: PPL.GMAIN_TITLE, selection: 0 }, ...pplSelections.map(selection => ({ selection }))]) {
            const state = pplState({ ...pplRaw, ...change }, 0);
            if (!state) throw new Error(`no Puzzle League state for gSelection ${change.selection}`);
            expect(ppl.locations).toHaveProperty(state.locationId);
        }
        /* Mario Party reports a board or mini-game for every overlay the ROM has, `menus` otherwise */
        const mp1 = readSpec(out, 'mario-party');
        const mp1Raw = { overlay: 0, board: 0, maxTurns: 20, turn: 1, currentPlayer: 0, players: [], spaceTypes: null, island: null };
        for (let overlay = 0; overlay <= 0x83; overlay++) {
            /* the ROM has no ovl_58 */
            if (overlay === 0x58) continue;
            const kind = overlayKind(overlay);
            const boards = kind === 'board' || kind === 'board-event' ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] : [0];
            for (const board of boards) expect(mp1.locations).toHaveProperty(mp1State({ ...mp1Raw, overlay, board }, 0).locationId);
        }
        /* Every game with ROM map extraction advertises map_2d so the web app offers its map */
        const fzx = readSpec(out, 'f-zero-x');
        expect(fzx.capabilities).toContain('map_2d');
        expect(ys.capabilities).toContain('map_2d');
        const k64 = readSpec(out, 'kirby-64');
        expect(k64.capabilities).toContain('map_2d');
        const mp3 = readSpec(out, 'mario-party-3');
        expect(mp3.capabilities).toContain('map_2d');
        const ge = readSpec(out, 'goldeneye-007');
        expect(ge.capabilities).toContain('map_2d');
        const q64 = readSpec(out, 'quest-64');
        expect(q64.capabilities).toContain('map_2d');
        const hm64 = readSpec(out, 'harvest-moon-64');
        expect(hm64.capabilities).toContain('map_2d');
        expect(conker.capabilities).toContain('map_2d');
        expect(dk64.capabilities).toContain('map_2d');
    }, 60_000); /* a timeout with room for a loaded machine (a full check beside other agents' runs), not a budget */

    /* 2026-12-05: eight packs shipped with no registry entry, so the web app kept the last game's
     * title (F-Zero X) beside Doom 64's state */
    it('writes a spec for every game the plugin ships', () => {
        const manifest: { games: { id: string }[] } = JSON.parse(fs.readFileSync('plugin/manifest.json', 'utf8'));
        const written = fs.readdirSync(path.join(writeSpecs(), 'games'));
        const missing = manifest.games.map(g => g.id).filter(id => !written.includes(id) && !HAND_LISTED.includes(id));
        expect(missing).toEqual([]);
        /* and the plugin carries an entry for each of them, the hand-listed ones included */
        expect(fs.readdirSync('plugin/registry/games').sort()).toEqual(manifest.games.map(g => g.id).sort());
    });

    /* the registry ships what the spec writer writes: rerun it after changing a game's places */
    it('matches the committed registry entries', () => {
        const out = writeSpecs();
        for (const id of fs.readdirSync(path.join(out, 'games'))) {
            const committed = path.join('plugin/registry/games', id);
            expect(fs.readFileSync(path.join(committed, 'manifest.json'), 'utf8'), id).toBe(fs.readFileSync(path.join(out, 'games', id, 'manifest.json'), 'utf8'));
            /* hints are the plugin's own (by hand); the writer only starts an empty graph */
            expect(fs.existsSync(path.join(committed, 'hints.json')), id).toBe(true);
            /* a drawing the writer makes (Mario Tennis's court) is committed as written, and the
             * committed maps/ holds nothing it doesn't write (a drawing it stopped writing) */
            const maps = path.join(out, 'games', id, 'maps');
            const listing = (dir: string) => (fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []);
            expect(listing(path.join(committed, 'maps')), `${id} maps/`).toEqual(listing(maps));
            for (const file of listing(maps))
                expect(fs.readFileSync(path.join(committed, 'maps', file), 'utf8'), `${id} ${file}`).toBe(fs.readFileSync(path.join(maps, file), 'utf8'));
        }
    });

    it('lists every place the later packs report, with the capabilities their sources declare', () => {
        const out = writeSpecs();
        const cvlodMaps = Array.from({ length: CVLOD_MAP_MAX + 1 }, (_, map) => map);
        const cvlodRaw = { health: 0, jewels: 0, gold: 0, subWeapon: 0, powerUp: 0, hour: 0, minute: 0, character: 0, status: 0, items: Object.fromEntries(CVLOD_ITEMS.map(item => [item.id, 0])), eventFlags: [], saveFlags: 0, player: null, enemies: [] };
        expectCovers(out, cvlodSource, [
            cvlodState({ ...cvlodRaw, gameState: 8, map: 0, currentMap: 0 }, 0).locationId,
            ...cvlodMaps.map(map => cvlodState({ ...cvlodRaw, gameState: 3, map, currentMap: map }, 0).locationId),
        ]);
        const bhMap = { planet: 1, area: 1, stage: 1, kind: 0 };
        const bhRaw = { health: 4, healthMax: 4, bombs: 0, fire: 0, gems: 0, scoreTenths: 0, fade: 0, player: { x: 0, y: 0, z: 0, yaw: 0 }, stages: Array.from({ length: BMH_STAGE_TABLE_BYTES }, () => 0), slot: 0, goldBombs: [0, 0, 0], treasures: [0, 0, 0], treasureMode: 0, objects: [] };
        expectCovers(out, bhSource, [
            ...Array.from({ length: 0xc0 }, (_, index) => bhState({ ...bhRaw, map: { ...bhMap, index } }, 0).locationId),
            /* the start-up screens, before a game sets the bar */
            bhState({ ...bhRaw, health: 0, healthMax: 0, map: { ...bhMap, index: 0 } }, 0).locationId,
        ]);
        expectCovers(out, d64Source, [
            d64State({ ...D64_LEVEL, demoPlayback: 1 }, 0).locationId,
            ...[0, 2, 3].map(drawerStatus => d64State({ ...D64_LEVEL, drawerStatus }, 0).locationId),
            ...D64_MAPS.map((_, i) => d64State({ ...D64_LEVEL, map: i + 1 }, 0).locationId),
        ]);
        const levelsOpen = Array.from({ length: LEVELS_OPEN_BYTES }, () => 0);
        const progress = Array.from({ length: SSV_LEVELS.size }, () => 0);
        expectCovers(
            out,
            ssvSource,
            [0x00, 0x24, ...SSV_LEVELS.keys()].map(level => ssvState({ level, score: 0, levelsOpen, loadedLevel: 0, ready: 0, current: 0, animals: null, cells: null, progress, suit: 0, visit: null }, 0).locationId),
        );
        expectCovers(out, mgSource, [
            mgState({ scene: MG.SCENE_SWAPPING_MODULES, gameMode: MG.GAME_MODE_STROKE }, 0).locationId,
            mgState({ scene: MG.SCENE_STAFF_ROLL, gameMode: MG.GAME_MODE_STROKE }, 0).locationId,
            ...MG_COURSES.map((_, courseIndex) => {
                if (!MG_ROUND.round) throw new Error('the round fixture has its round');
                return mgState({ ...MG_ROUND, round: { ...MG_ROUND.round, courseIndex } }, 0).locationId;
            }),
        ]);
        expectCovers(
            out,
            mtSource,
            [0, 1].flatMap(playerMatch => [0, 3, 5, 6].map(onCourt => mtState({ ...MT_RAW, playerMatch, onCourt }, 0).locationId)),
        );
        expectCovers(out, stadiumSource, [...STADIUM_MODES.keys()].map(mode => stadiumState(mode, 0).locationId));
        expectCovers(
            out,
            bodyHarvestSource,
            [...BH_MODES.keys()].flatMap(mode => [...BH_LEVELS.keys()].map(level => bodyHarvestState({ mode, level, vehicle: null, aliens: [], fullHitPoints: [], missions: null, carried: null }, 0).locationId)),
        );
    });
});
