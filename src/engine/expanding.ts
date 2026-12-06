/**
 * Expanding phrases (study 7, Karaikudi R. Mani; the Carnatic srotovaha idea one level deeper):
 * every phrase says the one before and adds a cell, and each new cell is itself a step longer.
 *
 *   7 | 1 4                    = 12
 *   7 | 1 4 | 2 4              = 18
 *   7 | 1 4 | 2 4 | 3 4        = 25
 *   7 | 1 4 | 2 4 | 3 4 | 4 [4] = 33, the last 4 on the 1
 *
 * A head (here 7) said at the start of every phrase, then cells of one template ("X 4") whose
 * growing slot X steps (1 → 2 → 3 → 4). The phrases grow by 6, 7, 8: the growth itself grows.
 * Turned round (longest first) the same phrases contract (gopuccha) in the same time.
 */

export interface Expanding {
  /** Tiles at the start of every phrase. */
  head: number[];
  /** The cell: a size where it stays, null at the slot that grows. */
  template: (number | null)[];
  /** X of each cell, in the order the cells are added. */
  xs: number[];
  /** Longest phrase first (contracting). */
  down: boolean;
  /** The last tile is not written: it is the 1 after the passage. */
  cut: boolean;
}

const sum = (a: readonly number[]) => a.reduce((x, n) => x + n, 0);

export const cellOf = (e: Pick<Expanding, 'template'>, x: number): number[] =>
  e.template.map((v) => v ?? x);

/** The phrases as tiles, in the order they are said (the last one whole, even when cut). */
export function phrasesOf(e: Expanding): number[][] {
  const ps = e.xs.map((_, i) => [...e.head, ...e.xs.slice(0, i + 1).flatMap((x) => cellOf(e, x))]);
  return e.down ? ps.reverse() : ps;
}

/** Every tile of it, in order (without the last one when it is cut). */
export function sayExpanding(e: Expanding): number[] {
  const t = phrasesOf(e).flat();
  return e.cut ? t.slice(0, -1) : t;
}

/** Its length in pulses as written. */
export const expandingLength = (e: Expanding) => sum(sayExpanding(e));

const words = (e: Expanding) => {
  const cell = e.template.map((v) => (v === null ? 'X' : String(v))).join(' ');
  const xs = e.xs;
  return `${e.head.length ? `${e.head.join(' ')}, then ` : ''}${cell} with X ${xs[0]} → ${xs[xs.length - 1]}`;
};

/** "Expanding 12 → 18 → 25 → 33" (the phrases in pulses, the cut tile counted). */
export function expandingName(e: Expanding): string {
  const lens = phrasesOf(e).map(sum);
  return `${e.down ? 'Contracting' : 'Expanding'} ${lens.join(' → ')}`;
}

/** "7, then X 4 with X 1 → 4, last on the 1". */
export function expandingNote(e: Expanding): string {
  return `${words(e)}${e.cut ? ', last on the 1' : ''}`;
}

/** The passage as phrases: "7 | 1 4 · 7 | 1 4 | 2 4 · …" is too long; this is one line. */
export function expandingText(e: Expanding): string {
  return phrasesOf(e)
    .map((p, i, all) => {
      const s = p.join(' ');
      return e.cut && i === all.length - 1 ? `${p.slice(0, -1).join(' ')} [${p[p.length - 1]}]` : s;
    })
    .join(' · ');
}

const MAX_STEP = 3;

/**
 * Reads a passage as expanding (or contracting) phrases: 3–8 phrases, each the one before plus a
 * cell of 1–3 tiles (a cell of one tile is not cut), the cells one template whose growing slot
 * steps evenly (never 0), the rest fixed. Whole readings first; then the head of fewest tiles.
 */
export function expandingOf(t: readonly number[]): Expanding | null {
  const N = t.length;
  if (N < 8) return null;
  for (const cut of [false, true])
    for (const down of [false, true])
      for (let a = 1; a <= 3; a++) {
        if (cut && a < 2) continue;
        for (let m = 3; m <= 8; m++) {
          const rest = N + (cut ? 1 : 0) - (a * m * (m + 1)) / 2;
          if (rest < 0 || rest % m) continue;
          const h = rest / m;
          if (h + a < 2) continue;
          const e = readWith(t, h, a, m, down, cut);
          if (e) return e;
        }
      }
  return null;
}

