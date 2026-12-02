/*
 * Player struct offsets for the Mario Kart 64 reader (plugin/mario-kart-64/source.ts), from the
 * n64decomp/mk64 decompilation's headers, compiled for the MIPS o32 ABI; no code runs. Run from a
 * checkout whose `make` builds the US ROM byte-identical (sha1 579c48e2…):
 *
 *   clang-18 --target=mips-unknown-linux-gnu -mabi=32 -fno-pic -S -o - -D_LANGUAGE_C -DTARGET_N64=1 -DVERSION_US=1 -DF3DEX_GBI=1 -DF3D_OLD=1 \
 *     -D_MIPS_SZLONG=32 -nostdinc -isystem "$(clang-18 -print-resource-dir)/include" \
 *     -Iinclude -Iinclude/libc -Isrc -Ibuild/us -I. <this file> | grep -A1 '^probe_'
 */
#include <ultra64.h>
#include "common_structs.h"
#include "defines.h"

#define P(name, value) const int probe_##name = (value)
P(sizeof_Player, sizeof(Player));
P(player_currentRank, (int)__builtin_offsetof(Player, currentRank));
P(player_lapCount, (int)__builtin_offsetof(Player, lapCount));
P(player_pos, (int)__builtin_offsetof(Player, pos));
P(player_currentItemCopy, (int)__builtin_offsetof(Player, currentItemCopy));
#include "save_data.h"
P(save_grandPrixPoints, (int)__builtin_offsetof(SaveData, main.saveInfo.grandPrixPoints));
P(save_records, (int)__builtin_offsetof(SaveData, allCourseTimeTrialRecords));
P(sizeof_CourseTimeTrialRecords, sizeof(CourseTimeTrialRecords));
P(hud_someTimer, (int)__builtin_offsetof(hud_player, someTimer));
P(hud_lapDurations, (int)__builtin_offsetof(hud_player, lapDurations));
P(sizeof_hud_player, sizeof(hud_player));
#include "courses/courseTable.h"
#include "course.h"
#include "path.h"
#include "actor_types.h"
P(player_rotation, (int)__builtin_offsetof(Player, rotation));
/* the course data the map extractor reads (plugin/mario-kart-64/course.ts) */
P(sizeof_CourseTable, sizeof(struct CourseTable));
P(courseTable_vertexStart, (int)__builtin_offsetof(struct CourseTable, vertexStart));
P(courseTable_vertexCount, (int)__builtin_offsetof(struct CourseTable, vertexCount));
P(courseTable_packedStart, (int)__builtin_offsetof(struct CourseTable, packedStart));
P(sizeof_CourseVtx, sizeof(CourseVtx));
P(courseVtx_ca, (int)__builtin_offsetof(CourseVtx, ca));
P(sizeof_TrackSections, sizeof(TrackSections));
P(sizeof_TrackPathPoint, sizeof(TrackPathPoint));
P(sizeof_ActorSpawnData, sizeof(struct ActorSpawnData));
/* the other racers on the map: each Player's type bits and driver */
P(player_type, (int)__builtin_offsetof(Player, type));
P(player_characterId, (int)__builtin_offsetof(Player, characterId));
P(player_size, (int)sizeof(Player));
P(flag_exists, PLAYER_EXISTS);
P(flag_human, PLAYER_HUMAN);
P(flag_cpu, PLAYER_CPU);
