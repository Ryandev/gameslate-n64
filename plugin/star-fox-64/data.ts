/*
 * Star Fox 64's tables, as the sonicdcer/sf64 decompilation defines them: LevelId and PlanetId
 * (include/sf64level.h), the save's per-planet slots (sSaveSlotFromLevel, src/engine/fox_play.c),
 * each level's medal threshold (the Play_CheckMedalStatus call that ends it) and the map's routes
 * (sPaths, src/overlays/ovl_menu/fox_map.c). Names are written here; no game text is copied.
 */

/** The save's planet slots (SaveData.planet), by slot: PlanetId order, then Solar and Venom. */
export const SAVE_SLOTS = [
    { id: 'meteo', name: 'Meteo', medalHits: 200 },
    { id: 'area-6', name: 'Area 6', medalHits: 300 },
    { id: 'bolse', name: 'Bolse', medalHits: 150 },
    { id: 'sector-z', name: 'Sector Z', medalHits: 100 },
    { id: 'sector-x', name: 'Sector X', medalHits: 150 },
    { id: 'sector-y', name: 'Sector Y', medalHits: 150 },
    { id: 'katina', name: 'Katina', medalHits: 150 },
    { id: 'macbeth', name: 'Macbeth', medalHits: 150 },
    { id: 'zoness', name: 'Zoness', medalHits: 250 },
    { id: 'corneria', name: 'Corneria', medalHits: 150 },
    { id: 'titania', name: 'Titania', medalHits: 150 },
    { id: 'aquas', name: 'Aquas', medalHits: 150 },
    { id: 'fortuna', name: 'Fortuna', medalHits: 50 },
    { id: 'solar', name: 'Solar', medalHits: 100 },
    /*
     * SAVE_SLOT_VENOM_1 and _2: the ending saves a finish without the medal to the first and one with it
     * to the second (Option_Setup, fox_option.c), whichever way Fox came. sSaveSlotFromLevel pairs them
     * with the ways in, but it's read only when the map opens after a level, which Venom never leads to.
     */
    { id: 'venom-no-medal', name: 'Venom', medalHits: 200 },
    { id: 'venom', name: 'Venom', medalHits: 200 },
] as const;

export type SaveSlotId = (typeof SAVE_SLOTS)[number]['id'];

/**
 * The slots that hold a medal, one per planet: the map draws Venom's from SAVE_SLOT_VENOM_2 alone
 * (Map_CheckPlanetMedal), and the checks that open Expert and the title's Expert picture skip the other.
 */
export const MEDAL_SLOTS = SAVE_SLOTS.filter(slot => slot.id !== 'venom-no-medal');

/** The slots that say a planet is cleared: either of Venom's, as the map has it. */
export const clearSlots = (slot: SaveSlotId): readonly SaveSlotId[] => (slot === 'venom' ? ['venom', 'venom-no-medal'] : [slot]);

/** PlanetData's bits, from tools/probe-sf64.c */
export const PLANET_BITS = {
    normalClear: 0x01,
    normalMedal: 0x02,
    played: 0x04,
    expertClear: 0x08,
    expertMedal: 0x10,
} as const;

/** LevelId: each level's location id, and the save slot its medal is for (null: none) */
export const LEVELS: ReadonlyArray<{ id: string; slot: SaveSlotId | null }> = [
    { id: 'corneria', slot: 'corneria' },
    { id: 'meteo', slot: 'meteo' },
    { id: 'sector-x', slot: 'sector-x' },
    { id: 'area-6', slot: 'area-6' },
    { id: 'level-4', slot: null },
    { id: 'sector-y', slot: 'sector-y' },
    { id: 'venom-1', slot: 'venom' },
    { id: 'solar', slot: 'solar' },
    { id: 'zoness', slot: 'zoness' },
    { id: 'venom-andross', slot: 'venom' },
    { id: 'training', slot: null },
    { id: 'macbeth', slot: 'macbeth' },
    { id: 'titania', slot: 'titania' },
    { id: 'aquas', slot: 'aquas' },
    { id: 'fortuna', slot: 'fortuna' },
    { id: 'level-15', slot: null },
    { id: 'katina', slot: 'katina' },
    { id: 'bolse', slot: 'bolse' },
    { id: 'sector-z', slot: 'sector-z' },
    { id: 'venom-2', slot: 'venom' },
    { id: 'versus', slot: null },
];

/** The levels that count hits for a medal, with its slot (Venom's surface from Bolse shows no medal mark). */
export const MEDAL_LEVELS = LEVELS.flatMap(level => {
    const slot = level.id === 'venom-1' ? undefined : MEDAL_SLOTS.find(s => s.id === level.slot);
    return slot ? [{ level: level.id, slot }] : [];
});

/** PlanetId, for gMissionPlanet (the route flown this run) */
export const PLANETS = [
    'Meteo',
    'Area 6',
    'Bolse',
    'Sector Z',
    'Sector X',
    'Sector Y',
    'Katina',
    'Macbeth',
    'Zoness',
    'Corneria',
    'Titania',
    'Aquas',
    'Fortuna',
    'Venom',
    'Solar',
] as const;

/** LaserStrength */
export const LASERS = { 0: 'Single', 1: 'Twin', 2: 'Hyper' } as const;

/* sPaths: the map's routes. Blue is the easy way, yellow medium, red hard; warps skip ahead. */
type Path = readonly [kind: 'blue' | 'yellow' | 'red' | 'yellow warp' | 'red warp', from: string, to: string];
export const PATHS: readonly Path[] = [
    ['blue', 'Corneria', 'Meteo'],
    ['blue', 'Meteo', 'Fortuna'],
    ['blue', 'Fortuna', 'Sector X'],
    ['blue', 'Sector X', 'Titania'],
    ['blue', 'Titania', 'Bolse'],
    ['blue', 'Katina', 'Sector X'],
    ['blue', 'Macbeth', 'Bolse'],
    ['blue', 'Sector Z', 'Bolse'],
    ['blue', 'Bolse', 'Venom'],
    ['yellow', 'Sector Y', 'Katina'],
    ['yellow', 'Katina', 'Solar'],
    ['yellow', 'Solar', 'Macbeth'],
    ['yellow', 'Sector X', 'Macbeth'],
    ['yellow', 'Fortuna', 'Solar'],
    ['yellow', 'Zoness', 'Macbeth'],
    ['red', 'Corneria', 'Sector Y'],
    ['red', 'Sector Y', 'Aquas'],
    ['red', 'Aquas', 'Zoness'],
    ['red', 'Zoness', 'Sector Z'],
    ['red', 'Sector Z', 'Area 6'],
    ['red', 'Macbeth', 'Area 6'],
    ['red', 'Area 6', 'Venom'],
    ['yellow warp', 'Meteo', 'Katina'],
    ['red warp', 'Sector X', 'Sector Z'],
];
