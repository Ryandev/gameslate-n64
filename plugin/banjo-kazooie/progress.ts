/*! Derived from banjo.decomp/banjo-kazooie (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import { CONSTANTS as C } from './addresses.js';

/*
 * What the lair keeps in the save's progress bits (gFileProgressFlags, fileProgressFlag_get), and
 * the two live values beside them: the Jinjos found this visit and Mumbo's transformation. Every
 * flag index is its enums.h value (file_progress_e) through `gameslate-plugin addresses`; the
 * costs and field widths are the decomp's tables, which sit in the lair overlay's .data where no
 * header declares them.
 */

/** The progress bits: index / 8 is the byte, index & 7 the bit (bitfieldarray_getBit). */
export function progressBit(bytes: Uint8Array, index: number): boolean {
    const byte = bytes[index >>> 3];
    if (byte === undefined) throw new Error(`Banjo-Kazooie progress bit ${index} is past ${bytes.length} bytes`);
    return ((byte >>> (index & 7)) & 1) === 1;
}

/** A field of `width` bits from `index` up, its first bit lowest (bitfieldarray_getNBits). */
export function progressBits(bytes: Uint8Array, index: number, width: number): number {
    let value = 0;
    for (let i = 0; i < width; i++) value |= (progressBit(bytes, index + i) ? 1 : 0) << i;
    return value;
}

export interface BkNoteDoor {
    /** notes it asks for: note_door_cost_data */
    notes: number;
    /** set when it opens: chnotedoor_update, FILEPROG_39_CCW_OPEN + door */
    progressFlag: number;
}

const door = (notes: number, progressFlag: number): BkNoteDoor => ({ notes, progressFlag });

export const NOTE_DOORS: readonly BkNoteDoor[] = [
    door(50, C.FILEPROG_3A_NOTE_DOOR_50_OPEN),
    door(180, C.FILEPROG_3B_NOTE_DOOR_180_OPEN),
    door(260, C.FILEPROG_3C_NOTE_DOOR_260_OPEN),
    door(350, C.FILEPROG_3D_NOTE_DOOR_350_OPEN),
    door(450, C.FILEPROG_3E_NOTE_DOOR_450_OPEN),
    door(640, C.FILEPROG_3F_NOTE_DOOR_640_OPEN),
    door(765, C.FILEPROG_40_NOTE_DOOR_765_OPEN),
    door(810, C.FILEPROG_41_NOTE_DOOR_810_OPEN),
    door(828, C.FILEPROG_42_NOTE_DOOR_828_OPEN),
    door(846, C.FILEPROG_43_NOTE_DOOR_846_OPEN),
    door(864, C.FILEPROG_44_NOTE_DOOR_864_OPEN),
    door(882, C.FILEPROG_45_NOTE_DOOR_882_OPEN),
];

export interface BkPuzzle {
    slug: string;
    name: string;
    /** jiggies the picture takes; it is complete when that many are placed
     * (jigsawPicture_isJigsawPictureComplete) */
    pieces: number;
    /** the placed count's field: its first bit and width */
    progressFlag: number;
    widthBits: number;
    /** a bonus picture rather than one that opens a world or the final door */
    bonus?: true;
}

const puzzle = (slug: string, name: string, pieces: number, widthBits: number, progressFlag: number, more: { bonus?: true } = {}): BkPuzzle => ({
    slug,
    name,
    pieces,
    widthBits,
    progressFlag,
    ...more,
});

