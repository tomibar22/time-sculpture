/**
 * Spacing of a row that shows the melody's five-line staff (user request: notation as on paper,
 * the most professional look; the tiles may give way). Time stays proportional, except that the
 * row makes room where the notes need it:
 *
 * - where the staff begins (the row's start, or a stretch shown from inside the row): the clef
 *   and the key signature, as at the start of every line on paper;
 * - at a change of key or clef inside the row: the new signature or clef;
 * - before every note or rest: enough for the one before it (its head, dot, flag), a little air,
 *   the accidentals of this one and half its head (heads sit centred on their pulse's tick).
 *
 * The room is taken from the row's own width (it ends where it would have), so the rest of the
 * row is a little narrower. Everything in the row (tiles, band, staves) uses the same map from
 * time to x: knots at every pulse (`kt` times, `kx` x), straight between them.
 */
import { EPS } from '../engine';
import type { Grid, StaffNote } from '../engine';

/** The staff space in CSS px (Bravura is drawn at 4 spaces to the em). */
export const SP = 8;
export const HEAD_W = 1.18 * SP;
const HALF = HEAD_W / 2;
/** Accidental widths (Bravura), by alter. */
const ACC_W: Record<number, number> = {
  2: 0.988 * SP,
  1: 0.996 * SP,
  0: 0.672 * SP,
  [-1]: 0.904 * SP,
  [-2]: 1.644 * SP,
};
export const accWidth = (alter: number) => ACC_W[alter] ?? SP;
export const CLEF_W = 2.75 * SP;
/** A clef changed inside a line is drawn smaller. */
export const SMALL_CLEF_W = 2.1 * SP;
/** One sharp or flat of a key signature, with the air after it. */
export const keyStep = (fifths: number) => (fifths > 0 ? 1.0 : 0.92) * SP + 0.22 * SP;
export const keyWidth = (fifths: number) => Math.abs(fifths) * keyStep(fifths);
/** Rest widths (Bravura) by written value (`vt`: −2 whole … 3 thirty-second). */
export const REST_W: Record<number, number> = {
  [-2]: 1.13 * SP,
  [-1]: 1.13 * SP,
  0: 1.08 * SP,
  1: 0.988 * SP,
  2: 1.28 * SP,
  3: 1.5 * SP,
};
const AIR = 0.45 * SP;
/** Notes never closer than this (head + air), so heads never touch. */
const MIN_STEP = HEAD_W + 0.55 * SP;
/** A bar line inside the staff: the line and the air after it, before the next note. */
export const BAR_ROOM = 1.0 * SP;

/**
 * The naturals a key change shows first: only when the new key has none (C) or turns from sharps
 * to flats or back, the old signs are cancelled (the modern practice).
 */
export const cancels = (from: number, to: number) =>
  to === 0 || Math.sign(from) !== Math.sign(to) ? Math.abs(from) : 0;
/** Room for a key change inside a line: air, the naturals, the new signature, air. */
export const keyChangeRoom = (from: number, to: number) =>
  1.1 * SP + cancels(from, to) * (accWidth(0) + 0.22 * SP) + keyWidth(to) + 0.6 * SP;

/** Room the start of a staff needs: clef and key signature, then air before the first head. */
export const startRoom = (fifths: number) =>
  0.7 * SP + CLEF_W + (fifths ? 0.6 * SP + keyWidth(fifths) : 0) + 1.6 * SP + HALF;

/** Something the row must make room for at a pulse (before its tick). */
export interface Room {
  k: number;
  /** px that nothing else may use (a clef, a key signature). */
  px: number;
}

/** What a note or rest at a pulse needs: room on its left (accidentals) and what it takes on its right. */
export interface Onset {
  k: number;
  left: number;
  right: number;
}

/** The left / right needs of the staff's pieces (one per onset; the widest piece at a pulse). */
export function onsetsOf(
  pieces: readonly StaffNote[],
  flagged: ReadonlySet<StaffNote>,
  /** Pulses where a bar begins: a bar line stands before the note, with air on both sides. */
  bars: ReadonlySet<number> = new Set(),
): Onset[] {
  const out: Onset[] = [];
  for (const p of pieces) {
    let left = HALF;
    let right = HALF;
    if (p.rest) {
      const w = REST_W[p.vt] ?? SP;
      left = w / 2;
      right = w / 2;
    } else {
      const signs = p.shown.filter((s): s is number => s !== null);
      if (signs.length) {
        // more than one sign in a chord: a second column
        const w = Math.max(...signs.map(accWidth));
        left += 0.2 * SP + w + (signs.length > 1 ? w + 0.15 * SP : 0);
      }
      if (flagged.has(p)) right += 1.05 * SP;
    }
    if (p.dotted) right += 0.55 * SP + 0.4 * SP;
    if (bars.has(p.k)) left += BAR_ROOM;
    const last = out[out.length - 1];
    if (last && last.k === p.k) {
      last.left = Math.max(last.left, left);
      last.right = Math.max(last.right, right);
    } else out.push({ k: p.k, left, right });
  }
  return out;
}

/**
 * The knots of a row: pulses k0..k1 at their x. `width` is the row's width (its end stays where
 * it was), `x0` its left edge. Without rooms or onsets it is the plain proportional row.
 */
