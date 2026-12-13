import {
  arrivalBeats,
  buildGrid,
  clamp,
  barMap,
  EPS,
  floorPulse,
  isSpace,
  keyAt,
  melodySpans,
  nearestPulse,
  notesOf,
  realValues,
  staffNotes,
  staffOver,
  totalLevels,
  focusOf,
  layersOf,
} from '../engine';
import type { Doc, Grid, Item, Note, NotesMode } from '../engine';
import { rowLayout } from './rows';
import {
  flaggedOf,
  keyChangeRoom,
  knotT,
  knotX,
  onsetsOf,
  SMALL_CLEF_W,
  SP,
  startRoom,
  warpRow,
} from './spacing';
import type { Onset, Room } from './spacing';

/** Layout constants (CSS pixels). */
/**
 * Each row, top to bottom: beat numbers, the tiles, then the subdivision band (one pill per
 * beat with a dot per pulse). The band both shows the subdivision and is where it is painted.
 */
export const L = {
  /** Each row's left and right gutter: a tap there puts the caret at the row's start / end. */
  margin: 18,
  numH: 20,
  gap1: 4,
  tileH: 52,
  bandGap: 5,
  bandH: 22,
  gapR: 24,
  top: 4,
} as const;

/** One row of the score: a span of time (it may start or end inside a bar or a beat). */
export interface Row {
  /** Start time and length in beats. */
  b0: number;
  nb: number;
  /** First pulse and the pulse after the last. */
  k0: number;
  k1: number;
  /** It starts at a manual line break. */
  manual: boolean;
  /** Beat width in this row (wider than `Geo.bw` when short rows are fitted to the width). */
  bw: number;
  /**
   * A row with the melody's staff makes room for clefs, keys and accidentals (score/spacing.ts):
   * its pulses' times and x. Absent = plain proportional. Always go through `rowX` / `rowT`.
   */
  kt?: number[];
  kx?: number[];
  /** Per knot: x where the room made before it begins (a clef, a key: drawn from there). */
  kl?: number[];
  /** The beat width before any room was made (how dense the row is, for the drum staff). */
  pw?: number;
}

/** x of time t in a row (canvas px). */
export const rowX = (row: Row, t: number) =>
  row.kt ? knotX(row.kt, row.kx!, row.bw, t) : L.margin + (t - row.b0) * row.bw;
/** Time at x in a row (unclamped). */
export const rowT = (row: Row, x: number) =>
  row.kt ? knotT(row.kt, row.kx!, row.bw, x) : row.b0 + (x - L.margin) / row.bw;

export interface Geo {
  w: number;
  h: number;
  /** Beats per cycle. */
  B: number;
  /** Number of rows. */
  R: number;
  rows: Row[];
  /** Beat width: the same in every row, so beats line up vertically like a score. */
  bw: number;
  stride: number;
  /** Extra space above every row for endings, repeat counts and modulations (0 when none). */
  lane: number;
  /**
   * Per row: the line for the names of phrase marks, right above its numbers (under the lane):
   * `NAMES_H` in a row that holds a named mark, else 0 (user request: room only where a name is).
   */
  names: number[];
  /** Per row (and one more, the end): where its block starts, its lane and names line included. */
  tops: number[];
  /** Space under every row's band for totals (0 when the piece has none). */
  under: number;
  /**
   * The other layers of tiles (engine/layers.ts) as strips, in their order around the one in
   * focus: `above` = the layers before it (strips at the top of every row's block, over its
   * staves), `below` = the layers after it (under the band). Layer indices.
   */
  above: number[];
  below: number[];
  /**
   * Per row: the staff of the notation layer right above its names line and tiles (`STAFF_H`, or
   * 0 in a row without notes: a row is taller only where it has notes).
   */
  staff: number[];
  /** How notes are shown (the device's view): where set, everywhere, or not at all. */
  notes: NotesMode;
  /** Per row: the melody's five-line staff above the drum staff (`MEL_H`, or 0). */
  mel: number[];
  /** How the melody's staff is shown (the device's view). */
  melody: NotesMode;
  /** The drum notes take real values (chosen, or a melody in sight: `realValues`). */
  real: boolean;
  /** Each total's stacking level (0 = right under the band), index by index. */
  totalLevels: number[];
  grid: Grid;
  /**
   * The arrival on the 1 after the piece (`Doc.arrival`): drawn after the last row's end, from
   * x0 (the 1) to x1, over `beats` beats; null when the piece has none.
   */
  ghost: { r: number; x0: number; x1: number; beats: number } | null;
  /**
   * The one-line view: the whole piece is one row that scrolls sideways (`w` is then the width
   * of the whole line, wider than the screen). Line breaks and row sizes are not used.
   */
  line: boolean;
}