/* PICTURE_INFO, in its order */
export const PUZZLES: readonly BkPuzzle[] = [
    puzzle('mm', "Mumbo's Mountain", 1, 1, C.FILEPROG_5D_MM_PUZZLE_PIECES_PLACED),
    puzzle('ttc', 'Treasure Trove Cove', 2, 2, C.FILEPROG_5E_TTC_PUZZLE_PIECES_PLACED),
    puzzle('cc', "Clanker's Cavern", 5, 3, C.FILEPROG_60_CC_PUZZLE_PIECES_PLACED),
    puzzle('bgs', 'Bubblegloop Swamp', 7, 3, C.FILEPROG_63_BGS_PUZZLE_PIECES_PLACED),
    puzzle('fp', 'Freezeezy Peak', 8, 4, C.FILEPROG_66_FP_PUZZLE_PIECES_PLACED),
    puzzle('gv', "Gobi's Valley", 9, 4, C.FILEPROG_6A_GV_PUZZLE_PIECES_PLACED),
    puzzle('mmm', 'Mad Monster Mansion', 10, 4, C.FILEPROG_6E_MMM_PUZZLE_PIECES_PLACED),
    puzzle('rbb', 'Rusty Bucket Bay', 12, 4, C.FILEPROG_72_RBB_PUZZLE_PIECES_PLACED),
    puzzle('ccw', 'Click Clock Wood', 15, 4, C.FILEPROG_76_CCW_PUZZLE_PIECES_PLACED),
    puzzle('dog', 'Door of Grunty', 25, 5, C.FILEPROG_7A_DOG_PUZZLE_PIECES_PLACED),
    puzzle('double-health', 'Double health', 4, 3, C.FILEPROG_7F_DOUBLE_HEALTH_PUZZLE_PIECES_PLACED, { bonus: true }),
];

/** Pieces placed in a picture, as the save holds them: more than it takes is a hacked save's,
    shown as it is (fail-loud.md, "The game's own value"). */
export function puzzlePiecesPlaced(bytes: Uint8Array, p: BkPuzzle): number {
    return progressBits(bytes, p.progressFlag, p.widthBits);
}

/*
 * The codes Cheato gives in the lair (cheato.c sets FILEPROG_AD_CHEATO_BLUEEGGS_UNLOCKED + page),
 * and the same code entered at Treasure Trove Cove's sandcastle (castle.c, through
 * showProgressFlagDialog, sets FILEPROG_BE_CHEATO_BLUEEGGS + code - 1), which is what doubles the
 * capacity: item_adjustByDiffWithHud (code_BEF20.c) caps eggs at 200 rather than 100, red feathers
 * at 100 rather than 50 and gold feathers at 20 rather than 10 while the entered bit is set. Named
 * by number and by what each doubles; the code words are the game's text.
 */
export interface BkCheatoCode {
    slug: string;
    effect: string;
    /** given by Cheato */
    progressFlag: number;
    /** entered at the sandcastle */
    enteredFlag: number;
    /** the counter of what it doubles, its label, and its capacity's label (`capacityCounter`) */
    counter: 'eggs' | 'redFeathers' | 'goldFeathers';
    label: string;
    capacityLabel: string;
    /** what the item can be carried up to before the code is entered; doubled once it is */
    capacity: number;
}

export const CHEATO_CODES: readonly BkCheatoCode[] = [
    {
        slug: 'code-1',
        effect: 'egg capacity',
        progressFlag: C.FILEPROG_AD_CHEATO_BLUEEGGS_UNLOCKED,
        enteredFlag: C.FILEPROG_BE_CHEATO_BLUEEGGS,
        counter: 'eggs',
        label: 'Eggs',
        capacityLabel: 'Egg capacity',
        capacity: 100,
    },
    {
        slug: 'code-2',
        effect: 'red feather capacity',
        progressFlag: C.FILEPROG_AE_CHEATO_REDFEATHERS_UNLOCKED,
        enteredFlag: C.FILEPROG_BF_CHEATO_REDFEATHERS,
        counter: 'redFeathers',
        label: 'Red feathers',
        capacityLabel: 'Red feather capacity',
        capacity: 50,
    },
    {
        slug: 'code-3',
        effect: 'gold feather capacity',
        progressFlag: C.FILEPROG_AF_CHEATO_GOLDFEATHERS_UNLOCKED,
        enteredFlag: C.FILEPROG_C0_CHEATO_GOLDFEATHERS,
        counter: 'goldFeathers',
        label: 'Gold feathers',
        capacityLabel: 'Gold feather capacity',
        capacity: 10,
    },
];

