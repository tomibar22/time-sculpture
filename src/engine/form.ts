/**
 * Form: repeat signs and endings ("voltas"), as in Western notation.
 *
 *   |: A [1. B :| [2. C ] D        is heard as   A B A C D
 *
 * - A start sign `|:` and an end sign `:|` (with how many times, default 2) are times in beats on
 *   pulses. An end without a start before it repeats from the previous end sign, or from the top.
 *   If several starts lie between two ends, the last one counts.
 * - An ending covers [a, b) and lists the passes it is played on. Inside a repeat, it is skipped
 *   on the other passes; after an end sign (a second ending) it is reached on the last pass only,
 *   so it is simply played.
 *
 * Everything here is pure; `playOrder` is what the player follows.
 */
import { buildGrid, EPS, nearestPulse } from './grid';
import { fail, report } from './report';
import { barMap } from './sections';
import { isPitchName } from './pitch';
import type {
  ClefChange,
  Doc,
  KeyChange,
  MelodyNote,
  Meter,
  OpResult,
  RepeatEnd,
  Total,
  Volta,
} from './types';

export const MIN_REPEAT = 2;
export const MAX_REPEAT = 12;
/** Highest pass number an ending may name. */
export const MAX_PASS = MAX_REPEAT;

export interface Form {
  repeatStarts: readonly number[];
  repeatEnds: readonly RepeatEnd[];
  voltas: readonly Volta[];
  /** Section ends (double bar lines), placed like end signs. */
  doubleBars: readonly number[];
  /** Arrivals on a 1 inside the piece: points, placed like start signs (never at 0 or the end). */
  arrivals?: readonly number[];
  /** Totals ride along with the form: they are spans of time that snap and move the same way. */
  totals: readonly Total[];
  /** Muted stretches: spans like totals, but merged into disjoint ones. */
  mutes?: readonly Total[];
  /** Where notes are shown, and where long strokes tie at beat lines (merged like mutes). */
  staves?: readonly Total[];
  tied?: readonly Total[];
  barTied?: readonly Total[];
  /** Key signatures and clefs of the pitched layer: points in time, like start-repeat signs. */
  keys?: readonly KeyChange[];
  clefs?: readonly ClefChange[];
  /** The melody's notes, and where its staff is shown: spans like the others. */
  melody?: readonly MelodyNote[];
  melodyStaves?: readonly Total[];
}

export const formOf = (m: Meter): Form => ({
  repeatStarts: m.repeatStarts ?? [],
  repeatEnds: m.repeatEnds ?? [],
  voltas: m.voltas ?? [],
  doubleBars: m.doubleBars ?? [],
  arrivals: m.arrivals ?? [],
  totals: m.totals ?? [],
  mutes: m.mutes ?? [],
  staves: m.staves ?? [],
  tied: m.tied ?? [],
  barTied: m.barTied ?? [],
  keys: m.keys ?? [],
  clefs: m.clefs ?? [],
  melody: m.melody ?? [],
  melodyStaves: m.melodyStaves ?? [],
});

export const hasForm = (m: Meter) =>
  !!(m.repeatStarts?.length || m.repeatEnds?.length || m.voltas?.length);

/* ------------------------------------------------------------------ muted stretches */

/** Is all of [a, b) (beats) muted? */
export function isMuted(meter: Meter, a: number, b: number): boolean {
  return (meter.mutes ?? []).some((m) => m.a <= a + EPS && m.b >= b - EPS);
}

/** Is the time t (beats) inside a muted stretch? */
export function mutedAt(meter: Meter, t: number): boolean {
  return (meter.mutes ?? []).some((m) => t >= m.a - EPS && t < m.b - EPS);
}

/**
 * Mute pulses [ka, kb) (nothing sounds there while playing), or, when all of it is muted
 * already, let it sound again (only that stretch: a longer muted stretch keeps the rest).
 */
export function toggleMute(doc: Doc, ka: number, kb: number): OpResult {
  return toggleSpan(doc, 'mutes', ka, kb);
}

