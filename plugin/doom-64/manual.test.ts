import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spoilerProblems, type GameState, type ReferenceSection } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { ADDRESSES as A } from './addresses.js';
import { readLevel } from './level.js';
import { D64_MANUAL } from './manual.js';
import { levelLandmarks } from './map.js';
import { d64Pack } from './pack.js';
import { PICKUPS } from './pickups.js';
import { KEY_THINGS, keyPin, pickupPin } from './pins.js';
import { MAPS } from './places.js';
import { d64State, MONSTERS, SKILLS, type D64Mobj, type D64Raw } from './source.js';
import { d64Extractor } from './assets.js';
import { buildWad, roomLevel } from './synthetic-wad.js';
import { IWAD_ROM_OFFSET, readWad } from './wad.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const registryDir = path.join(here, '..', 'registry', 'games', 'doom-64');
const cat = d64Pack.catalogue;

/* about one line beside a picture at phone width (the core's ui:demo, QUEST-08) */
const SUMMARY_MAX_CHARS = 64;

/* Every string value in a tree, leaving out ids and conditions (they're never drawn). */
const NOT_DRAWN = new Set(['id', 'when', 'revealWhen', 'collectedBy', 'hiddenWhen', 'done']);
function stringsOf(value: unknown): string[] {
    if (typeof value === 'string') return [value];
    if (Array.isArray(value)) return value.flatMap(stringsOf);
    if (value !== null && typeof value === 'object')
        return Object.entries(value).flatMap(([k, v]) => (NOT_DRAWN.has(k) ? [] : stringsOf(v)));
    return [];
}

/* each line the manual draws, tagged by where it sits */
function manualLines(manual: readonly ReferenceSection[]): string[] {
    return manual.flatMap(s => [
        `${s.id} title: ${s.title}`,
        ...(s.intro !== undefined ? [`${s.id} intro: ${s.intro}`] : []),
        ...s.entries.flatMap(e => [
            `${e.id} title: ${e.title}`,
            ...(e.summary !== undefined ? [`${e.id} summary: ${e.summary}`] : []),
            ...(e.rows ?? []).map(r => `${e.id} row: ${r.label} = ${r.detail}`),
            ...(e.notes ?? []).map(n => `${e.id} note: ${n}`),
        ]),
    ]);
}

/*
 * The manual word for word, written out here (not read from the code under test), so any edit
 * to a line is read again (D64REF-01, D64REF-04).
 */