/*
 * Each world's entrance, open for good: when a lobby loads with the world's picture finished,
 * its entrance actor sets FILEPROG_31_MM_OPEN + world (lairspawnqueue.c, the entrance doors'
 * case of each ACTOR_2xx_*_ENTRANCE), after the opening cutscene. The sandcastle's world cheats
 * set the same bits (castle.c). In PUZZLES' order, which is the bits' order.
 */
export const WORLD_ENTRANCES: ReadonlyArray<{ slug: string; progressFlag: number }> = [
    { slug: 'mm', progressFlag: C.FILEPROG_31_MM_OPEN },
    { slug: 'ttc', progressFlag: C.FILEPROG_32_TTC_OPEN },
    { slug: 'cc', progressFlag: C.FILEPROG_33_CC_OPEN },
    { slug: 'bgs', progressFlag: C.FILEPROG_34_BGS_OPEN },
    { slug: 'fp', progressFlag: C.FILEPROG_35_FP_OPEN },
    { slug: 'gv', progressFlag: C.FILEPROG_36_GV_OPEN },
    { slug: 'mmm', progressFlag: C.FILEPROG_37_MMM_OPEN },
    { slug: 'rbb', progressFlag: C.FILEPROG_38_RBB_OPEN },
    { slug: 'ccw', progressFlag: C.FILEPROG_39_CCW_OPEN },
];

/*
 * What Banjo opens in the lair that changes the way through it, each a save bit that stays set,
 * labelled from where the game sets it: a switch's cutscene (lairspawnqueue.c's grates and pipes;
 * the water and jump-pad switches through func_802D6114 once their cutscene's map change ends,
 * marker.c), a breakable object (code_4C020_breakableObjectSfx), or the crypt's lid and gate.
 * The third water switch's level (FILEPROG_27) drains after 30 seconds or on leaving its rooms
 * (func_802D5260), so it isn't progress.
 */
export const LAIR_ROUTES: ReadonlyArray<{ slug: string; title: string; progressFlag: number }> = [
    { slug: 'grate-bgs-puzzle', title: 'Grate to the Bubblegloop Swamp puzzle opened', progressFlag: C.FILEPROG_1E_LAIR_GRATE_TO_BGS_PUZZLE_OPEN },
    { slug: 'cc-pipe-1', title: "Clanker's Cavern lobby pipe 1 raised", progressFlag: C.FILEPROG_1F_CC_LOBBY_PIPE_1_RAISED },
    { slug: 'cc-pipe-2', title: "Clanker's Cavern lobby pipe 2 raised", progressFlag: C.FILEPROG_20_CC_LOBBY_PIPE_2_RAISED },
    { slug: 'cc-pipe-3', title: "Clanker's Cavern lobby pipe 3 raised", progressFlag: C.FILEPROG_21_CC_LOBBY_PIPE_3_RAISED },
    { slug: 'water-level-1', title: 'Lair water raised by the first switch', progressFlag: C.FILEPROG_23_LAIR_WATER_LEVEL_1 },
    { slug: 'water-level-2', title: 'Lair water raised by the second switch', progressFlag: C.FILEPROG_25_LAIR_WATER_LEVEL_2 },
    { slug: 'grate-water-switch-3', title: 'Grate to the third water switch broken', progressFlag: C.FILEPROG_CD_GRATE_TO_WATER_SWITCH_3_OPEN },
    { slug: 'grate-rbb-puzzle', title: 'Grate to the Rusty Bucket Bay puzzle broken', progressFlag: C.FILEPROG_C2_GRATE_TO_RBB_PUZZLE_OPEN },
    { slug: 'grate-mmm-puzzle', title: 'Grate between the Mad Monster Mansion and Rusty Bucket Bay puzzles broken', progressFlag: C.FILEPROG_CE_GRATE_TO_MMM_PUZZLE_OPEN },
    { slug: 'ccw-podium', title: 'Click Clock Wood puzzle podium raised', progressFlag: C.FILEPROG_54_CCW_PUZZLE_PODIUM_ACTIVE },
    { slug: 'shock-jump-pad', title: 'Shock jump pad switched on', progressFlag: C.FILEPROG_C7_LAIR_JUMP_PAD_ACTIVE },
    { slug: 'wall-wading-boots', title: 'Brick wall to the wading boots broken', progressFlag: C.FILEPROG_C8_LAIR_BRICKWALL_TO_WADINGBOOTS_BROKEN },
    { slug: 'wall-shock-jump-pad', title: 'Brick wall to the shock jump pad broken', progressFlag: C.FILEPROG_C9_LAIR_BRICKWALL_TO_SHOCKJUMP_PAD_BROKEN },
    { slug: 'cobweb-flight-pad', title: 'Cobweb over the flight pad broken', progressFlag: C.FILEPROG_CB_LAIR_COBWEB_OVER_FLIGHTPAD_BROKEN },
    { slug: 'cobweb-green-cauldron', title: 'Cobweb over the green cauldron broken', progressFlag: C.FILEPROG_CC_LAIR_COBWEB_OVER_GREEN_CAULDRON_BROKEN },
    { slug: 'cobweb-wall-cauldron', title: 'Cobweb wall before a warp cauldron broken', progressFlag: C.FILEPROG_CA_COBWEB_BLOCKING_PURPLE_CAULDRON_BROKEN },
    { slug: 'ice-ball-cheato', title: 'Ice ball in front of Cheato broken', progressFlag: C.FILEPROG_C3_ICE_BALL_TO_CHEATO_BROKEN },
    { slug: 'crypt-gate', title: 'Crypt gate broken', progressFlag: C.FILEPROG_A5_LAIR_CRYPT_GATE_OPEN },
    { slug: 'crypt-coffin', title: 'Crypt coffin lid opened', progressFlag: C.FILEPROG_9E_CRYPT_COFFIN_LID_OPEN },
];

