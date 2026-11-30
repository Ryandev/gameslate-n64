import type { PluginModule } from '@gameslate/sdk/plugin';
import { mk64Source } from './mario-kart-64.js';
import { mk64Pack } from './mk64-pack.js';
import { sf64Pack, sf64Source } from './star-fox-64.js';

/*
 * N64 games in an emulator, first pass: each game's reads come from RetroAchievements code-note
 * leads, translated to the console's addresses, and stay unverified until the
 * verify-gameslate-plugin skill passes on a real moment of the game (README).
 */
const plugin: PluginModule = {
    id: 'n64',
    packs: [mk64Pack, sf64Pack],
    sources: [mk64Source, sf64Source],
};
export default plugin;
