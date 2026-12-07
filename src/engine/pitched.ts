/**
 * The melody: the pitched notation layer in the document (docs/pitch-layer.md). A voice of its
 * own, like a second instrument in a score: notes in time (`meter.melody`, each [a, b) in beats
 * with its pitches; a chord is one note), independent of the tiles, with key signatures and clefs
 * from a time on (`meter.keys`, `meter.clefs`). All of it rides in `Form`, so every meter op
 * (subdivision, bars added or removed, modulations) snaps, moves or cuts it.
 *
 * Writing is like the tiles: a note of n pulses at the caret; what it covers is replaced, a note
 * cut at its start keeps its head, one that would lose its onset goes (that time is rest).
 */
import { buildGrid, EPS, nearestPulse } from './grid';
import { cleanPitches, formOf, spanAt, withForm } from './form';
import { barMap } from './sections';
import {
  accidentalsShown,
  formatPitch,
  keyAlter,
  MAX_OCTAVE,
  midiOf,
  MIN_OCTAVE,
  parsePitch,
  spell,
  transpose,
  transposeInKey,
} from './pitch';
import type { Clef, Heard, Key, Pitch, PitchName } from './pitch';
import type { Doc, MelodyNote, Meter, OpResult } from './types';
import { fail, report } from './report';

/** A melody note with its pulses. */
export interface PulseNote {
  ka: number;
  kb: number;
  pitches: readonly PitchName[];
  /** Its index in `meter.melody`. */
  i: number;
}

/** The melody in pulses. */
export function melodyOf(meter: Meter): PulseNote[] {
  const g = buildGrid(meter);
  return (meter.melody ?? []).map((v, i) => ({
    ka: nearestPulse(g, v.a),
    kb: nearestPulse(g, v.b),
    pitches: v.pitches,
    i,
  }));
}

/** The note sounding at pulse k (its onset at or before k, its end after), or null. */
export function noteAtPulse(meter: Meter, k: number): PulseNote | null {
  return melodyOf(meter).find((n) => n.ka <= k && n.kb > k) ?? null;
}

/** The note that ends at pulse k (just written before a caret there), or null. */
export function noteEndingAt(meter: Meter, k: number): PulseNote | null {
  return melodyOf(meter).find((n) => n.kb === k) ?? null;
}

/** The melody with these notes (pulses), through `withForm` so it is clean. */
function withNotes(
  doc: Doc,
  notes: readonly { ka: number; kb: number; pitches: readonly string[] }[],
): Doc {
  const g = buildGrid(doc.meter);
  const melody: MelodyNote[] = notes.map((n) => ({
    a: g.times[n.ka]!,
    b: g.times[n.kb]!,
    pitches: n.pitches,
  }));
  const meter = withForm(doc.meter, { ...formOf(doc.meter), melody });
  return { ...doc, meter };
}

const changed = (doc: Doc, next: Doc): OpResult =>
  JSON.stringify(next.meter.melody ?? []) === JSON.stringify(doc.meter.melody ?? [])
    ? { doc, report: fail('no-change') }
    : { doc: next, report: report() };

/** The notes left when [ka, kb) is cleared: a note cut at ka keeps its head, the rest go. */
function cleared(meter: Meter, ka: number, kb: number) {
  const out: { ka: number; kb: number; pitches: readonly string[] }[] = [];
  for (const n of melodyOf(meter)) {
    if (n.kb <= ka || n.ka >= kb) out.push(n);
    else if (n.ka < ka) out.push({ ...n, kb: ka });
  }
  return out;
}

/** Write a note of pulses [ka, kb) with these pitches over whatever was there. */
export function writeMelody(
  doc: Doc,
  ka: number,
  kb: number,
  pitches: readonly string[],
): OpResult {
  const g = buildGrid(doc.meter);
  const clean = sortPitches(cleanPitches(pitches));
  if (!Number.isInteger(ka) || !Number.isInteger(kb) || ka < 0 || kb > g.TS || kb <= ka)
    return { doc, report: fail('out-of-range') };
  if (!clean.length) return { doc, report: fail('nothing-selected') };
  const notes = [...cleared(doc.meter, ka, kb), { ka, kb, pitches: clean }].sort(
    (x, y) => x.ka - y.ka,
  );
  return changed(doc, withNotes(doc, notes));
}

/** Clear [ka, kb) of the melody (it becomes rest). */
export function eraseMelody(doc: Doc, ka: number, kb: number): OpResult {
  const g = buildGrid(doc.meter);
  if (ka < 0 || kb > g.TS || kb <= ka) return { doc, report: fail('out-of-range') };
  return changed(doc, withNotes(doc, cleared(doc.meter, ka, kb)));
}

