/*
 * Mario Party's overlays and boards, by the ids the mariopartyrd/marioparty decomp gives them: an
 * overlay's id is its `src/overlays/ovl_<id>_<Name>` folder (the value omOvlGotoEx stores), a
 * board's is `GwSystem.curBoardIndex`, whose overlay is `D_800C56D0[index]` (57330.c; the US ROM
 * holds 0x36..0x3E, 0x7F there). Names are the game's own, spelled as players know them.
 */

/** The named mini-game overlays: 0x00..0x34 less Chance Time (0x01) and OTHER_MINIGAMES. */
export const MINIGAMES: ReadonlyMap<number, string> = new Map([
    [0x00, 'Memory Match'],
    [0x02, 'Slot Machine'],
    [0x03, 'Buried Treasure'],
    [0x04, 'Treasure Divers'],
    [0x05, 'Shell Game'],
    [0x07, 'Hot Bob-omb'],
    [0x09, 'Pipe Maze'],
    [0x0a, 'Ghost Guess'],
    [0x0b, 'Musical Mushroom'],
    [0x0c, 'Pedal Power'],
    [0x0d, 'Crazy Cutter'],
    [0x0e, 'Face Lift'],
    [0x0f, 'Whack-a-Plant'],
    [0x10, "Bash 'n' Cash"],
    [0x11, 'Bowl Over'],
    [0x12, 'Ground Pound'],
    [0x13, 'Balloon Burst'],
    [0x14, 'Coin Block Blitz'],
    [0x15, 'Coin Block Bash'],
    [0x16, 'Skateboard Scamper'],
    [0x17, 'Box Mountain Mayhem'],
    [0x18, 'Platform Peril'],
    [0x19, 'Teetering Towers'],
    [0x1a, 'Mushroom Mix-up'],
    [0x1b, 'Hammer Drop'],
    [0x1c, 'Grab Bag'],
    [0x1d, 'Bobsled Run'],
    [0x1e, 'Bumper Balls'],
    [0x1f, 'Tightrope Treachery'],
    [0x20, 'Knock Block Tower'],
    [0x21, 'Tipsy Tourney'],
    [0x22, 'Bombs Away'],
    [0x23, 'Crane Game'],
    [0x24, 'Coin Shower Flower'],
    [0x25, 'Slot Car Derby'],
    [0x26, 'Mario Bandstand'],
    [0x27, 'Desert Dash'],
    [0x28, 'Shy Guy Says'],
    [0x29, 'Limbo Dance'],
    [0x2b, 'Cast Aways'],
    [0x2c, 'Key-pa-Way'],
    [0x2d, 'Running of the Bulb'],
    [0x2e, 'Hot Rope Jump'],
    [0x2f, 'Handcar Havoc'],
    [0x30, 'Deep Sea Divers'],
    [0x31, "Piranha's Pursuit"],
    [0x32, "Tug o' War"],
    [0x33, 'Paddle Battle'],
    [0x34, 'Bumper Ball Maze'],
]);

/** the unused mini-games (ovl_06_UnusedMinigame0, ovl_08_UnusedMinigame1), and 0x2A, which is
 * still all asm in the decomp and has no name: placed by overlay id */
export const OTHER_MINIGAMES: ReadonlyMap<number, string> = new Map([
    [0x06, 'An unused mini-game'],
    [0x08, 'An unused mini-game'],
    [0x2a, 'A mini-game'],
]);

/** a mini-game's location id: its name, or its overlay id where it has none */
export function minigameSlug(overlay: number): string {
    const name = MINIGAMES.get(overlay);
    if (name !== undefined)
        return name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');
    if (OTHER_MINIGAMES.has(overlay)) return `minigame-${overlay.toString(16).padStart(2, '0')}`;
    throw new Error(`Mario Party overlay ${overlay} is not a mini-game`);
}

/** every mini-game overlay with its location id and name */
export const ALL_MINIGAMES = [...MINIGAMES, ...OTHER_MINIGAMES].map(([overlay, name]) => ({ overlay, slug: minigameSlug(overlay), name }));

export interface Mp1Board {
    index: number;
    overlay: number;
    slug: string;
    name: string;
    /** the board-spaces file its overlay passes to `func_80056A08` (`LoadBoardSpaces(0xA, file)`) */
    spacesFile: number;
    /** the chains in that file that are lists of spaces, not paths players walk */
    listChains: readonly number[];
    /**
     * Every space the star can stand on: the spaces the board's code sets to Star
     * (`BoardSpaceTypeSet(i, 5)`) and back, or, on a board whose code never sets a type, the
     * file's own Star spaces. Ids, not values: the ROM-gated test checks them against the ROM.
     */
    starSpaces: readonly number[];
    /** what the map calls the place's mode */
    act: 'Party board' | 'Mini-Game Stadium';
}