const MANUAL_LINES: readonly string[] = [
    'backstory title: Backstory',
    'backstory intro: How things stand as the game opens.',
    'backstory_setup title: Why you’re back',
    'backstory_setup summary: Demons fill the base you cleared once before.',
    'backstory_setup row: You = The marine who fought them the first time.',
    'backstory_setup row: Where = The same installations, closed off ever since.',
    'backstory_setup row: Why now = Something left behind is raising them.',
    'how_to_play title: How to Play',
    'how_to_play intro: Starting, the buttons, getting about, weapons, health, dangers, secrets and saving.',
    'how_new_game title: Starting a game',
    'how_new_game summary: Press START on the title, then New Game and a skill.',
    'how_new_game row: Be Gentle! = Hits on you do half damage, and ammo pickups give twice as much.',
    'how_new_game row: Bring it on! = The same monsters and items as the skill above, without its help.',
    'how_new_game row: I own Doom! = Its own mix of monsters and items.',
    'how_new_game row: Watch me die! = Another mix of its own.',
    'how_new_game note: With a Controller Pak in and no game note on it yet, New Game first offers to make a game note on it, to keep passwords in.',
    'how_controls title: Controls',
    'how_controls summary: The first of the five preset layouts.',
    'how_controls row: Control Stick or Control Pad = Walk forward and back; turn.',
    'how_controls row: Z = Fire.',
    'how_controls row: L and R = Sidestep left and right.',
    'how_controls row: C Right = Use: doors, switches, lifts.',
    'how_controls row: C Up = The automap.',
    'how_controls row: C Left, held = Run.',
    'how_controls row: C Down, held = Turning sidesteps instead.',
    'how_controls row: B and A = Next weapon up, and back down.',
    'how_controls row: START = Pause, and the menus.',
    'how_controls note: Options, then Control Pad, swaps to another preset or sets each button yourself.',
    'how_getting_about title: Doors, keys and the automap',
    'how_getting_about summary: Use opens most things; coloured doors want a key.',
    'how_getting_about row: Keys = Blue, yellow and red, each a keycard or a skull key. Either one opens its colour’s doors.',
    'how_getting_about row: Keys, after the exit = Gone: each level’s keys are its own.',
    'how_getting_about row: Teleporters = Walk into one.',
    'how_getting_about row: Automap = Textured, then lines only, then off: one press each.',
    'how_getting_about row: While Use is held = The stick scrolls the automap; L zooms in, R out.',
    'how_getting_about note: The game doesn’t stop while the automap is up.',
    'how_weapons title: Weapons and ammo',
    'how_weapons summary: You start with the Fist and Pistol. Walk over others.',
    'how_weapons row: No ammo = Chainsaw, Fist.',
    'how_weapons row: Bullets = Pistol, Chaingun. Carry 200.',
    'how_weapons row: Shells = Shotgun; Super Shotgun, two a shot. Carry 50.',
    'how_weapons row: Rockets = Rocket Launcher; its blast hurts you up close. Carry 50.',
    'how_weapons row: Cells = Plasma Rifle; BFG 9000, 40 a shot, fired after a moment’s charge. Carry 300.',
    'how_weapons note: B steps through what you hold in this order: Chainsaw, Fist, Pistol, Shotgun, Super Shotgun, Chaingun, Rocket Launcher, Plasma Rifle, BFG 9000. A steps back, but from the Chainsaw it goes to the Fist.',
    'how_weapons note: A new weapon goes straight to your hands; one you hold already gives its ammo.',
    'how_weapons note: Ammo lies in small and large pickups. The Backpack doubles what you can carry and adds some of each.',
    'how_health title: Health and armor',
    'how_health summary: You start at 100 health. At 0 you die.',
    'how_health row: Stimpack = +10 health, up to 100.',
    'how_health row: Medikit = +25 health, up to 100.',
    'how_health row: Health bonus = +2 health, up to 200.',
    'how_health row: Soulsphere = +100 health, up to 200.',
    'how_health row: Armor bonus = +2 armor, up to 200.',
    'how_health row: Armor = Armor at 100; it takes a third of each hit.',
    'how_health row: Mega armor = Armor at 200; it takes half of each hit.',
    'how_health row: Megasphere = Health and armor both at 200.',
    'how_health row: Berserk = Health up to 100, and a much harder punch until the level ends.',
    'how_health note: A suit stays on the floor while yours is as good or better. Armor runs down as it takes hits.',
    'how_powerups title: Power-ups',
    'how_powerups summary: Each wears off after its time, or as the level ends.',
    'how_powerups row: Invulnerability = 30 seconds: nothing hurts you.',
    'how_powerups row: Partial invisibility = 1 minute: monsters’ shots go wide of you.',
    'how_powerups row: Radiation suit = 1 minute: harmful floors leave you be, but the worst kind can still sting.',
    'how_powerups row: Light amplification visor = 2 minutes: dark places look lit.',
    'how_powerups row: Computer area map = This level: the automap shows all of it.',
    'how_dangers title: Dangers',
    'how_dangers summary: Floors, ceilings, and monsters turning on each other.',
    'how_dangers row: Floors = Ooze and the like, in three strengths, hurt for as long as you stand in them.',
    'how_dangers row: Ceilings = Some come down hard on whoever is under them.',
    'how_dangers row: Monsters = One hurt by another may turn on it.',
    'how_secrets title: Secrets',
    'how_secrets summary: Each secret found counts toward the level’s share.',
    'how_secrets note: A secret is a hidden area, or a pickup that counts as one. Some walls open with Use; other hidden doors answer a switch somewhere else.',
    'how_secrets note: A few levels hide a second exit, to a level off the main run.',
    'how_secrets note: The Map pins each secret area.',
    'how_saving title: Finishing a level, and saving',
    'how_saving summary: Each exit gives a password for the next level.',
    'how_saving row: Each level = Done once you reach its exit.',
    'how_saving row: The tally = Your share of the level’s kills, items and secrets, and your time.',
    'how_saving row: In a password = The level, the skill, your weapons and backpack, and your ammo, health and armor rounded.',
    'how_saving row: Not in it = Keys.',
    'how_saving row: Entering one = Options, then Password.',
    'how_saving row: Controller Pak = Keeps passwords in slots: C Left and C Right together stores one after a level, or loads one from the slot list that Password opens.',
    'how_dying title: Dying',
    'how_dying summary: No lives: a death starts the level over.',
    'how_dying row: The level = From its start, every monster back.',
    'how_dying row: You = 100 health, the Fist and the Pistol, and 50 bullets.',
    'how_dying row: Restart Level = On the pause menu; it does the same.',
];

