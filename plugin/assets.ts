import type { PluginAssetsModule } from '@gameslate/sdk/plugin';
import { fzxExtractor } from './f-zero-x/assets.js';
import { geExtractor } from './goldeneye-007/assets.js';
import { hm64Extractor } from './harvest-moon-64/assets.js';
import { mk64Extractor } from './mario-kart-64/assets.js';
import { pm64Extractor } from './paper-mario-64/assets.js';
import { q64Extractor } from './quest-64/assets.js';
import { sf64Extractor } from './star-fox-64/assets.js';
import { wr64Extractor } from './wave-race-64/assets.js';

/* What the cog's extraction jobs build from the player's ROMs, in the core's sandbox. */
const assets: PluginAssetsModule = {
    id: 'n64',
    extractors: new Map([
        ['f-zero-x', fzxExtractor],
        ['goldeneye-007', geExtractor],
        ['harvest-moon-64', hm64Extractor],
        ['mario-kart-64', mk64Extractor],
        ['paper-mario-64', pm64Extractor],
        ['quest-64', q64Extractor],
        ['star-fox-64', sf64Extractor],
        ['wave-race-64', wr64Extractor],
    ]),
};
export default assets;
