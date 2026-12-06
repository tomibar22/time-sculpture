# Study 8 — Four statements, 5 6 7 8 (Karaikudi R. Mani)

Source: a second phrase by Karaikudi R. Mani, transcribed by Tomer. File:
`yati-four-mani.timesculpture.json` (7 beats × 2 bars, 6 pulses a beat, ♩54, 84 pulses; the
same frame as study 7). Test: `src/engine/__tests__/studies.test.ts` (study 8).

## The shape

```
5 5 5 · 2 · 6 6 6 · 2 · 7 7 7 · 2 · 8 8 8      15 · 18 · 21 · 24 (+ 2 2 2) = 84
```

## What it does

1. **A widening yati said four times** (srotovaha): one stroke three times, its size growing
   5 → 6 → 7 → 8, a 2 between. Statements of 2½, 3, 3½, 4 beats: half a beat more each time.
2. **The mean falls between two sizes**: 5+6+7+8 = 26 = 4 × 6½. With three statements the mean
   is always a size (the middle one); with four it can sit between, so the plain "even" form
   (6½ 6½ 6½ 6½) cannot be played: only the shapes around it exist. The same 26 can be shared
   out as 8 7 6 5 (narrowing), 6 7 7 6 (swelling), 7 6 6 7 (pinched) …, each landing the same.
3. **Speed against the beat**: in a beat of 6, the 5s run ahead of it, the 6s are the beat, the
   7s and 8s drag behind: the phrase slows down from faster than the beat to slower. 6 6 6 starts
   one pulse before beat 3 and stays a pulse off the beat throughout; 8 8 8 begins on beat 4 of bar 2
   and is three strokes across four beats (3 against 4), ending on the 1.
4. **Study 7 folded up**: there, the cells "X 4" with X = 1 2 3 4 were 5 6 7 8 pulses long and
   were added one by one; here the same 5 6 7 8 are single strokes, each said three times. Same
   tala, tempo, subdivision and length (84 pulses). The two pieces are one number sequence
   written in two ways.

## In the app

- `rebalances` / `balanceName` (yati.ts) work in half sizes for four statements (`meanText`:
  "5+6+7+8 = 4×6½"); `yatiLabel` reads four statements, and a cell of the main size alone when
  there is a gap: **Fill → Yati** "Widening 5 → 6 → 7 → 8 · X X X, 2 between" (`yatiFills`
  builds four statements of 2–4 strokes with one gap stroke, between or before each).
- **Land → Yati ×4** (its own group) from `5 5 5`: "Widening 5 → 6 → 7 → 8 · X X X · 2 between ·
  5+6+7+8 = 4×6½", first in the group, fills the two bars exactly. Four statements rank on
  their own terms: exact, begun as written, widening / narrowing by the smallest step, a short gap.
- **Vary → Balanced**: 8 7 6 5, 6 7 7 6, 5 8 8 5, 7 6 6 7 … (same sum, same landing).
- **Outline**: the four statements, the last landing on the 1.
