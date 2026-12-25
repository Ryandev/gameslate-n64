import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEvaluationContext, evaluate, referenceFound, spoilerView, type GameState, type ReferenceEntry } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { console64 } from '../fake-console.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { FIGHTERS, SSB_UNLOCKS } from './data.js';
import { FIGHTERS_SECTION_ID } from './manual.js';
import { ssbPack } from './pack.js';
import { ssbSource, ssbState, type SsbRaw } from './source.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const registryDir = path.join(here, '..', 'registry', 'games', 'smash-bros-64');
const cat = ssbPack.catalogue;

const section = (id: string) => {
    const s = cat.reference.find(x => x.id === id);
    if (!s) throw new Error(`no Ref section ${id}`);
    return s;
};
const fighterEntries = () => section(FIGHTERS_SECTION_ID).entries;
const fighter = (id: string) => {
    const e = fighterEntries().find(x => x.id === id);
    if (!e) throw new Error(`no fighter ${id}`);
    return e;
};
const texts = (e: ReferenceEntry) => [e.title, e.summary ?? '', e.where ?? '', ...(e.notes ?? []), ...(e.rows ?? []).flatMap(r => [r.label, r.detail])];
const wordIn = (name: string) => new RegExp(`(?<![\\p{L}\\p{N}_-])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_-])`, 'iu');

/*
 * The four secret fighters and the unlock bit each opens on: LBBackupUnlock in the decomp's
 * src/lb/lbdef.h (Luigi 0, Ness 1, Captain Falcon 2, Jigglypuff 3; 4 to 6 are Mushroom Kingdom,
 * Sound Test and Item Switch). Written out here, not read from the code under test.
 */
const SECRET_BITS: ReadonlyArray<readonly [string, number]> = [
    ['luigi', 0],
    ['ness', 1],
    ['captain-falcon', 2],
    ['jigglypuff', 3],
];
const SECRET_IDS = SECRET_BITS.map(([id]) => id);
const STARTERS = ['mario', 'fox', 'donkey-kong', 'samus', 'link', 'yoshi', 'kirby', 'pikachu'];
const OTHER_UNLOCK_BITS = [4, 5, 6];

/* what names a secret fighter: their names, the games they come from, and their moves */
const SECRET_NAMES = ['Luigi', 'Ness', 'Captain Falcon', 'Falcon', 'Jigglypuff'];
const SECRET_GAMES = ['F-Zero', 'EarthBound'];
/* the secret four's own games, where a starter's games aren't theirs too */
const OWN_GAME: Readonly<Record<string, string>> = { ness: 'EarthBound', 'captain-falcon': 'F-Zero' };
/* a move name is a row's text before its colon ("PK Fire: …"); the four's own, taken from their entries */
/* a name, not a plain description ("A spin", "A stomp") */
const movesOf = (id: string) => (fighter(id).rows ?? []).flatMap(r => (r.detail.includes(':') ? [r.detail.split(':')[0] ?? ''] : [])).filter(m => !/^A /.test(m));
/* moves a starter has too are drawn with the starter: only the four's own count */
const SECRET_MOVES = () => SECRET_IDS.flatMap(movesOf).filter(m => !STARTERS.flatMap(movesOf).includes(m));
const secretWords = () => [...SECRET_NAMES, ...SECRET_GAMES, 'PSI', ...SECRET_MOVES()];

/* the save as the source reads it, on the mode select */
const MENU: SsbRaw = { scene: C.nSCKindModeSelect, scenePrev: C.nSCKindTitle, battlePointer: 0, battle: null, player: 0 };
const ALL_RECORDS = Array.from({ length: 12 }, () => ({ complete: true, targets: 10, platforms: 10 }));
const saved = (mask: number): GameState => ssbState({ ...MENU, unlockMask: mask, records: ALL_RECORDS }, 0);