function readWith(
  t: readonly number[],
  h: number,
  a: number,
  m: number,
  down: boolean,
  cut: boolean,
): Expanding | null {
  // the longest phrase: the last one said (expanding) or the first (contracting)
  const lens = Array.from({ length: m }, (_, i) => h + (i + 1) * a);
  const order = down ? [...lens].reverse() : lens;
  const starts: number[] = [];
  let at = 0;
  for (const l of order) {
    starts.push(at);
    at += l;
  }
  const L = h + m * a;
  const li = down ? 0 : m - 1;
  const longest = t.slice(starts[li], starts[li]! + L); // one short when it is cut and last
  // every phrase is the start of the longest
  for (let i = 0; i < m; i++) {
    const len = order[i]! - (cut && i === m - 1 ? 1 : 0);
    for (let j = 0; j < len; j++) if (t[starts[i]! + j] !== longest[j]) return null;
  }
  const head = longest.slice(0, h);
  const cells = Array.from({ length: m }, (_, j) => longest.slice(h + j * a, h + (j + 1) * a));
  // which slot grows: one, stepping evenly; the others fixed (the cut tile, missing from the
  // longest phrase only when it is the last phrase said, is not seen)
  const seen = (j: number, s: number) => cells[j]![s] !== undefined;
  let grow = -1;
  let step = 0;
  for (let s = 0; s < a; s++) {
    const vs = cells.map((c, j) => (seen(j, s) ? c[s]! : NaN)).filter((v) => !Number.isNaN(v));
    if (vs.every((v) => v === vs[0])) continue;
    if (grow >= 0 || vs.length < 3) return null;
    const d = vs[1]! - vs[0]!;
    if (!d || Math.abs(d) > MAX_STEP || vs.some((v, i) => i && v - vs[i - 1]! !== d)) return null;
    grow = s;
    step = d;
  }
  if (grow < 0) return null;
  const x0 = cells[0]![grow]!;
  const xs = Array.from({ length: m }, (_, j) => x0 + j * step);
  if (xs.some((x) => x < 1)) return null;
  const template = cells[0]!.map((v, s) => (s === grow ? null : v));
  // a fixed slot must be fixed in every cell where it is seen, the cut one included
  for (let s = 0; s < a; s++)
    if (s !== grow && cells.some((c, j) => seen(j, s) && c[s] !== template[s])) return null;
  const e: Expanding = { head, template, xs, down, cut };
  return sayExpanding(e).every((v, i) => v === t[i]) && sayExpanding(e).length === t.length
    ? e
    : null;
}

/** The name of a passage that expands or contracts (Fill's "Expanding" family). */
export function expandingLabel(t: number[]): string | null {
  const e = expandingOf(t);
  return e ? `${expandingName(e)} · ${expandingNote(e)}` : null;
}

/**
 * Expanding and contracting fills of exactly R pulses from `sizes`: a head of one or two tiles,
 * cells "X", "X f" or "f X", X stepping by 1 or 2, 3–5 phrases, cut or not. Its head is found from
 * the rest: m × head + the cells = R.
 */
