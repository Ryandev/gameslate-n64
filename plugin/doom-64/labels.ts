import type { AMMO, CARDS, SKILLS, WEAPONS } from './source.js';

/*
 * The names the pack draws for Doom 64's skills, weapons, keys and ammo: the pack's slots and
 * vitals and the Ref manual read them from here, so the manual names each thing as the slots do.
 */

export const SKILL_NAMES: Readonly<Record<(typeof SKILLS)[number], string>> = {
    'be-gentle': 'Be Gentle!',
    'bring-it-on': 'Bring it on!',
    'i-own-doom': 'I own Doom!',
    'watch-me-die': 'Watch me die!',
};

export type Labelled = (typeof WEAPONS)[number] | (typeof CARDS)[number];

export const LABELS: Readonly<Record<Labelled, string>> = {
    chainsaw: 'Chainsaw',
    fist: 'Fist',
    pistol: 'Pistol',
    shotgun: 'Shotgun',
    super_shotgun: 'Super Shotgun',
    chaingun: 'Chaingun',
    rocket_launcher: 'Rocket Launcher',
    plasma_rifle: 'Plasma Rifle',
    bfg_9000: 'BFG 9000',
    unmaker: 'Unmaker',
    blue_card: 'Blue keycard',
    yellow_card: 'Yellow keycard',
    red_card: 'Red keycard',
    blue_skull: 'Blue skull key',
    yellow_skull: 'Yellow skull key',
    red_skull: 'Red skull key',
};

export const AMMO_LABELS: Readonly<Record<(typeof AMMO)[number], string>> = {
    bullets: 'Bullets',
    shells: 'Shells',
    cells: 'Cells',
    rockets: 'Rockets',
};
