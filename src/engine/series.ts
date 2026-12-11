/**
 * Shapes on 7 (study 10, Tomer's own phrases in 7/4 at 4:1, docs/studies/shapes-on-7.md): one
 * shape said many times while its main size counts down, and the same yati said thicker.
 *
 * - **A countdown** (series): a statement "X X X 3 3" said for X = 10, 9, … 1. Back to back with a
 *   landing stroke between (10 10 10 3 3 [3] 9 9 9 3 3 [3] … 1 1 1 3 3) it lands after exactly
 *   nine bars; spaced, one statement every two bars, each lands on a 1 by itself.
 * - **Thicker** (said k times over): 3 1 4 1 5 → 3 3 2 4 4 2 5 5 → 3 3 3 3 4 4 4 3 5 5 5. Every
 *   stroke of the main size is said k times and every other tile (the gaps, the fixed tiles) is k
 *   times as long, so the whole is exactly k times as long: what landed on the half bar lands
 *   on k half bars.
 */
import { statementsOf, templateOf, yatiLabel } from './yati';
import type { Statements } from './yati';

export interface Series {
  /** One statement: a size where it stays, null where X goes. */
  template: (number | null)[];
  /** X of each statement, a constant step apart (never 0). */
  xs: number[];
  /** Tiles between two statements (none, or a landing stroke: the 1 of each, made a stroke). */
  between: number[];
  /** The last tile is not written: it is the 1 after the passage. */
  cut: boolean;
}

const sum = (a: readonly number[]) => a.reduce((x, n) => x + n, 0);

export const statementOf = (s: Pick<Series, 'template'>, x: number): number[] =>
  s.template.map((v) => v ?? x);

/** The statements, in order (the last whole, even when cut). */
export const seriesStatements = (s: Series): number[][] => s.xs.map((x) => statementOf(s, x));

/** Every tile of it, in order (without the last one when it is cut). */
export function saySeries(s: Series): number[] {
  const out: number[] = [];
  s.xs.forEach((x, i) => {
    if (i) out.push(...s.between);
    out.push(...statementOf(s, x));
  });
  return s.cut ? out.slice(0, -1) : out;
}

/** Which tiles of `saySeries` are the tiles between statements. */
export function seriesBetween(s: Series): number[] {
  const out: number[] = [];
  let at = 0;
  s.xs.forEach((_, i) => {
    if (i) for (let j = 0; j < s.between.length; j++) out.push(at++);
    at += s.template.length;
  });
  return out;
}

const stepOf = (s: Series) => (s.xs.length > 1 ? s.xs[1]! - s.xs[0]! : 0);

/** "Countdown 10 → 1", "Counting up 2 → 8", "Countdown 12 → 2 by 2". */
export function seriesName(s: Series): string {
  const d = stepOf(s);
  const ends = `${s.xs[0]} → ${s.xs[s.xs.length - 1]}`;
  return `${d < 0 ? 'Countdown' : 'Counting up'} ${ends}${Math.abs(d) > 1 ? ` by ${Math.abs(d)}` : ''}`;
}

/** "X X X 3 3, 3 between, last on the 1". */
export function seriesNote(s: Series): string {
  const cell = s.template.map((v) => (v === null ? 'X' : String(v))).join(' ');
  const between = s.between.length ? `, ${s.between.join(' ')} between` : '';
  return `${cell}${between}${s.cut ? ', last on the 1' : ''}`;
}

const MAX_STEP = 2;

/**
 * Reads a passage as a countdown (or a count up): 4 or more statements of one shape whose main
 * size X steps by 1 or 2 each time, the other tiles fixed; the same 0–2 tiles between them; the
 * last tile maybe cut (on the 1). A shape of X alone with nothing between is only a run of
 * slower and slower strokes (Speeds), not a countdown. Whole readings first, then short shapes.
 */
export function seriesOf(t: readonly number[]): Series | null {
  const N = t.length;
  if (N < 8) return null;
  for (const cut of [false, true])
    for (let a = 1; a <= 8; a++)
      for (let b = 0; b <= 2; b++) {
        const n = (N + (cut ? 1 : 0) + b) / (a + b);
        if (!Number.isInteger(n) || n < 4) continue;
        const s = readSeries(t, a, b, n, cut);
        if (s) return s;
      }
  return null;
}

