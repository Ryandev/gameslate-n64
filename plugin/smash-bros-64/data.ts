/*
 * Pure Super Smash Bros. (`NALE.0`) data tables — no package or `.js` imports so
 * `tools/registry-specs.ts` can import this file directly under plain Node.
 */

export const GAME_ID = 'smash-bros-64';

/** Playable `FTKind` fighters (`0..11`). */
export const FIGHTERS = [
    'Mario',
    'Fox',
    'Donkey Kong',
    'Samus',
    'Luigi',
    'Link',
    'Yoshi',
    'Captain Falcon',
    'Kirby',
    'Pikachu',
    'Jigglypuff',
    'Ness',
] as const;

export const FIGHTER_SLUGS = [
    'mario',
    'fox',
    'donkey-kong',
    'samus',
    'luigi',
    'link',
    'yoshi',
    'captain-falcon',
    'kirby',
    'pikachu',
    'jigglypuff',
    'ness',
] as const;

/** Base `GRKind` stages (`0..16`). Bonus 1 (`17..28`) and Bonus 2 (`29..40`) follow. */
export const STAGES = [
    { id: 'peachs-castle', name: "Peach's Castle" },
    { id: 'sector-z', name: 'Sector Z' },
    { id: 'congo-jungle', name: 'Congo Jungle' },
    { id: 'planet-zebes', name: 'Planet Zebes' },
    { id: 'hyrule-castle', name: 'Hyrule Castle' },
    { id: 'yoshis-island', name: "Yoshi's Island" },
    { id: 'dream-land', name: 'Dream Land' },
    { id: 'saffron-city', name: 'Saffron City' },
    { id: 'mushroom-kingdom', name: 'Mushroom Kingdom' },
    { id: 'dream-land-beta', name: 'Dream Land (beta)' },
    { id: 'test-stage', name: 'Test stage' },
    { id: 'how-to-play', name: 'How to Play' },
    { id: 'yoshis-island-small', name: "Yoshi's Island (1P)" },
    { id: 'meta-crystal', name: 'Meta Crystal' },
    { id: 'duel-zone', name: 'Duel Zone' },
    { id: 'race-to-the-finish', name: 'Race to the Finish' },
    { id: 'final-destination', name: 'Final Destination' },
] as const;

export const TARGETS_FIRST = STAGES.length;
export const PLATFORMS_FIRST = TARGETS_FIRST + FIGHTERS.length;

export interface SsbRoomSpec {
    readonly gkind: number;
    readonly roomIndex: number;
    readonly slug: string;
    readonly label: string;
}

export interface SsbLocationSpec {
    readonly id: string;
    readonly name: string;
    readonly act?: string;
    readonly rooms: readonly SsbRoomSpec[];
}

export const SSB_LOCATION_SPECS: readonly SsbLocationSpec[] = [
    ...STAGES.map(
        (stage, gkind): SsbLocationSpec => ({
            id: stage.id,
            name: stage.name,
            rooms: [{ gkind, roomIndex: 0, slug: stage.id, label: stage.name }],
        }),
    ),
    {
        id: 'break-the-targets',
        name: 'Break the Targets',
        act: 'Bonus Stage 1',
        rooms: FIGHTERS.map((fighter, i) => ({
            gkind: TARGETS_FIRST + i,
            roomIndex: i,
            slug: `break-the-targets-${FIGHTER_SLUGS[i]}`,
            label: `${fighter} — Break the Targets`,
        })),
    },
    {
        id: 'board-the-platforms',
        name: 'Board the Platforms',
        act: 'Bonus Stage 2',
        rooms: FIGHTERS.map((fighter, i) => ({
            gkind: PLATFORMS_FIRST + i,
            roomIndex: i,
            slug: `board-the-platforms-${FIGHTER_SLUGS[i]}`,
            label: `${fighter} — Board the Platforms`,
        })),
    },
];

export type SsbItemRole = 'pickup' | 'hazard' | 'target' | 'pokemon_ally' | 'pokemon_foe';

export interface SsbItemDef {
    readonly kind: number;
    readonly name: string;
    readonly role: SsbItemRole;
}