/** Bottom of the band, from the top of a row's number line. */
const BAND_END = L.numH + L.gap1 + L.tileH + L.bandGap + L.bandH;

/** Height of the staff of the notation layer above a row's tiles (where it has notes). */
export const STAFF_H = 62;
/** Height of one strip of another layer of tiles (its tiles, its ticks and the gap). */
export const STRIP_H = 30;
/** Height of a strip's tiles. */
export const STRIP_TILE = 20;

/** Height of the melody's staff (five lines in the middle, room for ledger lines and stems). */
export const MEL_H = 112;
/** The middle line of the melody's staff, from its top. */
export const MEL_MID = 56;
/** What the melody's staff gives up below when the drum staff is right under it. */
const MEL_TUCK = 18;

/** Height of one level of totals under the band. */
export const TOTAL_H = 18;

/** Height of the lane above the rows that holds ending brackets and "×3" repeat counts. */
export const LANE_H = 18;

/** Height of the line above the beat numbers that holds the names of phrase marks. */
export const NAMES_H = 20;

/** Does any phrase mark have a name (then every row gets a line for names)? */
export const hasMarkNames = (doc: Doc) => (doc.meter.markNames ?? []).some((n) => !!n);

/** Does the piece need the lane above its rows? */
export const needsLane = (doc: Doc) =>
  !!doc.meter.voltas?.length ||
  (doc.meter.repeatEnds ?? []).some((e) => e.times > 2) ||
  // modulations and changes of metre are named there, clear of the beat numbers
  !!doc.meter.sections?.length ||
  !!doc.meter.bars?.length;

