import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  accidentalsShown,
  chordStemUp,
  formatPitch,
  freqOf,
  isPitchName,
  keyAlter,
  keyName,
  keySignature,
  ledgerLines,
  midiOf,
  parsePitch,
  showPitch,
  spell,
  staffStep,
  stemUp,
  suggestClef,
  transpose,
  transposeInKey,
  pitchLevel,
} from '../pitch';
import type { Heard, Pitch } from '../pitch';

const P = (s: string) => parsePitch(s)!;

describe('spelled pitches', () => {
  it('reads and writes names', () => {
    expect(P('C4')).toEqual({ step: 0, alter: 0, octave: 4 });
    expect(P('eb4')).toEqual({ step: 2, alter: -1, octave: 4 });
    expect(P('F♯3')).toEqual({ step: 3, alter: 1, octave: 3 });
    expect(P('Gx5').alter).toBe(2);
    expect(P('Bbb2').alter).toBe(-2);
    expect(parsePitch('H4')).toBeNull();
    expect(parsePitch('C9')).toBeNull();
    expect(formatPitch(P('E♭4'))).toBe('Eb4');
    expect(showPitch(P('Eb4'))).toBe('E♭4');
    expect(isPitchName('F#3')).toBe(true);
    expect(isPitchName('f#3')).toBe(false); // files keep the one spelling
  });

  it('sounds: MIDI and frequency', () => {
    expect(midiOf(P('C4'))).toBe(60);
    expect(midiOf(P('A4'))).toBe(69);
    expect(midiOf(P('B#3'))).toBe(60);
    expect(midiOf(P('Cb4'))).toBe(59);
    expect(freqOf(69)).toBeCloseTo(440);
    expect(freqOf(60)).toBeCloseTo(261.63, 1);
  });
});

describe('the staff', () => {
  it('places notes by clef: steps above the middle line', () => {
    expect(staffStep(P('B4'), 'treble')).toBe(0);
    expect(staffStep(P('E4'), 'treble')).toBe(-4); // bottom line
    expect(staffStep(P('F5'), 'treble')).toBe(4); // top line
    expect(staffStep(P('C4'), 'treble')).toBe(-6); // one ledger line below
    expect(staffStep(P('D3'), 'bass')).toBe(0);
    expect(staffStep(P('C4'), 'bass')).toBe(6); // one ledger line above
    expect(staffStep(P('G2'), 'bass')).toBe(-4);
    expect(staffStep(P('F#5'), 'treble')).toBe(staffStep(P('F5'), 'treble'));
  });
  it('ledger lines and stems', () => {
    expect(ledgerLines(-6)).toEqual([-6]);
    expect(ledgerLines(-7)).toEqual([-6]);
    expect(ledgerLines(9)).toEqual([6, 8]);
    expect(ledgerLines(3)).toEqual([]);
    expect(stemUp(-1)).toBe(true);
    expect(stemUp(0)).toBe(false);
    expect(chordStemUp([-5, 1])).toBe(true);
    expect(chordStemUp([-1, 5])).toBe(false);
  });
  it('suggests the clef', () => {
    expect(suggestClef(['C3', 'G3', 'E4'].map(P))).toBe('bass');
    expect(suggestClef(['C4', 'G4', 'E5'].map(P))).toBe('treble');
  });
});

describe('keys', () => {
  it('names keys from the circle of fifths', () => {
    expect(keyName({ fifths: 0 })).toBe('C major');
    expect(keyName({ fifths: -3 })).toBe('E♭ major');
    expect(keyName({ fifths: -3, mode: 'minor' })).toBe('C minor');
    expect(keyName({ fifths: 6 })).toBe('F♯ major');
    expect(keyName({ fifths: 7 })).toBe('C♯ major');
    expect(keyName({ fifths: -7 })).toBe('C♭ major');
    expect(keyName({ fifths: 4, mode: 'minor' })).toBe('C♯ minor');
  });
  it('knows what each signature alters', () => {
    expect(keyAlter(2, 3)).toBe(1); // F♯ in D
    expect(keyAlter(2, 0)).toBe(1); // C♯ in D
    expect(keyAlter(2, 4)).toBe(0);
    expect(keyAlter(-1, 6)).toBe(-1); // B♭ in F
    expect(keyAlter(-1, 2)).toBe(0);
  });
  it('draws signatures in their standard places', () => {
    expect(keySignature(2, 'treble')).toEqual([
      { step: 4, alter: 1 }, // F5, top line
      { step: 1, alter: 1 }, // C5
    ]);
    expect(keySignature(-3, 'treble').map((a) => a.step)).toEqual([0, 3, -1]); // B E A
    expect(keySignature(1, 'bass')).toEqual([{ step: 2, alter: 1 }]); // F3, fourth line
    expect(keySignature(0, 'treble')).toEqual([]);
  });
});

