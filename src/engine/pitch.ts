/**
 * Pitches (groundwork for the pitched notation layer; docs/pitch-layer.md): spelled pitches,
 * keys, clefs, where a note sits on a five-line staff, which accidentals a bar shows, how a
 * pitch played on a keyboard is spelled in a key, transposition. Pure: no doc, no drawing.
 *
 * A pitch is **spelled** (step + alter + octave), never only a MIDI number: E♭ and D♯ sound the
 * same and are written differently, and a composer's spelling is part of what was written.
 * Octaves are scientific: C4 = middle C = MIDI 60, A4 = 440 Hz.
 */

/** Letters, by step (0 = C … 6 = B). */
export const STEPS = 'CDEFGAB';
/** Semitones above C of each step. */
const SEMI = [0, 2, 4, 5, 7, 9, 11] as const;

/** A spelled pitch: step 0–6 (C–B), alter −2…2 (𝄫 ♭ ♮ ♯ 𝄪), octave (C4 = middle C). */
export interface Pitch {
  step: number;
  alter: number;
  octave: number;
}

/** A pitch as written in files and on the clipboard: "C4", "F#3", "Bb5", "Ebb4", "F##2". */
export type PitchName = string;

export const MIN_OCTAVE = 0;
export const MAX_OCTAVE = 8;

/** Read a pitch: a letter, accidentals (# b x ## bb ♯ ♭ ♮ 𝄪 𝄫, or n for a natural), an octave. */
export function parsePitch(text: string): Pitch | null {
  const m = /^\s*([A-Ga-g])\s*(##|bb|𝄪|𝄫|x|#|b|♯|♭|♮|n)?\s*(-?\d)\s*$/u.exec(text);
  if (!m) return null;
  const step = STEPS.indexOf(m[1]!.toUpperCase());
  const acc = m[2] ?? '';
  const alter =
    acc === '##' || acc === 'x' || acc === '𝄪'
      ? 2
      : acc === '#' || acc === '♯'
        ? 1
        : acc === 'b' || acc === '♭'
          ? -1
          : acc === 'bb' || acc === '𝄫'
            ? -2
            : 0;
  const octave = Number(m[3]);
  if (octave < MIN_OCTAVE || octave > MAX_OCTAVE) return null;
  return { step, alter, octave };
}

const ASCII_ACC: Record<number, string> = { [-2]: 'bb', [-1]: 'b', 0: '', 1: '#', 2: '##' };
const SIGN: Record<number, string> = { [-2]: '𝄫', [-1]: '♭', 0: '♮', 1: '♯', 2: '𝄪' };

/** "Eb4": the name kept in files (plain ASCII, no natural sign). */
export const formatPitch = (p: Pitch): PitchName =>
  `${STEPS[p.step]}${ASCII_ACC[p.alter] ?? ''}${p.octave}`;

/** "E♭4": the name shown to a person. */
export const showPitch = (p: Pitch): string =>
  `${STEPS[p.step]}${p.alter ? SIGN[p.alter] : ''}${p.octave}`;

/** The sign of an accidental (0 = the natural sign). */
export const accidentalSign = (alter: number) => SIGN[alter] ?? '';

/** Is this a pitch name the app can keep? */
export const isPitchName = (s: unknown): s is PitchName =>
  typeof s === 'string' && parsePitch(s) !== null && formatPitch(parsePitch(s)!) === s;

/** MIDI note number (C4 = 60). B♯3 is 60 too, C♭4 is 59. */
export const midiOf = (p: Pitch) => 12 * (p.octave + 1) + SEMI[p.step]! + p.alter;

/** Frequency in Hz (A4 = 440, equal temperament). */
export const freqOf = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

/** Steps above C0: the place on any staff, before the clef says where that is. */
export const diatonicOf = (p: Pitch) => p.octave * 7 + p.step;

/* ------------------------------------------------------------------ clefs and the staff */

/** The two clefs: G on the second line (treble), F on the fourth (bass). */
export type Clef = 'treble' | 'bass';
export const CLEFS: readonly Clef[] = ['treble', 'bass'];

/** The pitch on each clef's middle line: B4 (treble), D3 (bass). */
const MIDDLE: Record<Clef, number> = { treble: 4 * 7 + 6, bass: 3 * 7 + 1 };

/**
 * Where a pitch sits on the staff: steps above the middle line (0 = on it; a line every 2 steps,
 * the five lines at −4 … 4; odd = in a space). Accidentals do not change it.
 */
export const staffStep = (p: Pitch, clef: Clef) => diatonicOf(p) - MIDDLE[clef];

/** The pitch on a line or space of the staff (the inverse of `staffStep`), with the key's sign. */
export function pitchOfStep(step: number, clef: Clef, fifths = 0): Pitch {
  const d = Math.round(step) + MIDDLE[clef];
  const octave = Math.max(MIN_OCTAVE, Math.min(MAX_OCTAVE, Math.floor(d / 7)));
  const letter = ((d % 7) + 7) % 7;
  return { step: letter, alter: keyAlter(fifths, letter), octave };
}

/** Ledger lines a note at this step needs (their steps, beyond ±4: ±6, ±8 …). */
export function ledgerLines(step: number): number[] {
  const out: number[] = [];
  for (let s = 6; s <= step; s += 2) out.push(s);
  for (let s = -6; s >= step; s -= 2) out.push(s);
  return out;
}

/** A single note's stem: up below the middle line, down on it and above (as engraved). */
export const stemUp = (step: number) => step < 0;

/** A chord's stem: away from the note furthest from the middle line (ties: down). */
export function chordStemUp(steps: readonly number[]): boolean {
  if (!steps.length) return true;
  const lo = Math.min(...steps);
  const hi = Math.max(...steps);
  return -lo > hi;
}

/** The clef that suits these pitches best: bass when most of them are under middle C. */
export function suggestClef(pitches: readonly Pitch[]): Clef {
  if (!pitches.length) return 'treble';
  const ms = pitches.map(midiOf).sort((a, b) => a - b);
  const mid = ms[Math.floor((ms.length - 1) / 2)]!;
  return mid < 60 ? 'bass' : 'treble';
}

/* ------------------------------------------------------------------ keys */

/** A key: fifths −7 (7 flats) … 7 (7 sharps), and its mode (only the name depends on it). */
export interface Key {
  fifths: number;
  mode?: 'major' | 'minor';
}
export const MIN_FIFTHS = -7;
export const MAX_FIFTHS = 7;

/** The order sharps and flats are added in: F C G D A E B, and B E A D G C F. */
const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6] as const;
const FLAT_ORDER = [6, 2, 5, 1, 4, 0, 3] as const;

