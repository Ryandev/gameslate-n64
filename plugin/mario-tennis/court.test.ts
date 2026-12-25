import fs from 'node:fs';
import path from 'node:path';
import { LocationMetaSchema, worldToMapPoint, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { COURT, COURT_AFFINE, courtMap, courtSvg, DRAWN, METRES, UNITS_PER_METRE } from './court.js';
import { mtSource } from './source.js';
import { rdramMemory } from '../rdram-memory.js';
import { placed as withPlace } from '../placed.testing.js';

const layer = () => {
    const map = LocationMetaSchema.parse({ name: 'A match', map: courtMap('mario-tennis') }).map;
    const first = map?.layers[0];
    if (!first) throw new Error('the court map has no layer');
    return first;
};

const project = (x: number, z: number, headingDeg = 0) => worldToMapPoint(layer(), { x, y: 0, z, headingDeg });

/* the court rectangle's corners as the SVG draws them */
function courtRect(): { x: number; y: number; w: number; h: number } {
    const rects = [...courtSvg().matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)];
    const court = rects[1];
    if (!court) throw new Error('no court rectangle');
    const [, x, y, w, h] = court.map(Number);
    if (x === undefined || y === undefined || w === undefined || h === undefined) throw new Error('a rectangle without its size');
    return { x, y, w, h };
}

describe("Mario Tennis's court", () => {
    it('is a schema-valid map with the net and both baselines pinned', () => {
        expect(layer().landmarks.map(l => l.id)).toEqual(['net', 'near-baseline', 'far-baseline']);
    });

    it('draws only the shapes the registry serves', () => {
        const tags = new Set([...courtSvg().matchAll(/<\/?([a-zA-Z][\w:.-]*)/g)].map(m => m[1]));
        expect([...tags].sort()).toEqual(['path', 'rect', 'svg', 'title']);
    });

    it("projects the doubles court's corners in game units onto the drawn court's corners", () => {
        const { x, y, w, h } = courtRect();
        const D = COURT.doublesHalfWidth;
        const L = COURT.halfLength;
        expect(project(-D, -L)).toMatchObject({ u: expect.closeTo(x, 1), v: expect.closeTo(y, 1) });
        expect(project(D, L)).toMatchObject({ u: expect.closeTo(x + w, 1), v: expect.closeTo(y + h, 1) });
        /* the near end at the bottom, the near player's right on the right */
        expect(project(0, L).v).toBeGreaterThan(project(0, -L).v);
        expect(project(D, 0).u).toBeGreaterThan(project(-D, 0).u);
        expect(COURT_AFFINE).toEqual([1, 0, DRAWN.halfWidth, 0, 1, DRAWN.halfLength]);
    });

    it.each([
        /* heading 0 faces +z, the near end: down the map */
        [0, 180],
        /* π faces -z, the net from the near end: up */
        [180, 0],
        /* π/2 faces +x, the near player's right: right */
        [90, 90],
        [270, 270],
    ])('turns the game heading %s° into map heading %s°', (game, map) => {
        expect(project(0, 0, game).screenHeadingDeg).toBeCloseTo(map, 6);
    });

    /* players the frames showed on a line (addresses.ts), the line's ITF place within a metre at this scale */
    it.each([
        ['Birdo on the left singles sideline, demo 12930', -56.5, -METRES.singlesHalfWidth],
        ['Mario on the far baseline, demo 12930', -171.3, -METRES.halfLength],
        ['Birdo on the near baseline, demo 11130', 183.2, METRES.halfLength],
    ])('puts %s within a metre of the line', (_, units, metres) => {
        expect(Math.abs(units / UNITS_PER_METRE - metres)).toBeLessThan(1);
    });
});

/*
 * The attract run (`gameslate drive attract <rom> 18600 --video angrylion`, resumed at 9600 with
 * `--every 10`): a snapshot every 10 frames through the singles and doubles demos (addresses.ts).
 * Run with MT_SNAPSHOTS=<its snapshot dir>.
 */
const SNAPSHOTS = process.env.MT_SNAPSHOTS;

