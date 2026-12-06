# Ideas for later (not built)

## A notation layer inside the tiles (Tomer, 2026-12-06)

Came from study 9 (Mani's phrase written in Western notation on two drums). Not now; maybe later.

- A second layer on the tiles in Western rhythmic notation, inside a tile or beside it, that can
  say what the outline alone does not:
  - **height**: at least two drums, high and low (Mani's H L L H H H H; the low 6s);
  - **the inside of a long tile**: a 9 played in many ways within itself (3 3 3, 4 5, a
    dotted figure…), while it stays one tile of 9.
- The point: add this element **without losing the logical outline**. The tiles stay the
  structure (what lands where, the yati, the sums); the notation is a reading of how each tile
  is played. Fill, Land, Vary and the Outline keep working on the tiles.
- Questions to settle first: inside the tile or a parallel lane under it; how it is written (a
  pad of note values, presets per size); is the inner rhythm heard on playback, exported to
  MusicXML / MIDI, and synced with the piece.

### Sketches and Tomer's choices (same day)

Sketches on a design canvas: A inside the tile, B a staff lane under the tiles, C notches on the
tile's edges, D open a tile (presets per size + High / Low per stroke), then B again on the app's
real grid and E "only where you want it".

- **B is the clearest** (Tomer). But the first B's stems were far too long (every stem reached
  one beam height for the whole row): stems must be a normal length (~3 spaces), a beam just
  above its own notes.
- **Never always on**: notes belong to stretches of time (a tile, a selection, a row, the whole
  piece), kept with the piece like muted stretches, so every edit moves / cuts them. A row is
  taller only where it has notes. A piece-wide switch: Off (hidden, not forgotten) · Where set ·
  Everywhere. UI idea: "♪ Notes" in the tile / range bars, key N, menu "Show / Hide notes here".
- **Alignment with the grid** (Tomer's worry): the staff hangs under the subdivision band; each
  note head sits on its pulse's tick (as the click pattern's heads do), so spacing is
  proportional, like the tiles; beat lines (red at the 1) may run through the staff.
  Note values follow the grid: 3 or 6 pulses to a beat → a pulse is an eighth (Mani's way);
  2 / 4 / 8 → a beat is a quarter; 3 / 5 / 7 among them get a tuplet bracket. A stroke longer
  than one value is tied (e.g. 5 eighths = half + eighth). Open: one note per stroke, or tied
  at beat lines.