export function warpRow(
  grid: Grid,
  k0: number,
  k1: number,
  x0: number,
  width: number,
  rooms: readonly Room[],
  onsets: readonly Onset[],
  /**
   * The row may grow (the one-line view, which scrolls sideways): the beats keep their width and
   * every room made is added to it, instead of being taken out of a row that must end in place.
   */
  grow = false,
): { kt: number[]; kx: number[]; kl: number[]; bw: number } {
  const { times } = grid;
  const t0 = times[k0]!;
  const nb = times[k1]! - t0;
  const n = k1 - k0;
  const fixed = new Array<number>(n + 1).fill(0);
  for (const r of rooms) if (r.k >= k0 && r.k <= k1) fixed[r.k - k0] = fixed[r.k - k0]! + r.px;
  const ons = onsets.filter((o) => o.k >= k0 && o.k < k1);
  let extra = new Array<number>(n + 1).fill(0);
  let bw: number;
  for (let pass = 0; pass < 4; pass++) {
    const total = fixed.reduce((a, v) => a + v, 0) + extra.reduce((a, v) => a + v, 0);
    bw = grow ? width / Math.max(nb, EPS) : Math.max(1, (width - total) / Math.max(nb, EPS));
    const next = new Array<number>(n + 1).fill(0);
    for (let i = 1; i < ons.length; i++) {
      const p = ons[i - 1]!;
      const o = ons[i]!;
      let free = (times[o.k]! - times[p.k]!) * bw;
      for (let j = p.k - k0 + 1; j < o.k - k0; j++) free += fixed[j]! + next[j]!;
      const need = Math.max(MIN_STEP, p.right + AIR + o.left);
      // a clef or key made room just before this note: its accidentals (and the bar line's
      // air) come after it, so they need room of their own there
      const own = fixed[o.k - k0]! > 0 ? o.left : 0;
      next[o.k - k0] = Math.max(0, need - free, own);
    }
    // the first onset's own accidentals need room after whatever starts the row
    if (ons.length) {
      const o = ons[0]!;
      const before = o.k - k0;
      const room = (times[o.k]! - t0) * bw + fixed.slice(0, before).reduce((a, v) => a + v, 0);
      const need = o.left - HALF + (fixed[before]! > 0 ? 0 : 0.3 * SP);
      if (fixed[before]! === 0 && room < need) next[before] = need - room;
      else if (fixed[before]! > 0) next[before] = Math.max(0, o.left - HALF);
    }
    extra = next;
  }
  // more than the row holds: the room is shared out, so the row still ends where it should and
  // a quarter of it stays proportional (the notes then sit closer than they would like)
  const fixedTotal = fixed.reduce((a, v) => a + v, 0);
  const extraTotal = extra.reduce((a, v) => a + v, 0);
  const allowed = grow ? Infinity : Math.max(0, width * 0.75 - fixedTotal);
  if (extraTotal > allowed) {
    const f = allowed / extraTotal;
    extra = extra.map((v) => v * f);
  }
  bw = grow
    ? width / Math.max(nb, EPS)
    : Math.max(0.5, (width - fixedTotal - extra.reduce((a, v) => a + v, 0)) / Math.max(nb, EPS));
  const kt: number[] = [];
  const kx: number[] = [];
  const kl: number[] = [];
  let acc = 0;
  for (let j = 0; j <= n; j++) {
    kl.push(x0 + (times[k0 + j]! - t0) * bw + acc);
    acc += fixed[j]! + extra[j]!;
    kt.push(times[k0 + j]!);
    kx.push(x0 + (times[k0 + j]! - t0) * bw + acc);
  }
  return { kt, kx, kl, bw };
}

/** x of time t on knots (straight between them; past the ends, the row's own scale). */
export function knotX(kt: readonly number[], kx: readonly number[], bw: number, t: number): number {
  const n = kt.length;
  if (t <= kt[0]!) return kx[0]! + (t - kt[0]!) * bw;
  if (t >= kt[n - 1]!) return kx[n - 1]! + (t - kt[n - 1]!) * bw;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (kt[mid]! <= t) lo = mid;
    else hi = mid;
  }
  const f = (t - kt[lo]!) / (kt[hi]! - kt[lo]! || 1);
  return kx[lo]! + f * (kx[hi]! - kx[lo]!);
}

/** Time at x on knots (the inverse of `knotX`). */
export function knotT(kt: readonly number[], kx: readonly number[], bw: number, x: number): number {
  const n = kx.length;
  if (x <= kx[0]!) return kt[0]! + (x - kx[0]!) / bw;
  if (x >= kx[n - 1]!) return kt[n - 1]! + (x - kx[n - 1]!) / bw;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (kx[mid]! <= x) lo = mid;
    else hi = mid;
  }
  const f = (x - kx[lo]!) / (kx[hi]! - kx[lo]! || 1);
  return kt[lo]! + f * (kt[hi]! - kt[lo]!);
}

/** Notes with a flag or a beam: an eighth or shorter. */
export const beamable = (p: StaffNote | undefined): p is StaffNote => !!p && !p.rest && p.vt >= 1;

/** Two pieces that a beam joins: both beamable, back to back, in one beat. */
export const joined = (a: StaffNote | undefined, b: StaffNote | undefined) =>
  beamable(a) && beamable(b) && a.beat === b.beat && a.k + a.len === b.k;

/**
 * Eighths (and shorter) that stand alone (none beside them in the same beat): they get a flag;
 * the others are beamed. Rows break the beams too, which the drawing handles; this is what
 * spacing needs.
 */
export function flaggedOf(pieces: readonly StaffNote[]): Set<StaffNote> {
  const out = new Set<StaffNote>();
  pieces.forEach((p, i) => {
    if (beamable(p) && !joined(pieces[i - 1], p) && !joined(p, pieces[i + 1])) out.add(p);
  });
  return out;
}
