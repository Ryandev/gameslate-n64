import type { ReferenceEntry, ReferenceSection } from '@gameslate/sdk';
import { ALIEN_WEAPONS, CARRIED_NAMES, FUEL_REFILL } from './carried.js';
import { isLevelId, PLACE_IDS, PLACES, type LevelId } from './places.js';

/*
 * The Reference panel: our own words, fact-checked against walkthroughs (named in the commit that
 * added it), with no game text and no values from the ROM's tables. Every entry always shows:
 * revealWhen means unlocked by progress, and nothing read records which levels a save reached.
 */

const LEVEL_IDS: readonly LevelId[] = PLACE_IDS.filter(isLevelId);

/* the items page's name for a weapon id, as the panel shows it (carried.ts) */
function weaponName(id: number): string {
    const name = CARRIED_NAMES.get(id);
    if (name === undefined) throw new Error(`Body Harvest: no weapon name for id ${id}`);
    return name;
}

/* what each level is like, for the always-shown list; keyed by level so a new one won't compile without */
const LEVEL_SUMMARIES: Readonly<Record<LevelId, string>> = {
    greece: 'Islands, villages and a mainland: the level that teaches vehicles, buildings and harvester waves.',
    java: 'A jungle island with American military bases; boats and aircraft carry much of it.',
    america: 'A Midwestern town and the country around it, crossed by car, truck and on foot.',
    siberia: 'Frozen country where snow and haze hide aliens until they are close.',
    comet: "The aliens' own world: no stages, shield walls or processors, one long fight to the end.",
};

/* tactics for each level */
const LEVEL_NOTES: Readonly<Record<LevelId, readonly string[]>> = {
    greece: [
        'A car is parked within a few steps of where Adam lands: take it before the first wave.',
        `${weaponName(7)} blasts away a boulder that bars the way early on; walk well clear before it goes off.`,
        `The ${weaponName(8)}, found later in the level, throws a beam of sunlight that reaches far and needs no ammunition: the strongest weapon Greece offers, and the answer to more than one puzzle.`,
        `Three weapon crystals here build the ${ALIEN_WEAPONS.greece}.`,
    ],
    java: [
        'Fuel cans are scarce in Java. Keep a good vehicle alive rather than spending cans on whatever is nearest.',
        `${weaponName(9)} can clear a blocked passage as well as a crowd of bugs.`,
        'The later stages are crossed by air: once a base hands over its planes, one of them is the quickest way to go back for anything missed.',
        `Three weapon crystals here build the ${ALIEN_WEAPONS.java}.`,
    ],
    america: [
        'Heavy trucks smash fences and road blocks that stop a car; a gap too wide for a slow vehicle wants the fastest car around and a straight run-up.',
        'Part of the level is crossed on foot: pick off the bugs from a distance with the rifle or the rocket launcher before closing in.',
        `Three weapon crystals here build the ${ALIEN_WEAPONS.america}.`,
    ],
    siberia: [
        'Snow and haze cut the view: watch the radar for aliens and vehicles before they come into sight.',
        "Some of the people here are under the aliens' control and go for Adam. The pistol stuns them without killing.",
        'Jets turn up in the later stages and make crossing back to earlier ground quick.',
        `Three weapon crystals here build the ${ALIEN_WEAPONS.siberia}.`,
    ],
    comet: [
        'Few buildings and nobody to talk to: the level is a running fight against the aliens and their machines.',
        'Alpha 1 power-ups keep the tank going: collect them between fights, since Adam on foot is badly exposed here.',
        'There are no weapon crystals or alien artifacts to find on the Comet.',
    ],
};

const levelEntry = (level: LevelId): ReferenceEntry => ({
    id: level,
    title: PLACES[level],
    notes: [...LEVEL_NOTES[level]],
});

const levels: ReferenceSection = {
    id: 'levels',
    title: 'Levels',
    defaultOpen: true,
    entries: [
        {
            id: 'order',
            title: 'The five levels, in order',
            rows: LEVEL_IDS.map(level => ({ label: PLACES[level], detail: LEVEL_SUMMARIES[level] })),
        },
        /* how a level is laid out, a part an entry: each one's Where and Reward on their own lines (design rule 10) */
        {
            id: 'structure',
            title: 'Stages and shield walls',
            notes: ["Each of the first four levels is cut into stages by the aliens' blue shield walls. The map screen can show the stages and their numbers."],
        },
        {
            id: 'processor',
            title: 'Alien processors',
            where: "One at the end of each stage's missions",
            reward: 'Destroyed: a gap in the wall to the next stage, and a status beacon for Adam',
        },
        {
            id: 'beacons',
            title: 'Status beacons',
            notes: ['A beacon saves the game, and can be used again later to save more progress or to beam to Alpha Command or to another beacon.'],
        },
        {
            id: 'boss',
            title: "The level's boss",
            where: 'After the last stage, fought from the Alpha 1, a heavily armed hovercraft tank',
            notes: ['Every limb has a health bar of its own and must go before the body can be hurt.'],
        },
        {
            id: 'crystals',
            title: 'Weapon crystals',
            where: 'Three in each of the first four levels, in chests inside buildings',
            reward: [{ count: 3, text: 'A powerful alien weapon for use on foot in that level' }],
        },
        {
            id: 'artifacts',
            title: 'Alien artifacts',
            where: 'Three in each of the first four levels, in chests inside buildings',
            reward: [{ count: 3, text: "A rematch with that level's boss, from the save's options" }],
        },
        ...LEVEL_IDS.map(levelEntry),
    ],
};

