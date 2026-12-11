import { AssetOutputSchema, type AssetOutput } from '@gameslate/sdk';

/*
 * For tests: whether an extractor's output is one the core takes. AssetOutputSchema is the wire
 * form, where the sandbox has swapped an image's bytes for a binary reference, so an image straight
 * from buildAsset (raw RGBA) never passes it; its own rule holds it instead.
 */
export const validOutput = (o: AssetOutput): boolean =>
    o.kind === 'image' ? o.pixels.length === o.width * o.height * 4 : AssetOutputSchema.safeParse(o).success;
