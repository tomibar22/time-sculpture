import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { docFrom, makeMeter } from '../doc';
import { placeAt, stepPlace } from '../ops/place';
import { sample, show, valid } from './helpers';
import type { Doc } from '../types';

// sample: (2) 3 3 2 | 3 (1) 3 2 4  (ids g1..g9), 26 pulses; open space 10–13

const sizes = (d: Doc) =>
  Object.fromEntries(d.items.filter((x) => x.kind === 'sound').map((x) => [x.id, x.n]));
const onsets = (d: Doc) => {
  const out: Record<string, number> = {};
  let a = 0;
  for (const x of d.items) {
    if (x.kind === 'sound') out[x.id] = a;
    a += x.n;
  }
  return out;
};

describe('placeAt', () => {
  it('puts a group into empty time; nothing else moves', () => {
    const d = sample();
    const r = placeAt(d, ['g2'], 10);
    expect(r.report.ok).toBe(true);
    valid(r.doc);
    expect(onsets(r.doc).g2).toBe(10);
    const before = onsets(d);
    const after = onsets(r.doc);
    for (const id of Object.keys(before)) if (id !== 'g2') expect(after[id]).toBe(before[id]);
    expect(sizes(r.doc)).toEqual(sizes(d));
  });

  it('goes in between two groups; one side steps aside, nobody is shortened', () => {
    const d = sample();
    const r = placeAt(d, ['g9'], 4); // its middle (6) is past g2's (3.5), not g3's (6.5)
    expect(r.report.ok).toBe(true);
    valid(r.doc);
    expect(sizes(r.doc)).toEqual(sizes(d));
    const o = onsets(r.doc);
    expect(o.g9).toBe(5);
    expect(o.g2).toBe(2);
    expect(o.g3).toBe(9);
    expect(show(r.doc)).toContain('3 4');
  });

  it('snaps into a gap that holds it when dropped a little off', () => {
    const d = docFrom(makeMeter(4, 1, 4), [2, [4], 2, 4, '|']);
    // g1 2 @0, rest 4 @2, g3 2 @6, g4 4 @8; move g4 near the gap
    const r = placeAt(d, ['g4'], 3);
    expect(onsets(r.doc).g4).toBe(2);
    expect(onsets(r.doc).g3).toBe(6);
    valid(r.doc);
  });

  it('stays where it was until its middle passes a neighbour’s', () => {
    const d = sample(); // g2 3 @2, g3 3 @5
    expect(placeAt(d, ['g2'], 3).report.reason).toBe('no-change');
    expect(placeAt(d, ['g2'], 5).report.reason).toBe('no-change');
    const r = placeAt(d, ['g2'], 6);
    expect(onsets(r.doc).g3).toBe(2);
    expect(onsets(r.doc).g2).toBe(5);
  });

  it('a group from later on goes in early; the ones it passes step into its old place', () => {
    const d = docFrom(makeMeter(4, 1, 4), [2, [2], 4, 4, 4, '|']);
    const r = placeAt(d, ['g5'], 1);
    valid(r.doc);
    expect(onsets(r.doc)).toEqual({ g1: 0, g5: 2, g3: 6, g4: 10 });
  });

  it('a full piece reorders: dropping the first group between the last two', () => {
    const d = docFrom(makeMeter(4, 1, 4), [1, 2, 3, 4, 6, '|']);
    const r = placeAt(d, ['g1'], 9);
    valid(r.doc);
    expect(
      show(r.doc)
        .replace(/open 0 ?/, '')
        .trim(),
    ).toBe('2 3 4 1 6');
  });

  it('keeps every invariant and every size, wherever it is dropped', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 9 }), fc.integer({ min: -3, max: 30 }), (g, s) => {
        const d = sample();
        const id = `g${g}`;
        if (d.items.find((x) => x.id === id)?.kind !== 'sound') return;
        const r = placeAt(d, [id], s);
        if (!r.report.ok) {
          expect(r.doc).toBe(d);
          return;
        }
        valid(r.doc);
        expect(sizes(r.doc)).toEqual(sizes(d));
        // the others keep their order
        const order = (x: Doc) =>
          x.items.filter((i) => i.kind === 'sound' && i.id !== id).map((i) => i.id);
        expect(order(r.doc)).toEqual(order(d));
      }),
    );
  });
});

describe('stepPlace', () => {
  it('steps into empty time, then hops over a neighbour', () => {
    const d = sample();
    const r = stepPlace(d, ['g4'], 1);
    expect(onsets(r.doc).g4).toBe(9);
    valid(r.doc);
    const h = stepPlace(d, ['g3'], 1);
    expect(onsets(h.doc).g3).toBe(7);
    expect(onsets(h.doc).g4).toBe(5);
    expect(sizes(h.doc)).toEqual(sizes(d));
    valid(h.doc);
  });
});