/* the save through memory: its signature, then the unlock byte (LBBackupData, as the game lays it out) */
function polled(signature: number, unlockByte: number): GameState {
    const c = console64('NALE.0');
    c.write(S.gSCManagerSceneData + O['SCCommonData.scene_curr'], 1, C.nSCKindModeSelect);
    c.write(S.gSCManagerBattleState, 4, 0);
    c.write(S.gSCManagerBackupData + O['LBBackupData.signature'], 2, signature);
    c.write(S.gSCManagerBackupData + O['LBBackupData.unlock_mask'], 1, unlockByte);
    for (let i = 0; i < 12; i++) {
        const r = S.gSCManagerBackupData + O['LBBackupData.spgame_records'] + i * SIZES.LBBackup1PRecord;
        c.write(r + O['LBBackup1PRecord.is_spgame_complete'], 1, 1);
        c.write(r + O['LBBackup1PRecord.bonus1_task_count'], 1, 10);
        c.write(r + O['LBBackup1PRecord.bonus2_task_count'], 1, 10);
    }
    const state = ssbSource.createSession(c.memory)?.poll();
    if (!state) throw new Error('the source made no state');
    return state;
}

/*
 * States where the save is unread, with everything else the pack reads set: the title, the
 * menus and a battle, with every 1P record cleared; and memory with every unlock bit set but a
 * signature that isn't the loaded save's 666.
 */
const BATTLE = {
    gkind: 0,
    rules: 0x2,
    timeLimit: 3,
    timeRemain: 0,
    players: [0, 1, 2, 3].map(i => ({ pkind: 0, fkind: [4, 11, 7, 10][i] ?? 0, stocks: 2, falls: 0, kos: 0, damage: 50 })),
};
const UNREAD: ReadonlyArray<readonly [string, () => GameState]> = [
    ['the title', () => ssbState({ ...MENU, scene: C.nSCKindTitle, records: ALL_RECORDS }, 0)],
    ['the mode select', () => ssbState({ ...MENU, records: ALL_RECORDS }, 0)],
    ['a VS battle', () => ssbState({ ...MENU, scene: C.nSCKindVSBattle, battlePointer: S.gSCManagerVSBattleState, battle: BATTLE, records: ALL_RECORDS }, 0)],
    ['memory, every unlock bit set, no signature', () => polled(0, 0xff)],
    ['memory, every unlock bit set, signature one short', () => polled(665, 0xff)],
    ['memory, every unlock bit set, signature one over', () => polled(667, 0xff)],
    ['memory, every unlock bit set, signature all ones', () => polled(0xffff, 0xff)],
];

const ctxOf = (s: GameState) => createEvaluationContext(cat, s);
const views = (e: ReferenceEntry, s: GameState) => {
    const ctx = ctxOf(s);
    return (['found', 'left'] as const).map(level =>
        spoilerView(level, { found: referenceFound(e, s, ctx), safe: e.revealWhen ? evaluate(e.revealWhen, s, ctx) : undefined, kind: 'title' }),
    );
};
const shownAt = (s: GameState) => fighterEntries().filter(e => views(e, s).every(v => v === 'shown')).map(e => e.id);

/* Every string drawn whatever the save holds: the catalogue with every gated thing, condition and id left out. */
const NOT_DRAWN = new Set(['id', 'done', 'progress', 'when', 'availableWhen', 'revealWhen', 'flag', 'counter', 'icon', 'display']);
function alwaysDrawn(value: unknown): string[] {
    if (typeof value === 'string') return [value];
    if (Array.isArray(value)) return value.flatMap(alwaysDrawn);
    if (value !== null && typeof value === 'object') {
        if ('revealWhen' in value) return [];
        return Object.entries(value).flatMap(([k, v]) => (NOT_DRAWN.has(k) ? [] : alwaysDrawn(v)));
    }
    return [];
}
const registryStrings = () =>
    fs
        .readdirSync(registryDir)
        .filter(f => f.endsWith('.json'))
        .flatMap(f => alwaysDrawn(JSON.parse(fs.readFileSync(path.join(registryDir, f), 'utf8'))));