/** Stretches of the form that are kept disjoint and merged (mutes, staves, tied). */
export type SpanKey = 'mutes' | 'staves' | 'tied' | 'barTied' | 'melodyStaves';

/** Is all of [a, b) (beats) inside one of these stretches? */
export const spanCovers = (meter: Meter, key: SpanKey, a: number, b: number) =>
  (meter[key] ?? []).some((m) => m.a <= a + EPS && m.b >= b - EPS);

/** Is the time t (beats) inside one of these stretches? */
export const spanAt = (meter: Meter, key: SpanKey, t: number) =>
  (meter[key] ?? []).some((m) => t >= m.a - EPS && t < m.b - EPS);

/**
 * Turn the stretch pulses [ka, kb) on (added and merged), or, when all of it is on already, off
 * (only that stretch: a longer one keeps the rest). `on` forces one way.
 */
export function toggleSpan(doc: Doc, key: SpanKey, ka: number, kb: number, on?: boolean): OpResult {
  const g = buildGrid(doc.meter);
  if (!Number.isInteger(ka) || !Number.isInteger(kb) || ka < 0 || kb > g.TS || kb <= ka)
    return { doc, report: fail('out-of-range') };
  const a = g.times[ka]!;
  const b = g.times[kb]!;
  const cur = doc.meter[key] ?? [];
  const covered = spanCovers(doc.meter, key, a, b);
  if (on === true && covered) return { doc, report: fail('no-change') };
  const off = on === undefined ? covered : !on;
  if (off && !cur.some((m) => m.b > a + EPS && m.a < b - EPS))
    return { doc, report: fail('no-change') };
  const spans: Total[] = off
    ? cur.flatMap((m) =>
        m.b <= a + EPS || m.a >= b - EPS
          ? [m]
          : [
              ...(m.a < a - EPS ? [{ a: m.a, b: a }] : []),
              ...(m.b > b + EPS ? [{ a: b, b: m.b }] : []),
            ],
      )
    : [...cur, { a, b }];
  return {
    doc: { ...doc, meter: withForm(doc.meter, { ...formOf(doc.meter), [key]: spans }) },
    report: report(),
  };
}

/* ------------------------------------------------------------------ totals */

/** Is there a total over exactly pulses [ka, kb)? Its index, or -1. */
export function totalIndex(doc: Doc, ka: number, kb: number): number {
  const g = buildGrid(doc.meter);
  const a = g.times[ka];
  const b = g.times[kb];
  if (a === undefined || b === undefined) return -1;
  return (doc.meter.totals ?? []).findIndex(
    (x) => Math.abs(x.a - a) < EPS && Math.abs(x.b - b) < EPS,
  );
}

/** Show the total of pulses [ka, kb) under the score, or remove the one that is there. */
export function toggleTotal(doc: Doc, ka: number, kb: number): OpResult {
  const g = buildGrid(doc.meter);
  if (!Number.isInteger(ka) || !Number.isInteger(kb) || ka < 0 || kb > g.TS || kb <= ka)
    return { doc, report: fail('out-of-range') };
  const i = totalIndex(doc, ka, kb);
  const cur = doc.meter.totals ?? [];
  const totals =
    i >= 0 ? cur.filter((_, j) => j !== i) : [...cur, { a: g.times[ka]!, b: g.times[kb]! }];
  return {
    doc: { ...doc, meter: withForm(doc.meter, { ...formOf(doc.meter), totals }) },
    report: report(),
  };
}

/**
 * Stacking levels for drawing (0 = next to the score): a total sits below every total it holds,
 * and two that overlap without one holding the other never share a level.
 */
export function totalLevels(totals: readonly Total[]): number[] {
  const order = totals
    .map((_, i) => i)
    .sort((i, j) => {
      const x = totals[i]!;
      const y = totals[j]!;
      return x.b - x.a - (y.b - y.a) || x.a - y.a;
    });
  const level: number[] = totals.map(() => 0);
  const placed: number[] = [];
  for (const i of order) {
    const t = totals[i]!;
    let lv = 0;
    for (const j of placed) {
      const u = totals[j]!;
      const inside = u.a >= t.a - EPS && u.b <= t.b + EPS;
      if (inside) lv = Math.max(lv, level[j]! + 1);
    }
    const overlaps = (lvl: number) =>
      placed.some((j) => level[j] === lvl && totals[j]!.a < t.b - EPS && totals[j]!.b > t.a + EPS);
    while (overlaps(lv)) lv++;
    level[i] = lv;
    placed.push(i);
  }
  return level;
}