/** Add a pitch to the note at pulse k (a chord), or take it away when it is there already. */
export function togglePitchAt(doc: Doc, k: number, pitch: string): OpResult {
  const n = noteAtPulse(doc.meter, k);
  const p = parsePitch(pitch);
  if (!n || !p) return { doc, report: fail('nothing-selected') };
  const name = formatPitch(p);
  const has = n.pitches.includes(name);
  if (has && n.pitches.length === 1) return { doc, report: fail('no-change') };
  const pitches = has ? n.pitches.filter((x) => x !== name) : sortPitches([...n.pitches, name]);
  const notes = melodyOf(doc.meter).map((m) => (m.i === n.i ? { ...m, pitches } : m));
  return changed(doc, withNotes(doc, notes));
}

/** Low to high (by sound, then by name). */
export function sortPitches(list: readonly string[]): string[] {
  const midi = (s: string) => {
    const p = parsePitch(s);
    return p ? 12 * (p.octave + 1) + [0, 2, 4, 5, 7, 9, 11][p.step]! + p.alter : 0;
  };
  return [...list].sort((a, b) => midi(a) - midi(b) || a.localeCompare(b));
}

/** How a pitch moves: steps in the key, semitones, or octaves. */
export type PitchMove = { by: 'step' | 'semitone' | 'octave'; n: number };

/** One pitch moved (in the key at its time for steps), or null when it would leave the range. */
export function movePitch(p: Pitch, move: PitchMove, fifths: number): Pitch | null {
  const q =
    move.by === 'step'
      ? transposeInKey(p, move.n, fifths)
      : move.by === 'octave'
        ? { ...p, octave: p.octave + move.n }
        : Math.abs(move.n) === 1
          ? chromaticStep(p, move.n, fifths)
          : transpose(p, move.n, fifths);
  return q.octave < MIN_OCTAVE || q.octave > MAX_OCTAVE ? null : q;
}

/**
 * A semitone up or down as a writer means it: to a note of the key when it is one (E → F,
 * F♯ → G in C), else the same letter with a sharp going up, a flat going down (D → D♯, D → D♭).
 */
function chromaticStep(p: Pitch, n: number, fifths: number): Pitch {
  const midi = midiOf(p) + n;
  const inKey = spell(midi, fifths);
  if (inKey.alter === keyAlter(fifths, inKey.step)) return inKey;
  const alter = p.alter + n;
  if (Math.abs(alter) <= 1) return { ...p, alter };
  return transpose(p, n, fifths);
}

/**
 * Move the pitches of the notes that begin in [ka, kb) (or the one note sounding at ka when the
 * stretch is empty): steps in the key there, semitones (spelled for the key), or octaves.
 */
export function moveMelody(doc: Doc, ka: number, kb: number, move: PitchMove): OpResult {
  const g = buildGrid(doc.meter);
  const notes = melodyOf(doc.meter);
  const at = noteAtPulse(doc.meter, ka);
  const pick = (n: PulseNote) => (kb > ka ? n.ka >= ka && n.ka < kb : at?.i === n.i);
  let moved = false;
  let refused = false;
  const out = notes.map((n) => {
    if (!pick(n)) return n;
    const fifths = keyAt(doc.meter, g.times[n.ka]!).fifths;
    const pitches = n.pitches.map((s) => {
      const p = parsePitch(s);
      const q = p && movePitch(p, move, fifths);
      if (!q) refused = true;
      return q ? formatPitch(q) : s;
    });
    moved = true;
    return { ...n, pitches: sortPitches(pitches) };
  });
  if (!moved) return { doc, report: fail('nothing-selected') };
  if (refused) return { doc, report: fail('out-of-range') };
  return changed(doc, withNotes(doc, out));
}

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

/* ------------------------------------------------------------------ the notes as written */

/** A note value on the staff: a piece of a melody note (tied to the next), or a rest. */
export interface StaffNote {
  /** First pulse and length in pulses. */
  k: number;
  len: number;
  /**
   * Its written value, as written music counts it (a beat is a quarter): −2 whole, −1 half,
   * 0 quarter, 1 eighth, 2 sixteenth, 3 thirty-second.
   */
  vt: number;
  dotted: boolean;
  /** Inside a tuplet beat (3, 5, 6 or 7 pulses to the beat): that number; else 0. */
  tuplet: number;
  rest: boolean;
  /** The pitches (none for a rest), low to high. */
  pitches: Pitch[];
  /** The sign each pitch shows (alter, 0 = natural) or null. */
  shown: (number | null)[];
  /** Tied to the next piece of the same note. */
  tie: boolean;
  /** The first piece of its note (where it is struck). */
  head: boolean;
  /** Index of its melody note (-1 for a rest). */
  note: number;
  /** The beat it begins in (beams stay inside a beat). */
  beat: number;
  key: Key;
  clef: Clef;
  bar: number;
}

