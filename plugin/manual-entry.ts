import type { Condition, ReferenceEntry } from '@gameslate/sdk';

/*
 * One Ref manual entry's text (a game's manual-text.ts) and its mapping to the sdk's
 * ReferenceEntry, shared by the packs whose manuals are written as text records: a field the sdk
 * adds to ReferenceEntry is then mapped once, not per pack.
 */

export interface ManualText {
    readonly id: string;
    readonly title: string;
    readonly summary: string;
    readonly where?: string;
    readonly notes?: readonly string[];
    readonly rows?: ReadonlyArray<{ readonly label: string; readonly detail: string }>;
}

/** The entry `<prefix>_<id>`, shown when `revealWhen` holds (always, without one). */
export function manualEntry(prefix: string, t: ManualText, revealWhen?: Condition): ReferenceEntry {
    return {
        id: `${prefix}_${t.id}`,
        title: t.title,
        summary: t.summary,
        ...(t.where !== undefined ? { where: t.where } : {}),
        ...(t.rows ? { rows: t.rows.map(r => ({ ...r })) } : {}),
        ...(t.notes ? { notes: [...t.notes] } : {}),
        ...(revealWhen ? { revealWhen } : {}),
    };
}