const clampTimes = (n: number) =>
  Math.min(MAX_REPEAT, Math.max(MIN_REPEAT, Number.isFinite(n) ? Math.round(n) : MIN_REPEAT));

const cleanPasses = (ps: readonly number[]) =>
  [...new Set(ps.map(Math.round))]
    .filter((p) => Number.isFinite(p) && p >= 1 && p <= MAX_PASS)
    .sort((x, y) => x - y);

/**
 * A meter with this form, fitted to its grid: every time snapped to the nearest pulse (after
 * `map`, which returns NaN for a time that no longer exists), out-of-range and duplicate signs
 * dropped, endings that became empty or overlap an earlier one dropped. No fields when empty.
 */
export function withForm(
  meter: Meter,
  form: Form,
  map: (t: number) => number = (t) => t,
  mapSpan: (t: number) => number = map,
): Meter {
  const {
    repeatStarts: _s,
    repeatEnds: _e,
    voltas: _v,
    totals: _t,
    doubleBars: _d,
    arrivals: _ar,
    mutes: _m,
    staves: _st,
    tied: _ti,
    barTied: _bt,
    keys: _k,
    clefs: _c,
    melody: _me,
    melodyStaves: _ms,
    ...rest
  } = meter;
  void _me;
  void _ms;
  void _m;
  void _st;
  void _ti;
  void _bt;
  void _k;
  void _c;
  void _d;
  void _ar;
  void _s;
  void _e;
  void _v;
  void _t;
  const base: Meter = rest;
  const grid = buildGrid(base);
  // a time outside the piece (it got shorter) is gone, not moved to its end
  const snap = (t: number) =>
    Number.isFinite(t) && t > -EPS && t < grid.NB + EPS ? nearestPulse(grid, t) : -1;

  const starts: number[] = [];
  for (const k of form.repeatStarts.map((t) => snap(map(t))).sort((x, y) => x - y)) {
    if (k < 0 || k >= grid.TS) continue;
    const t = grid.times[k]!;
    if (!starts.length || t - starts[starts.length - 1]! > EPS) starts.push(t);
  }

  const ends: RepeatEnd[] = [];
  const mappedEnds = form.repeatEnds
    .map((e) => ({ k: snap(map(e.at)), times: clampTimes(e.times) }))
    .sort((x, y) => x.k - y.k);
  for (const e of mappedEnds) {
    if (e.k <= 0 || e.k > grid.TS) continue;
    const at = grid.times[e.k]!;
    if (!ends.length || at - ends[ends.length - 1]!.at > EPS) ends.push({ at, times: e.times });
  }

  const doubles: number[] = [];
  for (const k of (form.doubleBars ?? []).map((t) => snap(map(t))).sort((x, y) => x - y)) {
    if (k <= 0 || k > grid.TS) continue;
    const t = grid.times[k]!;
    if (!doubles.length || t - doubles[doubles.length - 1]! > EPS) doubles.push(t);
  }

  const arrivals: number[] = [];
  for (const k of (form.arrivals ?? []).map((t) => snap(map(t))).sort((x, y) => x - y)) {
    if (k <= 0 || k >= grid.TS) continue;
    const t = grid.times[k]!;
    if (!arrivals.length || t - arrivals[arrivals.length - 1]! > EPS) arrivals.push(t);
  }

  const voltas: Volta[] = [];
  const mappedVoltas = form.voltas
    .map((v) => ({
      ka: snap(mapSpan(v.a)),
      kb: snap(Math.min(mapSpan(v.b), grid.NB)),
      passes: cleanPasses(v.passes),
    }))
    .sort((x, y) => x.ka - y.ka);
  let lastB = -1;
  for (const v of mappedVoltas) {
    if (v.ka < 0 || v.kb > grid.TS || v.kb <= v.ka || !v.passes.length || v.ka < lastB) continue;
    voltas.push({ a: grid.times[v.ka]!, b: grid.times[v.kb]!, passes: v.passes });
    lastB = v.kb;
  }

  // totals: any number, nested or overlapping, but no empty ones and no two the same
  const totals: Total[] = [];
  const mappedTotals = (form.totals ?? [])
    .map((v) => ({ ka: snap(mapSpan(v.a)), kb: snap(Math.min(mapSpan(v.b), grid.NB)) }))
    .filter((v) => v.ka >= 0 && v.kb <= grid.TS && v.kb > v.ka)
    .sort((x, y) => x.ka - y.ka || y.kb - x.kb);
  for (const v of mappedTotals) {
    const a = grid.times[v.ka]!;
    const b = grid.times[v.kb]!;
    if (!totals.some((x) => Math.abs(x.a - a) < EPS && Math.abs(x.b - b) < EPS))
      totals.push({ a, b });
  }

  // muted stretches (and staves, tied): snapped like totals, then merged where they touch or overlap
  const merged = (spans: readonly Total[] | undefined): Total[] => {
    const mapped = (spans ?? [])
      .map((v) => ({ ka: snap(mapSpan(v.a)), kb: snap(Math.min(mapSpan(v.b), grid.NB)) }))
      .filter((v) => v.ka >= 0 && v.kb <= grid.TS && v.kb > v.ka)
      .sort((x, y) => x.ka - y.ka);
    let last: { ka: number; kb: number } | null = null;
    const runs: { ka: number; kb: number }[] = [];
    for (const v of mapped) {
      if (last && v.ka <= last.kb) last.kb = Math.max(last.kb, v.kb);
      else runs.push((last = { ...v }));
    }
    return runs.map((r) => ({ a: grid.times[r.ka]!, b: grid.times[r.kb]! }));
  };
  const mutes = merged(form.mutes);
  const staves = merged(form.staves);
  const tied = merged(form.tied);
  const barTied = merged(form.barTied);
  const melodyStaves = merged(form.melodyStaves);

  // the melody: notes snapped like spans; empty ones go; where two would overlap, the later one
  // keeps its start and the earlier one ends there
  const melody: MelodyNote[] = [];
  const mappedNotes = (form.melody ?? [])
    .map((v) => ({
      ka: snap(mapSpan(v.a)),
      kb: snap(Math.min(mapSpan(v.b), grid.NB)),
      pitches: cleanPitches(v.pitches),
    }))
    .filter((v) => v.ka >= 0 && v.kb <= grid.TS && v.kb > v.ka && v.pitches.length)
    .sort((x, y) => x.ka - y.ka);
  const kept: { ka: number; kb: number; pitches: readonly string[] }[] = [];
  for (const v of mappedNotes) {
    const last = kept[kept.length - 1];
    if (last && last.kb > v.ka) {
      last.kb = v.ka;
      if (last.kb <= last.ka) kept.pop();
    }
    kept.push({ ...v });
  }
  for (const v of kept)
    melody.push({ a: grid.times[v.ka]!, b: grid.times[v.kb]!, pitches: v.pitches });

  // keys and clefs: points from 0 to before the end; at one time the later one wins; one that
  // changes nothing (the same as what holds there) is dropped
  const points = <T extends { at: number }>(
    list: readonly T[] | undefined,
    same: (a: T | undefined, b: T) => boolean,
  ): T[] => {
    const byK = new Map<number, T>();
    for (const v of list ?? []) {
      // mapped like a span's start: inside a cut it moves to the cut (it holds for what follows)
      const k = snap(mapSpan(v.at));
      if (k < 0 || k >= grid.TS) continue;
      byK.set(k, { ...v, at: grid.times[k]! });
    }
    const out: T[] = [];
    for (const k of [...byK.keys()].sort((x, y) => x - y)) {
      const v = byK.get(k)!;
      if (!same(out[out.length - 1], v)) out.push(v);
    }
    return out;
  };
  const keys = points<KeyChange>(form.keys, (a, b) =>
    a
      ? a.fifths === b.fifths && (a.mode ?? 'major') === (b.mode ?? 'major')
      : b.fifths === 0 && (b.mode ?? 'major') === 'major',
  );
  const clefs = points<ClefChange>(form.clefs, (a, b) => (a ? a.clef : 'treble') === b.clef);

  return {
    ...base,
    ...(mutes.length ? { mutes } : {}),
    ...(staves.length ? { staves } : {}),
    ...(tied.length ? { tied } : {}),
    ...(barTied.length ? { barTied } : {}),
    ...(keys.length ? { keys } : {}),
    ...(clefs.length ? { clefs } : {}),
    ...(melody.length ? { melody } : {}),
    ...(melodyStaves.length ? { melodyStaves } : {}),
    ...(starts.length ? { repeatStarts: starts } : {}),
    ...(ends.length ? { repeatEnds: ends } : {}),
    ...(voltas.length ? { voltas } : {}),
    ...(doubles.length ? { doubleBars: doubles } : {}),
    ...(arrivals.length ? { arrivals } : {}),
    ...(totals.length ? { totals } : {}),
  };
}

