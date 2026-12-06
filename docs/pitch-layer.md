# The melody's staff (the pitched layer)

A five-line staff with real notes, treble or bass clef, key signatures, accidentals note by
note, written as on paper. **It is a voice of its own, like another instrument's staff in a
score**: its notes are not tied to the tiles. The drums' two-line staff (engine/notation.ts) is
a separate layer; either can be shown alone, or both, one under the other (Tomer's decision).

## Model (engine/pitched.ts)

| where                | what                                                                                                                                   |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `meter.melody`       | `{a, b, pitches}` in beats, ascending, not overlapping; several pitches = a chord. Time not covered is rest.                           |
| `meter.melodyStaves` | where the staff is shown (spans in beats) when the device's view `ui.melody` is "where set"; "all" shows it everywhere, "off" nowhere. |
| `meter.keys`         | `{at, fifths, mode?}` from `at` (beats, on a pulse). None = C major.                                                                   |
| `meter.clefs`        | `{at, clef}` treble or bass, changed by hand only (Tomer's decision). None = treble.                                                   |
| pitch names          | spelled, never MIDI numbers (E♭ and D♯ stay different): step A–G, `#` `b` `x` `##` `bb`, octave 0–8, C4 = middle C (engine/pitch.ts).  |

All of these ride in `Form`, so every meter op (subdivision, bars added or removed, sections)
snaps and moves them like repeat signs. Writing (`writeMelody`) overwrites like a fill: a note
cut at its start keeps its head; notes that begin inside go.

## On paper (score/melody.ts, score/spacing.ts)

- Bravura (Steinberg's SMuFL font, Dorico's), cut to the glyphs used (`assets/bravura-subset.woff2`,
  ≈ 7 KB, SIL OFL), loaded on first use.
- **Clef and key signature at the start of every row** where the staff is shown, as on paper.
- **A note never crosses a bar line**: it is tied over it (unlike the drum layer, whose notes
  follow the tiles). **Values as written music counts them** (unlike the drum staff, where a
  pulse is always an eighth): a beat is a quarter, so a pulse is an eighth at 2:1, a sixteenth
  at 4:1, a thirty-second at 8:1, an eighth of a triplet at 3:1 (a 3 over the beat), a sixteenth
  of a 5-, 6- or 7-tuplet; whole beats join into half, dotted half and whole notes; a note is
  tied over the beat it crosses part-way. Sixteenths have two beams (a stub where a neighbour has
  one), thirty-seconds three; flags and rests to match.
- Heads on their pulse's tick, stems by the chord, beams within a beat, flags, dots in spaces,
  ledger lines, accidentals by the rule of written music (a sign holds to the bar line; a key
  change resets; a tied note shows none), in columns for chords, a second beside the stem, ties,
  rests, a whole-bar rest centred in an empty bar, bar lines, a final bar line.
- **Spacing, the compromise**: a row with the staff is no longer straight proportional time. It
  makes room (score/spacing.ts `warpRow`) for the clef and key at its start, key and clef changes,
  a bar line, and before every note for the one before (head, dot, flag), some air, and its own
  accidentals; the rest of the row is proportional and its end stays where it was. Tiles, band
  and both staves use the same map (`rowX` / `rowT`), so a tile and its note still line up; rows
  with the staff no longer align beat for beat with rows without it.

## Writing (state/melody.ts)

Keys (W to start, W or Esc to stop), after Dorico:

| key                 | does                                                                              |
| ------------------- | --------------------------------------------------------------------------------- |
| A–G                 | the pitch: the nearest one, with the key's sign                                   |
| ↑ ↓ / ⇧↑ ⇧↓ / ⌘↑ ⌘↓ | a step in the key / a semitone (to the key's note, else ♯ up, ♭ down) / an octave |
| − = 0               | flat, sharp, natural (typed before the letter too: "= f" is F♯)                   |
| 1–9                 | a note of that many pulses at the caret; the caret moves on                       |
| ⌥↑ ⌥↓               | the note just written (with a range: ↑ ↓ move every note in it)                   |
| Q                   | chord: the caret stays, the next digit adds a pitch to the same note              |
| ,                   | the next digit is a rest                                                          |
| ⌫                   | the note before the caret, or empty the range                                     |
| ⇧L / ⇧K             | clef from the caret / the key dialog                                              |
| T                   | Transpose…: an interval up / down, in the key or by semitones (selection or all)  |
| ⌘A                  | the whole piece as a range (also the melody past the last tile)                   |
| ⌘C ⌘X ⌘V            | the notes alone (`sliceMelody` / `pasteMelody`, text "C5:2 (2) E5+G5:2")          |

Touch (iPhone, iPad): the **pitch pad** over the number pad (letters, ♭ ♮ ♯, a step and an octave
up and down, Chord, Rest, MIDI, Clef, Key…, Transpose…, Done), shaped after Dorico for iPad's keypad and StaffPad;
the number pad's digits then write notes. **A tap on the staff** puts the caret on that pulse and
the pitch on that line or space (and starts writing). The ghost head at the caret shows what the
next digit writes.

**Tiles and notes together**: copying tiles (not writing notes) keeps the melody over a stretch
of whole tiles; pasting the same tiles writes those notes over them, one undo step.

**A MIDI keyboard** (state/midiIn.ts, Web MIDI; Chrome, Edge, Firefox, not Safari): MIDI on the
pad. A key writes a note at the caret, spelled in the key, of the length used last
(`ui.melodyLen`); a digit then only sets the length (Dorico's way); keys pressed while another
is held join its note as a chord.

## Sound

A plain sine per note (`playPitch`, audio/voices.ts): a soft attack, a slow fall, a soft release,
chords shared out. It sounds with the drums (both layers), where the staff is shown.

## Exports

- **MusicXML**: a part "Melody" (P2) above "Rhythm" (P1), only when there is a melody: real
  pitches, chords (`<chord/>`), keys (`<key>` with its mode) and clefs at the start and wherever
  they change (inside a bar too; a change inside a held note waits for the next note), ties over
  beat and bar lines, tuplets for beats of 3, 5, 6, 7 like the rhythm, accidentals as the app
  shows them (`<accidental>`: a sign holds to the bar line, a key change starts afresh). Tempo and
  rehearsal marks in the top part only; repeats, endings and double bars in both.
- **MIDI**: channel 2, the real pitch of every note of a chord, played out with the repeats,
  muted stretches left out. Whatever the view shows: the file is the piece.
- **JSON / share link / backup**: `melody`, `melodyStaff`, `keys`, `clefs` (docs/file-format.md).

## Values on paper

A beat is a quarter. Inside a beat the fewest plain or dotted values; whole beats join (half,
dotted half, whole); **on a beat, a beat and a half is a dotted quarter**; off the beat, half a
beat to half a beat is a quarter across the beat (not across the middle of a bar of four); **two
empty beats on the half of a bar of four are a half rest**. MusicXML writes exactly these
(`staffNotes`), so the export reads as the screen.
