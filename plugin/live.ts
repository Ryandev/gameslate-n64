import type { PluginModule } from '@gameslate/sdk/plugin';
import { dm64Pack } from './dr-mario-64/pack.js';
import { dm64Source } from './dr-mario-64/source.js';
import { fzxSource } from './f-zero-x/source.js';
import { fzxPack } from './f-zero-x/pack.js';
import { gePack } from './goldeneye-007/pack.js';
import { geSource } from './goldeneye-007/source.js';
import { hm64Source } from './harvest-moon-64/source.js';
import { hm64Pack } from './harvest-moon-64/pack.js';
import { kirby64Source } from './kirby-64/source.js';
import { kirby64Pack } from './kirby-64/pack.js';
import { mk64Source } from './mario-kart-64/source.js';
import { mp3Source } from './mario-party-3/source.js';
import { mk64Pack } from './mario-kart-64/pack.js';
import { mp3Pack } from './mario-party-3/pack.js';
import { pm64Source } from './paper-mario-64/source.js';
import { pm64Pack } from './paper-mario-64/pack.js';
import { q64Pack } from './quest-64/pack.js';
import { q64Source } from './quest-64/source.js';
import { ssbSource } from './smash-bros-64/source.js';
import { ssbPack } from './smash-bros-64/pack.js';
import { sf64Pack } from './star-fox-64/pack.js';
import { sf64Rev1Source, sf64Source } from './star-fox-64/source.js';
import { sm64Pack } from './super-mario-64/pack.js';
import { sm64Source } from './super-mario-64/source.js';
import { dkrPack } from './diddy-kong-racing/pack.js';
import { dkrSource } from './diddy-kong-racing/source.js';
import { bkPack } from './banjo-kazooie/pack.js';
import { bkSource } from './banjo-kazooie/source.js';
import { mp1Pack } from './mario-party/pack.js';
import { mp1Source } from './mario-party/source.js';
import { conkerPack } from './conkers-bad-fur-day/pack.js';
import { conkerSource } from './conkers-bad-fur-day/source.js';
import { dk64Pack } from './donkey-kong-64/pack.js';
import { dk64Source } from './donkey-kong-64/source.js';
import { pplPack } from './pokemon-puzzle-league/pack.js';
import { pplSource } from './pokemon-puzzle-league/source.js';
import { cvlodPack } from './castlevania-legacy-of-darkness/pack.js';
import { cvlodSource } from './castlevania-legacy-of-darkness/source.js';
import { bhPack } from './bomberman-hero/pack.js';
import { bhSource } from './bomberman-hero/source.js';
import { d64Pack } from './doom-64/pack.js';
import { d64Source } from './doom-64/source.js';
import { ssvPack } from './space-station-silicon-valley/pack.js';
import { ssvSource } from './space-station-silicon-valley/source.js';
import { mgPack } from './mario-golf/pack.js';
import { mgSource } from './mario-golf/source.js';
import { mtPack } from './mario-tennis/pack.js';
import { mtSource } from './mario-tennis/source.js';
import { stadiumPack } from './pokemon-stadium/pack.js';
import { stadiumSource } from './pokemon-stadium/source.js';
import { bodyHarvestPack } from './body-harvest/pack.js';
import { bodyHarvestSource } from './body-harvest/source.js';
import { wr64Source } from './wave-race-64/source.js';
import { wr64Pack } from './wave-race-64/pack.js';
import { ysSource } from './yoshis-story/source.js';
import { ysPack } from './yoshis-story/pack.js';

/*
 * N64 games in an emulator. Each game's reads come from its decompilation, from
 * RetroAchievements code-note leads checked against one, or, for a game with no decomp, from
 * addresses found and checked across a TAS replay (README).
 */
const plugin: PluginModule = {
    id: 'n64',
    packs: [mk64Pack, sf64Pack, pm64Pack, dm64Pack, ssbPack, hm64Pack, kirby64Pack, q64Pack, mp3Pack, fzxPack, wr64Pack, gePack, ysPack, sm64Pack, dkrPack, bkPack, mp1Pack, conkerPack, dk64Pack, pplPack, cvlodPack, bhPack, d64Pack, ssvPack, mgPack, mtPack, stadiumPack, bodyHarvestPack],
    sources: [mk64Source, sf64Source, sf64Rev1Source, pm64Source, dm64Source, ssbSource, hm64Source, kirby64Source, q64Source, mp3Source, fzxSource, wr64Source, geSource, ysSource, sm64Source, dkrSource, bkSource, mp1Source, conkerSource, dk64Source, pplSource, cvlodSource, bhSource, d64Source, ssvSource, mgSource, mtSource, stadiumSource, bodyHarvestSource],
};
export default plugin;
