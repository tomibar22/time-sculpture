/**
 * The notation layer (user request, docs/ideas.md): under the band, a two-line staff in Western
 * rhythm notation says how each sounding group is played inside and on which drum.
 *
 * - **Strokes**: a group is played as strokes adding up to its size (`doc.strokes`, signed:
 *   positive = the high drum, negative = the low one; none = one high stroke). A 9 stays one tile
 *   of 9 for Fill, Land, Vary and the Outline; its strokes are a reading of how it is played.
 * - **Without a melody, only eighths, quarters and halves, dotted or not**: a pulse is always an
 *   eighth, whatever the ratio, so there are no tuplets and nothing shorter; how fast an eighth
 *   goes is the grid's business. A stroke longer than a dotted half is tied (9 = dotted half +
 *   dotted quarter).
 * - **With a melody, real values** (user's choice: the two staves then read alike): a beat is a
 *   quarter, a pulse a sixteenth at 4:1, a triplet eighth at 3:1, as the melody's staff and
 *   MusicXML write it (`writtenValues`); tied over beat lines a stroke crosses part-way and over
 *   bar lines (`realValues`).
 * - **One note per stroke** by default; inside a `tied` stretch a stroke is cut at the beat lines
 *   (and tied), as engraving would.
 * - **Where it shows**: `staves` stretches (a tile, a selection, a row, the whole piece), or
 *   everywhere / nowhere by the device's view mode. Notes are drawn on their pulse's tick.
 */
import { buildGrid, EPS } from './grid';
import { spanAt } from './form';
import { barMap } from './sections';
import { writtenValues } from './pitched';
import type { Doc, ItemId, Item } from './types';

/** How the notes are shown: where set (`staves`), under every row, or not at all. */
export type NotesMode = 'set' | 'all' | 'off';

/** Guides in the staff: a line at every pulse, at beats only, or none. */
export type StaffGuides = 'pulses' | 'beats' | 'none';

/** Note values, in eighths (= pulses): dotted half, half, dotted quarter, quarter, eighth. */
export const NOTE_VALUES = [6, 4, 3, 2, 1] as const;
export const isDotted = (v: number) => v === 3 || v === 6;

const sumAbs = (s: readonly number[]) => s.reduce((a, v) => a + Math.abs(v), 0);

/** A stroke is whole pulses, or halves (user request: an eighth split into two sixteenths). */
export const isStrokeSize = (v: number) => v !== 0 && Number.isInteger(v * 2);

const validFor = (s: readonly number[] | undefined, n: number): s is readonly number[] =>
  !!s && s.length > 0 && s.every(isStrokeSize) && sumAbs(s) === n;

/** Has this stroke list a half pulse in it? */
export const hasHalves = (s: readonly number[]) => s.some((v) => !Number.isInteger(v));

/** The time (beats) of a pulse position that may fall in the middle of a pulse. */
export function pulseTime(times: readonly number[], p: number): number {
  const k = Math.floor(p + 1e-9);
  const f = p - k;
  if (f < 1e-9 || k + 1 >= times.length) return times[Math.min(k, times.length - 1)]!;
  return times[k]! + f * (times[k + 1]! - times[k]!);
}

/** One high stroke the length of the group: the default, never stored. */
export const isPlainStrokes = (s: readonly number[]) => s.length === 1 && s[0]! > 0;

const itemById = (doc: Doc, id: ItemId): Item | undefined => doc.items.find((x) => x.id === id);

/** How a group is played: its strokes (signed sizes), or one high stroke when none are set. */
export function strokesOf(doc: Doc, id: ItemId): number[] {
  const x = itemById(doc, id);
  if (!x || x.kind !== 'sound') return [];
  const s = doc.strokes?.[id];
  return validFor(s, x.n) ? [...s] : [x.n];
}

/** Has this group strokes of its own (more than one, or a low one)? */
export const hasStrokes = (doc: Doc, id: ItemId) => !isPlainStrokes(strokesOf(doc, id));

/** The document with these strokes for one group (refused when they do not add up). */
export function setStrokes(doc: Doc, id: ItemId, s: readonly number[]): Doc {
  const x = itemById(doc, id);
  if (!x || x.kind !== 'sound' || !validFor(s, x.n)) return doc;
  const cur = strokesOf(doc, id);
  if (cur.length === s.length && cur.every((v, i) => v === s[i])) return doc;
  const strokes: Record<ItemId, readonly number[]> = { ...(doc.strokes ?? {}) };
  if (isPlainStrokes(s)) delete strokes[id];
  else strokes[id] = [...s];
  return { ...doc, strokes };
}

