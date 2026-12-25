import { evaluate, padProblems, padSets, padUses, type GamePack, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import plugin from './live.js';

/*
 * How to Play's rows on the game's pad (the core's docs/specs/pad-ref.md, #537): each row says in
 * words which buttons it takes, and in ids for the drawing (`buttons`, `with`). The words are what
 * the sources were read for, so the ids are checked against them. The same test is in every plugin
 * repo with a pad; only what's above `howTo` is the repo's own.
 */

const PAD = 'n64';

/** The words a row uses for a button, and the pad's ids for it. */
const BUTTON_WORDS: ReadonlyArray<readonly [RegExp, ...string[]]> = [
    [/\bstick\b/i, 'stick'],
    [/\bControl Pad\b|(?<!C[ -])\bDown\b/, 'dpad'],
    [/\bC[ -]up\b|\bTop C\b|\bC Button up\b/i, 'cup'],
    [/\bC[ -]down\b|\bBottom C\b|\bC Button down\b/i, 'cdown'],
    [/\bC[ -]left\b|\bLeft and right C\b|\bC Button left\b/i, 'cleft'],
    [/\bC[ -]right\b|\bright C\b|\bC Button right\b/i, 'cright'],
    [/\bC buttons\b|\ba C button\b/i, 'C'],
    [/\bSTART\b|\bStart\b/, 'start'],
    /* not the article */
    [/\bA\b(?! (?:locked-on|tank|different|pad|special) )/, 'A'],
    [/\bB\b/, 'B'],
    [/\bZ\b/, 'Z'],
    [/\bL\b/, 'L'],
    [/\bR\b/, 'R'],
];

/** The words that say a button is held. */
const HOLDING = /\b(hold|held|holding|let go|lets? go)\b/i;

interface PadNotes {
    /** the pads drawn: `shared`, or one for each entry with moves of its own */
    sets: string[];
    /** the buttons held while another is pressed, by entry and label */
    heldWith?: Record<string, string[]>;
    /** a button a row's words mention that the row isn't for, by entry and label */
    unjoined?: Record<string, string[]>;
    /** entries, or an entry's rows, that are about no button */
    withoutButtons?: string[];
    /** rows whose words say "hold" of something but the button */
    notHeld?: string[];
}
const GAMES: Readonly<Record<string, PadNotes>> = {
    'banjo-kazooie': {
        sets: ['shared'],
        heldWith: {
            'how_move-barge/How': ['Z'],
            'how_move-eggs/Ahead': ['Z'],
            'how_move-eggs/Backwards': ['Z'],
            'how_move-flap-flip/How': ['Z'],
            'how_move-talon-trot/How': ['Z'],
            'how_move-wonderwing/How': ['Z'],
        },
        /* the stick looks round or steers, and A is the jump before the move */
        unjoined: {
            'how_controls/Top C': ['stick'],
            'how_move-flap-flip/How': ['stick'],
            'how_move-rat-a-tat-rap/How': ['A'],
        },
        /* L does nothing, and the rest are about no button */
        withoutButtons: [
            'how_controls/L',
            'how_collect',
            'how_lair/Jigsaw pictures',
            'how_lair/Note doors',
            'how_lair/Warp cauldrons',
            'how_lair/Spell books',
            'how_lair/Witch switches',
            'how_move-wading-boots/Put them on',
            'how_move-turbo-talon/Put them on',
        ],
        /* a button's other uses are rows of their own; the jigsaw pieces are what is held */
        notHeld: [
            'how_controls/A',
            'how_controls/Z',
            'how_lair/Place all you hold',
            'how_move-climb/Let go',
        ],
    },
    'mario-kart-64': {
        sets: ['shared'],
        heldWith: {
            'how_controls/A and B': ['B'],
        },
        /* the stick's part is in `when` */
        unjoined: {
            'how_controls/B Button, stick back': ['stick'],
            'how_controls/Z Button or C down, aimed': ['stick'],
        },
        /* the throttle: its plain use is to be held */
        notHeld: ['how_controls/A Button'],
    },
    'star-fox-64': {
        sets: ['shared'],
        heldWith: {
            'how_moves/Somersault': ['stick'],
            'how_moves/U-turn': ['stick'],
            'how_vehicles/Landmaster': ['R'],
        },
        withoutButtons: ['how_vehicles/Arwing', 'how_vehicles/Blue-Marine', 'how_items', 'how_other_modes'],
        notHeld: ['how_controls/START'],
    },
    'paper-mario-64': {
        sets: ['shared'],
    },
    'smash-bros-64': {
        sets: ['shared'],
        heldWith: {
            'how_defence/Roll': ['Z'],
            'how_grabs/A, shield up': ['Z'],
            'how_items/Z + A and a flick': ['Z'],
            'how_items/Z + A': ['Z'],
        },
        /* a grab from a shield is a row of its own, and R is the row above; a smash flicks the stick,
         * where `with` would say it is held, as a tilt's is */
        unjoined: {
            'how_attacks/Flick the stick + A, together': ['stick'],
            'how_controls/Z': ['A'],
            'how_items/Z + A': ['R'],
        },
        /* the shield and R's grab are the controller's rows already */
        withoutButtons: [
            'how_damage/Percent',
            'how_damage/Knockback',
            'how_damage/Knocked off',
            'how_defence/Stunned',
            'how_defence/Shield',
            'how_grabs/R near a foe',
            'how_items/Carriers',
            'how_items/Poké Ball',
            'how_items/Healing',
            'how_items/Starman',
            'how_items/Hammer',
            'how_rules/Stock',
            'how_rules/Time',
            'how_rules/Sudden Death',
            'how_one_player',
            'how_practice',
            'how_vs',
        ],
        /* a direction, an item or a foe is what is held */
        notHeld: [
            'how_controls/A',
            'how_controls/R, holding an item',
            'how_attacks/A in the air',
            'how_grabs/Stick, foe held',
            'how_items/A, holding an item',
        ],
    },
    'harvest-moon-64': {
        sets: ['shared'],
        withoutButtons: [
            'how_day',
            'how_seasons',
            'how_crops',
            'how_animals',
            'how_tools',
            'how_shipping',
            'how_marriage',
            'how_festivals',
            'how_saving',
        ],
        /* it is the goods that are held */
        notHeld: [
            'how_controls/A Button, holding something',
            'how_controls/Z Button',
            'how_controls/C Up',
            'how_controls/C Down',
        ],
    },
    'kirby-64': {
        sets: ['shared'],
        heldWith: {
            'how_controls/Down + A': ['dpad'],
        },
        withoutButtons: ['how_pickups'],
        /* it is what he inhaled that is held */
        notHeld: ['how_controls/B, after inhaling'],
    },
    'quest-64': {
        sets: ['shared'],
        withoutButtons: [
            'how_battle/Outer ring',
            'how_battle/Inner ring',
            'how_elements',
            'how_growth',
            'how_spells',
            'how_items',
        ],
    },
    'goldeneye-007': {
        sets: ['shared'],
        /* the stick steers the crosshair; either of L and R is held, which `with` can't say: `when` says aiming */
        unjoined: {
            'how_controls/L or R Button': ['stick'],
            'how_controls/Peek round a corner': ['L', 'R'],
            'how_controls/Crouch': ['L', 'R'],
        },
        /* L or R, as above */
        notHeld: ['how_controls/Peek round a corner', 'how_controls/Crouch'],
    },
    'super-mario-64': {
        sets: ['shared'],
        heldWith: {
            'how_jumps/Backward somersault': ['Z'],
            'how_jumps/Long jump': ['Z'],
            'how_moves/Sweep kick': ['Z'],
            'how_moves/Crouch and crawl': ['Z'],
        },
        /* which other buttons Z goes with is each move's own row; the stick only aims a throw */
        unjoined: {
            'how_controls/Z': ['A', 'B'],
            'how_moves/Throw': ['stick'],
        },
        /* the camera's two buttons are the controller's rows already */
        withoutButtons: [
            'how_meters',
            'how_moves/Signs and talking',
            'how_collect/Power Stars',
            'how_collect/Yellow coins',
            'how_collect/Red coins',
            'how_collect/Blue coins',
            'how_collect/1-up mushrooms',
            'how_collect/Boxes',
            'how_collect/Koopa shells',
            'how_camera',
            'how_wing-cap/How',
            'how_metal-cap',
            'how_vanish-cap',
        ],
        notHeld: ['how_controls/Z'],
    },
    'diddy-kong-racing': {
        sets: ['shared'],
        /* the plane's R is the controller's row already */
        withoutButtons: ['how_vehicles', 'how_balloons', 'how_keys'],
        /* it is the power-up that is held */
        notHeld: ['how_controls/Z Button, with a power-up'],
    },
    'conkers-bad-fur-day': {
        sets: ['shared'],
        /* letting go of the rope */
        notHeld: ['how_controls/Off a rope, chain or ladder'],
    },
    'donkey-kong-64': {
        /* each kong's moves are a set of their own, with the shared rows */
        sets: ['how_kong_dk', 'how_kong_diddy', 'how_kong_lanky', 'how_kong_tiny', 'how_kong_chunky'],
        heldWith: {
            'how_controls/Z + C Left': ['Z'],
            'how_controls/Z + C Left, in a barrel move': ['Z'],
            'how_controls/Z + C Up': ['Z'],
            'how_controls/Z + C Right': ['Z'],
            'how_kong_diddy/Chimpy Charge': ['Z'],
            'how_kong_lanky/OrangStand': ['Z'],
            'how_kong_chunky/Primate Punch': ['Z'],
            'how_camera/Bring the camera out': ['Z'],
        },
        /* Z is tapped just before A, which only its `short` can say; the stick looks round or aims */
        unjoined: {
            'how_controls/C Up': ['stick'],
            'how_moves/Long jump': ['Z'],
            'how_camera/Take the shot': ['stick'],
        },
        /* shooters, instruments and ending a barrel move are the controller's rows already */
        withoutButtons: [
            'how_collect',
            'how_getting-around/DK portals',
            'how_getting-around/Wrinkly doors',
            'how_getting-around/Tag Barrels',
            'how_getting-around/Kong pads and barrels',
            'how_getting-around/Animal crates',
            'how_getting-around/Troff ’n’ Scoff portals',
            'how_getting-around/Music pads',
            'how_kong_dk/Coconut Shooter',
            'how_kong_dk/Bongo Blast',
            'how_kong_dk/Strong Kong',
            'how_kong_diddy/Peanut Popgun',
            'how_kong_diddy/Guitar Gazump',
            'how_kong_diddy/Rocketbarrel Boost',
            'how_kong_lanky/Grape Shooter',
            'how_kong_lanky/Trombone Tremor',
            'how_kong_lanky/OrangSprint',
            'how_kong_tiny/Feather Bow',
            'how_kong_tiny/Saxophone Slam',
            'how_kong_tiny/Mini-Monkey',
            'how_kong_chunky/Pineapple Launcher',
            'how_kong_chunky/Triangle Trample',
            'how_kong_chunky/Hunky Chunky',
        ],
        /* held for a higher jump */
        notHeld: ['how_controls/A Button'],
    },
    'castlevania-legacy-of-darkness': {
        sets: ['shared'],
        /* the stick looks round */
        unjoined: {
            'how_controls/C Up, held': ['stick'],
        },
        withoutButtons: ['how_health', 'how_jewels', 'how_clock', 'how_shop', 'how_saving'],
    },
    'doom-64': {
        sets: ['shared'],
        heldWith: {
            'how_getting_about/Scroll the automap': ['cright'],
            'how_getting_about/Zoom the automap in': ['cright'],
            'how_getting_about/Zoom the automap out': ['cright'],
            'how_saving/Controller Pak': ['cright'],
        },
        withoutButtons: [
            'how_new_game',
            'how_getting_about/Keys',
            'how_getting_about/Keys, after the exit',
            'how_getting_about/Teleporters',
            'how_getting_about/Automap',
            'how_weapons',
            'how_health',
            'how_powerups',
            'how_dangers',
            'how_saving/Each level',
            'how_saving/The tally',
            'how_saving/In a password',
            'how_saving/Not in it',
            'how_saving/Entering one',
            'how_dying',
        ],
    },
    'space-station-silicon-valley': {
        sets: ['shared'],
        withoutButtons: ['how_hosts', 'how_energy', 'how_zones', 'how_opening', 'how_saving'],
    },
};

const howTo = (pack: GamePack) => {
    const section = (pack.catalogue.reference ?? []).find(s => s.id === 'how_to_play');
    if (!section) throw new Error(`${pack.id} has no How to Play`);
    return section;
};
/** Every row that names a button, by its entry and label. */
const buttonRows = (pack: GamePack) =>
    howTo(pack).entries.flatMap(e =>
        (e.rows ?? []).filter(r => r.buttons).map(r => ({ at: `${e.id}/${r.label}`, words: `${r.label}. ${r.detail}`, row: r })),
    );
const idsInWords = (text: string) => BUTTON_WORDS.flatMap(([word, ...ids]) => (word.test(text) ? ids : []));
/** Each pad drawn, with every use shown. */
const everyPad = (pack: GamePack) =>
    padSets(howTo(pack)).map(set => ({ set, ...padUses(set.pad, set.entries, () => 'shown') }));

describe('how to play on the pad', () => {
    /* the rest have no How to Play (N64 work is parked but for what every game gets) */
    const withManual = plugin.packs.filter(p => (p.catalogue.reference ?? []).some(s => s.id === 'how_to_play'));
    it('PAD-01: covers every game with a How to Play', () =>
        expect(withManual.map(p => p.id).sort()).toEqual(Object.keys(GAMES).sort()));

    describe.each(withManual.map(p => [p.id, p] as const))('%s', (id, pack) => {
        const game = GAMES[id];
        if (!game) throw new Error(`no pad notes for ${id}`);

        it('PAD-01: draws the game’s own pad, naming only buttons it has', () => {
            expect(padProblems([howTo(pack)])).toEqual([]);
            expect(everyPad(pack).map(({ set }) => [set.id, set.pad])).toEqual(game.sets.map(s => [s, PAD]));
            expect(howTo(pack).pad).toBe(PAD);
        });

        it('PAD-01: gives each row the buttons its own words name, and no others', () => {
            const unjoined = Object.fromEntries(
                buttonRows(pack).flatMap(({ at, words, row }) => {
                    const joined = [...(row.buttons ?? []), ...(row.with ?? [])];
                    const named = idsInWords(words);
                    expect(joined.filter(b => !named.includes(b)), `${at}: joined, not named`).toEqual([]);
                    const rest = named.filter(b => !joined.includes(b));
                    return rest.length > 0 ? [[at, rest]] : [];
                }),
            );
            expect(unjoined).toEqual(game.unjoined ?? {});
        });

        it('PAD-01: leaves only the rows about no button without one', () => {
            const without = howTo(pack).entries.flatMap(e => {
                const rows = (e.rows ?? []).filter(r => !r.buttons);
                return rows.length === e.rows?.length ? [e.id] : rows.map(r => `${e.id}/${r.label}`);
            });
            expect(without).toEqual(game.withoutButtons ?? []);
        });

        it('PAD-01: says which buttons are held, and which are pressed together', () => {
            const rows = buttonRows(pack);
            const heldWith = rows.flatMap(({ at, row }) => (row.with ? [[at, row.with]] : []));
            expect(Object.fromEntries(heldWith)).toEqual(game.heldWith ?? {});
            for (const { at, words, row } of rows) {
                if (/\btogether\b/i.test(words) && !game.unjoined?.[at]) expect(row.with, at).toBeDefined();
                if (row.with) expect(words, at).toMatch(/\b(together|hold|held|plus)\b|\s\+\s/i);
                if (row.when?.includes('held')) expect(words, at).toMatch(HOLDING);
            }
            const loose = rows.filter(({ words, row }) => HOLDING.test(words) && !row.with && !row.when?.includes('held'));
            expect(loose.map(r => r.at)).toEqual(game.notHeld ?? []);
        });

        it('PAD-02: gives no button two uses in the same words', () => {
            for (const { set, byButton } of everyPad(pack)) {
                expect(byButton.size, set.id).toBeGreaterThan(0);
                for (const [button, uses] of byButton) {
                    const words = uses.map(u => u.text.toLowerCase());
                    expect(new Set(words).size, `${set.id}, ${button}: ${words.join(' / ')}`).toBe(words.length);
                }
            }
        });

        it('PAD-02: keeps the words on a line short', () => {
            for (const { uses } of everyPad(pack)) for (const u of uses) expect(u.text, u.label).toMatch(/^[^;]{1,32}$/);
        });

        /* the app draws a row by its label */
        it('PAD-02: gives no two rows of an entry the same label', () => {
            for (const e of howTo(pack).entries) {
                const labels = (e.rows ?? []).map(r => r.label);
                expect(new Set(labels).size, e.id).toBe(labels.length);
            }
        });
    });
});

/* Banjo's moves, Mario's caps, the partners and the caged kongs: what a new save's pad may hold is
 * named here, so an entry that loses its gate fails */
const FROM_THE_START: Readonly<Record<string, string[]>> = {
    'banjo-kazooie': ['how_controls', 'how_lair'],
    'super-mario-64': ['how_controls', 'how_jumps', 'how_moves', 'how_collect'],
    'paper-mario-64': ['how_controls'],
    'donkey-kong-64': ['how_kong_dk', 'how_controls', 'how_moves', 'how_getting-around'],
};
/** What each holds once the save does: a move, a cap, a partner, a kong. */
const ONCE_HELD: ReadonlyArray<readonly [string, string, string]> = [
    ['banjo-kazooie', 'move-barge', 'how_move-barge'],
    ['super-mario-64', 'wing-cap', 'how_wing-cap'],
];
describe('PAD-03: an entry that waits for its move puts nothing on the pad before then', () => {
    const packOf = (id: string) => {
        const pack = plugin.packs.find(p => p.id === id);
        if (!pack) throw new Error(`no pack ${id}`);
        return pack;
    };
    const holding = (inventory: string[]): GameState => ({
        phase: 'in_stage', locationId: 'none', position: null, inventory, objectives: {}, flags: {}, counters: {}, provenance: { source: 'ram', asOf: 0 },
    });
    /** the entries whose uses the pad draws for this save, on every set */
    const drawn = (id: string, state: GameState) =>
        new Set(
            padSets(howTo(packOf(id))).flatMap(set =>
                padUses(set.pad, set.entries, e =>
                    e.revealWhen === undefined || evaluate(e.revealWhen, state) === 'met' ? 'shown' : 'withheld',
                ).uses.map(u => u.entryId),
            ),
        );

    it.each(Object.entries(FROM_THE_START))('PAD-03: %s on a new save', (id, entries) =>
        expect([...drawn(id, holding([]))].sort()).toEqual([...entries].sort()));
    it.each(ONCE_HELD)('PAD-03: %s once the save holds %s', (id, item, entry) => {
        expect(drawn(id, holding([]))).not.toContain(entry);
        expect(drawn(id, holding([item]))).toContain(entry);
    });
});
