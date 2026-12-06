import { describe, expect, it } from 'vitest';
import shrinivas from '../../../docs/studies/mora-shrinivas.timesculpture.json';
import pillai from '../../../docs/studies/tail-pillai.timesculpture.json';
import viswanathan from '../../../docs/studies/kuraippu-viswanathan.timesculpture.json';
import compound from '../../../docs/studies/compound-mora.timesculpture.json';
import mani from '../../../docs/studies/expanding-mani.timesculpture.json';
import mani2 from '../../../docs/studies/yati-four-mani.timesculpture.json';
import mani3 from '../../../docs/studies/seven-strokes-mani.timesculpture.json';
import { patternLandings } from '../land';
import { expandingOf, expandingTrades, phrasesOf } from '../expanding';
import { shapeFills, shapeOf } from '../shapes';
import { rebalances, statementsOf } from '../yati';
import { halvings } from '../longforms';
import { outlineOf } from '../outline';

/** Studies 3–6 (docs/studies/): long forms from the literature, given back by the app. */
const sizes = (p: { start: { pulses: number }[]; ending: { pulses: number }[] }) => [
  ...p.start.map((g) => g.pulses),
  ...p.ending.map((g) => g.pulses),
];
const sum = (a: readonly number[]) => a.reduce((x, n) => x + n, 0);
const find = (R: number, pattern: number[], kind: string, written: number[]) =>
  patternLandings(R, pattern).find(
    (l) => l.kind === kind && l.sizes.join(' ') === written.join(' '),
  );

describe('study 3: a mora with eduppu (U. Shrinivas, after Field)', () => {
  const t = sizes(shrinivas);
  it('(3) [7] (3) [7] (3) from the second pulse of two rupaka cycles', () => {
    expect(t).toEqual([3, 7, 3, 7, 3]);
    expect(find(24, [3], 'tihai', t)).toMatchObject({ lead: 1, gap: 7 });
    expect(outlineOf(t).map((s) => [s.a, s.b])).toEqual([
      [0, 3],
      [10, 13],
      [20, 23],
    ]);
  });
});

describe('study 4: the tail korvai (Palani Subramania Pillai, after Nelson)', () => {
  const t = sizes(pillai);
  it('abcd ×3, bcd ×2, cd, c = 3a+5b+7c+6d = 96', () => {
    expect(sum(t)).toBe(96);
    const l = find(96, [10, 4, 4, 3], 'tail', t)!;
    expect(l.lead).toBe(0);
    expect(l.note).toContain('3a+5b+7c+6d = 96');
    // Nelson: 2 more in a and b gives 112, a misra cycle's worth
    expect(patternLandings(112, [10, 4, 4, 3]).some((w) => w.name?.includes('a+2 b+2'))).toBe(true);
  });
});

describe('study 5: kuraippu, 8 4 2 1 (T. Viswanathan, after Nelson)', () => {
  const t = sizes(viswanathan);
  it('56 → 28 → 14 → 7, the eduppu halving with them, traded: 8 cycles', () => {
    const p = [3, 3, 3, 5, 3, 3, 3, 5, 3, 3, 3, 5, 7, 7];
    expect(halvings(p).map(sum)).toEqual([56, 28, 14, 7]);
    const l = find(256, p, 'halving', t)!;
    expect(l.lead).toBe(8);
    expect(viswanathan.start.length).toBe(0);
  });
});

describe('study 6: a compound mora (after Nelson)', () => {
  const t = sizes(compound);
  it('the cell three times, then a mora of moras with 3 inside and 7 between', () => {
    expect(sum(t)).toBe(128);
    const mm = t.slice(27);
    expect(find(68, [4], 'nested', mm)?.landings).toEqual([18, 43, 68]);
    const o = outlineOf(mm);
    expect(o.filter((s) => s.depth === 0)).toHaveLength(3);
    expect(o.filter((s) => s.depth === 1)).toHaveLength(9);
  });
});

describe('study 7: expanding phrases (Karaikudi R. Mani)', () => {
  const t = sizes(mani);
  const e = expandingOf(t)!;
  it('7 | 1 4 · 7 | 1 4 | 2 4 · … · 7 | 1 4 | 2 4 | 3 4 | 4 [4 on the 1]', () => {
    expect(sum(t)).toBe(84);
    expect(e).toMatchObject({ head: [7], template: [null, 4], xs: [1, 2, 3, 4], cut: true });
    expect(e.down).toBe(false);
    expect(phrasesOf(e).map(sum)).toEqual([12, 18, 25, 33]);
    expect(shapeOf(t)).toMatchObject({ family: 'expanding' });
    expect(shapeOf(t)!.label).toContain('Expanding 12 → 18 → 25 → 33');
  });
  it('the outline reads its four phrases, the last landing on the 1', () => {
    expect(outlineOf(t).map((s) => [s.a, s.b])).toEqual([
      [0, 12],
      [12, 30],
      [30, 55],
      [55, 84],
    ]);
  });
  it('Land gives it back from its first phrase, 7 1 4, with the last tile on the 1', () => {
    const l = patternLandings(84, [7, 1, 4], { on1: true }).find(
      (w) => w.kind === 'expanding' && w.sizes.join(' ') === t.join(' '),
    );
    expect(l).toMatchObject({ lead: 0, on1: 4, times: 4 });
  });
  it('Fill builds it, and Vary turns it round in the same time', () => {
    expect(
      shapeFills(84, [1, 2, 3, 4, 7], 400).some((f) => f.sizes.join(' ') === t.join(' ')),
    ).toBe(true);
    const turned = expandingTrades(t).find((r) => r.label.includes('contracting'))!;
    expect(sum(turned.sizes)).toBe(84);
    expect(turned.sizes.slice(0, 8)).toEqual([7, 1, 4, 2, 4, 3, 4, 4]);
  });
});

