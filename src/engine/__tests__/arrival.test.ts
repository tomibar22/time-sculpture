import { describe, expect, it } from 'vitest';
import { arrivalBeats, arrivalOf, carryArrival, docFrom, makeMeter, setArrival } from '../doc';
import { addSection } from '../ops/sections';
import { remove } from '../ops/items';
import { resizeMeter } from '../ops/meter';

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
