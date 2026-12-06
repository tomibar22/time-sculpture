/**
 * Landing a pattern: a phrase of tiles said again and again so that it ends exactly where a
 * stretch of R pulses ends (a calculator for tihais and for patterns that cross the beat).
 * Everything is counted back from the end: the answer is where to begin.
 */
import { chainWays, halvingWays, korvaiWays, nestedWays, tailWays } from './longforms';
import type { GatiWay, LongWay } from './longforms';
import { speedsName } from './speeds';
import { expandingName, expandingNote, expandingWays, sayExpanding } from './expanding';
import {
  BALANCES,
  YATI_SHAPES,
  acrossPaths,
  meanText,
  templateOf,
} from './yati';

/** `even` and `free` are long–short ways (engine/longshort.ts); `yati` see engine/yati.ts. */
export type LandingKind =
  | 'repeat'
  | 'tihai'
  | 'yati'
  | 'yati4'
  | 'speeds'
  | 'expanding'
  | 'korvai'
  | 'nested'
  | 'chain'
  | 'tail'
  | 'halving'
  | 'gati'
  | 'gapped'
  | 'shape'
  | 'even'
  | 'free';

export interface PatternLanding {
  kind: LandingKind;
  /** The tiles written, in order. */
  sizes: number[];
  /** Pulses left before it begins (0 = it fills the stretch exactly). */
  lead: number;
  /** How many times the pattern is said. */
  times: number;
  /** Said with a tile of this many pulses between the times (a tihai when said three times). */
  gap?: number;
  /** Which of `sizes` are those gap tiles. */
  gaps?: number[];
  /** A shaped way: its name and a few words on what happens. */
  name?: string;
  note?: string;
  /**
   * The last tile is not written: it begins exactly where the stretch ends (on the 1, as the
   * last stroke of a tihai does). Its size.
   */
  on1?: number;
  /**
   * Where parts of it land by themselves before the end (pulses from its first written tile):
   * the inner tihais of a tihai of tihais, the first two korvais of three.
   */
  landings?: number[];
  /** A tihai of tihais: the [start, end] of each inner tihai's statements (from its first tile). */
  inner?: [number, number][][];
  /** A gati way (engine/longforms.ts): it also changes the subdivision of its beats. */
  gati?: GatiWay;
  key: string;
}

export interface LandOptions {
  /** The last tile falls on the end of the stretch (the 1) instead of ending there. */
  on1?: boolean;
  /** At most this many of each kind. */
  limit?: number;
  /**
   * Pulses in a beat, when every beat of the stretch has the same number: yati gaps of whole
   * beats are written as beat strokes (6 6), and ways whose gaps and start sit on beats come first.
   */
  beat?: number;
}

const sum = (a: readonly number[]) => a.reduce((x, n) => x + n, 0);

/**
 * Every way `pattern` lands on the end of R pulses:
 * - said k times, for every k that fits (the most first);
 * - as a tihai: three times with a gap tile between (its own tile, so "2 3" with a gap of 1 is
 *   2 3 1 2 3 1 2 3), for every gap that fits;
 * - any other number of times with a gap;
 * - shaped: worn away from the front or built up to the whole, broad then as written, as written
 *   then twice as fast, and running through (entering mid-pattern so the stretch is full).
 * With `on1` the last tile is left out of what is written and begins where the stretch ends.
 */
