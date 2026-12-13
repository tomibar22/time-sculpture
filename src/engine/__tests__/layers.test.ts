import { describe, expect, it } from 'vitest';
import { docFrom, setChord } from '../doc';
import { buildGrid } from '../grid';
import {
  addLayer,
  canonical,
  carryLayers,
  focusLayer,
  focusOf,
  layerOnsets,
  layerView,
  layersOf,
  moveLayer,
  removeLayer,
  setLayer,
} from '../layers';
import { add } from '../ops/items';
import { appendBars, prependBars, resizeMeter } from '../ops/meter';
import { insertBars, removeBars } from '../ops/bars';
import { setSubdivision } from '../ops/meter';
import { SPACE_ID } from '../types';
import { m44, show, valid } from './helpers';

const base = () => setChord(docFrom(m44, [3, 3, 2, '|']), 'g1', 'C-7');

describe('layers of tiles', () => {
  it('adds an empty layer with its own subdivision and puts it in focus', () => {
    const r = addLayer(base(), 3);
    expect(r.report.ok).toBe(true);
    const d = r.doc;
    valid(d);
    expect(layersOf(d)).toHaveLength(2);
    expect(focusOf(d)).toBe(1);
    expect(buildGrid(d.meter).TS).toBe(24);
    expect(show(d)).toBe('open 24');
    expect(d.chords).toBeUndefined();
    // the first layer waits with its tiles and chords
    const v = layerView(d, 0);
    expect(show(v)).toBe('3 3 2 open 24');
    expect(v.chords).toEqual({ g1: 'C-7' });
  });

  it('a layer may hold one pulse a beat (1:1)', () => {
    const d = addLayer(base(), 1).doc;
    valid(d);
    expect(buildGrid(d.meter).TS).toBe(8);
    expect(addLayer(base(), 0).report.ok).toBe(false);
  });

  it('swaps bodies without losing anything', () => {
    let d = addLayer(base(), 3).doc;
    d = add(d, 3, 'sound', 'start').doc;
    d = carryLayers(addLayer(base(), 3).doc, d);
    valid(d);
    const back = focusLayer(d, 0);
    valid(back);
    expect(show(back)).toBe('3 3 2 open 24');
    expect(back.chords).toEqual({ g1: 'C-7' });
    expect(show(layerView(back, 1))).toBe('3 open 21');
    expect(focusLayer(back, 1)).toEqual(d);
    expect(canonical(d)).toEqual(back);
  });

  it('changes the length of every layer the same way', () => {
    let d = addLayer(base(), 3).doc;
    d = add(d, 5, 'sound', 'start').doc;
    d = carryLayers(addLayer(base(), 3).doc, d);
    const ins = insertBars(d, 0, 1).doc;
    valid(ins);
    expect(ins.meter.subdivision).toHaveLength(12);
    const pre = prependBars(d, 1).doc;
    valid(pre);
    expect(show(layerView(pre, 0)).startsWith('open 16 3 3 2')).toBe(true);
    expect(show(pre).startsWith('open 12 5')).toBe(true);
    const app = appendBars(d, 2).doc;
    valid(app);
    expect(app.meter.subdivision).toHaveLength(16);
    expect(layerView(app, 0).meter.subdivision).toHaveLength(16);
    const cut = removeBars(app, 1, 2).doc;
    valid(cut);
    const rs = resizeMeter(d, 4, 3, 4).doc;
    valid(rs);
    expect(layerView(rs, 0).meter.subdivision).toHaveLength(12);
  });

  it('keeps each layer’s subdivision to itself', () => {
    let d = addLayer(base(), 3).doc;
    d = carryLayers(d, setSubdivision(d, [0, 1], 5).doc);
    valid(d);
    expect(d.meter.subdivision.slice(0, 3)).toEqual([5, 5, 3]);
    expect(layerView(d, 0).meter.subdivision.slice(0, 3)).toEqual([4, 4, 4]);
  });

  it('fits the other layers when an op changes the length without saying where', () => {
    const d = addLayer(base(), 3).doc;
    const meter = { ...d.meter, cycles: 3, subdivision: [...d.meter.subdivision, 3, 3, 3, 3] };
    const out = carryLayers(d, {
      meter,
      items: [{ id: SPACE_ID, kind: 'space', n: 36 }],
      nextId: 1,
    });
    valid(out);
    expect(layerView(out, 0).meter.subdivision).toHaveLength(12);
  });

  it('removes, names, mutes and moves layers', () => {
    let d = addLayer(base(), 3).doc;
    d = setLayer(d, 1, { name: 'Clave', muted: true }).doc;
    expect(layersOf(d)[1]).toMatchObject({ name: 'Clave', muted: true });
    d = moveLayer(d, 1, -1).doc;
    valid(d);
    expect(focusOf(d)).toBe(0);
    expect(layersOf(d)[0]!.name).toBe('Clave');
    const one = removeLayer(d, 0).doc;
    valid(one);
    expect(one.layers).toBeUndefined();
    expect(show(one)).toBe('3 3 2 open 24');
  });

  it('lists a layer’s sounding groups as times', () => {
    const d = addLayer(base(), 3).doc;
    expect(layerOnsets(layerView(d, 0)).map((o) => [o.t0, o.n])).toEqual([
      [0, 3],
      [0.75, 3],
      [1.5, 2],
    ]);
  });
});