/** What the key signature does to a step: +1, −1 or 0. */
export function keyAlter(fifths: number, step: number): number {
  if (fifths > 0) return SHARP_ORDER.slice(0, fifths).includes(step as never) ? 1 : 0;
  if (fifths < 0) return FLAT_ORDER.slice(0, -fifths).includes(step as never) ? -1 : 0;
  return 0;
}

/**
 * The key signature as drawn: its accidentals in order, each with the staff step it stands on
 * (the standard places: sharps F C G D A E B from the top line down and up, flats B E A D G C F;
 * the bass clef a line lower than the treble).
 */
export function keySignature(fifths: number, clef: Clef): { step: number; alter: number }[] {
  // treble places, steps above the middle line (B4)
  const sharps = [4, 1, 5, 2, -1, 3, 0];
  const flats = [0, 3, -1, 2, -2, 1, -3];
  const shift = clef === 'bass' ? -2 : 0;
  const n = Math.min(7, Math.abs(Math.round(fifths)));
  return fifths > 0
    ? sharps.slice(0, n).map((s) => ({ step: s + shift, alter: 1 }))
    : flats.slice(0, n).map((s) => ({ step: s + shift, alter: -1 }));
}

/** The tonic's letter and alter: the circle of fifths from C (major) or A (minor). */
export function tonicOf(key: Key): { step: number; alter: number } {
  const f = key.fifths + (key.mode === 'minor' ? 3 : 0);
  // F C G D A E B, round and round, one sharp more each time round
  const order = [3, 0, 4, 1, 5, 2, 6];
  const i = f + 1; // C is fifths 0 = index 1 of F C G …
  const step = order[((i % 7) + 7) % 7]!;
  const alter = Math.floor(i / 7);
  return { step, alter };
}

/** "E♭ major", "C♯ minor". */
export function keyName(key: Key): string {
  const t = tonicOf(key);
  return `${STEPS[t.step]}${t.alter ? SIGN[t.alter] : ''} ${key.mode === 'minor' ? 'minor' : 'major'}`;
}

/** "3♭", "2♯", "no sharps or flats": the signature in a few signs. */
export const keySignatureWords = (fifths: number) =>
  fifths === 0 ? 'no sharps or flats' : `${Math.abs(fifths)}${fifths > 0 ? '♯' : '♭'}`;

/* ------------------------------------------------------------------ spelling */