/** Re-fit the meter's own form to its (new) grid. */
export const refitForm = (m: Meter, map?: (t: number) => number, mapSpan?: (t: number) => number) =>
  withForm(m, formOf(m), map, mapSpan);

export interface Repeat {
  /** Where the repeated passage starts and ends (beats). */
  s: number;
  e: number;
  times: number;
}

/** The repeats of the piece, in order: each end sign paired with its start. */
export function repeatsOf(meter: Meter): Repeat[] {
  const starts = meter.repeatStarts ?? [];
  const out: Repeat[] = [];
  let prevEnd = 0;
  for (const end of meter.repeatEnds ?? []) {
    let s = prevEnd;
    for (const t of starts) if (t >= prevEnd - EPS && t < end.at - EPS) s = t;
    out.push({ s, e: end.at, times: end.times });
    prevEnd = end.at;
  }
  return out;
}

/** The repeat an ending belongs to (inside it, or right after its end sign), or -1. */
export function voltaRepeat(meter: Meter, v: Volta): { index: number; inside: boolean } {
  const reps = repeatsOf(meter);
  for (let i = 0; i < reps.length; i++)
    if (v.a >= reps[i]!.s - EPS && v.a < reps[i]!.e - EPS) return { index: i, inside: true };
  for (let i = reps.length - 1; i >= 0; i--)
    if (v.a >= reps[i]!.e - EPS) return { index: i, inside: false };
  return { index: -1, inside: false };
}

