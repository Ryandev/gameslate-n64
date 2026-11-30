/*
 * Star Fox 64's tables, as the sonicdcer/sf64 decompilation defines them: LevelId and PlanetId
 * (include/sf64level.h), the save's per-planet slots (sSaveSlotFromLevel, src/engine/fox_play.c),
 * each level's medal threshold (the Play_CheckMedalStatus call that ends it) and the map's routes
 * (sPaths, src/overlays/ovl_menu/fox_map.c). Names are written here; no game text is copied.
 */

/** The save's planet slots (SaveData.planet), by slot: PlanetId order, then Solar and Venom. */
export const SAVE_SLOTS = [
    { id: 'meteo', name: 'Meteo', medalHits: 200 },
    { id: 'area_6', name: 'Area 6', medalHits: 300 },
    { id: 'bolse', name: 'Bolse', medalHits: 150 },
    { id: 'sector_z', name: 'Sector Z', medalHits: 100 },
    { id: 'sector_x', name: 'Sector X', medalHits: 150 },
    { id: 'sector_y', name: 'Sector Y', medalHits: 150 },
    { id: 'katina', name: 'Katina', medalHits: 150 },
    { id: 'macbeth', name: 'Macbeth', medalHits: 150 },
    { id: 'zoness', name: 'Zoness', medalHits: 250 },
    { id: 'corneria', name: 'Corneria', medalHits: 150 },
    { id: 'titania', name: 'Titania', medalHits: 150 },
    { id: 'aquas', name: 'Aquas', medalHits: 150 },
    { id: 'fortuna', name: 'Fortuna', medalHits: 50 },
    /* SAVE_SLOT_SOLAR, SAVE_SLOT_VENOM_1 (reached from Bolse), SAVE_SLOT_VENOM_2 (from Area 6) */
    { id: 'solar', name: 'Solar', medalHits: 100 },
    { id: 'venom_bolse', name: 'Venom (from Bolse)', medalHits: 200 },
    { id: 'venom_area_6', name: 'Venom (from Area 6)', medalHits: 200 },
] as const;

export type SaveSlotId = (typeof SAVE_SLOTS)[number]['id'];

/* Expert opens with a normal medal on every slot but Venom from Bolse (fox_option.c), and the
 * title screen's expert-medal check skips that slot too. */
export const EXPERT_EXEMPT_SLOT: SaveSlotId = 'venom_bolse';

/** PlanetData's bits, from tools/probe-sf64.c */
export const PLANET_BITS = {
    normalClear: 0x01,
    normalMedal: 0x02,
    played: 0x04,
    expertClear: 0x08,
    expertMedal: 0x10,
} as const;

/** LevelId: each level's location id, and the save slot it counts for (null: none) */
export const LEVELS: ReadonlyArray<{ id: string; slot: SaveSlotId | null }> = [
    { id: 'corneria', slot: 'corneria' },
    { id: 'meteo', slot: 'meteo' },
    { id: 'sector_x', slot: 'sector_x' },
    { id: 'area_6', slot: 'area_6' },
    { id: 'level_4', slot: null },
    { id: 'sector_y', slot: 'sector_y' },
    { id: 'venom_1', slot: 'venom_bolse' },
    { id: 'solar', slot: 'solar' },
    { id: 'zoness', slot: 'zoness' },
    { id: 'venom_andross', slot: 'venom_bolse' },
    { id: 'training', slot: null },
    { id: 'macbeth', slot: 'macbeth' },
    { id: 'titania', slot: 'titania' },
    { id: 'aquas', slot: 'aquas' },
    { id: 'fortuna', slot: 'fortuna' },
    { id: 'level_15', slot: null },
    { id: 'katina', slot: 'katina' },
    { id: 'bolse', slot: 'bolse' },
    { id: 'sector_z', slot: 'sector_z' },
    { id: 'venom_2', slot: 'venom_area_6' },
    { id: 'versus', slot: null },
];

/** The level whose end decides each slot's medal (Venom's surface hands on to Andross). */
export const MEDAL_LEVEL: Partial<Record<SaveSlotId, string>> = Object.fromEntries(
    LEVELS.flatMap(level =>
        level.slot && level.id !== 'venom_1' ? [[level.slot, level.id] as const] : [],
    ),
);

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
