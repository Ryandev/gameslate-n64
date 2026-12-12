import { describe, expect, it } from 'vitest';
import { contrast, luminance, mix, n64Theme } from './n64-theme.js';

/* the themes themselves are checked against the sdk's rules in theme.test.ts */
describe('N64 themes', () => {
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