describe("SSBREF-01: Ref reads like the game's manual", () => {
    it('SSBREF-01: reads Backstory, Fighters, How to Play, in that order', () => {
        expect(cat.reference.map(s => [s.id, s.title])).toEqual([
            ['backstory', 'Backstory'],
            ['fighters', 'Fighters'],
            ['how_to_play', 'How to Play'],
        ]);
        expect(cat.reference.flatMap(s => [s.title, s.intro ?? '', ...s.entries.flatMap(texts)]).filter(t => /TODO/.test(t))).toEqual([]);
    });

    it('SSBREF-01: lists the starters, then the secret four, each "Name, the description" with three special moves', () => {
        expect(fighterEntries().map(e => e.id)).toEqual([...STARTERS, 'luigi', 'captain-falcon', 'jigglypuff', 'ness']);
        expect(fighterEntries().map(e => e.title.split(',')[0])).toEqual([
            'Mario',
            'Fox',
            'Donkey Kong',
            'Samus',
            'Link',
            'Yoshi',
            'Kirby',
            'Pikachu',
            'Luigi',
            'Captain Falcon',
            'Jigglypuff',
            'Ness',
        ]);
        for (const e of fighterEntries()) {
            expect(e.title, e.id).toMatch(/^[^,]+, (the [^,]+|Mario’s brother)$/);
            expect(e.summary, e.id).toMatch(/^From |^A pilot from /);
            expect((e.rows ?? []).map(r => r.label), e.id).toEqual(['B', 'Up + B', 'Down + B']);
            for (const r of e.rows ?? []) expect(r.detail, `${e.id} ${r.label}`).toMatch(/\S.*\.$/);
        }
    });

    it('SSBREF-01: names each fighter’s own games', () => {
        const from: ReadonlyArray<readonly [string, RegExp]> = [
            ['mario', /Super Mario/],
            ['fox', /Star Fox/],
            ['donkey-kong', /Donkey Kong games/],
            ['samus', /Metroid/],
            ['link', /The Legend of Zelda/],
            ['yoshi', /Yoshi games/],
            ['kirby', /Kirby games/],
            ['pikachu', /Pokémon/],
            ['luigi', /Super Mario/],
            ['captain-falcon', /F-Zero/],
            ['jigglypuff', /Pokémon/],
            ['ness', /EarthBound/],
        ];
        for (const [id, games] of from) expect(fighter(id).summary, id).toMatch(games);
    });
});

describe('SSBREF-02: a secret fighter is named only once the save shows them unlocked', () => {
    it('SSBREF-02: the starters show from the start, the secret four take their own unlock bit', () => {
        for (const id of STARTERS) expect(fighter(id).revealWhen, id).toBeUndefined();
        expect(SECRET_IDS.map(id => fighter(id).revealWhen)).toEqual([
            { flag: 'unlock_luigi' },
            { flag: 'unlock_ness' },
            { flag: 'unlock_captain_falcon' },
            { flag: 'unlock_jigglypuff' },
        ]);
    });

    it('SSBREF-02: a fresh save shows the starters only', () => expect(shownAt(saved(0))).toEqual(STARTERS));

    it.each(SECRET_BITS)('SSBREF-02: %s opens on its bit (%i) alone, read from memory, and on nothing else', (id, bit) => {
        expect(shownAt(polled(666, 1 << bit))).toEqual([...STARTERS, id]);
        /* every other bit, the stages' and features' too, leaves it back */
        const others = shownAt(polled(666, 0xff & ~(1 << bit)));
        expect(others).not.toContain(id);
        expect(others).toEqual(expect.arrayContaining(SECRET_IDS.filter(x => x !== id)));
    });

    it('SSBREF-02: the stage and feature unlocks open no fighter', () => {
        for (const bit of OTHER_UNLOCK_BITS) expect(shownAt(saved(1 << bit)), `bit ${bit}`).toEqual(STARTERS);
        expect(shownAt(saved(0x7f))).toEqual([...STARTERS, 'luigi', 'captain-falcon', 'jigglypuff', 'ness']);
    });

    it.each(UNREAD)('SSBREF-02: %s, with the save unread, holds every secret fighter back', (_, state) => {
        const s = state();
        expect(s.flags).not.toHaveProperty('unlock_luigi');
        for (const id of SECRET_IDS) expect(views(fighter(id), s), id).toEqual(['withheld', 'masked']);
        expect(shownAt(s)).toEqual(STARTERS);
    });

    it('SSBREF-02: an unlocked fighter stays shown as the save goes on to unlock the rest', () => {
        let mask = 0;
        const seen = new Set<string>();
        for (const [id, bit] of SECRET_BITS) {
            mask |= 1 << bit;
            const now = shownAt(saved(mask));
            for (const s of seen) expect(now, `after ${id}`).toContain(s);
            expect(now).toContain(id);
            seen.add(id);
        }
    });

    it('SSBREF-02: a secret fighter’s entry names no other secret fighter', () => {
        for (const id of SECRET_IDS) {
            const own = fighter(id).title.split(',')[0] ?? '';
            const others = SECRET_IDS.filter(x => x !== id);
            const theirs = [...others.map(x => fighter(x).title.split(',')[0] ?? ''), ...others.flatMap(movesOf), ...others.flatMap(x => OWN_GAME[x] ?? [])];
            const named = theirs.filter(n => !own.includes(n) && !n.includes(own)).filter(n => texts(fighter(id)).some(t => wordIn(n).test(t)));
            expect(named, id).toEqual([]);
        }
    });
});