export interface Span {
  a: number;
  b: number;
  /** The pass of its repeat this stretch belongs to (1 outside repeats). */
  pass: number;
}

/**
 * The order the piece is heard in: stretches of written time, front to back. Without repeats it
 * is the whole piece once.
 */
export function playOrder(meter: Meter): Span[] {
  const NB = meter.subdivision.length;
  const voltas = meter.voltas ?? [];
  const out: Span[] = [];
  const push = (a: number, b: number, pass: number, skip: (v: Volta) => boolean) => {
    // cut out the endings that are not played on this pass
    let t = a;
    for (const v of voltas) {
      if (v.b <= t + EPS || v.a >= b - EPS || !skip(v)) continue;
      if (v.a > t + EPS) out.push({ a: t, b: v.a, pass });
      t = Math.max(t, v.b);
    }
    if (b > t + EPS) out.push({ a: t, b, pass });
  };
  let pos = 0;
  for (const r of repeatsOf(meter)) {
    push(pos, r.s, 1, () => false);
    for (let pass = 1; pass <= r.times; pass++)
      push(r.s, r.e, pass, (v) => !v.passes.includes(pass));
    pos = r.e;
  }
  push(pos, NB, 1, () => false);
  return out.length ? out : [{ a: 0, b: NB, pass: 1 }];
}

/** Length of the performance in written beats (with every repeat played out). */
export const playedBeats = (meter: Meter) =>
  playOrder(meter).reduce((sum, s) => sum + (s.b - s.a), 0);

