import type { CollectibleEntry, CollectibleSet, Condition } from '@gameslate/sdk';
import { storyReach } from './manual.js';
import { SHARD_PLACES, type ShardPlace } from './shard-places.js';
import { SHARDS_PER_STAGE, shardCollectedBy } from './shards.js';
import { bossFlag } from './source.js';
import { STAGES, WORLDS } from './stages.js';

/*
 * The checklists Items' progress counts open (design rule 12). A shard's row reads the file's bit
 * its map pin reads (shards.ts). File complete is the game's own sum (saveVerify, ovl1 save_file):
 * a point a shard, more for each planet's boss beaten, and the rest for the opening story, which
 * plays first on every file (game.c, scene 1), so its list has a row for each planet's boss and
 * one for its shards. A later planet's rows wait for its reveal, as its Ref parts do (manual.ts).
 */

const SHARD_WORLDS = WORLDS.slice(0, -1).map((world, w) => ({ ...world, stages: STAGES.flatMap((s, ordinal) => (s.world === w ? [{ ...s, ordinal }] : [])) }));
type ShardWorld = (typeof SHARD_WORLDS)[number];

const reveal = (world: ShardWorld): { revealWhen?: Condition } => {
    const revealWhen = storyReach(world.id);
    return revealWhen ? { revealWhen } : {};
};

function whereOf([room, source]: ShardPlace): string {
    const inRoom = `In room ${room + 1}`;
    switch (source) {
        case undefined:
            return `${inRoom}. The Map pins it there.`;
        case 'enemies':
            return `${inRoom}: beat the enemy waves. The Map pins it there.`;
        case 'miniboss':
            return `${inRoom}: beat the miniboss, who drops it. The Map pins the miniboss.`;
        case 'adeleine':
            return `${inRoom}: Adeleine gives it. The Map pins it there.`;
    }
}

const shardRows = (world: ShardWorld): CollectibleEntry[] =>
    world.stages.flatMap(stage => {
        const places = SHARD_PLACES[stage.ordinal];
        if (!places) throw new Error(`Kirby 64: no shard places for ${stage.id}`);
        return places.map((place, bit) => ({
            id: `shard_${stage.ordinal * SHARDS_PER_STAGE + bit}`,
            name: `Crystal Shard ${bit + 1}`,
            locationId: stage.id,
            locationName: stage.name,
            where: whereOf(place),
            collectedBy: shardCollectedBy(stage.world, stage.level, bit),
            ...reveal(world),
        }));
    });

const fileRows = (world: ShardWorld): CollectibleEntry[] => [
    {
        id: `file_boss_${world.id}`,
        name: `${world.name}'s boss`,
        locationName: world.name,
        where: 'At the end of the planet, once its stages are cleared.',
        collectedBy: { flag: bossFlag(world.id) },
        ...reveal(world),
    },
    {
        id: `file_shards_${world.id}`,
        name: `${world.name}'s Crystal Shards`,
        locationName: world.name,
        where: `All ${world.stages.length * SHARDS_PER_STAGE}. Each one counts on its own.`,
        collectedBy: { counter: `shards_${world.id}`, gte: world.stages.length * SHARDS_PER_STAGE },
        ...reveal(world),
    },
];

/** The list the file's percentage opens: a row isn't a point, so the list keeps its own count. */
export const FILE_CHECKLIST = 'file-complete';

export const K64_CHECKLISTS: CollectibleSet[] = [
    { id: 'crystal-shards', title: 'Crystal Shards', noun: 'Crystal Shard', counter: 'shards', entries: SHARD_WORLDS.flatMap(shardRows) },
    ...SHARD_WORLDS.map(world => ({
        id: `crystal-shards-${world.id}`,
        title: `${world.name}'s Crystal Shards`,
        noun: 'Crystal Shard',
        counter: `shards_${world.id}`,
        entries: shardRows(world).map(row => ({ ...row, id: `${world.id}_${row.id}` })),
        ...reveal(world),
    })),
    { id: FILE_CHECKLIST, title: 'What File complete counts', noun: 'part', entries: SHARD_WORLDS.flatMap(fileRows) },
];