/** Rows wrap every `perRow` bars and at the document's manual line breaks (see rows.ts). */
export function geometry(
  width: number,
  doc: Doc,
  perRow = 1,
  fit = false,
  /** More brackets to hang under the band with the totals (the outline: beats). */
  extra: readonly { a: number; b: number }[] = [],
  /** How notes are shown (the notation layer); rows with notes get a staff above the tiles. */
  notes: NotesMode = 'off',
  /** How the melody's staff is shown; rows with it get room for clefs, keys and accidentals. */
  melody: NotesMode = 'off',
  /** Standard note values for the drums, chosen (`ui.notesReal`; a melody also brings them). */
  real = false,
  /**
   * The one-line view: the beat width (px). The whole piece is one row, as wide as it needs to
   * be; `width` is then the screen's width (the line is never narrower). Null = rows.
   */
  line: number | null = null,
): Geo {
  const B = doc.meter.beatsPerCycle;
  const grid0 = buildGrid(doc.meter);
  const rows: Row[] = line
    ? [{ b0: 0, nb: grid0.NB, k0: 0, k1: grid0.TS, manual: false, bw: line }]
    : rowLayout(doc.meter, perRow).map((r) => ({
        b0: r.t0,
        nb: r.t1 - r.t0,
        k0: r.k0,
        k1: r.k1,
        manual: r.manual,
        bw: 0,
      }));
  // the arrival after the end takes room in the last row, as if its beats were written there
  const ghostBeats = arrivalBeats(doc);
  const span = (r: number) => rows[r]!.nb + (r === rows.length - 1 ? ghostBeats : 0);
  const widest = Math.max(...rows.map((_, r) => span(r)));
  const bw = line ?? (width - 2 * L.margin) / widest;
  // fitted rows stretch to the full width; otherwise every row shares one beat width
  if (!line) rows.forEach((row, r) => (row.bw = fit ? (width - 2 * L.margin) / span(r) : bw));
  const lane = needsLane(doc) ? LANE_H : 0;
  // totals first, then the extra brackets (their levels follow, index by index)
  const totalLv = totalLevels([...(doc.meter.totals ?? []), ...extra]);
  const under = totalLv.length ? (Math.max(...totalLv) + 1) * TOTAL_H + 2 : 0;
  const nLayers = layersOf(doc).length;
  const focus = focusOf(doc);
  const above = Array.from({ length: focus }, (_, i) => i);
  const below = Array.from({ length: nLayers - 1 - focus }, (_, i) => focus + 1 + i);
  const stride =
    (nLayers - 1) * STRIP_H +
    lane +
    L.numH +
    L.gap1 +
    L.tileH +
    L.bandGap +
    L.bandH +
    under +
    L.gapR;
  // the rows that hold a named phrase mark get a line for the name above their numbers
  const names = rows.map(() => 0);
  const marks = doc.meter.marks ?? [];
  marks.forEach((t, i) => {
    if (!doc.meter.markNames?.[i]) return;
    let r = 0;
    while (r + 1 < rows.length && rows[r + 1]!.b0 <= t + EPS) r++;
    names[r] = NAMES_H;
  });
  const staff = rows.map((r) => (staffOver(doc, notes, r.b0, r.b0 + r.nb) ? STAFF_H : 0));
  const grid = grid0;
  const mel: number[] = rows.map((r) =>
    melodySpans(doc, melody, r.b0, r.b0 + r.nb).length ? MEL_H : 0,
  );
  if (mel.some((h) => h) || staff.some((h) => h))
    spaceRows(doc, grid, rows, mel, melody, staff, notes, real, !!line);
  // over a drum staff the melody's room below its lines meets the drums' room for stems
  mel.forEach((h, r) => {
    if (h && staff[r]) mel[r] = h - MEL_TUCK;
  });
  let ghost: Geo['ghost'] = null;
  if (ghostBeats > 0) {
    const r = rows.length - 1;
    const last = rows[r]!;
    const x0 = rowX(last, last.b0 + last.nb);
    ghost = { r, x0, x1: x0 + ghostBeats * (last.pw ?? last.bw), beats: ghostBeats };
  }
  const tops: number[] = [L.top];
  for (let r = 0; r < rows.length; r++)
    tops.push(tops[r]! + stride + names[r]! + staff[r]! + mel[r]!);
  // one line: as wide as the piece (and its arrival), never narrower than the screen
  const w = line
    ? Math.max(width, Math.ceil((ghost ? ghost.x1 : rowEndOf(rows[0]!)) + L.margin))
    : width;
  return {
    w,
    // room under the last row for the knobs of a caret or a range
    h: tops[rows.length]! - L.gapR + 16,
    B,
    R: rows.length,
    rows,
    bw,
    stride,
    lane,
    names,
    tops,
    under,
    above,
    below,
    staff,
    notes,
    mel,
    melody,
    real: realValues(doc, melody, real),
    totalLevels: totalLv,
    grid,
    ghost,
    line: !!line,
  };
}

const rowEndOf = (row: Row) => rowX(row, row.b0 + row.nb);