/** Stroke j of a group to the other drum. */
export function flipStroke(doc: Doc, id: ItemId, j: number): Doc {
  const s = strokesOf(doc, id);
  if (j < 0 || j >= s.length) return doc;
  s[j] = -s[j]!;
  return setStrokes(doc, id, s);
}

/** Every stroke of these groups on one drum (low = true), or each flipped when `low` is null. */
export function setDrum(doc: Doc, ids: readonly ItemId[], low: boolean | null): Doc {
  let d = doc;
  for (const id of ids) {
    const s = strokesOf(d, id).map((v) => (low === null ? -v : low ? -Math.abs(v) : Math.abs(v)));
    d = setStrokes(d, id, s);
  }
  return d;
}

/** Are all strokes of these groups on the low drum? */
export const allLow = (doc: Doc, ids: readonly ItemId[]) =>
  ids.length > 0 && ids.every((id) => strokesOf(doc, id).every((v) => v < 0));

/** New sizes for a group's strokes, keeping each stroke's drum by its place (new ones high). */
export function resized(s: readonly number[], sizes: readonly number[]): number[] {
  return sizes.map((n, i) => (s[i] !== undefined && s[i]! < 0 ? -n : n));
}

/**
 * Strokes fitted to a group that got longer or shorter. A small change goes to the end (the last
 * stroke grows, or the last ones shrink and drop out), like trimming the end of a phrase; a big
 * one (a change of subdivision) scales every stroke and keeps its drum.
 */
export function fitStrokes(s: readonly number[], n: number): number[] {
  const old = sumAbs(s);
  if (n < 1 || !s.length) return [];
  if (old === n) return [...s];
  const out = [...s];
  const ratio = n / old;
  if (out.length > 1 && (ratio >= 1.5 || ratio <= 2 / 3)) {
    // scale the boundaries, every stroke keeping at least a pulse
    // (in halves when the strokes had halves)
    const q = hasHalves(out) ? 2 : 1;
    const unit = 1 / q;
    const bounds: number[] = [];
    let acc = 0;
    for (const v of out) bounds.push(Math.round(((acc += Math.abs(v)) * n * q) / old) / q);
    const res: number[] = [];
    let prev = 0;
    out.forEach((v, i) => {
      const end = i === out.length - 1 ? n : Math.min(bounds[i]!, n - (out.length - 1 - i) * unit);
      const len = Math.max(unit, end - prev);
      if (prev + len <= n && len >= unit) res.push(v < 0 ? -len : len);
      prev += len;
    });
    const total = sumAbs(res);
    if (total === n && res.length) return res;
    return fitEnd(out, n);
  }
  return fitEnd(out, n);
}

function fitEnd(s: number[], n: number): number[] {
  const out = [...s];
  let d = n - sumAbs(out);
  if (d > 0) {
    const v = out[out.length - 1]!;
    out[out.length - 1] = v < 0 ? v - d : v + d;
    return out;
  }
  while (d < 0 && out.length) {
    const v = out[out.length - 1]!;
    const a = Math.abs(v);
    if (a + d >= 0.5) {
      out[out.length - 1] = v < 0 ? -(a + d) : a + d;
      d = 0;
    } else {
      out.pop();
      d += a;
    }
  }
  return out;
}

/** The strokes over pulses [from, to) of a group (a stroke cut in two keeps its drum on both). */
export function cutStrokes(s: readonly number[], from: number, to: number): number[] {
  const out: number[] = [];
  let a = 0;
  for (const v of s) {
    const b = a + Math.abs(v);
    const lo = Math.max(a, from);
    const hi = Math.min(b, to);
    if (hi > lo) out.push(v < 0 ? -(hi - lo) : hi - lo);
    a = b;
  }
  return out;
}

/**
 * The document after an edit keeps how its groups are played (ops build documents without it,
 * so it comes from the one before; a document with its own `strokes` keeps those). Each group's
 * strokes follow it: fitted when it got longer or shorter, shared out when it was split (the head
 * keeps the first pulses, the new tail the rest), joined when groups were merged into it.
 */
