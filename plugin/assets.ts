import type { PluginAssetsModule } from '@gameslate/sdk/plugin';
import { fzxExtractor } from './fzx-assets.js';
import { geExtractor } from './ge-assets.js';
import { mk64Extractor } from './mk64-assets.js';
import { sf64Extractor } from './sf64-assets.js';
import { wr64Extractor } from './wr64-assets.js';

/* What the cog's extraction jobs build from the player's ROMs, in the core's sandbox. */
const assets: PluginAssetsModule = {
    id: 'n64',
    extractors: new Map([
        ['f-zero-x', fzxExtractor],
        ['goldeneye-007', geExtractor],
        ['mario-kart-64', mk64Extractor],
        ['star-fox-64', sf64Extractor],
        ['wave-race-64', wr64Extractor],
    ]),
};
export default assets;