const vehicles: ReferenceSection = {
    id: 'vehicles',
    title: 'Vehicles & fuel',
    entries: [
        {
            id: 'kinds',
            title: 'What each kind is good for',
            rows: [
                { label: 'Cars, vans and motorbikes', detail: 'Quick to reach a harvester wave, but a few hits wreck them.' },
                { label: 'Trucks', detail: 'Slower; the heavy ones push through fences and barriers.' },
                { label: 'Boats', detail: 'The way across water: Adam can only swim a short way.' },
                { label: 'Planes and helicopters', detail: 'Reach ground nothing else can and cross a level fast; land gently, as a steep dive ends in a crash.' },
                { label: 'Tanks and armoured cars', detail: 'Thick armour and guns of their own, at the cost of speed: the best answer to big aliens and large waves.' },
                { label: 'Alpha 1', detail: 'The time machine as a hovercraft tank, driven in the boss fights and on the Comet.' },
            ],
        },
        {
            id: 'driving',
            title: 'Why drive',
            notes: [
                'Almost every vehicle is faster than Adam on foot, and its armour takes hits that would otherwise land on him. He comes out unhurt when one blows up.',
                "A vehicle's hit points are its own, apart from Adam's. Heart power-ups mend whatever he is in.",
                "Adam's own weapons fire from most vehicles, though the cab narrows where he can aim. A vehicle with guns of its own lists them in place of his while he is aboard.",
                'Some missions need a particular kind of vehicle: a boat to cross water, an aircraft to reach the next stage.',
                'A console inside Alpha Command puts every vehicle back where it started, useful when the one needed was destroyed, crashed or sank.',
            ],
        },
        {
            id: 'fuel',
            title: 'Fuel',
            notes: [
                'All vehicles burn the same fuel, but some drink far faster than others, and some start with less than a full tank. One that runs dry stops dead.',
                `Fuel cans are found in containers inside buildings and join the weapons list as a ${weaponName(FUEL_REFILL)}. Sitting in a vehicle, the pause menu's refuel option spends one to fill its tank.`,
                'Before spending a can, look on the map for another vehicle close by: a full one may be better than refuelling an empty one.',
                'The fuel gauge flashes when it runs low, and the status strip turns to a warning at the same point.',
            ],
        },
    ],
};

const fighting: ReferenceSection = {
    id: 'fighting',
    title: 'Fighting the harvest',
    entries: [
        {
            id: 'harvester-waves',
            title: 'Harvester waves',
            notes: [
                'When a wave lands, an alert comes up and an arrow points the way. Get there quickly, ideally in a vehicle: every second costs lives.',
                'The Harvester, a big spider-like alien, sends out green capture blobs that seize people and carry them back. Kill it first, with shots to the head.',
                'Flying scouts pick out buildings with people inside for a larger alien to break open; drones guard the Harvester and attack people. Take the drones next.',
                'If a single wave takes too many people, they are turned into a Mutant: a heavily armed brute that leaps at Adam wherever he is and does not stop chasing. Keep moving.',
                "The meter for lives lost counts every death, including people Adam's own shots or wheels kill. If it fills, the game is over.",
            ],
        },
        {
            id: 'targeting',
            title: 'Aiming',
            notes: [
                'Automatic aim locks onto the closest alien in front of Adam and leaves him free to move, but it cannot pick one target out of a group.',
                'Manual aim picks any target but holds Adam in place apart from rolling aside, or a vehicle to going forwards and back. Use it from a safe vantage point.',
                'Deal with whatever is attacking hardest first, which is usually the biggest. Some aliens take more damage from behind or the side.',
            ],
        },
        {
            id: 'weapons',
            title: "Adam's weapons",
            rows: [
                { label: weaponName(2), detail: 'Unlimited ammunition, but weak.' },
                { label: `${weaponName(3)}, ${weaponName(4)}, ${weaponName(5)}`, detail: 'Each needs ammunition of its own type, which may turn up before the gun does. Trade damage per shot against rate of fire.' },
                { label: weaponName(6), detail: 'Heavy damage from a safe distance: kept for the big aliens.' },
                { label: `${weaponName(7)} and ${weaponName(9)}`, detail: 'Clear blocked ways as well as aliens; keep Adam clear of the blast.' },
                { label: weaponName(8), detail: "Greece's beam of sunlight: long reach, no ammunition." },
                { label: "The level's alien weapon", detail: "Built from the level's three weapon crystals, on foot only, in that level only." },
            ],
        },
        {
            id: 'health',
            title: 'Staying alive',
            notes: [
                'Larger aliens drop heart power-ups when killed, and some when only wounded. Power-ups drift towards Adam.',
                'Some containers inside buildings restore health, and standing still away from the fighting brings it back slowly. Alpha Command restores it too.',
                "Water is dangerous: Adam's armour is heavy, a blue bar drains while he swims, and once it empties he takes damage.",
                'Time outside stops while Adam is inside a building, so search every room without hurrying.',
            ],
        },
    ],
};

/** The pack's reference sections. */
export const REFERENCE: ReferenceSection[] = [levels, vehicles, fighting];
