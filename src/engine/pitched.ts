/**
 * The pitched notation layer in the document (groundwork; docs/pitch-layer.md): which pitches each
 * stroke sounds (`doc.pitches`), the key signatures and clefs from a time on (`meter.keys`,
 * `meter.clefs`), and how pitches follow their strokes through every edit (`carryPitches`).
 *
 * - A group's pitches are a list per stroke (`strokesOf`), each a list of spelled names (a chord
 *   when there are several; none = an unpitched stroke, the drum). A group with no pitches at all
 *   is not stored.
 * - The pitches are a reading of the tile, like its strokes: Fill, Land, Vary and every op still
 *   see one tile of n.
 */
import { buildGrid, EPS, nearestPulse } from './grid';
import { formOf, withForm } from './form';
import { barMap } from './sections';
import { strokesOf } from './notation';
import { accidentalsShown, isPitchName, parsePitch } from './pitch';
import type { Clef, Heard, Key, Pitch, PitchName } from './pitch';
import type { Doc, ItemId, Meter, OpResult } from './types';
import { fail, report } from './report';

type Chord = readonly PitchName[];

const sameList = (a: readonly Chord[], b: readonly Chord[]) =>
  a.length === b.length &&
  a.every((c, i) => c.length === b[i]!.length && c.every((p, j) => p === b[i]![j]));

const cleanChord = (c: readonly unknown[]): PitchName[] => {
  const out: PitchName[] = [];
  for (const p of c) if (isPitchName(p) && !out.includes(p)) out.push(p);
  return out;
};

/** Does any stroke of this list sound a pitch? */
const anyPitch = (list: readonly Chord[]) => list.some((c) => c.length > 0);

/** A group's pitches, one list per stroke (empty lists for unpitched strokes). */
export function pitchesOf(doc: Doc, id: ItemId): PitchName[][] {
  const n = strokesOf(doc, id).length;
  const own = doc.pitches?.[id] ?? [];
  return Array.from({ length: n }, (_, i) => [...(own[i] ?? [])]);
}

/** Has this group any pitch? */
export const hasPitches = (doc: Doc, id: ItemId) => anyPitch(doc.pitches?.[id] ?? []);

/** The document with these pitches for a group (one list per stroke; extra lists are dropped). */
export function setPitches(doc: Doc, id: ItemId, list: readonly (readonly unknown[])[]): Doc {
  const n = strokesOf(doc, id).length;
  if (!n) return doc;
  const next = Array.from({ length: n }, (_, i) => cleanChord(list[i] ?? []));
  if (sameList(next, pitchesOf(doc, id))) return doc;
  const pitches: Record<ItemId, readonly Chord[]> = { ...(doc.pitches ?? {}) };
  if (anyPitch(next)) pitches[id] = next;
  else delete pitches[id];
  return { ...doc, pitches };
}

/** One stroke's pitches set (the rest of the group kept). */
export function setStrokePitches(
  doc: Doc,
  id: ItemId,
  stroke: number,
  chord: readonly unknown[],
): Doc {
  const list = pitchesOf(doc, id);
  if (stroke < 0 || stroke >= list.length) return doc;
  list[stroke] = cleanChord(chord);
  return setPitches(doc, id, list);
}

/** The groups' pitches copied onto new ids (Duplicate): `pairs` = [from, to]. */
export function copyPitches(doc: Doc, pairs: readonly (readonly [ItemId, ItemId])[]): Doc {
  const add: Record<ItemId, readonly Chord[]> = {};
  for (const [from, to] of pairs) {
    const p = doc.pitches?.[from];
    if (p) add[to] = p;
  }
  return Object.keys(add).length ? { ...doc, pitches: { ...(doc.pitches ?? {}), ...add } } : doc;
}

/** Where each stroke of a list begins, in pulses from the group's start. */
const onsets = (strokes: readonly number[]) => {
  const out: number[] = [];
  let a = 0;
  for (const v of strokes) {
    out.push(a);
    a += Math.abs(v);
  }
  return out;
};

/** The pitch list for new strokes, each taking the pitches of the old stroke sounding at its onset. */
function byOnset(
  oldStrokes: readonly number[],
  oldPitches: readonly Chord[],
  newStrokes: readonly number[],
  offset = 0,
): Chord[] {
  const oo = onsets(oldStrokes);
  return onsets(newStrokes).map((a) => {
    const t = a + offset;
    let j = 0;
    while (j + 1 < oo.length && oo[j + 1]! <= t) j++;
    return oldPitches[j] ?? [];
  });
}