function readSeries(
  t: readonly number[],
  a: number,
  b: number,
  n: number,
  cut: boolean,
): Series | null {
  const s0 = t.slice(0, a);
  const s1 = t.slice(a + b, 2 * a + b);
  const slots = s0.flatMap((v, i) => (v !== s1[i] ? [i] : []));
  if (!slots.length) return null;
  const x0 = s0[slots[0]!]!;
  const x1 = s1[slots[0]!]!;
  if (slots.some((i) => s0[i] !== x0 || s1[i] !== x1)) return null;
  const d = x1 - x0;
  if (!d || Math.abs(d) > MAX_STEP) return null;
  const xs = Array.from({ length: n }, (_, i) => x0 + i * d);
  if (xs.some((x) => x < 1 || x > 16)) return null;
  const slot = new Set(slots);
  const template = s0.map((v, i) => (slot.has(i) ? null : v));
  const between = t.slice(a, a + b);
  if (template.every((v) => v === null) && !between.length) return null;
  const s: Series = { template, xs, between, cut };
  const said = saySeries(s);
  return said.length === t.length && said.every((v, i) => v === t[i]) ? s : null;
}

/** The name of a passage that counts down (Fill's "Countdown" family). */
export function seriesLabel(t: number[]): string | null {
  const s = seriesOf(t);
  return s ? `${seriesName(s)} · ${seriesNote(s)}` : null;
}

/** Shapes a countdown is built from in Browse: "X f", "X X f", "X X X f f" (the study) … */
const SHAPES: ('X' | 'f')[][] = [
  ['X', 'X', 'X', 'f', 'f'],
  ['X', 'X', 'f'],
  ['X', 'f'],
  ['X', 'X', 'f', 'f'],
  ['X', 'X', 'X', 'f'],
  ['X', 'f', 'f'],
];

/**
 * Countdowns (and counts up) of exactly R pulses from `sizes`: a shape above with one fixed
 * size f, X stepping by 1 through 4–12 statements (or by 2 through 4–8), with f between or
 * nothing, cut or not. The ones that count all the way down to 1 (or up from 1) first.
 */
export function seriesFills(R: number, sizes: readonly number[], limit = 60): number[][] {
  const S = [...new Set(sizes)].filter((n) => n >= 1 && n <= 16).sort((a, b) => a - b);
  const ok = new Set(S);
  const found: { t: number[]; rank: number }[] = [];
  if (R < 8 || !S.length) return [];
  for (const shape of SHAPES)
    for (const f of S)
      for (const step of [-1, 1, -2, 2])
        for (const x0 of S)
          for (let n = 4; n <= (Math.abs(step) > 1 ? 8 : 12); n++) {
            const xs = Array.from({ length: n }, (_, i) => x0 + i * step);
            if (!xs.every((x) => ok.has(x))) continue;
            const template = shape.map((c) => (c === 'X' ? null : f));
            for (const between of [[f], []])
              for (const cut of [false, true]) {
                const s: Series = { template, xs, between, cut };
                const t = saySeries(s);
                if (sum(t) !== R) continue;
                const whole = Math.min(...xs) === 1 ? 0 : 1;
                found.push({ t, rank: whole * 2 + (cut ? 1 : 0) });
                if (found.length >= limit * 4) break;
              }
          }
  found.sort((x, y) => x.rank - y.rank);
  return found.slice(0, limit).map((x) => x.t);
}

/**
 * Land: `pattern` is the first statement. X is its most frequent size or any other size in it;
 * it steps by ±1 or ±2 through 4 statements or more (while 1 ≤ X ≤ 16), with nothing between or
 * one of the pattern's other sizes between (the 1 of each statement made a stroke).
 */
export function seriesWays(pattern: readonly number[]): Series[] {
  const t0 = templateOf(pattern);
  if (!t0 || pattern.length < 2) return [];
  const Xs = [t0.x, ...[...new Set(pattern)].filter((n) => n !== t0.x)];
  const out: Series[] = [];
  for (const X of Xs) {
    const template = pattern.map((n) => (n === X ? null : n));
    if (template.every((v) => v !== null)) continue;
    const fixed = [...new Set(pattern.filter((n) => n !== X))];
    const betweens: number[][] = [[], ...fixed.map((f) => [f])];
    for (const step of [-1, 1, -2, 2])
      for (let n = 4; n <= 16; n++) {
        const xs = Array.from({ length: n }, (_, i) => X + i * step);
        if (xs.some((x) => x < 1 || x > 16)) break;
        for (const between of betweens)
          if (between.length || template.some((v) => v !== null))
            out.push({ template, xs, between, cut: false });
      }
  }
  return out;
}

