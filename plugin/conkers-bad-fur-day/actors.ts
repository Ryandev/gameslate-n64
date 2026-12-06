/*! Derived from sholdee/conker-decomp (MIT, Copyright (c) 2026 sholdee); see THIRD_PARTY_NOTICES.md */
import type { Bytes, EnemyActor, NpcActor } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';

/*
 * The live actors: movement_obj (game/Actor/Movement/movement.c), a fixed array of ACTOR_SLOTS
 * Actors. A slot is in use while its `type` isn't ACTOR_TYPE_NONE. actor_alloc takes the first
 * free slot in place and actor_remove clears the slot (actor_clearSlot), so an actor keeps its
 * slot for life; only actor_swapSlots moves one, and it swaps two players (mpgame.c's takeover).
 * The slot's occupant changes when a removed actor's slot is reused, so a dot is keyed by its slot
 * and the spawn record it came from (`listpos`, 0xFF for an actor the code spawned).
 *
 * What an actor is: `character_type`, the model id (enum CharacterType), 0xFF for none. A spawn
 * (collision_spawnObject) clears the slot, which sets 0xFF, then sets `type` and the position,
 * and only then the model (collision_setObjectModel); a removal clears from `type` up. So a poll
 * mid-spawn or mid-removal sees an unnamed model or a free slot: never a named actor at a stale
 * place. Players (playernumber not 0xFF: the first gPlayerCount slots) are left out; Conker is
 * `position`.
 */

/* actor_clearSlot's "no model" */
const NO_MODEL = 0xff;
/* actor_clearSlot's "not a player" */
const NOT_A_PLAYER = 0xff;
/* collision_spawnObject's "not from a spawn record" */
const NO_SPAWN_RECORD = 0xff;
const BINARY_ANGLE_TURN = 65536;
/* samples tried in one poll before its actors are left unknown */
const ACTOR_READ_ATTEMPTS = 3;
/* polls in a row whose every sample was impossible, after which it's no tear but a wrong read */
const ODD_POLLS_BEFORE_THROW = 3;

/** One used slot of movement_obj. */
export interface ConkerActorSlot {
    slot: number;
    /** Actor.character_type, the model id */
    model: number;
    playerNumber: number;
    /** Actor.listpos: the spawn record it came from, 0xFF for none */
    spawnRecord: number;
    x: number;
    y: number;
    z: number;
    /** Actor.langle, a binary angle, 65536 to the turn */
    facing: number;
}

/*
 * The characters shown on the map, by model, split by their part in the story; names only, the
 * decomp's (enum CharacterType), with a model group (gCharacterTypeGroups, spawnpoint.c) under its
 * first member's name. Everything else the array holds (props, crates, cash, weapons, vehicles,
 * effects, logos) is left out, and so are models whose part isn't clear from their name.
 */