/** Rows with the melody's staff make room for its clefs, keys and accidentals (spacing.ts). */
function spaceRows(
  doc: Doc,
  grid: Grid,
  rows: Row[],
  mel: number[],
  mode: NotesMode,
  staff: number[],
  drumMode: NotesMode,
  real: boolean,
  grow = false,
) {
  const pieces = mel.some((h) => h) ? staffNotes(doc) : [];
  const flagged = flaggedOf(pieces);
  const drums = staff.some((h) => h)
    ? drumOnsets(notesOf(doc, drumMode, realValues(doc, mode, real)))
    : [];
  const { times } = grid;
  const pulse = (t: number) => nearestPulse(grid, t);
  rows.forEach((row, r) => {
    const mine = drums.filter((o) => o.k >= row.k0 && o.k < row.k1);
    if (!mel[r]) {
      // the drum staff alone: room for each note's head, dot and flag (user report: heads,
      // dots and flags ran into each other in dense rows)
      if (!staff[r] || !mine.length) return;
      const w = warpRow(grid, row.k0, row.k1, L.margin, row.nb * row.bw, [], mine, grow);
      row.pw = row.bw;
      Object.assign(row, w);
      return;
    }
    const spans = melodySpans(doc, mode, row.b0, row.b0 + row.nb);
    const inSpan = (t: number) => spans.some((s) => t >= s.a - EPS && t < s.b - EPS);
    const rooms: Room[] = [];
    // where the staff begins in this row: a clef and the key
    for (const s of spans)
      rooms.push({ k: pulse(s.a), px: startRoom(keyAt(doc.meter, s.a).fifths) });
    const starts = new Set(rooms.map((x) => x.k));
    // changes of key or clef inside the row
    for (const v of doc.meter.keys ?? []) {
      const k = pulse(v.at);
      if (k > row.k0 && k < row.k1 && inSpan(v.at) && !starts.has(k))
        rooms.push({ k, px: keyChangeRoom(keyAt(doc.meter, v.at - EPS).fifths, v.fifths) });
    }
    for (const v of doc.meter.clefs ?? []) {
      const k = pulse(v.at);
      if (k > row.k0 && k < row.k1 && inSpan(v.at) && !starts.has(k))
        rooms.push({ k, px: 0.35 * SP + SMALL_CLEF_W + 0.35 * SP });
    }
    const mineMel = pieces.filter((p) => p.k >= row.k0 && p.k < row.k1 && inSpan(times[p.k]!));
    const bm = barMap(doc.meter);
    const bars = new Set(bm.barStarts.map((b) => grid.pre[b]!).filter((k) => k > row.k0));
    const onsets = mergeOnsets(
      onsetsOf(wholeRests(doc, grid, mineMel), flagged, bars),
      staff[r] ? mine : [],
    );
    const width = row.nb * row.bw;
    row.pw = row.bw;
    const w = warpRow(grid, row.k0, row.k1, L.margin, width, rooms, onsets, grow);
    row.kt = w.kt;
    row.kx = w.kx;
    row.kl = w.kl;
    row.bw = w.bw;
  });
}

/**
 * What each drum note needs (staff.ts draws them): its head on the pulse's tick, a dot after it,
 * a flag when it is a lone eighth (eighths side by side in a tile are beamed).
 */
export function drumOnsets(notes: readonly Note[]): Onset[] {
  const out: Onset[] = [];
  notes.forEach((n, i) => {
    const beamed = drumJoined(notes[i - 1], n) || drumJoined(n, notes[i + 1]);
    let right = DRUM_HEAD;
    if (n.dotted) right = Math.max(right, 11.5);
    // a lone eighth's flag (more flags hang lower, not wider)
    if (n.vt >= 1 && !beamed) right = Math.max(right, 13);
    // knots are whole pulses: a note in the middle of one (a half-pulse stroke) asks its pulse
    // for room for two heads
    const k = Math.floor(n.k + 1e-9);
    const mid = n.k - k > 1e-9;
    if (mid) right = 2 * DRUM_HEAD + 4 + right;
    const last = out[out.length - 1];
    if (last && last.k === k) last.right = Math.max(last.right, right);
    else out.push({ k, left: DRUM_HEAD, right });
  });
  return out;
}

/**
 * Two drum notes one beam joins (rows break beams too; the drawing sees to that): eighths or
 * shorter, back to back, in one tile (user requests: every tile starts its own beam, a beat line
 * does not break it; but a tuplet's beam stays inside its beat).
 */
export function drumJoined(a: Note | undefined, b: Note | undefined): boolean {
  return (
    !!a &&
    !!b &&
    a.vt >= 1 &&
    b.vt >= 1 &&
    a.id === b.id &&
    a.k + a.len === b.k &&
    (a.beat === b.beat || (!a.tuplet && !b.tuplet))
  );
}
/** Half a drum note's head (the tilted ellipse of staff.ts). */
const DRUM_HEAD = 5.6;

/** Two staves' needs at the same pulses: the larger of each. */
function mergeOnsets(a: readonly Onset[], b: readonly Onset[]): Onset[] {
  if (!b.length) return [...a];
  const by = new Map<number, Onset>();
  for (const o of [...a, ...b]) {
    const was = by.get(o.k);
    by.set(
      o.k,
      was
        ? { k: o.k, left: Math.max(was.left, o.left), right: Math.max(was.right, o.right) }
        : { ...o },
    );
  }
  return [...by.values()].sort((x, y) => x.k - y.k);
}

