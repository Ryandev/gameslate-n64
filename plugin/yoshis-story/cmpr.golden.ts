/* Written from a format description (no reference implementation consulted); MIT. A synthetic cmpr stream built by cmpr.encode.ts; its output was taken from the original routine, run as a black box on the dev machine (not committed), on 2026-12-05. */

/* Two flag words, copies with overlap and long reach, a 4-byte gap before the literal stream and 3 unused tail bytes. */
export const cmprGoldenInput =
    '434d5052000000450000003b00000000534d5352303000000000003b00000010fb7ff0040000e800d013101deeeeeeee' +
    '796f736869213f6162636465666768696a5aeeeeee';

export const cmprGoldenOutput =
    '796f736869796f736869796f736869796f736869796f73213f3f3f3f6162636465666768696a6869796f73213f3f3f3f' +
    '6162636465665a3f3f3f61';
