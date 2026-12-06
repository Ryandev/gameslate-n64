import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { peekBuildId, readRom, romOrder, toBigEndian } from '../rom.js';
import { hasLevelModels, levelReader, type ConkerLevelData } from './level-reader.js';
import { LEVELS, type ConkerLevel } from './levels.js';
import { levelToLocation } from './map.js';
import { groupedDefaults } from './objects.js';
import { assetTree, type RomRead } from './rom-table.js';

/*
 * Conker's Bad Fur Day's maps, built from the player's own ROM on their PC: one location per level
 * the source can place Conker in (the story's, the multiplayer and the test levels) that the ROM
 * has level models for. Only the US ROM: the layouts and the asset table's place are the
 * decomp's, which builds that one.
 */

export const CONKER_US = 'NFUE.0';
/* Conker's game code in any region (NFUE US, NFUP Europe) */
const CONKER_CODE = /^NFU.\./;
/* the levels the source reports by their own slug, so each needs its map */
const MAPPED_KINDS: ReadonlySet<ConkerLevel['kind']> = new Set(['play', 'multiplayer', 'test']);
const WORD = 4;

/* A dump's bytes in the console's order, read from the file a word-aligned window at a time. */
export function fileRead(file: InputFile): RomRead {
    const order = romOrder(file.read(0, WORD));
    if (!order) throw new Error(`${file.name} isn't an N64 ROM`);
    return (offset, length) => {
        const from = offset - (offset % WORD);
        const to = Math.ceil((offset + length) / WORD) * WORD;
        if (offset < 0 || to > file.size) throw new Error(`${file.name}: ${length} bytes at 0x${offset.toString(16)} run past its ${file.size}`);
        return toBigEndian(file.read(from, to - from), order).subarray(offset - from, offset - from + length);
    };
}

const bytesRead =
    (bytes: Uint8Array): RomRead =>
    (offset, length) => {
        if (offset < 0 || offset + length > bytes.length) throw new Error(`ROM: ${length} bytes at 0x${offset.toString(16)} run past its ${bytes.length}`);
        return bytes.subarray(offset, offset + length);
    };

/** The levels a ROM has a map for. */
export function mappedLevels(read: RomRead): ConkerLevel[] {
    const tree = assetTree(read);
    return LEVELS.filter(l => MAPPED_KINDS.has(l.kind) && hasLevelModels(tree, l.id));
}

/** The levels of a US ROM, objects included. */
const romLevels = (read: RomRead) => levelReader(assetTree(read), groupedDefaults(read));

/** One extractor per run: it keeps the ROM between levels. */
export function conkerExtractor(): AssetExtractor {
    let cached: { file: InputFile; level: (id: number) => ConkerLevelData } | null = null;
    const levelOf = (inputs: readonly InputFile[]) => {
        const file = inputs.find(f => peekBuildId(f) === CONKER_US);
        if (!file) throw new Error("no Conker's Bad Fur Day (US) ROM in the chosen files");
        if (cached?.file !== file) cached = { file, level: romLevels(bytesRead(readRom(file).bytes)) };
        return cached.level;
    };
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ file: f, id: peekBuildId(f) }));
            const us = ids.find(f => f.id === CONKER_US);
            if (us) return { assets: mappedLevels(fileRead(us.file)).map(l => ({ id: l.slug, label: `${l.name} map` })), notes: [] };
            const other = ids.find(f => f.id && CONKER_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.file.name} is Conker's Bad Fur Day ${other.id}; maps are built from the US ROM (NFUE.0) only.`
                        : "No Conker's Bad Fur Day ROM found: choose your US dump (.z64, .v64 or .n64).",
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            const level = LEVELS.find(l => l.slug === id && MAPPED_KINDS.has(l.kind));
            if (!level) throw new Error(`no Conker's Bad Fur Day place ${id}`);
            const { drawing, location } = levelToLocation({ id, name: level.name, level: level.id }, levelOf(inputs)(level.id));
            return [
                { kind: 'floorplan', id, drawing },
                { kind: 'location', id, location },
            ];
        },
    };
}