/**
 * The pieces of a row as drawn: a bar with no note at all (wholly in the row) is one whole-bar
 * rest, not a rest per beat.
 */
export function wholeRests<T extends { k: number; rest: boolean; bar: number; len: number }>(
  doc: Doc,
  grid: Grid,
  pieces: readonly T[],
): T[] {
  const byBar = new Map<number, T[]>();
  for (const p of pieces) byBar.set(p.bar, [...(byBar.get(p.bar) ?? []), p]);
  const out: T[] = [];
  for (const list of byBar.values()) {
    if (list.length > 1 && list.every((p) => p.rest)) {
      const a = list[0]!.k;
      const b = list[list.length - 1]!.k + list[list.length - 1]!.len;
      out.push({ ...list[0]!, len: b - a, whole: true });
    } else out.push(...list);
  }
  void doc;
  void grid;
  return out;
}

/** Row containing time t (a time on a row boundary belongs to the next row). */
export function rowOf(g: Geo, t: number): number {
  let r = 0;
  while (r + 1 < g.R && g.rows[r + 1]!.b0 <= t + EPS) r++;
  return r;
}

/** Is time t exactly where a row (other than the first) begins? Returns that row, or -1. */
export function rowStartingAt(g: Geo, t: number): number {
  for (let r = 1; r < g.R; r++) if (Math.abs(g.rows[r]!.b0 - t) < EPS) return r;
  return -1;
}

/** Right edge x of a row. */
export const rowEndX = (g: Geo, r: number) => rowX(g.rows[r]!, g.rows[r]!.b0 + g.rows[r]!.nb);

/**
 * Top of a row's number line. A row's block reads, from the top: its lane (endings,
 * modulations), the melody's staff, the drum staff, the names line, then the beat numbers, the
 * tiles and the band (user request: the notes stand above the tiles, the drums nearest them).
 */
export const rowTop = (g: Geo, r: number) =>
  g.tops[r]! + g.lane + g.above.length * STRIP_H + g.mel[r]! + g.staff[r]! + g.names[r]!;
/** Top of the strip of layer `k` in row r (another layer than the one in focus), or null. */
export function stripY(g: Geo, r: number, k: number): number | null {
  const i = g.above.indexOf(k);
  if (i >= 0) return g.tops[r]! + g.lane + i * STRIP_H + 4;
  const j = g.below.indexOf(k);
  if (j >= 0) return rowTop(g, r) + BAND_END + j * STRIP_H + 6;
  return null;
}
/** The layer whose strip is at height y in row r, or -1. */
export function stripAt(g: Geo, r: number, y: number): number {
  for (const k of [...g.above, ...g.below]) {
    const y0 = stripY(g, r, k)!;
    if (y >= y0 - 3 && y < y0 + STRIP_TILE + 5) return k;
  }
  return -1;
}
/** Top of a row's whole block: its lane (endings, modulations), then its names line. */
export const blockTop = (g: Geo, r: number) => g.tops[r]!;
/** A row's whole height, its lane, names line and the gap under it included. */
export const rowHeight = (g: Geo, r: number) => g.tops[r + 1]! - g.tops[r]!;
/** The row at height y (from the score's top): the gap under a row is split with the next. */
export function rowAtY(g: Geo, y: number): number {
  let r = 0;
  while (r + 1 < g.R && y >= g.tops[r + 1]! - L.gapR / 2) r++;
  return r;
}
export const tileY = (g: Geo, r: number) => rowTop(g, r) + L.numH + L.gap1;
/** Top of the subdivision band under the tiles. */
export const bandY = (g: Geo, r: number) => tileY(g, r) + L.tileH + L.bandGap;

/** x position and row of a time in beats. A time on a row boundary belongs to the next row. */
export function xOf(g: Geo, t: number): { x: number; r: number } {
  const r = rowOf(g, t);
  return { x: rowX(g.rows[r]!, t), r };
}

export type Zone = 'lane' | 'tiles' | 'totals' | 'staff' | 'melody' | 'layer';