/** How a beat of d pulses is written: the value of its pulse (`vt`), and its tuplet. */
const BEAT_UNIT: Record<number, { vt: number; tuplet: number }> = {
  1: { vt: 0, tuplet: 0 },
  2: { vt: 1, tuplet: 0 },
  3: { vt: 1, tuplet: 3 },
  4: { vt: 2, tuplet: 0 },
  5: { vt: 2, tuplet: 5 },
  6: { vt: 2, tuplet: 6 },
  7: { vt: 2, tuplet: 7 },
  8: { vt: 3, tuplet: 0 },
};
/** Values inside a beat, in pulses: how many steps longer than the pulse, dotted. */
const IN_BEAT: [number, number, boolean][] = [
  [8, 3, false],
  [6, 2, true],
  [4, 2, false],
  [3, 1, true],
  [2, 1, false],
  [1, 0, false],
];

/** A value as written: [k, k + len) pulses, `vt` as in `StaffNote`, dotted, its tuplet. */
export interface WrittenValue {
  k: number;
  len: number;
  vt: number;
  dotted: boolean;
  tuplet: number;
}

/**
 * How written music counts [k0, k1) (a beat is a quarter): beat by beat, whole beats joined
 * when `join` (a note's, not rests), inside a beat the fewest plain or dotted values of its
 * pulse. Shared by the melody's staff and, when a melody is there, the drum staff.
 */
