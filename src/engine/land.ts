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
  overWords,
  saySeries,
  seriesBetween,
  seriesName,
  seriesNote,
  seriesStatements,
  seriesWays,
  thickened,
} from './series';
import type { Series } from './series';
import { BALANCES, YATI_SHAPES, acrossPaths, meanText, templateOf } from './yati';

/** `even` and `free` are long–short ways (engine/longshort.ts); `yati` see engine/yati.ts. */
export type LandingKind =
  | 'repeat'
  | 'tihai'
  | 'yati'
  | 'yati4'
  | 'speeds'
  | 'expanding'
  | 'series'
  | 'spaced'
  | 'thick'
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
  /** Which of `sizes` are silence (a spaced way: the time before each statement). */
  rests?: number[];
  /** Which of `sizes` are written accented (the landing stroke between a countdown's statements). */
  accents?: number[];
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
  /** Pulses in a bar, when every bar of the stretch has the same number (spaced ways say bars). */
  bar?: number;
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
    if (l.rests) l.rests = l.rests.filter((i) => i < sizes.length);
    if (l.accents) l.accents = l.accents.filter((i) => i < sizes.length);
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

  // a countdown, a spaced countdown, the pattern said thicker (engine/series.ts, study 10)
  // (each written result once, here as everywhere: silences count as part of what is written)
  for (const l of seriesLandings(R, pattern, opts, limit)) {
    const id = `${l.lead}:${l.sizes.join(' ')}${l.rests ? `:r${l.rests.join('.')}` : ''}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(l);
  }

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

/** "2 bars", "bar", "3 beats", "56 pulses": a stretch of P pulses in the stretch's own words. */
function periodWords(P: number, opts: LandOptions): string {
  const n = (k: number, w: string) => (k > 1 ? `${k} ${w}s` : w);
  if (opts.bar && P % opts.bar === 0) return n(P / opts.bar, 'bar');
  if (opts.beat && P % opts.beat === 0) return n(P / opts.beat, 'beat');
  return n(P, 'pulse');
}

/**
 * Study 10 (Shapes on 7):
 * - `series`: the pattern is a countdown's first statement; X steps through 4 statements or
 *   more, back to back or with a landing stroke between (accented). Exact fits first, then those
 *   that count all the way to 1, then the longest.
 * - `spaced`: the countdown (or the pattern itself) with one statement in every equal part of
 *   the stretch, each ending where its part ends: on the 1 of every so many bars. With "Last tile
 *   on the 1" each statement's last tile is the 1 of its part. Parts of whole bars first.
 * - `thick`: the pattern said k times over (each stroke of its main size k times, every other
 *   tile k times as long, those accented), so it lands k times as far.
 */
function seriesLandings(
  R: number,
  pattern: readonly number[],
  opts: LandOptions,
  limit: number,
): PatternLanding[] {
  const on1 = !!opts.on1;
  const out: PatternLanding[] = [];
  const seen = new Set<string>();
  const keep = (l: PatternLanding) => {
    const id = `${l.kind}:${l.lead}:${l.sizes.join(' ')}:${(l.rests ?? []).join('.')}`;
    if (seen.has(id) || l.lead < 0 || !l.sizes.length) return;
    seen.add(id);
    out.push(l);
  };
  /** Written as a whole: the last tile dropped with "on the 1". */
  const whole = (full: number[], more: Omit<PatternLanding, 'sizes' | 'lead' | 'on1'>) => {
    const sizes = on1 ? full.slice(0, -1) : full;
    const len = sizes.reduce((a, n) => a + n, 0);
    const l: PatternLanding = { ...more, sizes, lead: R - len };
    if (on1) l.on1 = full[full.length - 1]!;
    if (l.accents) l.accents = l.accents.filter((i) => i < sizes.length);
    if (l.gaps) l.gaps = l.gaps.filter((i) => i < sizes.length);
    keep(l);
  };
  const ways = seriesWays(pattern);
  const reaches = (s: Series) => (Math.min(...s.xs) === 1 ? 0 : 1);

  // back to back
  const back: PatternLanding[] = [];
  for (const s of ways) {
    const full = saySeries(s);
    const before = out.length;
    const between = seriesBetween(s);
    whole(full, {
      kind: 'series',
      times: s.xs.length,
      name: seriesName(s),
      note: seriesNote(s),
      gaps: between.length ? between : undefined,
      accents: between.length ? between : undefined,
      key: `ser${s.template.map((v) => v ?? 'x').join('.')}:${s.xs.join('.')}:${s.between.join('.')}`,
    });
    if (out.length > before) back.push(out.pop()!);
  }
  const reach = (l: PatternLanding) => (l.name && /→ 1( |$)/.test(l.name) ? 0 : 1);
  back.sort((x, y) => x.lead - y.lead || reach(x) - reach(y) || y.times - x.times);

  // spaced: one statement in each of n equal parts
  const spaced: (PatternLanding & { rank: number[] })[] = [];
  const space = (stmts: number[][], s: Series | null, key: string) => {
    const n = stmts.length;
    if (n < 2 || R % n) return;
    const P = R / n;
    const written = stmts.map((t) => (on1 ? t.slice(0, -1) : t));
    if (written.some((t) => !t.length || t.reduce((a, v) => a + v, 0) > P)) return;
    // no air between them: that is a plain countdown or repeat, not a spaced one
    if (written.every((t) => t.reduce((a, v) => a + v, 0) === P)) return;
    const sizes: number[] = [];
    const rests: number[] = [];
    let lead = 0;
    written.forEach((t, i) => {
      const air = P - t.reduce((a, v) => a + v, 0);
      if (i === 0) lead = air;
      else if (air > 0) {
        rests.push(sizes.length);
        sizes.push(air);
      }
      sizes.push(...t);
    });
    const every = periodWords(P, opts);
    const l: PatternLanding & { rank: number[] } = {
      kind: 'spaced',
      sizes,
      lead,
      times: n,
      rests: rests.length ? rests : undefined,
      name: s ? `${seriesName(s)} · one every ${every}` : `×${n} · one every ${every}`,
      note: `${s ? seriesNote(s) : pattern.join(' ')}, each ${on1 ? 'with its last tile on' : 'landing on'} the end of its ${every}`,
      key: `spc${key}`,
      rank: [opts.bar && P % opts.bar === 0 ? 0 : 1, s ? reaches(s) : 2, -n],
    };
    if (on1) l.on1 = stmts[n - 1]![stmts[n - 1]!.length - 1]!;
    const before = out.length;
    keep(l);
    if (out.length > before) spaced.push(out.pop() as PatternLanding & { rank: number[] });
  };
  for (const s of ways)
    if (!s.between.length)
      space(
        seriesStatements(s),
        s,
        `${s.template.map((v) => v ?? 'x').join('.')}:${s.xs.join('.')}`,
      );
  for (let n = 2; n <= 16; n++)
    space(
      Array.from({ length: n }, () => [...pattern]),
      null,
      `r${n}`,
    );
  spaced.sort((x, y) => {
    for (let i = 0; i < x.rank.length; i++)
      if (x.rank[i] !== y.rank[i]) return x.rank[i]! - y.rank[i]!;
    return 0;
  });

  // said thicker: k times over
  const thick: PatternLanding[] = [];
  for (let k = 2; k <= 4; k++) {
    const th = thickened(pattern, k);
    if (!th) continue;
    const before = out.length;
    whole(th.sizes, {
      kind: 'thick',
      times: k,
      name: `${overWords(k)[0]!.toUpperCase()}${overWords(k).slice(1)}`,
      note: `each stroke of the main size ${k} times, the other tiles ${k} times as long: ${k} times as far`,
      gaps: th.others,
      accents: th.others,
      key: `thk${k}`,
    });
    if (out.length > before) thick.push(out.pop()!);
  }
  // with "on the 1" the pattern as written is cut already: its thicker forms end on the 1 too
  return [
    ...back.slice(0, limit),
    ...spaced.slice(0, limit).map(({ rank: _rank, ...l }) => l),
    ...thick,
  ];
}