export interface Hit {
  r: number;
  /** Time in beats under the pointer (clamped to the row). */
  t: number;
  zone: Zone;
  /** Beat index under the pointer. */
  beat: number;
  /** The pointer is right of a row that is shorter than the widest one. */
  outside: boolean;
}

export function hit(g: Geo, x: number, y: number): Hit {
  const r = rowAtY(g, y);
  const row = g.rows[r]!;
  const ry = y - rowTop(g, r);
  const raw = rowT(row, x) - row.b0;
  const local = clamp(raw, 0, row.nb);
  const t = row.b0 + local;
  // the beat under the pointer, kept inside the row (rows may start or end mid-beat)
  const beat = clamp(
    Math.floor(t + EPS),
    Math.floor(row.b0 + EPS),
    Math.ceil(row.b0 + row.nb - EPS) - 1,
  );
  return {
    r,
    t,
    // below the tiles: the band (and half the gap to the next row) paints subdivision, except
    // where totals hang under the band
    zone:
      stripAt(g, r, y) >= 0
        ? 'layer'
        : g.mel[r] && y >= melY(g, r) && y < melY(g, r) + g.mel[r]!
          ? 'melody'
          : g.staff[r] && y >= staffY(g, r) && y < staffY(g, r) + g.staff[r]!
            ? 'staff'
            : ry < L.numH + L.gap1 + L.tileH + 2
              ? 'tiles'
              : g.under &&
                  ry >= BAND_END + g.below.length * STRIP_H &&
                  ry < BAND_END + g.below.length * STRIP_H + g.under
                ? 'totals'
                : 'lane',
    beat,
    outside: raw > row.nb + 0.15,
  };
}

/** Pulse boundary nearest to the pointer. */
export const slotAt = (g: Geo, x: number, y: number) => nearestPulse(g.grid, hit(g, x, y).t);

/** Item index under the pointer (tile zone), or -1. */
export function itemAt(g: Geo, items: readonly Item[], x: number, y: number): number {
  const h = hit(g, x, y);
  if (h.zone !== 'tiles' || h.outside) return -1;
  const k = floorPulse(g.grid, h.t);
  let a = 0;
  for (let i = 0; i < items.length; i++) {
    if (k >= a && k < a + items[i]!.n) return i;
    a += items[i]!.n;
  }
  return -1;
}

/** Split an item [s, s+n) into per-row segments. */
export interface Segment {
  r: number;
  t0: number;
  t1: number;
  first: boolean;
  last: boolean;
}

export function segments(g: Geo, s: number, n: number): Segment[] {
  const out: Segment[] = [];
  const { times } = g.grid;
  let a = s;
  while (a < s + n) {
    const t0 = times[a]!;
    const r = rowOf(g, t0);
    const row = g.rows[r]!;
    const rowEnd = row.k1;
    const e = Math.min(s + n, rowEnd);
    if (e <= a) break;
    out.push({ r, t0, t1: times[e]!, first: a === s, last: e === s + n });
    a = e;
  }
  return out;
}

export type BoundaryKind = 'line' | 'edgeR' | 'edgeL';

export interface Boundary {
  /** Pulse index of the boundary. */
  slot: number;
  kind: BoundaryKind;
  /** line: left item index; edgeR: item left of the space; edgeL: item right of the space. */
  i: number;
  key: string;
}

/** Draggable boundaries: lines between groups, and edges facing the open space. */
export function boundaries(items: readonly Item[]): Boundary[] {
  const out: Boundary[] = [];
  const vis = items.map((x, i) => ({ x, i })).filter((o) => !(isSpace(o.x) && o.x.n === 0));
  let a = 0;
  const starts: number[] = [];
  for (const x of items) {
    starts.push(a);
    a += x.n;
  }
  for (let k = 0; k < vis.length - 1; k++) {
    const A = vis[k]!;
    const B = vis[k + 1]!;
    const slot = starts[B.i]!;
    if (!isSpace(A.x) && !isSpace(B.x)) out.push({ slot, kind: 'line', i: A.i, key: `l${A.x.id}` });
    else if (isSpace(B.x)) out.push({ slot, kind: 'edgeR', i: A.i, key: `r${A.x.id}` });
    else out.push({ slot, kind: 'edgeL', i: B.i, key: `L${B.x.id}` });
  }
  return out;
}

