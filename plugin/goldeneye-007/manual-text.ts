/*
 * The Ref manual's text (manual.ts wires when each entry shows), in our own words from the
 * sources the commit names, written from a list of facts three of them agree on; `gameslate-plugin
 * overlap` finds no run of 6 or more words shared with them. Names of people, places, weapons and
 * gadgets only; no game text (no briefing, objective or watch line).
 */
import type { ReferenceRow } from '@gameslate/sdk';
import type { STAGES } from './data.js';

/** A mission, by the pack's stage id. */
export type GeStage = (typeof STAGES)[number]['id'];

export interface GeManualText {
    readonly title: string;
    readonly summary: string;
    readonly notes: readonly string[];
}

/** A person or villain: a Where line and a one-line summary; `metIn` the mission whose opening names them. */
export interface GePerson {
    readonly id: string;
    readonly title: string;
    readonly metIn: 'start' | GeStage;
    readonly summary: string;
    readonly where: string;
    readonly notes?: readonly string[];
}

export interface GeHowTo {
    readonly id: string;
    readonly title: string;
    readonly summary?: string;
    readonly rows?: readonly ReferenceRow[];
    readonly notes?: readonly string[];
}

export const GE_BACKSTORY: ReadonlyArray<{ readonly id: string } & GeManualText> = [
    {
        id: 'arkangelsk',
        title: 'Where it starts',
        summary: 'Two 00 agents, Bond and 006, are sent against a Soviet chemical weapons plant.',
        notes: ['It lies past the Byelomorye Dam, near Arkangelsk.'],
    },
    {
        id: 'briefings',
        title: 'Who you are',
        summary: 'You are 007. Read the papers before each mission: they say what it needs.',
        notes: ['Q’s page names the gadgets Bond takes along.'],
    },
    {
        id: 'goldeneye',
        title: 'What is at stake',
        summary: 'From orbit, GoldenEye can knock out every electronic device in reach.',
        notes: ['Janus is the name of a criminal syndicate, and of the one who runs it.'],
    },
];

