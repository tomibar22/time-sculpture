import { describe, expect, it } from 'vitest';
import { checkInvariants, docFrom, makeMeter } from '../doc';
import { merge, split } from '../ops/items';
import { copyGroups, placeChords, resizeGroup } from '../ops/edit';
import { setSubdivision, appendBars, prependBars } from '../ops/meter';
import { insertBars, removeBars } from '../ops/bars';
import { fillRange, sliceRange } from '../ops/range';
import { carryStrokes, setStrokes } from '../notation';
import {
  carryPitches,
  clefAt,
  keyAt,
  pitchedStrokes,
  pitchesOf,
  setClef,
  setKey,
  setPitches,
  setStrokePitches,
} from '../pitched';
import type { Doc } from '../types';

// 4 beats × 2 bars of 4 pulses: 4 4 4 4 | open space 16
const doc0 = () => docFrom(makeMeter(4, 2, 4), [4, 4, 4, 4, '|']);
/** The store's commit, as far as strokes and pitches go. */
const commit = (prev: Doc, next: Doc) => carryPitches(prev, carryStrokes(prev, next));

describe('pitches on strokes', () => {
  it('one list per stroke; names cleaned; nothing stored when nothing is sung', () => {
    let d = setStrokes(doc0(), 'g1', [2, 2]);
    expect(pitchesOf(d, 'g1')).toEqual([[], []]);
    d = setPitches(d, 'g1', [['C4', 'E4', 'C4', 'nonsense'], ['G4']]);
    expect(pitchesOf(d, 'g1')).toEqual([['C4', 'E4'], ['G4']]);
    d = setStrokePitches(d, 'g1', 1, ['Bb3']);
    expect(pitchesOf(d, 'g1')).toEqual([['C4', 'E4'], ['Bb3']]);
    expect(setPitches(d, 'g1', [[], []]).pitches).toEqual({});
    // a plain group has one stroke
    expect(pitchesOf(setPitches(doc0(), 'g2', [['A4']]), 'g2')).toEqual([['A4']]);
  });
});

describe('pitches follow their strokes (the commit)', () => {
  it('a new way to play the tile: each new stroke takes the pitch sounding where it begins', () => {
    const d = setPitches(setStrokes(doc0(), 'g1', [2, 2]), 'g1', [['C4'], ['E4']]);
    // 2 2 → 1 1 1 1: the first two strokes are inside the old C, the last two inside the old E
    const e = commit(d, setStrokes(d, 'g1', [1, 1, 1, 1]));
    expect(pitchesOf(e, 'g1')).toEqual([['C4'], ['C4'], ['E4'], ['E4']]);
  });

  it('+1 keeps them by place', () => {
    const d = setPitches(setStrokes(doc0(), 'g4', [2, 2]), 'g4', [['C4'], ['E4']]);
    const r = resizeGroup(d, 'g4', 5);
    expect(pitchesOf(commit(d, r.doc), 'g4')).toEqual([['C4'], ['E4']]);
  });

  it('a split shares them out by time', () => {
    const d = setPitches(setStrokes(doc0(), 'g1', [1, 3]), 'g1', [['C4'], ['D4']]);
    const r = split(d, ['g1']); // 2 + 2: the D stroke is cut in two
    const e = commit(d, r.doc);
    const tail = r.report.created[0]!;
    expect(pitchesOf(e, 'g1')).toEqual([['C4'], ['D4']]);
    expect(pitchesOf(e, tail)).toEqual([['D4']]);
  });

  it('a merge joins them, a plain group bringing its own', () => {
    const d = setPitches(setPitches(doc0(), 'g1', [['C4']]), 'g2', [['G4']]);
    const r = merge(d, ['g1', 'g2']);
    const e = commit(d, r.doc);
    expect(pitchesOf(e, 'g1')).toEqual([['C4'], ['G4']]);
  });

  it('a change of subdivision keeps them', () => {
    const d = setPitches(setStrokes(doc0(), 'g1', [2, 2]), 'g1', [['C4'], ['E4']]);
    const r = setSubdivision(d, [0, 1, 2, 3, 4, 5, 6, 7], 2);
    expect(pitchesOf(commit(d, r.doc), 'g1')).toEqual([['C4'], ['E4']]);
  });

  it('copy and paste carry them; a range cut keeps the head’s', () => {
    const d = setPitches(setStrokes(doc0(), 'g1', [2, 2]), 'g1', [['C4'], ['E4']]);
    const specs = copyGroups(d, ['g1']);
    expect(specs[0]!.pitches).toEqual([['C4'], ['E4']]);
    expect(sliceRange(d, 0, 3)[0]!.pitches).toEqual([['C4'], ['E4']]);
    expect(sliceRange(d, 0, 1)[0]!.pitches).toEqual([['C4']]);
    const at = 20;
    const r = fillRange(d, at, at + 4, specs);
    const e = commit(d, placeChords(r.doc, at, specs, d));
    const id = e.items.find((_, i) => e.items.slice(0, i).reduce((a, y) => a + y.n, 0) === at)!.id;
    expect(pitchesOf(e, id)).toEqual([['C4'], ['E4']]);
    expect(checkInvariants(e)).toEqual([]);
  });

  it('a removed group takes them along', () => {
    const d = setPitches(doc0(), 'g1', [['C4']]);
    const r = fillRange(d, 0, 4, [{ n: 4, kind: 'rest' }]);
    expect(commit(d, r.doc).pitches?.g1).toBeUndefined();
  });
});

