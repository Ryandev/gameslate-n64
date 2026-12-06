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

/** Pieces placed in a picture; more than it takes is no state the podium leaves. */
export function puzzlePiecesPlaced(bytes: Uint8Array, p: BkPuzzle): number {
    const placed = progressBits(bytes, p.progressFlag, p.widthBits);
    if (placed > p.pieces) throw new Error(`Banjo-Kazooie ${p.name} puzzle holds ${placed} of ${p.pieces} pieces`);
    return placed;
}

/*
 * The codes Cheato gives in the lair (cheato.c sets FILEPROG_AD_CHEATO_BLUEEGGS_UNLOCKED + page),
 * named by number and by what each doubles (item_adjustByDiffWithHud, code_BEF20.c: eggs 100 to
 * 200, red feathers 50 to 100, gold feathers 10 to 20). The code words are the game's text.
 */
export const CHEATO_CODES: ReadonlyArray<{ slug: string; effect: string; progressFlag: number }> = [
    { slug: 'code-1', effect: 'egg capacity', progressFlag: C.FILEPROG_AD_CHEATO_BLUEEGGS_UNLOCKED },
    { slug: 'code-2', effect: 'red feather capacity', progressFlag: C.FILEPROG_AE_CHEATO_REDFEATHERS_UNLOCKED },
    { slug: 'code-3', effect: 'gold feather capacity', progressFlag: C.FILEPROG_AF_CHEATO_GOLDFEATHERS_UNLOCKED },
];

/* the colours' mask when all five are found (jinjo.c tests for it) */
export const ALL_JINJOS_MASK = 0x1f;

/*
 * A Jinjo adds `1 << (marker id + 6)` to the Jinjo item, and the compiled shift (sllv) keeps the
 * low five bits of the amount, so blue (marker 0x5A) is bit 0 and yellow (0x5E) bit 4
 * (__chJinjo_collected, objdump -dr). The item is cleared on every level load
 * (itemscore_levelReset), so it holds this visit's Jinjos only.
 */
const SLLV_MASK = 31;
const jinjo = (slug: string, label: string, marker: number) => ({ slug, label, bit: (marker + 6) & SLLV_MASK });

export const JINJO_COLOURS: ReadonlyArray<{ slug: string; label: string; bit: number }> = [
    jinjo('blue', 'Blue Jinjo', C.MARKER_5A_JINJO_BLUE),
    jinjo('green', 'Green Jinjo', C.MARKER_5B_JINJO_GREEN),
    jinjo('orange', 'Orange Jinjo', C.MARKER_5C_JINJO_ORANGE),
    jinjo('pink', 'Pink Jinjo', C.MARKER_5D_JINJO_PINK),
    jinjo('yellow', 'Yellow Jinjo', C.MARKER_5E_JINJO_YELLOW),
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

export function getForm(id: number) {
    const form = FORMS.find(f => f.id === id);
    if (!form) throw new Error(`Banjo-Kazooie transformation ${id} is not a form`);
    return form;
}

export const noteDoorFlag = (d: BkNoteDoor) => `note_door_${d.notes}`;
export const puzzleCounter = (p: BkPuzzle) => `puzzle_${p.slug}`;
export const cheatoFlag = (slug: string) => `cheato_${slug}`;
export const formFlag = (slug: string) => `form_${slug}`;
export const jinjoCounter = (slug: string) => `jinjo_${slug}`;
