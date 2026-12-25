/*
 * Doom 64, US (ROM header NDME, version 0; sha1 799a588d…). Every address is pinned three ways:
 *
 * - Erick194's DOOM64-RE (github.com/Erick194/DOOM64-RE), the reverse-engineered source for the
 *   US ROM, notes each global's address beside it (`g_game.c`: `gameskill // 80063234`,
 *   `gamemap // 80063238`, `players[MAXPLAYERS] // 80063240`, `demoplayback // 800633A8`). The
 *   `player_t` offsets are `offsetof` on its `doomdef.h` struct, compiled for a 32-bit target.
 * - The ROM's own code: `P_Start` (0x80021C50) loads `gamemap` from 0x80063238, reads
 *   `players[0].cheats` at 0x80063308 (0x80063240 + 0xC8), and stores 1 to 0x8005A470; `P_Stop`
 *   stores 0 there. That is `DrawerStatus`, which the RE leaves unaddressed.
 * - The GameShark/Project64 leads (Project64 `Doom 64 (U) (V1.0).cht`, libretro `Doom 64 (USA).cht`)
 *   name the low byte of each of these big-endian words.
 *
 * Checked against the screen in a TAS replay (README, Verification). Hand-written.
 *
 * The map's reads (2026-12-05): `mobj_t` offsets are `offsetof` on DOOM64-RE's `doomdef.h`, compiled
 * with `clang --target=mips-unknown-linux-gnu -mabi=32 -std=gnu89` (sizeof(mobj_t) = 0x94; the same
 * probe gives `player_t` health 0x28 and cheats 0xC8, as below). The ROM's code uses them:
 * `P_MovePlayer` (0x8002282C) loads `players[i].mo` from +0 and turns `mo->angle` with
 * `lw/sw 0x38`; `P_RunMobjBase` (0x8000CDE0) walks `mobjhead` (`lui s2, 0x800a; addiu s2, s2,
 * 0x6288`, which the RE leaves unaddressed) by `lw 0x1c` (next), skipping `mo->player` (`lw 0x14`).
 *
 * The level's totals and sectors (2026-12-06), from the ROM's code, as the RE's own addresses for
 * them (0x80077D4C.. in `doomdef.h`, 0x80077D80/0x80077ED0 in `p_setup.c`) read 0 in a level:
 * `P_SpawnMobj` (0x80018A20) adds 1 to 0x80063398 for an `MF_COUNTKILL` thing and to 0x800633A0
 * for an `MF_COUNTITEM` one; `P_SpawnMapThing` (0x80018C24, `MTF_SECRET`) and `P_SpawnSpecials`
 * (0x8001F490, each sector with `MS_SECRET`) add 1 to 0x8006339C. They sit just past `end_time`
 * (0x80063394), which the RE's `in_main.c` does place. `P_SpawnSpecials` walks `numsectors`
 * (0x800A5EE8) sectors from `sectors` (0x800A5E88), `addiu 0x78` a sector, testing `lw 0x40`
 * (flags) `& 0x20`; `P_PlayerInSpecialSector` (0x80022B1C) tests the same bit, adds 1 to
 * `secretcount` (`players[0]` + 0xD8) and stores the flags back with it cleared. In the replay's
 * MAP01 snapshots the totals read on both skills played what the level's own THINGS and SECTORS
 * count, and every sector's floor, ceiling and secret flag matches the ROM's. DOOM64-RE's `sector_t` (r_local.h, `VINT` is `int`), compiled with
 * `gcc -m32` (the same 4-byte ints and pointers as MIPS o32), gives sizeof 0x78 and
 * offsetof(flags) 0x40, as the code uses them.
 *
 * The monsters' health (2026-12-25): the RE notes `mobjinfo[]` at 0x80051238 (`doominfo.c`) and
 * `A_Look` at 0x80011340 (`p_enemy.c`). In the replay's MAP01 snapshots and MAP29's from a shared
 * save, every monster's `mobj->info` is that table's row for its type (0x60 a row), its health never
 * over the row's `spawnhealth` (+8), and the action of the `state_t` it stands in while it waits (+0xC) is
 * that address.
 */

