import { describe, expect, it } from 'vitest';
import { validOutput } from './valid-output.js';

const image = (id: string, width: number, height: number) => ({
    kind: 'image' as const,
    id,
    purpose: 'icon' as const,
    width,
    height,
    pixels: new Uint8Array(width * height * 4),
});

describe('validOutput', () => {
    it('takes an image the core takes once its bytes are a reference', () => {
        expect(validOutput(image('golfer_mario', 4, 3))).toBe(true);
    });

    it('refuses an image the core would refuse, though its bytes add up', () => {
        expect(validOutput(image('Golfer_Mario', 4, 3))).toBe(false);
        expect(validOutput(image('golfer_mario', 0, 0))).toBe(false);
    });

    it("refuses an image whose bytes don't fill its size", () => {
        expect(validOutput({ ...image('golfer_mario', 4, 3), pixels: new Uint8Array(4) })).toBe(false);
    });
});
