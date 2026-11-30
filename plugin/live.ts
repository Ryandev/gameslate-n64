import type { PluginModule } from '@gameslate/sdk/plugin';
import { mk64Source } from './mario-kart-64.js';
import { mk64Pack } from './mk64-pack.js';
import { sf64Pack } from './sf64-pack.js';
import { sf64Source } from './star-fox-64.js';

/*
 * N64 games in an emulator. Each game's reads come from its decompilation, or from
 * RetroAchievements code-note leads checked against one, and are verified live (README).
 */
const plugin: PluginModule = {
    id: 'n64',
    packs: [mk64Pack, sf64Pack],
    sources: [mk64Source, sf64Source],
};
export default plugin;