/* ------------------------------------------------------------- said thicker */

/**
 * The passage said k times over: read as statements of one cell (engine/yati.ts), every stroke of
 * the cell's main size is said k times and every other tile (fixed tiles, gaps) is k times as
 * long. The whole is then exactly k times as long, so it lands k times as far: 3 1 4 1 5 (the 1s
 * between, the last on the 1) → 3 3 2 4 4 2 5 5 → 3 3 3 3 4 4 4 3 5 5 5. Null when the passage is
 * no statements, or a tile would pass 16.
 */
export function thicken(t: readonly number[], k: number): number[] | null {
  return thickened(t, k)?.sizes ?? null;
}

/** `thicken`, with the indices of the tiles that are not the main size (gaps, fixed tiles). */
export function thickened(
  t: readonly number[],
  k: number,
): { sizes: number[]; others: number[] } | null {
  const st = statementsOf(t);
  if (!st || !st.slots.length || k < 2) return null;
  return thickenStatements(st, k);
}

function thickenStatements(
  st: Statements,
  k: number,
): { sizes: number[]; others: number[] } | null {
  const slot = new Set(st.slots);
  const sizes: number[] = [];
  const others: number[] = [];
  const other = (n: number) => {
    others.push(sizes.length);
    sizes.push(n * k);
  };
  st.xs.forEach((x, i) => {
    if (st.before || i) st.gap.forEach(other);
    st.cell.forEach((n, j) => {
      if (slot.has(j)) for (let r = 0; r < k; r++) sizes.push(x);
      else other(n);
    });
  });
  if (st.cut) sizes.pop();
  if (!sizes.every((n) => n >= 1 && n <= 16)) return null;
  return { sizes, others: others.filter((i) => i < sizes.length) };
}

/**
 * Is the passage another one said k times over (k ≥ 2)? Its statements' main size comes in runs
 * of k and every other tile divides by k. The thinnest such reading: { base, k }.
 */
export function thickOf(t: readonly number[]): { base: number[]; k: number } | null {
  const st = statementsOf(t);
  if (!st || !st.slots.length) return null;
  const slot = new Set(st.slots);
  // runs of the main size inside the cell
  const runs: number[] = [];
  for (let j = 0; j < st.cell.length;) {
    if (!slot.has(j)) {
      j++;
      continue;
    }
    let r = 0;
    while (j < st.cell.length && slot.has(j)) {
      r++;
      j++;
    }
    runs.push(r);
  }
  const fixed = [...st.cell.filter((_, j) => !slot.has(j)), ...st.gap];
  for (let k = Math.min(...runs); k >= 2; k--) {
    if (runs.some((r) => r % k) || fixed.some((n) => n % k)) continue;
    // thin: every run of r becomes r / k, every fixed tile n / k
    const cell: number[] = [];
    const slots: number[] = [];
    for (let j = 0; j < st.cell.length;) {
      if (slot.has(j)) {
        let r = 0;
        while (j + r < st.cell.length && slot.has(j + r)) r++;
        for (let q = 0; q < r / k; q++) {
          slots.push(cell.length);
          cell.push(st.cell[j]!);
        }
        j += r;
      } else cell.push(st.cell[j++]! / k);
    }
    const thin: Statements = { ...st, cell, slots, gap: st.gap.map((n) => n / k) };
    const base = thickenStatements(thin, 1)?.sizes;
    if (base && thickenStatements(thin, k)?.sizes.join(' ') === [...t].join(' '))
      return { base, k };
  }
  return null;
}

const TIMES = ['', 'once', 'twice', 'three times', 'four times'];
/** "twice over", "three times over", "5 times over". */
export const overWords = (k: number) => `${TIMES[k] ?? `${k} times`} over`;

/**
 * A yati's name, and when it is a thinner one said k times over, that one too: "Widening 3 → 4 →
 * 5 · X X, 2 between · 3 1 4 1 5 twice over" (Fill's Yati family).
 */
export function thickYatiLabel(t: number[]): string | null {
  const y = yatiLabel(t);
  if (!y) return null;
  const th = thickOf(t);
  return th ? `${y} · ${th.base.join(' ')} ${overWords(th.k)}` : y;
}
