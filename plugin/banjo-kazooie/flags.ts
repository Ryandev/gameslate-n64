/*! Derived from banjo.decomp/banjo-kazooie (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import { inCubeGrid, type CubeGrid } from './map-models.js';
import type { BkFlagNode, BkSetup } from './setup.js';

/*
 * The flag nodes as the game files them when a map loads, and the id a collectible standing among
 * them takes (gccube.c, code_A5BC0.c).
 *
 * Filing: func_803062D0 walks sCubeList's cubes in memory order, x fastest, then y, then z
 * (__code7AF80_getCubeAtPosition), only those of the grid (a cell outside it went to the spare
 * cube, sCubeList.unk3C, which it never walks; map-models.ts), and func_803303B8 walks each cube's node props as
 * __codeA5BC0_initPropPointerForCube left them: flag nodes are copied to the back of the list from
 * its end, so a cube's flag nodes come in the reverse of the file's order. func_80306AA8 puts each
 * node in the first group of its id holding a node it overlaps (func_80306534: centres closer than
 * the radii's sum, in x/z), or starts a new group at the end. Then
 * __code7AF80_concatElementsAndRemoveEmpty joins each later group of an id into the first that
 * overlaps it, keeping the groups' order; it tests the boundary list (D_8036A9BC) rather than the
 * one it is given, so it joins only in a map that places boundary nodes (category 7).
 *
 * Lookup: func_80307164 returns the first group, in that order, with a node whose circle holds
 * the position strictly inside (x/z only), and func_80306DBC that group's id.
 */

export interface FlagGroup {
    flag: number;
    nodes: BkFlagNode[];
}

const overlaps = (a: BkFlagNode, b: BkFlagNode) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2 < (a.radius + b.radius) ** 2;
const touches = (g: FlagGroup, node: BkFlagNode) => g.nodes.some(n => overlaps(n, node));

/** The flag nodes in the order func_803062D0 files them: cubes by z, y, x; each cube's flag nodes last to first. */
export function filingOrder(flags: readonly BkFlagNode[]): BkFlagNode[] {
    const indexed = flags.map((node, i) => ({ node, i }));
    indexed.sort((a, b) => {
        const [ax, ay, az] = a.node.cell;
        const [bx, by, bz] = b.node.cell;
        return az - bz || ay - by || ax - bx || b.i - a.i;
    });
    return indexed.map(e => e.node);
}

/** The groups as the game holds them once the map has loaded (D_8036A9D4). */
export function fileFlagNodes({ flags, boundaries }: Pick<BkSetup, 'flags' | 'boundaries'>, grid: CubeGrid): FlagGroup[] {
    const groups: FlagGroup[] = [];
    for (const node of filingOrder(flags.filter(n => inCubeGrid(grid, n.cell)))) {
        const group = groups.find(g => g.flag === node.flag && touches(g, node));
        if (group) group.nodes.push(node);
        else groups.push({ flag: node.flag, nodes: [node] });
    }
    if (!boundaries.some(cell => inCubeGrid(grid, cell))) return groups;
    const joined: FlagGroup[] = [];
    const rest = groups;
    /* each group in order takes in every later group of its id that overlaps it (concatElementsAndRemoveEmpty) */
    for (let first = rest.shift(); first; first = rest.shift()) {
        const into = first;
        const joins = (later: FlagGroup) => later.flag === into.flag && later.nodes.some(n => touches(into, n));
        /* the game restarts its scan of the later groups after each join, so take the first that joins every time */
        for (let i = rest.findIndex(joins); i >= 0; i = rest.findIndex(joins)) {
            for (const later of rest.splice(i, 1)) for (const n of later.nodes) into.nodes.push(n);
        }
        joined.push(into);
    }
    return joined;
}

/** The flag a position stands in (func_80307164 then func_80306DBC), or null for none. */
export function flagAt(groups: readonly FlagGroup[], x: number, z: number): number | null {
    for (const g of groups) if (g.nodes.some(n => (x - n.x) ** 2 + (z - n.z) ** 2 < n.radius ** 2)) return g.flag;
    return null;
}