/**
 * Pitches follow their strokes (the store's commit, after `carryStrokes`): a group whose strokes
 * are unchanged keeps them; strokes made anew (a resize, a new way to play it) take the pitches
 * of the old stroke sounding where they begin, so a stroke split in two keeps its pitch on both;
 * a split shares them out by time; a merge joins them; new groups keep pitches given with them
 * (a copy, a paste); a removed group takes them along.
 */
export function carryPitches(prev: Doc, next: Doc): Doc {
  const src = next.pitches ?? prev.pitches;
  if (!src || !Object.keys(src).length) return next;
  const before = new Map<ItemId, { n: number; i: number; sound: boolean }>();
  prev.items.forEach((x, i) => before.set(x.id, { n: x.n, i, sound: x.kind === 'sound' }));
  const now = new Set(next.items.map((x) => x.id));
  const out: Record<ItemId, readonly Chord[]> = {};
  const put = (id: ItemId, list: readonly Chord[]) => {
    const n = strokesOf(next, id).length;
    const fitted = Array.from({ length: n }, (_, i) => list[i] ?? []);
    if (anyPitch(fitted)) out[id] = fitted;
  };
  next.items.forEach((x, i) => {
    if (x.kind !== 'sound') return;
    const old = before.get(x.id);
    const newStrokes = strokesOf(next, x.id);
    if (!old) {
      const given = next.pitches?.[x.id];
      if (!out[x.id] && given) put(x.id, given);
      return;
    }
    if (!old.sound) return;
    const mine = src[x.id];
    if (!mine) {
      // longer: groups after it merged into it bring their pitches
      if (x.n > old.n) mergeInto(x.id, old, newStrokes);
      return;
    }
    const oldStrokes = strokesOf(prev, x.id);
    if (x.n === old.n) {
      put(x.id, sameStrokes(oldStrokes, newStrokes) ? mine : byOnset(oldStrokes, mine, newStrokes));
      return;
    }
    if (x.n < old.n) {
      const tail = next.items[i + 1];
      if (tail && tail.kind === 'sound' && !before.has(tail.id) && x.n + tail.n === old.n) {
        // a split: by time, the head's strokes and the tail's
        put(x.id, byOnset(oldStrokes, mine, newStrokes));
        put(tail.id, byOnset(oldStrokes, mine, strokesOf(next, tail.id), x.n));
        return;
      }
      put(x.id, byIndex(mine, newStrokes.length));
      return;
    }
    if (!mergeInto(x.id, old, newStrokes, mine)) put(x.id, byIndex(mine, newStrokes.length));
  });

  function mergeInto(
    id: ItemId,
    old: { n: number; i: number },
    newStrokes: readonly number[],
    mine?: readonly Chord[],
  ): boolean {
    const parts: Chord[] = [...(mine ?? pitchesOf(prev, id))];
    let acc = old.n;
    let any = !!mine;
    for (
      let j = old.i + 1;
      acc < (next.items.find((y) => y.id === id)?.n ?? 0) && j < prev.items.length;
      j++
    ) {
      const y = prev.items[j]!;
      if (now.has(y.id) || y.kind !== 'sound') break;
      const p = pitchesOf(prev, y.id);
      any ||= anyPitch(p);
      parts.push(...p);
      acc += y.n;
    }
    const target = next.items.find((y) => y.id === id)?.n ?? 0;
    if (acc !== target || !any || parts.length !== newStrokes.length) return false;
    put(id, parts);
    return true;
  }

  const prevOut = next.pitches;
  if (
    prevOut &&
    Object.keys(prevOut).length === Object.keys(out).length &&
    Object.entries(out).every(([k, v]) => !!prevOut[k] && sameList(prevOut[k]!, v))
  )
    return next;
  return { ...next, pitches: out };
}

const sameStrokes = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((v, i) => Math.abs(v) === Math.abs(b[i]!));

/** A resized group (its last stroke fitted, or every stroke scaled): pitches kept by place. */
const byIndex = (list: readonly Chord[], n: number): Chord[] =>
  Array.from({ length: n }, (_, i) => list[i] ?? []);

/* ------------------------------------------------------------------ keys and clefs */

/** The key at time t (beats): the last change at or before it, else C major. */
export function keyAt(meter: Meter, t: number): Key {
  let k: Key = { fifths: 0 };
  for (const v of meter.keys ?? [])
    if (v.at <= t + EPS) k = { fifths: v.fifths, ...(v.mode ? { mode: v.mode } : {}) };
  return k;
}

