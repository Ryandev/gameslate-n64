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