describe('SSBREF-03: How to Play', () => {
    const how = () => section('how_to_play').entries;
    const textOf = (id: string) => {
        const e = how().find(x => x.id === `how_${id}`);
        if (!e) throw new Error(`no How to Play entry ${id}`);
        return texts(e).join(' ');
    };

    it('SSBREF-03: covers the controller to saving, in that order', () =>
        expect(how().map(e => e.id)).toEqual([
            'how_controls',
            'how_damage',
            'how_attacks',
            'how_defence',
            'how_grabs',
            'how_items',
            'how_rules',
            'how_one_player',
            'how_practice',
            'how_vs',
            'how_saving',
        ]));

    it('SSBREF-03: gives each button the act the game maps to it', () => {
        const controls = how().find(e => e.id === 'how_controls');
        const rows = new Map((controls?.rows ?? []).map(r => [r.label, r.detail]));
        /* the decomp: R holds A and Z (ftmain.c), any C button jumps (ftcommonkneebend.c), L taunts (ftcommonappeal.c) */
        const acts: ReadonlyArray<readonly [string, RegExp]> = [
            ['Control Stick', /^Tilt to walk, flick to dash\.$/],
            ['Control Stick, flicked up', /^Jump\.$/],
            ['Control Stick, flicked down', /^Crouch, or drop through a thin platform\.$/],
            ['A', /^Attack\./],
            ['B', /^Special move/],
            ['C buttons', /^Jump, from the ground or once more in mid-air/],
            ['Z', /^Shield\. .*roll.*with A, grab/],
            ['R', /^Grab a foe/],
            ['R, holding an item', /^Let go of it\.$/],
            ['L', /^Taunt\.$/],
            ['Start', /^Pause\.$/],
        ];
        expect([...rows.keys()]).toEqual(acts.map(([label]) => label));
        for (const [label, act] of acts) expect(rows.get(label), label).toMatch(act);
    });

    it('SSBREF-03: tells the rules a first match needs', () => {
        expect(textOf('damage')).toMatch(/The bigger the percent, the further a hit throws you/);
        expect(textOf('damage')).toMatch(/Thrown past any edge of the screen/);
        expect(textOf('damage')).toMatch(/Mid-air jump, then up \+ B, then catch the ledge/);
        expect(textOf('attacks')).toMatch(/Flick the stick \+ A, together A smash attack: much stronger/);
        expect(textOf('defence')).toMatch(/Stunned What a popped shield costs: seconds unable to act/);
        expect(textOf('defence')).toMatch(/Shield Z, held\. Each hit taken wears it down/);
        expect(textOf('defence')).toMatch(/Z just as you land after being thrown/);
        expect(textOf('grabs')).toMatch(/R near a foe Grab\. A, shield up Grab, with Z held\. Stick, foe held Throw, forward or back/);
        expect(textOf('items')).toMatch(/A Heart Container clears all your damage; a Maxim Tomato, up to 100% of it/);
        expect(textOf('items')).toMatch(/Z \+ A Put it down, as R does/);
        expect(textOf('rules')).toMatch(/Plus one for each KO, minus one for each fall/);
        expect(textOf('rules')).toMatch(/300%, one life each/);
        expect(textOf('one_player')).toMatch(/1 to 5 lives; Very Easy up to Very Hard/);
        expect(textOf('one_player')).toMatch(/for half your score/);
        expect(textOf('practice')).toMatch(/Smash all ten targets/);
        expect(textOf('practice')).toMatch(/Land on all ten platforms/);
        expect(textOf('saving')).toMatch(/Kept on the cartridge without asking/);
        expect(textOf('saving')).toMatch(/Backup Clear/);
    });

    it('SSBREF-03: How to Play reads as pinned, word for word, every row in place', () =>
        expect(how().map(e => [e.id, e.title, e.summary ?? '', ...(e.rows ?? []).map(r => `${r.label} | ${r.detail}`), ...(e.notes ?? [])])).toEqual([
    [
        'how_controls',
        'The controller',
        'The same buttons do the same things for every fighter.',
        'Control Stick | Tilt to walk, flick to dash.',
        'Control Stick, flicked up | Jump.',
        'Control Stick, flicked down | Crouch, or drop through a thin platform.',
        'A | Attack. Hold a direction for a different attack.',
        'B | Special move: alone, with up, or with down. Each fighter has three.',
        'C buttons | Jump, from the ground or once more in mid-air: all four do it.',
        'Z | Shield. With a flick left or right, roll; with A, grab.',
        'R | Grab a foe in front.',
        'R, holding an item | Let go of it.',
        'L | Taunt.',
        'Start | Pause.'
    ],
    [
        'how_damage',
        'Damage and knock-offs',
        'Win by knocking everyone else off the screen.',
        'Percent | One per fighter, along the foot of the screen; every hit raises it.',
        'Knockback | The bigger the percent, the further a hit throws you.',
        'Knocked off | Thrown past any edge of the screen.',
        'Getting back | Mid-air jump, then up + B, then catch the ledge.'
    ],
    [
        'how_attacks',
        'Attacks',
        'A with the stick held one way is a different hit from A with it flicked.',
        'Tilt + A | A quick hit in that direction.',
        'Flick the stick + A, together | A smash attack: much stronger, sideways, up or down.',
        'A in the air | An aerial attack, set by the direction held.'
    ],
    [
        'how_defence',
        'Shield and rolls',
        'Z for cover, and a way out of a crowd.',
        'Stunned | What a popped shield costs: seconds unable to act, fewer the more damage you carry.',
        'Shield | Z, held. Each hit taken wears it down.',
        'Roll | Hold Z and flick the stick sideways.',
        'Getting up | Z just as you land after being thrown.'
    ],
    [
        'how_grabs',
        'Grabs and throws',
        'Up close, a grab gets you a throw.',
        'R near a foe | Grab.',
        'A, shield up | Grab, with Z held.',
        'Stick, foe held | Throw, forward or back.'
    ],
    [
        'how_items',
        'Items',
        'Items fall onto the stage all fight long.',
        'Z + A and a flick | Throw what you hold.',
        'A, by an item | Pick it up.',
        'A, holding an item | Use it.',
        'Z + A | Put it down, as R does.',
        'Carriers | Crates, barrels, capsules and Chansey’s eggs hold more items: break or throw them open.',
        'Poké Ball | Throw it to let a Pokémon out; it never hurts the thrower.',
        'Healing | A Heart Container clears all your damage; a Maxim Tomato, up to 100% of it.',
        'Starman | Nothing can hurt you for a short while.',
        'Hammer | Swings by itself while you move.'
    ],
    [
        'how_rules',
        'Stock and time',
        'A match is played for stock or for time, everyone for themselves or in teams.',
        'Stock | Winner: the last fighter with a life left. A KO tally means nothing here.',
        'Time | Plus one for each KO, minus one for each fall; falls of your own count against you too.',
        'Teams | In team stock, Start takes a spare life off a teammate. Three colours: red, green, blue.',
        'Sudden Death | 300%, one life each: how a tie is settled.'
    ],
    [
        'how_one_player',
        'The 1P Game',
        'A set ladder of fights, the same every time, with two bonus stages on the way and a boss at the top.',
        'Before you start | 1 to 5 lives; Very Easy up to Very Hard.',
        'Continue | Restarts the stage you lost on, for half your score.',
        'Challengers | Three ways to finish bring out a hidden fighter, and a fourth waits in Bonus Practice. Beat one and they join; Missions lists the ways.'
    ],
    [
        'how_practice',
        'Bonus Practice and Training',
        'From the 1P menu, play either bonus stage alone: each fighter has their own layout of each.',
        'Break the Targets | Smash all ten targets, against the clock.',
        'Board the Platforms | Land on all ten platforms, against the clock.',
        'Training | Slow motion as slow as a quarter, items on demand, a foe that stands or fights: any fighter, any stage.'
    ],
    [
        'how_vs',
        'VS Mode',
        'Fights for up to four, with your own rules.',
        'Players | Any seat can be the computer, at a level of its own.',
        'Options | Knockback strength, team hits on or off, and handicaps.'
    ],
    [
        'how_saving',
        'Saving',
        'Kept on the cartridge without asking: VS records, bonus times, high scores and every unlock.',
        'Options → Backup Clear wipes any of it.'
    ]
]));

    it('SSBREF-03: nothing in How to Play is gated', () => expect(how().filter(e => e.revealWhen !== undefined)).toEqual([]));
});

