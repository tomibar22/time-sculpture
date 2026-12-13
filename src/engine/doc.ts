import { layerErrors } from './layers';
import { formErrors } from './form';
import {
  buildGrid,
  EPS,
  nearestPulse,
  MAX_BEATS,
  MAX_CYCLES,
  MAX_PATTERN,
  MAX_ROW_BARS,
  MAX_SUBDIVISION,
  MIN_BEATS,
  MIN_CYCLES,
  MIN_SUBDIVISION,
} from './grid';
import type { Arrival, Doc, Group, GroupKind, Item, ItemId, Meter, RowSize, Space } from './types';
import { barMap, isFree } from './sections';
import { SPACE_ID } from './types';

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function makeMeter(
  beatsPerCycle: number,
  cycles: number,
  subdivision: number | readonly number[] = 4,
): Meter {
  const nb = beatsPerCycle * cycles;
  const sd =
    typeof subdivision === 'number' ? Array<number>(nb).fill(subdivision) : [...subdivision];
  return { beatsPerCycle, cycles, subdivision: sd };
}

/**
 * A meter with these line breaks: snapped to the nearest pulse, inside the piece, ascending and
 * without duplicates. No `breaks` field when there are none.
 */
function withTimes(
  meter: Meter,
  key: 'breaks',
  times: readonly number[],
  allowZero: boolean,
): Meter {
  const { [key]: _old, ...rest } = meter;
  void _old;
  const base: Meter = rest;
  const grid = buildGrid(base);
  const out: number[] = [];
  for (const b of [...times].sort((x, y) => x - y)) {
    const k = nearestPulse(grid, b);
    if (k < (allowZero ? 0 : 1) || k >= grid.TS) continue;
    const t = grid.times[k]!;
    if (!out.length || t - out[out.length - 1]! > EPS) out.push(t);
  }
  return out.length ? { ...base, [key]: out } : base;
}

/**
 * A meter with these line breaks: snapped to the nearest pulse, inside the piece (not at its very
 * start or end), ascending and without duplicates. No `breaks` field when there are none.
 */
export const withBreaks = (meter: Meter, breaks: readonly number[]) =>
  withTimes(meter, 'breaks', breaks, false);

/**
 * The same for phrase marks (a mark at the very start is allowed). `names` go with `marks` index
 * by index (default: the meter's own names, when `marks` are its own marks moved); a mark that
 * is dropped takes its name with it, and of two that land on one pulse the first named one wins.
 * A time that is not finite (NaN: its moment was cut) is dropped.
 */
export function withMarks(
  meter: Meter,
  marks: readonly number[],
  names: readonly string[] = meter.markNames ?? [],
): Meter {
  const { marks: _m, markNames: _n, ...rest } = meter;
  void _m;
  void _n;
  const base: Meter = rest;
  const grid = buildGrid(base);
  const pairs = marks
    .map((t, i) => ({ t, name: (names[i] ?? '').trim() }))
    .filter((p) => Number.isFinite(p.t))
    .sort((x, y) => x.t - y.t);
  const out: number[] = [];
  const outNames: string[] = [];
  for (const p of pairs) {
    const k = nearestPulse(grid, p.t);
    if (k < 0 || k >= grid.TS) continue;
    const t = grid.times[k]!;
    if (out.length && t - out[out.length - 1]! <= EPS) {
      if (!outNames[outNames.length - 1]) outNames[outNames.length - 1] = p.name;
      continue;
    }
    out.push(t);
    outNames.push(p.name);
  }
  if (!out.length) return base;
  return { ...base, marks: out, ...(outNames.some(Boolean) ? { markNames: outNames } : {}) };
}

/**
 * A meter with these row sizes (see `Meter.rowSizes`): each moved by `map` (NaN = its moment was
 * cut), kept inside the piece on the nearest pulse, ascending; of two at one moment the later
 * wins, and one that changes nothing (the same size as before it) is dropped.
 */