/*
 * What the manual leaves to the game (D64REF-03): where the demons lead the marine, what the
 * creature is and its kin, the weapon the game adds and the three things that power it, and how
 * the game ends. Names as whole words in any case; turns as stems, so a retelling in other words
 * is caught too (proved below).
 */
const HELD_BACK: ReadonlyArray<readonly [string, RegExp]> = [
    ['the weapon the game adds', /\b(un-?ma(k|yk)\w*|laser\w*|carbine\w*|new gun|flesh\w*)/i],
    ['what powers it', /\b(artifacts?|artefacts?|relics?|upgrad\w*|three keys|(ancient|sacred|demon\w*|old) keys|keys of the demons|power(s|ed)? (it|the gun|that gun))\b/i],
    ['the creature', /\b(mother|sister|resurrect\w*|queen|matriarch|spawner|leader|the one who made them)\b/i],
    [
        'where they lead',
        /\b(hell\w*|underworld|netherworld|abyss|inferno|realm|dimension|the pit|their (own )?world|where (they|it) came from|lur(e|ed|es|ing)|trap(ped|s)?|bait\w*|drawn (in|into|down)|drag\w* (you )?(down|into))\b/i,
    ],
    [
        'a fight won',
        /\b(final (boss|fight|battle|level|map)|last (boss|fight|level|map|demon|of them)|boss\w*|defeat\w*|slay\w*|slain|vanquish\w*|(kill|destroy|beat)\w* (it|her|the creature))\b/i,
    ],
    [
        'how it ends',
        /\b(ending|finale|the end\b|forever|for good|stay\w* (behind|below|down|there|to)|remain\w*|never (\w+ )?(return\w*|comes? back|go(es)? (home|back))|sacrific\w*)/i,
    ],
];
const tellsHeldBack = (text: string) => HELD_BACK.filter(([, re]) => re.test(withoutOpenNames(text))).map(([what]) => what);

/*
 * The strings that may name the held-back weapon and monster anyway, by where they are drawn, as a
 * literal: the weapon's own slot and pin (the app draws an item's name only once it's held, or as
 * "?" before, SPOILERS-05, 07), the monster's dot, drawn live in its own level only, and "Artifact"
 * in the three pickups' slots and pins and the grid's title and category, the pack's own neutral
 * word for them. Anywhere else the same string is swept like any other.
 */
