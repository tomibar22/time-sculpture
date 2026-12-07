# Drum notes and the melody's staff: a third review by use

Ways tried (simulated musicians, December 2026):

- **A. Desktop, by keys.** A phrase at 4:1 (5 5 6 | 3 3 3 3 4); ⇧N on each tile in turn to say
  how it is played (1 1 1 2L, 2 3, 3 3), Next from tile to tile, then Play.
- **B. iPhone, by touch.** 7 9 written on the pad; Notes under the 7, then Played as… to build
  2 2 3 and 3 3 3 on the new pad of sizes, Next, Done.
- **C. iPad, portrait and sideways.** A tile tapped, Write notes, a line written on the pitch pad
  (E 3 G 3 B 2 D 4 C 4), Done.
- **D. Desktop and iPhone, a swing line at 3:1** (2 1 2 1 3 3 | 2 1 2 1 6, ♩160, G major): drum
  strokes on two tiles, a melody with triplet values and a chord, both staves shown.

Each finding: what happened, what it should be, status.

## Bugs

1. **Write notes ignored the selected tile** (C). With a tile selected, Write notes and the first
   letter + digit wrote from the old caret (the top of the piece), not from the tile. It should
   begin where the selection begins. → **Fixed**.
2. **An empty grey pill after every toast** (D). The toast's text was cleared the moment it began
   to fade, so for a third of a second a blank pill stood over the dock. → **Fixed** (the text
   stays while it fades).

## Played as… (drum strokes)

3. **The drum switch stayed on Low for the next tile** (A). After building "1 1 1 2L" and Next,
   the next tile's strokes all came out low, unasked. A new tile starts on High. → **Fixed**.
4. **Hard to find on a phone or iPad** (B). Notes is in the tile bar, but Played as… only under
   More. When a tile's notes show, Played as… stands next to Notes. → **Fixed**.
5. **The same cell, played the same way, again and again** (A, D). A phrase repeats its cells
   (5 5 5, 3 3 3 3), and each had to be built anew. The window now offers "Every 5 like this
   (2 more)", one step to undo. → **Done**.

## Looked at and kept

6. The first letter written on an empty staff is the nearest to B4 (E → E5, as in Dorico). Kept.
7. The ♪ and 𝄞 buttons read "on" when the view is "where set" and nothing is set yet. Kept: a tap
   then shows them everywhere, as before.
8. Two fingers' worth of digits: Played as… takes keys 1–9 only; 10–16 are on its pad. Kept.

## A question for Tomer

9. **The drum staff and the melody's staff count differently** (A, B, D). The drum staff writes
   every pulse as an eighth, whatever the subdivision (a proportional picture), while the melody's
   staff writes real values (a 4:1 pulse is a sixteenth, 3:1 eighth triplets with a 3). With both
   shown, the same rhythm reads "quarter, eighth" above and "triplet quarter, triplet eighth"
   below, and a 7 at 4:1 shows as a half tied to a dotted quarter. Should the drum staff write
   real values too (sixteenths, triplets, the same as the melody and MusicXML)? Not changed
   without asking: it turns a deliberate rule around.
   → **Tomer's answer, done**: real values only when there is a melody (then both staves count
   alike: sixteenths, triplets with a bracket over the beat, ties over beat and bar lines);
   without one the drum staff stays proportional, an eighth = the current pulse.
