import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { peekBuildId, readRom, type Rom } from '../rom.js';
import { CHART_ID, chartLocations } from './chart.js';
import { buildHudIcons } from './hud-icons.js';
import { SAVE_SLOTS } from './data.js';
import { allRangeWorld, hasDmaTable, LEVEL_MAPS, onRailsWorld, readList, type LevelMapFacts, type ListFacts, type ObjectInit } from './level.js';
import { kindOf, levelToLocation, type ModeLayout } from './map.js';

/*
 * Star Fox 64's maps, built from the player's US 1.0 or 1.1 ROM on their PC: the Lylat route chart on
 * the map screen, and each level's layout (sf64-level, sf64-map) for the levels.
 */

const isUsRom = (f: InputFile) => hasDmaTable(peekBuildId(f));
/* the HUD's own pictures as the app's icons (hud-icons.ts) */
export const HUD_ICON_ASSET = 'hud-icons';

/* level names the save slots don't give */
const LEVEL_NAMES: Readonly<Record<string, string>> = {
    'venom-1': 'Venom',
    'venom-andross': 'Venom: Andross',
    'venom-2': 'Venom (from Area 6)',
    training: 'Training',
};
const nameOf = (id: string) => LEVEL_NAMES[id] ?? SAVE_SLOTS.find(s => s.id === id)?.name ?? id;

/** Each mode the level flies in, its objects (read by `read`) placed as the game places them. */
export function levelLayouts(facts: LevelMapFacts, read: (list: ListFacts) => ObjectInit[]): ModeLayout[] {
    const drawn = (list: ModeLayout['placed']) => list.filter(o => kindOf(o.init.id) !== 'other');
    const layouts: ModeLayout[] = [];
    if (facts.onRails)
        layouts.push({ mode: 0, placed: drawn(read(facts.onRails).map(init => ({ init, world: onRailsWorld(init) }))) });
    if (facts.warpZone)
        layouts.push({ mode: 2, placed: drawn(read(facts.warpZone).map(init => ({ init, world: onRailsWorld(init) }))) });
    const all = facts.allRange;
    if (all) {
        const inits = all.list ? read(all.list) : [];
        layouts.push({ mode: 1, bound: all.bound, placed: drawn(inits.map(init => ({ init, world: allRangeWorld(init, all) }))) });
    }
    return layouts;
}

function chartOutputs(): AssetOutput[] {
    const { drawing, locations } = chartLocations();
    return [
        { kind: 'floorplan', id: CHART_ID, drawing },
        ...locations.map(([locationId, location]): AssetOutput => ({ kind: 'location', id: locationId, location })),
    ];
}

/** One extractor per run: it keeps the ROM it read between levels. */
export function sf64Extractor(): AssetExtractor {
    let cached: { file: InputFile; rom: Rom } | null = null;
    const romOf = (inputs: readonly InputFile[]): Rom => {
        const file = inputs.find(isUsRom);
        if (!file) throw new Error('no Star Fox 64 (US 1.0 or 1.1) ROM');
        if (cached?.file !== file) cached = { file, rom: readRom(file) };
        return cached.rom;
    };
    return {
        listAssets(inputs): AssetList {
            return inputs.some(isUsRom)
                ? {
                      assets: [
                          { id: CHART_ID, label: 'Lylat route chart' },
                          ...Object.keys(LEVEL_MAPS).map(id => ({ id, label: `${nameOf(id)} map` })),
                          { id: HUD_ICON_ASSET, label: 'Icons (bomb, gold ring, Arwing and the team)' },
                      ],
                      notes: [],
                  }
                : { assets: [], notes: ['No Star Fox 64 (US 1.0 or 1.1) ROM found: choose your dump (.z64, .v64 or .n64).'] };
        },
        buildAsset(id, inputs): AssetOutput[] {
            const rom = romOf(inputs);
            if (id === CHART_ID) return chartOutputs();
            if (id === HUD_ICON_ASSET) return buildHudIcons(rom);
            const facts = LEVEL_MAPS[id];
            if (!facts) throw new Error(`no asset ${id}`);
            const { drawings, location } = levelToLocation({ id, name: nameOf(id) }, levelLayouts(facts, list => readList(rom, list)));
            return [
                ...drawings.map(({ id: drawingId, drawing }): AssetOutput => ({ kind: 'floorplan', id: drawingId, drawing })),
                { kind: 'location', id, location },
            ];
        },
    };
}