describe('study 8: four statements, 5 6 7 8 around 6½ (Karaikudi R. Mani)', () => {
  const t = sizes(mani2);
  it('5 5 5 · 2 · 6 6 6 · 2 · 7 7 7 · 2 · 8 8 8: a widening yati said four times', () => {
    expect(sum(t)).toBe(84);
    expect(statementsOf(t)).toMatchObject({ k: 4, xs: [5, 6, 7, 8], gap: [2] });
    expect(shapeOf(t)).toEqual({
      family: 'yati',
      label: 'Widening 5 → 6 → 7 → 8 · X X X, 2 between',
    });
    expect(outlineOf(t).map((s) => [s.a, s.b])).toEqual([
      [0, 15],
      [17, 35],
      [37, 58],
      [60, 84],
    ]);
  });
  it('the same sum shared out again: 8 7 6 5, 6 7 7 6, …, all = 4×6½', () => {
    const r = rebalances([5, 6, 7, 8]);
    expect(r.map((x) => x.xs.join(' '))).toContain('8 7 6 5');
    expect(r.map((x) => x.xs.join(' '))).toContain('6 7 7 6');
    expect(r.every((x) => x.sum.endsWith('= 4×6½'))).toBe(true);
  });
  it('Fill builds it, Land gives it back from its first statement', () => {
    expect(
      shapeFills(84, [2, 5, 6, 7, 8], 400).some((f) => f.sizes.join(' ') === t.join(' ')),
    ).toBe(true);
    const l = find(84, [5, 5, 5], 'yati4', t)!;
    // first among the four-statement ways (its own group in Land)
    expect(
      patternLandings(84, [5, 5, 5], { beat: 6 }).find((w) => w.kind === 'yati4')?.sizes,
    ).toEqual(t);
    expect(l).toMatchObject({ lead: 0, times: 4, gap: 2 });
    expect(l.note).toContain('5+6+7+8 = 4×6½');
  });
});

describe('study 9: seven strokes, held longer (Karaikudi R. Mani)', () => {
  const t = sizes(mani3);
  it('the drums: high pickup, a low stretch, a high one twice as long (1:2:4 → 1:3:6 → 1:4:8)', () => {
    const groups = mani3.start as { pulses: number; strokes?: number[] }[];
    const low = groups.map((g) => (g.strokes?.[0] ?? 1) < 0);
    // runs of one drum, in pulses: each statement 1 | n | 2n, a low 6 between
    const runs: number[] = [];
    groups.forEach((g, i) => {
      if (i > 0 && low[i] === low[i - 1]) runs[runs.length - 1]! += g.pulses;
      else runs.push(g.pulses);
    });
    expect(runs).toEqual([1, 2, 4, 6, 1, 3, 6, 6, 1, 4, 8]);
  });
  it('1×7 · 6 · 1 2 1 2 1 2 1 · 6 · 1 3 1 3 1 3 1: the held stroke widens 1 → 2 → 3', () => {
    expect(sum(t)).toBe(42);
    expect(statementsOf(t)).toMatchObject({ k: 3, xs: [1, 2, 3], gap: [6] });
    expect(shapeOf(t)).toEqual({
      family: 'yati',
      label: 'Widening 1 → 2 → 3 · 1 X 1 X 1 X 1, 6 between',
    });
  });
  it('the outline reads three statements (no tihai inside the seven 1s)', () => {
    expect(outlineOf(t).map((s) => [s.a, s.b, s.depth])).toEqual([
      [0, 7, 0],
      [13, 23, 0],
      [29, 42, 0],
    ]);
  });
  it('Land gives it back from the middle statement, the held 2s changing', () => {
    const ys = patternLandings(42, [1, 2, 1, 2, 1, 2, 1], { beat: 6 }).filter(
      (l) => l.kind === 'yati',
    );
    expect(ys[0]).toMatchObject({ sizes: t, lead: 0, gap: 6 });
    expect(ys[0]!.note).toContain('1 X 1 X 1 X 1');
  });
});
