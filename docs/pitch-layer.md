# The pitched layer (groundwork)

A second, optional notation layer: real notes on a five-line staff, treble or bass clef, key
signatures at the start and at changes, accidentals note by note. It sits on the drum layer
(engine/notation.ts): **a tile stays one tile, its strokes say how it is played, and each stroke
may now also sing a note or a chord.** Fill, Land, Vary, the outline and every op still see only
the tiles.

Status: the model, the carrying rules, the file and the voice are written and tested. Nothing is
drawn, played or entered yet; that is the build round, after the decisions below.

## Model

| where                  | what                                                                                                                                |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `doc.pitches[groupId]` | one list per stroke (`strokesOf`): `[["Eb4", "G4"], ["Bb3"]]`. Several names = a chord, an empty list = an unpitched (drum) stroke. |
| `meter.keys`           | `{at, fifths, mode?}`: from `at` (beats, on a pulse) the key has `fifths` sharps / flats (−7 … 7). None = C major.                  |
| `meter.clefs`          | `{at, clef}`: treble or bass from `at`. None = treble.                                                                              |
| pitch names            | spelled, never MIDI numbers, so E♭ and D♯ stay different: step A–G, `#` `b` `x` `##` `bb`, octave 0–8, C4 = middle C.               |

Spelling matters for a jazz musician (a ♯11 is not a ♭5), so the name is what is stored; MIDI and
frequency are derived (`midiOf`, `freqOf`). When a note is entered by sound (a keyboard),
`spell(midi, fifths)` picks the key's own name, else a natural, else ♯ in sharp keys and ♭ in flat
ones.

## How pitches follow edits

The store's `commit` runs `carryPitches(prev, carryStrokes(prev, next))`, after chords, colours and
accents:

- same strokes: the pitches stay;
- the strokes changed (a new preset, a subdivision change that rescales them): each new stroke
  takes the pitch that was sounding where it begins, so `C . E .` played as four eighths is
  `C C E E`;
- a split shares them by time (a stroke cut in two sings on both halves);
- a merge joins them; a plain group merged into a sung one keeps its own stroke (so a merge never
  loses a note);
- +1 / −1 keep them by place;
- copy / paste / Duplicate / Swap / a range copy carry them; Fill / Land / Vary write new tiles
  without pitches (as with chords).

Keys and clefs ride in `Form`, like repeat signs and mutes: a subdivision change keeps their time,
bars added or removed move them, a key inside removed bars moves to the cut (it still holds for
what follows), and a change that repeats what already holds is dropped.

## Accidentals (`accidentalsShown`)

The rule of written music, applied per bar: a sign holds to the bar line; a key change resets
what is held; a tied note shows no sign and holds nothing over; the notes of a chord are judged
together. `pitchedStrokes(doc)` returns every sung stroke in time order with its key, clef, bar
and the sign to show over each pitch (`null` = none, `0` = natural).

## Sound

`playPitch(t, names, seconds, level)` (audio/voices.ts): a plain sine per note, as asked: a 12 ms
attack (no click), a slow fall to about two thirds while the note lasts, and a soft release, so
repeated notes are told apart without anything hard. Low notes are lifted and high ones softened
(`pitchLevel`) so every register reads as present; a chord is shared out so it is no louder than
one note. It uses the drum's fader for now; the build round can give it a fader of its own. A
sung stroke would sound instead of the drum stroke (the drum is still heard for unpitched
strokes).

## File

`FileGroup.pitches` (one list per stroke), `keys` `{atBeat, fifths, mode?}`, `clefs`
`{atBeat, clef}`. Names that cannot be read and keys out of range are dropped on load. See
file-format.md.

## Decisions for Tomer (sketches: the "pitched notes: decisions" design canvas)

1. **Where the clef and key go.** The tiles are proportional; a clef and key need room a pulse
   lacks. (A1) every row starts with them, all rows shifted alike; (A2) a small window at the start
   and at changes, the grid untouched; (A3) named in the lane above, every accidental written on
   its note.
2. **One staff or two.** (B1) the drum's two lines and the five-line staff each their own layer;
   (B2) the five-line staff replaces the drum lines where it is on, unpitched strokes as × heads.
3. **Accidentals at narrow pulses.** (C1) before the note, small, as on paper; (C2) above, on the
   note's pulse; (C3) coloured heads, no signs (a practice view).
4. **Entering notes.** (D1) a piano keyboard in the dock; (D2) typed names; (D3) letter keys on a
   computer; a MIDI keyboard later.

Also open: does a sung stroke still play the drum under it (or only the sine)? Should the clef
follow the notes automatically (`suggestClef`) or only by hand? Transpose a selection (by
semitones, or in the key: `transposeInKey`)?

## Build round (after the answers)

Staff geometry and drawing (score/staff.ts, a pitched variant), the key / clef markers, entry
UI, the player sounding `playPitch` for sung strokes, MusicXML with real pitches, key and clef
(`<key><fifths>`, `<clef>`, `<accidental>`), MIDI note numbers on channel 1, help and e2e.
