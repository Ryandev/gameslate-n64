import fs from 'node:fs';
import path from 'node:path';
import { AssetOutputSchema, evaluate, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { ADDRESSES as A, CAMERA, CODE_RAM_TO_ROM, DATA_RAM_TO_ROM, MAP_KIND, MAP_RECORD, OBJECT, OBJECT_INFO, OBJECT_TYPE, PICKUP_SWITCH, PLACEMENT } from './addresses.js';
import { bmhExtractor } from './assets.js';
import { codeEffects } from '../mips.js';
import { GOLD_BOMBS_SET, TREASURES_PLACED, TREASURES_SET } from './collectibles.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { placementsToPins, readPlacements, type Placement } from './placements.js';
import { bhSource } from './source.js';
import { floorAndWall, rdramMemory, romFile, syntheticRom, type SyntheticMap } from './synthetic-rom.js';
import { readRom } from '../rom.js';

/* made-up placements: a gem, a gold bomb (bit 9) and a treasure (set 3, bit 3) */
const GEM = OBJECT_TYPE.pickups.gem;
const PLACED: Placement[] = [
    { type: GEM, x: 50, y: 120, z: 50, param: 0 },
    { type: OBJECT_TYPE.goldBomb, x: 100, y: 120, z: -200, param: 9 },
    { type: 0x38, x: 300, y: 120, z: 400, param: 3 },
];
const WITH_PLACEMENTS: SyntheticMap = { planet: 2, area: 2, stage: 6, kind: MAP_KIND.stage, model: floorAndWall(120, 900).bytes, placements: PLACED };
const MAPS: SyntheticMap[] = [
    /* a record at 30000, which the spawner skips (maps 29 and 2F hold a gold bomb so), then a list of one at 30000 in y alone */
    { planet: 1, area: 1, stage: 1, kind: MAP_KIND.stage, model: floorAndWall(0, 500).bytes, placements: [{ type: OBJECT_TYPE.goldBomb, x: PLACEMENT.unplaced, y: PLACEMENT.unplaced, z: PLACEMENT.unplaced, param: 0 }] },
    WITH_PLACEMENTS,
];

/* a state with these save bytes and the treasure flag */
const stateWith = (goldBombs: number[], treasures: number[], placed: boolean): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 0 },
    locationId: 'map-01',
    position: null,
    objectives: {},
    flags: { [TREASURES_PLACED]: placed },
    flagSets: { [GOLD_BOMBS_SET]: goldBombs, [TREASURES_SET]: treasures },
});

