import { describe, expect, it } from 'vitest';
import { checkInvariants, docFrom, makeMeter } from '../doc';
import { spanAt, toggleSpan } from '../form';
import { merge, split } from '../ops/items';
import { copyGroups, placeChords, resizeGroup } from '../ops/edit';
import { setSubdivision, appendBars } from '../ops/meter';
import { sliceRange, fillRange } from '../ops/range';
import {
  carryStrokes,
  crossesBarLine,
  cutStrokes,
  fitStrokes,
  flipStroke,
  formatStrokes,
  notesOf,
  parseStrokes,
  pulseTime,
  strokeStarts,
  halfText,
  realValues,
  setDrum,
  setStrokes,
  strokePresets,
  strokesOf,
  valuesFor,
} from '../notation';
import { writeMelody } from '../pitched';
import type { Doc } from '../types';

// 7 beats of 6 pulses (Mani's study 9 grid): 9 9 9 9 6
const nines = () => docFrom(makeMeter(7, 1, 6), [9, 9, 9, 9, 6, '|']);
const commit = (prev: Doc, next: Doc) => carryStrokes(prev, next);

describe('strokes', () => {
  it('a group is one high stroke until told otherwise', () => {
    const d = nines();
    expect(strokesOf(d, 'g1')).toEqual([9]);
    const e = setStrokes(d, 'g1', [3, -3, -3]);
    expect(strokesOf(e, 'g1')).toEqual([3, -3, -3]);
    // the default is never stored
    expect(setStrokes(e, 'g1', [9]).strokes).toEqual({});
    // strokes that do not add up are refused
    expect(setStrokes(d, 'g1', [4, 4])).toBe(d);
  });

  it('flips a stroke and moves whole groups to one drum', () => {
    let d = setStrokes(nines(), 'g2', [4, 5]);
    d = flipStroke(d, 'g2', 1);
    expect(strokesOf(d, 'g2')).toEqual([4, -5]);
    d = setDrum(d, ['g1', 'g2'], true);
    expect(strokesOf(d, 'g1')).toEqual([-9]);
    expect(strokesOf(d, 'g2')).toEqual([-4, -5]);
  });

  it('reads and writes strokes', () => {
    expect(parseStrokes('3 3L 3l')).toEqual([3, -3, -3]);
    expect(parseStrokes('4+5', 9)).toEqual([4, 5]);
    expect(parseStrokes('4 4', 9)).toBeNull();
    expect(parseStrokes('3 x')).toBeNull();
    expect(formatStrokes([3, -3, 3])).toBe('3 3L 3');
  });

  it('offers musical ways to play a size', () => {
    const p = strokePresets(9).map((s) => s.join(' '));
    expect(p[0]).toBe('9');
    expect(p).toContain('3 3 3');
    expect(p).toContain('5 4');
    expect(p).toContain('2 3 4');
    for (const s of strokePresets(9)) expect(s.reduce((a, v) => a + v, 0)).toBe(9);
    expect(strokePresets(1)).toEqual([[1]]);
  });
});

describe('fitting strokes to a new size', () => {
  it('a small change goes to the end', () => {
    expect(fitStrokes([3, -3, -3], 10)).toEqual([3, -3, -4]);
    expect(fitStrokes([3, -3, -3], 8)).toEqual([3, -3, -2]);
    expect(fitStrokes([3, -3, 1], 6)).toEqual([3, -3]);
  });
  it('a big one scales every stroke', () => {
    expect(fitStrokes([3, -3, -3], 18)).toEqual([6, -6, -6]);
    expect(fitStrokes([2, 2, -2], 3)).toEqual([1, 1, -1]);
  });
  it('cuts a stretch out of them', () => {
    expect(cutStrokes([3, -3, -3], 0, 4)).toEqual([3, -1]);
    expect(cutStrokes([3, -3, -3], 4, 9)).toEqual([-2, -3]);
  });
});

