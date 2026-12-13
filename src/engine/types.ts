import type { Layer } from './layers';
/** Identifier of an item. Stable across edits. The space always has the id `SPACE_ID`. */
export type ItemId = string;

export type GroupKind = 'sound' | 'rest';

/** A group of pulses that sounds or rests. */
export interface Group {
  readonly id: ItemId;
  readonly kind: GroupKind;
  /** Length in pulses, always >= 1. */
  readonly n: number;
}

/** The single open space. Its size is derived: total pulses minus the sum of the groups. */
export interface Space {
  readonly id: typeof SPACE_ID;
  readonly kind: 'space';
  /** Derived length in pulses, >= 0. Recomputed by `normalize`. */
  readonly n: number;
}

export type Item = Group | Space;

export const SPACE_ID = 'space' as const;

/** A key from a time on (beats): fifths −7 … 7, and the mode (it only changes the key's name). */
export interface KeyChange {
  at: number;
  fifths: number;
  mode?: 'major' | 'minor';
}

/**
 * A note of the melody (the pitched layer: its own voice, like a second instrument, independent
 * of the tiles): it sounds over [a, b) (beats, on pulses) and holds the pitches given (spelled
 * names, "Eb4"; several = a chord).
 */
export interface MelodyNote {
  a: number;
  b: number;
  pitches: readonly string[];
}

/** A clef from a time on (beats). */
export interface ClefChange {
  at: number;
  clef: 'treble' | 'bass';
}

export interface Meter {
  /** 3..13 beats per cycle (no denominator). */
  readonly beatsPerCycle: number;
  /** 1..32 cycles. */
  readonly cycles: number;
  /**
   * Pulses per beat for every beat of the piece, each 1..8. Without modulations its length is
   * beatsPerCycle × cycles; `cycles` is always the number of bars.
   */
  readonly subdivision: readonly number[];
  /**
   * Manual line breaks of the score, as times in beats where a new row starts (0 < t < total
   * beats, ascending, each on a pulse). Part of the document so they undo and save with it.
   */
  readonly breaks?: readonly number[];
  /**
   * Phrase marks: times in beats where a phrase starts (0 ≤ t < total beats, ascending, each on a
   * pulse). Drawn as flags, so a phrase that does not start on a beat is easy to see.
   */
  readonly marks?: readonly number[];
  /**
   * Names of the phrase marks, one per mark in the same order ('' = an unnamed mark). Absent
   * when no mark has a name.
   */
  readonly markNames?: readonly string[];
  /**
   * Metric modulations, in order: from each `at` (a local beat) the tempo changes by the pulse
   * equation `from`:1 = `to`:1 and bars have `beatsPerBar` beats. See engine/sections.ts.
   */
  readonly sections?: readonly Section[];
  /**
   * Repeat structure (see engine/form.ts). Start signs `|:` (0 ≤ t < total), end signs `:|`
   * (0 < t ≤ total) with how many times the passage is played, and endings ("voltas") that are
   * played only on some passes. All times in beats, on pulses, ascending.
   */
  readonly repeatStarts?: readonly number[];
  readonly repeatEnds?: readonly RepeatEnd[];
  readonly voltas?: readonly Volta[];
  /**
   * Section ends: a double bar line (thin and thick, a repeat end without its dots) that marks
   * where a part of the piece ends. Times in beats (0 < t ≤ total), on pulses, ascending.
   */
  readonly doubleBars?: readonly number[];
  /**
   * Arrivals on a 1 inside the piece (user request: a phrase lands on the 1 of any bar, and that
   * 1 is a moment, not a tile): times in beats (0 < t < total, on bar lines, ascending). Drawn as
   * a red line with a round head on that 1 and heard as a deep stroke. The 1 after the end is
   * `Doc.arrival`.
   */
  readonly arrivals?: readonly number[];
  /**
   * Totals: brackets under the score over [a, b) (beats, on pulses) that show how many pulses
   * they hold, to show the larger division a run of groups makes ("3 3 2" → 8). Ascending by a.
   */
  readonly totals?: readonly Total[];
  /**
   * Muted stretches [a, b) (beats, on pulses): nothing sounds there while playing, neither the
   * tiles nor the click (user request: a bar left silent on purpose). Ascending, disjoint, merged.
   */
  readonly mutes?: readonly Total[];
  /**
   * Where the notes (the Western notation layer under the band) are shown, in [a, b) stretches
   * (beats, on pulses; ascending, disjoint, merged like mutes). See engine/notation.ts.
   */
  readonly staves?: readonly Total[];
  /**
   * Where a long stroke is written tied at the beat lines instead of as one note (the default).
   * Stretches like `staves`.
   */
  readonly tied?: readonly Total[];
  /**
   * Where a long stroke that begins here is tied at the bar lines it crosses (elsewhere it is one
   * note, like its tile). Stretches like `staves`.
   */
  readonly barTied?: readonly Total[];
  /**
   * Key signatures of the pitched notation layer (engine/pitch.ts): from each `at` (beats, on a
   * pulse, ascending; 0 = the piece's own key) the key is `fifths` (−7 … 7). Absent = C major.
   * Ride in `Form` like the repeat signs, so every meter op snaps / moves / drops them.
   */
  readonly keys?: readonly KeyChange[];
  /** Clefs of the pitched layer, the same way (absent = treble from the start). */
  readonly clefs?: readonly ClefChange[];
  /**
   * The melody (docs/pitch-layer.md): notes of one voice in time, ascending and never
   * overlapping (a chord is one note with several pitches); the time between them is rest. It
   * rides in `Form`, so every meter op snaps, moves or cuts it like the other spans.
   */
  readonly melody?: readonly MelodyNote[];
  /** Where the melody's five-line staff is shown: stretches like `staves`. */
  readonly melodyStaves?: readonly Total[];
  /**
   * The main section's bars when they are not all alike: a pattern of bar sizes in beats that
   * goes round ("5 5 4"). Absent = every bar has `beatsPerCycle` beats. With a pattern the piece
   * is as long as its subdivision and `cycles` counts the bars (as with modulations).
   */
  readonly bars?: readonly number[];
  /**
   * Row sizes of the score: from each `at` (beats) a row holds `per` bars (0 = follow the zoom
   * again). A row always starts there. Ascending by `at`. See score/rows.ts.
   */
  readonly rowSizes?: readonly RowSize[];
}

