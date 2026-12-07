import fs from 'node:fs';
import path from 'node:path';
import { worldToMapPoint, type AssetOutput, type GameState } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { readRom } from '../rom.js';
import { conkerExtractor } from './assets.js';
import { levelReader, type ConkerLevelData } from './level-reader.js';
import { LEVELS } from './levels.js';
import { levelSurfaces, type ConkerSurface } from './map.js';
import { readOf } from './model-bytes.js';
import { groupedDefaults } from './objects.js';
import { rdramMemory } from '../rdram-memory.js';
import { assetTree } from './rom-table.js';
import { conkerSource } from './source.js';

/*
 * The projection check on the game itself: the player's US ROM and a BizHawk run's snapshots, when
 * given: CONKER_ROM=<.z64>, CONKER_SNAPSHOTS=<a `gameslate drive attract` folder of <frame>/rdram.bin>.
 * Nothing from either is committed. The run: power-on with empty EEPROM, then the boot recipe
 * verify/conkers-bad-fur-day-new-game.steps (GAME 1, a new game) and no input after it, so the
 * game plays its opening on its own. Each snapshot is polled through the pack's own source (the
 * live reads, on the snapshot's RDRAM), and wherever it places Conker, the point lands inside the
 * drawing of the level it reports, over a drawn floor.
 */
const ROM_PATH = process.env.CONKER_ROM;
const SNAPSHOTS = process.env.CONKER_SNAPSHOTS;

/*
 * Frames of the 45000-frame run whose screen.png was read, with the level the screen shows and the
 * phase: the throne room's opening (Conker on the throne), outside the windmill in the rain (the
 * Nice/Nasty sign), the throne room again (the Panther King), the training area as Conker wakes,
 * then the training area in play, Conker standing by the fence, from frame 29700 to the
 * end. The opening's other scenes (the bar) play in the front end's level, which reads `menus` and
 * places no one.
 */
const SEEN: ReadonlyArray<[frame: string, level: string, phase: GameState['phase']]> = [
    ['007200', 'throne-room', 'cutscene'],
    ['009000', 'throne-room', 'cutscene'],
    ['011100', 'throne-room', 'cutscene'],
    ['021600', 'the-windmill', 'cutscene'],
    ['022200', 'the-windmill', 'cutscene'],
    ['024600', 'throne-room', 'cutscene'],
    ['026100', 'throne-room', 'cutscene'],
    ['028200', 'training', 'cutscene'],
    ['029700', 'training', 'in_stage'],
    ['033000', 'training', 'in_stage'],
    ['045000', 'training', 'in_stage'],
];
/* world units Conker may stand off a drawn floor: into it a little, or above it (a jump, a ledge) */
const INTO_GROUND = 2;
const ABOVE_GROUND = 60;
/* the first throne-room scene ends with the load to the front end at frame 12454 */
const THRONE_SCENE_END = '012454';

const romFile = (bytes: Uint8Array) => ({ name: 'conker', size: bytes.length, read: (offset: number, length: number) => bytes.subarray(offset, offset + length) });

/** How far a point is above each floor triangle under it. */
function groundDrops(floors: readonly ConkerSurface[], p: { x: number; y: number; z: number }): number[] {
    return floors.flatMap(({ corners: [a, b, c] }) => {
        const d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
        if (d === 0) return [];
        const u = ((p.x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (p.z - a[2])) / d;
        const v = ((b[0] - a[0]) * (p.z - a[2]) - (p.x - a[0]) * (b[2] - a[2])) / d;
        if (u < 0 || v < 0 || u + v > 1) return [];
        return [p.y - (a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]))];
    });
}

function locationMap(outputs: readonly AssetOutput[]) {
    const location = outputs.find(o => o.kind === 'location');
    if (location?.kind !== 'location' || !location.location.map) throw new Error('no location map');
    return location.location.map;
}

describe.runIf(ROM_PATH && SNAPSHOTS)("a BizHawk run's snapshots on the ROM-built maps", () => {
    let rom = new Uint8Array();
    let read: (id: number) => ConkerLevelData = () => {
        throw new Error('not read');
    };
    beforeAll(() => {
        rom = readRom(romFile(new Uint8Array(fs.readFileSync(ROM_PATH ?? '')))).bytes;
        read = levelReader(assetTree(readOf(rom)), groupedDefaults(readOf(rom)));
    }, 120_000);

    it('places Conker inside the drawing of the level it reports, standing on a drawn floor but where a cutscene seats him on the throne', () => {
        const dir = SNAPSHOTS ?? '';
        const extractor = conkerExtractor();
        const built = new Map<string, { map: ReturnType<typeof locationMap>; floors: ConkerSurface[] }>();
        const mapOf = (slug: string) => {
            const known = built.get(slug);
            if (known) return known;
            const level = LEVELS.find(l => l.slug === slug);
            if (!level) throw new Error(`${slug}: not a level`);
            const lvl = read(level.id);
            const entry = {
                map: locationMap(extractor.buildAsset(slug, [romFile(rom)])),
                floors: levelSurfaces(lvl.triangles, lvl.water, lvl.objects).filter(s => s.kind === 'floor' || s.kind === 'hazard' || s.kind === 'water'),
            };
            built.set(slug, entry);
            return entry;
        };
        const placed: Array<[string, string, GameState['phase']]> = [];
        const offFloor: string[] = [];
        for (const frame of fs.readdirSync(dir).filter(f => fs.existsSync(path.join(dir, f, 'rdram.bin'))).sort()) {
            const state = conkerSource.createSession(rdramMemory(new Uint8Array(fs.readFileSync(path.join(dir, frame, 'rdram.bin'))), 'NFUE.0'))?.poll();
            if (!state?.position) continue;
            const { map, floors } = mapOf(state.locationId);
            const layer = map.layers[0];
            if (!layer) throw new Error(`${state.locationId}: no layer`);
            const p = worldToMapPoint(layer, state.position);
            const where = `${frame} ${state.locationId} at ${p.u.toFixed(1)}, ${p.v.toFixed(1)} in ${map.viewBox.join('x')}`;
            expect(p.u > 0 && p.u < map.viewBox[0] && p.v > 0 && p.v < map.viewBox[1], where).toBe(true);
            placed.push([frame, state.locationId, state.phase]);
            if (!groundDrops(floors, state.position).some(dy => dy >= -INTO_GROUND && dy <= ABOVE_GROUND)) offFloor.push(`${frame} ${state.locationId} ${state.phase}`);
        }
        for (const seen of SEEN) expect(placed, `${seen[0]}: the screen's level`).toContainEqual(seen);
        /* the run reached play (each frame's floor is checked by `offFloor` below) */
        expect(placed.filter(([, , phase]) => phase === 'in_stage').length).toBeGreaterThan(0);
        /*
         * The opening's first scene seats Conker on the throne (screens 7200-11100), at the hall's
         * far end, where the drawing has no floor: the dais isn't in the collision the map draws.
         * Every other placed frame, cutscene or play, stands on one.
         */
        const throne = placed.filter(([frame, level]) => level === 'throne-room' && frame < THRONE_SCENE_END).map(([frame, level, phase]) => `${frame} ${level} ${phase}`);
        expect(throne.length).toBeGreaterThan(0);
        expect(offFloor).toEqual(throne);
    }, 120_000);
});
