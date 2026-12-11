# Study 10 — Shapes on 7 (Tomer)

Source: phrases on 7 that Tomer learned and wrote down. File: `shapes-on-7.timesculpture.json`
(7 beats × 37 bars, 4 pulses a beat, ♩105, a bar = 28 pulses). Test:
`src/engine/__tests__/studies.test.ts` (study 10); e2e `series.spec.ts`.

## The piece

Three sections, each one repeated. The same material said three ways.

```
A  bars 1–7     3 1 4 1 5                         14 pulses  (half a bar)
                3 3 2 4 4 2 5 5                   28         (a bar)
                3 3 3 3 4 4 4 3 5 5 5             42         (a bar and a half)
                each one after a silence as long as itself: it ends on beats 7, 21, 42

B  bars 8–27    X X X 3 3, X = 10, 9, 8 … 1       one every 2 bars, each ending on the 1

C  bars 28–36   10 10 10 3 3 [3] 9 9 9 3 3 [3] … 1 1 1 3 3     = 252 = exactly 9 bars
```

(The accents are Tomer's: in A on the tiles between, in C on the 3 between the statements.)

## What it teaches

1. **A yati said thicker.** 3 1 4 1 5 is a yati (3 → 4 → 5, a 1 between, and the last 1 is the
   1 that follows). Said twice over, every stroke of the main size comes twice and every other
   tile is twice as long: 3 3 **2** 4 4 **2** 5 5. Three times over: 3 3 3 **3** 4 4 4 **3**
   5 5 5. The phrase is then exactly k times as long, so what landed on the half bar lands on k
   half bars. This is a different way of making a phrase bigger than augmenting it (3 1 4 1 5 →
   6 2 8 2 10): the strokes stay as fast and there are more of them. Density goes up, the
   landing stays.
2. **A silence as long as the phrase.** In A each phrase comes after a silence of its own
   length, so phrase k takes 2k half bars and the ends fall on beats 7, 21, 42 (bars 1, 3 and
   6: 1, 1+2, 1+2+3).
3. **A countdown.** One shape, X X X 3 3, said again and again while X counts down 10 → 1.
   The fixed tail (3 3) is what you recognise; X carries the shape forward.
4. **The same countdown, spaced and back to back.** In B every statement has its own two bars
   and ends on the 1 by itself: the silence before it grows as X shrinks, so the whole thing
   speeds up. In C the statements run straight on, and the 1 each one landed on in B is now a
   stroke: an accented 3. So X X X 3 3 [3] is "the shape, then its landing". Nine 3s between ten
   statements: 3 × (55 + 2·10 + 9) = 252 = 9 bars. It lands by its arithmetic, not by padding.
5. **One pattern, two writings.** With "Last tile on the 1", the pattern X X X 3 3 3 gives both
   B (spaced, each last 3 is the 1 of its two bars) and C (back to back, the last 3 is the 1
   after the nine bars).

## In the app (engine/series.ts)

- `seriesOf(sizes)` reads a passage as a countdown or a count up: 4 or more statements of one
  shape whose main size steps by 1 or 2, the same 0–2 tiles between, the last tile maybe cut.
  `saySeries`, `seriesName` ("Countdown 10 → 1"), `seriesNote` ("X X X 3 3, 3 between").
- **Fill → Countdown** (`seriesFills`, `seriesLabel`): shapes "X X X f f", "X X f", "X f" …,
  X stepping through 4–12 statements, with f between or nothing. Counting all the way to 1 first.
- **Land → Countdown** (`seriesWays`): the pattern is the first statement; back to back, or with
  one of its other sizes between (written accented, as in C).
- **Land → Spaced**: one statement (of a countdown, or the pattern itself) in each equal part of
  the stretch, each ending where its part ends: "Countdown 10 → 1 · one every 2 bars" (B). Parts
  of whole bars first. The time before each is silence. With "Last tile on the 1" each last tile
  is the 1 of its part.
- **Land → Thicker** (`thicken`, `thickened`): the pattern twice, three, four times over, the
  tiles between accented. From 3 1 4 1 5: A's second and third phrases.
- **Fill → Yati** now reads 3 3 2 4 4 2 5 5 (a cell of two main strokes with a gap) and says what
  it is thicker than: "Widening 3 → 4 → 5 · X X, 2 between · 3 1 4 1 5 twice over"
  (`thickOf`, `thickYatiLabel`).
- **Outline** reads the ten statements of a countdown (the tiles between left out).

Not done yet: point 2 (a silence as long as the phrase) as its own way of laying out a series.