export function writtenValues(
  meter: Meter,
): (k0: number, k1: number, join: boolean) => WrittenValue[] {
  const g = buildGrid(meter);
  const bm = barMap(meter);
  const beatOf = (k: number) => {
    let lo = 0;
    let hi = g.NB - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (g.pre[mid]! <= k) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  // the size of beat b's bar and b's place in it
  const barSize = (b: number) => {
    const bar = bm.barOf[b] ?? 0;
    return (bm.barStarts[bar + 1] ?? bm.NB) - bm.barStarts[bar]!;
  };
  const inBar = (b: number) => b - bm.barStarts[bm.barOf[b] ?? 0]!;
  const sameBar = (b: number, c: number) => c < g.NB && bm.barOf[b] === bm.barOf[c];
  /** Pulses in beat b when it is divided in two, four or eight (a half beat is whole pulses). */
  const binary = (b: number) => {
    const d = (g.pre[b + 1] ?? g.TS) - g.pre[b]!;
    return d === 2 || d === 4 || d === 8 ? d : 0;
  };
  const values = (k0: number, k1: number, join: boolean) => {
    const out: WrittenValue[] = [];
    let k = k0;
    while (k < k1) {
      const b = beatOf(k);
      const s0 = g.pre[b]!;
      const e0 = g.pre[b + 1] ?? g.TS;
      const d1 = sameBar(b, b + 1) ? binary(b + 1) : 0;
      // on the beat, a beat and a half: a dotted quarter (not a quarter tied to an eighth)
      if (join && k === s0 && d1 && k1 === e0 + d1 / 2) {
        out.push({ k, len: k1 - k, vt: 0, dotted: true, tuplet: 0 });
        k = k1;
        continue;
      }
      // off the beat, half a beat to half a beat: a quarter across the beat (an eighth, a
      // quarter, an eighth), but not across the middle of a bar of four
      const d0 = binary(b);
      if (
        join &&
        d0 &&
        d1 &&
        k === s0 + d0 / 2 &&
        k1 === e0 + d1 / 2 &&
        !(barSize(b) === 4 && inBar(b + 1) === 2)
      ) {
        out.push({ k, len: k1 - k, vt: 0, dotted: false, tuplet: 0 });
        k = k1;
        continue;
      }
      if (k === s0 && e0 <= k1) {
        // whole beats: a quarter, or joined into a half, a dotted half, a whole
        let n = 1;
        if (join) while (b + n < g.NB && g.pre[b + n + 1]! <= k1 && n < 4) n++;
        // two empty beats on the half of a bar of four: a half rest
        else if (
          barSize(b) === 4 &&
          inBar(b) % 2 === 0 &&
          sameBar(b, b + 1) &&
          (g.pre[b + 2] ?? Infinity) <= k1
        )
          n = 2;
        out.push({
          k,
          len: g.pre[b + n]! - k,
          vt: n === 4 ? -2 : n >= 2 ? -1 : 0,
          dotted: n === 3,
          tuplet: 0,
        });
        k = g.pre[b + n]!;
        continue;
      }
      // part of a beat: the fewest plain or dotted values of its pulse
      const d = e0 - s0;
      const unit = BEAT_UNIT[d] ?? { vt: 2, tuplet: d };
      const end = Math.min(k1, e0);
      let left = end - k;
      while (left > 0) {
        const [n, steps, dotted] = IN_BEAT.find(([n]) => n <= left)!;
        out.push({ k, len: n, vt: unit.vt - steps, dotted, tuplet: unit.tuplet });
        k += n;
        left -= n;
      }
    }
    return out;
  };
  return values;
}

/**
 * The melody as written, as written music counts it: a beat is a quarter, so a pulse is an
 * eighth at 2:1, a sixteenth at 4:1, an eighth of a triplet at 3:1 (5, 6, 7: sixteenths of a
 * tuplet), a thirty-second at 8:1. Inside a beat a note takes the fewest plain or dotted values;
 * whole beats join (half, dotted half, whole); a note is tied over the beat lines it crosses
 * part-way, over bar lines always, at every beat where `tied` says. The time between notes is
 * rests, beat by beat. Accidentals by the usual rule (to the bar line; a tied note shows none).
 * Cached.
 */
export function staffNotes(doc: Doc): StaffNote[] {
  const hit = staffCache.get(doc.meter);
  if (hit) return hit;
  const meter = doc.meter;
  const g = buildGrid(meter);
  const bm = barMap(meter);
  const beatOf = (k: number) => {
    let lo = 0;
    let hi = g.NB - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (g.pre[mid]! <= k) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  const barAt = (k: number) => bm.barOf[Math.min(bm.NB - 1, beatOf(k))] ?? 0;
  const out: StaffNote[] = [];
  const piece = (
    k: number,
    len: number,
    rest: boolean,
    pitches: Pitch[],
    note: number,
    head: boolean,
    value: { vt: number; dotted: boolean; tuplet: number },
  ): StaffNote => {
    const t = g.times[k]!;
    return {
      k,
      len,
      ...value,
      rest,
      pitches,
      shown: [],
      tie: false,
      head,
      note,
      beat: beatOf(k),
      key: keyAt(meter, t),
      clef: clefAt(meter, t),
      bar: barAt(k),
    };
  };
  const values = writtenValues(meter);
  const rests = (k0: number, k1: number) => {
    for (const v of values(k0, k1, false)) out.push(piece(v.k, v.len, true, [], -1, true, v));
  };
  let last = 0;
  for (const n of melodyOf(meter)) {
    if (n.ka > last) rests(last, n.ka);
    const t0 = g.times[n.ka]!;
    const cuts = [n.ka];
    // written music never lets a note cross a bar line: it is tied over it (always, unlike the
    // drum layer, whose notes follow the tiles); `tied` stretches cut at beat lines too
    if (spanAt(meter, 'tied', t0)) {
      for (let b = beatOf(n.ka) + 1; b < g.NB && g.pre[b]! < n.kb; b++) cuts.push(g.pre[b]!);
    } else {
      for (const b of bm.barStarts) if (g.pre[b]! > n.ka && g.pre[b]! < n.kb) cuts.push(g.pre[b]!);
    }
    cuts.push(n.kb);
    const pitches = n.pitches.map((s) => parsePitch(s)).filter((p): p is Pitch => !!p);
    const mine: StaffNote[] = [];
    for (let c = 0; c + 1 < cuts.length; c++)
      for (const v of values(cuts[c]!, cuts[c + 1]!, true))
        mine.push(piece(v.k, v.len, false, pitches, n.i, v.k === n.ka, v));
    mine.forEach((m, i) => (m.tie = i < mine.length - 1));
    out.push(...mine);
    last = n.kb;
  }
  if (last < g.TS) rests(last, g.TS);
  // accidentals
  const heard: Heard[] = [];
  const owners: StaffNote[] = [];
  for (const s of out) {
    if (s.rest) continue;
    for (const p of s.pitches) {
      heard.push({ pitch: p, bar: s.bar, fifths: s.key.fifths, at: s.k, tied: !s.head });
      owners.push(s);
    }
  }
  const signs = accidentalsShown(heard);
  signs.forEach((v, i) => owners[i]!.shown.push(v));
  staffCache.set(meter, out);
  return out;
}

const staffCache = new WeakMap<Meter, StaffNote[]>();

/** The pulse nearest time t (helper for callers that hold beats). */
export const pulseAt = (meter: Meter, t: number) => nearestPulse(buildGrid(meter), t);

/** Is the melody's staff shown anywhere in [a, b) (beats)? `mode` as for the drum layer's notes. */
export function melodyOver(doc: Doc, mode: 'set' | 'all' | 'off', a: number, b: number): boolean {
  if (mode === 'all') return true;
  if (mode === 'off') return false;
  return (doc.meter.melodyStaves ?? []).some((s) => s.a < b - EPS && s.b > a + EPS);
}

/** The stretches of [a, b) (beats) where the melody's staff is shown. */
export function melodySpans(
  doc: Doc,
  mode: 'set' | 'all' | 'off',
  a: number,
  b: number,
): { a: number; b: number }[] {
  if (mode === 'off') return [];
  if (mode === 'all') return [{ a, b }];
  return (doc.meter.melodyStaves ?? [])
    .map((s) => ({ a: Math.max(s.a, a), b: Math.min(s.b, b) }))
    .filter((s) => s.b > s.a + EPS);
}

/**
 * The melody in words (screen readers, tests): each note as its pitches and pulses, rests in
 * brackets: "C5:2 E5+G5:2 (2) F#5:3".
 */
export function melodyText(meter: Meter): string {
  const out: string[] = [];
  let at = 0;
  for (const n of melodyOf(meter)) {
    if (n.ka > at) out.push(`(${n.ka - at})`);
    out.push(`${n.pitches.join('+')}:${n.kb - n.ka}`);
    at = n.kb;
  }
  return out.join(' ');
}

/* ------------------------------------------------------------------ the clipboard */

/** Notes copied: their places in pulses from the copy's start, and its length. */
export interface MelodyClip {
  len: number;
  notes: { at: number; n: number; pitches: readonly PitchName[] }[];
}

/** The notes that begin in [ka, kb) (cut at kb), as a clip of length kb − ka. */
export function sliceMelody(meter: Meter, ka: number, kb: number): MelodyClip {
  const notes = melodyOf(meter)
    .filter((n) => n.ka >= ka && n.ka < kb)
    .map((n) => ({ at: n.ka - ka, n: Math.min(n.kb, kb) - n.ka, pitches: [...n.pitches] }));
  return { len: Math.max(0, kb - ka), notes };
}

/**
 * Write a clip at pulse k: the stretch it covers is cleared first (a pasted rest is a rest), its
 * notes written in their places; what would pass the end of the piece is cut there.
 */
export function pasteMelody(doc: Doc, k: number, clip: MelodyClip): OpResult {
  const g = buildGrid(doc.meter);
  const end = Math.min(g.TS, k + clip.len);
  if (k < 0 || k >= g.TS || end <= k) return { doc, report: fail('out-of-range') };
  const kept = cleared(doc.meter, k, end);
  const added = clip.notes
    .filter((v) => k + v.at < end)
    .map((v) => ({
      ka: k + v.at,
      kb: Math.min(end, k + v.at + v.n),
      pitches: sortPitches(cleanPitches(v.pitches)),
    }))
    .filter((v) => v.kb > v.ka && v.pitches.length);
  return changed(
    doc,
    withNotes(
      doc,
      [...kept, ...added].sort((x, y) => x.ka - y.ka),
    ),
  );
}

/** A clip as text, as the melody line reads: "C5:2 E5+G5:2 (2)". */
export function formatMelodyClip(clip: MelodyClip): string {
  const out: string[] = [];
  let at = 0;
  for (const v of clip.notes) {
    if (v.at > at) out.push(`(${v.at - at})`);
    out.push(`${v.pitches.join('+')}:${v.n}`);
    at = v.at + v.n;
  }
  if (clip.len > at) out.push(`(${clip.len - at})`);
  return out.join(' ');
}

/** Read a clip back from its text (null when it is not one). */
export function parseMelodyClip(text: string): MelodyClip | null {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  const notes: MelodyClip['notes'] = [];
  let at = 0;
  for (const w of words) {
    const rest = /^\((\d+)\)$/.exec(w);
    if (rest) {
      at += Number(rest[1]);
      continue;
    }
    const m = /^([^:]+):(\d+)$/.exec(w);
    if (!m) return null;
    const pitches = m[1]!.split('+');
    const n = Number(m[2]);
    if (!n || !pitches.every((p) => parsePitch(p))) return null;
    notes.push({ at, n, pitches: pitches.map((p) => formatPitch(parsePitch(p)!)) });
    at += n;
  }
  return notes.length ? { len: at, notes } : null;
}
