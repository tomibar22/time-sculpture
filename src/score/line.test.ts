import { describe, expect, it } from 'vitest';
import { buildGrid, docFrom, makeMeter, setArrival, withBreaks } from '../engine';
import { geometry, hit, L, rowEndX, rowX, xOf } from './geometry';
import { LINE_LEVELS, lineBeats, lineBeatWidth, zoomLevels } from './rows';
import { startRoom, warpRow } from './spacing';

/** The one-line view: the whole piece on one row that scrolls sideways. */
const doc0 = () => docFrom(makeMeter(4, 8, 4), [3, 3, 2, 5, 5, '|']);

describe('one line', () => {
  it('is one row as long as the piece, at the beat width given', () => {
    const g = geometry(400, doc0(), 1, false, [], 'off', 'off', false, 50);
    expect(g.line).toBe(true);
    expect(g.R).toBe(1);
    expect(g.rows[0]).toMatchObject({ b0: 0, nb: 32, k0: 0, k1: 128 });
    expect(g.rows[0]!.bw).toBe(50);
    // 32 beats of 50 px and a gutter each side: wider than the screen
    expect(g.w).toBe(32 * 50 + 2 * L.margin);
    expect(xOf(g, 9).x).toBeCloseTo(L.margin + 9 * 50);
    expect(rowEndX(g, 0)).toBeCloseTo(L.margin + 32 * 50);
    // the pointer finds the time anywhere along it
    expect(hit(g, L.margin + 20.5 * 50, 50).t).toBeCloseTo(20.5);
  });

  it('is never narrower than the screen; rows keep wrapping as before', () => {
    const g = geometry(2000, doc0(), 1, false, [], 'off', 'off', false, 20);
    expect(g.w).toBe(2000);
    const rows = geometry(400, doc0(), 1);
    expect(rows.line).toBe(false);
    expect(rows.R).toBe(8);
    expect(rows.w).toBe(400);
  });

  it('ignores line breaks (they belong to the rows) and keeps its height', () => {
    const d = doc0();
    const broken = { ...d, meter: withBreaks(d.meter, [6, 13.25]) };
    const g = geometry(400, broken, 1, false, [], 'off', 'off', false, 50);
    expect(g.R).toBe(1);
    expect(g.h).toBe(geometry(400, d, 1, false, [], 'off', 'off', false, 50).h);
  });

  it('leaves room after the end for the arrival on the 1', () => {
    const d = setArrival(doc0(), 'bar');
    const g = geometry(400, d, 1, false, [], 'off', 'off', false, 50);
    expect(g.ghost).toMatchObject({ beats: 4 });
    expect(g.ghost!.x0).toBeCloseTo(rowX(g.rows[0]!, 32));
    expect(g.w).toBeCloseTo(g.ghost!.x1 + L.margin, 0);
  });

  it('zooms in bars across the screen', () => {
    expect(lineBeats(4, 2)).toBe(8);
    expect(lineBeats(4, 0.5)).toBe(2);
    expect(lineBeats(3, 0.5)).toBe(2); // a share of a bar is rounded up to whole beats
    expect(lineBeatWidth(436, 18, 4, 1)).toBe(100);
    // more levels than rows have, as far as the piece goes
    expect(zoomLevels(4, 32, LINE_LEVELS)).toContain(16);
    expect(zoomLevels(4, 4, LINE_LEVELS)).not.toContain(6);
  });

  it('makes room for clefs and notes by growing, not by squeezing the beats', () => {
    const g = buildGrid(makeMeter(4, 1, 2));
    const room = startRoom(2);
    const w = warpRow(g, 0, 8, 18, 400, [{ k: 0, px: room }], [], true);
    expect(w.bw).toBeCloseTo(100);
    expect(w.kx[0]).toBeCloseTo(18 + room);
    expect(w.kx[8]).toBeCloseTo(18 + 400 + room);
    // a row (not growing) still ends where it should
    const r = warpRow(g, 0, 8, 18, 400, [{ k: 0, px: room }], []);
    expect(r.kx[8]).toBeCloseTo(418);
  });
});