/** The clef at time t (beats), else treble. */
export function clefAt(meter: Meter, t: number): Clef {
  let c: Clef = 'treble';
  for (const v of meter.clefs ?? []) if (v.at <= t + EPS) c = v.clef;
  return c;
}

/** A key from pulse k on (null = take the change there away). One undo step. */
export function setKey(doc: Doc, k: number, key: Key | null): OpResult {
  const g = buildGrid(doc.meter);
  if (k < 0 || k >= g.TS) return { doc, report: fail('out-of-range') };
  if (key && (!Number.isInteger(key.fifths) || key.fifths < -7 || key.fifths > 7))
    return { doc, report: fail('out-of-range') };
  const at = g.times[k]!;
  const f = formOf(doc.meter);
  const rest = (f.keys ?? []).filter((v) => Math.abs(v.at - at) > EPS);
  const keys = key
    ? [
        ...rest,
        { at, fifths: key.fifths, ...(key.mode === 'minor' ? { mode: 'minor' as const } : {}) },
      ]
    : rest;
  const meter = withForm(doc.meter, { ...f, keys });
  if (JSON.stringify(meter.keys ?? []) === JSON.stringify(doc.meter.keys ?? []))
    return { doc, report: fail('no-change') };
  return { doc: { ...doc, meter }, report: report() };
}

/** A clef from pulse k on (null = take the change there away). */
export function setClef(doc: Doc, k: number, clef: Clef | null): OpResult {
  const g = buildGrid(doc.meter);
  if (k < 0 || k >= g.TS) return { doc, report: fail('out-of-range') };
  const at = g.times[k]!;
  const f = formOf(doc.meter);
  const rest = (f.clefs ?? []).filter((v) => Math.abs(v.at - at) > EPS);
  const meter = withForm(doc.meter, { ...f, clefs: clef ? [...rest, { at, clef }] : rest });
  if (JSON.stringify(meter.clefs ?? []) === JSON.stringify(doc.meter.clefs ?? []))
    return { doc, report: fail('no-change') };
  return { doc: { ...doc, meter }, report: report() };
}

/* ------------------------------------------------------------------ the pitched notes */

/** One pitched stroke as the staff and the player will read it. */
export interface PitchedStroke {
  id: ItemId;
  stroke: number;
  /** Its first pulse and its length in pulses. */
  k: number;
  len: number;
  pitches: Pitch[];
  /** The accidental each pitch shows (alter, 0 = natural), or null: the bar's rule applied. */
  shown: (number | null)[];
  key: Key;
  clef: Clef;
  bar: number;
}

/**
 * Every pitched stroke in time order, with the accidentals the usual rule gives them (an
 * accidental lasts to the bar line; the key from its change on). The groundwork the staff, the
 * player and the exports will share.
 */
export function pitchedStrokes(doc: Doc): PitchedStroke[] {
  if (!doc.pitches || !Object.keys(doc.pitches).length) return [];
  const g = buildGrid(doc.meter);
  const bm = barMap(doc.meter);
  const barAt = (k: number) => {
    const t = g.times[k]!;
    const b = Math.min(bm.NB - 1, Math.floor(t + EPS));
    return bm.barOf[b] ?? 0;
  };
  const out: PitchedStroke[] = [];
  let a = 0;
  for (const x of doc.items) {
    const at = a;
    a += x.n;
    if (x.kind !== 'sound' || !doc.pitches[x.id]) continue;
    const strokes = strokesOf(doc, x.id);
    const list = pitchesOf(doc, x.id);
    let k = at;
    strokes.forEach((v, j) => {
      const len = Math.abs(v);
      const ps = (list[j] ?? []).map((n) => parsePitch(n)).filter((p): p is Pitch => !!p);
      if (ps.length) {
        const t = g.times[k]!;
        out.push({
          id: x.id,
          stroke: j,
          k,
          len,
          pitches: ps,
          shown: [],
          key: keyAt(doc.meter, t),
          clef: clefAt(doc.meter, t),
          bar: barAt(k),
        });
      }
      k += len;
    });
  }
  const heard: Heard[] = [];
  out.forEach((s) =>
    s.pitches.forEach((p) => heard.push({ pitch: p, bar: s.bar, fifths: s.key.fifths, at: s.k })),
  );
  const signs = accidentalsShown(heard);
  let i = 0;
  for (const s of out) s.shown = s.pitches.map(() => signs[i++] ?? null);
  return out;
}

/** The pulse nearest time t (helper for callers that hold beats). */
export const pulseAt = (meter: Meter, t: number) => nearestPulse(buildGrid(meter), t);