/** From `at` on, rows hold `per` bars (0 = the zoom decides again). */
export interface RowSize {
  readonly at: number;
  readonly per: number;
}

/** A bracket over [a, b) that shows its number of pulses. */
export interface Total {
  readonly a: number;
  readonly b: number;
}

export interface RepeatEnd {
  readonly at: number;
  /** Times the passage is played in all (2 = once more). */
  readonly times: number;
}

/** An ending bracket over [a, b), played on these passes of its repeat (1-based). */
export interface Volta {
  readonly a: number;
  readonly b: number;
  readonly passes: readonly number[];
}

export interface Section {
  /** Local beat where the section starts (> 0, ascending). */
  readonly at: number;
  /** Pulse equation with the previous section: `from`:1 before = `to`:1 after (each 1..8). */
  readonly from: number;
  readonly to: number;
  /** Beats per bar in this section (1..13). */
  readonly beatsPerBar: number;
  /**
   * A pattern of bar sizes that goes round in this section ("5 5 4"), when its bars are not all
   * alike; `beatsPerBar` is then its first bar. A section with `from` = `to` only changes the
   * metre: the tempo stays.
   */
  readonly bars?: readonly number[];
}

/** The undoable document. Immutable: operations return new objects and share unchanged ones. */
export interface Doc {
  readonly meter: Meter;
  readonly items: readonly Item[];
  /** Counter used to mint fresh item ids, so operations stay pure and deterministic. */
  readonly nextId: number;
  /**
   * Chord symbols written over sounding groups (free text, "C-7(b6)"), by group id. Ids are
   * stable, so a chord moves, stretches and splits with its group (a split keeps it on the head,
   * a merge keeps the first). Ops do not carry it: the store's commit does (`carryChords`).
   */
  readonly chords?: Readonly<Record<ItemId, string>>;
  /**
   * Colours given to single sounding groups ("#rrggbb", by group id), over their size's colour.
   * Carried like chords by the store's commit (`carryColors`).
   */
  readonly colors?: Readonly<Record<ItemId, string>>;
  /**
   * Accented sounding groups ("boom": the stroke a phrase arrives on, like the last of a
   * tihai), by group id. Carried like chords by the store's commit (`carryAccents`).
   */
  readonly accents?: Readonly<Record<ItemId, true>>;
  /**
   * How a sounding group is played inside (the notation layer): its strokes in pulses, in order,
   * adding up to the group's size; positive = the high drum, negative = the low one. A group
   * without an entry is one high stroke of its size. Carried by the store's commit
   * (`carryStrokes`: fitted when the group's size changes, shared out on a split, joined on a
   * merge).
   */
  readonly strokes?: Readonly<Record<ItemId, readonly number[]>>;
  /**
   * The arrival (user request): the phrase lands on the 1 after the piece, and that 1 is a moment,
   * not a tile. Shown after the end as the next bar's first beat ('beat') or its whole bar
   * ('bar'), with a mark on the 1, and heard as a deep stroke there. 'off' (or absent) = none.
   * Carried by the store's commit (`carryArrival`); the length of the piece is not changed.
   */
  readonly arrival?: Arrival;
  /**
   * The layers of tiles (engine/layers.ts), when there are more than one: every layer but the
   * one in focus keeps its body here; the one in focus is the document's own fields. Absent = a
   * piece of one layer.
   */
  readonly layers?: readonly Layer[];
  /** Which layer is in focus (index into `layers`; 0 when absent). */
  readonly focus?: number;
}

/** How the arrival on the 1 after the piece is shown (see `Doc.arrival`). */
export type Arrival = 'off' | 'beat' | 'bar';

export type FailReason =
  | 'no-room'
  | 'not-contiguous'
  | 'nothing-selected'
  | 'too-small'
  | 'not-adjacent'
  | 'no-change'
  | 'cannot-fill'
  | 'overlap'
  | 'out-of-range';

/** What an operation did, for user feedback (toasts, flashes, announcements). */
export interface Report {
  readonly ok: boolean;
  readonly reason?: FailReason;
  /** Items whose start time changed because of a conflict resolution. */
  readonly moved: readonly ItemId[];
  /** Sounding groups that lost pulses because something ran into them. */
  readonly shortened: readonly ItemId[];
  /** Groups used up completely and removed by a slide. */
  readonly covered: readonly ItemId[];
  /** Newly created items (split halves, copies, silences left behind, fills). */
  readonly created: readonly ItemId[];
  /** Items removed by the operation itself (remove, merge, meter shrink, absorption). */
  readonly removed: readonly ItemId[];
  /** setSubdivision: how many group starts snapped to a different moment. */
  readonly startsMoved: number;
  /** setSubdivision: how many groups were squeezed to zero and absorbed. */
  readonly absorbed: number;
}

export interface OpResult {
  readonly doc: Doc;
  readonly report: Report;
}

/** Where `add` puts a new group. `start` = end of the start (just before the space), `end` = beginning of the ending (just after the space). */
export type AddAt = 'start' | 'end' | { readonly index: number };

export type MoveUnit = 'pulse' | 'beat';

export type TrayState = 'fits' | 'dead' | 'big';