/*
 * The Door of Grunty, open for good: its door actor sets FILEPROG_E2 when its map loads with the
 * picture finished (lairspawnqueue.c), and the picture's cutscene sets it directly
 * (func_802D5178, code_4C020.c).
 */
export const DOOR_OF_GRUNTY_FLAG = C.FILEPROG_E2_DOOR_OF_GRUNTY_OPEN;

/*
 * The warp cauldrons, two to a pair: each sets FILEPROG_49 + (its setup selector - 1) once Banjo
 * wakes it (cauldron.c, chWarpCauldron_getFileProgressFlagIndex), and one warps to its partner
 * (selector - 1 xor 1) only once that one is awake too (marker.c). cauldron.c's tint table has a
 * fifth row, for selectors 7 and 8 (FILEPROG_4F, FILEPROG_50), but no setup file places a
 * cauldron with either (map.test.ts's ROM census), so the game has four pairs. Pairs are
 * numbered, not coloured: the enum's colour names haven't been checked against the game.
 */
export const CAULDRON_PAIRS: ReadonlyArray<{ slug: string; progressFlags: readonly [number, number] }> = [
    { slug: 'pair-1', progressFlags: [C.FILEPROG_49_PINK_CAULDRON_1_ACTIVE, C.FILEPROG_4A_PINK_CAULDRON_2_ACTIVE] },
    { slug: 'pair-2', progressFlags: [C.FILEPROG_4B_GREEN_CAULDRON_1_ACTIVE, C.FILEPROG_4C_GREEN_CAULDRON_2_ACTIVE] },
    { slug: 'pair-3', progressFlags: [C.FILEPROG_4D_RED_CAULDRON_1_ACTIVE, C.FILEPROG_4E_RED_CAULDRON_2_ACTIVE] },
    { slug: 'pair-4', progressFlags: [C.FILEPROG_51_YELLOW_CAULDRON_1_ACTIVE, C.FILEPROG_52_YELLOW_CAULDRON_2_ACTIVE] },
];

