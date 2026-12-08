/* the character ids the replays showed on court (addresses.ts); the rest go by number */
export const CHARACTER_NAMES: Readonly<Record<string, string>> = {
    2: 'Mario',
    9: 'Wario',
    10: 'Luigi',
    12: 'Birdo',
};

export function characterName(id: number): string {
    return CHARACTER_NAMES[String(id)] ?? `character ${id}`;
}