describe('keys and clefs', () => {
  it('hold from their change on', () => {
    let d = setKey(doc0(), 0, { fifths: -3 }).doc;
    d = setKey(d, 16, { fifths: 2 }).doc; // bar 2
    d = setClef(d, 16, 'bass').doc;
    expect(keyAt(d.meter, 0)).toEqual({ fifths: -3 });
    expect(keyAt(d.meter, 3.9)).toEqual({ fifths: -3 });
    expect(keyAt(d.meter, 4)).toEqual({ fifths: 2 });
    expect(clefAt(d.meter, 2)).toBe('treble');
    expect(clefAt(d.meter, 6)).toBe('bass');
    expect(checkInvariants(d)).toEqual([]);
  });

  it('a change to what already holds is no change; one can be taken away', () => {
    const d = setKey(doc0(), 0, { fifths: -1 }).doc;
    expect(setKey(d, 8, { fifths: -1 }).report.ok).toBe(false);
    expect(setKey(doc0(), 0, { fifths: 0 }).report.ok).toBe(false); // C major is the default
    expect(setKey(d, 0, null).doc.meter.keys).toBeUndefined();
    expect(setKey(doc0(), 0, { fifths: 9 }).report.ok).toBe(false);
  });

  it('ride with every meter op', () => {
    let d = setKey(doc0(), 16, { fifths: 2 }).doc;
    d = setClef(d, 16, 'bass').doc;
    // a bar before: everything moves a bar later
    const p = prependBars(d, 1).doc;
    expect(p.meter.keys).toEqual([{ at: 8, fifths: 2 }]);
    expect(p.meter.clefs).toEqual([{ at: 8, clef: 'bass' }]);
    // a bar inserted before bar 2 moves them; one after the end leaves them
    expect(insertBars(d, 1, 1).doc.meter.keys).toEqual([{ at: 8, fifths: 2 }]);
    expect(appendBars(d, 1).doc.meter.keys).toEqual([{ at: 4, fifths: 2 }]);
    // removing the bar it is in: it still holds for what follows (moves to the cut)
    const cut = removeBars(insertBars(d, 2, 1).doc, 1, 1).doc;
    expect(cut.meter.keys).toEqual([{ at: 4, fifths: 2 }]);
    expect(checkInvariants(cut)).toEqual([]);
    // a subdivision change keeps their time
    expect(setSubdivision(d, [0, 1, 2, 3, 4, 5, 6, 7], 3).doc.meter.keys).toEqual([
      { at: 4, fifths: 2 },
    ]);
  });
});

describe('the pitched strokes', () => {
  it('in time order, with the bar’s accidentals and the key in force', () => {
    let d = setStrokes(doc0(), 'g1', [2, 2]);
    d = setPitches(d, 'g1', [['F#4'], ['F#4']]);
    d = setPitches(d, 'g2', [['F4']]);
    d = setPitches(d, 'g3', [['C4', 'E4', 'G4']]);
    d = setKey(d, 16, { fifths: 1 }).doc; // G major from bar 2 (nothing is written there)
    const ps = pitchedStrokes(d);
    expect(ps.map((s) => [s.k, s.len, s.shown])).toEqual([
      [0, 2, [1]],
      [2, 2, [null]],
      [4, 4, [0]],
      [8, 4, [null, null, null]],
    ]);
    expect(ps.every((s) => s.clef === 'treble' && s.key.fifths === 0)).toBe(true);
  });
});
