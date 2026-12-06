/*
 * Reads a Body Harvest level's Missions table: the byte stream that declares each mission's text,
 * map entries, condition groups and command lists. Written here from a format spec, itself drawn
 * from the prose notes of bodyharvest-decomp (docs/mission-data-runtime.md). The decomp has no
 * licence, so only the format's facts are used: no decomp code is ported or consulted.
 *
 * The stream has no length or count, and operands may hold any byte value, so it is walked token by
 * token and never searched for a byte.
 */

/** the most missions a stream may hold */
export const MAX_MISSIONS = 24;

export type MissionObject =
    | { kind: 'player' }
    | { kind: 'building'; index: number }
    | { kind: 'vehicle'; index: number }
    | { kind: 'character'; index: number }
    | { kind: 'cell'; x: number; z: number }
    | { kind: 'random'; index: number };

export interface MapEntry {
    /** the mission's ordinal in the stream, from 0 */
    mission: number;
    /** true for AE, false for AC */
    scanner: boolean;
    object: MissionObject;
}

export interface MissionMap {
    missionCount: number;
    /** per mission, in stream order: whether a text slot holds text of its own (not a placeholder) */
    described: boolean[];
    /** every AC/AE entry, in stream order */
    entries: MapEntry[];
    /** vehicle slots any 9C command names */
    placedVehicles: Set<number>;
}

const CHARACTER = 0xa8;
const RANDOM_GROUP = 0xb0;
const END = 0x87;
const TEXT = 0x90;
const TEXT_ESCAPES = new Set([0x80, 0x81]);
const TEXT_ENDS = new Set([0xb7, 0xac, 0xae]);
const MAP_ENTRY = 0xac;
const SCANNER_ENTRY = 0xae;
const GROUP_HEADS = new Set([0xb7, 0x82, 0x83]);
/* in the game's order: start, completion, failure */
const LISTS = [0x84, 0x85, 0x86] as const;
const LIST_MARKERS = new Set<number>(LISTS);
const GROUP_ENDS = new Set([0xb7, 0x82, 0x83, 0x84, 0x85, 0x86, END, TEXT, MAP_ENTRY, SCANNER_ENTRY]);
const FIRST_BYTES = new Set([CHARACTER, TEXT, RANDOM_GROUP]);
const OPTIONAL_PREFIX = 0x88;
const WITHIN = 0x89;
const BEYOND = 0x8a;
const DISTANCE_SEPARATOR = 0x8b;
const INSIDE = 0x91;
const OUTSIDE = 0x92;
const TIMER = 0x94;
const TIMER_END = 0x97;
const OBJECT_STARTS = new Set([0x98, 0x99, 0x9a, 0x9b, 0xad, 0xaf]);
const CONSTANTS = new Set([0xb3, 0xb2]);
const FIRST_COMMAND = 0x9c;
const LAST_COMMAND = 0xa5;
const PLACE_VEHICLE = 0x9c;
const ASSIGN_CHARACTER = 0x9e;
const ASSIGN_EXTRA = 0xb4;
const isCommand = (b: number) => b >= FIRST_COMMAND && b <= LAST_COMMAND;
/*
 * Bytes the format gives another meaning, so never a test's first byte or an object test's
 * operator: reading one as a plain operator would swallow a list, a command or a separator.
 */
const NOT_TEST_BYTES = new Set([...GROUP_ENDS, OPTIONAL_PREFIX, ASSIGN_EXTRA, DISTANCE_SEPARATOR, TIMER_END]);
const isNotTestByte = (b: number) => NOT_TEST_BYTES.has(b) || isCommand(b);

const hex = (n: number) => `0x${n.toString(16)}`;

class Stream {
    at = 0;
    constructor(private readonly bytes: Uint8Array) {}

    peek(): number {
        const b = this.bytes[this.at];
        if (b === undefined) throw new Error(`Body Harvest: the mission stream runs past its 0x800 bytes (at ${hex(this.at)})`);
        return b;
    }

    take(): number {
        const b = this.peek();
        this.at++;
        return b;
    }

    expect(wanted: number, what: string): void {
        const at = this.at;
        const found = this.take();
        if (found !== wanted) throw new Error(`Body Harvest: ${what} at ${hex(at)} is ${hex(found)}, not ${hex(wanted)}`);
    }
}

const signed = (b: number) => (b << 24) >> 24;

function readObject(s: Stream): MissionObject {
    const at = s.at;
    const first = s.take();
    switch (first) {
        case 0x98:
            return { kind: 'player' };
        case 0x99:
            return { kind: 'building', index: s.take() };
        case 0x9a:
            return { kind: 'vehicle', index: s.take() };
        case 0x9b:
            return { kind: 'character', index: s.take() };
        case 0xad: {
            const x = signed(s.take());
            return { kind: 'cell', x, z: signed(s.take()) };
        }
        case 0xaf:
            return { kind: 'random', index: s.take() };
        default:
            throw new Error(`Body Harvest: mission byte ${hex(first)} at ${hex(at)} isn't an object`);
    }
}

/* a slot starting 6E (the "n" of the ROM's placeholder "no description") shows no text of its own;
 * nor does a completion or failure slot (1, 2) starting 64, which asks for the default message */
