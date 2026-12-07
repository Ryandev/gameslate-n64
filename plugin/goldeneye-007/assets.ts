import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { STAGES } from './data.js';
import { stageToLocation } from './map.js';
import { geText } from './lang.js';
import { objectiveMeta } from './objectives.js';
import { readStageSetup } from './setup.js';
import { geFiles, readGeData, readStageTiles, type GeData } from './stan.js';
import { peekBuildId, readRom, type Rom } from '../rom.js';

/*
 * GoldenEye 007's stage maps, built from the player's US ROM on their PC: one location per solo
 * mission, a floorplan per floor. Only the US ROM: the tables' addresses are the decomp's, which
 * builds that one.
 */

export const GE_US = 'NGEE.0';
/* GoldenEye's game code in any region (NGEE US, NGEP Europe, NGEJ Japan) */
const GE_CODE = /^NGE.\./;

interface Loaded {
    file: InputFile;
    rom: Rom;
    data: GeData;
    files: ReturnType<typeof geFiles>;
    text: (id: number) => string;
}

/** One extractor per run: it keeps the ROM and its tables between stages. */
export function geExtractor(): AssetExtractor {
    let cached: Loaded | null = null;
    const load = (inputs: readonly InputFile[]): Loaded => {
        const file = inputs.find(f => peekBuildId(f) === GE_US);
        if (!file) throw new Error('no GoldenEye 007 (US) ROM in the chosen files');
        if (cached?.file !== file) {
            const rom = readRom(file);
            const data = readGeData(rom);
            const files = geFiles(data);
            cached = { file, rom, data, files, text: geText(rom, data, files) };
        }
        return cached;
    };
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === GE_US)) return { assets: STAGES.map(s => ({ id: s.id, label: `${s.name} map` })), notes: [] };
            const other = ids.find(f => f.id && GE_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is GoldenEye 007 ${other.id}; maps are built from the US ROM (NGEE.0) only.`
                        : 'No GoldenEye 007 ROM found: choose your US dump (.z64, .v64 or .n64).',
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            const stage = STAGES.find(s => s.id === id);
            if (!stage) throw new Error(`no stage ${id}`);
            const { rom, data, files, text } = load(inputs);
            const tiles = readStageTiles(rom, data, files, stage.level);
            const setup = readStageSetup(rom, data, files, stage.level, tiles);
            const objectives = setup.objectives.map(o => objectiveMeta(stage.level, o, text(o.text)));
            const { drawings, location } = stageToLocation({ id, name: stage.name, act: stage.part, objectives }, tiles, setup.pins);
            return [
                ...drawings.map(({ id: drawingId, drawing }): AssetOutput => ({ kind: 'floorplan', id: drawingId, drawing })),
                { kind: 'location', id, location },
            ];
        },
    };
}