export function patternLandings(
  R: number,
  pattern: readonly number[],
  opts: LandOptions = {},
): PatternLanding[] {
  const limit = opts.limit ?? 16;
  if (!pattern.length || pattern.some((n) => !Number.isInteger(n) || n < 1)) return [];
  const p = sum(pattern);
  const out: PatternLanding[] = [];
  const seen = new Set<string>();
  /** Take a way if it fits; false when it is too long. */
  const take = (
    full: number[],
    more: Omit<PatternLanding, 'sizes' | 'lead' | 'on1'> & { ends?: [number, number][] },
  ): boolean => {
    const sizes = opts.on1 ? full.slice(0, -1) : full;
    const len = sum(sizes);
    if (len > R) return false;
    if (!sizes.length) return true;
    const id = `${R - len}:${sizes.join(' ')}`;
    if (seen.has(id)) return true;
    seen.add(id);
    const { ends, ...rest } = more;
    const l: PatternLanding = { ...rest, sizes, lead: R - len };
    if (ends) l.landings = ends.map(([e, last]) => e - (opts.on1 ? last : 0));
    if (l.gaps) l.gaps = l.gaps.filter((i) => i < sizes.length);
    if (opts.on1) l.on1 = full[full.length - 1]!;
    out.push(l);
    return true;
  };
  /** The pattern k times, with a tile of g pulses between (g = 0: none). */
  const said = (k: number, g: number) => {
    const sizes: number[] = [];
    const gaps: number[] = [];
    for (let i = 0; i < k; i++) {
      sizes.push(...pattern);
      if (g && i < k - 1) {
        gaps.push(sizes.length);
        sizes.push(g);
      }
    }
    return { sizes, gaps };
  };

  // so many times: the most first
  for (let k = 1; k <= 4 * limit; k++)
    if (!take(said(k, 0).sizes, { kind: 'repeat', times: k, key: `x${k}` })) break;
  const reps = out.splice(0).reverse().slice(0, limit);
  out.push(...reps);

  // tihais: three times, a gap tile between
  for (let g = 1, n = 0; n < limit; g++) {
    const s = said(3, g);
    const before = out.length;
    if (!take(s.sizes, { kind: 'tihai', times: 3, gap: g, gaps: s.gaps, key: `t${g}` })) break;
    n += out.length - before;
  }

  // yati: the cell three times, its main size changing, the mean (and so the landing) kept
  // three statements, then four (each with its own share, so neither crowds the other out)
  const yati: PatternLanding[] = [];
  const yati4: PatternLanding[] = [];
  for (const c of yatiWays(R, pattern, opts)) {
    const list = c.more.kind === 'yati4' ? yati4 : yati;
    if (list.length >= (list === yati4 ? limit : 2 * limit)) continue;
    const before = out.length;
    take(c.full, c.more);
    if (out.length > before) list.push(out.pop()!);
  }
  out.push(...yati, ...yati4);

  // speeds: the pattern said again with shorter (or longer) strokes, once or three times
  const speeds: PatternLanding[] = [];
  for (const c of speedWays(pattern)) {
    const before = out.length;
    take(c.full, c.more);
    if (out.length > before) speeds.push(out.pop()!);
  }
  // exact fits first; the plain ladder before the ways whose speeds change from time to time
  const across = (l: PatternLanding) => (l.name?.includes('|') ? 1 : 0);
  speeds.sort((x, y) => x.lead - y.lead || across(x) - across(y) || y.times - x.times);
  out.push(...speeds.slice(0, limit));

  // expanding: the pattern is the first phrase, each phrase after it adds a cell a step longer
  // (or the other way round); exact fits first, then those that begin soonest
  const grown: PatternLanding[] = [];
  for (const e of expandingWays(pattern)) {
    const full = sayExpanding(e);
    const before = out.length;
    take(full, {
      kind: 'expanding',
      times: e.xs.length,
      name: expandingName(e),
      note: expandingNote(e),
      key: `e${e.template.map((v) => v ?? 'x').join('.')}${e.xs.join('.')}${e.down ? 'd' : 'u'}`,
    });
    if (out.length > before) grown.push(out.pop()!);
  }
  grown.sort((x, y) => x.lead - y.lead || x.times - y.times);
  out.push(...grown.slice(0, limit));

  // the long forms (engine/longforms.ts): korvai, tihai of tihais, chain, tail, halving
  const on1 = !!opts.on1;
  const long = (ways: LongWay[]) => {
    for (const { full, ...w } of ways) take(full, w);
  };
  long(korvaiWays(R, pattern, on1, limit));
  long(nestedWays(R, pattern, on1, limit));
  long(chainWays(R, pattern, on1, Math.min(limit, 8)));
  long(tailWays(R, pattern, on1, Math.min(limit, 8)));
  long(halvingWays(R, pattern, on1));

  // any other number of times with a gap: those that begin soonest first
  const gapped: PatternLanding[] = [];
  for (const k of [2, 4, 5, 6, 7, 8]) {
    for (let g = 1; g <= 16; g++) {
      const s = said(k, g);
      const before = out.length;
      const ok = take(s.sizes, {
        kind: 'gapped',
        times: k,
        gap: g,
        gaps: s.gaps,
        key: `g${k}.${g}`,
      });
      if (out.length > before) gapped.push(out.pop()!);
      if (!ok) break;
    }
  }
  gapped.sort((x, y) => x.lead - y.lead || x.times - y.times);
  out.push(...gapped.slice(0, limit));

  // shaped
  const L = pattern.length;
  if (L >= 2) {
    const tails = pattern.map((_, i) => pattern.slice(i));
    take(tails.flat(), {
      kind: 'shape',
      times: L,
      name: 'Wearing away',
      note: 'loses its first tile each time',
      key: 'wear',
    });
    take(tails.reverse().flat(), {
      kind: 'shape',
      times: L,
      name: 'Building up',
      note: 'from its last tile to the whole',
      key: 'build',
    });
  }
  take([...pattern.map((n) => n * 2), ...pattern], {
    kind: 'shape',
    times: 2,
    name: 'Broad, then as written',
    note: 'twice as slow the first time',
    key: 'broad',
  });
  if (pattern.every((n) => n % 2 === 0)) {
    const half = pattern.map((n) => n / 2);
    take([...pattern, ...half, ...half], {
      kind: 'shape',
      times: 3,
      name: 'As written, then twice as fast',
      note: 'the fast one twice',
      key: 'fast',
    });
  }
  // running through: as many times as fit, and the tail of the pattern before them
  const last = opts.on1 ? pattern[L - 1]! : 0;
  const K = Math.floor((R + last) / p);
  let rem = R + last - K * p;
  if (K >= 1 && rem > 0) {
    const head: number[] = [];
    for (let i = L - 1; i >= 0 && rem > 0; i--) {
      const n = Math.min(pattern[i]!, rem);
      head.unshift(n);
      rem -= n;
    }
    take([...head, ...said(K, 0).sizes], {
      kind: 'shape',
      times: K,
      name: 'Running through',
      note: 'enters in the middle of the pattern',
      key: 'run',
    });
  }
  return out;
}