/* ------------------------------------------------------------------ operations */

const at = (doc: Doc, k: number) => buildGrid(doc.meter).times[k];
const same = (x: number, y: number) => Math.abs(x - y) < EPS;
const withMeterForm = (doc: Doc, form: Partial<Form>): Doc => ({
  ...doc,
  meter: withForm(doc.meter, { ...formOf(doc.meter), ...form }),
});

/** Put a start-repeat sign `|:` at pulse k, or remove the one there. */
export function toggleRepeatStart(doc: Doc, k: number): OpResult {
  const t = at(doc, k);
  if (t === undefined || !Number.isInteger(k) || k >= buildGrid(doc.meter).TS)
    return { doc, report: fail('out-of-range') };
  const cur = doc.meter.repeatStarts ?? [];
  const next = cur.some((x) => same(x, t)) ? cur.filter((x) => !same(x, t)) : [...cur, t];
  return { doc: withMeterForm(doc, { repeatStarts: next }), report: report() };
}

/** Put an end-repeat sign `:|` at pulse k (played twice), or remove the one there. */
export function toggleRepeatEnd(doc: Doc, k: number, times = 2): OpResult {
  const t = at(doc, k);
  if (t === undefined || !Number.isInteger(k) || k <= 0)
    return { doc, report: fail('out-of-range') };
  const cur = doc.meter.repeatEnds ?? [];
  const next = cur.some((e) => same(e.at, t))
    ? cur.filter((e) => !same(e.at, t))
    : [...cur, { at: t, times: clampTimes(times) }];
  return { doc: withMeterForm(doc, { repeatEnds: next }), report: report() };
}

/**
 * Repeat the stretch [a, b): `|:` at its start and `:|` at its end, in one step (the signs
 * already there are kept). When both are there already, both are taken away.
 */
export function toggleRepeatOver(doc: Doc, a: number, b: number): OpResult {
  if (!Number.isInteger(a) || !Number.isInteger(b) || b <= a)
    return { doc, report: fail('nothing-selected') };
  const hasStart = repeatStartAt(doc, a);
  const hasEnd = !!repeatEndAt(doc, b);
  let d = doc;
  for (const [has, step] of [
    [hasStart, () => toggleRepeatStart(d, a)],
    [hasEnd, () => toggleRepeatEnd(d, b)],
  ] as const) {
    if (has !== (hasStart && hasEnd)) continue; // add what is missing, or remove both
    const r = step();
    if (!r.report.ok) return { doc, report: r.report };
    d = r.doc;
  }
  return { doc: d, report: report() };
}

/** A section end (double bar line) at pulse k, or remove the one there. */
export function toggleDoubleBar(doc: Doc, k: number): OpResult {
  const t = at(doc, k);
  if (t === undefined || !Number.isInteger(k) || k <= 0)
    return { doc, report: fail('out-of-range') };
  const cur = doc.meter.doubleBars ?? [];
  const next = cur.some((x) => same(x, t)) ? cur.filter((x) => !same(x, t)) : [...cur, t];
  return { doc: withMeterForm(doc, { doubleBars: next }), report: report() };
}

export const doubleBarAt = (doc: Doc, k: number) => {
  const t = at(doc, k);
  return t !== undefined && (doc.meter.doubleBars ?? []).some((x) => same(x, t));
};

/**
 * An arrival on the 1 at pulse k (a bar line inside the piece: not the very start, not the end,
 * whose arrival is `Doc.arrival`), or remove the one there.
 */
export function toggleArrivalAt(doc: Doc, k: number): OpResult {
  const t = at(doc, k);
  const grid = buildGrid(doc.meter);
  if (t === undefined || !Number.isInteger(k) || k <= 0 || k >= grid.TS)
    return { doc, report: fail('out-of-range') };
  if (!barMap(doc.meter).barStarts.some((b) => Math.abs(b - t) < EPS))
    return { doc, report: fail('out-of-range') };
  const cur = doc.meter.arrivals ?? [];
  const next = cur.some((x) => same(x, t)) ? cur.filter((x) => !same(x, t)) : [...cur, t];
  return { doc: withMeterForm(doc, { arrivals: next }), report: report() };
}