export function carryStrokes(prev: Doc, next: Doc): Doc {
  const src = next.strokes ?? prev.strokes;
  if (!src || !Object.keys(src).length) return next;
  const before = new Map<ItemId, { n: number; i: number; sound: boolean }>();
  prev.items.forEach((x, i) => before.set(x.id, { n: x.n, i, sound: x.kind === 'sound' }));
  const now = new Set(next.items.map((x) => x.id));
  const own = (id: ItemId, n: number) => (validFor(src[id], n) ? src[id]! : null);
  const out: Record<ItemId, readonly number[]> = {};
  const put = (id: ItemId, s: readonly number[]) => {
    if (s.length && !isPlainStrokes(s)) out[id] = s;
  };
  next.items.forEach((x, i) => {
    if (x.kind !== 'sound') return;
    const old = before.get(x.id);
    if (!old) {
      // new: written with its strokes (a copy, a paste), or a split's tail (its head shares out)
      const given = next.strokes?.[x.id];
      if (!out[x.id] && validFor(given, x.n)) put(x.id, given);
      return;
    }
    if (!old.sound) return;
    // strokes set for the new size (by the op itself) are taken as they are
    const mine = validFor(src[x.id], x.n) ? src[x.id]! : null;
    if (x.n === old.n) {
      if (mine) put(x.id, mine);
      return;
    }
    if (mine && next.strokes) return put(x.id, mine);
    const base = own(x.id, old.n);
    if (x.n < old.n) {
      const tail = next.items[i + 1];
      if (base && tail && tail.kind === 'sound' && !before.has(tail.id) && x.n + tail.n === old.n) {
        put(x.id, cutStrokes(base, 0, x.n));
        put(tail.id, cutStrokes(base, x.n, old.n));
        return;
      }
      if (base) put(x.id, fitStrokes(base, x.n));
      return;
    }
    // longer: were the groups after it merged into it?
    const parts: number[][] = [base ? [...base] : [old.n]];
    let acc = old.n;
    let any = !!base;
    for (let j = old.i + 1; acc < x.n && j < prev.items.length; j++) {
      const y = prev.items[j]!;
      if (now.has(y.id) || y.kind !== 'sound') break;
      const s = own(y.id, y.n);
      any ||= !!s;
      parts.push(s ? [...s] : [y.n]);
      acc += y.n;
    }
    if (acc === x.n && parts.length > 1 && any) return put(x.id, parts.flat());
    if (base) put(x.id, fitStrokes(base, x.n));
  });
  const prevOut = next.strokes;
  if (
    prevOut &&
    Object.keys(prevOut).length === Object.keys(out).length &&
    Object.entries(out).every(([k, v]) => {
      const w = prevOut[k];
      return !!w && w.length === v.length && w.every((a, i) => a === v[i]);
    })
  )
    return next;
  return { ...next, strokes: out };
}

/* ------------------------------------------------------------------ words and presets */

/** "3 3L 3L": sizes, the low ones marked. */
export const formatStrokes = (s: readonly number[]) =>
  s.map((v) => (v < 0 ? `${halfText(-v)}L` : halfText(v))).join(' ');

/** A size in pulses, halves as "½" ("1½"). */
export const halfText = (v: number) =>
  Number.isInteger(v) ? String(v) : `${Math.floor(v) || ''}½`;

/**
 * Read strokes typed as "3 3 3", "3+3+3", "4 5L", "3h 3l 3l" or "3 -3 -3" (L or minus = low).
 * Null when it cannot be read or does not add up to `n` (when given).
 */
export function parseStrokes(text: string, n?: number): number[] | null {
  const parts = text
    .trim()
    .split(/[\s,+|·]+/)
    .filter(Boolean);
  if (!parts.length) return null;
  const out: number[] = [];
  for (const p of parts) {
    const m = /^(-)?(\d{0,3})(½|\.5)?([hHlL])?$/.exec(p);
    if (!m || (!m[2] && !m[3])) return null;
    const v = Number(m[2] || 0) + (m[3] ? 0.5 : 0);
    if (!v) return null;
    out.push(m[1] || /[lL]/.test(m[4] ?? '') ? -v : v);
  }
  if (n !== undefined && sumAbs(out) !== n) return null;
  return out;
}