export const ENEMIES: ReadonlyMap<number, string> = new Map([
    [C.MODEL_WASP, 'Wasp'],
    [C.MODEL_WASP_WAYNE, 'Wasp'],
    [C.MODEL_LARGE_WASP, 'Wasp'],
    [C.MODEL_THIN_WASP, 'Wasp'],
    [C.MODEL_BULLFISH_BRUTE, 'Bullfish'],
    [C.MODEL_CATFISH, 'Catfish'],
    [C.MODEL_WEASEL_GUARD_TALL_VARIANT, 'Weasel guard'],
    [C.MODEL_WEASEL_GUARD_SHORT_SHIELD_VARIANT, 'Weasel guard'],
    [C.MODEL_WEASEL_BLACK_HELMET_AND_UNIFORM, 'Weasel guard'],
    [C.MODEL_WEASEL_PATTERNED_SHIRT, 'Weasel'],
    [C.MODEL_UGA_BUGA_BLUE_HEADGEAR, 'Uga Buga caveman'],
    [C.MODEL_UGA_BUGA_RED_TUNIC, 'Uga Buga caveman'],
    [C.MODEL_UGA_BUGA_SUNGLASSES, 'Uga Buga caveman'],
    [C.MODEL_BULL, 'Bull'],
    [C.MODEL_TNT_IMP, 'TNT imp'],
    [C.MODEL_FIRE_IMP, 'Fire imp'],
    [C.MODEL_EXTINGUISHED_FIRE_IMP, 'Fire imp'],
    [C.MODEL_FLAMETHROWER_IMP, 'Flamethrower imp'],
    [C.MODEL_HAYBOT_COMBAT_EYE, 'Haybot'],
    [C.MODEL_HAYBOT_COMBAT_ARMOR, 'Haybot'],
    [C.MODEL_ROBO_SPIDER, 'Robo spider'],
    [C.MODEL_BAT_BROWN, 'Bat'],
    [C.MODEL_ENEMY_BAT, 'Bat'],
    [C.MODEL_RAPTOR, 'Raptor'],
    [C.MODEL_RAPTOR_RED, 'Raptor'],
    [C.MODEL_BUGA_THE_KNUT, 'Buga the Knut'],
    [C.MODEL_TEDIZ, 'Tediz'],
    [C.MODEL_TEDIZ_AMMUNITION_BELT, 'Tediz'],
    [C.MODEL_TEDIZ_VARIANT_1, 'Tediz'],
    [C.MODEL_TEDIZ_VARIANT_2, 'Tediz'],
    [C.MODEL_TEDIZ_VARIANT_3, 'Tediz'],
    [C.MODEL_TEDIZ_DOCTOR, 'Tediz'],
    [C.MODEL_HEINRICH, 'Heinrich'],
    [C.MODEL_ELECTRIC_EEL, 'Electric eel'],
    [C.MODEL_DON_WEASO, 'Don Weaso'],
    [C.MODEL_THE_BOILER, 'The Boiler'],
    [C.MODEL_MIGHTY_POO, 'The Great Mighty Poo'],
    [C.MODEL_PROFESSOR_VON_KRIPLESPAC, 'Professor von Kriplespac'],
    [C.MODEL_ZOMBIE_DARK_SUIT, 'Zombie'],
    [C.MODEL_ZOMBIE_PURPLE_DRESS, 'Zombie'],
]);

export const NPCS: ReadonlyMap<number, string> = new Map([
    [C.MODEL_QUEEN_BEE, 'Queen Bee'],
    [C.MODEL_MR_KING_BEE, 'King Bee'],
    [C.MODEL_ROCKMAN, 'Rockman'],
    [C.MODEL_ROCKMAN_BOW_TIE, 'Rockman'],
    [C.MODEL_ROCKWOMAN, 'Rockwoman'],
    [C.MODEL_RED_LADY_COG, 'Cog'],
    [C.MODEL_MR_BIG_COG, 'Cog'],
    [C.MODEL_BLUE_LADY_COG, 'Cog'],
    [C.MODEL_GREEN_LADY_COG, 'Cog'],
    [C.MODEL_FRANKY_PITCHFORK, 'Franky'],
    [C.MODEL_FRANKY_PITCHFORK_HUNG_ON_ROPE, 'Franky'],
    [C.MODEL_MARVIN_THE_MOUSE, 'Marvin'],
    [C.MODEL_MARVIN_THE_MOUSE_PATCHED_UP, 'Marvin'],
    [C.MODEL_RON_THE_PAINTPOT, 'Ron'],
    [C.MODEL_REG_THE_PAINTBRUSH, 'Reg'],
    [C.MODEL_SHC_SOLDIER, 'SHC soldier'],
    [C.MODEL_SHC_SOLDIER_VARIANT, 'SHC soldier'],
    [C.MODEL_SHC_SERGEANT, 'SHC sergeant'],
    [C.MODEL_PRIVATE_RODENT, 'Private Rodent'],
    [C.MODEL_SUNFLOWER, 'Sunflower'],
    [C.MODEL_GREGG_THE_GRIM_REAPER_SCYTHE, 'Gregg'],
    [C.MODEL_BERRI, 'Berri'],
    [C.MODEL_BERRI_MATRIX_OUTFIT, 'Berri'],
    [C.MODEL_PANTHER_KING, 'Panther King'],
    [C.MODEL_COW, 'Cow'],
    [C.MODEL_MR_BARREL, 'Mr. Barrel'],
    [C.MODEL_COUNT_BATULA, 'Count Batula'],
]);

