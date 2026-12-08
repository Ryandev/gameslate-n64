import type { ReferenceSection } from '@gameslate/sdk';

/* The Reference panel: what each mode asks of the player, in our own words (data-licensing.md:
 * game rules stated as text). */

export const STADIUM_REFERENCE: ReferenceSection[] = [
    {
        id: 'modes',
        title: 'Modes',
        defaultOpen: true,
        entries: [
            {
                id: 'cups',
                title: 'Stadium cups',
                notes: [
                    'Register six Pokémon, then pick three of them before each battle. Beat every trainer of a cup to clear it.',
                    'Your own Pokémon come from a Game Boy Pokémon game in a Transfer Pak; without one, take rental Pokémon.',
                ],
                rows: [
                    { label: 'Pika Cup', detail: 'Levels 15 to 20; the three picked may total 50 levels at most' },
                    {
                        label: 'Petit Cup',
                        detail: 'Levels 25 to 30; the three picked may total 80 levels at most; only unevolved Pokémon up to 2 m tall and 20 kg',
                    },
                    { label: 'Poké Cup', detail: 'Levels 50 to 55; the three picked may total 155 levels at most. Four classes: Poké, Great, Ultra and Master Ball' },
                    { label: 'Prime Cup', detail: 'Any level. Four classes, as the Poké Cup' },
                ],
            },
            {
                id: 'castle',
                title: 'Gym Leader Castle',
                notes: [
                    "The eight Kanto gym leaders, each after their gym's trainers, listed here in badge order: Brock, Misty, Lt. Surge, Erika, Koga, Sabrina, Blaine, Giovanni.",
                    'Then the Elite Four (Lorelei, Bruno, Agatha, Lance) and the champion, your rival.',
                ],
            },
            {
                id: 'mewtwo',
                title: 'VS Mewtwo',
                notes: [
                    'Opens once every Stadium tournament is won (the Pika and Petit Cups, and all four classes of the Poké and Prime Cups) and Gym Leader Castle is cleared.',
                    'Mewtwo fights alone against your six.',
                ],
            },
            {
                id: 'game-paks',
                title: 'With a Game Pak',
                notes: [
                    'GB Tower plays the Game Boy Pokémon game in the Transfer Pak on the TV.',
                    "Pokémon Lab sorts and trades the Pokémon and items in the Game Pak's boxes.",
                ],
            },
        ],
    },
];