describe.skipIf(!SNAPSHOTS)("Mario Tennis's court, from the attract run's snapshots", () => {
    const poll = (frame: number) => {
        const file = path.join(SNAPSHOTS ?? '', String(frame).padStart(6, '0'), 'rdram.bin');
        return mtSource.createSession(rdramMemory(new Uint8Array(fs.readFileSync(file)), 'NM8E.0'))?.poll();
    };
    /* where a read stands on the court, in metres (x across, z along, + the near end) */
    const metres = (p: { x: number; z: number }) => ({ x: p.x / UNITS_PER_METRE, z: p.z / UNITS_PER_METRE });
    const actor = (state: GameState | null | undefined, id: string) => {
        const found = [...(state?.enemies ?? []), ...(state?.npcs ?? [])].find(a => a.id === id);
        if (!found) throw new Error(`no ${id}`);
        return metres(withPlace(found));
    };
    const p1 = (state: GameState | null | undefined) => {
        if (!state?.position) throw new Error('no P1');
        return metres(state.position);
    };

    it('reads every snapshot, and every place it gives is on the drawing', () => {
        const frames = fs.readdirSync(SNAPSHOTS ?? '').filter(f => /^\d+$/.test(f)).map(Number);
        expect(frames.length).toBeGreaterThan(800);
        let placed = 0;
        for (const frame of frames) {
            const state = poll(frame);
            for (const a of [...(state?.position ? [state.position] : []), ...(state?.enemies ?? []).map(withPlace), ...(state?.npcs ?? [])]) {
                const { u, v } = project(a.x, a.z);
                expect(u, `${frame}`).toBeGreaterThanOrEqual(0);
                expect(u, `${frame}`).toBeLessThanOrEqual(2 * DRAWN.halfWidth);
                expect(v, `${frame}`).toBeGreaterThanOrEqual(0);
                expect(v, `${frame}`).toBeLessThanOrEqual(2 * DRAWN.halfLength);
                placed++;
            }
        }
        expect(placed).toBeGreaterThan(1500);
    });

    /* each as the frame's screen shows it, the court fitted to its lines (addresses.ts) */
    it('puts Birdo on the near baseline right of centre, Mario on the far centre line and the ball over the net (11130)', () => {
        const state = poll(11130);
        expect(p1(state).x).toBeGreaterThan(1.5);
        expect(Math.abs(p1(state).z - 11.885)).toBeLessThan(1.5);
        expect(Math.abs(actor(state, 'p2').x)).toBeLessThan(1);
        expect(actor(state, 'p2').z).toBeLessThan(-6.4);
        expect(Math.abs(actor(state, 'ball').z)).toBeLessThan(1);
    });

    it('puts Birdo by the near left singles sideline and Mario on the far baseline right (12930)', () => {
        const state = poll(12930);
        expect(Math.abs(p1(state).x + 4.115)).toBeLessThan(1);
        expect(p1(state).z).toBeGreaterThan(10);
        expect(actor(state, 'p2').x).toBeGreaterThan(3);
        expect(Math.abs(actor(state, 'p2').z + 11.885)).toBeLessThan(1);
    });

    it("puts the ball across the net between 11120 and 11140, Birdo's shot to Mario", () => {
        expect(actor(poll(11120), 'ball').z).toBeGreaterThan(2);
        expect(actor(poll(11140), 'ball').z).toBeLessThan(-2);
    });

    it("puts doubles' four where Bowser's court shows them (16240)", () => {
        const state = poll(16240);
        expect(p1(state).z).toBeGreaterThan(10);
        expect(actor(state, 'p3').z).toBeGreaterThan(0);
        expect(actor(state, 'p3').z).toBeLessThan(6.4);
        expect(actor(state, 'p2').z).toBeLessThan(-6);
        expect(actor(state, 'p4').x).toBeGreaterThan(3);
        expect(Math.abs(actor(state, 'p4').z + 11.885)).toBeLessThan(1);
    });

    it("leaves the ball out while the server holds it, and everything out in a replay (10150, 17300; 10700)", () => {
        expect(poll(10150)?.npcs).toEqual([]);
        expect(poll(10220)?.npcs?.map(n => n.id)).toEqual(['ball']);
        expect(poll(17300)?.npcs?.map(n => n.id)).toEqual(['p3']);
        expect(poll(10700)?.position).toBeNull();
    });
});