/*
 * A Jinjo adds `1 << (marker id + 6)` to the Jinjo item, and the compiled shift (sllv) keeps the
 * low five bits of the amount, so blue (marker 0x5A) is bit 0 and yellow (0x5E) bit 4
 * (__chJinjo_collected, objdump -dr). The item is cleared on every level load
 * (itemscore_levelReset), so it holds this visit's Jinjos only.
 */
const SLLV_MASK = 31;
const jinjo = (slug: string, label: string, marker: number, actor: number) => ({ slug, label, bit: (marker + 6) & SLLV_MASK, actor });

/* each colour's actor is the one its ActorInfo pairs with its marker (chJinjoBlue and the rest, jinjo.c) */
export const JINJO_COLOURS: ReadonlyArray<{ slug: string; label: string; bit: number; actor: number }> = [
    jinjo('blue', 'Blue Jinjo', C.MARKER_5A_JINJO_BLUE, C.ACTOR_60_JINJO_BLUE),
    jinjo('green', 'Green Jinjo', C.MARKER_5B_JINJO_GREEN, C.ACTOR_62_JINJO_GREEN),
    jinjo('orange', 'Orange Jinjo', C.MARKER_5C_JINJO_ORANGE, C.ACTOR_5F_JINJO_ORANGE),
    jinjo('pink', 'Pink Jinjo', C.MARKER_5D_JINJO_PINK, C.ACTOR_61_JINJO_PINK),
    jinjo('yellow', 'Yellow Jinjo', C.MARKER_5E_JINJO_YELLOW, C.ACTOR_5E_JINJO_YELLOW),
];

/** Banjo's form (transformation_e): Banjo himself, Mumbo's five, and the washing machine. */
export const FORMS: ReadonlyArray<{ slug: string; label: string; id: number }> = [
    { slug: 'banjo', label: 'Banjo', id: C.TRANSFORM_1_BANJO },
    { slug: 'termite', label: 'the termite', id: C.TRANSFORM_2_TERMITE },
    { slug: 'pumpkin', label: 'the pumpkin', id: C.TRANSFORM_3_PUMPKIN },
    { slug: 'walrus', label: 'the walrus', id: C.TRANSFORM_4_WALRUS },
    { slug: 'crocodile', label: 'the crocodile', id: C.TRANSFORM_5_CROC },
    { slug: 'bee', label: 'the bee', id: C.TRANSFORM_6_BEE },
    { slug: 'washing-machine', label: 'the washing machine', id: C.TRANSFORM_7_WISHWASHY },
];

export const isTransformed = (form: { id: number }) => form.id !== C.TRANSFORM_1_BANJO;

export const findForm = (id: number) => FORMS.find(f => f.id === id);

export function getForm(id: number) {
    const form = findForm(id);
    if (!form) throw new Error(`Banjo-Kazooie transformation ${id} is not a form`);
    return form;
}

export const noteDoorFlag = (d: BkNoteDoor) => `note_door_${d.notes}`;
export const puzzleCounter = (p: BkPuzzle) => `puzzle_${p.slug}`;
export const cheatoFlag = (slug: string) => `cheato_${slug}`;
/** the counter holding what a code's item can be carried up to */
export const capacityCounter = (c: BkCheatoCode) => `${c.counter}Max`;
export const cheatoEnteredFlag = (slug: string) => `cheato_entered_${slug}`;
export const worldOpenFlag = (slug: string) => `world_open_${slug}`;
export const lairRouteFlag = (slug: string) => `lair_${slug}`;
export const cauldronFlag = (pair: string, which: number) => `cauldron_${pair}_${which + 1}`;
export const DOOR_OF_GRUNTY_OPEN = 'door_of_grunty_open';
export const formFlag = (slug: string) => `form_${slug}`;
/** the counter holding a transformation that names no form (a hacked save's), raw */
export const RAW_FORM_COUNTER = 'rawForm';
export const jinjoCounter = (slug: string) => `jinjo_${slug}`;