/**
 * How a pitch played on a keyboard (a MIDI number) is written in a key: the key's own notes
 * first; else a sharp in sharp keys and a flat in flat ones; in C the usual choices (C♯ E♭ F♯
 * A♭ B♭). Never a double sharp or flat.
 */
export function spell(midi: number, fifths = 0): Pitch {
  const pc = ((midi % 12) + 12) % 12;
  const octaveOf = (step: number, alter: number) =>
    Math.round((midi - SEMI[step]! - alter) / 12) - 1;
  const options: Pitch[] = [];
  for (let step = 0; step < 7; step++)
    for (const alter of [0, 1, -1]) {
      if ((((SEMI[step]! + alter) % 12) + 12) % 12 === pc)
        options.push({ step, alter, octave: octaveOf(step, alter) });
    }
  const inKey = options.find((p) => keyAlter(fifths, p.step) === p.alter);
  if (inKey) return inKey;
  const plain = options.find((p) => p.alter === 0);
  if (plain) return plain; // a natural against the key (F♮ in G major)
  const want = fifths > 0 ? 1 : fifths < 0 ? -1 : [1, 6].includes(pc) ? 1 : -1; // C♯ F♯ in C
  return options.find((p) => p.alter === want) ?? options[0]!;
}

/** The pitch moved by semitones, spelled again in the key. */
export const transpose = (p: Pitch, semitones: number, fifths = 0): Pitch =>
  spell(midiOf(p) + semitones, fifths);

/** The pitch moved by steps of the key (a third up in the key = 2 steps), the key's alter kept. */
export function transposeInKey(p: Pitch, steps: number, fifths = 0): Pitch {
  const d = diatonicOf(p) + steps;
  const step = ((d % 7) + 7) % 7;
  return { step, alter: keyAlter(fifths, step), octave: Math.floor(d / 7) };
}

/* ------------------------------------------------------------------ accidentals in a bar */

/** A note as the accidental rules see it, in time order (the notes of a chord one after another). */
export interface Heard {
  pitch: Pitch;
  /** The bar it is in (an accidental lasts to the end of its bar). */
  bar: number;
  /** The key there (a key change starts afresh). */
  fifths: number;
  /** The rest of a tied note: never an accidental of its own. */
  tied?: boolean;
  /** Notes sounding together (a chord) share a time: the same number. */
  at?: number;
}

/**
 * Which accidental each note shows (the alter to draw, 0 = a natural sign), or null: the usual
 * rule. The key signature holds for a whole line; an accidental holds for the same step in the
 * same octave until the bar line; a tied note carries its pitch over without a sign (and a note
 * after it in the new bar shows its sign again). Notes in a
 * chord are judged against what held before the chord, so C4 and C♯4 together both show signs.
 */
export function accidentalsShown(notes: readonly Heard[]): (number | null)[] {
  const out: (number | null)[] = [];
  let bar = NaN;
  let fifths = NaN;
  let state = new Map<number, number>();
  let chordAt: number | undefined;
  let before = state;
  notes.forEach((n) => {
    if (n.bar !== bar || n.fifths !== fifths) {
      bar = n.bar;
      fifths = n.fifths;
      state = new Map();
      chordAt = undefined;
    }
    if (n.at === undefined || n.at !== chordAt) {
      before = new Map(state);
      chordAt = n.at;
    }
    const d = diatonicOf(n.pitch);
    const held = before.has(d) ? before.get(d)! : keyAlter(fifths, n.pitch.step);
    if (n.tied) {
      // carried over by its tie: no sign, and (over a bar line) nothing held for later notes
      out.push(null);
      return;
    }
    const sameChordClash = notes.some(
      (o) => o !== n && o.at !== undefined && o.at === n.at && diatonicOf(o.pitch) === d,
    );
    out.push(n.pitch.alter !== held || sameChordClash ? n.pitch.alter : null);
    state.set(d, n.pitch.alter);
  });
  return out;
}

/**
 * How loud a sine at this pitch is played (1 = middle C), so every register reads as equally
 * present (a rough equal-loudness curve: the ear hears low sines as softer and the top as
 * sharper). Used by the pitched layer's voice (audio/voices.ts `playPitch`).
 */
export function pitchLevel(midi: number): number {
  const m = Math.min(108, Math.max(21, midi));
  // below C4: up to ×1.9 at A0; above C5: down to ×0.55 at C8
  if (m < 60) return 1 + 0.9 * ((60 - m) / 39) ** 1.3;
  if (m > 72) return 1 - 0.45 * ((m - 72) / 36);
  return 1;
}