describe('spelling what is played', () => {
  it('in the key first, then sharps or flats by the key', () => {
    expect(formatPitch(spell(63, -3))).toBe('Eb4'); // E♭ major
    expect(formatPitch(spell(63, 4))).toBe('D#4'); // E major
    expect(formatPitch(spell(66, 0))).toBe('F#4');
    expect(formatPitch(spell(70, 0))).toBe('Bb4');
    expect(formatPitch(spell(65, 1))).toBe('F4'); // F♮ in G, not E♯
    expect(formatPitch(spell(60, 7))).toBe('B#3'); // C♯ major has B♯
    expect(formatPitch(spell(71, -7))).toBe('Cb5');
  });
  it('always sounds what was played', () => {
    fc.assert(
      fc.property(fc.integer({ min: 21, max: 108 }), fc.integer({ min: -7, max: 7 }), (m, f) => {
        const p = spell(m, f);
        return midiOf(p) === m && Math.abs(p.alter) <= 1;
      }),
    );
  });
  it('transposes, by semitones or by steps of the key', () => {
    expect(formatPitch(transpose(P('C4'), 3, -3))).toBe('Eb4');
    expect(formatPitch(transposeInKey(P('C4'), 2, -3))).toBe('Eb4'); // a third up in E♭
    expect(formatPitch(transposeInKey(P('B4'), 1, 0))).toBe('C5');
    expect(formatPitch(transposeInKey(P('C4'), -1, 2))).toBe('B3');
  });
});

describe('accidentals in a bar', () => {
  const h = (s: string, bar = 0, fifths = 0, more: Partial<Heard> = {}): Heard => ({
    pitch: P(s),
    bar,
    fifths,
    ...more,
  });
  it('an accidental holds to the bar line, the key for the whole line', () => {
    expect(accidentalsShown([h('F#4'), h('F#4'), h('F4'), h('F#4', 1)])).toEqual([1, null, 0, 1]);
    // in G major F♯ needs nothing, F♮ a natural
    expect(accidentalsShown([h('F#4', 0, 1), h('F4', 0, 1), h('F4', 0, 1)])).toEqual([
      null,
      0,
      null,
    ]);
    // another octave is another note
    expect(accidentalsShown([h('C#4'), h('C#5')])).toEqual([1, 1]);
  });
  it('a key change starts afresh', () => {
    expect(accidentalsShown([h('Bb4', 0, 0), h('Bb4', 0, -1)])).toEqual([-1, null]);
  });
  it('a tie carries the pitch over the bar line without a sign; the next note shows it again', () => {
    expect(accidentalsShown([h('G#4', 0), h('G#4', 1, 0, { tied: true }), h('G#4', 1)])).toEqual([
      1,
      null,
      1,
    ]);
  });
  it('notes of one chord are judged together', () => {
    expect(accidentalsShown([h('C4', 0, 0, { at: 1 }), h('C#4', 0, 0, { at: 1 })])).toEqual([0, 1]);
    expect(accidentalsShown([h('E4', 0, 0, { at: 1 }), h('G#4', 0, 0, { at: 1 })])).toEqual([
      null,
      1,
    ]);
  });
  it('every note shown sounds as written (a property)', () => {
    // after the signs are applied, reading the bar back gives the same alters
    const steps: Pitch[] = ['C4', 'D4', 'E4', 'F4', 'G4'].map(P);
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.integer({ min: 0, max: 4 }), fc.integer({ min: -1, max: 1 })), {
          maxLength: 12,
        }),
        fc.integer({ min: -3, max: 3 }),
        (seq, fifths) => {
          const notes = seq.map(([i, a]) => h(formatPitch({ ...steps[i]!, alter: a }), 0, fifths));
          const shown = accidentalsShown(notes);
          const held = new Map<number, number>();
          return notes.every((n, i) => {
            const s = shown[i];
            const alter = s ?? held.get(n.pitch.step) ?? keyAlter(fifths, n.pitch.step);
            held.set(n.pitch.step, alter);
            return alter === n.pitch.alter;
          });
        },
      ),
    );
  });
});

describe('pitchLevel (the sine voice levelled across registers)', () => {
  it('is 1 around the middle, louder low, softer high, and smooth', () => {
    expect(pitchLevel(60)).toBe(1);
    expect(pitchLevel(72)).toBe(1);
    expect(pitchLevel(36)).toBeGreaterThan(1.2);
    expect(pitchLevel(96)).toBeLessThan(0.8);
    for (let m = 21; m < 108; m++)
      expect(Math.abs(pitchLevel(m + 1) - pitchLevel(m))).toBeLessThan(0.06);
  });
});
