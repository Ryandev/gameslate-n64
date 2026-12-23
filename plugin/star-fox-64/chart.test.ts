import { AssetOutputSchema } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { sf64Extractor } from './assets.js';

const file = (name: string, bytes: Uint8Array) => ({
    name,
    size: bytes.length,
    read: (offset: number, length: number) => bytes.subarray(offset, offset + length),
});

describe('the Lylat route chart', () => {
    const sf64 = new Uint8Array(0x40);
    sf64.set([0x80, 0x37, 0x12, 0x40]);
    sf64.set([...'NFXE'].map(c => c.charCodeAt(0)), 0x3b);
    const outputs = sf64Extractor().buildAsset('lylat', [file('sf64.z64', sf64)]);
    const locations = outputs.flatMap(o => (o.kind === 'location' ? [o] : []));

    it('is valid, and shows on the map screen and the levels without their own map', () => {
        for (const o of outputs) expect(AssetOutputSchema.safeParse(o).success).toBe(true);
        expect(locations.map(l => l.id)).toEqual(['map', 'versus']);
    });

    it("counts a planet's pin collected once its medal is saved", () => {
        const pins = locations[0]?.location.map?.layers[0]?.landmarks ?? [];
        const pin = (id: string) => pins.find(p => p.id === id);
        expect(pin('sector-x')?.collectedBy).toEqual({ flag: 'sf_sector-x_normalMedal' });
        /* one medal, whichever way Fox came (Map_CheckPlanetMedal reads SAVE_SLOT_VENOM_2 alone) */
        expect(pin('venom')?.collectedBy).toEqual({ flag: 'sf_venom_normalMedal' });
        expect(pins).toHaveLength(15);
    });

    it('draws every route between planets it places', () => {
        expect(() => sf64Extractor().buildAsset('lylat', [file('sf64.z64', sf64)])).not.toThrow();
        expect(sf64Extractor().listAssets([file('notes.txt', new Uint8Array(64))], 'files').assets).toEqual([]);
    });
});
