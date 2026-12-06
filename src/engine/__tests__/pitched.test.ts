import { describe, expect, it } from 'vitest';
import { formatPitch, parsePitch } from '../pitch';
import { checkInvariants, docFrom, makeMeter } from '../doc';
import { setSubdivision, appendBars, prependBars } from '../ops/meter';
import { insertBars, removeBars } from '../ops/bars';
import {
  clefAt,
  eraseMelody,
  keyAt,
  melodyOf,
  moveMelody,
  movePitch,
  noteAtPulse,
  setClef,
  setKey,
  staffNotes,
  togglePitchAt,
  writeMelody,
} from '../pitched';
import type { Doc } from '../types';

// 4 beats × 2 bars of 4 pulses (32 pulses), nothing written
const doc0 = () => docFrom(makeMeter(4, 2, 4), ['|']);
const notes = (d: Doc) => melodyOf(d.meter).map((n) => [n.ka, n.kb, n.pitches.join('+')]);
const w = (d: Doc, ka: number, kb: number, ...p: string[]) => writeMelody(d, ka, kb, p).doc;

describe('the melody: writing like the tiles', () => {
  it('writes notes in time, independent of the tiles', () => {
    let d = w(doc0(), 0, 4, 'C4');
    d = w(d, 4, 6, 'Eb4');
    d = w(d, 8, 12, 'G4', 'C4');
    expect(notes(d)).toEqual([
      [0, 4, 'C4'],
      [4, 6, 'Eb4'],
      [8, 12, 'C4+G4'],
    ]);
    expect(d.items).toEqual(doc0().items);
    expect(checkInvariants(d)).toEqual([]);
  });

  it('a note written over others: the one cut at its start keeps its head, the rest go', () => {
    let d = w(doc0(), 0, 8, 'C4');
    d = w(d, 8, 12, 'D4');
    d = w(d, 12, 16, 'E4');
    d = w(d, 4, 10, 'F4');
    expect(notes(d)).toEqual([
      [0, 4, 'C4'],
      [4, 10, 'F4'],
      [12, 16, 'E4'],
    ]);
    expect(notes(eraseMelody(d, 2, 13).doc)).toEqual([[0, 2, 'C4']]);
    expect(writeMelody(d, 4, 10, ['F4']).report.ok).toBe(false); // no change
    expect(writeMelody(d, 30, 34, ['C4']).report.ok).toBe(false); // past the end
    expect(writeMelody(d, 0, 2, ['H2']).report.ok).toBe(false); // nothing readable
  });

  it('chords: a pitch added to the note, or taken away', () => {
    let d = w(doc0(), 0, 4, 'E4');
    d = togglePitchAt(d, 2, 'C4').doc;
    d = togglePitchAt(d, 0, 'G4').doc;
    expect(noteAtPulse(d.meter, 3)?.pitches).toEqual(['C4', 'E4', 'G4']);
    d = togglePitchAt(d, 0, 'E4').doc;
    expect(noteAtPulse(d.meter, 0)?.pitches).toEqual(['C4', 'G4']);
  });

  it('moves pitches by step in the key, by semitone, by octave', () => {
    let d = setKey(doc0(), 0, { fifths: -3 }).doc; // E♭ major
    d = w(d, 0, 4, 'Eb4');
    d = w(d, 4, 8, 'G4');
    const up = moveMelody(d, 0, 0, { by: 'step', n: 1 }).doc;
    expect(notes(up)[0]).toEqual([0, 4, 'F4']);
    const both = moveMelody(d, 0, 8, { by: 'step', n: 1 }).doc;
    expect(notes(both).map((n) => n[2])).toEqual(['F4', 'Ab4']);
    expect(notes(moveMelody(d, 4, 4, { by: 'semitone', n: 1 }).doc)[1]![2]).toBe('Ab4');
    expect(notes(moveMelody(d, 0, 0, { by: 'semitone', n: -1 }).doc)[0]![2]).toBe('D4');
    expect(notes(moveMelody(d, 0, 0, { by: 'octave', n: -1 }).doc)[0]![2]).toBe('Eb3');
    expect(moveMelody(d, 0, 0, { by: 'octave', n: 9 }).report.ok).toBe(false);
  });
});

