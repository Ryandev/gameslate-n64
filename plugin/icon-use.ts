import type { GamePack } from '@gameslate/sdk';

/* For tests: which picture each tab and counter shows, so a criterion naming them is held by the pack. */
export const iconUse = (pack: GamePack) => ({
    tabs: pack.theme?.tabIcons ?? {},
    counters: Object.fromEntries(pack.catalogue.counters.flatMap(c => (c.icon === undefined ? [] : [[c.id, c.icon]]))),
});
