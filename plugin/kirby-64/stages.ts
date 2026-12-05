/*
 * Kirby 64's 7 worlds and 29 playable stages (`pop-star-1` … `dark-star`), shared by live RAM
 * state (`source.ts`), game pack (`pack.ts`), and ROM map extraction (`level.ts` / `assets.ts`).
 */

export interface K64StageSpec {
    id: string;
    name: string;
    worldName: string;
    world: number;
    level: number;
    isBoss: boolean;
}

/** The worlds in order, and how many levels each has, the boss's last (D_800BE560, read live:
 * 4, 5, 5, 5, 5, 4, 1). Dark Star has only its boss. */
export const WORLDS = [
    { id: 'pop-star', name: 'Pop Star', levels: 4 },
    { id: 'rock-star', name: 'Rock Star', levels: 5 },
    { id: 'aqua-star', name: 'Aqua Star', levels: 5 },
    { id: 'neo-star', name: 'Neo Star', levels: 5 },
    { id: 'shiver-star', name: 'Shiver Star', levels: 5 },
    { id: 'ripple-star', name: 'Ripple Star', levels: 4 },
    { id: 'dark-star', name: 'Dark Star', levels: 1 },
] as const;

export function levelId(world: number, level: number): string | null {
    const w = WORLDS[world];
    if (!w || level < 0 || level >= w.levels) return null;
    if (w.levels === 1) return w.id;
    return level === w.levels - 1 ? `${w.id}-boss` : `${w.id}-${level + 1}`;
}

/** World and stage of each shard-holding stage, in order: Pop Star 1 … Ripple Star 3. */
export const STAGES = WORLDS.flatMap((world, w) =>
    Array.from({ length: world.levels - 1 }, (_, l) => ({
        id: `${world.id}-${l + 1}`,
        name: `${world.name} ${l + 1}`,
        world: w,
        level: l,
    })),
);

/** All 29 playable stages (22 regular stages + 6 world bosses + Dark Star). */
export const K64_STAGE_SPECS: readonly K64StageSpec[] = WORLDS.flatMap((w, wi) =>
    Array.from({ length: w.levels }, (_, l) => {
        const isBoss = l === w.levels - 1;
        const id = levelId(wi, l) ?? `${w.id}-${l + 1}`;
        const name = w.levels === 1 ? w.name : isBoss ? `${w.name} Boss` : `${w.name} ${l + 1}`;
        return { id, name, worldName: w.name, world: wi, level: l, isBoss };
    }),
);

/** Every level by id: the stages, each world's boss, and Dark Star. */
export const LEVEL_NAMES: ReadonlyMap<string, string> = new Map(
    WORLDS.flatMap((w, wi) =>
        Array.from({ length: w.levels }, (_, l) => {
            const name = w.levels === 1 ? w.name : l === w.levels - 1 ? `${w.name} boss` : `${w.name} ${l + 1}`;
            return [levelId(wi, l) ?? '', name] as const;
        }),
    ),
);
