import type { MapLandmark } from '@gameslate/sdk';
import { PIN_CATEGORIES } from './pin-categories.js';

/*
 * Doom 64's pickups by the doomednum a level's THINGS give them, with the `mobjtype_t` the game
 * spawns for each (DOOM64-RE `doominfo.c`/`doominfo.h`: facts, no code; the ROM test checks each
 * against the ROM's `mobjinfo[]`). The keys are pinned by pins.ts's `keyPin`, by what the player
 * holds; these by whether the thing still lies in the level.
 */

export interface Pickup {
    /** mobjinfo[] index: the live mobj's `type` */
    mobjType: number;
    pin: Required<Pick<MapLandmark, 'label' | 'category'>>;
}


export const PICKUPS: ReadonlyMap<number, Pickup> = new Map([
    [2018, { mobjType: 47, pin: { label: 'Armor', category: PIN_CATEGORIES.armor } }],
    [2019, { mobjType: 48, pin: { label: 'Mega armor', category: PIN_CATEGORIES.armor } }],
    [2014, { mobjType: 49, pin: { label: 'Health bonus', category: PIN_CATEGORIES.bonuses } }],
    [2015, { mobjType: 50, pin: { label: 'Armor bonus', category: PIN_CATEGORIES.bonuses } }],
    [1042, { mobjType: 57, pin: { label: 'Artifact 1', category: PIN_CATEGORIES.powerups } }],
    [1043, { mobjType: 58, pin: { label: 'Artifact 2', category: PIN_CATEGORIES.powerups } }],
    [1044, { mobjType: 59, pin: { label: 'Artifact 3', category: PIN_CATEGORIES.powerups } }],
    [2011, { mobjType: 60, pin: { label: 'Stimpack', category: PIN_CATEGORIES.health } }],
    [2012, { mobjType: 61, pin: { label: 'Medikit', category: PIN_CATEGORIES.health } }],
    [2013, { mobjType: 62, pin: { label: 'Soulsphere', category: PIN_CATEGORIES.powerups } }],
    [2022, { mobjType: 63, pin: { label: 'Invulnerability', category: PIN_CATEGORIES.powerups } }],
    [2023, { mobjType: 64, pin: { label: 'Berserk', category: PIN_CATEGORIES.powerups } }],
    [2024, { mobjType: 65, pin: { label: 'Partial invisibility', category: PIN_CATEGORIES.powerups } }],
    [2025, { mobjType: 66, pin: { label: 'Radiation suit', category: PIN_CATEGORIES.powerups } }],
    [2026, { mobjType: 67, pin: { label: 'Computer area map', category: PIN_CATEGORIES.powerups } }],
    [2045, { mobjType: 68, pin: { label: 'Light amplification visor', category: PIN_CATEGORIES.powerups } }],
    [83, { mobjType: 69, pin: { label: 'Megasphere', category: PIN_CATEGORIES.powerups } }],
    [2007, { mobjType: 70, pin: { label: 'Clip', category: PIN_CATEGORIES.ammoSmall } }],
    [2048, { mobjType: 71, pin: { label: 'Box of bullets', category: PIN_CATEGORIES.ammo } }],
    [2010, { mobjType: 72, pin: { label: 'Rocket', category: PIN_CATEGORIES.ammoSmall } }],
    [2046, { mobjType: 73, pin: { label: 'Box of rockets', category: PIN_CATEGORIES.ammo } }],
    [2047, { mobjType: 74, pin: { label: 'Energy cell', category: PIN_CATEGORIES.ammoSmall } }],
    [17, { mobjType: 75, pin: { label: 'Energy cell pack', category: PIN_CATEGORIES.ammo } }],
    [2008, { mobjType: 76, pin: { label: 'Shotgun shells', category: PIN_CATEGORIES.ammoSmall } }],
    [2049, { mobjType: 77, pin: { label: 'Box of shells', category: PIN_CATEGORIES.ammo } }],
    [8, { mobjType: 78, pin: { label: 'Backpack', category: PIN_CATEGORIES.powerups } }],
    [2006, { mobjType: 79, pin: { label: 'BFG 9000', category: PIN_CATEGORIES.weapons } }],
    [2005, { mobjType: 80, pin: { label: 'Chainsaw', category: PIN_CATEGORIES.weapons } }],
    [2002, { mobjType: 81, pin: { label: 'Chaingun', category: PIN_CATEGORIES.weapons } }],
    [2003, { mobjType: 82, pin: { label: 'Rocket Launcher', category: PIN_CATEGORIES.weapons } }],
    [2004, { mobjType: 83, pin: { label: 'Plasma Rifle', category: PIN_CATEGORIES.weapons } }],
    [2001, { mobjType: 84, pin: { label: 'Shotgun', category: PIN_CATEGORIES.weapons } }],
    [82, { mobjType: 85, pin: { label: 'Super Shotgun', category: PIN_CATEGORIES.weapons } }],
    [84, { mobjType: 86, pin: { label: 'Unmaker', category: PIN_CATEGORIES.weapons } }],
]);

/** The mobj types of the pickups above (what the live source looks for in the ring). */
export const PICKUP_MOBJ_TYPES: ReadonlySet<number> = new Set([...PICKUPS.values()].map(p => p.mobjType));

/**
 * The flag that says a pickup of this mobj type lies at (x, y) of a level, whole map units: a
 * placed item spawns at its thing's (x, y) and never moves across the floor (it only falls).
 */
export const itemHereFlag = (level: string, x: number, y: number, mobjType: number): string => `${level}-item-${x}-${y}-${mobjType}`;

/** The flag set whose bit n is sector n's `MS_SECRET`, still set until the player finds it. */
export const secretSectorsSet = (level: string): string => `${level}-secret-sectors`;