export function withRowSizes(
  meter: Meter,
  list: readonly RowSize[],
  map: (t: number) => number = (t) => t,
): Meter {
  const { rowSizes: _old, ...rest } = meter;
  void _old;
  const base: Meter = rest;
  const grid = buildGrid(base);
  const out: RowSize[] = [];
  const moved = list
    .map((r, i) => ({ t: map(r.at), per: r.per, i }))
    .filter((r) => Number.isFinite(r.t) && r.t > -EPS && r.t < grid.NB - EPS)
    .sort((x, y) => x.t - y.t || x.i - y.i);
  for (const r of moved) {
    const at = grid.times[nearestPulse(grid, r.t)]!;
    const per = Math.max(0, Math.min(MAX_ROW_BARS, Math.round(r.per)));
    const last = out[out.length - 1];
    if (last && at - last.at <= EPS) out[out.length - 1] = { at, per };
    else out.push({ at, per });
  }
  // an entry that repeats the size before it only matters as a row start: keep it (it is one)
  while (out.length && out[0]!.per === 0 && out[0]!.at <= EPS) out.shift();
  return out.length ? { ...base, rowSizes: out } : base;
}

export const isSpace = (x: Item): x is Space => x.kind === 'space';
export const isGroup = (x: Item): x is Group => x.kind !== 'space';

export function spaceIndex(items: readonly Item[]): number {
  return items.findIndex(isSpace);
}

export function groupSum(items: readonly Item[]): number {
  let s = 0;
  for (const x of items) if (!isSpace(x)) s += x.n;
  return s;
}

/** Open pulses: total minus the groups. May be negative before normalisation (meter shrink). */
export function freePulses(doc: Doc): number {
  return buildGrid(doc.meter).TS - groupSum(doc.items);
}

export function spaceSize(doc: Doc): number {
  const i = spaceIndex(doc.items);
  return i < 0 ? 0 : doc.items[i]!.n;
}

/** Pulse index where item i starts. */
export function startOf(items: readonly Item[], i: number): number {
  let a = 0;
  for (let j = 0; j < i; j++) a += items[j]!.n;
  return a;
}

export function indexOfId(items: readonly Item[], id: ItemId): number {
  return items.findIndex((x) => x.id === id);
}

export function findItem(doc: Doc, id: ItemId): Item | undefined {
  return doc.items.find((x) => x.id === id);
}

/** Recompute the space's size so the items sum to the total. Shares the array if nothing changed. */
export function syncSpace(items: readonly Item[], TS: number): readonly Item[] {
  const si = spaceIndex(items);
  const n = Math.max(0, TS - groupSum(items));
  if (si < 0) return [...items, { id: SPACE_ID, kind: 'space', n }];
  if (items[si]!.n === n) return items;
  const out = items.slice();
  out[si] = { id: SPACE_ID, kind: 'space', n };
  return out;
}

export function withItems(doc: Doc, items: readonly Item[], nextId = doc.nextId): Doc {
  return { meter: doc.meter, items: syncSpace(items, buildGrid(doc.meter).TS), nextId };
}

/** Mint `count` fresh ids. Returns the ids and the new counter. */
export function mintIds(doc: Doc, count: number): { ids: ItemId[]; nextId: number } {
  const ids: ItemId[] = [];
  for (let i = 0; i < count; i++) ids.push(`g${doc.nextId + i}`);
  return { ids, nextId: doc.nextId + count };
}

export function group(id: ItemId, n: number, kind: GroupKind = 'sound'): Group {
  return { id, kind, n };
}

export function emptyDoc(meter: Meter = makeMeter(4, 2, 4)): Doc {
  return { meter, items: [{ id: SPACE_ID, kind: 'space', n: buildGrid(meter).TS }], nextId: 1 };
}

/**
 * Build a document from a compact list: numbers are sounds, [n] (one-element arrays) are rests,
 * the string '|' is the space. Handy for tests and the default composition.
 */
export function docFrom(meter: Meter, spec: readonly (number | readonly [number] | '|')[]): Doc {
  let next = 1;
  const items: Item[] = spec.map((s) => {
    if (s === '|') return { id: SPACE_ID, kind: 'space', n: 0 };
    if (typeof s === 'number') return group(`g${next++}`, s, 'sound');
    return group(`g${next++}`, s[0], 'rest');
  });
  return { meter, items: syncSpace(items, buildGrid(meter).TS), nextId: next };
}

