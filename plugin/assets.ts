import type { PluginAssetsModule } from '@gameslate/sdk/plugin';
import { bkExtractor } from './banjo-kazooie/assets.js';
import { bhExtractor } from './body-harvest/assets.js';
import { bmhExtractor } from './bomberman-hero/assets.js';
import { cvlodExtractor } from './castlevania-legacy-of-darkness/assets.js';
import { conkerExtractor } from './conkers-bad-fur-day/assets.js';
import { dkrExtractor } from './diddy-kong-racing/assets.js';
import { dk64Extractor } from './donkey-kong-64/assets.js';
import { d64Extractor } from './doom-64/assets.js';
import { fzxExtractor } from './f-zero-x/assets.js';
import { geExtractor } from './goldeneye-007/assets.js';
import { hm64Extractor } from './harvest-moon-64/assets.js';
import { k64Extractor } from './kirby-64/assets.js';
import { mgExtractor } from './mario-golf/assets.js';
import { mk64Extractor } from './mario-kart-64/assets.js';
import { mp1Extractor } from './mario-party/assets.js';
import { mp3Extractor } from './mario-party-3/assets.js';
import { pm64Extractor } from './paper-mario-64/assets.js';
import { q64Extractor } from './quest-64/assets.js';
import { ssbExtractor } from './smash-bros-64/assets.js';
import { ssvExtractor } from './space-station-silicon-valley/assets.js';
import { sf64Extractor } from './star-fox-64/assets.js';
import { sm64Extractor } from './super-mario-64/assets.js';
import { wr64Extractor } from './wave-race-64/assets.js';
import { ysExtractor } from './yoshis-story/assets.js';

/* What the cog's extraction jobs build from the player's ROMs, in the core's sandbox. */
const assets: PluginAssetsModule = {
    id: 'n64',
    extractors: new Map([
        ['banjo-kazooie', bkExtractor],
        ['body-harvest', bhExtractor],
        ['bomberman-hero', bmhExtractor],
        ['castlevania-legacy-of-darkness', cvlodExtractor],
        ['conkers-bad-fur-day', conkerExtractor],
        ['diddy-kong-racing', dkrExtractor],
        ['donkey-kong-64', dk64Extractor],
        ['doom-64', d64Extractor],
        ['f-zero-x', fzxExtractor],
        ['goldeneye-007', geExtractor],
        ['harvest-moon-64', hm64Extractor],
        ['kirby-64', k64Extractor],
        ['mario-golf', mgExtractor],
        ['mario-kart-64', mk64Extractor],
        ['mario-party', mp1Extractor],
        ['mario-party-3', mp3Extractor],
        ['paper-mario-64', pm64Extractor],
        ['quest-64', q64Extractor],
        ['smash-bros-64', ssbExtractor],
        ['space-station-silicon-valley', ssvExtractor],
        ['star-fox-64', sf64Extractor],
        ['super-mario-64', sm64Extractor],
        ['wave-race-64', wr64Extractor],
        ['yoshis-story', ysExtractor],
    ]),
};
export default assets;