const MAY_NAME = {
    slots: ['Unmaker', 'Artifact 1', 'Artifact 2', 'Artifact 3', 'Artifacts', 'Keys and artifacts'],
    pins: ['Unmaker', 'Artifact 1', 'Artifact 2', 'Artifact 3'],
    dots: ['Mother Demon'],
} as const;
const except = (strings: readonly string[], exempt: readonly string[]) => strings.filter(s => !exempt.includes(s));

const FIXED = 65536;
const MF_SHOOTABLE_COUNTKILL = 0x400004;
const BODY: D64Mobj = { address: 0x80143f60, x: 0, y: 0, z: 0, angle: 0, flags: 0x4, player: A.player, type: 0, health: 100 };

/* a level read with everything held and every monster alive, on each skill (a hacked one too) */
function levelStates(): GameState[] {
    const monsters: D64Mobj[] = [...MONSTERS.keys()].map((type, i) => ({
        ...BODY,
        address: 0x80150000 + i * 0x100,
        x: i * 64 * FIXED,
        flags: MF_SHOOTABLE_COUNTKILL,
        player: 0,
        type,
        health: 100,
    }));
    const raw = (map: number, skill: number): D64Raw => ({
        drawerStatus: 1,
        demoPlayback: 0,
        skill,
        map,
        player: {
            mo: BODY.address,
            health: 200,
            armor: 200,
            cards: [1, 1, 1, 1, 1, 1],
            artifacts: 7,
            backpack: 1,
            weapons: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
            ammo: { bullets: 400, shells: 100, cells: 600, rockets: 100 },
            maxAmmo: { bullets: 400, shells: 100, cells: 600, rockets: 100 },
            kills: 1,
            items: 1,
            secrets: 1,
        },
        body: BODY,
        things: monsters,
        totals: { kills: 10, items: 10, secrets: 10 },
        sectorFlags: [0x20],
        itemsSeen: [],
    });
    return MAPS.flatMap((_, i) => [0, 1, 2, 3, 4].map(skill => d64State(raw(i + 1, skill), 0)));
}

/* every map pin string: the synthetic level's pins, and every key and pickup on every placing */
function pinStrings(): string[] {
    const level = readLevel(readWad(buildWad(roomLevel()), 'test'), 'MAP01');
    /* its secret sector on the tag the macro copies flags over, so the untracked note shows */
    const untracked = { ...level, sectors: level.sectors.map(s => ({ ...s, tag: level.flagCopyTags[0] ?? 0 })) };
    const placings = [1, 2, 4, 3, 7, 0x20 | 7, 0x100 | 1];
    const things = [...KEY_THINGS.keys(), ...PICKUPS.keys()].flatMap(type =>
        placings.flatMap(options => [0, 5].map(tid => ({ x: 0, y: 0, z: 0, angle: 0, type, options, tid }))),
    );
    const pins = [
        ...levelLandmarks(level, 'map-01'),
        ...levelLandmarks(untracked, 'map-01'),
        ...things.flatMap((t, i) => [keyPin(t, i), pickupPin(t, i, 'map-01')]),
    ];
    return pins.flatMap(p => (p ? [p.label, p.context ?? ''] : []));
}

const romFile = (name: string, bytes: Uint8Array) => ({ name, size: bytes.length, read: (offset: number, length: number) => bytes.subarray(offset, offset + length) });
/* a US 1.0 header with a WAD holding MAP01 at the WAD's offset; and a v1.1 header */
function roms() {
    const wad = buildWad([
        { name: 'MAP01', data: buildWad(roomLevel()) },
        { name: 'ENDOFWAD', data: new Uint8Array(0) },
    ]);
    const us = new Uint8Array(IWAD_ROM_OFFSET['NDME.0'] + wad.length);
    us.set([0x80, 0x37, 0x12, 0x40]);
    us.set([0x4e, 0x44, 0x4d, 0x45, 0x00], 0x3b);
    us.set(wad, IWAD_ROM_OFFSET['NDME.0']);
    const v11 = new Uint8Array(0x40);
    v11.set([0x80, 0x37, 0x12, 0x40]);
    v11.set([0x4e, 0x44, 0x4d, 0x45, 0x01], 0x3b);
    return { us: romFile('doom64.z64', us), v11: romFile('doom64 v1.1.z64', v11) };
}

