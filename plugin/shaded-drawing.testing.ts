import { decodeHeights, type FloorplanDrawingOutput, type FloorplanLayer } from '@gameslate/sdk';

/** For the tests: the layers of a shaded map that a device that can't shade draws over the rest (HEIGHTS-09). */
export const flatLayers = (drawing: Pick<FloorplanDrawingOutput, 'layers'>): FloorplanLayer[] => drawing.layers.filter(l => l.ground ?? l.walls);

/** For the tests: what a shaded map draws by height: its ground's corners and its walls' spans, lowest first. */
export function shadedHeights(drawing: FloorplanDrawingOutput): { ground: number[]; walls: Array<[low: number, high: number]>; reach: number } {
    if (!drawing.heights) throw new Error('no heights');
    const { triangles, walls } = decodeHeights(drawing.heights.data);
    const ground = [...new Set([...triangles].filter((_, i) => i % 3 === 2))].sort((a, b) => a - b);
    const spans = Array.from({ length: walls.length / 6 }, (_, i): [number, number] => [walls[i * 6 + 4] ?? NaN, walls[i * 6 + 5] ?? NaN]);
    return { ground, walls: spans.sort((a, b) => a[0] - b[0]), reach: drawing.heights.reach };
}
