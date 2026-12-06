# The melody's staff: a review by use (simulated users)

Ways tried: a jazz pianist on a computer writing a line by keys (Bb major / G minor, chromatic
approaches, chords, long notes over the bar line, transposing); a teacher on an iPad (portrait and
held sideways) with the pitch pad; a player on an iPhone starting from nothing; the exports
(MusicXML, MIDI, JSON, share link). Each finding: what happened, what it should be, status.

## Bugs

1. **Note values ignored the subdivision** (major). A pulse was always drawn as an eighth (the
   drum layer's proportional rule), so 4:1 eighths came out as eight quarter notes in a 4/4 bar,
   two beats of 4:1 as a half tied to a half, and a beat of rest as a half rest. Written music
   must add up: a beat is a quarter, a 4:1 pulse a sixteenth, 3:1 eighth triplets (with a 3),
   5/6/7 sixteenth tuplets, 8:1 thirty-seconds; whole beats join into half, dotted half and whole
   notes. MusicXML already did this. → **Fixed** (`staffNotes` gives `vt` and `tuplet`;
   sixteenth / thirty-second beams with stubs, flags and rests; tuplet numbers).
2. **↑ ↓ did not transpose a selection of tiles** (⌘A, a tapped tile): only a pulse range moved
   the notes; the arrows changed the pitch cursor instead. → **Fixed** (any selected region).
3. **iPhone: the staff was hidden under the dock** right after "Write notes": the pitch pad and
   the number pad cover two thirds of the screen and keep-in-view only kept the tiles in sight.
   → **Fixed** (while writing, the caret's staff is what is kept in view).
4. React warning: the pitch pad's letter keys had no `key`. → **Fixed**.
5. The pitch pad's Clef / Key… / Done were in the monospace face (Clef looked like code). →
   **Fixed** (body face, like Chord and Rest).
6. MusicXML: a key or clef change inside a held note was dropped. → **Fixed** (it waits for the
   next note), with tests.

## Convenience

7. The letter keys pick the nearest octave from the last pitch (as Dorico), good; but after a
   clef change the cursor jumps an octave silently. Kept (the toast says the clef).
8. A digit is a length in pulses, not a note value (Dorico's 5 = quarter). Kept: it is the app's
   one language (tiles are written the same way), and it works whatever the subdivision.
9. Writing begins where the caret is; a caret put a pulse late leaves a rest before the first
   note. Expected, and visible now that values are right.

## Ideas (done in the next round)

10. A "Transpose…" dialog (an interval, up / down, in the key or chromatic) for people who do not
    know the arrow keys. → **Done** (T, the pad, the range bar's More).
11. Copy and paste of notes (with or without the tiles under them). → **Done** (⌘C/X/V while
    writing notes: the notes alone; tiles copied keep the notes over them).
12. A MIDI keyboard (Web MIDI) to play pitches in: the cursor follows the key pressed, a digit
    writes it. → **Done**, Dorico's way: a key writes at the length used last, a digit sets the
    length, keys held together are a chord.
13. Dotted values across a beat (a dotted quarter starting on a beat of 2:1 is written as a
    quarter tied to an eighth today: correct, but Dorico would write the dotted quarter). →
    **Done**, and a quarter across the beat off the beat (not over the middle of a bar of 4).
14. Half rests for two empty beats in 4/4 (now: two quarter rests). → **Done**.
15. ⌘A while writing notes covered only the tiles' span, so notes past the last tile could not
    be transposed with it. → **Done** (the whole piece as a range).
16. MusicXML wrote the melody by its own rules, not the staff's. → **Done** (from `staffNotes`).