export function expandingFills(R: number, sizes: readonly number[], limit = 60): number[][] {
  const S = [...new Set(sizes)].filter((n) => n >= 1 && n <= 16).sort((a, b) => a - b);
  const ok = new Set(S);
  const out: number[][] = [];
  if (R < 8 || !S.length) return out;
  const templates: (number | null)[][] = [[null]];
  for (const f of S) templates.push([null, f], [f, null]);
  for (const step of [1, 2, -1, -2])
    for (const tpl of templates)
      for (const x0 of S)
        for (let m = 3; m <= 5; m++) {
          const xs = Array.from({ length: m }, (_, j) => x0 + j * step);
          if (!xs.every((x) => ok.has(x))) continue;
          for (const cut of tpl.length > 1 ? [false, true] : [false])
            for (const down of [false, true]) {
              const bare: Expanding = { head: [], template: tpl, xs, down, cut };
              const cells = sayExpanding({ ...bare, cut: false });
              const last = down ? cellOf(bare, xs[0]!) : cellOf(bare, xs[m - 1]!);
              const body = sum(cells) - (cut ? last[last.length - 1]! : 0);
              const H = (R - body) / m;
              if (!Number.isInteger(H) || H < 1) continue;
              const heads: number[][] = [];
              if (ok.has(H)) heads.push([H]);
              for (const p of [...S].reverse())
                if (p < H && ok.has(H - p) && heads.length < 3) heads.push([p, H - p]);
              for (const head of heads) {
                out.push(sayExpanding({ ...bare, head }));
                if (out.length >= limit * 4) return out;
              }
            }
        }
  return out;
}

/**
 * Land: `pattern` is the first phrase (head and the first cell, the cell being its last one or
 * two tiles, any of them the slot that grows). Every way of 3–8 phrases, X stepping ±1 or ±2,
 * expanding or contracting, whole (the caller drops the last tile for "on the 1").
 */
export function expandingWays(pattern: readonly number[]): Expanding[] {
  const L = pattern.length;
  const out: Expanding[] = [];
  for (let a = 1; a <= Math.min(2, L - 1); a++) {
    const head = pattern.slice(0, L - a);
    const cell = pattern.slice(L - a);
    for (let s = 0; s < a; s++) {
      const template = cell.map((v, i) => (i === s ? null : v));
      for (const step of [1, -1, 2, -2])
        for (let m = 3; m <= 8; m++) {
          const xs = Array.from({ length: m }, (_, j) => cell[s]! + j * step);
          if (xs.some((x) => x < 1 || x > 16)) continue;
          for (const down of [false, true]) out.push({ head, template, xs, down, cut: false });
        }
    }
  }
  return out;
}

/**
 * The same phrases with other sizes and the same length (so the same landing): turned round
 * (contracting ↔ expanding), and the head trading pulses with the cells (X starting higher or
 * lower, or stepping otherwise, its first tile taking up the difference).
 */
export function expandingTrades(t: number[]): { sizes: number[]; label: string }[] {
  const e = expandingOf(t);
  if (!e) return [];
  const T = sum(t);
  const out: { sizes: number[]; label: string }[] = [];
  const add = (f: Expanding, why: string) => {
    const sizes = sayExpanding(f);
    if (sum(sizes) === T && sizes.join(' ') !== t.join(' '))
      out.push({ sizes, label: `${expandingName(f)} · ${why}` });
  };
  add({ ...e, down: !e.down }, e.down ? 'turned round: expanding' : 'turned round: contracting');
  const m = e.xs.length;
  const step0 = e.xs[1]! - e.xs[0]!;
  const trades: { f: Expanding; d: number }[] = [];
  for (const step of [...new Set([step0, 1, 2, -1, -2])])
    for (let x0 = 1; x0 <= 16; x0++) {
      const xs = Array.from({ length: m }, (_, j) => x0 + j * step);
      if (xs.some((x) => x < 1 || x > 16)) continue;
      if (step === e.xs[1]! - e.xs[0]! && x0 === e.xs[0]) continue;
      if (e.head.length === 0) continue;
      const f0: Expanding = { ...e, xs, head: [0, ...e.head.slice(1)] };
      const first = (T - sum(sayExpanding(f0))) / m;
      if (!Number.isInteger(first) || first < 1 || first > 16) continue;
      const f: Expanding = { ...f0, head: [first, ...e.head.slice(1)] };
      trades.push({ f, d: Math.abs(x0 - e.xs[0]!) + (step === step0 ? 0 : 4) });
    }
  trades.sort((p, q) => p.d - q.d);
  for (const { f } of trades.slice(0, 8))
    add(f, `head ${f.head[0]}, X ${f.xs[0]} → ${f.xs[m - 1]}, same sum`);
  return out;
}
