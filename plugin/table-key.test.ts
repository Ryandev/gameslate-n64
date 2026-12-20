import { describe, expect, it } from 'vitest';
import { findHeldName, keyedIdName, keyedItemId, rawKeyName } from './table-key.js';

describe('a value keyed into a table (table-key.ts)', () => {
    it.each<[string, string | undefined, number, string]>([
        ['an entry of the table', 'red_shell', 5, 'item_red_shell'],
        ['a value past it', undefined, 16, 'item-16'],
        ['a negative value', undefined, -1, 'item--1'],
    ])('HACKED-02: streams %s as its inventory id', (_, entry, value, id) => {
        expect(keyedItemId('item', entry, value)).toBe(id);
    });

    it.each<[string, readonly string[] | undefined, string | undefined]>([
        ['an entry, in words', ['driver_bowser', 'item_red_shell'], 'red shell'],
        ['a raw value, by its number', ['driver_bowser', 'item-16'], 'item #16'],
        ['a negative raw value', ['item--1'], 'item #-1'],
        ['none of the kind', ['driver_bowser'], undefined],
        ['an unread inventory', undefined, undefined],
        ['an id of another kind that starts the same', ['items_held'], undefined],
    ])('HACKED-02: names %s', (_, inventory, name) => {
        expect(findHeldName(inventory, 'item')).toBe(name);
    });

    it.each([
        ['no number', 'item-'],
        ['more than a number', 'item-1x'],
        ['a number written another way', 'item-01'],
    ])('refuses a raw id of the kind with %s, rather than tell the AI it holds none', (_, id) => {
        expect(() => findHeldName([id], 'item')).toThrow(`inventory id ${id} is no item and no raw value`);
    });

    it('names a raw value as "<kind> #<value>"', () => {
        expect(rawKeyName('species', 152)).toBe('species #152');
    });

    it.each([
        ['a raw value', 'class-4', 'class #4'],
        ['a negative raw value', 'class--1', 'class #-1'],
        ["a table's entry", '150cc', '150cc'],
        ['an id that only starts like a raw value', 'class-4x', 'class-4x'],
    ])('names %s for the AI', (_, id, name) => {
        expect(keyedIdName(id, 'class')).toBe(name);
    });
});
