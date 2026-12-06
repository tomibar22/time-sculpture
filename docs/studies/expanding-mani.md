# Study 7 — Expanding phrases (Karaikudi R. Mani)

Source: a phrase by Karaikudi R. Mani, transcribed by Tomer. File:
`expanding-mani.timesculpture.json` (7 beats × 2 bars, 6 pulses a beat, ♩54, 84 pulses).
Test: `src/engine/__tests__/studies.test.ts` (study 7). Land gives it back from `7 1 4`.

## The shape

```
7 | 1 4                       = 12   from the 1
7 | 1 4 | 2 4                 = 18   from beat 3
7 | 1 4 | 2 4 | 3 4           = 25   from beat 6
7 | 1 4 | 2 4 | 3 4 | 4 [4]   = 33   from beat 3 of bar 2, one pulse late; the last 4 is the 1
```

## What it does

1. **Two growths at once**: every phrase says the one before and adds a cell ("X 4"), and each
   new cell is a step longer than the last (X = 1, 2, 3, 4: cells of 5, 6, 7, 8). So the phrases
   grow by 6, then 7, then 8: the growth itself grows (srotovaha, one level deeper).
2. **A head said every time**: 7, the number of beats in the bar, opens every phrase.
3. **The last tile is the 1**: the fourth phrase's closing 4 is not played; it falls on the 1
   after the two bars (like the cut statements of studies 1 and 2).
4. **5 : 9**: the first two phrases are 30 pulses = 5 beats, on the grid; the last two are 54 =
   9 beats. Each of those crosses the beat (25 and 29 are not multiples of 6), but together they
   meet it again. The last phrase starts one pulse after a beat: the tension before the 1.
5. **A triangle**: 2 is heard in three phrases, 3 in two, the last X once. Each new cell stays
   in every phrase after it.

## In the app (engine/expanding.ts)

- `expandingOf(sizes)` reads a passage as 3–8 phrases, each the one before plus a cell of 1–3
  tiles whose growing slot steps evenly (never 0), the others fixed; expanding or contracting
  (longest first, gopuccha), the last tile maybe cut (on the 1). `phrasesOf`, `sayExpanding`.
- **Fill → Expanding** (`expandingFills`, `expandingLabel`): "Expanding 12 → 18 → 25 → 33 · 7,
  then X 4 with X 1 → 4, last on the 1" (phrase lengths count the cut tile).
- **Land → Expanding** (`expandingWays`): the pattern is the first phrase; its last one or two
  tiles are the cell, any of them the slot that grows. From `7 1 4`, 84 pulses, "Last tile on
  the 1": the study, filling the stretch exactly.
- **Outline** reads the four phrases (before, it misread the end as a korvai's mora).
- **Vary → Balanced** (`expandingTrades`): turned round (contracting, the same 84 pulses), and
  the head trading pulses with the cells (X starting higher, the head shorter), same landing.