describe("Bomberman Hero's placement lists", () => {
    const bytes = syntheticRom(MAPS);

    it("reads a map's records up to the end record, leaving out those the spawner skips", () => {
        const rom = readRom(romFile(bytes));
        expect(readPlacements(rom, 1)).toEqual(PLACED);
        expect(readPlacements(rom, 0)).toEqual([]);
        expect(readPlacements(readRom(romFile(syntheticRom([{ ...WITH_PLACEMENTS, placements: [{ type: GEM, x: 1, y: PLACEMENT.unplaced, z: 3, param: 0 }, ...PLACED] }]))), 0)).toEqual(PLACED);
        expect(() => readPlacements(rom, 0xc0)).toThrow(/no map 192/);
    });

    it('refuses a pointer outside the lists, and a list with no end', () => {
        const wild = bytes.slice();
        new DataView(wild.buffer).setUint32(A.placements - DATA_RAM_TO_ROM + 4, 0x80100000);
        expect(() => readPlacements(readRom(romFile(wild)), 1)).toThrow(/map 1's placement pointer 0x80100000 is outside/);
        /* past the end: a list whose 128 records would run off the ROM */
        const past = bytes.slice();
        const pastPointer = PLACEMENT.ramBase + (past.length - PLACEMENT.romBase);
        new DataView(past.buffer).setUint32(A.placements - DATA_RAM_TO_ROM + 4, pastPointer);
        expect(() => readPlacements(readRom(romFile(past)), 1)).toThrow(new RegExp(`map 1's placement pointer 0x${pastPointer.toString(16)} is outside`));
        const endless = bytes.slice();
        const view = new DataView(endless.buffer);
        const list = view.getUint32(A.placements - DATA_RAM_TO_ROM) - PLACEMENT.ramBase + PLACEMENT.romBase;
        for (let i = 0; i < PLACEMENT.max; i++) view.setUint16(list + i * PLACEMENT.size, GEM);
        expect(() => readPlacements(readRom(romFile(endless)), 0)).toThrow(/map 0's placement list has no end within 128 records/);
    });

    it('pins the gem, the gold bomb and the treasure where they are placed', () => {
        const pins = placementsToPins(1, PLACED, 'map-01');
        expect(pins.map(p => [p.id, p.label, p.world, p.category])).toEqual([
            ['map-01.pickup-0', 'Gem', [50, 120, 50], PIN_CATEGORIES.gems],
            ['map-01.gold-bomb-1', 'Gold bomb 10', [100, 120, -200], PIN_CATEGORIES.goldBombs],
            ['map-01.treasure-2', 'Treasure 3-4', [300, 120, 400], PIN_CATEGORIES.treasures],
        ]);
        /* nothing saves a pickup: its pin has no collected state */
        expect(pins[0]?.collectedBy).toBeUndefined();
    });

    it.each<[number, string | null, string | null]>([
        [0x20, 'Extra bomb', PIN_CATEGORIES.powerUps],
        [0x21, 'Fire', PIN_CATEGORIES.powerUps],
        [0x23, 'Heart', PIN_CATEGORIES.powerUps],
        [0x24, 'Full heart', PIN_CATEGORIES.powerUps],
        [0x26, 'Extra life', PIN_CATEGORIES.powerUps],
        [0x25, 'Gem', PIN_CATEGORIES.gems],
        [0x31, 'Gem (5)', PIN_CATEGORIES.gems],
        /* a case of the switch whose effect isn't read, and types past it: no pin */
        [0x22, null, null],
        [0x2c, null, null],
        [0x40, null, null],
        [0x126, null, null],
    ])('pins a type-0x%s record as %s', (type, label, category) => {
        const pins = placementsToPins(1, [{ type, x: 1, y: 2, z: 3, param: 0 }], 'map-01');
        expect(pins.map(p => [p.label, p.category])).toEqual(label ? [[label, category]] : []);
    });

    it.each<[string, number[], number[], boolean, string, string, string]>([
        ['nothing taken, no treasures out', [0, 0, 0], [0, 0, 0], false, 'unmet', 'unmet', 'met'],
        ['bit 9 and set 3 bit 3 taken, treasures out', [0, 2, 0], [0, 0, 8], true, 'met', 'met', 'unmet'],
        /* a neighbouring bit is another bomb */
        ['bit 8 and set 2 bit 3 taken', [0, 1, 0], [0, 8, 0], true, 'unmet', 'unmet', 'unmet'],
    ])('reads the pins with %s', (_, gold, treasures, placed, bomb, treasure, hidden) => {
        const [, bombPin, treasurePin] = placementsToPins(1, PLACED, 'map-01');
        if (!bombPin?.collectedBy || !treasurePin?.collectedBy || !treasurePin.hiddenWhen) throw new Error('both pins have conditions');
        const state = stateWith(gold, treasures, placed);
        expect([evaluate(bombPin.collectedBy, state), evaluate(treasurePin.collectedBy, state), evaluate(treasurePin.hiddenWhen, state)]).toEqual([bomb, treasure, hidden]);
    });

    it.each<[string, Placement, RegExp]>([
        ['a gold bomb past bit 23', { type: OBJECT_TYPE.goldBomb, x: 1, y: 2, z: 3, param: 24 }, /gold bomb at 1, 2, 3 has bit 24, not 0 to 23/],
        ['a negative gold bomb bit', { type: OBJECT_TYPE.goldBomb, x: 1, y: 2, z: 3, param: -1 }, /has bit -1/],
        ['a treasure past bit 7', { type: 0x36, x: 1, y: 2, z: 3, param: 8 }, /treasure at 1, 2, 3 has bit 8, not 0 to 7/],
    ])('refuses %s', (_, placement, error) => {
        expect(() => placementsToPins(1, [placement], 'map-01')).toThrow(error);
    });

    it("puts the pins on the map's location, schema-valid", () => {
        const outputs = bmhExtractor().buildAsset('map-01', [romFile(bytes)]);
        for (const output of outputs) expect(AssetOutputSchema.safeParse(output).success).toBe(true);
        const location = outputs.find(o => o.kind === 'location');
        if (location?.kind !== 'location') throw new Error('a location is built');
        const ids = location.location.map?.layers[0]?.landmarks.map(l => l.id);
        expect(ids).toContain('map-01.gold-bomb-1');
        expect(ids).toContain('map-01.treasure-2');
    });
});

/*
 * Against the player's ROM and the TAS replay's snapshots, when given (BMH_ROM, BMH_SNAPSHOTS:
 * map.test.ts): the switch has the cases the pickup pins rest on, and the replay's live pickups
 * stand on placement records of their type.
 */
const ROM_PATH = process.env.BMH_ROM;
const SNAPSHOTS = process.env.BMH_SNAPSHOTS;
const RDRAM_MASK = 0x1fffffff;
/* within a unit: the spawner copies the record's s16s into the object's floats */
const SAME_PLACE = 1;
/* a case is a few dozen instructions; the gem case's walk passes its first three branches (the +1/+5 split, the under-200 and the bar's arms) */
const CASE_LIMIT = 120;
const GEM_CASE_BRANCHES = 3;
/* the robot dispenser on planet 1's first stage (OBJ_E_ROBO): placed, never moving, not an enemy */
const ROBOT_DISPENSER = 0x187;
/* the decomp's D_801779E0 (u8): the map set-up's copy of the record's kind, which Score_Update and the timer read (addresses.ts, scoreTenths) */
const SCORE_KIND_COPY = 0x801779e0;

describe.runIf(ROM_PATH)("the player's ROM", () => {
    const rom = () => readRom(romFile(new Uint8Array(fs.readFileSync(ROM_PATH ?? ''))));

    it("sends each pinned pickup type to a case that does what its pin says", () => {
        const { view } = rom();
        const word = (address: number) => view.getUint32(address - CODE_RAM_TO_ROM);
        const P = OBJECT_TYPE.pickups;
        const caseOf = (type: number) => word(PICKUP_SWITCH.table + 4 * (type - PICKUP_SWITCH.first));
        const effects = (type: number, skipBranches = 0) => codeEffects(word, caseOf(type), CASE_LIMIT, skipBranches);
        /* one more bomb, a longer blast: each loads its own HUD byte, adds 1 below 3, stores it back */
        for (const [type, at] of [[P.extraBomb, A.bombs], [P.fire, A.fire]] as const) {
            const e = effects(type);
            expect([e.loads[0], e.stores[0], e.adds, e.sltis], `0x${type.toString(16)}`).toEqual([at, at, [1], [3]]);
        }
        /* a heart adds one segment below the bar's length; a full heart stores the length */
        const heart = effects(P.heart);
        const full = effects(P.fullHeart);
        expect([heart.loads[0], heart.stores[0], heart.adds]).toEqual([A.healthMax, A.health, [1]]);
        expect([full.loads, full.stores, full.adds]).toEqual([[A.healthMax], [A.health], []]);
        /* the gem case takes both gem types: 1 for 0x25, else 5, into the gems; past its bar's longest it calls the routine a life does */
        expect(caseOf(P.fiveGems)).toBe(caseOf(P.gem));
        const gem = effects(P.gem, GEM_CASE_BRANCHES);
        expect([gem.lis.slice(0, 3), gem.stores[0], gem.sltis]).toEqual([[P.gem, 1, 5], A.gems, [200, 99]]);
        /* a life: loads the lives byte the gem case loads, below 99, and calls that routine with 1 */
        const life = effects(P.extraLife);
        expect([gem.loads.includes(life.loads[0] ?? NaN), life.sltis, gem.calls.includes(life.calls[0] ?? NaN), life.lis[0]]).toEqual([true, [99], true, 1]);
        /* each other pinned type has a case of its own */
        const others = [P.extraBomb, P.fire, P.heart, P.fullHeart, P.gem, P.extraLife].map(caseOf);
        expect(new Set(others).size).toBe(others.length);
    });

    it("gives each enemy type the type table's marks of an enemy, and each pinned pickup its collect mark (OBJECT_INFO)", () => {
        const { view } = rom();
        /* each mark as zero or not: the values are the game's */
        const marks = (type: number) => {
            const at = OBJECT_INFO.table - DATA_RAM_TO_ROM + type * OBJECT_INFO.size;
            const set = (k: number) => view.getUint8(at + k) !== 0;
            return { flags: set(OBJECT_INFO.flags), target: set(OBJECT_INFO.target), collect: set(OBJECT_INFO.collect), score: set(OBJECT_INFO.score) };
        };
        /* a creature, a target of the homing bomb, hurts on touch, scores when killed */
        for (const type of OBJECT_TYPE.enemies) expect(marks(type), `0x${type.toString(16)}`).toEqual({ flags: false, target: true, collect: false, score: true });
        for (const type of [OBJECT_TYPE.goldBomb, ...OBJECT_TYPE.treasures, ...Object.values(OBJECT_TYPE.pickups)]) expect(marks(type), `0x${type.toString(16)}`).toMatchObject({ target: false, collect: true });
        /* the robot dispenser on planet 1's first stage, left out: no target */
        expect(marks(ROBOT_DISPENSER).target).toBe(false);
    });

    it.runIf(SNAPSHOTS)('finds each live pickup of the replay on a placement record of its type, bar the two listed', () => {
        const r = rom();
        const types = new Set<number>(Object.values(OBJECT_TYPE.pickups));
        const frames = fs.readdirSync(SNAPSHOTS ?? '').filter(f => fs.existsSync(path.join(SNAPSHOTS ?? '', f, 'rdram.bin')));
        let onRecord = 0;
        const elsewhere: string[] = [];
        for (const frame of frames) {
            const ram = new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin')));
            const view = new DataView(ram.buffer);
            /* in play, as the source reads it (map.test.ts): the title and the loads between maps hold other objects */
            if (!bhSource.createSession(rdramMemory(ram))?.poll()?.position) continue;
            const map = view.getUint32(A.mapIndex & RDRAM_MASK);
            const placed = readPlacements(r, map);
            for (let slot = OBJECT.firstPlaced; slot < OBJECT.slots; slot++) {
                const at = (A.playerPosition & RDRAM_MASK) + slot * OBJECT.stride;
                const type = view.getInt16(at + OBJECT.type);
                if (view.getInt16(at + OBJECT.live) === 0 || !types.has(type)) continue;
                const [x, y, z] = [0, 4, 8].map(k => view.getFloat32(at + k));
                if (placed.some(p => p.type === type && Math.hypot(p.x - (x ?? NaN), p.y - (y ?? NaN), p.z - (z ?? NaN)) < SAME_PLACE)) onRecord++;
                else elsewhere.push(`${frame}: 0x${type.toString(16)}`);
            }
        }
        expect(onRecord).toBe(285);
        /* a drop, or one moved since it was placed */
        expect(elsewhere).toEqual(['002000: 0x20', '075000: 0x20']);
    });
});

/*
 * The enemy types (addresses.ts, OBJECT_TYPE.enemies) against the replay's snapshots and the
 * player's ROM: each live object of those types in play, off or on its map's placement record,
 * and the frames whose screen showed it, where the camera puts it in view. BMH_ENEMY_RUNS: folders
 * of runs with snapshots a few frames apart, split by path.delimiter, each known by its folder's
 * name (RUNS): today only the replay resumed at 22500, 28 snapshots 15 frames apart from 22515 to
 * 22920 (405 frames). Runs from a save stop at the loaded save (unattended-work rule, 2026-12-07),
 * so none walks into a stage.
 */
const RUN_FOLDERS = process.env.BMH_ENEMY_RUNS?.split(path.delimiter).filter(Boolean);
/* per run: its snapshots, and the slots of each type whose object travels more than MOVED while live */
const RUNS: Readonly<Record<string, { snapshots: number; moving: Record<number, number[]> }>> = {
    '8c63ef7ff745-window-022500': { snapshots: 28, moving: { 0x7f: [17, 18] } },
};
/* world units: each 0x7F travels over 800 in the window's 405 frames; the test pins only that it passes this */
const MOVED = 500;
/* the frames whose screen showed a creature of the type where the camera puts its object */
const SEEN: ReadonlyArray<[string, number]> = [
    ['005000', 0xc8], ['010000', 0x138],
    ['022500', 0x7f], ['025000', 0xc4], ['025000', 0xc5], ['027500', 0x8c], ['040000', 0xbe], ['057500', 0x136], ['060000', 0x136], ['072500', 0xb8],
    ['080000', 0x96], ['080000', 0xbd], ['092500', 0x136], ['095000', 0xa2], ['100000', 0x122],
    ['105000', 0xa2], ['115000', 0x171], ['132500', 0x8b], ['135000', 0x8b], ['137500', 0x8b], ['142500', 0x13a], ['152500', 0x94], ['157500', 0xc3],
    ['160000', 0xba], ['162500', 0x88], ['165000', 0x6f], ['182500', 0x89], ['185000', 0x89], ['190000', 0x89], ['195000', 0xbc], ['200000', 0xbc],
    ['200000', 0x8a], ['222500', 0xd4], ['225000', 0x167],
];
/* world units: some types spawn a few units off their record (0xA2 5 above it), so nearer than this is still where it was placed */
const OFF_RECORD = 10;
/*
 * The screen's edges, as right and up over depth from the camera, with a quarter more for a body
 * that reaches past its object's point (0x138's base sits just below the frame at 10000, its dome
 * on the screen). The field of view and aspect are the decomp's guPerspective call's (CAMERA).
 */
const HALF_HEIGHT = Math.tan((CAMERA.fovYDeg / 2) * (Math.PI / 180));
const BODY_MARGIN = 1.25;
const IN_VIEW = { right: HALF_HEIGHT * CAMERA.aspect * BODY_MARGIN, up: HALF_HEIGHT * BODY_MARGIN };
const inView = ([right, up]: [number, number]) => Math.abs(right) <= IN_VIEW.right && Math.abs(up) <= IN_VIEW.up;
/* sightings in play and those off every placement record of their type, by type, across the replay's snapshots */
const SIGHTINGS: Readonly<Record<number, [number, number]>> = {
    0x6f: [3, 3], 0x7f: [8, 8], 0x88: [3, 3], 0x89: [14, 14], 0x8a: [6, 5], 0x8b: [8, 6], 0x8c: [7, 3], 0x94: [6, 6], 0x96: [5, 5], 0xa2: [14, 4], 0xb8: [4, 4], 0xba: [5, 5], 0xbc: [13, 11],
    0xbd: [5, 5], 0xbe: [5, 4], 0xc3: [5, 4], 0xc4: [2, 2], 0xc5: [3, 3], 0xc8: [2, 2], 0xd4: [3, 2], 0x122: [3, 3], 0x136: [6, 6], 0x138: [7, 7], 0x13a: [8, 8], 0x167: [8, 8], 0x171: [2, 2],
};

interface Live {
    slot: number;
    type: number;
    at: [number, number, number];
}

function liveObjects(view: DataView): Live[] {
    const out: Live[] = [];
    for (let slot = OBJECT.firstPlaced; slot < OBJECT.slots; slot++) {
        const at = (A.playerPosition & RDRAM_MASK) + slot * OBJECT.stride;
        if (view.getInt16(at + OBJECT.live) === 0) continue;
        out.push({ slot, type: view.getInt16(at + OBJECT.type), at: [view.getFloat32(at), view.getFloat32(at + 4), view.getFloat32(at + 8)] });
    }
    return out;
}

type Vec3 = [number, number, number];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => {
    const length = Math.hypot(...a);
    return [a[0] / length, a[1] / length, a[2] / length];
};
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/* where a point lies from the camera: x right and y up over the distance along its axis, or null behind it */
function fromCamera(view: DataView, [x, y, z]: Vec3): [number, number] | null {
    const f = (address: number) => view.getFloat32(address & RDRAM_MASK);
    const triple = (address: number): Vec3 => [f(address), f(address + 4), f(address + 8)];
    const eye = triple(CAMERA.eye);
    const lookAt = triple(CAMERA.lookAt);
    const forward = unit([lookAt[0] - eye[0], lookAt[1] - eye[1], lookAt[2] - eye[2]]);
    /* as guLookAt builds it: the right is forward × the camera's up; up is right × forward */
    const right = unit(cross(forward, triple(CAMERA.up)));
    const up = cross(right, forward);
    const v: Vec3 = [x - eye[0], y - eye[1], z - eye[2]];
    const depth = dot(v, forward);
    return depth > 0 ? [dot(v, right) / depth, dot(v, up) / depth] : null;
}

describe.runIf(ROM_PATH && SNAPSHOTS)('the enemy types in the replay', () => {
    it('finds each off its placement record (moved since placed) in two snapshots or more, and in view where the screen showed it', () => {
        const r = readRom(romFile(new Uint8Array(fs.readFileSync(ROM_PATH ?? ''))));
        const enemies = new Set<number>(OBJECT_TYPE.enemies);
        const frames = fs.readdirSync(SNAPSHOTS ?? '').filter(f => fs.existsSync(path.join(SNAPSHOTS ?? '', f, 'rdram.bin')));
        const counts: Record<number, [number, number]> = {};
        const shown: string[] = [];
        let inPlay = 0;
        let bossFrames = 0;
        const timerFrames: string[] = [];
        for (const frame of frames) {
            const ram = new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin')));
            const view = new DataView(ram.buffer);
            const state = bhSource.createSession(rdramMemory(ram))?.poll();
            if (!state?.position) continue;
            inPlay++;
            const placed = readPlacements(r, view.getUint32(A.mapIndex & RDRAM_MASK));
            const live = liveObjects(view).filter(o => enemies.has(o.type));
            const mapIndex = view.getUint32(A.mapIndex & RDRAM_MASK);
            const kind = view.getUint8((view.getUint32((A.mapRecords & RDRAM_MASK) + 4 * mapIndex) & RDRAM_MASK) + MAP_RECORD.kind);
            if (kind === MAP_KIND.boss) bossFrames++;
            /* the camera's up is the world's in play (addresses.ts, CAMERA) */
            expect([0, 4, 8].map(k => view.getFloat32((CAMERA.up + k) & RDRAM_MASK)), frame).toEqual([0, 1, 0]);
            /* the game's copy of the kind (D_801779E0) reads the record's; off a stage map gScore is a timer, and no score is sent */
            expect(view.getUint8(SCORE_KIND_COPY & RDRAM_MASK), frame).toBe(kind);
            expect(state.counters?.score === undefined, frame).toBe(kind !== MAP_KIND.stage);
            if (kind !== MAP_KIND.stage) timerFrames.push(frame);
            /* the source sends exactly these, and none on a boss map: this checks its wiring (types, slots, phase), not the offsets, which the counts and SEEN check */
            expect(state.enemies?.map(e => e.id), frame).toEqual(kind === MAP_KIND.boss ? undefined : live.map(o => `object-${o.slot}`));
            for (const o of live) {
                const off = !placed.some(p => p.type === o.type && Math.hypot(p.x - o.at[0], p.y - o.at[1], p.z - o.at[2]) <= OFF_RECORD);
                const [seen, moved] = counts[o.type] ?? [0, 0];
                counts[o.type] = [seen + 1, moved + (off ? 1 : 0)];
                const c = fromCamera(view, o.at);
                if (c && inView(c)) shown.push(`${frame} 0x${o.type.toString(16)}`);
            }
        }
        expect([inPlay, bossFrames]).toEqual([87, 3]);
        expect(timerFrames).toEqual(['050000', '062500', '125000', '175000', '210000']);
        expect(counts).toEqual(SIGHTINGS);
        for (const [frame, type] of SEEN) expect(shown, `${frame} 0x${type.toString(16)}`).toContain(`${frame} 0x${type.toString(16)}`);
    });
});

describe.runIf(RUN_FOLDERS)('the enemy types in runs with close snapshots', () => {
    it.each(RUN_FOLDERS ?? [])('sees them move on their own in %s', folder => {
        const run = RUNS[path.basename(folder)];
        if (!run) throw new Error(`${folder} isn't a run this test knows`);
        const frames = fs.readdirSync(folder).filter(d => fs.existsSync(path.join(folder, d, 'rdram.bin'))).sort();
        expect(frames.length).toBe(run.snapshots);
        const enemies = new Set<number>(OBJECT_TYPE.enemies);
        const paths = new Map<string, { last: [number, number, number]; travelled: number }>();
        for (const frame of frames) {
            const view = new DataView(new Uint8Array(fs.readFileSync(path.join(folder, frame, 'rdram.bin'))).buffer);
            for (const o of liveObjects(view).filter(l => enemies.has(l.type))) {
                const key = `0x${o.type.toString(16)} ${o.slot}`;
                const p = paths.get(key);
                paths.set(key, { last: o.at, travelled: (p?.travelled ?? 0) + (p ? Math.hypot(o.at[0] - p.last[0], o.at[1] - p.last[1], o.at[2] - p.last[2]) : 0) });
            }
        }
        const moving = [...paths].filter(([, p]) => p.travelled > MOVED).map(([key]) => key).sort();
        expect(moving).toEqual(Object.entries(run.moving).flatMap(([type, slots]) => slots.map(s => `0x${Number(type).toString(16)} ${s}`)).sort());
    });
});