/** `ITKind` (`0..44`, `src/it/itdef.h:91-170`). */
export const SSB_ITEMS: readonly SsbItemDef[] = [
    { kind: 0, name: 'Crate', role: 'pickup' },
    { kind: 1, name: 'Barrel', role: 'pickup' },
    { kind: 2, name: 'Capsule', role: 'pickup' },
    { kind: 3, name: 'Egg', role: 'pickup' },
    { kind: 4, name: 'Maxim Tomato', role: 'pickup' },
    { kind: 5, name: 'Heart Container', role: 'pickup' },
    { kind: 6, name: 'Starman', role: 'pickup' },
    { kind: 7, name: 'Beam Sword', role: 'pickup' },
    { kind: 8, name: 'Home-Run Bat', role: 'pickup' },
    { kind: 9, name: 'Fan', role: 'pickup' },
    { kind: 10, name: 'Star Rod', role: 'pickup' },
    { kind: 11, name: 'Ray Gun', role: 'pickup' },
    { kind: 12, name: 'Fire Flower', role: 'pickup' },
    { kind: 13, name: 'Hammer', role: 'pickup' },
    { kind: 14, name: 'Motion-Sensor Bomb', role: 'pickup' },
    { kind: 15, name: 'Bob-omb', role: 'pickup' },
    { kind: 16, name: 'Bumper', role: 'pickup' },
    { kind: 17, name: 'Green Shell', role: 'pickup' },
    { kind: 18, name: 'Red Shell', role: 'pickup' },
    { kind: 19, name: 'Poké Ball', role: 'pickup' },
    { kind: 20, name: 'PK Fire', role: 'hazard' },
    { kind: 21, name: 'Bomb', role: 'hazard' },
    { kind: 22, name: 'POW Block', role: 'pickup' },
    { kind: 23, name: 'Stage Bumper', role: 'hazard' },
    { kind: 24, name: 'Piranha Plant', role: 'hazard' },
    { kind: 25, name: 'Target', role: 'target' },
    { kind: 26, name: 'Race Bomb', role: 'hazard' },
    { kind: 27, name: 'Chansey', role: 'pokemon_ally' },
    { kind: 28, name: 'Electrode', role: 'pokemon_foe' },
    { kind: 29, name: 'Charmander', role: 'pokemon_foe' },
    { kind: 30, name: 'Venusaur', role: 'pokemon_foe' },
    { kind: 31, name: 'Porygon', role: 'pokemon_foe' },
    { kind: 32, name: 'Onix', role: 'pokemon_foe' },
    { kind: 33, name: 'Snorlax', role: 'pokemon_foe' },
    { kind: 34, name: 'Goldeen', role: 'pokemon_ally' },
    { kind: 35, name: 'Meowth', role: 'pokemon_foe' },
    { kind: 36, name: 'Charizard', role: 'pokemon_foe' },
    { kind: 37, name: 'Beedrill', role: 'pokemon_foe' },
    { kind: 38, name: 'Blastoise', role: 'pokemon_foe' },
    { kind: 39, name: 'Chansey', role: 'pokemon_ally' },
    { kind: 40, name: 'Starmie', role: 'pokemon_foe' },
    { kind: 41, name: 'Hitmonlee', role: 'pokemon_foe' },
    { kind: 42, name: 'Koffing', role: 'pokemon_foe' },
    { kind: 43, name: 'Clefairy', role: 'pokemon_foe' },
    { kind: 44, name: 'Mew', role: 'pokemon_ally' },
];

export interface SsbUnlockDef {
    readonly id: string;
    readonly flag: string;
    readonly title: string;
    readonly section: 'Secret Fighters' | 'Stages & Features';
    readonly unlockBit: number;
    readonly fkind?: number;
    readonly detail: string;
}

/** `LBBackupUnlock` bits (`0..6`, `src/lb/lbdef.h:105-120`). */
export const SSB_UNLOCKS: readonly SsbUnlockDef[] = [
    {
        id: 'luigi',
        flag: 'unlock_luigi',
        title: 'A secret fighter: every starter through Break the Targets',
        section: 'Secret Fighters',
        unlockBit: 0,
        fkind: 4,
        detail: 'Clear Bonus 1 (Break the Targets) with all 8 starter fighters, then win the challenge that follows in Bonus Practice.',
    },
    {
        id: 'ness',
        flag: 'unlock_ness',
        title: 'A secret fighter: the 1P Game on Normal or harder, 3 stocks or fewer, no continues',
        section: 'Secret Fighters',
        unlockBit: 1,
        fkind: 11,
        detail: 'Clear 1P Game on Normal or harder with 3 or fewer stocks and no continues, then win the challenge that follows.',
    },
    {
        id: 'captain-falcon',
        flag: 'unlock_captain_falcon',
        title: 'A secret fighter: the 1P Game in under 12 minutes',
        section: 'Secret Fighters',
        unlockBit: 2,
        fkind: 7,
        /* the US build checks 12 minutes of battle time, not the other regions' 20, and no continues (sc1pmanager.c, REGION_US) */
        detail: 'Clear 1P Game in under 12 minutes of fighting, then win the challenge that follows.',
    },
    {
        id: 'jigglypuff',
        flag: 'unlock_jigglypuff',
        title: 'A secret fighter: the 1P Game cleared',
        section: 'Secret Fighters',
        unlockBit: 3,
        fkind: 10,
        detail: 'Clear 1P Game on any difficulty and stock setting, then win the challenge that follows.',
    },
    {
        id: 'mushroom-kingdom',
        flag: 'unlock_mushroom_kingdom',
        title: 'Mushroom Kingdom',
        section: 'Stages & Features',
        unlockBit: 4,
        detail: 'Clear 1P Game with all 8 starter fighters and play every starter stage in VS Mode.',
    },
    {
        id: 'sound-test',
        flag: 'unlock_sound_test',
        title: 'Sound Test',
        section: 'Stages & Features',
        unlockBit: 5,
        detail: 'Clear Break the Targets and Board the Platforms with all 12 fighters.',
    },
    {
        id: 'item-switch',
        flag: 'unlock_item_switch',
        title: 'Item Switch',
        section: 'Stages & Features',
        unlockBit: 6,
        detail: 'Play 100 VS Mode battles.',
    },
];