/** Is there an arrival on the 1 at pulse k (inside the piece)? */
export const arrivalAt = (doc: Doc, k: number) => {
  const t = at(doc, k);
  return t !== undefined && (doc.meter.arrivals ?? []).some((x) => same(x, t));
};

/** How many times the passage that ends at pulse k is played (2…12). */
export function setRepeatTimes(doc: Doc, k: number, times: number): OpResult {
  const t = at(doc, k);
  const cur = doc.meter.repeatEnds ?? [];
  const i = t === undefined ? -1 : cur.findIndex((e) => same(e.at, t));
  if (i < 0) return { doc, report: fail('nothing-selected') };
  const n = clampTimes(times);
  if (!Number.isInteger(times) || n !== times) return { doc, report: fail('out-of-range') };
  if (cur[i]!.times === n) return { doc, report: fail('no-change') };
  const next = cur.map((e, j) => (j === i ? { ...e, times: n } : e));
  return { doc: withMeterForm(doc, { repeatEnds: next }), report: report() };
}

export const repeatStartAt = (doc: Doc, k: number) => {
  const t = at(doc, k);
  return t !== undefined && (doc.meter.repeatStarts ?? []).some((x) => same(x, t));
};

export const repeatEndAt = (doc: Doc, k: number): RepeatEnd | null => {
  const t = at(doc, k);
  return t === undefined ? null : ((doc.meter.repeatEnds ?? []).find((e) => same(e.at, t)) ?? null);
};

/** The passes a new ending over [a, b) most likely means: 1st ending, or the last pass after. */
export function defaultPasses(meter: Meter, a: number, b: number): number[] {
  const reps = repeatsOf(meter);
  const inside = reps.find((r) => a >= r.s - EPS && a < r.e - EPS);
  if (inside) {
    // the ending that closes the repeat is the 1st (… n−1th); one earlier in it, the 1st
    const all = Array.from({ length: inside.times - 1 }, (_, i) => i + 1);
    return same(b, inside.e) ? all : [1];
  }
  const before = [...reps].reverse().find((r) => a >= r.e - EPS);
  return before ? [before.times] : [1];
}

/**
 * Put an ending over pulses [ka, kb) played on `passes`, replacing any ending it overlaps; with
 * no passes, remove the endings it overlaps.
 */
export function setVolta(doc: Doc, ka: number, kb: number, passes: readonly number[]): OpResult {
  const grid = buildGrid(doc.meter);
  if (!Number.isInteger(ka) || !Number.isInteger(kb) || ka < 0 || kb > grid.TS || kb <= ka)
    return { doc, report: fail('out-of-range') };
  const a = grid.times[ka]!;
  const b = grid.times[kb]!;
  const cur = doc.meter.voltas ?? [];
  const keep = cur.filter((v) => v.b <= a + EPS || v.a >= b - EPS);
  const ps = cleanPasses(passes);
  if (!ps.length && keep.length === cur.length) return { doc, report: fail('no-change') };
  const next = ps.length ? [...keep, { a, b, passes: ps }] : keep;
  return { doc: withMeterForm(doc, { voltas: next }), report: report() };
}

/** Remove the ending at this index. */
export function removeVolta(doc: Doc, index: number): OpResult {
  const cur = doc.meter.voltas ?? [];
  if (!cur[index]) return { doc, report: fail('nothing-selected') };
  return {
    doc: withMeterForm(doc, { voltas: cur.filter((_, i) => i !== index) }),
    report: report(),
  };
}

/** "1.", "1.2.", "3." */
export const passesLabel = (passes: readonly number[]) => passes.map((p) => `${p}.`).join(' ');

