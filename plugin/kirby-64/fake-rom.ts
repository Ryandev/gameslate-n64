import { OFFSETS as O, SYMBOLS as S } from './addresses.js';
import { OVL1_VRAM_TO_ROM, STAGE_TABLE_ROM } from './level.js';
import type { Rom } from '../rom.js';
import type { Vec3 } from '../topdown.js';

/*
 * Hand-made Kirby 64 ROMs for tests that run without the player's ROM. Only the instruction words
 * and table addresses are the US ROM's (where the code reads them); every save row, float and
 * position is made up, and differs from the game's.
 */

const ROM_BYTES = 0x242000;
const WAVES_TABLE = 0x23bf34;
const WAVES_ROW = 28;

export interface FakeWavesRow {
    save: number;
    along: number;
    above: number;
}

/** A ROM holding the given-shard code's immediates and the enemy-wave table with these rows. */
export function fakeGiverRom(rows: Readonly<Record<number, FakeWavesRow>>): Rom {
    const bytes = new Uint8Array(ROM_BYTES);
    const view = new DataView(bytes.buffer);
    view.setUint32(0x231af8, 0x3c098023);
    view.setUint32(0x231afc, 0x25299594);
    for (const [id, { save, along, above }] of Object.entries(rows)) {
        const row = WAVES_TABLE + Number(id) * WAVES_ROW;
        bytes[row + 0xc] = save;
        view.setFloat32(row + 0x10, along);
        view.setFloat32(row + 0x14, above);
    }
    view.setUint32(0x164e20, 0x24050002);
    view.setUint32(0x164e54, 0x24050005);
    view.setUint32(0x164e88, 0x24050008);
    view.setUint32(0x240eac, 0x24190013);
    view.setUint32(0x240ed8, 0x24050001);
    view.setUint32(0x240edc, 0x3c063e80); // 0.25 along
    view.setUint32(0x240de4, 0x3c01429a); // height 77
    view.setUint32(0x241400, 0x240b0028);
    view.setUint32(0x241b1c, 0x240e0035);
    return { buildId: 'NK4E.0', bytes, view };
}

export interface FakeEntity {
    bankId: number;
    entityId: number;
    action: number;
    save?: number;
    pos: Vec3;
}

/* where the one-room stage's pieces sit in the fake ROM */
const AREA_AT = 0x1000;
const NAME_AT = 0x1100;
const BANK7_AT = 0x2000;
const MISC_TABLE_AT = 0x3000;
const BLOCK_AT = 0x10000;
const BLOCK_BYTES = 0x400;
const COLLISION_REL = 0x10;
const NODE_HEADER_REL = 0x60;
const PATH_HEADER_REL = 0x70;
const KIRBY_NODE_REL = 0x80;
const FOOTER_REL = 0xb0;
const KNOTS_REL = 0xd0;
const ENTITIES_REL = 0x100;
const ENTITY_BYTES = 0x2c;
const toVram = (rom: number) => rom + OVL1_VRAM_TO_ROM;

/** Writes a stage of one room, with a path node from (0,0,0) to (400,0,0) and these entities. */
export function writeOneRoomStage(rom: Rom, world: number, level: number, entities: readonly FakeEntity[]): void {
    const { view, bytes } = rom;
    view.setUint32(STAGE_TABLE_ROM + (world * 12 + level) * 4, toVram(AREA_AT));
    view.setUint32(AREA_AT + O['struct StageArea.liGeoBlockA'], 1);
    view.setUint32(AREA_AT + O['struct StageArea.biAreaSetup'], 7 << 16);
    view.setUint32(AREA_AT + O['struct StageArea.areaName'], toVram(NAME_AT));
    bytes.set([...'FAKE'].map(c => c.charCodeAt(0)), NAME_AT);
    view.setUint32(S.gFileTable - OVL1_VRAM_TO_ROM + 7 * 4, toVram(BANK7_AT));
    view.setUint32(BANK7_AT + O['struct BankHeader.miscBlockTable'], toVram(MISC_TABLE_AT));
    view.setUint32(BANK7_AT + O['struct BankHeader.miscROMOffset'], BLOCK_AT);
    view.setUint32(MISC_TABLE_AT + 4, BLOCK_BYTES);

    const at = (rel: number) => BLOCK_AT + rel;
    view.setUint32(at(O['struct LevelHeader.collisionHeader']), COLLISION_REL);
    view.setUint32(at(O['struct LevelHeader.nodeHeader']), NODE_HEADER_REL);
    view.setUint32(at(O['struct LevelHeader.entityIDs']), ENTITIES_REL);
    view.setUint32(at(NODE_HEADER_REL + O['struct NodeHeader.pathNodeCount']), 1);
    view.setUint32(at(NODE_HEADER_REL + O['struct NodeHeader.pathHeader']), PATH_HEADER_REL);
    view.setUint32(at(PATH_HEADER_REL + O['struct PathNodeHeader.node']), KIRBY_NODE_REL);
    view.setUint32(at(PATH_HEADER_REL + O['struct PathNodeHeader.footer']), FOOTER_REL);
    view.setUint16(at(FOOTER_REL + O['struct PathNodeFooter.unk2']), 2);
    view.setUint32(at(FOOTER_REL + O['struct PathNodeFooter.Position_Matrix']), KNOTS_REL);
    view.setFloat32(at(KNOTS_REL + 12), 400);

    entities.forEach((e, i) => {
        const eo = at(ENTITIES_REL + i * ENTITY_BYTES);
        bytes[eo + O['struct Entity.bankID']] = e.bankId;
        bytes[eo + O['struct Entity.entityID']] = e.entityId;
        bytes[eo + O['struct Entity.action']] = e.action;
        view.setInt16(eo + O['struct Entity.saveToEeprom'], e.save ?? 0);
        e.pos.forEach((c, k) => view.setFloat32(eo + O['struct Entity.pos'] + k * 4, c));
    });
    view.setUint32(at(ENTITIES_REL + entities.length * ENTITY_BYTES), 0x99999999);
}