/** The map's actors: the enemies and NPCs the tables name, players left out. */
export function conkerActors(slots: readonly ConkerActorSlot[]): { enemies: EnemyActor[]; npcs: NpcActor[] } {
    const enemies: EnemyActor[] = [];
    const npcs: NpcActor[] = [];
    for (const s of slots) {
        if (s.playerNumber !== NOT_A_PLAYER) continue;
        const dot = (label: string) => ({
            id: `actor-${s.slot}-${s.spawnRecord === NO_SPAWN_RECORD ? 'code' : s.spawnRecord}`,
            label,
            x: s.x,
            y: s.y,
            z: s.z,
            headingDeg: (s.facing * 360) / BINARY_ANGLE_TURN,
        });
        const enemy = ENEMIES.get(s.model);
        if (enemy !== undefined) enemies.push(dot(enemy));
        const npc = NPCS.get(s.model);
        if (npc !== undefined) npcs.push(dot(npc));
    }
    return { enemies, npcs };
}

function readSlot(bytes: Bytes, slot: number): ConkerActorSlot {
    const at = slot * SIZES.Actor;
    return {
        slot,
        model: bytes.readUInt8(at + O['Actor.character_type']),
        playerNumber: bytes.readUInt8(at + O['Actor.playernumber']),
        spawnRecord: bytes.readUInt8(at + O['Actor.listpos']),
        x: bytes.readFloatBE(at + O['Actor.xpos']),
        y: bytes.readFloatBE(at + O['Actor.ypos']),
        z: bytes.readFloatBE(at + O['Actor.zpos']),
        facing: bytes.readUInt16BE(at + O['Actor.langle']),
    };
}

/* what is wrong with a used slot, if anything: a value no live actor can hold */
function slotProblem(s: ConkerActorSlot): string | null {
    if (s.model >= C.MODEL_COUNT && s.model !== NO_MODEL) return `slot ${s.slot} has model ${s.model}, past the ${C.MODEL_COUNT} of gModelDefs`;
    if (![s.x, s.y, s.z].every(Number.isFinite)) return `slot ${s.slot} has no finite position`;
    return null;
}

export type ActorSample = { kind: 'read'; slots: ConkerActorSlot[] } | { kind: 'odd'; why: string };

/** One read of the whole array: its used slots, or what was impossible in it. */
export function sampleActors(memory: GameMemory): ActorSample {
    const bytes = memory.read(BigInt(S.movement_obj), C.ACTOR_SLOTS * SIZES.Actor);
    if (!bytes) throw new Error(`Conker's movement_obj (${C.ACTOR_SLOTS} actors) doesn't read`);
    const slots: ConkerActorSlot[] = [];
    for (let slot = 0; slot < C.ACTOR_SLOTS; slot++) {
        if (bytes.readInt32BE(slot * SIZES.Actor + O['Actor.type']) === C.ACTOR_TYPE_NONE) continue;
        const s = readSlot(bytes, slot);
        const why = slotProblem(s);
        if (why !== null) return { kind: 'odd', why };
        slots.push(s);
    }
    return { kind: 'read', slots };
}

/**
 * A reader of the used slots for one session. A sample with an impossible value is retried; when
 * every sample of a poll is impossible the actors are unknown for that poll (null), and after
 * ODD_POLLS_BEFORE_THROW such polls in a row it throws: a value that stays impossible across polls
 * isn't a write caught midway but a wrong read.
 */
export function actorReader(memory: GameMemory): () => ConkerActorSlot[] | null {
    let oddPolls = 0;
    return () => {
        let why = '';
        for (let attempt = 0; attempt < ACTOR_READ_ATTEMPTS; attempt++) {
            const sample = sampleActors(memory);
            if (sample.kind === 'read') {
                oddPolls = 0;
                return sample.slots;
            }
            why = sample.why;
        }
        oddPolls++;
        if (oddPolls >= ODD_POLLS_BEFORE_THROW) throw new Error(`Conker's movement_obj: ${why}, in ${oddPolls} polls in a row`);
        memory.log?.(`actors unknown this poll: ${why} in ${ACTOR_READ_ATTEMPTS} samples`);
        return null;
    };
}