export const BOARDS: readonly Mp1Board[] = [
    { index: 0, overlay: 0x36, slug: 'dks-jungle-adventure', name: "DK's Jungle Adventure", spacesFile: 0x45, listChains: [12], starSpaces: [117, 118, 119, 127, 128, 131, 132], act: 'Party board' },
    { index: 1, overlay: 0x37, slug: 'peachs-birthday-cake', name: "Peach's Birthday Cake", spacesFile: 0x46, listChains: [], starSpaces: [80], act: 'Party board' },
    { index: 2, overlay: 0x38, slug: 'yoshis-tropical-island', name: "Yoshi's Tropical Island", spacesFile: 0x47, listChains: [], starSpaces: [74, 76], act: 'Party board' },
    { index: 3, overlay: 0x39, slug: 'warios-battle-canyon', name: "Wario's Battle Canyon", spacesFile: 0x48, listChains: [], starSpaces: [91, 92, 93, 99, 102, 104, 105], act: 'Party board' },
    { index: 4, overlay: 0x3a, slug: 'luigis-engine-room', name: "Luigi's Engine Room", spacesFile: 0x49, listChains: [], starSpaces: [95, 97, 114, 115, 116, 117, 118], act: 'Party board' },
    { index: 5, overlay: 0x3b, slug: 'marios-rainbow-castle', name: "Mario's Rainbow Castle", spacesFile: 0x4a, listChains: [], starSpaces: [], act: 'Party board' },
    { index: 6, overlay: 0x3c, slug: 'bowsers-magma-mountain', name: "Bowser's Magma Mountain", spacesFile: 0x4b, listChains: [9, 10], starSpaces: [67, 69, 70, 74, 76, 78, 80], act: 'Party board' },
    { index: 7, overlay: 0x3d, slug: 'eternal-star', name: 'Eternal Star', spacesFile: 0x4c, listChains: [], starSpaces: [79, 80, 81, 82, 83, 84, 85], act: 'Party board' },
    /* ovl_3E_FirstMap (index 8, by way of ovl_35): live, a new file's how-to-play, four CPUs */
    { index: 8, overlay: 0x3e, slug: 'tutorial-board', name: 'the tutorial board', spacesFile: 0x4d, listChains: [], starSpaces: [34], act: 'Party board' },
    { index: 9, overlay: 0x7f, slug: 'mini-game-stadium', name: 'Mini-Game Stadium', spacesFile: 0x53, listChains: [], starSpaces: [], act: 'Mini-Game Stadium' },
];

/** the board whose index the game holds; throws on one the board table doesn't have */
export function getBoard(index: number): Mp1Board {
    const board = BOARDS.find(b => b.index === index);
    if (!board) throw new Error(`Mario Party board index ${index} is not in D_800C56D0`);
    return board;
}

/** the characters (enum ModelIDs, M_MARIO..M_DK) */
export const CHARACTERS = ['Mario', 'Luigi', 'Peach', 'Yoshi', 'Wario', 'DK'] as const;

const BOWSERS_VISIT = "Bowser's visit";
/**
 * The board's calls the decomp names (`src/overlays/ovl_<id>_<Name>`), by overlay id, in plain
 * words. The rest (ovl_35's hand-back, ovl_42..ovl_45, ovl_47, ovl_60) have no name yet.
 */
export const BOARD_EVENT_NAMES: ReadonlyMap<number, string> = new Map([
    [0x01, 'Chance Time'],
    [0x3f, 'The last five turns'],
    [0x40, 'Results'],
    [0x41, "Yoshi's Tropical Island's ending"],
    [0x46, 'Bowser space'],
    [0x48, BOWSERS_VISIT],
    [0x49, BOWSERS_VISIT],
    [0x4a, "Goomba's coin steal"],
    [0x4b, 'Flower lottery'],
    [0x4c, "Piranha Plant's star steal"],
    [0x4d, "Thwomp's toll"],
    [0x4e, 'Bowser and Toad swap places'],
    [0x4f, BOWSERS_VISIT],
    [0x50, 'Loading the cannon'],
    [0x51, "The cannon's target changes"],
    [0x52, 'Fly Guy'],
    [0x53, BOWSERS_VISIT],
    [0x54, BOWSERS_VISIT],
    [0x55, 'The doors move'],
    [0x56, 'Bowser and Toad swap places'],
    [0x57, BOWSERS_VISIT],
    [0x59, BOWSERS_VISIT],
    [0x5a, 'Shortcut roulette'],
    [0x5b, BOWSERS_VISIT],
    [0x5c, 'Happening space'],
    [0x5d, BOWSERS_VISIT],
    [0x5e, 'Star visit'],
    [0x5f, "Koopa's visit"],
    [0x62, 'Board intro'],
    [0x64, 'Results'],
    /* ovl_65_UnknownBooStealScene: "Unknown" is the decomp's doubt about the scene, not the steal */
    [0x65, "Boo's steal"],
    [0x7b, 'Mini-game results'],
    [0x80, 'Results'],
]);

/** Mini-Game Island's own screens (ovl_71/72 the island, ovl_77 its finish, ovl_78 its start, ovl_7D a stage's result), where GwQuest is the island's state. */
export const ISLAND_SCREENS: ReadonlySet<number> = new Set([0x71, 0x72, 0x77, 0x78, 0x7d]);
