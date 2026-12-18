import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkCatalogue, progressCountProblems, spoilerProblems } from '@gameslate/sdk';
import { buildPlugin } from '@gameslate/sdk/build';
import { inspectPlugin, loadQuickJs, readPluginManifest } from '@gameslate/sdk/host';
import { expect, it } from 'vitest';
import { MK64_FIELDS } from './mario-kart-64/source.js';
import { console64 } from './fake-console.js';
import { BEHAVIOUR_SEGMENT } from './super-mario-64/actors.js';
import { CONSTANTS as SM64_C, OFFSETS as SM64_O, SIZES as SM64_SIZES, SYMBOLS as SM64_S } from './super-mario-64/addresses.js';

/*
 * A clock that never moves: this test isn't about the sandbox's time budgets, and on the real
 * clock a load or poll slow on a loaded machine was cut off as over its budget (2026-12-18).
 * The core holds each budget with its own test. The plugin's code here must end by itself.
 */
const stillClock = (): number => 0;

/*
 * Building the bundle of every pack and loading it in QuickJS takes 2.5-3.2 s alone and
 * 4.1-4.4 s at a load average of 30-50; it ran past vitest's 5 s default twice at a load
 * of about 27 (2026-12-06), so this test gets room for its own work, not a raised global default.
 * On 2026-12-17 it took 31.7-38.8 s alone (HEAD's copy too) at a load of 44 with swap full, while
 * several agents' checks ran: the room is for that, not a budget.
 */
const BUILD_AND_SANDBOX_TIMEOUT_MS = 120_000;

const DK64_LEVELS = [
    'jungle-japes',
    'angry-aztec',
    'frantic-factory',
    'gloomy-galleon',
    'fungi-forest',
    'crystal-caves',
    'creepy-castle',
    'dk-isles',
];
const DK64_KONGS = ['dk', 'diddy', 'lanky', 'tiny', 'chunky'];

/* design rule 12's counts that open nothing yet, by pack (the live test below) */
const OPEN_PROGRESS_COUNTS = {
    'mario-kart-64': ['trophies', 'goldTrophies'],
    'star-fox-64': ['runMedals', 'medals', 'expertMedals'],
    'paper-mario-64': ['starSpirits'],
    'kirby-64': [
        'percent',
        'shards',
        'shards_pop-star',
        'shards_rock-star',
        'shards_aqua-star',
        'shards_neo-star',
        'shards_shiver-star',
        'shards_ripple-star',
    ],
    'mario-party-3': ['storyStages'],
    'f-zero-x': ['records_set'],
    'yoshis-story': ['fruit', 'melons', 'specialHearts'],
    'super-mario-64': ['stars'],
    'diddy-kong-racing': ['balloons', 'worldBalloons', 'ttAmulet', 'wizpigAmulet'],
    'banjo-kazooie': [
        'jiggies',
        'notes',
        'honeycombs',
        'mumboTokensFound',
        'noteDoorsOpen',
        'puzzlesDone',
        'worldsOpen',
        'puzzle_mm',
        'puzzle_ttc',
        'puzzle_cc',
        'puzzle_bgs',
        'puzzle_fp',
        'puzzle_gv',
        'puzzle_mmm',
        'puzzle_rbb',
        'puzzle_ccw',
        'puzzle_dog',
        'puzzle_double-health',
        'levelNotes',
        'jinjos',
        'jinjo_blue',
        'jinjo_green',
        'jinjo_orange',
        'jinjo_pink',
        'jinjo_yellow',
    ],
    'conkers-bad-fur-day': ['chaptersReached', 'scenesReached'],
    'donkey-kong-64': [
        'keys',
        'crowns',
        'medals',
        'fairies',
        'blueprints',
        ...DK64_LEVELS.flatMap(l => [`gb-${l}`, ...DK64_KONGS.map(k => `gb-${l}-${k}`)]),
    ],
    'bomberman-hero': ['stagesCleared', 'clearPoints'],
    'doom-64': ['kills', 'items', 'secrets'],
    'space-station-silicon-valley': ['levelsOpen', 'levelsDone', 'cellsSaved', 'powerCells'],
};

/* the counter a progressCountProblems message names; a message worded otherwise fails naming it */
function openCounterId(message: string): string {
    const id = /^counter "([^"]+)"/.exec(message)?.[1];
    if (id === undefined) throw new Error(`progressCountProblems message not understood: ${message}`);
    return id;
}

