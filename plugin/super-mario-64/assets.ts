import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { peekBuildId, readRom, type Rom } from '../rom.js';
import { readCollision, staticFloorFinder } from './collision.js';
import { levelScripts, readLevel } from './level-script.js';
import { findMacroPresets, findSpecialPresets } from './special-presets.js';
import { MAPPED_LOCATIONS, SM64_LEVELS } from './levels.js';
import { placeToLocation, type Sm64AreaMap } from './map.js';
import { macroPlacements, solidObjects, solidObjectSurfaces, specialPlacements } from './objects.js';
import { areaPins } from './pins.js';
import { lookOf, objectsLook, staticObjects } from './display-lists.js';
import { actStarLabels, courseByNum } from './stars.js';
import { readActNames } from './act-names.js';
import { readStarHomes, type StarHomes } from './star-givers.js';
import { CONSTANTS as C } from './addresses.js';
import { roomOf } from './levels.js';
import { buildHudIcons } from './hud-icons.js';

/*
 * Super Mario 64's maps, built from the player's own ROM on their PC: per place (a course, a
 * castle level), a floorplan for each area of its levels and one location. Only the US ROM: the
 * level table and formats were checked against the decomp's build of that one. An area's drawing
 * is its static collision plus that of the solid objects it spawns (objects.ts), coloured by
 * what the game draws there, its static objects' models included (display-lists.ts), and its pins what the area places (pins.ts). The
 * act stars' names, read from the same ROM (act-names.ts), label their missions.
 */

export const SM64_US = 'NSME.0';
/* Super Mario 64's game code in any region (NSME US, NSMJ Japan, NSMP Europe) */
const SM64_CODE = /^NSM.\./;
const LEVEL_NUMS: ReadonlySet<number> = new Set(SM64_LEVELS.map(l => l.num));
/* the act stars' names, an asset of its own: a core before sdk 0.3.31 refuses a labels output,
 * and with it every other output of the same asset */
export const STAR_NAMES = 'star-names';
/* the HUD's star, coin and head as the app's icons (hud-icons.ts) */
export const HUD_ICON_ASSET = 'hud-icons';

/* a place is named after its first level: the course, or the castle level */
function placeNameOf(id: string): string {
    const level = SM64_LEVELS.find(l => l.location === id);
    if (!level) throw new Error(`no Super Mario 64 place ${id}`);
    return level.name;
}

/** One extractor per run: it keeps the ROM, its level table and its act names between assets. */
export function sm64Extractor(): AssetExtractor {
    let cached: {
        file: InputFile;
        rom: Rom;
        /* read when a place is first built: the star names need none */
        tables: { levels: ReturnType<typeof levelScripts>; presets: ReturnType<typeof findSpecialPresets>; macros: ReturnType<typeof findMacroPresets>; homes: StarHomes } | null;
        /* read when a main course or the star names are first built: the castle's places need none */
        actNames: string[][] | null;
    } | null = null;
    const romOf = (inputs: readonly InputFile[]) => {
        const file = inputs.find(f => peekBuildId(f) === SM64_US);
        if (!file) throw new Error('no Super Mario 64 (US) ROM in the chosen files');
        if (cached?.file !== file) cached = { file, rom: readRom(file), tables: null, actNames: null };
        return cached;
    };
    const tablesOf = (loaded: NonNullable<typeof cached>) => {
        if (!loaded.tables) {
            const presets = findSpecialPresets(loaded.rom);
            loaded.tables = { levels: levelScripts(loaded.rom, LEVEL_NUMS), presets, macros: findMacroPresets(loaded.rom, presets), homes: readStarHomes(loaded.rom) };
        }
        return loaded.tables;
    };
    const actNamesOf = (loaded: NonNullable<typeof cached>) => (loaded.actNames ??= readActNames(loaded.rom));
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === SM64_US)) {
                return { assets: [...MAPPED_LOCATIONS.map(id => ({ id, label: `${placeNameOf(id)} map` })), { id: STAR_NAMES, label: 'Star names' }, { id: HUD_ICON_ASSET, label: 'Icons (the HUD\'s star, coin and head)' }], notes: [] };
            }
            const other = ids.find(f => f.id && SM64_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is Super Mario 64 ${other.id}; maps are built from the US ROM (NSME.0) only.`
                        : 'No Super Mario 64 ROM found: choose your US dump (.z64, .v64 or .n64).',
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            if (id === HUD_ICON_ASSET) return buildHudIcons(romOf(inputs).rom);
            if (id === STAR_NAMES) return [{ kind: 'labels', id, missions: actStarLabels(actNamesOf(romOf(inputs))) }];
            const levels = SM64_LEVELS.filter(l => l.location === id);
            if (levels.length === 0) throw new Error(`no Super Mario 64 place ${id}`);
            const loaded = romOf(inputs);
            const { rom } = loaded;
            const { levels: scripts, presets, macros, homes } = tablesOf(loaded);
            const courseActNames = (course: number): readonly string[] => {
                if (course < C.COURSE_MIN || course > C.COURSE_STAGES_MAX) return [];
                const names = actNamesOf(loaded)[course - 1];
                if (!names) throw new Error(`no act names for course ${course}`);
                return names;
            };
            const areas: Sm64AreaMap[] = levels.flatMap(level => {
                const script = scripts.get(level.num);
                if (!script) throw new Error(`the ROM's level table has no level ${level.num} (${level.name})`);
                const data = readLevel(rom, script);
                if (data.areas.length === 0) throw new Error(`level ${level.num} (${level.name}) has no area with collision`);
                return data.areas.map((a): Sm64AreaMap => {
                    const { surfaces, regions, specials } = readCollision(a.collision, presets.types);
                    /* load_area's order: special objects, macro objects, then OBJECT commands' */
                    const placed = {
                        specials: specialPlacements(specials, presets),
                        macros: a.macroObjects ? macroPlacements(a.macroObjects, macros) : [],
                        objects: a.objects,
                    };
                    const placements = [...placed.specials, ...placed.macros, ...placed.objects];
                    const solids = solidObjects(placements, data.segments, staticFloorFinder(surfaces));
                    return {
                        level,
                        area: a.index,
                        surfaces: [...surfaces, ...solidObjectSurfaces(solids, data.segments)],
                        regions,
                        start: data.start?.area === a.index ? [data.start.x, data.start.y, data.start.z] : null,
                        pins: areaPins(placed, { course: courseByNum(level.course), room: roomOf(level.num, a.index), actNames: courseActNames(level.course), homes }),
                        look: [...lookOf(data.segments, a.geo).triangles, ...objectsLook([...staticObjects(placements), ...solids], data.models, data.segments).triangles],
                    };
                });
            });
            const { drawings, location } = placeToLocation({ id, name: placeNameOf(id) }, areas);
            return [
                ...drawings.map(({ id: drawingId, drawing }): AssetOutput => ({ kind: 'floorplan', id: drawingId, drawing })),
                { kind: 'location', id, location },
            ];
        },
    };
}
