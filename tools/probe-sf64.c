/*
 * Struct offsets for the Star Fox 64 reader (plugin/star-fox-64/source.ts), from the sonicdcer/sf64
 * decompilation's headers compiled for MIPS o32 (struct layouts don't change between US 1.0 and
 * 1.1; absolute addresses do: plugin/star-fox-64/source.ts derives 1.0's). No code runs:
 *
 *   clang-18 --target=mips-unknown-linux-gnu -mabi=32 -fno-pic -S -o - -nostdinc \
 *     -isystem "$(clang-18 -print-resource-dir)/include" -D_LANGUAGE_C -DVERSION_US \
 *     -Iinclude -Iinclude/libc -Isrc -I. <this file> | grep -A1 '^probe_'
 */
#include "PR/ultratypes.h"
#include "libc/stdbool.h"
#include "gfx.h"
#include "sf64save.h"
#include "sf64player.h"

#define P(name, value) const int probe_##name = (value)
P(player_shields, (int)__builtin_offsetof(Player, shields));
P(sizeof_Player, sizeof(Player));
P(save_planet, (int)__builtin_offsetof(SaveFile, save.data.planet));
P(sizeof_SaveFile, sizeof(SaveFile));

/* PlanetData's bitfields: each initialiser below assembles to the byte that bit sets */
typedef union { PlanetData planet; u8 byte; } PlanetByte;
const PlanetByte probe_normalClear = { .planet = { .normalClear = 1 } };
const PlanetByte probe_normalMedal = { .planet = { .normalMedal = 1 } };
const PlanetByte probe_played = { .planet = { .played = 1 } };
const PlanetByte probe_expertClear = { .planet = { .expertClear = 1 } };
const PlanetByte probe_expertMedal = { .planet = { .expertMedal = 1 } };

/* The map: Fox, the actors and bosses the game tracks, and the level lists its maps are drawn from */
#include "sf64object.h"
#include "sf64event.h"
#include "sf64level.h"
P(player_pos, (int)__builtin_offsetof(Player, pos));
P(player_rot, (int)__builtin_offsetof(Player, rot));
P(player_yRot_114, (int)__builtin_offsetof(Player, yRot_114));
P(player_trueZpos, (int)__builtin_offsetof(Player, trueZpos));
P(player_state, (int)__builtin_offsetof(Player, state));
P(object_status, (int)__builtin_offsetof(Object, status));
P(object_id, (int)__builtin_offsetof(Object, id));
P(object_pos, (int)__builtin_offsetof(Object, pos));
P(object_rot, (int)__builtin_offsetof(Object, rot));
P(sizeof_Actor, sizeof(Actor));
P(actor_obj, (int)__builtin_offsetof(Actor, obj));
P(actor_iwork_team, (int)__builtin_offsetof(Actor, iwork[EVA_TEAM_ID]));
P(actor_eventType, (int)__builtin_offsetof(Actor, eventType));
P(actor_aiType, (int)__builtin_offsetof(Actor, aiType));
P(actor_animFrame, (int)__builtin_offsetof(Actor, animFrame));
P(actor_orient, (int)__builtin_offsetof(Actor, orient));
P(sizeof_Boss, sizeof(Boss));
P(sizeof_ObjectInit, sizeof(ObjectInit));
P(init_zPos1, (int)__builtin_offsetof(ObjectInit, zPos1));
P(init_zPos2, (int)__builtin_offsetof(ObjectInit, zPos2));
P(init_xPos, (int)__builtin_offsetof(ObjectInit, xPos));
P(init_yPos, (int)__builtin_offsetof(ObjectInit, yPos));
P(init_rot, (int)__builtin_offsetof(ObjectInit, rot));
P(init_id, (int)__builtin_offsetof(ObjectInit, id));
P(OBJ_ACTIVE_, OBJ_ACTIVE);
P(OBJ_SPRITE_START_, OBJ_SPRITE_START);
P(OBJ_ACTOR_START_, OBJ_ACTOR_START);
P(OBJ_BOSS_START_, OBJ_BOSS_START);
P(OBJ_ITEM_START_, OBJ_ITEM_START);
P(OBJ_ITEM_MAX_, OBJ_ITEM_MAX);
P(OBJ_ACTOR_ALLRANGE_, OBJ_ACTOR_ALLRANGE);
P(OBJ_ACTOR_TEAM_BOSS_, OBJ_ACTOR_TEAM_BOSS);
P(OBJ_ACTOR_EVENT_, OBJ_ACTOR_EVENT);
P(OBJ_BOSS_KA_FLBASE_, OBJ_BOSS_KA_FLBASE);
P(AI360_ENEMY_, AI360_ENEMY);
P(EVID_ME_SLIPPY_, EVID_ME_SLIPPY);
P(EVID_TEAMMATE_, EVID_TEAMMATE);
P(LEVELMODE_ALL_RANGE_, LEVELMODE_ALL_RANGE);
P(PLAYERSTATE_ACTIVE_, PLAYERSTATE_ACTIVE);
P(OBJ_ITEM_GOLD_RING_, OBJ_ITEM_GOLD_RING);
P(OBJ_ITEM_SILVER_RING_, OBJ_ITEM_SILVER_RING);
P(OBJ_ITEM_SILVER_STAR_, OBJ_ITEM_SILVER_STAR);
P(OBJ_ITEM_1UP_, OBJ_ITEM_1UP);
P(OBJ_ITEM_LASERS_, OBJ_ITEM_LASERS);
P(OBJ_ITEM_BOMB_, OBJ_ITEM_BOMB);
P(OBJ_ITEM_WING_REPAIR_, OBJ_ITEM_WING_REPAIR);
P(OBJ_ITEM_CHECKPOINT_, OBJ_ITEM_CHECKPOINT);
P(OBJ_ITEM_PATH_SPLIT_X_, OBJ_ITEM_PATH_SPLIT_X);
P(OBJ_SCENERY_LEVEL_OBJECTS_, OBJ_SCENERY_LEVEL_OBJECTS);