/** Problems with a meter's form (for checkInvariants). */
export function formErrors(meter: Meter): string[] {
  const errs: string[] = [];
  const g = buildGrid(meter);
  const onPulse = (t: number) => Math.abs(g.times[nearestPulse(g, t)]! - t) < EPS;
  let prev = -1;
  for (const t of meter.repeatStarts ?? []) {
    if (!(t > prev + EPS) || t < -EPS || t >= g.NB - EPS || !onPulse(t))
      errs.push(`bad repeat start ${t}`);
    prev = t;
  }
  prev = 0;
  for (const e of meter.repeatEnds ?? []) {
    if (!(e.at > prev + EPS) || e.at > g.NB + EPS || !onPulse(e.at))
      errs.push(`bad repeat end ${e.at}`);
    if (!Number.isInteger(e.times) || e.times < MIN_REPEAT || e.times > MAX_REPEAT)
      errs.push(`bad repeat count ${e.times}`);
    prev = e.at;
  }
  prev = 0;
  for (const t of meter.doubleBars ?? []) {
    if (!(t > prev + EPS) || t > g.NB + EPS || !onPulse(t)) errs.push(`bad double bar ${t}`);
    prev = t;
  }
  prev = 0;
  for (const t of meter.arrivals ?? []) {
    if (!(t > prev + EPS) || t > g.NB - EPS || !onPulse(t)) errs.push(`bad arrival ${t}`);
    prev = t;
  }
  prev = -1;
  for (const v of meter.voltas ?? []) {
    if (v.a < prev - EPS || !(v.b > v.a + EPS) || v.a < -EPS || v.b > g.NB + EPS)
      errs.push(`bad ending ${v.a}–${v.b}`);
    if (!onPulse(v.a) || !onPulse(v.b)) errs.push(`ending off the pulses ${v.a}–${v.b}`);
    if (!v.passes.length || v.passes.some((p) => !Number.isInteger(p) || p < 1 || p > MAX_PASS))
      errs.push(`bad ending passes ${v.passes.join(',')}`);
    prev = v.b;
  }
  for (const v of meter.totals ?? []) {
    if (!(v.b > v.a + EPS) || v.a < -EPS || v.b > g.NB + EPS || !onPulse(v.a) || !onPulse(v.b))
      errs.push(`bad total ${v.a}–${v.b}`);
  }
  for (const [name, list] of [
    ['key', meter.keys ?? []],
    ['clef', meter.clefs ?? []],
  ] as const) {
    prev = -1;
    for (const v of list) {
      if (!(v.at > prev + EPS) || v.at < -EPS || v.at >= g.NB - EPS || !onPulse(v.at))
        errs.push(`bad ${name} at ${v.at}`);
      prev = v.at;
    }
  }
  for (const v of meter.keys ?? [])
    if (!Number.isInteger(v.fifths) || v.fifths < -7 || v.fifths > 7)
      errs.push(`bad key ${v.fifths}`);
  for (const v of meter.clefs ?? [])
    if (v.clef !== 'treble' && v.clef !== 'bass') errs.push(`bad clef ${String(v.clef)}`);
  prev = -1;
  for (const v of meter.melody ?? []) {
    if (
      !(v.b > v.a + EPS) ||
      v.a < prev - EPS ||
      v.b > g.NB + EPS ||
      !onPulse(v.a) ||
      !onPulse(v.b) ||
      !v.pitches.length ||
      !v.pitches.every(isPitchName)
    )
      errs.push(`bad melody note ${v.a}–${v.b}`);
    prev = v.b;
  }
  for (const key of ['mutes', 'staves', 'tied', 'barTied', 'melodyStaves'] as const) {
    prev = -1;
    for (const v of meter[key] ?? []) {
      if (
        !(v.b > v.a + EPS) ||
        v.a < prev + EPS ||
        v.b > g.NB + EPS ||
        !onPulse(v.a) ||
        !onPulse(v.b)
      )
        errs.push(`bad ${key === 'mutes' ? 'mute' : key} ${v.a}–${v.b}`);
      prev = v.b;
    }
  }
  return errs;
}

/** A chord's names: readable, each once, low to high as written. */
export function cleanPitches(list: readonly string[] | undefined): string[] {
  const out: string[] = [];
  for (const p of list ?? []) if (isPitchName(p) && !out.includes(p)) out.push(p);
  return out;
}