/* the asset build's labels and notes, and a built level's location (its name and pins) */
function assetStrings(): string[] {
    const { us, v11 } = roms();
    const extractor = d64Extractor();
    const lists = [[us], [v11], []].map(inputs => extractor.listAssets(inputs, 'files'));
    return [...lists.flatMap(l => [...l.assets.map(a => a.label), ...l.notes]), ...stringsOf(extractor.buildAsset('map-01', [us]))];
}

/* every string the pack draws outside the manual, each kind with its own exemptions: the
 * catalogue (the manual taken out; the chips are in it), the registry, the plugin manifest's
 * entry, describeState, the asset build, the map's pins and the live dots */
function packStrings(): string[] {
    const outside = { ...cat, reference: cat.reference.filter(s => !D64_MANUAL.includes(s)) };
    const itemLabels = cat.items.map(i => i.label);
    const { items, ...rest } = outside;
    const registry = fs.readdirSync(registryDir).flatMap(f => stringsOf(JSON.parse(fs.readFileSync(path.join(registryDir, f), 'utf8'))));
    const manifest: unknown = JSON.parse(fs.readFileSync(path.join(here, '..', 'manifest.json'), 'utf8'));
    const entry = manifestEntry(manifest);
    const states = levelStates();
    const first = states[0];
    if (!first) throw new Error('no level states');
    const off = (['menus', 'story'] as const).map(locationId => ({ ...first, phase: 'menu' as const, locationId }));
    const described = [...states, ...off].flatMap(s => d64Pack.describeState?.(s) ?? []);
    const dots = states.flatMap(s => (s.enemies ?? []).map(e => e.label ?? ''));
    return [
        ...except(itemLabels, MAY_NAME.slots),
        ...except(stringsOf(items).filter(s => !itemLabels.includes(s)), ['Artifacts']),
        ...except(stringsOf(rest), ['Artifacts', 'Keys and artifacts']),
        ...registry,
        ...entry,
        ...described,
        ...except(pinStrings(), MAY_NAME.pins),
        ...except(assetStrings(), MAY_NAME.pins),
        ...except(dots, MAY_NAME.dots),
    ];
}

/* the manifest's doom-64 game entry, every string in it */
function manifestEntry(manifest: unknown): string[] {
    const games = typeof manifest === 'object' && manifest !== null && 'games' in manifest ? manifest.games : undefined;
    if (!Array.isArray(games)) throw new Error('the manifest lists no games');
    const entry: unknown = games.find((g: unknown) => typeof g === 'object' && g !== null && 'id' in g && g.id === 'doom-64');
    if (entry === undefined) throw new Error('the manifest has no doom-64 entry');
    return stringsOf(entry);
}

/*
 * The names drawn from the start, taken out whole before the patterns run: the levels' (Place,
 * Levels) and the booklet's monsters (the map's dots; "Baron of Hell" is no turn). The last
 * monster's name stays in, so only MAY_NAME lets it through.
 */
const OPEN_NAMES = [...MAPS, ...[...MONSTERS.values()].filter(m => m !== 'Mother Demon')].sort((a, b) => b.length - a.length);
const withoutOpenNames = (text: string) => OPEN_NAMES.reduce((t, name) => t.split(name).join('§'), text);