interface YatiWay {
  full: number[];
  more: Omit<PatternLanding, 'sizes' | 'lead' | 'on1'>;
}

/**
 * Yati ways, best first (each shape once, with its best gap): for every mean m (the cell with its main size m), shape and step d
 * (0–3), the gaps that make it land: exactly (written straight after one another, or with the
 * gap before each, as "6 6 | cell | 6 6 | cell | 6 6 | cell" does), and with a beat, gaps of
 * whole beats that leave a lead of whole beats. Exact fits, gaps on beats, and ways around the
 * cell as written (its size is the mean or one of the three) come first; then means near it.
 */
function yatiWays(R: number, cell: readonly number[], opts: LandOptions): YatiWay[] {
  const t0 = templateOf(cell);
  if (!t0) return [];
  const beat = opts.beat && opts.beat > 0 ? opts.beat : 0;
  const ways: (YatiWay & { score: number; order: number[] })[] = [];
  const gapOf = (G: number) =>
    G <= 0 ? [] : beat && G % beat === 0 ? Array<number>(G / beat).fill(beat) : [G];
  // three statements around a whole mean; four also around a half one (5 6 7 8 = 4×6½)
  const SHAPES: { k: number; list: { id: string; name: string; steps: readonly number[] }[] }[] = [
    { k: 3, list: YATI_SHAPES },
    // four said evenly is a plain repeat with a gap (kind 'gapped'): only the shapes
    { k: 4, list: BALANCES[4]! },
  ];
  // the size that changes: the cell's most frequent one, or any other size in it (study 9,
  // Mani: in 1 2 1 2 1 2 1 the held 2s change, 1 → 2 → 3, and the seven strokes stay)
  const Xs = [t0.x, ...[...new Set(cell)].filter((n) => n !== t0.x)];
  for (const [xi, X] of Xs.entries()) {
    const t = { x: X };
    const words = cell.map((n) => (n === X ? 'X' : String(n))).join(' ');
    const realizeX = (x: number) => cell.map((n) => (n === X ? x : n));
    for (const { k, list } of SHAPES)
      for (let m2 = 2; m2 <= 32; m2++)
        for (const [si, shape] of list.entries())
          for (let d2 = shape.id === 'even' ? 0 : 1; d2 <= (shape.id === 'even' ? 0 : 6); d2++) {
            const xs = shape.steps.map((st) => (m2 + st * d2) / 2);
            if (xs.some((x) => !Number.isInteger(x) || x < 1 || x > 16)) continue;
            const m = m2 / 2;
            const d = d2 / 2;
            const said = xs.map((x) => realizeX(x));
            const last = opts.on1 ? said[k - 1]![said[k - 1]!.length - 1]! : 0;
            const left = R + last - said.reduce((a, s) => a + s.reduce((b, n) => b + n, 0), 0);
            if (left < 0) continue;
            /** [gap, before each] pairs to try. */
            const tries: [number, boolean][] = [];
            if (left % (k - 1) === 0) tries.push([left / (k - 1), false]);
            if (left % k === 0 && left > 0) tries.push([left / k, true]);
            if (beat)
              for (let g = 1; g <= 4; g++)
                for (const each of [false, true]) {
                  const lead = left - (each ? k : k - 1) * g * beat;
                  if (lead > 0 && lead % beat === 0) tries.push([g * beat, each]);
                }
            for (const [G, each] of tries) {
              const gap = gapOf(G);
              const full: number[] = [];
              const gaps: number[] = [];
              said.forEach((s, i) => {
                if (G && (each || i > 0))
                  for (const n of gap) {
                    gaps.push(full.length);
                    full.push(n);
                  }
                full.push(...s);
              });
              const lead = left - (each ? k : k - 1) * G;
              const stmt = said[0]!.reduce((a, n) => a + n, 0);
              const score =
                k === 3
                  ? (lead === 0 ? 8 : 0) +
                    (beat && G % beat === 0 ? (G ? 4 : 2) : 0) +
                    (beat && lead % beat === 0 ? 1 : 0) -
                    Math.min(Math.abs(m - t.x), ...xs.map((x) => Math.abs(x - t.x))) +
                    // a gap no longer than a statement (a breath, not a hole)
                    (G > stmt ? -3 : 0)
                  : // four (study 8, 5 5 5 → 5 6 7 8): exact, begun as written, widening or
                    // narrowing by the smallest step, with a short gap
                    (lead === 0 ? 8 : 0) +
                    (xs[0] === t.x ? 4 : 0) +
                    (shape.id === 'widening' || shape.id === 'narrowing' ? 2 : 0) -
                    d2 -
                    (G > stmt ? 3 : 0) -
                    G / 10 +
                    (beat && G && G % beat === 0 ? 1 : 0);
              const gapWords = !G
                ? 'back to back'
                : `${gap.join(' ')} ${each ? 'before each' : 'between'}`;
              const S = xs.reduce((a, x) => a + x, 0);
              ways.push({
                full,
                score,
                order: [xi, Math.abs(m - t.x), m, G, each ? 1 : 0, si + 10 * (k - 3), d],
                more: {
                  kind: k === 4 ? 'yati4' : 'yati',
                  times: k,
                  gap: G || undefined,
                  gaps: gaps.length ? gaps : undefined,
                  name: `${shape.name} ${xs.join(' → ')}`,
                  note: `${words} · ${gapWords}${d ? ` · ${xs.join('+')} = ${meanText(S, k)}` : ''}`,
                  key: `y${k}${xi ? `X${X}` : ''}${shape.id}${m}.${d}.${G}${each ? 'e' : 'p'}`,
                },
              });
            }
          }
  }
  ways.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    for (let i = 0; i < a.order.length; i++)
      if (a.order[i] !== b.order[i]) return a.order[i]! - b.order[i]!;
    return 0;
  });
  // each shape once, with its best gap
  const once = new Set<string>();
  return ways.filter((w) => {
    const id = `${w.order[0]}.${w.order[2]}.${w.order[5]}.${w.order[6]}`;
    if (once.has(id)) return false;
    once.add(id);
    return true;
  });
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/**
 * The pattern at several speeds (laykari, engine/speeds.ts): its strokes ÷ g (g = their common
 * size, 3 for 3 3 3 3 3) said at multiples g, then smaller ones (3 → 2 → 1, 3 → 1 …) or the other
 * way round, with a closing stroke of the slowest size or none, once or three times (a tihai:
 * with "Last tile on the 1" its last closing stroke is the 1).
 */
