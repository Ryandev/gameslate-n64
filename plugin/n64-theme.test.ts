import { describe, expect, it } from 'vitest';
import plugin from './live.js';
import { contrast, luminance, mix, n64Theme } from './n64-theme.js';

/* text on what it sits on, as the app draws it (docs/game-skins.md, the UI checklist) */
const TEXT_PAIRS = [
    ['ink', 'appBg'],
    ['ink', 'surface'],
    ['ink', 'surfaceSubtle'],
    ['muted', 'appBg'],
    ['muted', 'surface'],
    ['accent', 'appBg'],
    ['accent', 'surface'],
    ['activeInk', 'activeBg'],
    ['highlight', 'appBg'],
    ['pageInk', 'pageTop'],
    ['pageInk', 'pageBottom'],
] as const;

/* SKIN-04: below this mean distance two games' shells read as one (Body Harvest and Star Fox 64
 * were 8.4 apart, both navy with a blue accent) */
const MIN_THEME_DELTA_E = 12;
/* pairs still alike because one game's demo showed nothing to sample: shrinks only */
const AWAITING_SCREENS = new Set(['diddy-kong-racing / pokemon-puzzle-league']);

/* sRGB → CIELAB (D65), for distances that match how different colours look */
function cielab(hex: string): [number, number, number] {
    const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const [r, g, b] = [1, 3, 5].map(i => lin(parseInt(hex.slice(i, i + 2), 16) / 255)) as [number, number, number];
    const f = (v: number) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
    const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
    const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const deltaE = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.map((v, i) => v - (b[i] ?? v)));

describe('N64 themes', () => {
    /* SKIN-01 */
    it('gives every game it ships a theme', () => {
        const bare = plugin.packs.filter(p => p.theme === undefined).map(p => p.id);
        expect(bare).toEqual([]);
    });

    /* SKIN-02 */
    it.each(plugin.packs.map(p => [p.id, p] as const))('%s: every text reads at 4.5:1 or better, on a dark base', (_id, pack) => {
        const colors = pack.theme?.colors ?? {};
        expect(luminance(colors.appBg ?? '')).toBeLessThan(0.03);
        const failing = TEXT_PAIRS.flatMap(([text, under]) => {
            const ratio = contrast(colors[text] ?? '', colors[under] ?? '');
            return ratio < 4.5 ? [`${text} on ${under}: ${ratio.toFixed(2)}`] : [];
        });
        expect(failing).toEqual([]);
    });

    /* SKIN-04: the seed colours, by distance in CIELAB, so two games never share a look */
    it('keeps every two games apart: their colours differ by a mean ΔE of 12 or more', () => {
        const seeds = plugin.packs.map(p => {
            const c = p.theme?.colors ?? {};
            return [p.id, [c.appBg, c.accent, c.pageTop, c.pageBottom].map(h => cielab(h ?? ''))] as const;
        });
        const close = seeds.flatMap(([a, ca], i) =>
            seeds.slice(i + 1).flatMap(([b, cb]) => {
                const mean = ca.reduce((sum, lab, k) => sum + deltaE(lab, cb[k] ?? lab), 0) / ca.length;
                const pair = `${a} / ${b}`;
                return mean < MIN_THEME_DELTA_E && !AWAITING_SCREENS.has(pair) ? [`${pair}: ${mean.toFixed(1)}`] : [];
            }),
        );
        expect(close).toEqual([]);
    });

    /* SKIN-04: the accent marks what's selected; green means done (Star Fox 64's logo green made
     * the selected Main Quests tab look done) */
    it.each(plugin.packs.map(p => [p.id, p.theme?.colors?.accent ?? ''] as const))(
        "%s: the accent isn't a done green",
        (_id, accent) => {
            const [, a, b] = cielab(accent);
            const hue = (Math.atan2(b, a) * 180) / Math.PI;
            /* the app's done greens sit at a hue of 139-143; yellows (Mario Party's pale one, 101) don't */
            expect(Math.hypot(a, b) > 25 && hue > 115 && hue < 170).toBe(false);
        },
    );

    it('measures colour distance as CIELAB does', () => {
        expect(deltaE(cielab('#000000'), cielab('#ffffff'))).toBeCloseTo(100, 0);
        expect(deltaE(cielab('#ffd23f'), cielab('#ffd23f'))).toBe(0);
    });

    it('picks dark lettering for a light page and light lettering for a dark one', () => {
        const light = n64Theme({ base: '#0b1230', accent: '#ffd23f', page: ['#ffd23f', '#c99a12'] });
        const dark = n64Theme({ base: '#120605', accent: '#d98a3a', page: ['#5a4a3e', '#2a2018'] });
        expect(luminance(light.colors?.pageInk ?? '')).toBeLessThan(0.05);
        expect(luminance(dark.colors?.pageInk ?? '')).toBeGreaterThan(0.8);
    });

    it('mixes and measures as WCAG does', () => {
        expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
        expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
        expect(() => contrast('red', '#ffffff')).toThrow(/#rrggbb/);
    });
});