/** The phrase as written: start │ ending. Sounds as "3", rests as "(3)". */
export function describeItem(x: Item): string {
  if (isSpace(x)) return `open ${x.n}`;
  return x.kind === 'rest' ? `(${x.n})` : `${x.n}`;
}

export function sequence(doc: Doc): { start: string[]; ending: string[] } {
  const si = spaceIndex(doc.items);
  return {
    start: doc.items.slice(0, si).map(describeItem),
    ending: doc.items.slice(si + 1).map(describeItem),
  };
}

/** Returns a list of violated invariants (empty = valid). */
export function checkInvariants(doc: Doc): string[] {
  const errs: string[] = [...layerErrors(doc)];
  const { meter } = doc;
  // the shared form (marks, repeats, …) may stand on the pulses of any layer
  const formMeter = unionMeter(doc);
  if (
    !Number.isInteger(meter.beatsPerCycle) ||
    meter.beatsPerCycle < MIN_BEATS ||
    meter.beatsPerCycle > MAX_BEATS
  )
    errs.push(`beatsPerCycle out of range: ${meter.beatsPerCycle}`);
  const maxBars = isFree(meter) ? MAX_CYCLES * 2 : MAX_CYCLES;
  if (!Number.isInteger(meter.cycles) || meter.cycles < MIN_CYCLES || meter.cycles > maxBars)
    errs.push(`cycles out of range: ${meter.cycles}`);
  const NBm = meter.subdivision.length;
  const okPattern = (bars: readonly number[] | undefined) =>
    !bars ||
    (bars.length >= 1 &&
      bars.length <= MAX_PATTERN &&
      bars.every((n) => Number.isInteger(n) && n >= 1 && n <= MAX_BEATS));
  if (!okPattern(meter.bars)) errs.push('bad pattern of bars');
  let prevRow = -1;
  for (const r of meter.rowSizes ?? []) {
    if (!(r.at > prevRow + EPS) || r.at < 0 || r.at >= NBm - EPS)
      errs.push(`bad row size at ${r.at}`);
    if (!Number.isInteger(r.per) || r.per < 0 || r.per > MAX_ROW_BARS)
      errs.push(`bad row size ${r.per}`);
    prevRow = r.at;
  }
  if (!isFree(meter)) {
    if (NBm !== meter.beatsPerCycle * meter.cycles)
      errs.push(`subdivision length ${NBm} != ${meter.beatsPerCycle * meter.cycles}`);
  } else {
    let prevAt = 0;
    for (const sec of meter.sections ?? []) {
      if (!okPattern(sec.bars)) errs.push('bad pattern of bars');
      if (!Number.isInteger(sec.at) || sec.at <= prevAt || sec.at >= NBm)
        errs.push(`bad section start ${sec.at}`);
      if (![sec.from, sec.to].every((v) => Number.isInteger(v) && v >= 1 && v <= MAX_SUBDIVISION))
        errs.push(`bad modulation ${sec.from}:1 = ${sec.to}:1`);
      if (!Number.isInteger(sec.beatsPerBar) || sec.beatsPerBar < 1 || sec.beatsPerBar > MAX_BEATS)
        errs.push(`bad bar size ${sec.beatsPerBar}`);
      prevAt = sec.at;
    }
    const bars = barMap(meter).barStarts.length;
    if (meter.cycles !== bars) errs.push(`cycles ${meter.cycles} != ${bars} bars`);
  }
  meter.subdivision.forEach((d, b) => {
    if (!Number.isInteger(d) || d < MIN_SUBDIVISION || d > MAX_SUBDIVISION)
      errs.push(`beat ${b} subdivision ${d}`);
  });
  for (const [key, label, min] of [
    ['breaks', 'line break', EPS],
    ['marks', 'phrase mark', -EPS],
  ] as const) {
    const list = meter[key];
    if (!list) continue;
    const g = buildGrid(formMeter);
    let prev = min - 1;
    for (const b of list) {
      const k = nearestPulse(g, b);
      if (!(b > prev + EPS) || b < min || b >= g.NB - EPS || Math.abs(g.times[k]! - b) > EPS)
        errs.push(`bad ${label} ${b}`);
      prev = b;
    }
  }
  if (meter.markNames && meter.markNames.length !== (meter.marks ?? []).length)
    errs.push('phrase mark names do not match the marks');
  errs.push(...formErrors(formMeter));
  const spaces = doc.items.filter(isSpace).length;
  if (spaces !== 1) errs.push(`expected exactly one space, found ${spaces}`);
  const ids = new Set<string>();
  for (const x of doc.items) {
    if (ids.has(x.id)) errs.push(`duplicate id ${x.id}`);
    ids.add(x.id);
    if (!Number.isInteger(x.n)) errs.push(`non-integer size on ${x.id}`);
    if (isSpace(x) ? x.n < 0 : x.n < 1) errs.push(`bad size ${x.n} on ${x.id}`);
  }
  const TS = buildGrid(meter).TS;
  const total = doc.items.reduce((a, x) => a + x.n, 0);
  if (total !== TS) errs.push(`sum ${total} != total pulses ${TS}`);
  return errs;
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/** The meter with, at every beat, a pulse wherever any layer has one. */
function unionMeter(doc: Doc): Meter {
  if (!doc.layers) return doc.meter;
  const subs = doc.layers.map((l) => l.body?.subdivision).filter((s) => !!s);
  const subdivision = doc.meter.subdivision.map((d, b) =>
    subs.reduce((m, s) => {
      const e = s[b] ?? 1;
      return (m * e) / gcd(m, e);
    }, d),
  );
  return { ...doc.meter, subdivision };
}

export function assertValid(doc: Doc): Doc {
  const errs = checkInvariants(doc);
  if (errs.length) throw new Error(`Invalid document: ${errs.join('; ')}`);
  return doc;
}

/**
 * Silences side by side read as one stretch of empty time: join them (the first keeps its id).
 * Returns the same doc when there is nothing to join.
 */
export function joinRests(doc: Doc): Doc {
  const items = doc.items;
  const touchesSpace = (i: number) =>
    items[i - 1]?.kind === 'space' || items[i + 1]?.kind === 'space';
  if (
    !items.some((x, i) => x.kind === 'rest' && (items[i + 1]?.kind === 'rest' || touchesSpace(i)))
  )
    return doc;
  // silence next to the open space is open space: it becomes part of it (no onset moves, the
  // start keeps its place and the ending stays anchored to the end), so the region can be
  // filled again just like an empty piece
  const out: Item[] = [];
  for (const x of items) {
    const last = out[out.length - 1];
    if (x.kind === 'rest' && last?.kind === 'rest')
      out[out.length - 1] = { ...last, n: last.n + x.n };
    else out.push(x);
  }
  const kept = out.filter(
    (x, i) =>
      !(x.kind === 'rest' && (out[i - 1]?.kind === 'space' || out[i + 1]?.kind === 'space')),
  );
  return withItems(doc, kept);
}

/* ------------------------------------------------------------------ chords */

/** Longest chord symbol kept. */
export const MAX_CHORD = 24;

/** The chord over a group, or '' when it has none. */
export function chordOf(doc: Doc, id: ItemId): string {
  return doc.chords?.[id] ?? '';
}

/** Chords of the sounding groups that are still there (others are dropped). */
function prunedChords(
  chords: Readonly<Record<ItemId, string>>,
  items: readonly Item[],
): Record<ItemId, string> {
  const out: Record<ItemId, string> = {};
  for (const x of items) {
    const c = x.kind === 'sound' ? chords[x.id] : undefined;
    if (c) out[x.id] = c;
  }
  return out;
}

/** Write (or with '' remove) the chord over a sounding group. */
export function setChord(doc: Doc, id: ItemId, text: string): Doc {
  const t = text.replace(/\s+/g, ' ').trim().slice(0, MAX_CHORD);
  const x = doc.items.find((i) => i.id === id);
  if (!x || x.kind !== 'sound' || t === chordOf(doc, id)) return doc;
  const chords = { ...(doc.chords ?? {}) };
  if (t) chords[id] = t;
  else delete chords[id];
  return { ...doc, chords };
}

/**
 * The document after an edit keeps the chords: ops build new documents without them, so they
 * are taken from the one before (a document that has its own `chords` keeps those), and only the
 * sounding groups still there keep theirs.
 */
export function carryChords(prev: Doc, next: Doc): Doc {
  const src = next.chords ?? prev.chords;
  if (!src) return next;
  const chords = prunedChords(src, next.items);
  const same = next.chords && Object.keys(chords).length === Object.keys(next.chords).length;
  if (same) return next;
  return { ...next, chords };
}

/* ------------------------------------------------------------------ tile colours */

export const isTileColor = (v: unknown): v is string =>
  typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

/** The document with these tile colours (an empty map, not none, so a commit carries nothing). */
function withColors(doc: Doc, colors: Record<ItemId, string>): Doc {
  return { ...doc, colors };
}

/** Give sounding groups their own colours (`colorFor(id)`; null = back to the size's colour). */
export function setColors(
  doc: Doc,
  ids: readonly ItemId[],
  colorFor: (id: ItemId) => string | null,
): Doc {
  const colors: Record<ItemId, string> = { ...(doc.colors ?? {}) };
  let changed = false;
  for (const id of ids) {
    const x = doc.items.find((i) => i.id === id);
    if (!x || x.kind !== 'sound') continue;
    const c = colorFor(id);
    if (c && isTileColor(c)) {
      if (colors[id] !== c) {
        colors[id] = c;
        changed = true;
      }
    } else if (colors[id]) {
      delete colors[id];
      changed = true;
    }
  }
  return changed ? withColors(doc, colors) : doc;
}

/** Tile colours are carried over an edit like chords (`carryChords`). */
export function carryColors(prev: Doc, next: Doc): Doc {
  const src = next.colors ?? prev.colors;
  if (!src) return next;
  const colors: Record<ItemId, string> = {};
  for (const x of next.items) {
    const c = x.kind === 'sound' ? src[x.id] : undefined;
    if (c) colors[x.id] = c;
  }
  const n = Object.keys(colors).length;
  if (next.colors && n === Object.keys(next.colors).length) return next;
  return withColors(next, colors);
}

/* ------------------------------------------------------------------ the arrival */

/** How the arrival on the 1 after the piece is shown ('off' when none). */
export const arrivalOf = (doc: Doc): Arrival => doc.arrival ?? 'off';

/** Show the arrival as the next bar's first beat, its whole bar, or not at all. */
export function setArrival(doc: Doc, arrival: Arrival): Doc {
  return arrivalOf(doc) === arrival ? doc : { ...doc, arrival };
}

/** The arrival is carried over an edit like chords: the new doc's own, else the old one's. */
export function carryArrival(prev: Doc, next: Doc): Doc {
  if (next.arrival !== undefined || prev.arrival === undefined) return next;
  return { ...next, arrival: prev.arrival };
}

/**
 * How many beats the arrival takes after the end of the piece (0 = none): one beat, or the
 * first bar of the piece (the bar the music would come round to).
 */
export function arrivalBeats(doc: Doc): number {
  const a = arrivalOf(doc);
  if (a === 'off') return 0;
  if (a === 'beat') return 1;
  const NB = doc.meter.subdivision.length;
  return Math.max(1, Math.min(NB, Math.round(barMap(doc.meter).barStarts[1] ?? NB)));
}

/* ------------------------------------------------------------------ accents */

/** Accent sounding groups (on) or take their accent away (an empty map, not none, when none is left). */
export function setAccents(doc: Doc, ids: readonly ItemId[], on: boolean): Doc {
  const accents: Record<ItemId, true> = { ...(doc.accents ?? {}) };
  let changed = false;
  for (const id of ids) {
    const x = doc.items.find((i) => i.id === id);
    if (!x || x.kind !== 'sound') continue;
    if (on && !accents[id]) {
      accents[id] = true;
      changed = true;
    } else if (!on && accents[id]) {
      delete accents[id];
      changed = true;
    }
  }
  return changed ? { ...doc, accents } : doc;
}

export const isAccented = (doc: Doc, id: ItemId) => !!doc.accents?.[id];

/** Accents are carried over an edit like chords (`carryChords`). */
export function carryAccents(prev: Doc, next: Doc): Doc {
  const src = next.accents ?? prev.accents;
  if (!src) return next;
  const accents: Record<ItemId, true> = {};
  for (const x of next.items) if (x.kind === 'sound' && src[x.id]) accents[x.id] = true;
  if (next.accents && Object.keys(accents).length === Object.keys(next.accents).length) return next;
  return { ...next, accents };
}
