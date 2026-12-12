import { fakeN64Memory } from '@gameslate/sdk/host';

/*
 * A blank 8 MB N64 RDRAM read at guest addresses (0x80…), and a big-endian writer: the sdk's fake,
 * whose address rules are the core's, so a null pointer reads null here as it does live (this
 * repo's own fake masked every address, and read RAM byte 0 for it).
 */
export function console64(buildId: string) {
    return fakeN64Memory({ buildId });
}
