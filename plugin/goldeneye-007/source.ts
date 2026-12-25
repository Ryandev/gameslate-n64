import { guard, guardNotNull, type Bytes, type GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { classifyChrs, readChrs, readPropRoom, type GeChr } from './chrs.js';
import { DIFFICULTIES, HELD_ITEMS, STAGES } from './data.js';
import { OBJECT, PICKUP_TYPES, pickupTaken, takenFlags, walkPropDefs, type PickupRead, type PropDefSlot } from './pickups.js';
import {
    CRITERIA_WITH_RECORD,
    CRITERION_FLAG,
    CRITERION_TAG,
    criterionFlags,
    objectiveReport,
    RUNTIMEBITFLAG_TAGGED,
    TAG,
    UNTRACKED_COUNTER,
    type CriterionRead,
    type GeObjective,
} from './objectives.js';
import { isComplete } from '../leads.js';

/*
 * GoldenEye 007, US (ROM header NGEE, version 0). The n64decomp/007 decompilation (commit c435646)
 * builds this ROM byte-identical (sha1 abe01e4a…); addresses, offsets and constants come from
 * tools/ge-addresses.json through `gameslate-plugin addresses` (C89 probe; sizeof(struct player)
 * checked at 0x2A80, the size init_player_data_ptrs allocates). Every offset read here was also
 * found in the compiled code (README). The probe needs -DAIPARSE (skips chrobjdata.h, whose
 * incomplete-type externs IDO accepts and clang refuses) and -DPLAYERFLAG=s32 (an undeclared
 * prototype parameter); neither touches a layout read here.
 *
 * Solo play only: in multiplayer g_CurrentPlayer cycles through the players each frame.
 */

export const GAME_ID = 'goldeneye-007';

/** What one poll reads. */
export interface GeRaw {
    /** s32 g_StageNum: the loaded stage (LEVELID), LEVELID_TITLE for the menus */
    stageNum: number;
    /** MENU current_menu: MENU_RUN_STAGE while a stage runs */
    menu: number;
    /** GAMEMODE gamemode */
    gameMode: number;
    /** s32 selected_stage: the stage the menus last started (LEVELID) */
    selectedStage: number;
    /** s32 g_SelectedDifficulty (DIFFICULTY), set as the stage starts */
    difficulty: number;
    /** CAMERAMODE g_CameraMode */
    cameraMode: number;
    /** is_ramrom_flag || g_ramromPlayBackFlag: an attract demo replaying */
    demo: boolean;
    /** per solo mission (SP_LEVEL order), a bit per difficulty completed in the selected folder's
     * save; undefined when no folder's save is selected */
    completed: number[] | undefined;
    /** per solo mission (SP_LEVEL order), the save's time field for Agent, Secret Agent and 00
     * Agent in that order (stageTime), from the same folder's save; undefined with `completed` */
    times: GeSavedTime[][] | undefined;
    /** *g_CurrentPlayer, while a solo stage runs */
    bond: GeBond | undefined;
    /** the stage's objectives (objective_ptrs[0..objective_count]), by menu; undefined for a slot
     * no objective was filed under */
    objectives: (GeObjective | undefined)[];
    /** the stage's characters in use (g_ChrSlots), while a solo stage runs; undefined until the
     * stage has set up its table */
    chrs: GeChr[] | undefined;
    /** the stage's placed pickups (pickups.ts) and Bond's prop, while a solo stage runs; undefined
     * until the stage has its setup and Bond his prop */
    pickups?: GePickups;
    /** the objective criteria that keep a record of their own (objectives.ts), read with the
     * pickups */
    criteria?: CriterionRead[];
}

export interface GePickups {
    /** g_CurrentPlayer->prop */
    bondProp: number;
    objects: PickupRead[];
    /** the pickups seen taken since the stage loaded */
    latched: ReadonlySet<number>;
}

export interface GeBond {
    dead: boolean;
    /** f32 bondhealth, bondarmour: 0 to 1 */
    health: number;
    armour: number;
    /** WATCH_ANIMATION_STATE: 0 is the watch closed */
    watch: number;
    /** hands[GUNRIGHT].weaponnum (ITEM_IDS) */
    weapon: number;
    /** hands[GUNLEFT].weaponnum when dual-wielding (> ITEM_FIST) */
    leftWeapon?: number;
    /** the HUD's ammo count: the magazine (none for an item without clip reloads) and the rest;
     * undefined where the HUD shows none */
    ammo: { magazine?: number; reserve: number } | undefined;
    /** prop->pos, vv_theta in degrees, and the room of the stand tile under him (prop->stan->room,
     * the map's floor layers list rooms) */
    position: { x: number; y: number; z: number; headingDeg: number; roomId?: number } | undefined;
}

const stageByLevel = new Map<number, (typeof STAGES)[number]>(STAGES.map(s => [s.level, s]));

/* the boot logos, the gun barrel, the title and the cast roll (the title's idle screen; after
 * the Cuba credits it is the credits' end, below) */
const TITLE_MENUS: ReadonlySet<number> = new Set([
    C.MENU_INVALID,
    C.MENU_LEGAL_SCREEN,
    C.MENU_NINTENDO_LOGO,
    C.MENU_RAREWARE_LOGO,
    C.MENU_EYE_INTRO,
    C.MENU_GOLDENEYE_LOGO,
    C.MENU_DISPLAY_CAST,
]);
/* the debrief folder after a stage: objectives, then times (menu0C, menu0D) */
const DEBRIEF_MENUS: ReadonlySet<number> = new Set([C.MENU_MISSION_FAILED, C.MENU_MISSION_COMPLETE]);

/* The camera modes a solo stage runs in. INTRO, FADESWIRL and SWIRL are the opening;
 * bondviewAdvanceCameraMode moves on to FP. POSEND is an AI-driven cut (the exit cinemas, the
 * in-stage cutscenes), and the death cameras alternate (DEATH_CAM_SP and _MP) until the stage
 * ends. FP_NOINPUT is listed for completeness: bondviewSetCameraMode turns it into FP at once. */
const CUTSCENE_CAMERAS: ReadonlySet<number> = new Set([
    C.CAMERAMODE_INTRO,
    C.CAMERAMODE_FADESWIRL,
    C.CAMERAMODE_SWIRL,
    C.CAMERAMODE_POSEND,
    C.CAMERAMODE_DEATH_CAM_SP,
    C.CAMERAMODE_DEATH_CAM_MP,
    C.CAMERAMODE_FADE_TO_TITLE,
]);
const PLAY_CAMERAS: ReadonlySet<number> = new Set([C.CAMERAMODE_FP, C.CAMERAMODE_FP_NOINPUT]);

/** The stage's location id: the 20 solo missions by name, anything else by number. */
export function stageId(level: number): string {
    return stageByLevel.get(level)?.id ?? `level-${level}`;
}

/** Whether a solo stage is running (not the menus' title stage, not between them). */
const inStage = (raw: GeRaw) =>
    raw.menu === C.MENU_RUN_STAGE && raw.stageNum !== C.LEVELID_TITLE && raw.gameMode !== C.GAMEMODE_MULTI;

/* g_CameraMode isn't reset between stages, so while the next stage loads it still holds the
 * last one's (often FP or POSEND). The new player's prop is NULL (player.c) until
 * bondviewLoadSetupIntroSection allocates it and sets the camera together, so until Bond has a
 * position the stage is loading. NONE is also where the death cameras end. */
function stagePhase(raw: GeRaw): GameState['phase'] {
    if (raw.stageNum === C.LEVELID_CUBA) return 'cutscene';
    if (!raw.bond?.position) return 'loading';
    if (CUTSCENE_CAMERAS.has(raw.cameraMode)) return 'cutscene';
    if (!PLAY_CAMERAS.has(raw.cameraMode)) return 'loading';
    return raw.bond && raw.bond.watch !== C.WATCH_ANIMATION_0x0 ? 'paused' : 'in_stage';
}

function phaseOf(raw: GeRaw): GameState['phase'] {
    if (raw.demo) return 'title';
    if (inStage(raw)) return stagePhase(raw);
    if (raw.gameMode === C.GAMEMODE_MULTI && raw.stageNum !== C.LEVELID_TITLE) return 'in_stage';
    /* a stage has ended or is loading: the menus take over once the title stage is back */
    if (raw.menu === C.MENU_RUN_STAGE) return 'loading';
    if (creditsRoll(raw)) return 'cutscene';
    if (TITLE_MENUS.has(raw.menu)) return 'title';
    return 'menu';
}

/* after the Cuba credits stage the game shows the extended cast roll (front.c, menu_init) */
const creditsRoll = (raw: GeRaw) => raw.menu === C.MENU_DISPLAY_CAST && raw.selectedStage === C.LEVELID_CUBA;

function locationOf(raw: GeRaw): string {
    if (raw.demo) return 'menus';
    if (creditsRoll(raw)) return 'credits';
    if (inStage(raw)) return raw.stageNum === C.LEVELID_CUBA ? 'credits' : stageId(raw.stageNum);
    if (raw.gameMode === C.GAMEMODE_MULTI && raw.stageNum !== C.LEVELID_TITLE) return 'multiplayer';
    if (DEBRIEF_MENUS.has(raw.menu)) return stageId(raw.selectedStage);
    return 'menus';
}

/* Health and armour as the HUD's bars show them, in percent */
const percent = (f: number) => Math.round(Math.max(0, Math.min(1, f)) * 100);

function bondCounters(bond: GeBond): Record<string, number> {
    return {
        health: percent(bond.health),
        armour: percent(bond.armour),
        ...(bond.ammo?.magazine !== undefined ? { ammo: bond.ammo.magazine } : {}),
        ...(bond.ammo ? { ammoReserve: bond.ammo.reserve } : {}),
    };
}

/* the guards and others on the map, beside Bond */
function actorsOf(chrs: readonly GeChr[], stageNum: number): Pick<GameState, 'enemies' | 'npcs'> {
    const actors = classifyChrs(chrs, stageNum);
    const onSide = (side: 'enemy' | 'npc') => actors.filter(a => a.side === side).map(({ side: _side, ...a }) => a);
    return { enemies: onSide('enemy'), npcs: onSide('npc') };
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function geState(raw: GeRaw, asOf: number): GameState {
    const phase = phaseOf(raw);
    const locationId = locationOf(raw);
    const solo = !raw.demo && inStage(raw) && phase !== 'loading';
    const mission = solo || (!raw.demo && DEBRIEF_MENUS.has(raw.menu));
    const bond = solo ? raw.bond : undefined;
    /* a weapon outside ITEM_IDS is hands not set up yet (readBond reads no ammo then), so what
     * Bond holds is unknown; inside, HELD_ITEMS names the weapons (0..ITEM_CAMERA) and the gadgets
     * and mission items after them are real items no slot shows */
    const hands = bond && bond.weapon >= 0 && bond.weapon < C.ITEM_IDS_MAX ? bond : undefined;
    const held = hands ? HELD_ITEMS.find(i => i.value === hands.weapon) : undefined;
    const leftHeld =
        hands && hands.leftWeapon !== undefined && hands.leftWeapon > C.ITEM_FIST
            ? HELD_ITEMS.find(i => i.value === hands.leftWeapon)
            : undefined;
    const heldIds = [...new Set([held, leftHeld].filter(i => i !== undefined).map(i => `item_${i.id}`))];
    const report = solo ? objectiveReport(raw.stageNum, raw.difficulty, raw.objectives) : undefined;
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId,
        ...(mission ? { difficulty: DIFFICULTIES[raw.difficulty]?.id } : {}),
        position: bond?.position ?? null,
        ...(bond && raw.chrs ? actorsOf(raw.chrs, raw.stageNum) : {}),
        /* what Bond holds, in a solo mission with his hands set up: left out elsewhere (not tracked) */
        ...(hands ? { inventory: heldIds, equipped: held ? `item_${held.id}` : null } : {}),
        objectives: report?.objectives ?? {},
        flags: {
            ...report?.flags,
            ...(solo && raw.pickups ? takenFlags(raw.stageNum, raw.difficulty, raw.pickups) : {}),
            ...(solo && raw.criteria ? criterionFlags(raw.stageNum, raw.criteria) : {}),
            ...(bond ? { dead: bond.dead } : {}),
            ...(leftHeld ? { dualWield: true } : {}),
            ...(mission ? { debrief: DEBRIEF_MENUS.has(raw.menu) } : {}),
        },
        counters: {
            ...(bond ? bondCounters(bond) : {}),
            ...(report?.untracked ? { [UNTRACKED_COUNTER]: report.untracked } : {}),
            ...(raw.times && !raw.demo ? bestTimeCounters(raw.times) : {}),
        },
        ...(raw.completed && !raw.demo ? { flagSets: { completed: raw.completed } } : {}),
    };
}

/** A mission's 10-bit best time (seconds; 0 is not completed) from save_data.times, as
 * fileGetSaveStageDifficultyTime unpacks it: one field per difficulty and mission. */
export function stageTime(times: (i: number) => number, sp: number, difficulty: number): number {
    const bit = (difficulty * C.SP_LEVEL_MAX + sp) * 10;
    const i = bit >> 3;
    return (((times(i) << 8) | times(i + 1)) >> (6 - (bit & 7))) & 0x3ff;
}

/* the difficulties the save keeps a time for: Agent, Secret Agent, 00 Agent */
const SAVED_DIFFICULTIES = DIFFICULTIES.filter(d => d.value !== C.DIFFICULTY_007);

/** One mission's time field on one difficulty (stageTime): whole seconds. */
export interface GeSavedTime {
    difficulty: (typeof DIFFICULTIES)[number];
    seconds: number;
}

/** The folder's save (fileGetSaveForFoldernum: the first of slots 1-5 that is in use and holds
 * that folder), as each mission's time field per saved difficulty; undefined for no save. */
export function timesFromSaves(byte: (i: number) => number, folder: number): GeSavedTime[][] | undefined {
    for (let slot = C.SAVESLOT1; slot < C.SAVESLOTRAMROM; slot++) {
        const base = slot * SIZES.save_data;
        const flags = byte(base + O['save_data.completion_bitflags']);
        if ((flags & C.SAVEFLAG_DORESET) !== 0 || (flags & C.SAVEFLAG_FOLDER) !== folder) continue;
        const times = (i: number) => byte(base + O['save_data.times'] + i);
        return STAGES.map(stage => SAVED_DIFFICULTIES.map(difficulty => ({ difficulty, seconds: stageTime(times, stage.sp, difficulty.value) })));
    }
    return undefined;
}

/** A completed-difficulty bitmask (1 << DIFFICULTY) per mission: any time but 0 is completed
 * (fileGetSaveStageCompletedForDifficulty). */
export const completedFromTimes = (times: readonly (readonly GeSavedTime[])[]): number[] =>
    times.map(row => row.reduce<number>((mask, t) => (t.seconds !== 0 ? mask | (1 << t.difficulty.value) : mask), 0));

/* The time field's "completed, no time kept" (file2.c, front.c's literal 0x3FF): completing a
 * harder difficulty, or the all-missions cheat, writes it to an easier one with no time, and
 * fileSetDifficultyStageTime clamps a run of 1023 s or more to it. The Mission Complete debrief shows a Best
 * Time only below it, and none for 0 (not completed): neither is a time. */
const NO_TIME_KEPT = 0x3ff;
const MS_PER_SECOND = 1000;

/** A mission's best time on a difficulty, as its counter id: `best_<mission>_<difficulty>`. */
export const bestTimeCounter = (stage: (typeof STAGES)[number], difficulty: (typeof DIFFICULTIES)[number]) =>
    `best_${stage.id.replaceAll('-', '_')}_${difficulty.id}`;

/** The best times the debrief would show, in ms (the save keeps whole seconds); none for a
 * mission not completed on that difficulty, or completed with no time kept. */
export function bestTimeCounters(times: readonly (readonly GeSavedTime[])[]): Record<string, number> {
    guard(times.length === STAGES.length, () => `GoldenEye 007 read times for ${times.length} missions, not ${STAGES.length}`);
    const counters: Record<string, number> = {};
    times.forEach((row, i) => {
        const stage = STAGES[i];
        guardNotNull(stage, () => `GoldenEye 007 has no mission ${i}`);
        for (const { difficulty, seconds } of row) {
            if (seconds !== 0 && seconds < NO_TIME_KEPT) counters[bestTimeCounter(stage, difficulty)] = seconds * MS_PER_SECOND;
        }
    });
    return counters;
}

const RAM_START = 0x80000000;
const RAM_END = 0x80800000;
const inRam = (pointer: number | null): pointer is number =>
    pointer !== null && pointer >= RAM_START && pointer < RAM_END;

const at = (address: number) => BigInt(address);
const word = (memory: GameMemory, address: number) => memory.read(at(address), 4)?.readInt32BE(0) ?? null;
const pointer = (memory: GameMemory, address: number) =>
    memory.read(at(address), 4)?.readUInt32BE(0) ?? null;

/** What the HUD's ammo counter shows (generate_ammo_total_microcode): nothing for ammo type 0
 * or a HIDE_AMMO_DISPLAY item; for a NO_CLIP_RELOADS item (grenades, mines, throwing knives) one
 * count, held plus the right hand's "magazine" plus the left's when both hold the item; otherwise
 * the magazine and the rounds held. */
export function hudAmmo(stats: { type: number; flags: number }, held: number, right: number, left: number | undefined): GeBond['ammo'] {
    if (stats.type === 0 || (stats.flags & C.WEAPONSTATBITFLAG_HIDE_AMMO_DISPLAY) !== 0) return undefined;
    if ((stats.flags & C.WEAPONSTATBITFLAG_NO_CLIP_RELOADS) !== 0) return { reserve: held + right + (left ?? 0) };
    return { magazine: right, reserve: held };
}

/* The item's WeaponStats (get_ptr_item_statistics: gitem_structs, or default_weaponstats for an
 * item with no model), then ammoheldarr[type]. */
function readAmmo(memory: GameMemory, player: number, hands: { weapon: number; right: number; leftWeapon: number; left: number }): GeBond['ammo'] | null {
    const item = S.gitem_structs + hands.weapon * SIZES.GunModelFileRecord;
    const hasNoModel = word(memory, item + O['GunModelFileRecord.has_no_model']);
    const stats = hasNoModel === 0 ? pointer(memory, item + O['GunModelFileRecord.item_weapon_stats']) : S.default_weaponstats;
    if (hasNoModel === null || !inRam(stats)) return null;
    const type = word(memory, stats + O['WeaponStats.AmmoType']);
    const flags = pointer(memory, stats + O['WeaponStats.BitFlags']);
    if (type === null || flags === null || type < 0 || type >= C.AMMO_SLOTS) return null;
    const held = word(memory, player + O['struct player.ammoheldarr'] + type * 4);
    if (held === null) return null;
    return hudAmmo({ type, flags }, held, hands.right, hands.leftWeapon === hands.weapon ? hands.left : undefined);
}

function readPosition(memory: GameMemory, prop: number | null, headingDeg: number): GeBond['position'] | null {
    if (!inRam(prop)) return undefined;
    const pos = memory.read(at(prop + O['PropRecord.pos']), 12);
    if (!pos) return null;
    const roomId = readPropRoom(memory, prop);
    if (roomId === null) return null;
    return { x: pos.readFloatBE(0), y: pos.readFloatBE(4), z: pos.readFloatBE(8), headingDeg, ...(roomId === undefined ? {} : { roomId }) };
}

/* g_CurrentPlayer is a pointer (4 bytes in the map before g_playerPerm) into the stage's memory
 * pool: read through it only once it lands in RAM. */
function readBond(memory: GameMemory): GeBond | undefined | null {
    const player = pointer(memory, S.g_CurrentPlayer);
    if (!inRam(player)) return undefined;
    const p = memory.read(at(player), SIZES['struct player']);
    if (!p) return null;
    const hand = (i: number, field: 'weaponnum' | 'weapon_ammo_in_magazine') =>
        p.readInt32BE(O[`struct player.hands[0].${field}`] + i * SIZES['struct hand']);
    const weapon = hand(0, 'weaponnum');
    const leftWeapon = hand(1, 'weaponnum');
    const position = readPosition(memory, p.readUInt32BE(O['struct player.prop']), p.readFloatBE(O['struct player.vv_theta']));
    if (position === null) return null;
    /* no prop yet: the stage is still loading and the hands aren't set up */
    const ammo =
        position && weapon >= 0 && weapon < C.ITEM_IDS_MAX
            ? readAmmo(memory, player, {
                  weapon,
                  right: hand(0, 'weapon_ammo_in_magazine'),
                  leftWeapon,
                  left: hand(1, 'weapon_ammo_in_magazine'),
              })
            : undefined;
    if (ammo === null) return null;
    return {
        dead: p.readInt32BE(O['struct player.bonddead']) !== 0,
        health: p.readFloatBE(O['struct player.bondhealth']),
        armour: p.readFloatBE(O['struct player.bondarmour']),
        watch: p.readInt32BE(O['struct player.watch_animation_state']),
        weapon,
        ...(leftWeapon > C.ITEM_FIST && leftWeapon < C.ITEM_IDS_MAX ? { leftWeapon } : {}),
        ammo,
        position,
    };
}

/* A slot no objective was filed under (a gap in the setup's menu numbers) still counts for the
 * game (the watch lists it, the all-complete check waits on it) but names no row or pin: read as
 * undefined, it is reported as not tracked rather than under an id nothing shows. */
function readObjectives(memory: GameMemory): (GeObjective | undefined)[] | null {
    const count = word(memory, S.objective_count);
    const statuses = memory.read(at(S.objectiveStatuses), C.OBJECTIVES_MAX * 4);
    const pointers = memory.read(at(S.objective_ptrs), C.OBJECTIVES_MAX * 4);
    if (count === null || !statuses || !pointers) return null;
    const out: (GeObjective | undefined)[] = [];
    for (let i = 0; i <= Math.min(count, C.OBJECTIVES_MAX - 1); i++) {
        const entry = pointers.readUInt32BE(i * 4);
        if (entry === 0) {
            out.push(undefined);
            continue;
        }
        if (!inRam(entry)) return null;
        const difficulty = memory.read(at(entry + O['struct objective_entry.difficulty']), 1)?.readInt8(0);
        if (difficulty === undefined) return null;
        out.push({ status: statuses.readInt32BE(i * 4), difficulty });
    }
    return out;
}

/* The setup's propdef list is the file as loaded: walk it once per stage and load (a 4 KB read at
 * a time), then read only the pickups' records each poll. */
const PROPDEF_CHUNK_BYTES = 0x1000;
/* ObjectRecord up to runtime_bitflags, the last field read */
const OBJECT_READ_BYTES = OBJECT.runtimeBitflags + 4;

function walkRamPropDefs(memory: GameMemory, base: number): PropDefSlot[] | null {
    const chunks = new Map<number, Bytes>();
    return walkPropDefs(off => {
        const typeAt = off + O['PropDefHeaderRecord.type'];
        const first = typeAt - (typeAt % PROPDEF_CHUNK_BYTES);
        let chunk = chunks.get(first);
        if (!chunk) {
            const bytes = Math.min(PROPDEF_CHUNK_BYTES, RAM_END - (base + first));
            chunk = bytes > 0 ? (memory.read(at(base + first), bytes) ?? undefined) : undefined;
            if (!chunk) return null;
            chunks.set(first, chunk);
        }
        return typeAt - first < chunk.length ? chunk.readUInt8(typeAt - first) : null;
    });
}

/** A pickup's slot with its record as the stage loaded it: obj and pad tell a record weaponCreate
 * reused, and flags2 is the setup's (a reused record's is the new weapon's). */
interface PickupSlot extends PropDefSlot {
    obj: number;
    pad: number;
    flags2: number;
}

/** A criterion with a record: where its flag is, or for DESTROY_OBJECT where the tag that
 * names its target is (undefined: no tag has its id, so objFindByTagId finds nothing). */
type CriterionSlot = { index: number; flagAt: number } | { index: number; tagAt: number | undefined };

/** One stage visit's pickups: their slots, and those seen taken (taken stays taken); and the
 * objective criteria with records. */
interface PickupVisit {
    key: string;
    slots: PickupSlot[];
    latched: Set<number>;
    criteria: CriterionSlot[];
}

export interface PickupVisits {
    current: PickupVisit | undefined;
}

function walkPickups(memory: GameMemory, base: number, walked: readonly PropDefSlot[]): PickupSlot[] | null {
    const slots: PickupSlot[] = [];
    for (const slot of walked.filter(s => PICKUP_TYPES.has(s.type))) {
        const o = memory.read(at(base + slot.at), OBJECT_READ_BYTES);
        if (!o) return null;
        slots.push({ ...slot, obj: o.readUInt16BE(OBJECT.obj), pad: o.readUInt16BE(OBJECT.pad), flags2: o.readUInt32BE(OBJECT.flags2) });
    }
    return slots;
}

/* The criteria with records, each DESTROY_OBJECT with the tag objFindByTagId would find: the tag
 * list is built by prepending as the setup loads (set_parent_cur_tag_entry), so the last tag in
 * the file with the id. */
function walkCriteria(memory: GameMemory, base: number, walked: readonly PropDefSlot[]): CriterionSlot[] | null {
    const tagAtById = new Map<number, number>();
    for (const slot of walked.filter(s => s.type === C.PROPDEF_TAG)) {
        const id = memory.read(at(base + slot.at + TAG.id), 2);
        if (!id) return null;
        tagAtById.set(id.readUInt16BE(0), base + slot.at);
    }
    const out: CriterionSlot[] = [];
    for (const slot of walked.filter(s => CRITERIA_WITH_RECORD.has(s.type))) {
        const flagOffset = CRITERION_FLAG[slot.type];
        if (flagOffset !== undefined) {
            out.push({ index: slot.index, flagAt: base + slot.at + flagOffset });
            continue;
        }
        const ref = word(memory, base + slot.at + CRITERION_TAG);
        if (ref === null) return null;
        out.push({ index: slot.index, tagAt: tagAtById.get(ref & 0xffff) });
    }
    return out;
}

/* ObjectRecord up to maxdamage, the last field a target's health reads */
const TARGET_READ_BYTES = OBJECT.maxdamage + 4;

type Target = NonNullable<(CriterionRead & { kind: 'destroy' })['target']>;

/* the tagged object as objFindByTagId finds it, with what objIsHealthy reads; undefined for none
 * (no tag, no object, or one not marked tagged) */
function readTarget(memory: GameMemory, tagAt: number | undefined): Target | undefined | null {
    if (tagAt === undefined) return undefined;
    const object = pointer(memory, tagAt + TAG.taggedObject);
    if (object === null || (object !== 0 && !inRam(object))) return null;
    if (object === 0) return undefined;
    const o = memory.read(at(object), TARGET_READ_BYTES);
    if (!o) return null;
    if ((o.readUInt32BE(OBJECT.runtimeBitflags) & RUNTIMEBITFLAG_TAGGED) === 0) return undefined;
    return { prop: o.readUInt32BE(OBJECT.prop), state: o.readUInt8(OBJECT.state), maxdamage: o.readFloatBE(OBJECT.maxdamage) };
}

function readCriterion(memory: GameMemory, slot: CriterionSlot): CriterionRead | null {
    if ('flagAt' in slot) {
        const flag = word(memory, slot.flagAt);
        return flag === null ? null : { index: slot.index, kind: 'flag', flag };
    }
    const target = readTarget(memory, slot.tagAt);
    if (target === null) return null;
    return { index: slot.index, kind: 'destroy', ...(target ? { target } : {}) };
}

function readPickup(memory: GameMemory, base: number, slot: PickupSlot): PickupRead | null {
    const o = memory.read(at(base + slot.at), OBJECT_READ_BYTES);
    if (!o) return null;
    const prop = o.readUInt32BE(OBJECT.prop);
    if (prop !== 0 && !inRam(prop)) return null;
    const parent = prop !== 0 ? pointer(memory, prop + O['PropRecord.parent']) : undefined;
    if (parent === null) return null;
    return {
        index: slot.index,
        flags2: slot.flags2,
        prop,
        model: o.readUInt32BE(OBJECT.model),
        runtimeBitflags: o.readUInt32BE(OBJECT.runtimeBitflags),
        reused: o.readUInt16BE(OBJECT.obj) !== slot.obj || o.readUInt16BE(OBJECT.pad) !== slot.pad,
        ...(parent !== undefined ? { parent } : {}),
    };
}

/* The pickups' records through g_CurrentSetup.propDefs (prop.c rebases it onto the loaded file),
 * and each held one's prop->parent; undefined (ending the visit) until the stage has its setup
 * and Bond his prop.
 * Waiting for Bond's prop also means the tags are set: a load runs reset_play_data_ptrs
 * (g_CurrentPlayer NULL) and initBONDdataforPlayer (prop NULL) before lvlStageLoad, which runs
 * proplvreset2 (the setup rebased, each tag's TaggedObject and RUNTIMEBITFLAG_TAGGED set) before
 * bondviewLoadSetupIntroSection allocates the prop (boss.c, lv.c, bondview_r.c), so a destroy
 * target isn't read as done from a tag not yet filled in. */
function readPickups(
    memory: GameMemory,
    stageNum: number,
    visits: PickupVisits,
): { pickups: GePickups; criteria: CriterionRead[] } | undefined | null {
    const base = pointer(memory, S.g_CurrentSetup + O['stagesetup.propDefs']);
    const player = pointer(memory, S.g_CurrentPlayer);
    const bondProp = inRam(player) ? pointer(memory, player + O['struct player.prop']) : 0;
    if (bondProp === null) return null;
    if (!inRam(base) || !inRam(bondProp)) {
        visits.current = undefined;
        return undefined;
    }
    const key = `${stageNum}:${base}`;
    if (visits.current?.key !== key) {
        const walked = walkRamPropDefs(memory, base);
        const slots = walked && walkPickups(memory, base, walked);
        const criteria = walked && walkCriteria(memory, base, walked);
        if (!slots || !criteria) return null;
        visits.current = { key, slots, latched: new Set(), criteria };
    }
    const visit = visits.current;
    const objects: PickupRead[] = [];
    for (const slot of visit.slots) {
        const o = readPickup(memory, base, slot);
        if (!o) return null;
        objects.push(o);
    }
    const criteria: CriterionRead[] = [];
    for (const slot of visit.criteria) {
        const c = readCriterion(memory, slot);
        if (!c) return null;
        criteria.push(c);
    }
    for (const o of objects) if (pickupTaken(o, bondProp) === true) visit.latched.add(o.index);
    return { pickups: { bondProp, objects, latched: new Set(visit.latched) }, criteria };
}

/* a folder with no save is neither completed nor timed */
const savedProgress = (times: GeSavedTime[][] | undefined): Pick<GeRaw, 'completed' | 'times'> =>
    times ? { completed: completedFromTimes(times), times } : { completed: undefined, times: undefined };

function readRaw(memory: GameMemory, pickupVisits: PickupVisits): GeRaw | null {
    const values = {
        stageNum: word(memory, S.g_StageNum),
        menu: word(memory, S.current_menu),
        gameMode: word(memory, S.gamemode),
        selectedStage: word(memory, S.selected_stage),
        folder: word(memory, S.selected_folder_num),
        difficulty: word(memory, S.g_SelectedDifficulty),
        cameraMode: word(memory, S.g_CameraMode),
        ramrom: word(memory, S.is_ramrom_flag),
        playback: word(memory, S.g_ramromPlayBackFlag),
    };
    const saves = memory.read(at(S.saves), C.SAVESLOTMAX * SIZES.save_data);
    /* a half-read state is no state */
    if (!saves || !isComplete(values)) return null;
    const running = values.menu === C.MENU_RUN_STAGE && values.stageNum !== C.LEVELID_TITLE;
    const solo = running && values.gameMode !== C.GAMEMODE_MULTI;
    const bond = solo ? readBond(memory) : undefined;
    const objectives = solo ? readObjectives(memory) : [];
    const chrs = solo ? readChrs(memory) : undefined;
    /* a failed read leaves the visit as it was: only a read that finds the game off a solo stage
     * (or loading) ends it */
    if (bond === null || objectives === null || chrs === null) return null;
    const setup = solo && bond?.position ? readPickups(memory, values.stageNum, pickupVisits) : undefined;
    if (setup === null) return null;
    /* a reload sets every pickup up again */
    if (setup === undefined) pickupVisits.current = undefined;
    return {
        stageNum: values.stageNum,
        menu: values.menu,
        gameMode: values.gameMode,
        selectedStage: values.selectedStage,
        difficulty: values.difficulty,
        cameraMode: values.cameraMode,
        demo: values.ramrom !== 0 || values.playback !== 0,
        ...savedProgress(timesFromSaves(i => saves.readUInt8(i), values.folder)),
        bond,
        objectives,
        chrs,
        ...(setup ? { pickups: setup.pickups, criteria: setup.criteria } : {}),
    };
}

export const geSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'map_2d', 'inventory', 'objectives', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NGEE.0', { region: 'ge007-us (decomp, matching sha1)' }]]),
    executableHints: [],
    createSession: memory => {
        const pickupVisits: PickupVisits = { current: undefined };
        return {
            poll: () => {
                const raw = readRaw(memory, pickupVisits);
                return raw ? geState(raw, Date.now()) : null;
            },
            close: () => undefined,
        };
    },
};