/**
 * Ways to play a group of n pulses, for the chips of the notes dialog (sizes only, ≤ 14): as one
 * stroke, in equal parts, in two (the most even first), three in a row that grows or shrinks, and
 * pickups into a long one. Musically ordered, so the best come first.
 */
export function strokePresets(n: number): number[][] {
  const out: number[][] = [[n]];
  const key = new Set([String(n)]);
  const add = (s: number[]) => {
    if (s.some((v) => v < 1) || s.reduce((a, v) => a + v, 0) !== n) return;
    const k = s.join(' ');
    if (!key.has(k)) {
      key.add(k);
      out.push(s);
    }
  };
  for (const d of [2, 3, 4]) if (n % d === 0 && n / d >= 1 && n > d - 1) add(Array(d).fill(n / d));
  if (n % 2 === 0 && n >= 8) add(Array(n / 2).fill(2));
  if (n <= 8 && n >= 2) add(Array(n).fill(1));
  const pairs: number[][] = [];
  for (let a = 1; a < n; a++) pairs.push([a, n - a]);
  pairs.sort((p, q) => Math.abs(p[0]! - p[1]!) - Math.abs(q[0]! - q[1]!) || q[0]! - p[0]!);
  for (const p of pairs.slice(0, 4)) add(p);
  for (const d of [1, -1]) {
    // three growing or shrinking by one: a, a+1, a+2 (or turned)
    const a = (n - 3) / 3;
    if (Number.isInteger(a) && a >= 1) add(d > 0 ? [a, a + 1, a + 2] : [a + 2, a + 1, a]);
  }
  if (n >= 4) add([1, 1, n - 2]);
  if (n >= 5) add([2, 2, n - 4]);
  if (n >= 5) add([n - 2, 1, 1]);
  return out.slice(0, 14);
}

/* ------------------------------------------------------------------ the notes */

/** Note values for a stroke of `len` pulses: the fewest, the most even (8 = 4 4, not 6 2). */
export function valuesFor(len: number): number[] {
  if (len <= 0) return [];
  const best: (number[] | null)[] = [[]];
  for (let m = 1; m <= len; m++) {
    let pick: number[] | null = null;
    for (const v of NOTE_VALUES) {
      if (v > m) continue;
      const rest = best[m - v];
      if (!rest) continue;
      const cand = [v, ...rest].sort((a, b) => b - a);
      if (
        !pick ||
        cand.length < pick.length ||
        (cand.length === pick.length &&
          cand[0]! - cand[cand.length - 1]! < pick[0]! - pick[pick.length - 1]!)
      )
        pick = cand;
    }
    best.push(pick);
  }
  return best[len] ?? [len];
}

export interface Note {
  /** Pulse where it begins, and its length in pulses. */
  k: number;
  len: number;
  /**
   * Its written value: −2 whole, −1 half, 0 quarter, 1 eighth, 2 sixteenth, 3 thirty-second
   * (proportional: a pulse is an eighth; real: as `StaffNote.vt`).
   */
  vt: number;
  dotted: boolean;
  /** Inside a tuplet beat (real values only): its number (3, 5, 6, 7); else 0. */
  tuplet: number;
  low: boolean;
  /** The group and the stroke (index in its strokes) it belongs to. */
  id: ItemId;
  stroke: number;
  /** The first note of its stroke (where the stroke is struck); the others are tied to it. */
  head: boolean;
  /** Tied on to the next note (the same stroke goes on). */
  tie: boolean;
  /** Beat it begins in (beams never cross a beat line). */
  beat: number;
  /** First note of an accented group. */
  accent: boolean;
}

/** Is the time t (beats) shown with notes in this mode? */
export const notesShownAt = (doc: Doc, mode: NotesMode, t: number) =>
  mode === 'all' ? true : mode === 'off' ? false : spanAt(doc.meter, 'staves', t);

/** Does the stretch [a, b) (beats) hold any shown notes' room (a staff)? */
export function staffOver(doc: Doc, mode: NotesMode, a: number, b: number): boolean {
  if (mode === 'all') return true;
  if (mode === 'off') return false;
  return (doc.meter.staves ?? []).some((s) => s.a < b - EPS && s.b > a + EPS);
}