describe('SSBREF-04: what the pack draws whatever the save holds names no secret fighter', () => {
    it('SSBREF-04: the secret names are the pack’s own roster’s, by the fighter each unlock names', () => {
        const roster = SSB_UNLOCKS.flatMap(u => (u.fkind === undefined ? [] : [FIGHTERS[u.fkind] ?? '']));
        expect(roster).toEqual(['Luigi', 'Ness', 'Captain Falcon', 'Jigglypuff']);
        for (const name of roster) expect(SECRET_NAMES, name).toContain(name);
        /* and every word of a name, so "Falcon" alone counts */
        for (const word of roster.flatMap(n => n.split(' ')).filter(w => w !== 'Captain')) expect(SECRET_NAMES, word).toContain(word);
    });

    it('SSBREF-04: no always-drawn string, in the catalogue or the registry, names one', () => {
        const drawn = [...alwaysDrawn(cat), ...registryStrings()];
        /* proves the sweep reaches mission titles and details, section headings, counter labels, chips, the Ref and the registry */
        expect(drawn).toEqual(
            expect.arrayContaining([
                'A secret fighter: the 1P Game cleared',
                'Clear 1P Game on any difficulty and stock setting, then win the challenge that follows.',
                'Secret Fighters',
                'Mario: targets broken',
                'How do I win this matchup?',
                'Toys on a desk',
                'Super Smash Bros.',
            ]),
        );
        /* the moves swept: every one of the four's named moves, none a starter's too */
        expect(SECRET_MOVES()).toEqual(['PK Fire', 'PK Thunder', 'PSI Magnet', 'Falcon Punch', 'Falcon Dive', 'Falcon Kick', 'Pound', 'Sing', 'Rest']);
        /* and the ones left out are a starter's own: Luigi shares Mario's */
        expect(SECRET_IDS.flatMap(movesOf).filter(m => !SECRET_MOVES().includes(m))).toEqual(['Fire Ball', 'Super Jump Punch']);
        expect(movesOf('mario')).toEqual(expect.arrayContaining(['Fire Ball', 'Super Jump Punch']));
        expect(drawn.filter(t => secretWords().some(w => wordIn(w).test(t)))).toEqual([]);
    });

    it('SSBREF-04: the one place the roster names them is the fighter counters’ value names, drawn only for a fighter in the match', () => {
        const withDisplay = cat.counters.filter(c => c.display !== undefined);
        expect(withDisplay.map(c => c.id)).toEqual(['p1Fighter', 'p2Fighter', 'p3Fighter', 'p4Fighter']);
        expect(Object.values(withDisplay[0]?.display ?? {})).toEqual(expect.arrayContaining(['Luigi', 'Ness', 'Captain Falcon', 'Jigglypuff']));
        /* the polygon team fights a polygon of every fighter, unlocked or not: those stay unnamed */
        const polygons = Object.values(withDisplay[0]?.display ?? {}).filter(n => /Polygon/.test(n));
        expect(polygons).toContain('Polygon Mario');
        expect(polygons.filter(n => secretWords().some(w => wordIn(w).test(n)))).toEqual([]);
    });

    it('SSBREF-04: the unlock missions say what to do, word for word, and not who joins', () => {
        expect(cat.missions.filter(m => m.section === 'Secret Fighters').map(m => [m.id, m.title, m.detail])).toEqual([
            [
                'unlock_luigi',
                'A secret fighter: every starter through Break the Targets',
                'Clear Bonus 1 (Break the Targets) with all 8 starter fighters, then win the challenge that follows in Bonus Practice.',
            ],
            [
                'unlock_ness',
                'A secret fighter: the 1P Game on Normal or harder, 3 stocks or fewer, no continues',
                'Clear 1P Game on Normal or harder with 3 or fewer stocks and no continues, then win the challenge that follows.',
            ],
            ['unlock_captain-falcon', 'A secret fighter: the 1P Game in under 12 minutes', 'Clear 1P Game in under 12 minutes of fighting, then win the challenge that follows.'],
            ['unlock_jigglypuff', 'A secret fighter: the 1P Game cleared', 'Clear 1P Game on any difficulty and stock setting, then win the challenge that follows.'],
        ]);
    });

    it('SSBREF-04: the always-shown Ref headings, intros and Backstory read as pinned', () => {
        expect(cat.reference.map(s => s.intro ?? '')).toEqual([
            '',
            'Eight to start with. Four more are secret: each joins once beaten in a challenge.',
            'The controller, damage and knock-offs, attacking and defending, items, the rules and the modes.',
        ]);
        expect(section('backstory').entries.map(texts)).toEqual([
            [
                'Toys on a desk',
                'The opening is set on a desk, among books, pencils and a lamp. A giant hand puts a toy figure down, and the toys spring to life.',
                '',
                'Every fight after that is the toys at play, on stages drawn from their own games.',
            ],
        ]);
    });
});