describe('strokes follow their group through edits (the commit)', () => {
  it('+1 / −1 fit the strokes', () => {
    const d = setStrokes(nines(), 'g5', [3, -3]);
    const r = resizeGroup(d, 'g5', 5);
    expect(strokesOf(commit(d, r.doc), 'g5')).toEqual([3, -2]);
  });

  it('a split shares them out between head and tail', () => {
    const d = setStrokes(nines(), 'g1', [3, -3, -3]);
    const r = split(d, ['g1']);
    const e = commit(d, r.doc);
    const tail = r.report.created[0]!;
    expect(strokesOf(e, 'g1')).toEqual([3, -2]);
    expect(strokesOf(e, tail)).toEqual([-1, -3]);
  });

  it('a merge joins them, each group as it was played', () => {
    const d = setStrokes(nines(), 'g2', [4, -5]);
    const r = merge(d, ['g1', 'g2']);
    const e = commit(d, r.doc);
    expect(strokesOf(e, 'g1')).toEqual([9, 4, -5]);
  });

  it('a merge of plain groups stays one stroke', () => {
    const d = nines();
    const r = merge(d, ['g1', 'g2']);
    expect(strokesOf(commit(d, r.doc), 'g1')).toEqual([18]);
  });

  it('a change of subdivision scales them', () => {
    const d = setStrokes(docFrom(makeMeter(4, 1, 2), [4, '|']), 'g1', [2, -2]);
    const r = setSubdivision(d, [0, 1, 2, 3], 4);
    const e = commit(d, r.doc);
    expect(strokesOf(e, 'g1')).toEqual([4, -4]);
  });

  it('a removed group takes its strokes with it', () => {
    const d = setStrokes(nines(), 'g1', [3, -3, -3]);
    const r = fillRange(d, 0, 9, [{ n: 9, kind: 'rest' }]);
    expect(commit(d, r.doc).strokes?.g1).toBeUndefined();
  });

  it('copy and paste carry them', () => {
    const d = setStrokes(nines(), 'g1', [3, -3, -3]);
    const specs = copyGroups(d, ['g1']);
    expect(specs[0]!.strokes).toEqual([3, -3, -3]);
    // a range cut in the middle of a group keeps the strokes of its head
    expect(sliceRange(d, 0, 4)[0]!.strokes).toEqual([3, -1]);
    const longer = appendBars(d, 1).doc;
    const at = 42;
    const r = fillRange(longer, at, at + 9, specs);
    const placed = placeChords(r.doc, at, specs, longer);
    const e = commit(longer, placed);
    const id = e.items.find((_, i) => e.items.slice(0, i).reduce((a, y) => a + y.n, 0) === at)!.id;
    expect(strokesOf(e, id)).toEqual([3, -3, -3]);
    expect(checkInvariants(e)).toEqual([]);
  });
});