/** Boundary under the pointer. The grab radius scales with the pulse width there. */
export function hitBoundary(
  g: Geo,
  items: readonly Item[],
  x: number,
  y: number,
  touch = false,
): Boundary | null {
  const h = hit(g, x, y);
  if (h.zone !== 'tiles') return null;
  const d = g.grid.pre[h.beat + 1]! - g.grid.pre[h.beat]!;
  const pw = (g.rows[h.r]!.pw ?? g.rows[h.r]!.bw) / d;
  let best: Boundary | null = null;
  // fingers get a wider grab, but never more than ~half a pulse so narrow tiles stay tappable
  let bd = touch ? Math.max(7, Math.min(15, pw * 0.42)) : Math.max(6, Math.min(11, pw * 0.32));
  for (const b of boundaries(items)) {
    if (b.slot <= 0 || b.slot >= g.grid.TS) continue;
    const t = g.grid.times[b.slot]!;
    let p = xOf(g, t);
    // a boundary exactly at a row end also shows at the right edge of the row above
    if (rowStartingAt(g, t) === h.r + 1) p = { x: rowEndX(g, h.r), r: h.r };
    if (p.r !== h.r) continue;
    const dist = Math.abs(x - p.x);
    if (dist < bd) {
      bd = dist;
      best = b;
    }
  }
  return best;
}

/**
 * A tap that should put the caret at an edge: in a row's left gutter (its start) or right of its
 * end (the gutter, or the empty part of a row that ends early), and at the very start / end of
 * the piece also a little into the first / last tile (at most half a pulse, so narrow tiles stay
 * tappable). Returns the pulse, or null.
 */
export function edgeSlot(g: Geo, x: number, y: number, touch = false): number | null {
  const h = hit(g, x, y);
  if (h.zone !== 'tiles') return null;
  const row = g.rows[h.r]!;
  const reach = touch ? 14 : 8;
  const pulseW = (beat: number) => (row.pw ?? row.bw) / (g.grid.pre[beat + 1]! - g.grid.pre[beat]!);
  // the gutters left and right of every row belong to the caret: the row's start and end
  if (x < L.margin) return row.k0;
  const endX = rowEndX(g, h.r);
  if (x > endX) return row.k1;
  // at the very start and end of the piece the zone also reaches a little into the tile
  if (h.r === 0 && x <= L.margin + Math.min(reach, pulseW(0) * 0.5)) return 0;
  const lastBeat = Math.ceil(row.b0 + row.nb - EPS) - 1;
  if (h.r === g.R - 1 && x >= endX - Math.min(reach, pulseW(lastBeat) * 0.5)) return row.k1;
  return null;
}

/** Screen edges of item i: where its start sits and where its end sits (end of a row if it ends there). */
export function itemEdges(
  g: Geo,
  items: readonly Item[],
  i: number,
): { start: { x: number; r: number }; end: { x: number; r: number }; s: number; e: number } {
  let s0 = 0;
  for (let j = 0; j < i; j++) s0 += items[j]!.n;
  const e0 = s0 + items[i]!.n;
  const t0 = g.grid.times[s0]!;
  const t1 = g.grid.times[e0]!;
  const startsRow = rowStartingAt(g, t1);
  const end =
    startsRow > 0
      ? { x: rowEndX(g, startsRow - 1), r: startsRow - 1 }
      : xOf(g, Math.min(t1, g.grid.NB - 1e-6));
  if (t1 >= g.grid.NB) end.x = rowEndX(g, g.R - 1);
  return { start: xOf(g, t0), end, s: s0, e: e0 };
}

/**
 * Trim grip of a selected item under the pointer: its start or end edge. The grip reaches a bit
 * inside the tile and a bit outside it.
 */
export function hitTrimGrip(
  g: Geo,
  items: readonly Item[],
  i: number,
  x: number,
  y: number,
  touch = false,
): 'start' | 'end' | null {
  const h = hit(g, x, y);
  if (h.zone !== 'tiles') return null;
  const ed = itemEdges(g, items, i);
  const width = ed.start.r === ed.end.r ? ed.end.x - ed.start.x : Infinity;
  const inside = Math.min(touch ? 16 : 12, width * 0.3);
  const outside = touch ? 12 : 8;
  if (ed.end.r === h.r && x >= ed.end.x - inside && x <= ed.end.x + outside) return 'end';
  if (ed.start.r === h.r && x >= ed.start.x - outside && x <= ed.start.x + inside) return 'start';
  return null;
}

