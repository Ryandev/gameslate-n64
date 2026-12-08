/*
 * Every place Mario Tennis's source reports, with its name (tools/registry-specs.ts lists them all).
 * Data only (no package imports): tools/registry-specs.ts runs it under plain node.
 */
export const PLACES: ReadonlyMap<string, string> = new Map([
    ['match', 'A match'],
    ['demo', 'An attract demo'],
    ['menus', 'The title or a menu'],
    ['loading', 'Loading'],
]);

/* the places with the court on screen and the players on it (source.ts reads their positions there) */
export const ON_COURT_PLACES = ['match', 'demo'] as const;
export type OnCourtPlace = (typeof ON_COURT_PLACES)[number];
