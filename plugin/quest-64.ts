import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { OFFSETS as O, SIZES, SYMBOLS as S } from './q64-addresses.js';
import { Q64_MAPS } from './q64-maps.js';

/*
 * Quest 64, US (ROM header NETE, version 0). The Rainchus/Quest64-Decomp decompilation builds this
 * ROM (sha1 91b96e93…); addresses, offsets and the player struct's size (0x4C) come from
 * tools/q64-addresses.json through `gameslate-plugin addresses`, map names from
 * tools/gen-q64-maps.mjs. Checked live on 2026-11-30 against the status screen (README).
 */

export const GAME_ID = 'quest-64';

/** gGameMode (src/1850.c: MODE_GAMEPLAY 1 … MODE_CREDITS 5; defined there, not in a header) */
export const MODE = { GAMEPLAY: 1, PAUSED: 2, TITLE: 3, SPLASH: 4, CREDITS: 5 } as const;
/** gGameState bit set while a message box is up, a conversation or an item found (src/1850.c;
 * live: set while the Abbott speaks) */
const STATE_MESSAGE = 2;
const ELEMENT_COUNT = 4;
/* Vec3f: three f32 */
const VEC3_BYTES = 12;

/** What one poll reads. */
export interface Q64Raw {
    mode: number;
    state: number;
    map: number;
    submap: number;
    day: number;
    hp: number;
    maxHp: number;
    mp: number;
    maxMp: number;
    agility: number;
    defense: number;
    exp: number;
    /** levels of the four elements; which byte is which element isn't settled yet (README) */
    elements: number[];
    /** gPlayerData1.posrot.pos */
    pos: [number, number, number];
}

function phaseOf(mode: number): GameState['phase'] {
    if (mode === MODE.GAMEPLAY) return 'in_stage';
    if (mode === MODE.PAUSED) return 'paused';
    /* the splash runs the story intro, and the title returns to it when left alone (src/1850.c) */
    if (mode === MODE.TITLE || mode === MODE.SPLASH) return 'title';
    if (mode === MODE.CREDITS) return 'cutscene';
    return 'loading';
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function q64State(raw: Q64Raw, asOf: number): GameState {
    const phase = phaseOf(raw.mode);
    const inGame = phase === 'in_stage' || phase === 'paused';
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId: inGame ? (Q64_MAPS.get(raw.map)?.[0] ?? `map-${raw.map}`) : 'menus',
        /* the submap is the room; GameState keeps a room only inside position */
        position: inGame ? { x: raw.pos[0], y: raw.pos[1], z: raw.pos[2], headingDeg: 0, roomId: raw.submap } : null,
        inventory: [],
        objectives: {},
        flags: inGame ? { messageBox: (raw.state & STATE_MESSAGE) !== 0 } : {},
        counters: inGame
            ? {
                  hp: raw.hp,
                  maxHp: raw.maxHp,
                  mp: raw.mp,
                  maxMp: raw.maxMp,
                  agility: raw.agility,
                  defense: raw.defense,
                  exp: raw.exp,
                  spirits: raw.elements.reduce((sum, n) => sum + n, 0),
                  day: raw.day,
              }
            : {},
    };
}

const at = (address: number) => BigInt(address);
const P = 'PlayerMainData';

function readRaw(memory: GameMemory): Q64Raw | null {
    const mode = memory.read(at(S.gGameMode), 2);
    const state = memory.read(at(S.gGameState), 4);
    const map = memory.read(at(S.gCurrentMap), 4);
    const submap = memory.read(at(S.gCurrentSubmap), 4);
    const day = memory.read(at(S.gCurrentDay), 2);
    const p = memory.read(at(S.gPlayerMainData), SIZES.PlayerMainData);
    const pos = memory.read(at(S.gPlayerData1 + O['PlayerPosData.posrot']), VEC3_BYTES);
    /* a half-read state is no state */
    if (!mode || !state || !map || !submap || !day || !p || !pos) return null;
    return {
        mode: mode.readUInt16BE(0),
        state: state.readInt32BE(0),
        map: map.readUInt32BE(0),
        submap: submap.readInt32BE(0),
        day: day.readUInt16BE(0),
        hp: p.readUInt16BE(O[`${P}.currHP`]),
        maxHp: p.readUInt16BE(O[`${P}.maxHP`]),
        mp: p.readUInt16BE(O[`${P}.currMP`]),
        maxMp: p.readUInt16BE(O[`${P}.maxMP`]),
        agility: p.readUInt16BE(O[`${P}.agi`]),
        defense: p.readUInt16BE(O[`${P}.def`]),
        exp: p.readInt32BE(O[`${P}.exp`]),
        elements: Array.from({ length: ELEMENT_COUNT }, (_, i) => p.readUInt8(O[`${P}.elements`] + i)),
        pos: [pos.readFloatBE(0), pos.readFloatBE(4), pos.readFloatBE(8)],
    };
}

export const q64Source: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NETE.0', { region: 'quest64-us (decomp, matching sha1)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? q64State(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};