describe('SSBREF-05: a secret fighter’s 1P records wait for their unlock', () => {
    const FLAGS: Readonly<Record<string, string>> = {
        luigi: 'unlock_luigi',
        ness: 'unlock_ness',
        'captain-falcon': 'unlock_captain_falcon',
        jigglypuff: 'unlock_jigglypuff',
    };

    it('SSBREF-05: their missions and counters take the unlock, the starters’ none', () => {
        for (const id of [...STARTERS, ...SECRET_IDS]) {
            const missions = cat.missions.filter(m => [`clear-1p-${id}`, `targets-${id}`, `platforms-${id}`].includes(m.id));
            const counters = cat.counters.filter(c => [`targets_${id}`, `platforms_${id}`].includes(c.id));
            expect(missions.length, id).toBe(3);
            expect(counters.length, id).toBe(2);
            const flag = FLAGS[id];
            for (const g of [...missions, ...counters]) expect(g.revealWhen, `${id} ${g.id}`).toEqual(flag ? { flag } : undefined);
        }
    });

    it.each(UNREAD)('SSBREF-05: %s holds the secret fighters’ records back', (_, state) => {
        const s = state();
        const ctx = ctxOf(s);
        const gated = [
            ...cat.missions.filter(x => SECRET_IDS.some(id => x.id.endsWith(`-${id}`))),
            ...cat.counters.filter(x => SECRET_IDS.some(id => x.id.endsWith(`_${id}`))),
        ];
        expect(gated.length).toBe(SECRET_IDS.length * 5);
        for (const g of gated) {
            expect(g.revealWhen, g.id).toBeDefined();
            expect(g.revealWhen ? evaluate(g.revealWhen, s, ctx) : 'met', g.id).not.toBe('met');
        }
    });
});
