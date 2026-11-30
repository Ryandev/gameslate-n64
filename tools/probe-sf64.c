/*
 * Struct offsets for the Star Fox 64 reader (plugin/star-fox-64.ts), from the sonicdcer/sf64
 * decompilation's headers compiled for MIPS o32 (struct layouts don't change between US 1.0 and
 * 1.1; absolute addresses do: plugin/star-fox-64.ts derives 1.0's). No code runs:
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
