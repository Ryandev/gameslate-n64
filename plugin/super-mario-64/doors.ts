import type { Sm64SaveFlag } from './source.js';

/* Star doors: the stars each needs (oBhvParams >> 24) and the save flag its unlocking sets, from
 * get_door_save_file_flag and interact_door (interaction.c); the endless stairs set none */
export const DOORS: ReadonlyArray<{ id: string; stars: number; opens: string; flag?: Sm64SaveFlag }> = [
    { id: 'pss', stars: 1, opens: "The Princess's Secret Slide", flag: 'pssDoorUnlocked' },
    { id: 'wf', stars: 1, opens: "Whomp's Fortress", flag: 'wfDoorUnlocked' },
    { id: 'jrb', stars: 3, opens: 'Jolly Roger Bay', flag: 'jrbDoorUnlocked' },
    { id: 'ccm', stars: 3, opens: 'Cool, Cool Mountain', flag: 'ccmDoorUnlocked' },
    { id: 'bitdw', stars: 8, opens: 'Bowser in the Dark World', flag: 'bitdwDoorUnlocked' },
    { id: 'bitfs', stars: 30, opens: 'Dire, Dire Docks and Bowser in the Fire Sea', flag: 'bitfsDoorUnlocked' },
    { id: 'third-floor', stars: 50, opens: 'The third floor', flag: 'fiftyStarDoor' },
    { id: 'endless-stairs', stars: 70, opens: 'The endless stairs to Bowser in the Sky' },
];

/** The door with this id: a miss is a typo. */
export function doorById(id: string) {
    const door = DOORS.find(d => d.id === id);
    if (door === undefined) throw new Error(`Super Mario 64: no star door ${id}`);
    return door;
}
