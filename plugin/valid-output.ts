import { AssetOutputSchema, isValidAssetOutput, type AssetOutput } from '@gameslate/sdk';

/* a stand-in for the binary reference the sandbox puts where an image's bytes were */
const BINARY_REF = 0;

/*
 * For tests: whether an extractor's output is one the core takes. AssetOutputSchema is the wire
 * form, where the sandbox has swapped an image's bytes for a binary reference, so an image straight
 * from buildAsset (raw RGBA) never passes it; its own rule holds it instead. A
 * drawing's heights are bytes there too: the sdk's own check reads those.
 */
export const validOutput = (o: AssetOutput): boolean =>
    o.kind === 'image'
        ? o.pixels.length === o.width * o.height * 4 && AssetOutputSchema.safeParse({ ...o, pixels: BINARY_REF }).success
        : isValidAssetOutput(o);