describe('the Doom 64 manual (Ref)', () => {
    it('D64REF-01: Ref reads Levels, then Backstory and How to Play, each entry more than its title', () => {
        expect(cat.reference.map(s => s.id)).toEqual(['levels', 'backstory', 'how_to_play']);
        expect(cat.reference.slice(1)).toEqual(D64_MANUAL);
        for (const e of D64_MANUAL.flatMap(s => s.entries)) {
            expect((e.rows?.length ?? 0) + (e.notes?.length ?? 0), `${e.id} draws only its title and summary`).toBeGreaterThan(0);
            expect(e.summary?.length ?? 0, `${e.id}'s summary`).toBeGreaterThan(0);
            expect(e.summary?.length ?? 0, `${e.id}'s summary is one short line`).toBeLessThanOrEqual(SUMMARY_MAX_CHARS);
        }
        expect(spoilerProblems(cat)).toEqual([]);
    });

    it('D64REF-01, D64REF-04: every line of the manual, word for word', () => {
        expect(manualLines(D64_MANUAL)).toEqual(MANUAL_LINES);
    });

    it('D64REF-02: no Story So Far, and every entry shows from the start', () => {
        expect(D64_MANUAL.map(s => s.id)).not.toContain('story_so_far');
        /* no gate, and no item, done or place, which would give an entry a found state */
        const drawnOnly = new Set(['id', 'title', 'summary', 'rows', 'notes']);
        for (const s of D64_MANUAL) {
            expect(Object.keys(s).filter(k => !['id', 'title', 'intro', 'entries'].includes(k)), s.id).toEqual([]);
            for (const e of s.entries) expect(Object.keys(e).filter(k => !drawnOnly.has(k)), e.id).toEqual([]);
        }
    });

    it('D64REF-02: the README’s Limitations say there is no Story So Far, and why', () => {
        const readme = fs.readFileSync(path.join(here, 'README.md'), 'utf8');
        const [from, to] = [readme.indexOf('## Limitations'), readme.indexOf('## Verification')];
        expect(from).toBeGreaterThan(-1);
        expect(to).toBeGreaterThan(from);
        expect(readme.slice(from, to)).toMatch(
            /Ref has no Story So Far: the pack reads only the level being played and what the player holds in it, all lost at the title, and no record of the levels finished/,
        );
    });

    it('D64REF-03: the manual tells nothing held back, read entry by entry and line by line', () => {
        /* each entry read whole too, so a row's "it" carries its title's place */
        const texts = [
            ...manualLines(D64_MANUAL),
            ...D64_MANUAL.flatMap(s => s.entries.map(e => stringsOf(e).join(' '))),
        ];
        expect(texts.flatMap(t => tellsHeldBack(t).map(what => `${what}: ${t}`))).toEqual([]);
    });

    it('D64REF-03: the held-back patterns catch the story told in other words', () => {
        const told: ReadonlyArray<readonly [string, string]> = [
            ['the weapon the game adds', 'A flesh-wrapped gun that fires lasers lies deep in the base.'],
            ['the weapon the game adds', 'The Un-maker is the strongest gun.'],
            ['what powers it', 'Three artefacts hidden in the levels power the gun.'],
            ['what powers it', 'Three ancient keys make the new gun stronger.'],
            ['what powers it', 'The keys of the demons are scattered about.'],
            ['the creature', 'Their leader waits at the far end.'],
            ['the creature', 'The last demon is the one who made them.'],
            ['the creature', 'She has a sister who brings them back too.'],
            ['where they lead', 'They mean to pull you into their realm.'],
            ['where they lead', 'They drag you down into their dimension.'],
            ['where they lead', 'You are drawn into the netherworld.'],
            ['where they lead', 'There is a way in to the pit.'],
            ['a fight won', 'Destroy her and the demons fall.'],
            ['a fight won', 'You kill the last of them.'],
            ['a fight won', 'It waits at the last map.'],
            ['how it ends', 'The marine is staying behind to guard the gate.'],
            ['how it ends', 'He stays to keep them down.'],
            ['how it ends', 'The marine never returns.'],
            ['how it ends', 'He can never go home.'],
        ];
        for (const [what, line] of told) expect(tellsHeldBack(line), line).toContain(what);
    });

    it('D64REF-03: nothing else the pack draws tells it either, but the pinned names', () => {
        const strings = packStrings();
        /* the sweep reaches each kind of string: a chip, a counter, a pin, its note, a dot, describeState, the registry */
        for (const reached of [
            'Health nearby?',
            'Kills this level',
            'Mega armor',
            'Picking it up counts as a secret.',
            'An action in the level can change this sector, so finding it is not tracked.',
            'Secret exit',
            'Staging Area (MAP01) on Bring it on!',
            'The story text',
            'Icons (the weapon pickups and keys)',
            'Doom 64 (US 1.0) ROM: .z64, .v64 or .n64',
            'No Doom 64 ROM found',
            'Staging Area map',
        ])
            expect(strings.some(s => s.includes(reached)), reached).toBe(true);
        const told = strings
            .flatMap(s => tellsHeldBack(s).map(what => `${what}: ${s}`));
        expect(told).toEqual([]);
        /* an open name is taken out whole, so a twist told beside one is still read */
        expect(tellsHeldBack('Final Outpost (MAP08)')).toEqual([]);
        expect(tellsHeldBack('Baron of Hell')).toEqual([]);
        expect(tellsHeldBack('Final Outpost (MAP08): the last boss waits')).toEqual(['a fight won']);
        expect(tellsHeldBack('A Hell Knight guards the way to Hell.')).toEqual(['where they lead']);
        /* an exempt name is exempt only where it's drawn by its own kind: elsewhere it's swept */
        expect(tellsHeldBack('Unmaker')).toEqual(['the weapon the game adds']);
        expect(tellsHeldBack('Mother Demon')).toEqual(['the creature']);
        expect(strings).not.toContain('Unmaker');
        expect(strings).not.toContain('Mother Demon');
        /* the dots do draw it, so the exemption is live */
        expect(levelStates().flatMap(st => (st.enemies ?? []).map(e => e.label))).toContain('Mother Demon');
    });

    it('D64REF-04: How to Play names each thing as the pack’s slots and pins name it', () => {
        const how = D64_MANUAL.find(s => s.id === 'how_to_play')?.entries ?? [];
        const rows = (id: string) => (how.find(e => e.id === `how_${id}`)?.rows ?? []).map(r => r.label);
        const pinLabels = new Set([...PICKUPS.values()].map(p => p.pin.label));
        for (const label of [...rows('health'), ...rows('powerups')]) expect(pinLabels, label).toContain(label);
        /* the skills as the menu lists them, and as the vitals name them */
        expect(rows('new_game')).toEqual(['Be Gentle!', 'Bring it on!', 'I own Doom!', 'Watch me die!']);
        const states = levelStates();
        const onSkill = (skill: number) => {
            const state = states[skill];
            if (!state) throw new Error(`no state on skill ${skill}`);
            return d64Pack.describeState?.(state)?.[0];
        };
        expect(SKILLS.map((_, skill) => onSkill(skill))).toEqual(rows('new_game').map(n => `Staging Area (MAP01) on ${n}`));
        const itemLabels = new Set(cat.items.map(i => i.label));
        const weapons = how.find(e => e.id === 'how_weapons');
        const order = weapons?.notes?.[0]?.replace(/^B steps through what you hold in this order: /, '').replace(/\. A steps back, but from the Chainsaw it goes to the Fist\.$/, '').split(', ') ?? [];
        /* the game's weapon order (weapontype_t), the slots' order less the weapon the manual holds back */
        expect(order).toEqual(['Chainsaw', 'Fist', 'Pistol', 'Shotgun', 'Super Shotgun', 'Chaingun', 'Rocket Launcher', 'Plasma Rifle', 'BFG 9000']);
        expect(order).toEqual(cat.items.filter(i => i.category === 'Weapons' && i.label !== 'Unmaker').map(i => i.label));
        for (const w of order) expect(itemLabels, w).toContain(w);
    });
});
