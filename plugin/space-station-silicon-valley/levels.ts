/*
 * Space Station Silicon Valley's levels by the `level` byte (addresses.ts): the game's own titles,
 * taken as facts. The byte-to-title table is the one the GameShark level modifier page and
 * ScriptHawk's `Game.maps` (MIT) both give; the TAS replay entered all 31, and its environment
 * byte grouped them into the zones their names suggest (addresses.ts). Zone Select drew three
 * of them as spelled here: Fat Bear Mountain, Ice 'n' Easy Does It, Shifting Sands.
 */
export const LEVELS: ReadonlyMap<number, string> = new Map([
    [0x01, 'Smashing Start'],
    [0x02, 'Have A Nice Day'],
    [0x03, 'Honeymoon Lagoon'],
    [0x04, 'The Battery Farm'],
    [0x05, 'The Engine Room'],
    [0x06, 'Fat Bear Mountain'],
    [0x07, 'Rocky Hard Place'],
    [0x08, 'Stinky Sewer'],
    [0x09, 'Rat-O-Matic'],
    [0x0a, 'Give A Dog A Bonus'],
    [0x0b, 'Snow Joke'],
    [0x0c, "Ice 'n' Easy Does It"],
    [0x0d, 'Penguin Playpen'],
    [0x0e, 'Pinball Blizzard'],
    [0x0f, 'Hoppa Choppa'],
    [0x10, 'Something Fishy'],
    [0x11, 'Walrace 64'],
    [0x12, 'Jungle Japes'],
    [0x13, 'Jungle Doldrums'],
    [0x14, 'Swamp Of Eternal Stench'],
    [0x15, 'Weight For It!'],
    [0x16, 'Jungle Jumps'],
    [0x17, "Evo's Escape"],
    [0x18, 'Fun In The Sun'],
    [0x19, 'Hot Cross Buns'],
    [0x1a, 'Sting In The Tail'],
    [0x1b, 'Borassic Park'],
    [0x1c, 'Whirlwind Tour'],
    [0x1d, 'Shifting Sands'],
    [0x1e, 'Punch up Pyramid'],
    [0x1f, 'Big Celebration Parade'],
]);

/** `level-01` .. `level-31`, the location id for a level byte. */
export const levelId = (level: number) => `level-${String(level).padStart(2, '0')}`;

/** Every place the source reports, with its name (tools/registry-specs.ts lists them all). */
export const PLACES: ReadonlyMap<string, string> = new Map([
    ['intro', 'The intro'],
    ['bank-select', 'Bank select'],
    ...[...LEVELS].map(([level, name]): [string, string] => [levelId(level), name]),
]);