describe('the melody rides with the meter', () => {
  const base = () => w(w(doc0(), 0, 4, 'C4'), 16, 20, 'G4'); // bar 1 beat 1, bar 2 beat 1

  it('a subdivision change keeps its times', () => {
    const d = setSubdivision(base(), [0, 1, 2, 3, 4, 5, 6, 7], 3).doc;
    expect(d.meter.melody?.map((n) => [n.a, n.b])).toEqual([
      [0, 1],
      [4, 5],
    ]);
  });

  it('bars added before move it; bars removed cut it', () => {
    expect(prependBars(base(), 1).doc.meter.melody?.map((n) => n.a)).toEqual([4, 8]);
    expect(insertBars(base(), 1, 1).doc.meter.melody?.map((n) => n.a)).toEqual([0, 8]);
    expect(appendBars(base(), 1).doc.meter.melody?.map((n) => n.a)).toEqual([0, 4]);
    const cut = removeBars(base(), 1, 1).doc;
    expect(cut.meter.melody?.map((n) => [n.a, n.b])).toEqual([[0, 1]]);
    expect(checkInvariants(cut)).toEqual([]);
  });
});

describe('keys and clefs', () => {
  it('hold from their change on; a change to what already holds is no change', () => {
    let d = setKey(doc0(), 0, { fifths: -3 }).doc;
    d = setKey(d, 16, { fifths: 2 }).doc;
    d = setClef(d, 16, 'bass').doc;
    expect(keyAt(d.meter, 3.9)).toEqual({ fifths: -3 });
    expect(keyAt(d.meter, 4)).toEqual({ fifths: 2 });
    expect(clefAt(d.meter, 2)).toBe('treble');
    expect(clefAt(d.meter, 6)).toBe('bass');
    expect(setKey(d, 8, { fifths: -3 }).report.ok).toBe(false);
    expect(setKey(doc0(), 0, { fifths: 0 }).report.ok).toBe(false);
    expect(setKey(doc0(), 0, { fifths: 9 }).report.ok).toBe(false);
    expect(checkInvariants(d)).toEqual([]);
  });

  it('ride with every meter op (one inside a cut moves to the cut)', () => {
    let d = setKey(doc0(), 16, { fifths: 2 }).doc;
    d = setClef(d, 16, 'bass').doc;
    expect(prependBars(d, 1).doc.meter.keys).toEqual([{ at: 8, fifths: 2 }]);
    expect(insertBars(d, 1, 1).doc.meter.clefs).toEqual([{ at: 8, clef: 'bass' }]);
    const cut = removeBars(insertBars(d, 2, 1).doc, 1, 1).doc;
    expect(cut.meter.keys).toEqual([{ at: 4, fifths: 2 }]);
  });
});

describe('the staff notes', () => {
  it('values, rests at the beats, ties where asked, accidentals to the bar line', () => {
    let d = w(doc0(), 0, 2, 'F#4'); // a quarter (2 eighths)
    d = w(d, 2, 3, 'F#4'); // the sign holds: none
    d = w(d, 4, 9, 'F4'); // natural; 5 pulses = dotted quarter + quarter, tied
    d = w(d, 16, 17, 'F#4'); // a new bar: the sign again
    const s = staffNotes(d);
    const sung = s.filter((n) => !n.rest);
    expect(sung.map((n) => [n.k, n.len, n.tie, n.shown[0]])).toEqual([
      [0, 2, false, 1],
      [2, 1, false, null],
      [4, 3, true, 0],
      [7, 2, false, null],
      [16, 1, false, 1],
    ]);
    // the rest between: pulse 3 (an eighth), then 9 → 16 cut at the beats
    expect(s.filter((n) => n.rest).map((n) => [n.k, n.len])).toEqual([
      [3, 1],
      [9, 3],
      [12, 4],
      [17, 3],
      [20, 4],
      [24, 4],
      [28, 4],
    ]);
  });

  it('a key change starts the accidentals afresh; a long note is always tied at the bar line', () => {
    let d = setKey(doc0(), 0, { fifths: 1 }).doc; // G major: F♯ in the key
    d = w(d, 0, 2, 'F#4');
    d = w(d, 14, 20, 'F4');
    expect(
      staffNotes(d)
        .filter((n) => !n.rest)
        .map((n) => n.shown[0]),
    ).toEqual([null, 0, null]);
    const parts = staffNotes(d).filter((n) => n.note === 1);
    expect(parts.map((n) => [n.k, n.len, n.tie])).toEqual([
      [14, 2, true],
      [16, 4, false],
    ]);
  });
});

describe('moving a pitch by a semitone', () => {
  it('goes to the key note, else keeps the letter: sharp up, flat down', () => {
    const m = (s: string, n: number, f = 0) =>
      formatPitch(movePitch(parsePitch(s)!, { by: 'semitone', n }, f)!);
    expect(m('D4', 1)).toBe('D#4');
    expect(m('E4', 1)).toBe('F4');
    expect(m('F#4', 1)).toBe('G4');
    expect(m('D4', -1)).toBe('Db4');
    expect(m('C#4', -1)).toBe('C4');
    expect(m('A4', 1, -3)).toBe('Bb4');
  });
});