export const GE_STORY: Readonly<Record<GeStage, GeManualText>> = {
    dam: {
        title: 'Dam: the way down',
        summary: 'The mission begins on top of the dam, with the plant somewhere below.',
        notes: [
            'Bond’s route down is a bungee jump from the middle of the wall, and guards hold the whole length of it.',
        ],
    },
    facility: {
        title: 'Facility: inside the plant',
        summary: 'Bond is in, and the gas tanks are what he came to destroy.',
        notes: [
            '006 meets up with him inside.',
        ],
    },
    runway: {
        title: 'Runway: getting away',
        summary: 'The plant job is done, and Bond has to fly out of Arkangelsk.',
        notes: [
            'He goes without 006, who never got out of the plant, and believes his partner dead.',
        ],
    },
    'surface-1': {
        title: 'Surface 1: Siberia',
        summary: 'Bond’s next trail leads to Severnaya, in the Siberian snow.',
        notes: [
            'A hidden bunker lies under the site, and he means to get inside it.',
        ],
    },
    'bunker-1': {
        title: 'Bunker 1: the GoldenEye project',
        summary: 'Underground at Severnaya, Bond learns what he can about GoldenEye.',
        notes: [
            'Boris Grishenko works here, and his computer access is worth having.',
        ],
    },
    silo: {
        title: 'Silo: Kirghizstan',
        summary: 'A missile silo hides a satellite, and the clock is running.',
        notes: [
            'General Ourumov is there in person.',
        ],
    },
    frigate: {
        title: 'Frigate: Monte Carlo',
        summary: 'The prize is Pirate, a helicopter, and Janus seizes a French warship for it.',
        notes: [
            'Hostages are held aboard, and Bond boards her to spoil the raid.',
        ],
    },
    'surface-2': {
        title: 'Surface 2: the return',
        summary: 'Bond is back at Severnaya, which special forces now guard.',
        notes: [
            'He has to get down into the bunker again.',
        ],
    },
    'bunker-2': {
        title: 'Bunker 2: a prisoner',
        summary: 'Bond was caught going in, and wakes in a cell.',
        notes: [
            'Natalya Simonova is held in the cell beside his, and the two of them need a way out.',
        ],
    },
    statue: {
        title: 'Statue: the meeting',
        summary: 'Severnaya is gone: GoldenEye hit it just after Bond and Natalya got clear.',
        notes: [
            'In St. Petersburg, Valentin’s contacts put Bond in front of the man who runs Janus, among the fallen Soviet statues of a park.',
        ],
    },
    archives: {
        title: 'Archives: under arrest',
        summary: 'Janus is Alec Trevelyan: 006 had staged his death at Arkangelsk.',
        notes: [
            'After the park, Russian troops brought Bond and Natalya in, and Defence Minister Mishkin comes to question Bond. Bond has to get himself and Natalya out.',
        ],
    },
    streets: {
        title: 'Streets: the chase',
        summary: 'Ourumov has grabbed Natalya outside the archives and is getting away.',
        notes: [
            'Bond goes after him across the city, by tank if he likes, with time short.',
        ],
    },
    depot: {
        title: 'Depot: the train',
        summary: 'Trevelyan’s train waits in a Janus weapons depot.',
        notes: [],
    },
    train: {
        title: 'Train: on board',
        summary: 'Bond is on the train, and Natalya is a prisoner on it.',
        notes: [
            'Ourumov, Trevelyan and Xenia are aboard too.',
        ],
    },
    jungle: {
        title: 'Jungle: Cuba',
        summary: 'The Janus base is somewhere in this Cuban jungle.',
        notes: [
            'Bond killed Ourumov on the train. Natalya found where the base is, and Trevelyan and Xenia fled.',
            'Bond and Natalya search on foot, and Xenia lies in wait.',
        ],
    },
    control: {
        title: 'Control: the satellite',
        summary: 'Natalya has to reach GoldenEye’s controls while Bond guards her.',
        notes: [
            'Xenia was killed in the jungle.',
        ],
    },
    caverns: {
        title: 'Caverns: below the base',
        summary: 'GoldenEye is falling out of orbit, and Trevelyan has run below the base.',
        notes: [],
    },
    cradle: {
        title: 'Cradle: the dish',
        summary: 'Trevelyan wants the big dish to reach GoldenEye again.',
        notes: [
            'Bond goes up to stop him.',
        ],
    },
    aztec: {
        title: 'Aztec: past the end',
        summary: 'The Drax Corporation’s launch site, at Teotihuacan.',
        notes: [
            'A shuttle stands ready, and Jaws is in the complex.',
        ],
    },
    egypt: {
        title: 'Egypt: past the end again',
        summary: 'A temple at el-Saghira.',
        notes: [
            'Baron Samedi waits in the temple, and so does the Golden Gun.',
        ],
    },
};

export const GE_PEOPLE: readonly GePerson[] = [
    { id: 'bond', title: 'James Bond', metIn: 'start', summary: '007, the agent you play.', where: 'Every mission' },
    { id: 'm', title: 'M', metIn: 'start', summary: 'Head of MI6, who sends Bond out.', where: 'Before each mission' },
    { id: 'q', title: 'Q', metIn: 'start', summary: 'Supplies the gadgets for each job.', where: 'Before each mission' },
    { id: 'moneypenny', title: 'Moneypenny', metIn: 'start', summary: 'Writes Bond a short note before he goes.', where: 'Before each mission' },
    { id: 'trevelyan', title: 'Alec Trevelyan', metIn: 'start', summary: '006: Bond’s partner at Arkangelsk.', where: 'Arkangelsk: Facility' },
    { id: 'natalya', title: 'Natalya Simonova', metIn: 'start', summary: 'A Severnaya programmer; Bond’s partner later in the story.', where: 'Severnaya: Bunker 2' },
    { id: 'valentin', title: 'Valentin Zukovsky', metIn: 'start', summary: 'Ex-KGB dealer who can set up meetings for Bond.', where: 'St. Petersburg: Statue' },
    { id: 'mishkin', title: 'Defence Minister Mishkin', metIn: 'start', summary: 'A senior Russian politician Bond meets in St. Petersburg.', where: 'St. Petersburg: Archives' },
];