const NO_DESCRIPTION = 0x6e;
const DEFAULT_MESSAGE = 0x64;
const DEFAULT_MESSAGE_SLOTS = new Set([1, 2]);
const ownText = (slot: number, first: number) => first !== NO_DESCRIPTION && !(first === DEFAULT_MESSAGE && DEFAULT_MESSAGE_SLOTS.has(slot));

/*
 * Text bytes are the publisher's: stepped over, never kept. Returns whether any slot holds text of
 * its own, so a level whose missions have none is known to have no titles to extract.
 */
function skipText(s: Stream): boolean {
    let described = false;
    for (let slot = 0; s.peek() === TEXT; slot++) {
        s.take();
        if (ownText(slot, s.peek())) described = true;
        /* a slot holds at least one character, whatever its value */
        do {
            if (TEXT_ESCAPES.has(s.take())) s.take();
        } while (!TEXT_ENDS.has(s.peek()) && s.peek() !== TEXT);
    }
    return described;
}

function readObjectTest(s: Stream): void {
    readObject(s);
    const at = s.at;
    const operator = s.take();
    if (isNotTestByte(operator)) throw new Error(`Body Harvest: mission byte ${hex(operator)} at ${hex(at)} isn't an object test's operator`);
    if (operator === WITHIN || operator === BEYOND) {
        s.take();
        s.expect(DISTANCE_SEPARATOR, "a distance test's separator");
        readObject(s);
    } else if (operator === INSIDE || operator === OUTSIDE) {
        readObject(s);
    }
}

function readTest(s: Stream): void {
    if (s.peek() === OPTIONAL_PREFIX) s.take();
    const first = s.peek();
    if (OBJECT_STARTS.has(first)) return readObjectTest(s);
    if (isNotTestByte(first)) throw new Error(`Body Harvest: mission byte ${hex(first)} at ${hex(s.at)} doesn't start a test`);
    s.take();
    if (CONSTANTS.has(first)) return;
    s.take();
    if (first !== TIMER) return;
    const at = s.at;
    const comparator = s.take();
    if (comparator !== WITHIN && comparator !== BEYOND) throw new Error(`Body Harvest: ${hex(comparator)} at ${hex(at)} isn't a timer comparator`);
    s.take();
    s.expect(TIMER_END, "a timer test's end");
}

/* Groups run until a list marker; the game would spin on a mission whose groups reach none. */
function readConditionGroups(s: Stream): void {
    for (;;) {
        const next = s.peek();
        if (LIST_MARKERS.has(next)) return;
        if (GROUP_HEADS.has(next)) s.take();
        else if (GROUP_ENDS.has(next))
            throw new Error(`Body Harvest: mission byte ${hex(next)} at ${hex(s.at)} follows a mission's map entries or tests where a condition group or a command list must`);
        while (!GROUP_ENDS.has(s.peek())) readTest(s);
    }
}

function readCommandLists(s: Stream, placed: Set<number>): void {
    for (const list of LISTS) {
        if (s.peek() !== list) continue;
        s.take();
        while (isCommand(s.peek())) {
            const command = s.take();
            const argument = s.take();
            if (command === PLACE_VEHICLE) placed.add(argument);
            if (command === ASSIGN_CHARACTER && s.peek() === ASSIGN_EXTRA) {
                s.take();
                readObject(s);
            }
        }
    }
    /* a list out of order or twice would otherwise read as a mission of its own, renumbering the rest */
    if (LIST_MARKERS.has(s.peek())) throw new Error(`Body Harvest: command list ${hex(s.peek())} at ${hex(s.at)} is repeated or out of order`);
}

function skipHeader(s: Stream): void {
    const first = s.peek();
    if (!FIRST_BYTES.has(first)) throw new Error(`Body Harvest: ${hex(first)} isn't the start of a mission file`);
    while (s.peek() === CHARACTER) {
        s.take();
        s.take();
    }
    if (s.peek() === END) s.take();
    if (s.peek() === RANDOM_GROUP) throw new Error(`Body Harvest: the mission stream has a random-object group at ${hex(s.at)}, and random objects are in no US level`);
    /*
     * An 87 here could close an empty list of random-object groups or end an empty mission list:
     * the format doesn't say which, and every US level has missions, so neither is guessed.
     */
    if (s.peek() === END) throw new Error(`Body Harvest: a second 87 at ${hex(s.at)} where the first mission should start: an empty mission list, or a closed empty list of random objects`);
}

/** The map entries and placed vehicles of a level's Missions table. */
export function readMissionMap(bytes: Uint8Array): MissionMap {
    const s = new Stream(bytes);
    const entries: MapEntry[] = [];
    const placedVehicles = new Set<number>();
    const described: boolean[] = [];
    skipHeader(s);
    let mission = 0;
    while (s.peek() !== END) {
        if (mission === MAX_MISSIONS) throw new Error(`Body Harvest: the mission stream holds more than ${MAX_MISSIONS} missions`);
        described.push(skipText(s));
        while (s.peek() === MAP_ENTRY || s.peek() === SCANNER_ENTRY) {
            const scanner = s.take() === SCANNER_ENTRY;
            entries.push({ mission, scanner, object: readObject(s) });
        }
        readConditionGroups(s);
        readCommandLists(s, placedVehicles);
        mission++;
    }
    return { missionCount: mission, described, entries, placedVehicles };
}