describe('the notes', () => {
  it('only eighths, quarters and halves, dotted or not', () => {
    expect(valuesFor(1)).toEqual([1]);
    expect(valuesFor(3)).toEqual([3]);
    expect(valuesFor(5)).toEqual([3, 2]);
    expect(valuesFor(7)).toEqual([4, 3]);
    expect(valuesFor(6)).toEqual([6]);
    expect(valuesFor(8)).toEqual([4, 4]);
    expect(valuesFor(9)).toEqual([6, 3]);
    expect(valuesFor(16).every((v) => [1, 2, 3, 4, 6].includes(v))).toBe(true);
  });

  it('shows notes only where set, unless everywhere', () => {
    const d = nines();
    expect(notesOf(d, 'set')).toEqual([]);
    expect(notesOf(d, 'off')).toEqual([]);
    expect(notesOf(d, 'all').length).toBeGreaterThan(0);
    const e = toggleSpan(d, 'staves', 9, 18).doc;
    expect(spanAt(e.meter, 'staves', 9 / 6)).toBe(true);
    expect(notesOf(e, 'set').every((n) => n.id === 'g2')).toBe(true);
  });

  it('a long stroke is one note (tied only for its value) unless the stretch is tied', () => {
    const d = setStrokes(nines(), 'g1', [3, -3, -3]);
    const plain = notesOf(d, 'all').filter((n) => n.id === 'g1');
    expect(plain.map((n) => [n.k, n.len, n.low])).toEqual([
      [0, 3, false],
      [3, 3, true],
      [6, 3, true],
    ]);
    // the 9 that starts at pulse 9 (beat 2 at pulse 6… it begins mid-beat): one dotted half + a dotted quarter
    const g2 = notesOf(d, 'all').filter((n) => n.id === 'g2');
    expect(g2.map((n) => n.len)).toEqual([6, 3]);
    expect(g2[0]!.tie).toBe(true);
    // tied at beat lines: pulse 9 → 12 (beat line) → 18
    const t = toggleSpan(d, 'tied', 0, 42).doc;
    const g2t = notesOf(t, 'all').filter((n) => n.id === 'g2');
    expect(g2t.map((n) => [n.k, n.len])).toEqual([
      [9, 3],
      [12, 6],
    ]);
    expect(g2t.map((n) => n.head)).toEqual([true, false]);
  });

  it('ties at the bar lines only where asked (a stroke that begins in the stretch)', () => {
    // 4 beats × 2 bars of 2 pulses: a 6 from pulse 4 crosses the bar line at pulse 8
    const d = docFrom(makeMeter(4, 2, 2), [4, 6, '|']);
    const of = (x: Doc) =>
      notesOf(x, 'all')
        .filter((n) => n.id === 'g2')
        .map((n) => [n.k, n.len]);
    expect(of(d)).toEqual([[4, 6]]); // one note, like its tile
    expect(crossesBarLine(d, 'g2')).toBe(true);
    expect(crossesBarLine(d, 'g1')).toBe(false);
    const bars = toggleSpan(d, 'barTied', 4, 8).doc; // the bar it begins in
    expect(of(bars)).toEqual([
      [4, 4],
      [8, 2],
    ]);
    // a stretch that holds only the bar after it: the stroke begins outside, so no tie
    expect(of(toggleSpan(d, 'barTied', 8, 16).doc)).toEqual([[4, 6]]);
    // beat ties win: cut at every beat line
    expect(of(toggleSpan(bars, 'tied', 0, 16).doc)).toEqual([
      [4, 2],
      [6, 2],
      [8, 2],
    ]);
  });

  it('keeps every stretch on pulses through meter changes', () => {
    const d = toggleSpan(nines(), 'staves', 9, 18).doc;
    const r = appendBars(d, 1);
    expect(checkInvariants(r.doc)).toEqual([]);
    expect(r.doc.meter.staves).toEqual(d.meter.staves);
  });

  it('with a melody the drum notes take real values (a pulse is no longer always an eighth)', () => {
    // 4 beats of 4: 3 5 8
    const d = docFrom(makeMeter(4, 1, 4), [3, 5, 8, '|']);
    const vals = (x: Doc, real: boolean) =>
      notesOf(x, 'all', real).map((n) => [n.k, n.len, n.vt, n.dotted, n.tie]);
    // proportional: a pulse is an eighth (3 = dotted quarter, 5 = dotted quarter + quarter, 8 =
    // two halves)
    expect(vals(d, false)).toEqual([
      [0, 3, 0, true, false],
      [3, 3, 0, true, true],
      [6, 2, 0, false, false],
      [8, 4, -1, false, true],
      [12, 4, -1, false, false],
    ]);
    // real: a dotted eighth, a sixteenth tied to a quarter, a half
    expect(vals(d, true)).toEqual([
      [0, 3, 1, true, false],
      [3, 1, 2, false, true],
      [4, 4, 0, false, false],
      [8, 8, -1, false, false],
    ]);
    expect(realValues(d, 'all')).toBe(false); // no melody yet
    const m = writeMelody(d, 0, 4, ['C5']).doc;
    expect(realValues(m, 'all')).toBe(true);
    expect(realValues(m, 'set')).toBe(true);
    expect(realValues(m, 'off')).toBe(false);
  });

  it('real values: triplets at 3:1, and a stroke over a bar line is tied there', () => {
    const d = docFrom(makeMeter(2, 1, 3), [1, 2, 3, '|']);
    expect(notesOf(d, 'all', true).map((n) => [n.vt, n.tuplet])).toEqual([
      [1, 3],
      [0, 3],
      [0, 0],
    ]);
    // 2 beats × 2 bars of 2: a 4 from pulse 2 crosses the bar line at 4
    const e = docFrom(makeMeter(2, 2, 2), [2, 4, '|']);
    const g2 = notesOf(e, 'all', true).filter((n) => n.id === 'g2');
    expect(g2.map((n) => [n.k, n.len, n.tie])).toEqual([
      [2, 2, true],
      [4, 2, false],
    ]);
    expect(notesOf(e, 'all', false).filter((n) => n.id === 'g2')).toHaveLength(1);
  });

  it('a pulse split in half: two sixteenths (or a sixteenth and a dotted eighth)', () => {
    const d0 = docFrom(makeMeter(4, 1, 2), [2, 6, '|']);
    expect(setStrokes(d0, 'g1', [0.5, 1.5]).strokes?.g1).toEqual([0.5, 1.5]);
    expect(setStrokes(d0, 'g1', [0.25, 1.75])).toBe(d0); // only halves
    const d = setStrokes(d0, 'g1', [0.5, -0.5, 1]);
    const g1 = notesOf(d, 'all').filter((n) => n.id === 'g1');
    expect(g1.map((n) => [n.k, n.len, n.vt, n.low])).toEqual([
      [0, 0.5, 2, false],
      [0.5, 0.5, 2, true],
      [1, 1, 1, false],
    ]);
    // 1½ = a dotted eighth
    const e = setStrokes(d0, 'g1', [0.5, 1.5]);
    const n2 = notesOf(e, 'all').filter((n) => n.id === 'g1')[1]!;
    expect([n2.vt, n2.dotted]).toEqual([1, true]);
    // real values at 2:1: a half pulse is a sixteenth too
    expect(
      notesOf(d, 'all', true)
        .filter((n) => n.id === 'g1')
        .map((n) => n.vt),
    ).toEqual([2, 2, 1]);
    // the player: two strokes in pulse 0, the second half way through it
    const at0 = strokeStarts(d, 'all').get(0)!;
    expect(at0.map((s) => [s.n, s.off, s.low])).toEqual([
      [0.5, 0, false],
      [0.5, 0.5, true],
    ]);
    expect(pulseTime([0, 0.5, 1], 0.5)).toBe(0.25);
    expect(parseStrokes('½ ½L 1', 2)).toEqual([0.5, -0.5, 1]);
    expect(parseStrokes('1.5 .5', 2)).toEqual([1.5, 0.5]);
    expect(formatStrokes([1.5, -0.5])).toBe('1½ ½L');
    expect(halfText(0.5)).toBe('½');
    // a resize keeps the halves
    expect(fitStrokes([0.5, 0.5, 3], 5)).toEqual([0.5, 0.5, 4]);
    expect(fitStrokes([0.5, 0.5, 1], 4)).toEqual([1, 1, 2]);
  });

  it('standard values can be chosen without a melody', () => {
    const d = docFrom(makeMeter(4, 1, 4), [3, 5, 8, '|']);
    expect(realValues(d, 'all')).toBe(false);
    expect(realValues(d, 'all', true)).toBe(true);
    expect(realValues(d, 'off', true)).toBe(true);
  });
});