/** Top of the totals under a row's band (level 0); level n is TOTAL_H × n lower. */
export const totalsY = (g: Geo, r: number) =>
  rowTop(g, r) + BAND_END + g.below.length * STRIP_H + 2;
/** Top of a row's melody staff (under its lane and the strips of earlier layers). */
export function melY(g: Geo, r: number): number {
  return g.tops[r]! + g.lane + g.above.length * STRIP_H;
}
/** Top of a row's drum staff (under the melody's, right above the names line and the tiles). */
export function staffY(g: Geo, r: number): number {
  return melY(g, r) + g.mel[r]!;
}
/** Bottom of a row's lane (endings, modulations), the top of whatever is under it. */
export const laneBottom = (g: Geo, r: number) => g.tops[r]! + g.lane;

/** The total whose bracket is under the pointer (index into meter.totals), or -1. */
export function totalAt(g: Geo, doc: Doc, x: number, y: number): number {
  const h = hit(g, x, y);
  if (h.zone !== 'totals') return -1;
  const lv = Math.floor((y - totalsY(g, h.r)) / TOTAL_H);
  const totals = doc.meter.totals ?? [];
  return totals.findIndex(
    (v, i) => g.totalLevels[i] === lv && h.t >= v.a - 0.05 && h.t <= v.b + 0.05,
  );
}

/** How far under the band the knob of a caret or range handle hangs (its centre), and its radius. */
export const KNOB_DROP = 8;
export const KNOB_R = 5.5;

/**
 * Where the handle of pulse k stands: its x, its row and the centre of its knob (under the band).
 * The end of a range that falls on a row boundary belongs to the row above (`attachLeft`).
 */
export function handlePos(
  g: Geo,
  k: number,
  attachLeft: boolean,
): { x: number; y: number; r: number } {
  const t = g.grid.times[clamp(k, 0, g.grid.TS)]!;
  const startsRow = rowStartingAt(g, t);
  const p =
    attachLeft && startsRow > 0
      ? { x: rowEndX(g, startsRow - 1), r: startsRow - 1 }
      : t >= g.grid.NB
        ? { x: rowEndX(g, g.R - 1), r: g.R - 1 }
        : xOf(g, t);
  return { ...p, y: bandY(g, p.r) + L.bandH + KNOB_DROP };
}

export type HandleHit = 'a' | 'b' | 'caret';

/**
 * The handle under the pointer: an end of the selected range, or the caret's knob. The grab zone
 * is the knob and the stem down to it from the tiles' lower edge, generous for a finger.
 */
export function hitHandle(
  g: Geo,
  range: { a: number; b: number } | null,
  caret: number | null,
  x: number,
  y: number,
  touch = false,
): HandleHit | null {
  const rx = touch ? 22 : 9;
  const down = touch ? 20 : 9;
  const dist = (k: number, attachLeft: boolean) => {
    const p = handlePos(g, k, attachLeft);
    const top = bandY(g, p.r) - (touch ? 6 : 0);
    if (y < top || y > p.y + down) return Infinity;
    const d = Math.abs(x - p.x);
    return d <= rx ? d : Infinity;
  };
  if (range) {
    const da = dist(range.a, false);
    const db = dist(range.b, true);
    if (da === Infinity && db === Infinity) return null;
    // two knobs close together: the pointer's side decides
    if (da !== Infinity && db !== Infinity) {
      const pa = handlePos(g, range.a, false);
      const pb = handlePos(g, range.b, true);
      if (pa.r === pb.r) return x < (pa.x + pb.x) / 2 ? 'a' : 'b';
    }
    return da <= db ? 'a' : 'b';
  }
  // a caret on a row break is shown (and can be taken) at the end of one row and the start of
  // the next
  if (
    caret !== null &&
    (dist(caret, caret >= g.grid.TS) !== Infinity || dist(caret, true) !== Infinity)
  )
    return 'caret';
  return null;
}