export const GE_VILLAINS: readonly GePerson[] = [
    { id: 'janus', title: 'Janus', metIn: 'start', summary: 'The syndicate’s leader, met face to face in St. Petersburg.', where: 'St. Petersburg: Statue' },
    { id: 'ourumov', title: 'General Ourumov', metIn: 'start', summary: 'Soviet officer Bond first runs into at the Kirghizstan silo.', where: 'Kirghizstan: Silo' },
    { id: 'xenia', title: 'Xenia Onatopp', metIn: 'start', summary: 'Flies for Janus; Bond first sees her aboard the train.', where: 'St. Petersburg: Train' },
    { id: 'boris', title: 'Boris Grishenko', metIn: 'start', summary: 'The Severnaya programmer whose log-in Bond needs.', where: 'Severnaya: Bunker 1' },
];

export const GE_HIDDEN: readonly GePerson[] = [
    { id: 'jaws', title: 'Jaws', metIn: 'aztec', summary: 'Carries the launch site’s key card.', where: 'Teotihuacan: Aztec' },
    { id: 'samedi', title: 'Baron Samedi', metIn: 'egypt', summary: 'Waits for Bond in the temple.', where: 'el-Saghira: Egypt' },
];

export const GE_HOW_TO_PLAY: readonly GeHowTo[] = [
    {
        id: 'controls',
        title: 'The controller',
        summary: 'Bond’s default layout; the watch’s Control Style offers others.',
        rows: [
            { label: 'Control Stick', detail: 'Walk forward and back, and turn.', buttons: ['stick'], short: 'Walk and turn' },
            { label: 'Z Button', detail: 'Fire the gun in hand, or use the gadget.', buttons: ['Z'], short: 'Fire, or use the gadget' },
            { label: 'A Button', detail: 'Switch to the next weapon or gadget you carry.', buttons: ['A'], short: 'Next weapon or gadget' },
            { label: 'B Button', detail: 'Open a door, work a switch or a computer.', buttons: ['B'], short: 'Open a door, work a switch' },
            { label: 'B Button, to reload', detail: 'Reload early.', buttons: ['B'], short: 'Reload' },
            { label: 'C up and C down', detail: 'Tilt the view.', buttons: ['cup', 'cdown'], short: 'Look up or down' },
            { label: 'C left and C right', detail: 'Step sideways.', buttons: ['cleft', 'cright'], short: 'Step sideways' },
            { label: 'L or R Button', detail: 'Hold to raise the gun and steer a crosshair with the Control Stick.', buttons: ['L', 'R'], when: ['held'], short: 'Aim' },
            { label: 'START', detail: 'Pause, and raise the watch.', buttons: ['start'], short: 'Pause, raise the watch' },
            { label: 'Peek round a corner', detail: 'Keep L or R held and use C left or C right.', buttons: ['cleft', 'cright'], when: ['aiming'] },
            { label: 'Crouch', detail: 'Keep L or R held and use C down.', buttons: ['cdown'], when: ['aiming'] },
        ],
    },
    {
        id: 'watch',
        title: 'The watch',
        summary: 'START pauses play and brings up Bond’s watch.',
        notes: ['From it Bond checks his objectives, picks a weapon and changes settings.'],
    },
    {
        id: 'objectives',
        title: 'Objectives and difficulty',
        summary: 'Every objective on the list must be met to finish a mission.',
        notes: [
            'Agent lists the fewest. Secret Agent and 00 Agent add more, and their guards are tougher, hit harder and leave less ammunition.',
            'An objective that can no longer be met fails the mission, and a scientist shot by Bond can be enough.',
            'Beat a mission inside its target time on a given setting to earn a cheat.',
        ],
    },
    {
        id: 'health',
        title: 'Health and body armour',
        summary: 'Bond’s health, and body armour on top of it.',
        notes: [
            'Body armour lies about in most missions: pick it up to soak up hits before they reach health.',
            'Where a bullet lands matters: aim for the head, as a hit on a limb does little. A fallen guard’s gun and ammunition can be taken.',
        ],
    },
    {
        id: 'quiet',
        title: 'Staying quiet',
        summary: 'Noise brings guards.',
        notes: [
            'Gunfire carries, and guards come looking. An alarm or a camera that spots Bond calls more of them, sometimes without end.',
            'A silenced PP7 or D5K, or the sniper rifle, lets him work without being heard.',
        ],
    },
];
