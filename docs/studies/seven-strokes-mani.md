# Study 9 — Seven strokes, held longer (Karaikudi R. Mani)

Source: a phrase by Karaikudi R. Mani, transcribed by Tomer, with his Western notation of it on
two drums (`seven-strokes-mani-notation.jpg`). File: `seven-strokes-mani.timesculpture.json` (7 beats × 1
bar, 6 pulses a beat, ♩65, 42 pulses). Test: `studies.test.ts` (study 9).

## The shape

```
1 1 1 1 1 1 1 · 6 · 1 2 1 2 1 2 1 · 6 · 1 3 1 3 1 3 1      7 · 6 · 10 · 6 · 13 = 42
```

## The notation (Western, two drums)

Tomer's line is Western notation on two heights (a high and a low drum), a beat = a dotted half
(six eighths): beamed strokes and the flagged `D` are eighths (1), `|` a quarter (2), `|.` a
dotted quarter (3), `|` with a hollow `o.` a dotted half (6). Heads above the middle line are the
high drum (H), below it the low drum (L):

```
1 1 1 1 1 1 1 · 6 · 1 2 1 2 1 2 1 · 6 · 1 3 1 3 1 3 1
H L L H H H H  L   H L L H H H H   L   H L L H H H H
```

- **The 6s are low**: each statement ends in a deep stroke held for a beat.
- **Every statement has one contour**: a high pickup, two lows, four highs. Grouped by drum
  they are 1 | 2 | 4, 1 | 3 | 6 and 1 | 4 | 8 pulses: the pickup, then a low stretch and a high
  stretch twice as long (1 : n : 2n).
- **Statement 1** is H L L H H H H too (confirmed by Tomer: the sixth note is high; in the photo
  it looked low), so the drums go 1 : 2 : 4 → 1 : 3 : 6 → 1 : 4 : 8.

So the drums show a second growth inside the yati: the held strokes grow 1 → 2 → 3, and with
them the low and high stretches, keeping their 1 : 2 proportion.

## What it does

1. **A yati of the hold**: the cell `1 X 1 X 1 X 1` three times, X = 1 → 2 → 3 (widening,
   srotovaha), a beat (6) between. 1 + 2 + 3 = 3 × 2: it lands where three statements of
   `1 2 1 2 1 2 1` with the same 6s would (10 · 6 · 10 · 6 · 10 = 42).
2. **The count stays, the space grows**: seven strokes every time (seven, the beats of the tala),
   7 → 10 → 13 pulses. The dual of study 2 (speeds), where the count stayed and every stroke got
   shorter; here only the held strokes grow, the short ones stay 1.
3. **Symmetric displacement**: the first 6 begins one pulse after beat 2, the last statement one
   pulse before beat 6; the 6s themselves stand a pulse off the beat (+1, then −1), and the last
   1 ends exactly on the 1.
4. **Mani's frame again**: 7 beats, 6 pulses, the number 7 (here the seven strokes). In study 7
   the cells "X 4" grew; in study 8 the strokes 5 → 8; here the holds inside a fixed cell.

## In the app

- **The drums are in the file** (the notation layer): every low stroke has `strokes: [-n]`, and
  `notes` shows the staff over the whole bar, so the piece opens as Tomer wrote it and plays the
  two drums.

- Fill already names it: "Widening 1 → 2 → 3 · 1 X 1 X 1 X 1, 6 between"; Vary → Balanced gives
  3 2 1, 2 2 2, 1 4 1.
- **Land** (new): the size that changes may be any size in the pattern, not only its most
  frequent (`Xs` in `yatiWays`): from `1 2 1 2 1 2 1` over the bar (beats of 6) the study comes
  first in Yati.
- **Outline** (fixed): a run of one size inside a statement is no inner tihai.
