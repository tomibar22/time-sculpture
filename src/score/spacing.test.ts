import { describe, expect, it } from 'vitest';
import {
  buildGrid,
  docFrom,
  makeMeter,
  notesOf,
  setKey,
  setStrokes,
  staffNotes,
  writeMelody,
} from '../engine';
import { drumOnsets, geometry, L, rowT, rowX } from './geometry';
import { flaggedOf, HEAD_W, knotT, knotX, onsetsOf, SP, startRoom, warpRow } from './spacing';

const doc0 = () => docFrom(makeMeter(4, 2, 2), [3, 3, 2, '|']);

describe('row spacing for the melody staff', () => {
  it('without rooms or notes the row is plain proportional time', () => {
    const g = buildGrid(makeMeter(4, 1, 2));
    const w = warpRow(g, 0, 8, 18, 400, [], []);
    expect(w.bw).toBeCloseTo(100);
    w.kx.forEach((x, j) => expect(x).toBeCloseTo(18 + g.times[j]! * 100));
  });

  it('room for a clef and key comes first; the row still ends where it did', () => {
    const g = buildGrid(makeMeter(4, 1, 2));
    const room = startRoom(-3);
    const w = warpRow(g, 0, 8, 18, 400, [{ k: 0, px: room }], []);
    expect(w.kx[0]).toBeCloseTo(18 + room);
    expect(w.kl[0]).toBeCloseTo(18);
    expect(w.kx[8]).toBeCloseTo(418);
  });

  it('notes never stand closer than a head and some air, and x ↔ time round-trips', () => {
    let d = doc0();
    for (let k = 0; k < 16; k++) d = writeMelody(d, k, k + 1, [k % 2 ? 'F#4' : 'C5']).doc;
    const pieces = staffNotes(d);
    const grid = buildGrid(d.meter);
    const ons = onsetsOf(pieces, flaggedOf(pieces));
    const w = warpRow(grid, 0, 16, 18, 400, [{ k: 0, px: startRoom(0) }], ons);
    for (let j = 1; j < 16; j++) expect(w.kx[j]! - w.kx[j - 1]!).toBeGreaterThan(HEAD_W);
    for (const t of [0, 0.5, 1.25, 3.5, 7.9])
      expect(knotT(w.kt, w.kx, w.bw, knotX(w.kt, w.kx, w.bw, t))).toBeCloseTo(t);
    // more notes than the row holds: they come closer, but the row still ends at its end
    const tight = warpRow(grid, 0, 16, 18, 120, [{ k: 0, px: startRoom(0) }], ons);
    expect(knotX(tight.kt, tight.kx, tight.bw, grid.times[16]!)).toBeCloseTo(18 + 120);
    for (let j = 1; j < 16; j++) expect(tight.kx[j]!).toBeGreaterThan(tight.kx[j - 1]!);
  });

  it('the drum staff alone makes room for heads, dots and flags', () => {
    // 6:1, a 9 played 1 2L 3 3 (lone eighths, dotted quarters): no two heads closer than a
    // head and its dot or flag
    let d = docFrom(makeMeter(7, 1, 6), [9, 6, 9, 6, 9, '|']);
    const ids = d.items.filter((x) => x.kind === 'sound').map((x) => x.id);
    for (const id of ids) {
      const n = d.items.find((x) => x.id === id)!.n;
      d = setStrokes(d, id, n === 9 ? [1, -2, 3, 3] : [1, 5]);
    }
    const g = geometry(360, d, 1, false, [], 'all', 'off');
    const row = g.rows[0]!;
    expect(row.kt).toBeDefined();
    const xs = notesOf(d, 'all').map((n) => rowX(row, g.grid.times[n.k]!));
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThan(11);
    // the row still ends where it did
    expect(rowX(row, row.b0 + row.nb)).toBeCloseTo(L.margin + row.nb * row.pw!);
  });

  it('every tile starts its own beam: eighths of two tiles in one beat are not joined', () => {
    // 6:1, a 7 ending on an eighth, then a 5 starting on one in the same beat
    let d = docFrom(makeMeter(4, 1, 6), [7, 5, '|']);
    const [a, b] = d.items.filter((x) => x.kind === 'sound').map((x) => x.id);
    d = setStrokes(d, a!, [2, 2, 2, 1]);
    d = setStrokes(d, b!, [1, 2, 2]);
    const notes = notesOf(d, 'all');
    const on = drumOnsets(notes);
    const i = notes.findIndex((n) => n.id === b);
    // the 7's last eighth and the 5's first stand alone, so both get room for a flag
    expect(on[i - 1]!.right).toBeGreaterThan(12);
    expect(on[i]!.right).toBeGreaterThan(12);
  });

  it('a beat line does not break a beam inside a tile', () => {
    // 6:1, 5 5 in eighths: the second 5 begins on the last pulse of beat 1 and runs into beat 2
    let d = docFrom(makeMeter(4, 1, 6), [5, 5, '|']);
    for (const x of d.items.filter((y) => y.kind === 'sound'))
      d = setStrokes(d, x.id, [1, 1, 1, 1, 1]);
    const notes = notesOf(d, 'all');
    const on = drumOnsets(notes);
    const i = notes.findIndex((n) => n.k === 5);
    expect(notes[i]!.beat).not.toBe(notes[i + 1]!.beat);
    expect(on[i]!.right).toBeLessThan(12);
  });

  it('rows with the melody staff are spaced; the tiles follow the same map', () => {
    let d = writeMelody(doc0(), 0, 2, ['Eb4', 'G4', 'Bb4']).doc;
    d = setKey(d, 0, { fifths: -3 }).doc;
    const plain = geometry(800, d, 1, false, [], 'off', 'off');
    const sung = geometry(800, d, 1, false, [], 'off', 'all');
    expect(plain.mel.every((h) => !h)).toBe(true);
    expect(sung.mel.every((h) => h > 0)).toBe(true);
    const row = sung.rows[0]!;
    // the first beat begins after the clef and three flats
    expect(rowX(row, 0) - rowX(plain.rows[0]!, 0)).toBeGreaterThan(5 * SP);
    // the row's end is where it was
    expect(rowX(row, row.b0 + row.nb)).toBeCloseTo(rowX(plain.rows[0]!, row.b0 + row.nb));
    expect(rowT(row, rowX(row, 2.5))).toBeCloseTo(2.5);
  });
});