export const ADDRESSES = {
    /* s32: 1 from P_Start to P_Stop (a level), 2 the story text between episodes, 3 the finale */
    drawerStatus: 0x8005a470,
    /* s32 skill_t: 0 Be Gentle! .. 3 Watch me die! */
    gameSkill: 0x80063234,
    /* s32: the level, 1..32; 33 is the title screen's level */
    gameMap: 0x80063238,
    /* player_t players[0]; fields at PLAYER below */
    player: 0x80063240,
    /* boolean (s32): the title screen and the attract demos play as demos */
    demoPlayback: 0x800633a8,
    /* mobj_t mobjhead: the head of the ring of every thing in the level (P_RunMobjBase) */
    mobjHead: 0x800a6288,
    /* s32 end_time: `P_Stop` (0x80021D58) stores `ticon` (0x8006313C) here as each level instance
     * ends, a death included (`G_RunGame` reloads the level and runs `P_Start` again), so it
     * tells one instance of a level from the next */
    endTime: 0x80063394,
    /* s32 totalkills, totalsecret, totalitems, in that order: what the level holds so far
     * (a thing spawned later adds to them) */
    levelTotals: 0x80063398,
    /* sector_t *sectors and s32 numsectors */
    sectors: 0x800a5e88,
    numSectors: 0x800a5ee8,
    /* mobjinfo_t mobjinfo[], by mobjtype_t */
    mobjInfo: 0x80051238,
} as const;

/* the level totals' words, from ADDRESSES.levelTotals */
export const LEVEL_TOTALS = { kills: 0x0, secrets: 0x4, items: 0x8 } as const;

/* sector_t, as the ROM's code steps and reads it */
export const SECTOR = { flags: 0x40, strideBytes: 0x78 } as const;

/* `MS_SECRET` (doomdata.h), in a sector's flags in the level's lump and in RAM: entering counts a
 * secret, and `P_PlayerInSpecialSector` clears it as it does */
export const MS_SECRET = 0x20;

/* offsetof(player_t, …) in DOOM64-RE's doomdef.h, 32-bit */
export const PLAYER = {
    /* mobj_t *mo */
    mo: 0x00,
    health: 0x28,
    armorPoints: 0x2c,
    /* boolean cards[6]: blue, yellow, red card; blue, yellow, red skull */
    cards: 0x4c,
    /* bits 0..2: the three artifacts (p_inter.c: 1 << ((type + 7) & 31), types 57..59) */
    artifacts: 0x64,
    backpack: 0x68,
    /* boolean weaponowned[10]: chainsaw, fist, pistol, shotgun, super shotgun, chaingun, rocket
     * launcher, plasma rifle, BFG 9000, unmaker */
    weaponOwned: 0x78,
    /* int ammo[4] and maxammo[4]: bullets, shells, cells, rockets */
    ammo: 0xa0,
    maxAmmo: 0xb0,
    killCount: 0xd0,
    itemCount: 0xd4,
    secretCount: 0xd8,
} as const;

/* the bytes of players[0] one poll reads: through secretcount */
export const PLAYER_READ_BYTES = PLAYER.secretCount + 4;

/* offsetof(mobj_t, …), 32-bit; x, y, z are 16.16 fixed point, angle a BAM (2^32 to the turn,
 * anticlockwise from east) */
export const MOBJ = {
    x: 0x00,
    y: 0x04,
    z: 0x08,
    flags: 0x10,
    /* player_t *player: &players[0] for the player's own body */
    player: 0x14,
    next: 0x1c,
    angle: 0x38,
    /* mobjtype_t: an index into mobjinfo[] (doominfo.h) */
    type: 0x60,
    /* state_t *state */
    state: 0x6c,
    health: 0x70,
} as const;

/* the bytes of a mobj_t one poll reads: through health */
export const MOBJ_READ_BYTES = MOBJ.health + 4;

/* mobjinfo_t, 32-bit; the rows up to MT_RESURRECTOR (19), the last monster */
export const MOBJINFO = { spawnHealth: 0x08, strideBytes: 0x60, monsterRows: 20 } as const;

/* offsetof(state_t, action), 32-bit */
export const STATE = { action: 0x0c } as const;

/* `A_Look`: the action of the states a monster waits in until it sees or hears the player. A
 * value compared, not an address read */
export const LOOK_ACTION = 0x80011340;
