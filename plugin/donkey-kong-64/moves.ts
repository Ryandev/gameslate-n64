/*! Derived from Unstripped/decomp_dk64 (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import type { CatalogueItem } from '@gameslate/sdk';
import { kongFreed } from './manual.js';
import { KONGS } from './save.js';

/*
 * What the kongs have bought: Cranky's potions, Funky's shooters and Candy's instruments, a kong's
 * own, and the upgrades all five share (KongInventory's first five bytes; the shops' writes are
 * menuApplyPurchase, src/menu/1AF0_shop.c). Which potion each level of moveLevel is, the shop's own
 * text names (gShopWidgetMoveTextIds, read in the US ROM on 2026-12-23), and the code agrees where
 * it tests one: the charge from Diddy's 1, the twirl from Tiny's 2, the punch from Chunky's 2
 * (E4090_player_input.c), and each kong's barrel move (gKongAbilityEnergyMoveLevel, 2 2 3 1 1).
 */

/** One poll's bytes: a kong's own by kong 0-4, a shared upgrade's from Donkey Kong's row. */
export interface Dk64Bought {
    moveLevel: readonly number[];
    weaponFlags: readonly number[];
    instrumentFlags: readonly number[];
    slamLevel: number;
    ammoBeltLevel: number;
}

type KongId = (typeof KONGS)[number]['id'];

interface Kit {
    /** Cranky's three, by moveLevel 1-3 */
    potions: readonly [string, string, string];
    shooter: string;
    instrument: string;
}

const KITS: Readonly<Record<KongId, Kit>> = {
    dk: { potions: ['Baboon Blast', 'Strong Kong', 'Gorilla Grab'], shooter: 'Coconut Shooter', instrument: 'Bongo Blast' },
    diddy: { potions: ['Chimpy Charge', 'Rocketbarrel Boost', 'Simian Spring'], shooter: 'Peanut Popguns', instrument: 'Guitar Gazump' },
    lanky: { potions: ['OrangStand', 'Baboon Balloon', 'OrangStand Sprint'], shooter: 'Grape Shooter', instrument: 'Trombone Tremor' },
    tiny: { potions: ['Mini-Monkey', 'Pony Tail Twirl', 'Monkeyport'], shooter: 'Feather Bow', instrument: 'Saxophone Slam' },
    chunky: { potions: ['Hunky Chunky', 'Primate Punch', 'Gorilla Gone'], shooter: 'Pineapple Launcher', instrument: 'Triangle Trample' },
};

const CRANKY = "At Cranky's Lab, for coins";
const FUNKY = "At Funky's Store, for coins";
const CANDY = "At Candy's Music Shop, for coins";

/* the bits the shops set: a level's bit is level - 1 (menuSetBitgridBit) */
const OWNED = 1;
const HOMING = 2;
const SNIPER = 4;
const MUSIC_UPGRADE_1 = 2;
const THIRD_MELON = 4;
const MUSIC_UPGRADE_2 = 8;

interface Purchase {
    item: CatalogueItem;
    bought: (b: Dk64Bought) => boolean;
}

function ofKong(values: readonly number[], kong: number, what: string): number {
    const value = values[kong];
    if (value === undefined) throw new Error(`DK64 ${what} has no kong ${kong}`);
    return value;
}

/** A row a potion, then the shooters and the instruments: a kong a column. */
const KONG_PURCHASES: Purchase[] = (['potion-1', 'potion-2', 'potion-3', 'shooter', 'instrument'] as const).flatMap(row =>
    KONGS.map((kong, k): Purchase => {
        const kit = KITS[kong.id];
        const purchase = (name: string, source: string, bought: Purchase['bought']): Purchase => ({
            item: {
                id: `${row}-${kong.id}`,
                label: `${kong.name}: ${name}`,
                short: name,
                category: 'moves',
                source,
                ...(kong.id === 'dk' ? {} : { revealWhen: kongFreed(kong.id) }),
            },
            bought,
        });
        switch (row) {
            case 'potion-1':
                return purchase(kit.potions[0], CRANKY, b => ofKong(b.moveLevel, k, 'moveLevel') >= 1);
            case 'potion-2':
                return purchase(kit.potions[1], CRANKY, b => ofKong(b.moveLevel, k, 'moveLevel') >= 2);
            case 'potion-3':
                return purchase(kit.potions[2], CRANKY, b => ofKong(b.moveLevel, k, 'moveLevel') >= 3);
            case 'shooter':
                return purchase(kit.shooter, FUNKY, b => (ofKong(b.weaponFlags, k, 'weaponFlags') & OWNED) !== 0);
            case 'instrument':
                return purchase(kit.instrument, CANDY, b => (ofKong(b.instrumentFlags, k, 'instrumentFlags') & OWNED) !== 0);
        }
    }),
);

const shared = (id: string, label: string, short: string, source: string, bought: Purchase['bought']): Purchase => ({ item: { id, label, short, category: 'upgrades', source }, bought });
const dksFlags = (b: Dk64Bought, what: 'weaponFlags' | 'instrumentFlags') => ofKong(b[what], 0, what);

/* one purchase gives all five kongs these (menuApplyUpgradeToAllKongs), so any row tells */
const SHARED_PURCHASES: Purchase[] = [
    shared('slam-1', 'Simian Slam', 'Slam', "At Cranky's Lab", b => b.slamLevel >= 1),
    shared('slam-2', 'Super Simian Slam', 'Super Slam', CRANKY, b => b.slamLevel >= 2),
    shared('slam-3', 'Super Duper Simian Slam', 'Super Duper Slam', CRANKY, b => b.slamLevel >= 3),
    shared('homing-ammo', 'Homing ammo', 'Homing', FUNKY, b => (dksFlags(b, 'weaponFlags') & HOMING) !== 0),
    shared('sniper-scope', 'Sniper scope', 'Sniper', FUNKY, b => (dksFlags(b, 'weaponFlags') & SNIPER) !== 0),
    shared('ammo-belt-1', 'Ammo belt 1', 'Belt 1', FUNKY, b => b.ammoBeltLevel >= 1),
    shared('ammo-belt-2', 'Ammo belt 2', 'Belt 2', FUNKY, b => b.ammoBeltLevel >= 2),
    shared('music-upgrade-1', 'Music upgrade 1', 'Music 1', CANDY, b => (dksFlags(b, 'instrumentFlags') & MUSIC_UPGRADE_1) !== 0),
    shared('third-melon', 'Third melon', '3rd melon', CANDY, b => (dksFlags(b, 'instrumentFlags') & THIRD_MELON) !== 0),
    shared('music-upgrade-2', 'Music upgrade 2', 'Music 2', CANDY, b => (dksFlags(b, 'instrumentFlags') & MUSIC_UPGRADE_2) !== 0),
];

const PURCHASES = [...KONG_PURCHASES, ...SHARED_PURCHASES];

export const MOVE_ITEMS: CatalogueItem[] = PURCHASES.map(p => p.item);

/** The pack's items the kongs have bought. A byte past what the shops write (a cheat's) still tells what it tells the game. */
export function boughtItems(b: Dk64Bought): string[] {
    return PURCHASES.filter(p => p.bought(b)).map(p => p.item.id);
}