function speedWays(pattern: readonly number[]): YatiWay[] {
  const g = pattern.reduce(gcd, 0);
  if (g < 2) return [];
  const unit = pattern.map((n) => n / g);
  const ladders: number[][] = [];
  const go = (cur: number[]) => {
    if (cur.length >= 2) ladders.push([...cur]);
    if (cur.length === 4) return;
    for (let m = cur[cur.length - 1]! - 1; m >= 1; m--) go([...cur, m]);
  };
  go([g]);
  const out: YatiWay[] = [];
  for (const l of [...ladders, ...ladders.map((x) => [...x].reverse())])
    for (const c of [g, 0]) {
      const said = [...l.flatMap((m) => unit.map((u) => u * m)), ...(c ? [c] : [])];
      // three times with the speeds turning round from one time to the next (3 2 1 | 2 2 2 | 1 2 3)
      for (const p of acrossPaths(l, 3).filter((x) => x.name !== 'leaving it')) {
        const full = p.vs.flatMap((v) => [
          ...v.flatMap((m) => unit.map((u) => u * m)),
          ...(c ? [c] : []),
        ]);
        out.push({
          full,
          more: {
            kind: 'speeds',
            times: 3,
            name: `Speeds ${p.vs.map((v) => v.join(' ')).join(' | ')} (${p.name})`,
            note: `${pattern.join(' ')}, the speeds changing each time${c ? `, ${c} closing` : ''}`,
            key: `s${l.join('.')}c${c}${p.name}`,
          },
        });
      }
      for (const times of [3, 1]) {
        const full = Array.from({ length: times }, () => said).flat();
        out.push({
          full,
          more: {
            kind: 'speeds',
            times,
            name: `${speedsName(l)}${times === 3 ? ' · three times' : ''}`,
            note: `${pattern.join(' ')} at ${l.length} speeds${c ? `, ${c} closing` : ''}`,
            key: `s${l.join('.')}c${c}x${times}`,
          },
        });
      }
    }
  return out;
}
