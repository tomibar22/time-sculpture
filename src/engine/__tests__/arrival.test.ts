import { describe, expect, it } from 'vitest';
import { arrivalBeats, arrivalOf, carryArrival, docFrom, makeMeter, setArrival } from '../doc';
import { addSection } from '../ops/sections';
import { remove } from '../ops/items';
import { resizeMeter, setSubdivision } from '../ops/meter';
import { insertBars, removeBars } from '../ops/bars';
import { arrivalAt, toggleArrivalAt } from '../form';
import { checkInvariants } from '../doc';

const base = () => docFrom(makeMeter(4, 2, 4), [3, 5, '|', 4]);

describe('the arrival on the 1 after the piece', () => {
  it('is off until set, and set to a beat or the whole bar', () => {
    const d = base();
    expect(arrivalOf(d)).toBe('off');
    expect(arrivalBeats(d)).toBe(0);
    expect(setArrival(d, 'off')).toBe(d);
    const one = setArrival(d, 'beat');
    expect(arrivalBeats(one)).toBe(1);
    expect(arrivalBeats(setArrival(d, 'bar'))).toBe(4);
    // nothing written changes, nor the length
    expect(one.items).toBe(d.items);
    expect(one.meter).toBe(d.meter);
  });
  it('shows the first bar of the piece, the bar the music comes round to', () => {
    const d = docFrom(makeMeter(5, 2, 2), [3, '|']);
    expect(arrivalBeats(setArrival(d, 'bar'))).toBe(5);
    const mod = addSection(d, 5, { from: 1, to: 1, beatsPerBar: 3 });
    if (mod.report.ok) expect(arrivalBeats(setArrival(mod.doc, 'bar'))).toBe(5);
  });
  it('is carried over edits by the commit, and can be taken away', () => {
    const on = setArrival(base(), 'bar');
    const edited = remove(on, ['g1']).doc;
    expect(arrivalOf(carryArrival(on, edited))).toBe('bar');
    const longer = resizeMeter(on, 4, 3, 4).doc;
    expect(arrivalOf(carryArrival(on, longer))).toBe('bar');
    const off = setArrival(on, 'off');
    expect(arrivalOf(carryArrival(on, off))).toBe('off');
  });
});

describe('arrivals on a 1 inside the piece', () => {
  // 4 beats × 3 bars at 4:1: bar lines at pulses 16 and 32
  const three = () => docFrom(makeMeter(4, 3, 4), [8, 8, '|', 4]);
  it('go on bar lines only, never at the very start or the end, and come off again', () => {
    const d = three();
    const on = toggleArrivalAt(d, 16);
    expect(on.report.ok).toBe(true);
    expect(on.doc.meter.arrivals).toEqual([4]);
    expect(arrivalAt(on.doc, 16)).toBe(true);
    expect(on.doc.items).toBe(d.items); // nothing written changes
    expect(checkInvariants(on.doc)).toEqual([]);
    expect(toggleArrivalAt(on.doc, 16).doc.meter.arrivals).toBeUndefined();
    for (const k of [0, 4, 17, 48]) expect(toggleArrivalAt(d, k).report.ok).toBe(false);
  });
  it('move with the bars, and go when their bar does', () => {
    const d = toggleArrivalAt(three(), 32).doc; // the 1 of bar 3, at beat 8
    const ins = insertBars(d, 0, 1);
    expect(ins.doc.meter.arrivals).toEqual([12]);
    const cut = removeBars(d, 1, 1); // bar 2 goes: bar 3's 1 is now bar 2's
    expect(cut.doc.meter.arrivals).toEqual([4]);
    const sub = setSubdivision(d, [0, 1, 2, 3, 4, 5, 6, 7], 3);
    expect(sub.doc.meter.arrivals).toEqual([8]);
    expect(checkInvariants(sub.doc)).toEqual([]);
  });
});
