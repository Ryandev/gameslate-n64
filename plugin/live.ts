import type { PluginModule } from '@gameslate/sdk/plugin';
import { dm64Pack } from './dm64-pack.js';
import { dm64Source } from './dr-mario-64.js';
import { fzxSource } from './f-zero-x.js';
import { fzxPack } from './fzx-pack.js';
import { gePack } from './ge-pack.js';
import { geSource } from './goldeneye-007.js';
import { hm64Source } from './harvest-moon-64.js';
import { hm64Pack } from './hm64-pack.js';
import { kirby64Source } from './kirby-64.js';
import { kirby64Pack } from './kirby64-pack.js';
import { mk64Source } from './mario-kart-64.js';
import { mp3Source } from './mario-party-3.js';
import { mk64Pack } from './mk64-pack.js';
import { mp3Pack } from './mp3-pack.js';
import { pm64Source } from './paper-mario-64.js';
import { pm64Pack } from './pm64-pack.js';
import { q64Pack } from './q64-pack.js';
import { q64Source } from './quest-64.js';
import { ssbSource } from './smash-bros-64.js';
import { ssbPack } from './ssb64-pack.js';
import { sf64Pack } from './sf64-pack.js';
import { sf64Source } from './star-fox-64.js';
import { wr64Source } from './wave-race-64.js';
import { wr64Pack } from './wr64-pack.js';
import { ysSource } from './yoshis-story.js';
import { ysPack } from './ys-pack.js';

/*
 * N64 games in an emulator. Each game's reads come from its decompilation, or from
 * RetroAchievements code-note leads checked against one, and are verified live (README).
 */
const plugin: PluginModule = {
    id: 'n64',
    packs: [mk64Pack, sf64Pack, pm64Pack, dm64Pack, ssbPack, hm64Pack, kirby64Pack, q64Pack, mp3Pack, fzxPack, wr64Pack, gePack, ysPack],
    sources: [mk64Source, sf64Source, pm64Source, dm64Source, ssbSource, hm64Source, kirby64Source, q64Source, mp3Source, fzxSource, wr64Source, geSource, ysSource],
};
export default plugin;