/* The plugin as the core runs it: built, checked and loaded in the core's own sandbox. */
it('builds, passes the core checks, and reads a race in the sandbox', async () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'n64-'));
    await buildPlugin({
        srcDir: path.resolve(__dirname),
        outDir: out,
        testedWith: ['test'],
    });
    const read = readPluginManifest(out);
    if ('problem' in read) throw new Error(read.problem);
    const plugin = inspectPlugin(await loadQuickJs(), out, read.manifest, {
        coreVersion: 'test',
        log: () => {},
        now: stillClock,
    });
    if (typeof plugin === 'string') throw new Error(plugin);
    expect(plugin.warnings).toEqual([]);
    /* every game ships its registry entry (plugin/registry, written by tools/registry-specs.ts) */
    expect(plugin.registryGames).toEqual(read.manifest.games.map(g => g.id).sort());
    const c = console64('NKTE.0');
    const F = MK64_FIELDS;
    c.write(F.gameState.guest, 4, 4);
    c.write(F.raceState.guest, 4, 3);
    c.write(F.course.guest, 2, 8);
    c.write(F.rank.guest, 2, 2);
    c.write(F.laps.guest, 4, 1);
    const mk64 = plugin.live.sources.find(s => s.gameId === 'mario-kart-64');
    const state = mk64?.createSession(c.memory)?.poll();
    expect(state).toMatchObject({
        phase: 'in_stage',
        locationId: 'luigi-raceway',
        counters: { place: 3, lap: 2 },
    });
    /* Super Mario 64 reads its whole object pool (140 KiB) in one read: decoded in the sandbox */
    const sm = console64('NSME.0');
    const behaviourBase = 0x390000;
    const goomba = SM64_S.gObjectPool + 5 * SM64_SIZES['struct Object'];
    const mario = SM64_S.gObjectPool + 10 * SM64_SIZES['struct Object'];
    sm.write(SM64_S.gMarioObject, 4, mario);
    sm.write(mario + SM64_O['struct Object.activeFlags'], 2, SM64_C.ACTIVE_FLAG_ACTIVE);
    sm.write(mario + SM64_O['struct Object.behavior'], 4, 0x80000000 | (behaviourBase + (SM64_S.bhvMario & 0xffffff)));
    sm.write(SM64_S.sSegmentTable + BEHAVIOUR_SEGMENT * 4, 4, behaviourBase);
    sm.write(SM64_S.gCurrSaveFileNum, 2, 1);
    sm.write(SM64_S.gCurrLevelNum, 2, SM64_C.LEVEL_BOB);
    sm.write(SM64_S.gCurrCourseNum, 2, 1);
    sm.write(SM64_S.gCurrAreaIndex, 2, 1);
    sm.write(goomba + SM64_O['struct Object.activeFlags'], 2, SM64_C.ACTIVE_FLAG_ACTIVE);
    sm.write(goomba + SM64_O['struct Object.behavior'], 4, 0x80000000 | (behaviourBase + (SM64_S.bhvGoomba & 0xffffff)));
    sm.write(goomba + SM64_O['struct Object.header.gfx.areaIndex'], 1, 1);
    sm.writeFloat(goomba + SM64_O['struct Object.oPosX'], 1500);
    const sm64 = plugin.live.sources.find(s => s.gameId === 'super-mario-64');
    expect(sm64?.createSession(sm.memory)?.poll()).toMatchObject({ enemies: [{ id: 'obj-5', label: 'Goomba', x: 1500 }], npcs: [] });
    /* the pack contract: every condition, slot and counter names something the catalogue has */
    for (const pack of plugin.live.packs) expect(checkCatalogue(pack.catalogue)).toEqual([]);
    /* always-drawn text (a chip, a title) names nothing the pack gates with revealWhen: the core's
     * spoiler level would hold the gated thing back and the text would give it away */
    for (const pack of plugin.live.packs) expect(spoilerProblems(pack.catalogue)).toEqual([]);
    /*
     * Design rule 12 (ITEMS-42): a count toward a whole opens the checklist of what's left. These
     * open none yet: none of these packs has a checklist of what they count (each pack's README,
     * Limitations). Only shrinks.
     */
    const open = Object.fromEntries(
        plugin.live.packs
            .map(p => [p.id, progressCountProblems(p.catalogue).map(openCounterId)] as const)
            .filter(([, ids]) => ids.length > 0),
    );
    expect(open).toEqual(OPEN_PROGRESS_COUNTS);
    /* a README's puzzle_panel map and the pack's missing map panel say the same thing */
    const readmeMaps = new Map(
        fs
            .readdirSync(__dirname)
            .map(dir => path.join(__dirname, dir, 'README.md'))
            .filter(file => fs.existsSync(file))
            .map(file => fs.readFileSync(file, 'utf8'))
            .map(text => [/^gameId: (.+)$/m.exec(text)?.[1], /^map:\n {2}status: (\w+)$/m.exec(text)?.[1]]),
    );
    const noMapPanel = plugin.live.packs.filter(p => p.panels?.map === false).map(p => p.id);
    const puzzles = plugin.live.packs.filter(p => readmeMaps.get(p.id) === 'puzzle_panel').map(p => p.id);
    expect(noMapPanel).toEqual(puzzles);
    expect(noMapPanel).toEqual(['dr-mario-64', 'pokemon-puzzle-league', 'pokemon-stadium']);
}, BUILD_AND_SANDBOX_TIMEOUT_MS);
