import { describe, expect, it } from 'vitest';
import { CONSTANTS as C } from './addresses.js';
import { placeByMapId } from './maps.js';
import { BK_WARPS, getWarp, warpLabel } from './warps.js';

describe('where warps lead (sWarpFunctions)', () => {
    it('has an entry for each of the 311 functions in the table', () => {
        expect(BK_WARPS).toHaveLength(311);
    });

    /* one row per kind of entry, and each kind of condition */
    it.each([
        [0x05, 'To Inside Jinxy'],
        [0x16, "To Mumbo's Skull"],
        [0x17, "To Mumbo's Mountain"],
        [0x2f, "To Clanker's Cavern"],
        [0x46, "To Tiptup's choir, once Tanktup's puzzle is solved"],
        [0x47, "To Nipper's Shell, once Nipper is beaten"],
        [0x5d, "To Sandybutt's Maze, once Sandybutt's pyramid has risen"],
        [0x66, "To Mr. Vile's lair, as the crocodile"],
        [0x6c, 'To Treasure Trove Cove (cliffside stairs)'],
        [0x70, 'To Treasure Trove Cove (foot of the lighthouse)'],
        [0x7f, 'To Water Drain Barrel, as the pumpkin'],
        [0x10d, 'To Spring Zubba Hive, as the bee'],
        [0x74, 'To Battlements (Gruntilda), or Cutscene: End All 100 once Gruntilda is beaten with all 100 jiggies'],
        [0x12d, "To Mumbo's Mountain Lobby, or Cutscene: Entering Machine Room the first time"],
        [0x00, null],
        [0x01, null],
        [0x02, null],
        [0x1d, null],
        [0x48, null],
    ])('labels warp %i as %s', (index, label) => {
        expect(warpLabel(index)).toBe(label);
    });

    it('sends each warp to the map and exit its function names', () => {
        expect(getWarp(0x16)).toEqual({ kind: 'warp', to: { map: C.MAP_E_MM_MUMBOS_SKULL, exit: C.WARP_MM_MUMBOS_HUT_1_ENTRANCE } });
        expect(getWarp(0x80)).toEqual({ kind: 'warp', to: { map: C.MAP_2F_MMM_WATERDRAIN_BARREL, exit: C.WARP_MMM_DRAINPIPE_2_BOTTOM_EXIT }, needs: 'as the pumpkin' });
        expect(getWarp(0x12d)).toMatchObject({ usually: { map: C.MAP_69_GL_MM_LOBBY, exit: C.WARP_GL_MM_LOBBY_12_ENTRANCE }, instead: { map: C.MAP_82_CS_ENTERING_GL_MACHINE_ROOM, exit: 4 } });
    });

    it('refuses an index past the table, and a warp to a cut map', () => {
        expect(() => getWarp(311)).toThrow(/warp 311 is past sWarpFunctions' 311 entries/);
        expect(() => getWarp(-1)).toThrow(/past sWarpFunctions/);
        expect(() => warpLabel(0x8000)).toThrow(/past sWarpFunctions/);
        const cut = BK_WARPS.flatMap((w, i) => (w.kind === 'cut' ? [i] : []));
        expect(cut).toHaveLength(27);
        for (const i of cut) expect(() => warpLabel(i)).toThrow(/goes to a cut test map/);
    });

    it('sends every warp to a place the pack knows', () => {
        for (const [i, w] of BK_WARPS.entries()) {
            const to = w.kind === 'warp' ? [w.to] : w.kind === 'either' ? [w.usually, w.instead] : [];
            for (const t of to) expect([i, placeByMapId(t.map) !== undefined]).toEqual([i, true]);
        }
    });
});