/** Proportional values (a pulse = an eighth) as written values. */
const PLAIN_VT: Record<number, number> = { 1: 1, 2: 0, 3: 0, 4: -1, 6: -1 };

/**
 * Do the drum notes take real values? When chosen (the switch `ui.notesReal`, user request), or
 * when the piece has a melody and its staff is not hidden (then both staves count alike);
 * otherwise a pulse stays an eighth.
 */
export const realValues = (doc: Doc, melody: NotesMode, chosen = false) =>
  chosen || (melody !== 'off' && (doc.meter.melody?.length ?? 0) > 0);

/**
 * The notes to draw (or export): every stroke whose onset is shown, as note values on its pulse.
 * Proportional (`real` false): a stroke longer than a dotted half is tied; inside a `tied`
 * stretch it is cut at beat lines too, in a `barTied` one at bar lines. Real: written values,
 * tied over beat lines crossed part-way and always over bar lines (at every beat line in a
 * `tied` stretch).
 */
export function notesOf(doc: Doc, mode: NotesMode, real = false): Note[] {
  if (mode === 'off') return [];
  const written = real ? writtenValues(doc.meter) : null;
  const g = buildGrid(doc.meter);
  const beatOf = (p: number) => {
    const k = Math.floor(p + 1e-9);
    let lo = 0;
    let hi = g.NB - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (g.pre[mid]! <= k) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  /** Values for [x0, x1) (pulse positions, halves allowed). */
  const valuesOf = (x0: number, x1: number): Val[] => {
    if (!written) return plainValues(x1 - x0);
    // real: a half pulse is a value shorter than the pulse's own; whole pulses as written
    const half = (k: number): Val => {
      const v = written(k, k + 1, false)[0]!;
      return { len: 0.5, vt: v.vt + 1, dotted: false, tuplet: v.tuplet };
    };
    const out: Val[] = [];
    const c0 = Math.ceil(x0 - 1e-9);
    const f1 = Math.floor(x1 + 1e-9);
    if (c0 > x0 + 1e-9) out.push(half(Math.floor(x0)));
    if (f1 > c0) out.push(...written(c0, f1, true));
    if (x1 > f1 + 1e-9 && f1 >= c0) out.push(half(f1));
    return out;
  };
  const out: Note[] = [];
  let s = 0;
  for (const x of doc.items) {
    const at = s;
    s += x.n;
    if (x.kind !== 'sound') continue;
    const strokes = strokesOf(doc, x.id);
    let a = at;
    strokes.forEach((v, j) => {
      const len = Math.abs(v);
      const k0 = a;
      a += len;
      if (!notesShownAt(doc, mode, pulseTime(g.times, k0))) return;
      const cuts = [k0];
      const t0 = pulseTime(g.times, k0);
      if (spanAt(doc.meter, 'tied', t0))
        for (let b = beatOf(k0) + 1; b < g.NB && g.pre[b]! < k0 + len; b++) cuts.push(g.pre[b]!);
      else if (real || spanAt(doc.meter, 'barTied', t0))
        for (const b of barMap(doc.meter).barStarts)
          if (g.pre[b]! > k0 && g.pre[b]! < k0 + len) cuts.push(g.pre[b]!);
      cuts.push(k0 + len);
      const notes: Note[] = [];
      for (let c = 0; c + 1 < cuts.length; c++) {
        let k = cuts[c]!;
        for (const val of valuesOf(cuts[c]!, cuts[c + 1]!)) {
          notes.push({
            k,
            len: val.len,
            vt: val.vt,
            dotted: val.dotted,
            tuplet: val.tuplet,
            low: v < 0,
            id: x.id,
            stroke: j,
            head: k === k0,
            tie: false,
            beat: beatOf(k),
            accent: k === k0 && j === 0 && !!doc.accents?.[x.id],
          });
          k += val.len;
        }
      }
      notes.forEach((n, i) => (n.tie = i < notes.length - 1));
      out.push(...notes);
    });
  }
  return out;
}

interface Val {
  len: number;
  vt: number;
  dotted: boolean;
  tuplet: number;
}

/**
 * Proportional values (a pulse = an eighth) for a stroke of `len` pulses: whole pulses as
 * `valuesFor`; a length with a half in it counts in sixteenths (½ = a sixteenth, 1½ = a dotted
 * eighth), the fewest and most even values.
 */
function plainValues(len: number): Val[] {
  if (Number.isInteger(len))
    return valuesFor(len).map((v) => ({
      len: v,
      vt: PLAIN_VT[v] ?? 0,
      dotted: isDotted(v),
      tuplet: 0,
    }));
  const units = Math.round(len * 2); // in sixteenths
  const best: (number[] | null)[] = [[]];
  for (let m = 1; m <= units; m++) {
    let pick: number[] | null = null;
    for (const v of HALF_VALUES) {
      if (v > m) continue;
      const rest = best[m - v];
      if (!rest) continue;
      const cand = [v, ...rest].sort((p, q) => q - p);
      if (
        !pick ||
        cand.length < pick.length ||
        (cand.length === pick.length &&
          cand[0]! - cand[cand.length - 1]! < pick[0]! - pick[pick.length - 1]!)
      )
        pick = cand;
    }
    best.push(pick);
  }
  return (best[units] ?? [units]).map((u) => ({
    len: u / 2,
    vt: HALF_VT[u] ?? 2,
    dotted: u === 3 || u === 6 || u === 12,
    tuplet: 0,
  }));
}
/** In sixteenths: dotted half, half, dotted quarter, quarter, dotted eighth, eighth, sixteenth. */
const HALF_VALUES = [12, 8, 6, 4, 3, 2, 1] as const;
const HALF_VT: Record<number, number> = { 12: -1, 8: -1, 6: 0, 4: 0, 3: 1, 2: 1, 1: 2 };

/** The groups' strokes copied onto new ids (Duplicate): `pairs` = [from, to]. */
export function copyStrokes(doc: Doc, pairs: readonly (readonly [ItemId, ItemId])[]): Doc {
  const add: Record<ItemId, readonly number[]> = {};
  for (const [from, to] of pairs) {
    const s = doc.strokes?.[from];
    if (s) add[to] = s;
  }
  return Object.keys(add).length ? { ...doc, strokes: { ...(doc.strokes ?? {}), ...add } } : doc;
}

/** A stroke that begins in a pulse (playback). */
export interface StrokeStart {
  /** Its length in pulses (halves allowed). */
  n: number;
  low: boolean;
  id: ItemId;
  /** The group's first stroke (its accent, if it has one, goes here). */
  first: boolean;
  /** Where in the pulse it begins: 0, or ½ (a half-pulse stroke). */
  off: number;
}

const startsCache = new WeakMap<Doc, { mode: NotesMode; map: Map<number, StrokeStart[]> }>();

/**
 * Where strokes begin inside groups whose notes are shown (pulse → its strokes, one or two): what
 * the player plays there. Groups whose notes are not shown play as one stroke, as always (what is
 * heard is what is seen). Cached per document and mode.
 */
export function strokeStarts(doc: Doc, mode: NotesMode): Map<number, StrokeStart[]> {
  const hit = startsCache.get(doc);
  if (hit && hit.mode === mode) return hit.map;
  const map = new Map<number, StrokeStart[]>();
  if (mode !== 'off' && (doc.strokes || mode === 'all' || doc.meter.staves)) {
    const g = buildGrid(doc.meter);
    let at = 0;
    for (const x of doc.items) {
      const s0 = at;
      at += x.n;
      if (x.kind !== 'sound' || !doc.strokes?.[x.id]) continue;
      let p = s0;
      strokesOf(doc, x.id).forEach((v, j) => {
        if (notesShownAt(doc, mode, pulseTime(g.times, p))) {
          const k = Math.floor(p + 1e-9);
          const list = map.get(k) ?? [];
          list.push({ n: Math.abs(v), low: v < 0, id: x.id, first: j === 0, off: p - k });
          map.set(k, list);
        }
        p += Math.abs(v);
      });
    }
  }
  startsCache.set(doc, { mode, map });
  return map;
}

/** Does this group cross a bar line (so tying at bar lines changes how it is written)? */
export function crossesBarLine(doc: Doc, id: ItemId): boolean {
  const g = buildGrid(doc.meter);
  let k = 0;
  for (const x of doc.items) {
    if (x.id === id) {
      const a = k;
      const b = k + x.n;
      return barMap(doc.meter).barStarts.some((s) => g.pre[s]! > a && g.pre[s]! < b);
    }
    k += x.n;
  }
  return false;
}
