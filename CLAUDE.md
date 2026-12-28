# Time Sculpture — working notes for Claude

Personal web app for a jazz pianist/composer (Tomer) to compose rhythmic phrases by building and
sculpting groups ("tiles") of pulses inside cycles, so every phrase lands on beat 1 of the next
cycle. Used daily on iPhone (home-screen PWA), iPad and desktop. Deployed on Vercel from `main`.

**Three devices, always** (user's rule): unless the user says otherwise, every change must work
and look right on desktop, iPad and iPhone. Check all three (e2e projects `desktop`, `ipad`,
`iphone`; screenshots at iPad Pro 11 portrait and landscape when the layout changes).

`docs/prototype.html` is the behavioural reference (interactions, edge cases, feel). Never copy
its code; rebuild cleanly. Priorities: musical-model correctness → calm, spacious UI → speed →
breadth. Every gesture has a keyboard and a button equivalent.

## Design principles

Tomer's principle, in design and in everything: cleanliness, elegance, less is more. Say more with less. A character holding a gun doesn't need to wave it to be threatening; when something is strong, nothing else is needed. Before adding anything, ask whether it earns its place.

- Hebrew names (album titles, pieces) stay in Hebrew letters, never transliterated.
- His preferred palette (tomi.notes): Sky `#7D92AA`, Haze `#CED9D5`, Dark sand `#7A694D`, Horizon `#8C8E85`, Pale sky `#AFBBC0`, Sand `#88795F`. The default for anything new; an established palette stays unless he asks.

## Workflow

- The user wants every milestone **merged into `main` and pushed** (they review on Vercel).
  Develop on the session's branch, then fast-forward/merge into `main` and push both.
- `vercel.json` turns off Vercel deployments of `claude/**` branches (their previews failed at the
  Neon integration's database provisioning and emailed the user each push); only `main` deploys.
- Small, well-named commits. After each milestone, report: what works, what's next, decisions.
- Keep this file updated when the model, conventions, or tokens change.

## Commands

- **CI** (`.github/workflows/ci.yml`, on every push to `main`): `check` = typecheck, lint, test,
  build (locally: **`npm run check`**, one command that stops at the first failure); `e2e` = Playwright with `CI=1` (a failed run uploads `test-results/` as the artifact `e2e-results`; `line.spec.ts` keeps traces of its failures). Before pushing, run them as CI does, with `set -e` and
  **never through a pipe** (`npm run lint | tail` hides both the error and the exit code: a lint
  error once slipped through that way and failed five pushes in a row, and again in December 2026: run `npm run check` itself).

- `npm run dev` · `npm run build` · `npm run typecheck` · `npm run lint`
- `npm test` (Vitest, engine + store) · `npm run coverage` · `npm run e2e` (Playwright)
- Playwright is pinned to the version matching the pre-installed Chromium; do not run
  `playwright install` in the cloud container.

## Stack

Vite + React 18 + TS strict (`noUncheckedIndexedAccess`). Zustand (undoable document slice +
UI slice). One Canvas 2D score; everything else semantic HTML. Web Audio lookahead scheduler.
Plain CSS with custom-property tokens. @fontsource fonts. vite-plugin-pwa. idb-keyval library.

## Folder structure

```
src/engine/        pure TS, no React/DOM. Fully unit + property tested.
  vary.ts          variations of a passage (same length): reverse, rotate, regroup, shuffle
  types.ts         Doc, Meter, Item (Group | Space), Report, OpResult
  grid.ts          meter → pulse grid (times in beats), nearest/floor/ceil pulse
  doc.ts           helpers, syncSpace, invariants (checkInvariants/assertValid), docFrom (tests)
  selection.ts     selected indices, contiguity, range, insertionIndex (drop target)
  count.ts         BigInt tiling counts, tray states, uniform random tiling
  playback.ts      nextPulse (walks beat-time), pitchForSize (pentatonic)
  ops/items.ts     add, split, merge, duplicate, remove, toggleKind, fills, clear
  ops/shape.ts     reshapeLine, stretchEdge, snap helpers
  ops/move.ts      reorder (Place), slide (unused by the UI), stepDelta, clampSlide
  ops/place.ts     placeAt / stepPlace: drag and arrows put groups down whole (Pulse/Beat)
  ops/meter.ts     setSubdivision, resizeMeter
  ops/bars.ts      setBars (metre / bar patterns), insertBars, removeBars, setRowSize
  yati.ts          yati: a cell said 3 times, its main size changing around a mean (templateOf)
  speeds.ts        speeds (laykari): one phrase at several speeds, 3 3 3 · 2 2 2 · 1 1 1
  longshort.ts     long–short shapes ("L S S"): parseLS, longShortOf, realizeLS, lsLandings
  expanding.ts     expanding phrases: each the one before + a cell a step longer (study 7, Mani)
  series.ts        countdowns (X X X 3 3, X 10 → 1), spaced or back to back; a yati said thicker
                   (3 1 4 1 5 → 3 3 2 4 4 2 5 5) (study 10, Shapes on 7)
  longforms.ts     Land's long forms: korvai, tail, halving (kuraippu), chain, nested, gati
  outline.ts       outlineOf (statements of a passage), whereWords / isOnOne (where a pulse is)
  notation.ts      the notation layer: strokes inside a group (drums), notes (valuesFor, notesOf)
  pitch.ts         pitches: spelling, clefs, staff steps, keys, accidentals (the pitched layer)
  pitched.ts       the melody: its own voice of notes (meter.melody), keys / clefs, staffNotes
  ops/edit.ts      text-editor ops: insertGroups, replaceGroups, resizeGroup(s), reverseGroups,
                   copyGroups, formatGroups / parseGroups ("3 (2) 4"), trimEdge
src/state/         Zustand store: document (undo/redo) + ui; actions.ts, editing.ts (caret)
src/audio/         AudioContext unlock, scheduler, voices, interface sounds
src/score/         canvas: geometry, draw, hit-testing, gestures; staff.ts (drums), melody.ts +
                   spacing.ts + musicFont.ts (the melody staff, Bravura)
src/components/    header, toolbar, selection bar, status, keypad (number pad) + transport dock,
                   library, rows, options, help, toasts
src/export/        printed score sheet (sheet.ts, also the PNG picture), a tiny PDF writer
                   (pdfWriter.ts), MusicXML (musicxml.ts) and MIDI (midi.ts) writers
src/persistence/   IndexedDB library, JSON import/export, share links, sync (sync.ts)
api/sync.ts        Vercel Function: the shared library in Neon Postgres
src/styles/        tokens.css, global.css
e2e/               Playwright specs (iPhone 14 + desktop)
```

## Domain model (src/engine)

- **Meter**: `beatsPerCycle` 3–13 (no denominator), `cycles` 1–999 (`MAX_CYCLES`; user request: no bar limit), `subdivision[beat]` 1–8 for
  every beat of the piece (length = beats × cycles).
- **Grid**: pulse j of beat b (d pulses) starts at time `b + j/d` (beats). `TS` = Σ subdivisions.
  `times[TS] = NB`. Tempo is beats/min, so a beat always lasts the same; only density changes.
- **Items**: ordered `Group {id, kind: 'sound'|'rest', n}` plus exactly one
  `Space {id: 'space', kind: 'space', n}`. The space's `n` is _derived_ (TS − Σ groups) and
  recomputed by `syncSpace` at the end of every op. Before the space = "the start"; after it =
  "the ending". The ending is anchored to the end, so the phrase always lands on 1.
- **Ids**: minted from `doc.nextId` (`g1`, `g2`, …) so ops are pure/deterministic. Ids are never
  reused. Split keeps the id on the first half; merge keeps the first id.

### Invariants (enforced by every op, checked by fast-check)

1. Group sizes ≥ 1 (space may be 0); all sizes are integers.
2. Σ sizes = TS.
3. Exactly one space.
4. Ids unique; carried over or brand new (and then listed in `report.created`).
5. A failed op (`report.ok === false`) returns the same `doc` object.
6. Meter values in range; `subdivision.length = beats × cycles`.

### Operations — all pure, `(doc, …) → { doc, report }`

Report: `ok, reason?, moved, shortened, covered, created, removed, startsMoved, absorbed`.

- `add(size, kind, 'start'|'end'|{index})` — start = just before the space; end = just after.
- `reshapeLine(leftId, leftSize)` — pair keeps its total, each side ≥ 1.
- `stretchEdge(id, size)` — group touching the space grows into it / shrinks back.
- `split` (ceil/floor), `merge` (contiguous ≥ 2; rest only if all rests), `duplicate` (needs room;
  copies go after the last selected), `remove` (**in place**, user request: the removed groups'
  time becomes empty, no other group moves; empty time beside the open space joins it.
  Backspace / Delete at a caret reach across empty time to the tile beyond, and the caret goes
  to the far edge of the emptied stretch), `toggleKind` (any sound → all rest, else all sound).
- **`placeAt(ids, s)` / `stepPlace(ids, dir, step)`** (ops/place.ts; the drag and the arrows in
  Pulse / Beat mode, user request: dragging overwrote neighbours): the groups are picked up whole
  and put down with their start at s. Like sorting a list, they go in after every other sound
  whose middle their middle has passed; if the empty time there holds them they go as near s as
  it allows and nothing moves, else one side's groups step aside into the nearest empty time
  (fewer moved first, then nearer s). Sizes never change; the vacated time is empty; the open
  space is the last empty stretch holding some of the old one. Arrows: a step into empty time,
  or hop over the neighbour (the two swap). `slide` / `slideRuns` stay in the engine, unused by
  the UI.
- `reorderTo / reorderAtPulse / reorderStep` (Place): lift block, rest closes up (space grows),
  insert. Dropping inside the space attaches to the nearer side (`insertionIndex`).
- `slide(ids, d)` contiguous block by d pulses (clamped to the piece). Ahead: space/rests/sounds
  give way from the side facing the block; used-up groups are `covered`; partly eaten sounds are
  `shortened`. Behind: vacated time joins an adjacent rest or the space, else a new rest.
  `stepDelta(ids, dir, 'pulse'|'beat')` — beat steps go to the next/previous beat line.
- `setSubdivision(beats, d)` — every boundary keeps its time, snaps to the nearest new pulse
  (ties → earlier), order kept; groups squeezed to 0 are absorbed. Reports `startsMoved`, `absorbed`.
- `resizeMeter(beats, cycles, fill)` — first ⌈NB/2⌉ beats copy the old start's subdivisions,
  the rest copy the old end's; gaps get `fill` (the brush). Item sizes kept; space absorbs. If too
  short, groups next to the space are removed (start side first) → `removed`.
- `fillWithPieces(tray, rng)` (uniform over all tilings, inserted at the end of the start),
  `fillWithSilence`, `clear`.
- `countWays(R, tray)` BigInt; `trayStates(R, tray)` → fits / dead (can't finish) / big.

### Playback

Walk beat-time, not pulse indices: `nextPulse(doc, T)` = first pulse at or after T. Edits and
subdivision changes during playback apply immediately without jumps. Sounds: landing (pulse 0),
cycle downbeat, beat click, optional soft ticks, a drum stroke per sounding group (by size, longer
= deeper, see Voices), rests silent.

- **Voices** (audio/voices.ts): a sounding group is a **frame-drum stroke without a pitch to
  hum** (user request: a clear pitch gets in the way of imagining melodies over the rhythm).
  `playGroup(t, n, seconds, level)`: a sine that falls while it sounds + two membrane overtones +
  band-passed noise (`noise()` in context.ts); x = log(n)/log(16) goes from a bright, dry "tek"
  (1) to a deep, open "dum" (16+). Keep it unpitched. `pitchForSize` is now only used by the MIDI
  export. Clicks are a soft woodblock; a limiter sits on the master. `ui.click` (Options) turns
  the beat click off; the landing (the 1) always sounds.
- Interface sounds: dragging, stretching, trimming, selecting and moving the caret are silent
  (user request; `snap` / `lift` / `drop` are no-ops), and so are **undo and redo** (user
  request). Typing a size plays its stroke softly; remove, a refused action and completing a
  piece still sound.
- **Play with a selection**: Play / Space with tiles or a range selected (editor only) loops that
  stretch until Stop (user request; `togglePlayback` → `startPlayback(a, {a, b})`). `regionOnce`
  / `{once: true}` remain in player.ts, unused by Play.
- **Practice loop**: `ui.loop {a, b}` (beats). `startPlayback(from, loop)`; ⇧Space or "↻ Loop"
  with tiles or a range selected loops that stretch (`playFromCaret`), with only a caret it plays
  on from it. The player's plan is then that one span; the piece's "1" inside it is a downbeat.
  Its ends are bracketed in the score. `stopPlayback` clears it.
- In the editor the sounding group gets a light ring (stage has its own, heavier look).
- iOS: `navigator.audioSession.type = 'playback'` (the silent switch does not mute), and
  playback **stops when the page is hidden** (timers are throttled there; catching up would play
  a burst). **A context that has been hidden is never reused**: hiding marks it stale (and
  suspends it); the next pointerdown / touchend / keydown (capture, permanent listeners in
  audio/context.ts `installAudioUnlock`) closes it and builds + primes a fresh one inside that
  gesture. (A resumed iOS context can report 'running' and stay silent: the bug "no sound after
  leaving and returning to the app".) Never resume audio outside a gesture.
- **Practice** (editor; user requests): one button beside Play (`PracticeButton` in
  components/CountIn.tsx: a metronome; lit when anything is on, a number badge = count-in bars, a
  bar under it = tiles not always heard) opens a small popover (`ui.practiceOpen`, closes on a
  press elsewhere / Esc) with two device prefs:
  - **Count-in** `ui.countIn` 0/½/1/2 bars (`CountInBars`, `countInBeats` in engine/playback.ts; half a
    bar = its second half, "3 4", the larger half of an odd bar; the stage has it too). `startPlayback` counts in the bar where playing begins
    (`barLength`), clicks only, then plays; also before a looped selection; not on a jump while
    playing (ruler tap passes `noCount`). `CountInOverlay`: the page blurred under a veil
    (`.count-in`, z 55), the beat huge in the middle, a dot per beat (accent in the last bar); a
    tap stops. `ui.countdown` carries `bar` / `bars`. The stage keeps its own count-in.
  - **Tiles** `ui.tiles` 'on' | 'off' | 'turns' + `ui.turns {on, off}` (1–8 times round each):
    silent = only the click sounds (it sounds then even if the click option is off); in turn =
    `on` rounds heard, then `off` rounds silent (`round` in player.ts counts every time the
    music comes round, loop or whole piece; `hushedNow`). While a silent round plays `ui.hushed`
    is true and the score canvas goes grey (`canvas.score.hushed`). Not on the stage.
    Phones (≤ 560 px): the inline tempo slider is hidden to make room; the tempo number ("♩72")
    opens the tempo dialog.
- **Play starts at the caret** (like a DAW's insert marker; user request): `togglePlayback` with a
  caret inside the piece (0 < caret < TS, no selection) starts there; coming round it goes on from
  `playStart` or the top. A selection loops (above). **Space is always Play** (user request): also
  with a button, a slider or the score in focus (keyup is swallowed so the button is not pressed);
  only text fields, checkboxes / selects, an open dialog and the context menu keep Space.
- Tempo 30–240 (`MIN_TEMPO`/`MAX_TEMPO`), slider in the transport; the number opens
  `TempoDialog` (±1, ±5, tap tempo over the last ≤ 6 taps).

### Text-editor editing (ops/edit.ts, ops/range.ts, state/editing.ts)

- The **caret is a pulse** (`ui.caret`, 0..TS), like a caret between letters, and a **range** is
  a pulse range (`ui.range` {a,b}, `ui.rangeAnchor`). Tile selection still exists separately.
  `selectedRegion()` = range, else the selected tiles' span.
- Range rules (`fillRange`): a group cut at the range start keeps its head (same id); a group
  cut at the range end loses its onset, so its tail becomes silence; open space cut by a range
  stays open after it (a part before it becomes silence only if open space remains after).
  Property test: every onset outside the range is unchanged.
- `insertAtPulse`: at a boundary = normal insert (ripple toward the space); inside the space =
  silence up to the caret, then the groups; inside a group = split (head, groups, silent tail).
- Typing over a range writes at its start and silences the rest; Backspace silences a range.
  `sliceRange` copies a range (cut heads become silence).
- Keys: ← → caret by pulse (or move tiles when tiles are selected); ⌥← ⌥→ caret tile to tile
  (trim when tiles are selected); ⇧ arrows extend the range (⌥⇧ by tile); ⇧-click range; ⌥-click
  caret inside a tile; Home/End ends, ⌘← ⌘→ bar lines; Esc collapses to a caret, then removes it.
- **Drag to select a range** (`sweep` gesture in Score.tsx): press in the open space or a row's
  gutter and drag (any pointer; a tap still places the caret); ⌥-drag anywhere, even over tiles
  (⌥-click alone = caret); ⇧-drag extends the range; drag along the beat-number row (a ruler,
  click = caret); long-press then drag (touch) from where the press began. Plain drags on tiles
  still move them.
- **A mouse drag always ends** (user bug report: let go outside the app, the selection went on
  following the mouse): a move with no button held ends it (`e.buttons === 0`), as do
  `lostpointercapture`, a `pointerup` anywhere in the window and the window losing focus
  (`endRef` in Score.tsx).
- **A click off the score lets go of the selection** (like a word processor): a press (mouse) or
  a tap (finger, so a scroll does not) anywhere that is not the score or a control
  (`KEEPS_SELECTION` in Score.tsx: buttons, fields, dialogs, menus, toolbars, the dock, the
  context menu) runs `escape()`, which collapses the range or the tile selection to a caret.
  **Stopping playback never lets go of the selection** (user request): the count-in veil
  (`.count-in`, a tap stops) is in `KEEPS_SELECTION` too.
- The sequence line under the score is visually hidden (user request); it stays for screen
  readers and as the e2e `sequence` test id.

### Filling a region (engine/fills.ts, state/fill.ts, components/FillPanel.tsx)

- Region = range, tiles span, or the open space. A docked panel (above the number pad, so the
  score stays visible) has Random (uniform tiling) and Browse: `fillOptions` lists all tilings
  (≤ 400) or 400 distinct random ones, measured (tiles, onBeat, offBeat, variety, spread) and
  sorted (`FILL_SORTS`). Hover/focus previews via `ui.preview`; click applies with `fillRange`
  and keeps the region selected as a range.
- **The lists hold still** (user report: Mirror showed other fills after selecting again): a
  shape's fills are only the built ones (`shapeFills` has no random draws; mirrors take every
  half when ≤ 60, else a fixed draw, `halvesOf`), random tilings that happen to have a shape are
  left out, up to `SHAPES_PER_FAMILY` (120) per shape, and the 400-sample of a big stretch uses
  `fixedRng(seedOf(R, start, tiles, sizes))`, so the same stretch lists the same fills.
- **Shapes** (engine/shapes.ts): Browse opens on shaped fills. `shapeOf` names a fill's shape
  (first match in `SHAPE_FAMILIES` order: repeat, growing, pyramid (rise/fall/arch/valley),
  refrain (fixed size between steps), even spread, cadence (repeat + turn), mirror);
  `shapeFills` builds them directly (≤ 40 per family) and `fillOptions` adds them to the list
  (`FillOption.shape`). UI: family chips with counts (`ui.fillShape`), "Anything" = every fill
  with the old sorts, 🎲 Surprise applies a random one from the chosen family.

- **Deeper shapes**: `additive` (a motif built up / worn away, `additiveLabel`), `chakradhar`
  (a tihai of tihais, from `tihaiFills`), gap tihais (family `tihai`, label "widening 2→3";
  listed after plain tihais), `golden` (Fibonacci runs, or the single longest stroke at the
  golden section). Measures (`measureFill`, `pulseWeight`): `sync` (Longuet-Higgins–Lee
  weights: downbeat 3, beat 2, half 1), `crossing`, `drive` (pulls to 1), `surprise`; sorts and
  map axes (`FILL_AXES`).
- **Browse tools** (FillPanel.tsx, FillMap.tsx, fillParts.tsx): List | Map (`ui.fillView`,
  `ui.fillAxes`; drag/hover previews, arrows walk, Enter uses); ♥ keeps a fill as a motif
  (`ui.motifs`, device prefs, `fitMotif` fits it to any length → "♥ Mine"); 🧬 Breed (`breed`:
  crossings at shared onsets, ∩, ∪, nudges) from kept + pinned fills → "Generation N"; 📌 pins A
  for A/B with "A → B" steps (`between`, onset interpolation); 🎧 loops the region so every
  preview is heard (player plays `ui.preview`). Strips show beat lines and a contour.
- Fill panel design rules: no emoji (line icons from Icons.tsx: headphones, heart, pin, breed,
  dice, lock, branch); a fill row is the strip, then `.fill-cap` (contour + name) beside it, or
  under it on phones, so strips line up and their beat lines read as columns; the heart is the
  only per-row action ("Compare" in the toolbar pins the fill tried last as A); the panel is
  capped (`max-height` 66dvh, 60dvh on phones) with its head fixed and `.fill-browse` scrolling;
  toolbar labels (`.tool-lbl`) are visually hidden on phones.
- Fill strips (`Strip` in fillParts.tsx) place every tile absolutely by its pulses (left/width in
  %, a 1 px transparent border each side as the gap), so lines meet tile edges exactly;
  `useRegionBeats` returns `StripLine {f, bar}`: beat lines faint, bar lines red and taller.
  The Vary lock row uses `flex: n 1 0` with the same border gap. Fill sizes go 1–16 (one row,
  scrolling sideways where it doesn't fit); with more than 9 sizes, shape cells stop at 3 tiles (|S|⁴ would be too slow).
- Fill list performance (iPhone): rows are `memo`, get `kept` / `named` as props (no store
  subscription per row: the playhead updates the ui store every frame), are drawn `PAGE` (40) at
  a time (an IntersectionObserver on `.fill-more` adds more), use `content-visibility: auto`,
  and the dock drops its `backdrop-filter` while the panel is open.
- **Try, then Use** (one rule for the list, the map, the steps between two fills, and Vary;
  user request: the map and the list felt different): a tap only _tries_ (`trying` state:
  `ui.preview` shows it in the score and the loop plays it; nothing is written); the `UseBar`
  at the foot of the panel (sticky; it appears only while something is on trial, with no idle hint text: user request) has
  **Use**, and a second tap on the same row also writes. Hover previews and settles back on
  the fill on trial. Direct writes: Surprise, "Use A", "As it was".
- **Listen** (`toggleListen`, a named button in the panel head): loops the region, so whatever
  is on trial (or written) is heard in place. While on, a status line says so (screen readers only: visually hidden to save room on phones, user request).
- **Vary, deeper** (VaryPanel.tsx): tap groups to lock them (`variations(…, locked)` varies the
  free stretches only); kinds grouped (Nearby = `nudges`, Reordered, Broader/denser incl.
  `scaleTo` augment/diminish, Shuffled); "On the way" steps to the picked variation; a history
  tree ("↻ From here" branches, the trail goes back).
- **Tihai** (`tihaiFills`, first in `SHAPE_FAMILIES`): a phrase of 1–4 tiles three times with
  the same **sounding tile** (one of the allowed sizes) between, 3 × phrase + 2 × gap = R.
- **No written silence** (user request: a rest after a stroke sounds like a longer tile, so
  silence tiles only got in the way). The user never writes a rest: no Sound/Silence switch on
  the pad, no Shift+digit, no R / "Silence" toggle, tihai gaps sound, Vary has no "only the
  attacks" / "every other one silent". The model keeps `rest` internally because erasing and
  moving must leave time empty without shifting other onsets (Backspace on a range, trims,
  slides, the open space before the caret). `FillOption.rests` / `toggleKind` remain in the
  engine, unused by the UI.
- **Vary** (engine/vary.ts, third tab of the fill panel, `ui.fillPanel === 'vary'`, ⇧V / "Vary…"):
  `variations(groups)` of the selected passage (`regionGroups()` = `sliceRange` of the region):
  backwards, every rotation, growing / shrinking, halves swapped, pairs turned, joined in pairs,
  every group halved, only the attacks, every other one silent, shuffles. Always the same total,
  applied with `fillRange`, so everything outside stays put. The panel keeps its base passage
  (list holds still while entries are tried); "As it was" restores, "↻ From here" rebases.
- On phones an open fill panel replaces the selection bar and the number pad in the dock.

### Trimming (trimEdge)

- Trim one edge of a group like a DAW clip; the opposite edge stays fixed in time. Growing eats
  into neighbours (space, rests, sounds; used-up = covered), shrinking leaves silence (joins a
  neighbouring rest/space, else a new rest). Property-tested.
- UI: no grips (removed, see the last section). Keys: ⌥←/→ end edge, ⌥⇧←/→ start edge; by pulse, or beat line in Beat mode. A run of selected
  groups trims its outer edges.

### Score layout (src/score/rows.ts)

- Each row: beat numbers (cycle downbeats red) → tiles → the subdivision band: a ruler with a
  tick where every pulse begins (aligned with tile edges, upper half), taller beat ticks, red
  cycle ticks; beats whose ratio differs from the most common one are tinted, and a run of
  beats with the same ratio is named once ("3:1") where it starts (also at the piece's and each
  section's start, and when it returns to the main ratio), in the band's lower half
  (not repeated per bar or row; user request). The band is both the display and the paint target (everything below the tiles).
  There is no separate lane above. B paints the brush on the beats under the selection.

- Rows (`rows.ts` `rowLayout`) are spans of time: they wrap every `ui.perRow` bars (the zoom), and at the
  document's **manual line breaks** (`meter.breaks`, times in beats, any pulse, toggled with Enter
  at the caret / "Break line"; `toggleBreak`, `withBreaks` snaps/dedupes/drops out-of-range).
  Wrapping restarts after a manual break, so a mid-bar break offsets the following rows (another
  break on a bar line realigns). Breaks are undoable and saved (`layout.breaks`); they snap to the
  nearest pulse when the subdivision changes and are dropped when the piece gets shorter. Old
  `rows` (bars per row) layouts load as breaks. "Join rows (N)" clears them.
- **Fit rows** (`ui.fitRows`, saved as `layout.fitRows`): every row gets its own beat width
  (`Row.bw`) so short rows stretch to the full width; off = one shared width (aligned beats).
  Always use `g.rows[r].bw`, never a global beat width, in geometry and drawing.
- Beat width is the same in every row (set by the widest row), so beats align vertically.
  Drawing works from pulse/beat _times_ clipped to each row. A row starting at a manual break
  mid-beat shows where it starts ("2+1/4") and an accent mark at its left. No "cycle N" labels.

### Zoom (state/zoom.ts, score/view.ts, components/ZoomControl.tsx)

- Zoom = how much time a row holds = `ui.perRow` (saved as `layout.cyclesPerRow`, the PDF uses
  it). Levels `ZOOM_LEVELS` (rows.ts): ¼, ½ bar (a row holds ⌈bar × f⌉ beats and rows restart
  at every bar line), 1, 2, 3, 4, 6, 8 bars; `zoomLevels` drops levels that look the same and
  ones longer than the piece; `zoomLabel` → "2 beats" / "4 bars". Rows reflow; tiles never
  scale or change height; no horizontal scroll.
- Every zoom keeps a point steady: `view.anchor` (time, dy in its row, client y) is taken before
  (pinch centre / tapped point / caret-range-selection if on screen / top visible row) and
  `restoreAnchor` scrolls after the new layout (in Score's draw). Smooth scrolls in flight are
  stopped first.
- (The one-line view has its own zoom: see One line.)
- Overview `ui.overview` (not saved): the closest level ≥ the zoom (up to 64 bars,
  `OVERVIEW_LEVELS`) at which everything fits above the dock (`overviewPer` in Score.tsx); the
  score scrolls to the top. A tap in it dives back to the zoom around that point (no edit);
  Esc / ⤢ / zoom in also leave it.
- Input: pinch (pointer events; Safari `gesture*` events take over; a second finger always
  cancels what the first started and nothing edits until every finger is up, `twoFingers`), ⌘/Ctrl + wheel (trackpad
  pinch), ⌥= ⌥− ⌥0, and − + ⤢ in `.score-head` (on phones beside the settings summary; on
  wider screens right above the score). `ZoomHud` shows the level briefly. Far out, per-pulse
  guides and ticks are skipped when a pulse is < 3 px.

### One line (user request: phrases over the bar lines, unbroken; score/LineMap.tsx)

- A second view, not replacing rows: `ui.scoreView` 'rows' | 'line' (device pref), toggled by
  ⌥L, the line-and-arrows button in the zoom group (`data-testid="line-view"`, hidden on phones
  for room) and "The score: Rows | One line" in the settings (`ScoreViewField` in Toolbar.tsx).
  `setScoreView` keeps the focus (caret / selection / top) at the same place on the screen.
- `geometry(…, line)` (last argument = beat width): one row [0, NB), breaks / row sizes /
  modulation rows ignored, `g.line`, `g.w` = the whole line (≥ the screen). Staves make room by
  **growing** the line (`warpRow(…, grow)`), not by squeezing beats. Fit rows is hidden.
- Zoom of its own: `ui.lineZoom` = bars across the screen (`LINE_LEVELS`, up to 16; `lineBeatWidth`);
  `viewLevels` / `levelText` ("2 bars across") in state/zoom.ts. The overview fits the piece
  across the screen. Anchors carry a client `x` (`view.ts`), restored with `scrollLeft`.
- DOM (Score.tsx): `.score-wrap.line` › `.score-view` (edge fades `more-left/right`, the sticky
  margin canvas `.line-margin`: clef + key at the left edge, `drawLineMargin` in melody.ts; no bar
  label while scrolling: user request, the map says where) › `.score-scroll` (overflow-x,
  scrollbar hidden; `view.scroller`). The paint canvas covers the screen ± one screen sideways
  (`painted.x0/x1`, `DrawState.view.x0/x1`; draw.ts culls beats, pulses and tiles outside).
- `LineMap` (`data-testid="line-map"`, role slider): the piece in miniature with the window on
  screen, playhead, caret / selection; press = go there, drag the window, ← → a bar, Page Up /
  Down a screen. Redrawn through `notifyLine()` (after every paint and scroll).
- Playing: the music moves under the playhead at `LEAD` (30 %) of the screen (rAF glide, so loops
  and build steps glide); a swipe / wheel / the map pauses following for `HAND_MS` (2.5 s). The
  stage follows the same way (a build's newest group).
- **Follow or stay put** (user request): `ui.follow` (device pref, default on; `setFollow` /
  `toggleFollow` in state/zoom.ts, key **⌥F**, the playhead button `data-testid="follow"` beside
  the map, "While playing: Follow the music | Stay put" in the settings). Off, neither the line's
  glide nor the rows' `followEdit` scrolls; the stage always follows (the button is hidden there).
- **The peek** (`.line-peek` in LineMap): a mouse hovering the map, or a finger dragging along it,
  shows the music there (about two bars, tiles with sizes, bar lines red) and "Bar 5 · beat 2"
  above the map. The map, the peek and the button sit in `.line-map-row` (keep-in-view uses it).
- Keep-in-view also scrolls sideways (and keeps the map above the dock); drags auto-scroll near
  the line's edges. ↑ ↓ move the caret a bar (`caretRow`). Breaks show as a small ↵ (accent).
- Touch on one line: `touch-action: pan-x pan-y`; a swipe scrolls (`claim` → 'scroll' unless the
  finger took hold of something selected); select by holding a finger on the numbers / open
  space then dragging (the hold locks the touch), or the knobs; a held tile still moves.
- e2e `line.spec.ts`, unit `line.test.ts`.

### Metric modulation (engine/sections.ts, ops/sections.ts)

- `meter.sections`: `{at (local beat > 0), from, to, beatsPerBar}`. From `at`, "from:1 = to:1":
  a new beat lasts `to/from` of the old (2:1 = 3:1 → ♩72 → 48). Can start mid-bar; each section
  starts a new bar and has its own bar size. With sections, `cycles` = total bars (≤ 64) and the
  piece length is `subdivision.length` (grid NB = subdivision.length always).
- `barMap(meter)` (cached): per beat its section, bar and beat-in-bar, bar starts, and per
  section `scale` (main beats per local beat) and `mainAt`. Use it — never `beat % beatsPerCycle`
  — for downbeats, numbering, clicks and descriptions (`barBeat`). `toMain`/`fromMain` convert
  local ↔ main time; playback durations use `toMain`.
- `landing(meter)`: does the piece end on a main beat 1? `late` in main beats, and `fixes` =
  whole local beats of the last section to add/cut. Status shows it with buttons (`adjustEnd`).
- Ops: `addSection`, `updateSection`, `removeSection`, `setMainBarSize` (regroup, length kept),
  `resizeBeats` (insert/cut at max(last section start, middle); later sections/breaks/marks move).
  `resizeMeter` delegates to these when sections exist. Without sections the old B×C rules hold.
- UI: T / "Modulate…" at a beat-line caret opens `ModulationDialog` (also by clicking the amber
  marker). Beats keep their width; a section always starts a row; inside sections dashed red
  lines + small ticks show the main tempo's bars and beats. File: `modulations` (+ `sounds` in
  main beats).

### Phrase marks

- `meter.marks` (times in beats, any pulse, 0 allowed; `toggleMark`, `withMarks`, same snapping /
  dropping rules as breaks), toggled with P at the caret or "Phrase mark". Optional names:
  `meter.markNames` (one per mark, '' = none; absent when none is named). `withMarks(meter, marks,
names = meter.markNames)` carries each name with its mark (callers that move marks pass the
  moved times unfiltered, NaN = cut). `nameMark` / `markNameAt`; ⇧P, "Name…" or a tap on the flag
  opens `MarkDialog`. Drawn in the score's ink (`P.fg`, never a tile colour): a thin line through
  the tiles and a flag in the number row (a small triangle, or a pill with the name). Saved as
  `phraseStarts` + `phraseNames`; printed in the PDF.
- **Names stand above the beat numbers** (user request: they covered them), and **only the rows
  that hold a named mark get the room**: rows have their own heights now. Geometry: `g.names[r]`
  (`NAMES_H` or 0, under the lane), `g.tops[r]` (each row block's top; `tops[R]` = the end),
  `rowTop` = tops + lane + names, `blockTop`, `rowHeight`, `rowAtY` (hit testing, zoom anchor);
  `g.stride` is only the plain row's height. Never compute a row's y from `r * stride`. The PDF
  fits rows to a page by `blockTop`. The pill has a stem down to the mark's line (stopping above
  a beat's number); a tap on it opens `MarkDialog`. Unnamed marks keep their small flag.
- **A new mark asks for its name** (user request): `togglePhraseMark` opens `MarkDialog` after
  adding one (P, the caret bar, the menus); Esc leaves it unnamed. Esc with any dialog open never
  reaches the app's own keys (it used to clear the caret under a just-opened dialog).

### Totals (engine/form.ts)

- `meter.totals` `{a, b}` (beats, on pulses): brackets under the band showing how many pulses a
  run of groups holds (to show the larger division: 3 3 2 → 8). They ride in `Form` (`formOf`/
  `withForm`), so every meter op snaps/moves/cuts them like endings; nesting and overlap allowed,
  exact duplicates dropped. `totalLevels` stacks them (inner ones nearer the band). Geometry:
  `g.under` = levels × `TOTAL_H` (18) added to the stride only when there are totals; `totalsY`,
  `totalAt`; hit zone `'totals'` (not painted by the brush). UI: G or "Total" / "Remove total"
  in the tile and range bars (`toggleTotalOver`); a tap on a bracket selects its range. Saved as
  `totals` `{fromBeat, toBeat, pulses}`.

### Muted stretches (user request: a bar where nothing sounds, no click, nothing)

- `meter.mutes` `{a, b}[]` (beats, on pulses, ascending, disjoint: `withForm` merges what touches
  or overlaps). They ride in `Form` like totals, so every meter op snaps / moves / cuts them;
  `formErrors` checks them. `toggleMute(doc, ka, kb)`: mutes, or when all of it is muted already
  lets just that stretch sound again; `isMuted`, `mutedAt(meter, t)`.
- Player: at a pulse inside a muted stretch nothing is scheduled (tiles, click, ticks, the 1,
  picked clicks); the count-in is never muted. MIDI leaves muted strokes out. File: `muted`
  `{fromBeat, toBeat}`.
- UI: "Mute" (pressed when on) in the tile and range bars, "Mute (nothing sounds)" / "Let it
  sound again" in both menus, "Mute this bar" on the bar page, key **U** (`toggleMuteOver`,
  `mutedOver` in actions.ts). Drawn as a light veil with grey hatching over the tiles and a grey
  line along its top (in print too).

### Repeats and endings (engine/form.ts)

- `meter.repeatStarts` (`|:`, 0 ≤ t < NB), `meter.repeatEnds` (`{at, times}`, `:|`, 0 < t ≤ NB,
  times 2–12) and `meter.voltas` (`{a, b, passes}`, endings "1.", "1. 2."), all times in beats on
  pulses. `withForm`/`refitForm` snap and clean them (same rules as breaks/marks; `resizeMeter`
  keeps a sign at the very end at the end; `resizeBeats` shifts them, signs inside a cut go,
  endings shrink). `formErrors` is part of `checkInvariants`.
- Pairing (`repeatsOf`): an end pairs with the last start since the previous end, else repeats
  from the previous end / the top. `playOrder(meter)` → stretches `{a, b, pass}` as heard:
  inside a repeat, endings that don't list the pass are cut out; endings after an end sign are
  simply played (reached on the last pass). The player (`audio/player.ts`) walks these stretches.
- Drawing: thick+thin bar with dots (card halo); **at a row's edge the sign stands in the row's
  gutter** (clear of the tiles), inside a row it is slim and sits on the line, and a narrow
  tile's number steps aside (user bug report: signs hid tiles of one pulse). A lane of `LANE_H` above
  every row (`g.lane`, only when there is an ending or a ×3+) with ending brackets (closed when
  they end at an end sign) and "×N". `rowTop` is below the lane. Tapping a bracket edits it.
- **Repeat over a selection in one tap** (user request): `toggleRepeatOver(doc, a, b)` (form.ts)
  puts `|:` at a and `:|` at b in one undo step (a sign already there is kept); with both there it
  removes both. UI: "|: Repeat :|" (pressed when on) in the tile and range bars, "Repeat |: :|" /
  "Remove the repeat" in both menus, key **R** (⇧R is still backwards).
- **Section ends** (user request: mark where parts end): `meter.doubleBars` (times in beats,
  0 < t ≤ NB) ride in `Form` like end signs (snapped, moved, cut by every meter op;
  `formErrors` checks them); `toggleDoubleBar` / `doubleBarAt`. Drawn as an end sign without
  dots (thin + thick; skipped where a `:|` stands). They never change playing. UI: "‖ Section
  end" in the caret bar (at the caret) and in the tile / range bars (where the selection ends),
  every menu ("Section end after it ‖" also on the bar page), key *_\*_ (`toggleDoubleBarAt`).
  File `sectionEnds`; MusicXML writes a light-heavy barline when it sits on a bar line.
- UI: caret bar `|: Start repeat` / `:| End repeat` / ×N stepper, `Ending…` in the range and
  tile bars (`VoltaDialog`, default passes from `defaultPasses`). Keys `[` `]` (physical
  Bracket keys), `V`, `+`/`−` on an end sign. File: `repeats` + derived `playOrder`.

### Stage (filming a performance; state/stage.ts, components/Stage.tsx)

- `ui.stage`: the score alone, full width (≤ 1200 px), for screen-recording a performance so
  listeners can follow. Entered by "Stage" in the header or F; Esc / F / ✕ leave. App renders
  `<Stage/>` instead of the editor (no dock, no toasts: `toast()` is a no-op on stage).
- Nothing edits (Score ignores taps; keys: Space, ⌥ zoom, Esc/F only). Drawing (`stage` in
  DrawState): no caret/range/selection/handles/open space; while playing, played sound groups get
  a veil (bed colour), the sounding one a ring that is heavier at its onset; the landing shows as
  a red bar at the end.
- Score follows the playhead: on each new row it scrolls that row near the top (with the row
  before when ≥ 3 rows fit).
- `ui.stagePrefs` (localStorage `time-sculpture/stage`): `countIn` 0/½/1/2 bars (main beats,
  `ui.countdown` drives the big number), `sound` all / click / off, `loop` (off = play once: the
  player schedules a landing click, holds the end 1.6 s, then stops).
- Controls fade while playing (`.stage.quiet`), a tap brings them back for 2.6 s. Wake lock while
  the stage is open; desktop browsers go full screen.
- Two presentations (switch "Perform | Build", key B): **Build** (`ui.build {step}`, direction
  `stagePrefs.buildDir`) fills the score in one sounding group per click, from the start or from
  the end, for explaining a piece while talking. `buildSteps` / `buildReveal` (state/stage.ts)
  give the shown stretch [a, b]; drawScore's `reveal` hides groups, marks and totals outside it
  (rests reach on to the next hidden group) and `pop` rings the group just shown (`ui.buildPop`,
  650 ms; its tone sounds unless the stage is silent). Next: a tap on the score, → ↓ Space
  PageDown Enter (remotes); back: ← ↑ PageUp Backspace; Home / End none / all. Controls fade 1.2 s
  after a step; a tap near the bottom brings them back. The score follows the newest group.

### Silence

- Rests are items in the model ("(n)" in the status) but **behave like open space** (user
  request): drawn as empty time, a tap or drag on one places the caret / sweeps a range (never
  selects or grabs it), typing at a caret inside or at the start of a silence writes over it
  when it fits (`insertAtPulse`, nothing moves), and `run()` commits `joinRests(doc)` so
  neighbouring silences are always one stretch, and **silence touching the open space becomes
  open space** (no onset moves; user request: after deleting tiles, "Browse fills…" for the
  emptied stretch should work as on an empty piece).

### Painting a long score

- The score canvas (`canvasRef`, `data-testid="score"`) is as tall as the piece and takes the
  pointer and every coordinate, but holds no pixels. A second canvas (`paintRef`,
  `.score-paint`, `pointer-events: none`, absolutely placed in `.score-wrap`) paints only what is
  on screen plus a screen above and below (`painted` {y0, y1}; redrawn when a scroll nears its
  edge), so any number of bars works (iPhone Safari paints no canvas over ~16.7 M pixels).
  `DrawState.view` lets `drawScore` skip rows outside it. Print / PDF draw everything.

## Persistence

- **Library writes are serialized** (`serial` in persistence/library.ts): every read-modify-write
  of the index waits for the one before. Never call idb `get`/`set` on the index outside it.
- Index entries carry a picture (`strip`: sizes, negative = silence, n + 0.5 = open space) and
  `meta` ("4 × 2 · ♩72"), made by `stripOf` on every save (older entries on the next list).
- `saveNow` keeps a piece's date when nothing changed (`touch: false`); deleting the open piece
  clears `currentId` first (otherwise the next save brings it back).
- Device preferences (`time-sculpture/prefs` in localStorage): theme, ticks, click, moveMode,
  fillSizes. Stage settings have their own key.
- Exports (Library → Save and share, all loaded on demand): PDF, Picture (PNG of the sheet's
  first page, cropped under the last row), **MusicXML** (as written: one pitch B4, a beat = a
  quarter, 3/5/6/7 pulses as tuplets, groups tied across beats, whole beats as plain quarters;
  time signature per bar size, tempo + equation at sections; repeat barlines / endings only when
  they sit on bar lines; named phrase marks as rehearsal marks), **MIDI** (format 0, PPQ 840, as
  heard via `playOrder`, pitch by size, tempo + time signature metas per section), JSON, share
  link, Copy as text (`phraseText`).
- Backup: "Back up everything" writes `{format: 'time-sculpture-library', version: 1, saved,
pieces: [{id, updated, piece}]}`; "Open a file" restores it additively (unchanged pieces are
  skipped, changed ones come in as "… (from backup)"; nothing is replaced).
- New piece: Blank, Same grid (`sameGridDoc`), Duplicate, Surprise me (`surpriseDoc`: a meter and
  a shaped fill that lands).

- **Sync between devices** (`api/sync.ts` Vercel Function + Neon Postgres via `DATABASE_URL`,
  client `src/persistence/sync.ts`, UI `SyncSection` in the Library): one code, the project's
  `SYNC_KEY` env var, typed once per device (localStorage `time-sculpture/sync`; an iPhone
  home-screen app has its own storage, so the code is typed inside the app). Table `pieces`
  (id, name, updated, deleted, piece jsonb, rev from a sequence), made on first use. Every local
  save that changes a piece's date and every delete goes to an outbox (`time-sculpture/sync-out`,
  via `setChangeListener` in library.ts; saves/deletes with `remote: true` are not reported);
  a round = saveNow → push outbox → pull rows with rev > last rev − 50. The newer `updated` wins,
  on the server and locally; deletes are tombstones. The open piece reloads when a newer one
  arrives (`reloadOpen`, not while an edit waits). Rounds run on open, on visibility change (both
  ways), online, 0.5 s after a save, every 60 s on screen. **Leaving the app sends the open piece
  at once from memory** (`leaving` in sync.ts, `openPieceNow` in session.ts dates the edit without
  waiting for IndexedDB; `keepalive`): a round waits for storage and iOS freezes a home-screen app
  first (user report: chords written on the iPhone did not reach the iPad).
  **Edited apart, both kept** (user report: chords written on the iPhone were deleted by an
  older iPad version that got a newer date, e.g. from a zoom): every piece is sent with `base`,
  the server version it grew from (`time-sculpture/sync-base`; set on take, on an accepted send,
  and for an edit from the change listener's `prev` date). The server writes nothing when it has
  a later version than `base` and returns that row in `conflicts`; the client (`keepBoth`, also
  in `take` for an unsent edit) keeps its own as a new piece "… (2nd version)" in the same folder
  (still open if it was: `rekeyOpen`) and takes the other under the old id. Without `base`
  (older app versions) the newer date wins as before. `leaving` sends only with a known base.
  `adopt` sets `lastSaved`, so opening a piece never bumps its date. e2e `sync.spec.ts` uses a
  fake server with the same rules. `/api/` is excluded from the SPA rewrite and the SW fallback.
  **Chords, tile colours and accents sync with their piece** (they are part of its JSON: a chord
  written, changed or removed on one device reaches the other; e2e `sync.spec.ts` checks chords).
  **Hearts (kept fills) sync too**: each is a row `m-3_3_2` (piece `{sizes}`) on the same table,
  so adding on one device and removing on another never undo each other (a removal is a
  tombstone). `noteMotif` (called by `toggleMotif`) queues it; `takeMotif` applies a row when it
  is newer than the last local change (`time-sculpture/sync-motifs`); joining sends the hearts
  already kept. Other device prefs (theme, count-in, tiles, sizes) stay per device.
- **Folders, sorting, filtering** (user request: order and calm; `components/LibraryList.tsx`):
  folders in folders (`MAX_DEPTH` 8) live in IndexedDB key `shelf` (`persistence/shelf.ts`, pure:
  `Shelf {folders, places}`; `loadShelf` / `writeShelf` in library.ts). A folder record
  `{name, parent, updated, deleted?}`, a piece's place `{folder, updated}`: both newest-wins and
  synced as rows `f-<id>` / `p-<piece id>` (moving never touches the piece or its date). A folder
  whose parent is gone, or a loop, reads as the top. Deleting a folder moves what is in it one
  level up (`deleteChanges`). Backups carry `folders` / `places`.
  Index entries carry `facts` (`persistence/facts.ts`, `FACTS_V`: bars, beats, pulses, tiles,
  tempo, bar sizes, ratios, modulation, metre change, finished, repeats, chords, named); the
  created date is read from the id (`createdOf`). Sorts `SORTS` (edited, created, name, length,
  tempo, beats in a bar, tiles) + "the other way round"; filter chips (`filterGroups`: only values
  that tell the pieces apart; or within a group, and across groups). Search and filters look in
  the open folder and everything inside it ("Everywhere" widens), rows say where a piece is.
  UI: one line of tools (sort, ↓, Filter folded), a path "All / Etudes", folders first, each
  row's own actions behind ⋯ (Move to… / Delete; folders: Rename, Move to…, Delete), "Select" for
  several (sticky bar), `MoveDialog` (the tree, plus "Or a new folder" → Move there), drag and
  drop with a mouse. New pieces made in the library go into the open folder. View (folder, sort)
  is a device pref (`time-sculpture/library-view`); search and filters start afresh on open.
  e2e `folders.spec.ts`; deleting a piece is ⋯ "More for X" → "Delete X" → "Delete?".
- IndexedDB store `time-sculpture/library`: `index` (entries), `piece:<id>` (SavedPiece v1),
  `current`. Autosave 400 ms after any change, and on `pagehide`.
- File format **v2** (`src/persistence/serialize.ts`, documented in `docs/file-format.md`):
  plain JSON with title, tempo, beatsPerCycle, cycles, subdivision[], start[] / ending[] of
  `{pulses, rest?}`, layout, and derived `sounds[]` ({at, length} in beats) for other programs.
  v1 files still load. Imports are validated with `checkInvariants`.
- PDF: `src/export/sheet.ts` renders A4 pages (≈216 dpi) with the print palette and
  `drawScore(noClear)`; `pdfWriter.ts` packs them as FlateDecode images. Loaded on demand.
  Files are delivered with the share sheet on touch devices, else downloaded.
- PWA updates (`src/pwa.ts`, `injectRegister: false`): `registerSW` with autoUpdate, plus
  `registration.update()` whenever the app becomes visible again (an iPhone home-screen app
  resumes without reloading, so it would otherwise keep an old version). No timer, so an
  update never reloads mid-work; the piece is saved on `pagehide`.
- Share links: `#s=` + `z` + base64url(deflate-raw(JSON)), or `j` + base64url(JSON) without
  CompressionStream. Opening one saves it to the library as "<name> (shared)".

## Testing notes

- Accessible names must contain the visible text (WCAG 2.5.3): prefer visible text +
  `sr-only` spans or `title` over an `aria-label` that differs from what is shown.
- Lighthouse baseline: 100/100/100/100 mobile and desktop; keep it there.

- e2e coordinates come from `e2e/helpers.ts`, which mirrors `src/score/geometry.ts` constants —
  update both together. Each Playwright test gets fresh storage.

## UI conventions

- **Header**: small mark + wordmark ("Time Sculpture" stays the h1), and the composition's name
  as the page title: an input (`PieceTitle`, label "Name of the composition") that renames on
  blur / Enter (Esc restores). On phones and touch-landscape it is one row: mark · title · icons
  (labels visually hidden). The library button is labelled "Library".
- The caret and the range are clamped into the piece after every document change (subscription
  in state/actions.ts), and the selection is pruned there too.
- Tiles have a faint top light and bottom weight (not in print); completing a piece sets
  `ui.completedAt` and a light sweeps over the tiles once (not with reduced motion); an empty
  piece says "Type / Tap a number to begin" in the open space.
- Number-pad keys longer than the room left (range, or selection + open space) are dimmed
  (`.key.big`), still tappable (the toast says why).
- The tile bar's actions are grouped: select · place and size · the groups · hear / vary ·
  clipboard · marks.
- Help: four lines to start, then one `<details class="help-topic">` per topic; `?` opens it.

- **Wording: the UI says "bars", not "cycles"** (user's choice). The code/model keeps `cycles`.
- Beat numbers are centred on their beat's tick; a differing ratio is named in the band below.
- PDF sheet: title + one meta line (beats × bars · ratios · pulses) + score rows + footer. No
  phrase line, tempo or legend (removed at the user's request).

- Mobile-first, max content width 800 px, 16 px gutters + safe areas, generous gaps (24 px).
- **Touch layout (`DOCKED` = `(max-width: 560px), (pointer: coarse)` in `components/useMedia.ts`,
  same query in global.css): phones and iPads.** The meter / brush / drag settings fold into one
  summary line (`.setup-toggle`, `ui.setupOpen`, closed by default; always open on desktop); the
  selection / caret bar renders in the dock above the number pad (name line + one sideways-scrolling
  action row) instead of under the score.
- **Phone layout (≤ 560 px, `PHONE`)** adds: compact one-line header (intro paragraph hidden),
  short transport readout, 5-column number pad, no zoom label. iPad split view narrower than
  560 px gets the phone layout automatically.
- **Touch held sideways** (`(pointer: coarse) and (orientation: landscape)`, iPad landscape):
  one-line header, intro hidden, so the score starts high above the tall dock.
- Hover looks only under `@media (hover: hover)` (a tap leaves `:hover` stuck on iPad/iPhone);
  buttons are `user-select: none` (no text selection on long press). Undo/redo live in the transport on every size. The score
  scrolls the caret / range / selection into view above the dock (`keepInView` in `Score.tsx`).
  e2e: `openSetup(page)` unfolds the settings; `score()` scrolls the score to the top.
- Default meter 4 × 2 at 4:1. Tempo 30–240, default 72.
- Writing is by digits (keyboard, or the docked number pad: 1–9, ⌫, Sound/Silence, caret ←/→;
  toggled by **123** in the transport, on by default for coarse pointers). Without a caret,
  digits go to the end of the start and the caret follows. There is no tray/Pieces panel any
  more (removed at the user's request); the engine's tray/count/fill functions remain unused
  by the UI except `fillWithSilence` and `fillWithPieces` (status-line links: "Fill with
  silence" and "Fill randomly…", whose dialog picks the allowed sizes 1–9, `ui.fillSizes`;
  the toast offers "Another" roll). Clear lives in the Library.
- Drag modes: Pulse / Beat / Place. Arrow keys follow the mode.
- **Undo / redo keys work whatever has the focus** (⌘Z, ⇧⌘Z, ⌘Y; user request): handled before
  the "typing" guard, so a focused slider, switch or select no longer swallows them; only a text
  field (`isTextEntry`) keeps its own.
- **Two-digit sizes** (user request): hold ⇧ and type two digits (⇧1 2 = 12, `typeSize`); the
  number is written on the second digit, or when ⇧ is let go after one (`shiftDigits` in
  useKeyboard). A toast shows the first digit while it waits. **On the pad**: a **10+** key
  (Keypad.tsx local `tens`: null / 0 / the ten): 10+ turns the digit keys into tens ("1_"…"9_"),
  a ten turns them into its sizes (11…19) and 10+ itself into the round ten (10); one tap
  writes, ⌫ steps back. Phones: 8 columns, 1–5 10+ ⇤ ⇥ / 6–9 ⌫⌫ ← → (⌫ spans two).
- **Chords** (user request; free text for now): `doc.chords` {groupId: text} (engine/doc.ts:
  `setChord`, `chordOf`, `MAX_CHORD` 24). Ops never copy it; **the store's `commit` carries
  it** (`carryChords`: the new doc's own `chords`, else the old one's, pruned to sounding
  groups still there), so a chord moves / stretches with its group, a split keeps it on the
  head, a merge on the first; `run()` keeps `result.doc.chords` past `joinRests`; Duplicate
  copies them. Drawn as a dark pill centred on the tile (`drawChord`; beside the size number,
  or alone over the whole tile when it does not fit beside it, cut with "…" last). UI:
  `ChordDialog` (`ui.chordDialog {id}`, state/chords.ts `chordTarget` = first selected sound
  group / first in the range / the one ending at the caret / the one holding it): Next / Enter /
  Tab save and go to the next tile, Previous / ⇧Tab back; key **C**, "Chord…" in the tile and
  caret bars and the tile menu. File: `FileGroup.chord`.
- **Chords in exports**: JSON / share link / backup carry `chord` on each group; "Copy as text"
  (`phraseText`) writes `3[C-7(b6)] 2` like the clipboard; MusicXML writes a `<harmony>` before
  the first note of the group (root + `<kind text="…">other</kind>` when the symbol starts with
  A–G, else a `<words>` direction). MIDI has no chords.
- **Chords on the clipboard** (user request): `GroupSpec.chord`; `copyGroups` and `sliceRange`
  fill it in (a cut head is silence, so no chord). The system clipboard's text is `formatClip`
  ("3[C-7(b6)] 2 (1)"; `formatGroups` stays chord-free for labels and keys) and `parseGroups`
  reads brackets (chords may hold spaces, commas, +). `placeChords(doc, at, groups, before)` puts
  them back on the groups written from pulse `at` (keeping `before`'s chords): used by `write`
  (paste, all three paths), `duplicateRange` and Swap. Fills / Vary / Land write new groups
  without chords.
- `ChordDialog`'s `onClose` ignores a close event that arrives after the dialog was opened
  again (the event comes a moment late: a quick Esc then C used to shut the new one); `close()`
  closes the element at once so the next key reaches the score.
- **Every text field is ≥ 16 px** (iOS zooms in on a smaller one and stays zoomed; user bug
  report after typing a chord): `input.chord-name` shares the `mark-name` style.
- Keys: Space play/stop · ⇧Space loop the selection / play from the caret · ⇧V vary · ? help · ←/→ move · Delete remove · M merge · S split ·
  D duplicate · Z undo · Y or ⇧⌘Z redo · ⌘A / ⇧A select all · Esc clear · 1–9 type · ⌘C/X/V ·
  ⌥←/→ trim end · ⌥⇧←/→ trim start · B brush · Enter line break · P phrase mark · T modulate ·
  [ ] repeat signs · V ending · +/− on an end sign: times · F stage · ⌥L one line · G total · ⇧P name mark ·
  H random tile colour · ⇧H its size's colour · E accent · J arrive on the 1 (at the caret, where the selection ends, or after the end).
- Toasts for anything non-obvious, with Undo (the words stay while the pill fades out): a small pill (0.8rem), 1.5 s, or 3 s with a button
  (user request: they were too big and stayed too long); the button keeps a ≥ 44 px hit area. aria-live announcements. Touch targets ≥ 44 px.
- Pointer Events; `touch-action: pan-y` on the canvas (a vertical swipe scrolls the page and
  cancels the gesture; sideways drags edit). Long-press 450 ms → multi-select.
- Dock bars also offer **Select all**, **Subdivision…** (`ui.subPanel`, `SubdivPanel`: ratios for
  `beatsHere()` = beats under the selection / range / caret; `subdivideBeats` re-aims the range
  or caret at the same beats; the panel takes the number pad's place while open) and, with the
  caret at 0, **Bar before**. Keep-in-view also runs when the dock grows.
- Caret at the ends: every row has an 18 px gutter left and right (`L.margin`; the score wrap
  reaches into the panel padding so tiles stay put). `edgeSlot` (geometry.ts): a tap in a row's
  gutter (or right of a short row) puts the caret at that row's start / end, whatever tile sits
  there; at the piece's very start / end the zone also reaches ≤ half a pulse (≤ 14 px) into the
  tile. Trim grips and lines win first. The number pad (and the caret bar without it) has ⇤ / ⇥
  ("Caret to the start / end") around ← →. e2e `M` = `L.margin`.
- `prependBars(doc, n)` (engine/ops/meter.ts): n bars before the beginning, copying the first
  bar's subdivision, become the open space; everything written moves into the ending (old open
  space → silence, reported in `created`); breaks, marks, sections and repeats shift with it.
  UI: "Bar before" (caret at 0) and "+ Bar at the start" in the settings.
- `appendBars(doc, n)`: the mirror: n bars after the end (copying the last bar's subdivision and,
  with modulations, the last section's bar size) become the open space; everything written
  becomes the start and keeps its time; breaks, marks, sections and repeats stay put. UI: "Bar
  after" (caret at TS) and "+ Bar at the end"; the caret goes to the old end. The Bars stepper's +
  appends at the end too (user request; `setMeter`); its − and the Beats stepper still use
  `resizeMeter`.

### The dock, kept low (phone review, user request "do everything")

- The score is what the screen is for: on an iPhone two rows stay in sight with a group selected.
- **State line** (replaces the old "N open · Fill with silence · Fill randomly… · Browse fills…" row under the score, removed at the user's request; Random is a tab in the fill panel): the selection / caret bar's head is one thin line (24 px): what is selected on
  the left, `PieceState` (Status.tsx) on the right: "N to go" + "Fill it…" (opens Browse), or
  "On the 1". With nothing selected the bar is `.selbar.bare` (the line alone). The status line
  under the score stays (and is what the e2e tests read).
- **Action row order** = how often it is needed: tiles: −1 +1 Split (Merge) Duplicate Remove
  (trash icon) · ← → · Loop Vary Refill (Reverse) · Copy Cut (Paste) · Select several / all ·
  Total Ending Subdivision. Caret: (Paste) (Bar before/after) Select ⇥, Break line, Phrase mark,
  Subdivision · Modulate, repeats · Select all. **Done** is an ✕ (`.selbar-done`) that sticks to
  the row's right end with a fade, which also says the row scrolls.
- **Number pad** has no row of its own for the caret keys: phones 7 columns (1–5 ⇤ ⇥ / 6–9 ⌫ ← →,
  keys 44 px), wider screens one line of 14 (CSS `order`).
- **Toasts** lie over the dock's state line (not over the tiles); above the dock while the fill
  or subdivision panel is open. A refused digit says why: "No room at the caret. Tap an empty
  stretch…" when there is silence elsewhere, else "The piece is full…".
- The dock steps aside (transport only) when the score panel is scrolled off the screen
  (`away` in Transport.tsx), so Options and Help are read in full.
- Settings line: phones show the short form ("4×2 · 4:1 · pulse", `.sum-short`); the long one
  stays for wider screens and screen readers. A long piece name gets smaller on phones
  (`.piece-title.long` / `.longer`).
- Line handles are slim and quiet at rest (5×18, half-opaque outline), full size when hovered
  or dragged.
- **Fill panel on phones**: while browsing, sizes and shapes fold into one line of two buttons
  (`.fill-folds`, local `fold` state in FillPanel; picking a shape closes its row); the tools keep
  small names under their icons; the idle Use bar is one short line (phones only: elsewhere it
  keeps its height so no row moves under a second tap). The map places dots by a mix of value
  and rank, so bunched families spread. e2e: `fillFold(page, 'Sizes' | 'Shape')`.
- **(Superseded by the panels round below: one head, Fill · Land · Vary.)** **No head row in Browse** (user request: no Random tab, no Listen button, no Browse tab to switch): the panel opens straight on sizes / shapes / List|Map|tools, with ✕ (Close) at the end of the tools line. Random is gone from the UI (Surprise, the dice, writes a random fill; `fillRandom` / `toggleListen` stay in state/fill.ts unused; Play loops the region while the panel is open, so every fill tried is heard). `ui.fillPanel` is `'browse' | 'vary'`; only Vary keeps a head (title + ✕).
- **Fill panel height** (user request: more of the score in view): `.fillpanel` is a short window (44dvh ≤ 400 px; 40dvh on phones; 48dvh touch-landscape) and is itself the one scroller: its head (Random/Browse/Listen/✕) is sticky, everything else (sizes, shapes, tools, fills) scrolls under it.
- **Library**: New (one sideways-scrolling line) → "Save and share" folded (`sharing` state;
  e2e `openShare(page)`) → Compositions → rename → files. No emoji (DiceIcon).
- Stage: "Loop on / off" in words, like its neighbours.

### Subdivision: pick beats in the band, then a ratio (user request: the brush was clumsy)

- There is **no brush in the UI** any more (no ratio picker in the settings, no "Apply to every
  beat" in Options, nothing is painted). The band under the tiles is selectable like the tiles:
  a tap picks a beat, a drag a run of beats (⇧ reaches on from what is picked) → `pickBeats(a, b)`
  sets `ui.beatSel {a, b}` (beat indices, inclusive) and opens the ratios row (`SubdivPanel`,
  `ui.subPanel`). Picked beats are drawn in `--sel` in the band (`DrawState.picked`).
- `beatsHere()` = `beatSel`, else the beats under the selection / range, else the caret's beat.
  `subdivideBeats` keeps `beatSel` (try one ratio after another). "Every beat" in the row's head
  = `pickAllBeats`. `closeSubdivision()` (Close, Esc, a press anywhere else in the score, the
  fill panel opening) lets go of them. One selection at a time: picking beats clears tiles/range.
- **B** and "Subdivision…" open the same row for the beats under the selection / range / caret.
- `ui.brush` remains only as "the ratio used last" (new bars and beats get it: `resizeMeter`,
  `resizeBeats`). The settings line shows the piece's ratios instead ("4×2 · 3:1 4:1 · pulse").

### Touch: select first, then edit (user request: selecting kept moving or resizing tiles)

- Applies to `pointerType === 'touch'` only; a mouse (and a Pencil) keep the direct drags.
- A finger dragged sideways over anything that is **not selected** selects a pulse range (from
  a tile, a line or the open space); it never moves or resizes. A tap still selects the tile.
- Moving by touch is deliberate: drag a tile that **is selected** (all selected tiles move), or
  **hold** a tile (450 ms) until it is picked up and drag on; holding without dragging turns on
  "Select several". A drag from inside the selected range moves the groups that begin in it.
- Lines reshape by touch only next to a selected group (`boundary.armed`; `DrawState.armed`
  draws only those handles after a touch). Trim grips need a single selected group as before.
- **Knobs** (`handlePos` / `hitHandle` in geometry.ts, `knob` in draw.ts): the caret and both
  ends of a range have a knob under the band; dragging one extends the selection (the other end
  stays), across rows. They are hit before anything else. `noKnobs` hides them in print.
- **A caret on a row break shows twice** (user request): at the end of the row above and the
  start of the row below (same time), each with its knob; `hitHandle` takes either.
- **The page holds still under a drag that is ours**: `lock()` sets `locked`; a non-passive
  native `touchmove` listener on the canvas calls `preventDefault()` while it is set
  (`touch-action: pan-y` alone lets the browser take over on the first vertical move and cancel
  the pointer). `claim()` decides: a finger must first move sideways (a swipe that starts up or
  down drops the gesture and scrolls); knobs and held tiles are locked from the start. While
  locked, `autoScroll` scrolls the window near the top of the screen or the dock and calls
  `dragTo` again. All gesture logic lives in `dragTo(clientX, clientY)`.
- "Select several" + a finger swept over tiles adds them (`paint` gesture).
- Moving a selection (drag or arrows) uses `placeAt` / `stepPlace` (see Operations): nothing is
  overwritten.
- **Undo / redo by touch** (`components/useTouchUndo.ts`, document level): double tap with two
  fingers = undo, with three = redo (not in dialogs, fields or on the stage).
- e2e: `fingers(page)` (CDP touch events) and `knobAt` in helpers; `e2e/touch.spec.ts`.

### Bars, metre, rows, where Play starts (engine/ops/bars.ts, components/PieceDialogs.tsx)

- **Metre without a modulation**: `meter.bars` (main section) and `Section.bars` are patterns of
  bar sizes that go round ("5 5 4"); a section with `from === to` is only a change of metre (no
  new row, no ghost grid, named in the lane in the score's ink; modulations stay amber).
  `barMap` reads the patterns (`SectionInfo.pattern`). `isFree(meter)` = sections or a pattern:
  then the length is `subdivision.length` and `cycles` counts bars; use it instead of
  `sections?.length`. `hasTempoChange` tells real modulations; with one tempo `landing` only
  asks that the last bar is whole. `setBars(doc, at, pattern)` (at 0 = the whole piece) never
  changes pulses or items. `meterSummary` words it ("9 bars · 5+5+4").
- **Modulation / metre markers sit in the lane above the row** (`needsLane` is true with
  sections or a pattern), so beat numbers are never covered (user bug report).
- `insertBars(doc, atBar, n)` / `removeBars(doc, fromBar, count)`: anywhere; marks, breaks,
  sections, repeats, row sizes move along. New time is open space when it touches the open
  space, else silence; a group cut by the bar line is split. Removing keeps the head of a group
  that began before the cut; a tail whose attack was cut becomes silence. The action `addBars`
  uses `prependBars` / `appendBars` at the two ends (the new bars are the open space).
- **Duplicate never fails for room** (`roomFor` in actions.ts): the bars it needs are appended
  first, in the same undo step. D also duplicates a range (`duplicateRange`).
- **Row sizes**: `meter.rowSizes` `{at, per}` (per 0 = the zoom again); a row starts at every
  entry; `setRowSize(doc, a, per, b?)` (with `b`: that stretch only). Saved in
  `layout.rowSizes`. Ops that rebuild the meter carry them with `withRowSizes`.
- **Where Play starts**: `ui.playStart` (beats, not in the piece). Play starts there and comes
  round to there; a green flag marks it. Set from the transport's idle line (`StartDialog`:
  bar number, the caret, the top) or "▶ Start here" in the caret bar. Not used on the stage.
- Dialogs: `MeterDialog` (steppers per bar of the pattern, shows how the stretch divides),
  `BarsDialog`, `RowDialog`, `StartDialog`; opened by `ui.meterDialog / barsDialog / rowDialog /
startDialog`. Settings: "Add or remove bars…", "Metre…"; caret bar: Row…, Bars…, Metre….

### Second review round (fills, playback, writing on)

- **New shape families** (engine/shapes.ts): `world` "Known rhythms" (`WORLD_RHYTHMS`: tresillo,
  habanera, cinquillo, son / rumba clave, bossa, gahu, shiko, soukous, bembé, fume-fume, aksak;
  found at any integer breadth and any number of repeats, so "3 3 2 3 3 2" is now "Tresillo ×2",
  ranked before `repeat`) and `turn` "Rotating" (a cell whose blocks start one group later, or
  earlier, each time). Both obey the chosen sizes like every built shape.
- **From the piece** (`ui.fillShape === 'echo'`, built in FillPanel's `echo` memo, not limited to
  the chosen sizes): the strokes just before the region (a silence joins the stroke before it)
  and the opening, fitted with `fitMotif`, as they are and as `variations` of kind `order`.
- **"All shapes" is grouped** (`groups` in Browse): a `.fill-group` heading per kind, the first
  `GROUP_SHOWN` (3) fills, and "all N" (sets `ui.fillShape` to that kind). Family views and
  Anything stay flat lists (paged).
- Fill list access: ↑ ↓ Home End move between rows (`onListKey`); keyboard focus previews; each
  row's name starts with its sizes (`sr-only`), since the strip is `aria-hidden`.
- **Tablets too**: an open fill panel takes the place of the selection bar and the number pad on
  every docked device (held sideways there was no score left).
- **Writing on at the end** (`write` in editing.ts): a digit or a paste with the caret put at the
  very end of a full piece appends the bars it needs (same undo step, toast). Only with an
  explicit caret at TS, never for a stray digit on a finished piece.
- **Playback**: the editor follows the playhead (`followEdit` in Score.tsx: scrolls only when
  the playing row is out of sight, never during a gesture); while playing, a tap on the beat
  numbers restarts from there. Not playing, a second tap on the same bar's numbers selects the
  bar (`lastRuler`).
- MIDI writes a time signature wherever the bar size changes (`barMetas`), so bar patterns
  export correctly.

## Design tokens (src/styles/tokens.css)

| token                 | light   | dark    |
| --------------------- | ------- | ------- |
| --bg                  | #f1f3f6 | #0f1114 |
| --card                | #ffffff | #171a1f |
| --fg                  | #16191e | #eceef1 |
| --muted               | #646c78 | #a0a7b1 |
| --faint               | #9aa2ad | #6c737d |
| --line                | #e1e5ea | #262b32 |
| --soft                | #f5f7f9 | #1e2228 |
| --accent              | #0d7a72 | #3cc4b6 |
| --accent-ink          | #ffffff | #0b1413 |
| --land (downbeat red) | #c9302c | #ff6369 |
| --warn                | #9a6516 | #e2b04a |
| --sel                 | #2b59d9 | #7ea2ff |

Size colours (index = size, cycling 1–12): 1 #7d8794, 2 #159a90, 3 #4b5fd3, 4 #d4961c,
5 #c43a5c, 6 #3c9550, 7 #8657d3, 8 #d97424, 9 #2399bd, 10 #a8448a, 11 #66792a, 12 #bf432a.
**Tile palettes** (user request; `TILE_PALETTES` in score/colors.ts): Classic (the colours above,
the default), Pastel, Ocean, Earth, Jewel, Sunset. `ui.palette` (device pref) → `setTilePalette`
(store subscription); `sizeColor(n)` reads the active palette, so components drawing with it call
`usePalette()` to re-render. Chosen in the **Colours** section under Sound (radios with swatches).
**A tile's own colour** (user request): `doc.colors {groupId: '#rrggbb'}` (engine/doc.ts
`setColors`, carried by the store's commit like chords: `carryColors`; removing all leaves `{}`
so the commit does not bring them back); `tileColor(n, own)` in draw.ts. H = a random colour
(`randomTileColor`, mid lightness) for the selection / range / tile at the caret, ⇧H = back to
its size's colour (state/tileColors.ts); "Random colour" / "Size colour" in the tile bar's More
and the tile menu. Duplicate copies it; file `FileGroup.color`.
**A colour chosen** (user request: not only random): `ColorDialog` (`ui.colorDialog`,
`openColor` / `paintColor` / `sharedColor` in state/tileColors.ts): the active palette's 12
swatches (6 columns, the tiles' current colour pressed), "More colours" (the other palettes),
"Any colour…" (`<input type="color">`), Random, Size colour; each pick is applied at once (one
undo step), Done closes. "Colour…" in the tile bar's More and the tile menu, key **⌥H**. Its
`onClose` ignores a late close event when it is open again (as ChordDialog's).
**Accents ("boom", user request: the stroke a phrase arrives on, like a tihai's last):**
`doc.accents {groupId: true}` (engine/doc.ts `setAccents`, `isAccented`; carried by the store's
commit like chords: `carryAccents`; `run()` keeps them past `joinRests`; Duplicate copies them).
Drawn (`drawAccent` in draw.ts): a glow in the tile's own colour, the accent wedge ">" top right
and a weight along the tile's foot, both in its ink; the number bolder. Heard: `playGroup(…,
accent)` a little louder with a deep falling drum under it. UI: "Accent" (pressed when on) in
the tile bar's main row, "Accent (boom)" / "Take the accent away" in the tile menu, key **E**
(state/accents.ts `toggleAccent`, targets as `colorTargets`). File `FileGroup.accent`; MusicXML
`<accent/>` on the first note; MIDI velocity 124.
Fonts: Bricolage Grotesque (display), Atkinson Hyperlegible (body), IBM Plex Mono (numbers).
Tile text colour is picked per size colour by contrast (`inkFor`). Light --land/--warn and size 5
were darkened from the prototype to meet WCAG AA for text.
Radii: panels 20 px, controls 12 px, tiles 9 px. Theme: follows system; `data-theme` on `<html>`
overrides.

### The arrival on the 1 (user request: the 1 a phrase lands on is a moment, not a tile)

- `doc.arrival` 'off' | 'beat' | 'bar' (engine/doc.ts `arrivalOf`, `setArrival`, `arrivalBeats`;
  carried by the store's commit like chords: `carryArrival`). It changes no item and not the
  length: the piece still ends where it lands; the arrival only shows and sounds that 1.
- Drawn after the last row's end (`Geo.ghost {r, x0, x1, beats}`: the last row gets room for one
  beat, or for the piece's first bar, as if written there; fitted rows count it too):
  `drawArrival` in draw.ts = a dashed outline of the next beat(s) with faint numbers and ticks,
  and on the 1 a red line through tiles and band, a round red head (a stroke with no length,
  ringed in the card colour; a glow while the stage holds the landing) and "1" in a red disc.
  Printed too. A tap there puts the caret at the end (the row's gutter rule).
- Heard: `playArrival` (voices.ts, a deep accented stroke) where the play order reaches the end
  of the piece (each time it comes round, and the stage's play-once landing); not in a practice
  loop, not with "silent 1", only when everything sounds.
- UI (the end): "Arrive on 1" (pressed when on; "Show the bar / one beat" under More) in the caret
  bar with the caret at the very end; "Arrive on the 1 after it" in the caret menu there; keys **J** (on /
  off) and **⇧J** (beat ↔ bar; `toggleArrival`, `setArrivalShape` in actions.ts). Land's "Last
  tile on the 1" at the very end of the piece turns it on (one undo step, `landingResult`).
- **On the 1 of any bar** (user request: not only after the end): `meter.arrivals` (beats, on
  bar lines, 0 < t < end) ride in `Form` like section ends (snapped / moved / cut by every meter
  op; `insertBars` / `removeBars` move them as starts; `formErrors` checks them).
  `toggleArrivalAt(doc, k)` / `arrivalAt` (form.ts) refuse a pulse that is not a bar line. Drawn
  by `arrivalMark` (draw.ts) where the 1 is (`xOf`: the start of the row that holds it), glowing
  for a moment as the playhead passes; heard as `playArrival` at that pulse (player
  `arrivesAt`), not where muted or the tiles are hushed. Actions (actions.ts): `arrivalPlace(k)`
  'end' | 'inside' | null, `arrivedAt`, `toggleArrivalAt(k)` (the end → `Doc.arrival`). The caret
  bar's "Arrive on 1" shows at every bar line; J works at the caret or where the selection
  ends; menus: caret "Arrive on this 1", tiles / range "Arrive on the 1 after it", the bar page
  "Arrive on its 1" / "… the 1 after it".
- File: `arrival` ('beat' | 'bar'), `arrivals` (beats). e2e `arrival.spec.ts`; test
  `arrival.test.ts`. Not in MusicXML / MIDI yet.

### Context menu and removing bars (user request: bar deletion was not intuitive)

- **Context menu** (`components/ContextMenu.tsx`, target chosen in `score/menu.ts`, state
  `ui.menu {x, y, kind, bar, k, touch}`): right-click (mouse), a finger held 450 ms (iOS sends no
  `contextmenu`, so Score times it: `held` / `holdTimer`), ⇧F10 / Menu key (`openMenuAtSelection`).
  Pointing at something not selected selects it first. Kinds: `tiles` (a group: icon row Cut Copy
  Paste Duplicate Remove, then Split / Merge / Reverse, Loop / Vary / Fill again, Total / Ending /
  Subdivision, Select several), `range` (same icon row with Empty, Loop / Fill / Vary, marks,
  "Remove bars" when it is whole bars), `caret` (empty time, silence, band: Paste, "Fill these N
  pulses…" (`gapAt`), Play from here, phrase mark, line break, repeats, Modulate, Subdivision,
  Select all), `bar` (the beat numbers). Every menu ends with "Bar N ›", one step in (`page`):
  Select, Play from here, Add a bar before / after, Add or remove several… (BarsDialog), Metre
  from here…, Bars in this row…, Remove bar. Keep it short: no submenus beyond that one page.
- Touch: the menu opens while the finger is still down; a clear move (> 12 px) puts it away and
  the drag goes on (a held group moves, as before). The finger's lift never activates an item
  (`pressed`: a tap counts only after a press that began in the menu). Holding a group no longer
  turns on "Select several" by itself (it is in the menu); a mouse held on a group still does.
  By touch, Remove bar asks twice (first tap tints the bar, label gets "?"). Rows are 40 px by
  touch, 34 px with a mouse; shortcut hints only for fine pointers.
- While the menu is open the global keys are off (useKeyboard returns; Esc closes); the menu has
  ↑ ↓ Home End, Esc, ← back from the bar page.
- **Removing bars** (`cutBars`; helpers `barsHere`, `barsOfPulses`, `pulsesOfBars`, `wholeBars`,
  `selectBars`, `deleteBarsHere` in actions.ts): (1) the menu's "Remove bar N"; (2) a range that
  is exactly whole bars shows "Remove bar(s)" in the range bar (`RemoveBarsButton`); (3) ⌫ on such
  a range empties it, keeps it selected and the toast offers "Remove the bar(s)"; ⌫ on whole bars
  that are already empty removes them (like an empty line in a text); (4) ⇧⌫ removes the bars
  under the selection / range / caret; (5) the Bars dialog as before. After a removal the caret
  stands where the bars were and the toast names them ("Bar 2 removed", Undo).
- `ui.doomed {a, b}` (bars, 0-based): the bars a removal would take, drawn as a red wash
  (`DrawState.doomed`, beats) while the menu item or the range-bar button is hovered / focused /
  asked, and while the Remove part of the Bars dialog is in use.

### Vary straight from Browse (user request: often a variation of a fill is wanted, not the fill)

- The Use bar in Browse has **Vary** beside Use (`UseBar` `onVary` / `varying`; not in the Vary
  panel). It turns the list (and the map) into the fill on trial and its `variations` (sounding
  ones only, first row "As it is"), nothing written: local `stack` in Browse (`around` = its top,
  `nearby` = the rows). A header (`.fill-around`, group "Variations") names the fill, counts them
  and has "‹ Back" (one step; Vary on a variation goes a step further). Rows behave as everywhere:
  tap tries, tap again or Use writes. Choosing a shape chip or a new region leaves the variations.
- A fill written into the **open space** from the panel keeps that stretch selected as a range
  while the panel is open (`filledSpace` in state/fill.ts), so another fill or variation goes to
  the same place; `closeFill` drops the range and leaves the caret at its end.

### Browse: a set number of tiles; saving files on a computer

- **Tiles filter** (`ui.fillTiles`, null = any): a select "Tiles" in Browse's tools line (beside
  Sizes and Shape on phones, `TilesFilter`). Engine: `waysByTiles`, `tileCounts`, `countWaysOf`,
  `sampleTilingOf` (count.ts) and `fillOptions(…, tiles)`: fills are counted, listed or sampled
  uniformly among those with exactly that many tiles (not filtered after the fact); built shapes,
  tihais, Mine and From the piece are filtered by length. Variations (Vary) are not filtered.
  **Fewer (or more) tiles than the chosen sizes allow** (user request): the select lists every
  count sizes 1–16 allow (≤ 64); one the chosen sizes cannot make reads "3 (adds 11)" and picking
  it adds those sizes (`sizesForTiles` in count.ts: one size if one does, nearest first, then
  two, then greedily; toast "Sizes 11 added").
- **Saving on a computer** (`deliverFile`): fine pointer → the browser's "Save as"
  (`showSaveFilePicker`, not under `navigator.webdriver`), else an anchor download appended inside
  the open dialog (the page under a modal dialog is inert) plus a toast "… is in your downloads"
  with a **Download** button (a download by hand is never held back as automatic). Touch devices
  keep the share sheet. `vite:preloadError` (a lazy chunk is gone after a new deploy) saves and
  reloads (pwa.ts).

### Land a pattern (user request: a calculator for tihais and crossing patterns)

- `ui.fillPanel === 'land'` (`LandPanel.tsx`, no head row; ✕ in the pattern line): build a pattern
  of tiles (`ui.landPattern`; size buttons 1–16, ⌫, Clear, "Copied 3 3 2" from the clipboard) and
  `patternLandings(R, pattern)` (engine/land.ts) lists every way it ends exactly on the end of the
  region: ×k for every k that fits (the most first; `lead` = pulses left before it), then tihais
  (three times, a gap of g pulses held on the last tile of the first two, since silence is never
  written). Each row: the strip over the whole region (the lead blank), "×4" / "Tihai · gap 2",
  where it begins ("from bar 1, beat 3 +3/4"; "on the beat" / "on 1" in the accent) or "fills it
  exactly". Try, then Use (`previewLanding` / `writeLanding` in state/fill.ts): only
  [region.a + lead, region.b) is written with `fillRange`, so what is before stays; the region
  stays selected while the panel is open.
- Entries: "Land…" beside "Fill it…" in the state line (open space), "Land…" in the range bar,
  "Land a pattern…" in the range menu and "Land a pattern here…" in the empty-place menu.

### Land, deeper; the metronome menu (user requests)

- `patternLandings(R, pattern, {on1})` returns `PatternLanding {kind, sizes, lead, times, gap?,
gaps?, name?, note?, on1?, key}`, listed under headings by `kind`: `repeat` (×k), `tihai`
  (three times, **the gap is a tile of its own**: "2 3" gap 1 = 2 3 1 2 3 1 2 3; `gaps` = its
  indices, drawn lighter, `.strip-gap`), `gapped` (2, 4–8 times with a gap, soonest first),
  `shape` (Wearing away, Building up, Broad then as written, As written then twice as fast,
  Running through = enters mid-pattern so the stretch is full). Same written sizes are listed once.
- **Last tile on the 1** (`ui.landOn1`, a switch): every way loses its last tile, which begins
  exactly where the region ends (`on1` = its size; shown as "then [n] on the 1"). It is never
  written, also when the region ends inside the piece. **Begins** (`ui.landFrom` any / beat /
  one) keeps the ways that start on a beat or a 1 (computed in LandPanel, `places`).
- **Practice popover** (CountIn.tsx) now also holds: the **tempo, typed** (`TempoRow`: a text
  field with numeric keyboard between − and +; Enter / blur commits, clamped 30–240; ≥ 16 px so
  iOS does not zoom); **Count the subdivision too** (`ui.countSub`, shown when the count-in is
  on: the count-in ticks the subdivisions of the bar it counts, `COUNT_TICK` louder than playing
  ticks; editor only); the **Mix** (`ui.mix {drum, one, beat, sub}` 0–100, `MIX_DEFAULT`
  70/70/70/35, gain `mixGain` = (v / default)², applied in voices.ts: `one` = the landing and
  every bar's downbeat, `beat` = other beats, `sub` = ticks, `drum` = `playGroup`). The Beats
  and Subdivision faders are the same switches as Options' `click` / `ticks`: at 0 the voice is
  off (the stored level is kept), moving it turns it on. All device prefs. The popover scrolls if
  the screen is short.

### Click pattern (user requests: the metronome as a free rhythmic layer, a sequencer)

- `ui.clickPat` (`ClickPattern` in engine/click.ts, device pref, **off by default** = the plain
  click): `{on, bars: ClickBar[]}`, a cycle of 1–8 bars, each `{base, beats[], sub{}}`. It is
  written against the shape of the music, never pulse numbers, so it survives subdivision
  changes, metre changes and modulations: `base` = what sounds where nothing was set (true =
  everything, false = nothing: "Clear the bar"); `beats` = beats (by place in the bar,
  `barMap.beatInBar`) that are the other way round; `sub[subKey(beat, d)]` = the pulses inside
  **that beat at ratio d** that sound (all = the usual soft ticks; some = `'picked'`, a clear
  click `playPicked` on the Subdivision fader; a beat / ratio never set follows `base`). Bars are
  counted **as heard since Play** (`barsHeard` in player.ts: the bar playing began in is 0), so a
  cycle works on short loops. `cleanClickPattern` also loads the first shape (`every`, `off`).
- `clickHeard(p, {beatInBar, j, d, bar})` → `'usual' | 'picked' | null`, asked for every pulse in
  `schedule`. It masks everything, the landing included. Not on the stage; the count-in is never
  masked. `ui.click` / `ui.ticks` (Options, the mixer's Beats / Subdivision faders) stay the
  masters: tapping a beat cell turns `click` on, a dot `ticks`.
- UI: `ClickPatternSection` (ClickPattern.tsx) in the practice popover between Tiles and Mix: a
  switch; when on: the cycle (− +, new bars silent, numbered tabs choose the bar shown, a silent
  one is faint), the bar as a grid (`barShape`: per beat of the longest bar the ratios found
  there; a numbered cell = the beat, dots = its inner pulses; small quiet dots = usual ticks,
  ringed = picked), "A tap on a dot sets: That beat | Every beat" (`toggleClickPulse` with the
  beats of the same ratio), the bar in words (`click-said`), and Clear the bar / Every click /
  Like bar 1.

### Review round: the practice popover in pages, faders on their own, Land wording

- **Three pages** (`ui.practiceTab` 'practice' | 'click' | 'mix'; tabs with ← →, a dot on a tab
  whose page is in use): Practice (tempo, count-in, tiles), Click (the click pattern), Mix. No
  page scrolls; on phones the popover takes the screen's width. **A press on Play does not close
  the popover** (`away` skips `.bigplay`), so changes are heard at once.
- **Tempo, typed** is one component, `TempoField` (TempoDialog.tsx), used in the popover and as
  the big number of the tempo dialog: what is typed counts at once when it is 30–240 (so tapping
  away never loses it), Enter / blur clamp the rest. `useTapTempo` is shared too ("Tap" in the
  popover's tempo row).
- **Mixer**: every fader starts at 70 (`MIX_DEFAULT`; a notch marks it), `mixGain` has a steeper
  curve for the ticks (`MIX_CURVE`, ×4 at the top). Stored mixes carry `mixScale` (the first
  scale had the ticks at 35 and is converted on load). **The 1 is on its own**: every bar's
  downbeat sounds on The 1 fader whatever `ui.click` says (`click` only switches the other
  beats; before, Beats at nothing also silenced the bars' downbeats, leaving only the landing).
  **The low drum on the piece's 1** (the landing's sine under its click) can be switched off on
  the Mix page ("Low drum on the 1 of the piece", `ui.landDrum`, device pref, on by default,
  Reset turns it on; user request); the landing's click stays.
- **Click pattern**: cells are 40 px (dots 32 × 40); a note says when the beats or the
  subdivision are off in the Mix ("Turn on"); while playing, the tab of the bar of the cycle that
  sounds is ringed (`ui.clickBarNow`, from the player's slots) and the beat that sounds is
  underlined.
- **Land**: the last tile falls "on the 1", "on beat N" or "after the stretch", whatever the end
  of the region is (`end` in LandPanel; the switch, the hint and the rows say the same). Rows
  read in full: the name of a way, then where it begins on a line of its own (`.land-cap`).

### Third round: the click in the score, patterns to start from, speed up

- **The click pattern shows in the band** (`DrawState.clicks {pat, phase, beats, ticks}`, only
  while a pattern is on, not on the stage or in print): a pulse that clicks has a head on its
  tick (the 1 red, a picked pulse in the accent colour with a full-height tick), a silent one is
  faint (alpha × 0.3); untouched soft ticks look as always. `phase` places the cycle against the
  written bars (bar B is bar B + phase of the cycle): not playing = the bar where Play starts is
  bar 1 of the cycle; playing = `ui.clickPhase` (bars heard − the playing bar's number, from the
  player's slots).
- **What is set by hand is a clear click** (`clickHeard`): `sub[key]` present → its pulses are
  `'picked'`, also when it is all of them (so the "and" of a beat of two can be picked); absent →
  `base` (soft ticks, or nothing). `toggleClickPulse` drops the key again when a beat of a
  ticking bar is full once more. `innerPicked(bar, beat, d)`.
- **Patterns to start from** (`CLICK_PRESETS` in engine/click.ts; chips at the top of the Click
  page, one line scrolling sideways): 2 and 4 ("Every other beat" when the bar is not of 4), Only
  the 1, The 1 once in 4 bars, Off-beats (the middle of a beat; the last of three), Last pulse of
  the beat, 2 bars on 2 off. Built for the piece's `barShape`; they replace the pattern and turn
  the two switches of the mix on.
- **Speed up** (`ui.speedUp {on, step, every, to}`, device pref; `SpeedUpRow` on the Practice
  page, a sentence to fill in: "Faster by [4] every [2 times round] up to [120]"): `turned()` in
  player.ts (where `round` goes up) adds to `ui.tempoBoost` every `every` rounds until tempo +
  boost = `to`. **The piece's tempo is never changed** (no save, no sync): the player plays
  `tempoNow()` = tempo + boost, the transport shows it in the accent colour (`.tempo-up`), Play
  and Stop set the boost back to 0. Not on the stage.
- **Land**: with an empty pattern, "Before it 3 3 2" (the ≤ 4 strokes written just before the
  region) and "Copied …" are offered as the pattern.
- The Vary head keeps its name on phones ("Vary 8 pulses · bar 1, beat 1" + ✕).

### Fourth round (varied places)

- **B with only a caret** opens the ratios for the caret's beat (it was swallowed by the
  "nothing selected" return in useKeyboard, though Help and the caret bar promised it).
- **The row on trial is never under the Use bar**: `UseBar` scrolls the pressed row into view
  (`scrollIntoView({block: 'nearest'})`; `.fill-main` has a `scroll-margin` for the bar and a
  sticky head). Holds for Browse, Vary and Land.
- The range bar's "Silence" is **Empty** (the word the context menu uses; nothing is called
  silence in the UI). The modulation dialog keeps "♩ 72 → 48" on one line (`.nowrap`). Touch
  held sideways: the Land hint line is visually hidden (the list needs the room).
- A random-input run (keys, taps, drags, dock buttons; mouse and touch, ~6,000 actions over nine
  seeds) raised no exception. The script is not in the repo.

### Keyboard workflow (desktop; user request: fast, smooth, intuitive)

- **Nothing needs selecting first** (`onTilesHere` in editing.ts): S, M, D, + −, ⇧R work on the
  selection, else on the sound groups that begin in the range (they become the selection), else
  on **the group at the caret**: the one that ends there (just written), else the one the caret
  is in. With only a caret the caret then stands after what was worked on and nothing stays
  selected, so writing goes on: "3 + D D" = 4 4 4. (+ − on an end repeat sign still change its
  times; D on a range is still `duplicateRange`.)
- **↑ ↓** (`caretRow`): the caret to the same place in the row above / below (from `view.geo`
  rows; past the first / last row = the very start / end); ⇧ carries the range. Not when groups
  are selected. **⌘← / ⌘→** (`caretBar`; user request, instead of PageUp / PageDown): the bar line before / after; Home / End the very ends.
- **⌥↑ ⌥↓** tempo ±1 (⇧: ±5). **⇧F** fill (browse), **L** land, **K** the practice popover (its
  tabs take the focus; Esc closes). F alone is still the stage.
- **?** opens the help at the Keys topic (`#help-keys`): keys in groups (Write, Move about,
  Select, Listen, Shape the piece, Everything else) as `<kbd>` lists (`.keys`). Keep it in step
  with useKeyboard.

### Swap, long and short (user requests)

- **Swap two stretches** (`swapRanges` in ops/range.ts, state/swap.ts): select a stretch, Swap…
  (X; tile bar, range bar, both menus) marks it (`ui.swapA`, pulses; drawn dashed, `DrawState.swapA`);
  the selection bar becomes `SwapBar` ("Swap them", ⇤ ⇥ for a range, ✕ cancels); select the
  other stretch (tiles or range) and Swap them / X / Enter. The passage from the first start to
  the last end is rewritten with `fillRange`: later stretch, what was between, earlier stretch;
  open space wholly between them stays open (`reopen`). Fails on overlap (`'overlap'`). After it,
  the first stretch is selected at its new place. Any document change or Esc clears `swapA`.
- **Long and short** (engine/longshort.ts): `LS = 'L' | 'S'`. `realizeLS(p, total, {near,
evenOnly, limit})` = every sizing (1–16) with every long > every short (DFS with bounds, capped);
  even ones (one size per kind, "4 : 2") first, ratio nearest 2:1 first; `near` sorts by
  distance to given sizes. `longShortOf(sizes)` splits at the widest ratio step (null if all
  equal). `parseLS` reads L/S, long/short, — ·, א/ק.
- Land panel: a "123 | L·S" switch (`ui.landMode`, `ui.landLS`); in L·S the size row becomes
  Long / Short buttons (keys L and S while it is open), "Before it" / "Copied" offer their shape,
  and `lsLandings(R, p, {on1})` lists kinds `even` (said as many times as fit, filling exactly
  first) and `free` (once, filling exactly). Same rows, Try/Use, Begins and "Last tile on the 1".
  No fixed cap on the pattern's length: Long / Short stay available while `lsRoomFor` (the
  shortest writing, `lsMinLength`: a long ≥ 2 beside shorts, a short 1, minus the last tile with
  "on the 1") fits the stretch; past that the button is dimmed (`aria-disabled`, `.no-room`) and
  a tap (or the L / S key) says why in the hint line.
- Vary: kind `longshort` ("Same long and short · L L S", second group): the passage's shape
  sized again, nearest first (only without locks and rests).

### Select first, then edit, for every pointer; no focus frames (user requests)

- **No drag-resizing** (it kept getting in the way of selecting): line handles and trim grips
  are gone for mouse and touch (`showHandles: false`, `grips: null`; the `boundary` / `trim`
  gestures were removed from Score.tsx). Resizing is + − / −1 +1 and the ⌥-arrow trims
  (`trimEdge`, `reshapeLine`, `stretchEdge` stay in the engine). A press on a line is a `sweep`
  from exactly that line (a tap = caret there).
- **The touch rule now holds for the mouse too**: a drag over anything not selected (group, line,
  empty time) selects a pulse range; only a group that is already selected (or the groups of a
  selected range) moves. A mouse held still then dragged still sweeps; "Select several" + a drag
  paints groups in (not after the mouse's own long press). Cursor: `grab` only over a selected
  group, `text` elsewhere on the tiles.
- **No focus frames anywhere** (`:focus, :focus-visible { outline: none }` in global.css; no
  `focusedId` ring in the score). Text fields keep their editing look; context-menu rows show
  keyboard focus as a background.

### Studies of recorded pieces (docs/studies/; user request: learn from real compositions)

- Each piece Tomer brings gets `docs/studies/<name>.md` (what it does, in his reading) and its
  `.timesculpture.json`; an engine test must recognise / give it back. Study 1: `yati-5-7-9`.
- **Yati in Land** (engine/yati.ts, `yatiWays` in land.ts, kind `yati`, listed after Tihai): the
  pattern is a cell whose most frequent size is the variable X (`templateOf`, "X 3 X X 3 X X X
  6"); it is said three times with X = shapes around a mean m that keep the sum (Even, Widening
  m−d m m+d, Narrowing, Swelling m−d m+2d m−d, Pinched m+d m−2d m+d; d 1–3, sizes 1–16), so it
  lands where the plain tihai of m would. Gaps: written straight on, between, or **before each**
  (the study's `6 6 | cell | 6 6 | cell | 6 6 | cell`); gaps of whole beats are written as beat
  strokes when the region's beats all have one subdivision (`LandOptions.beat`, from LandPanel).
  Ranked: exact fit, gaps on beats, around the size written; each shape once with its best gap.
- **The principle, generalised** (user request: the app should count long-range, like the
  study): a passage made of statements of one cell keeps its landing as long as the **sum** of
  the statements' main sizes is kept, so it can be taken from one and given to another.
  Engine (yati.ts): `statementsOf(sizes)` reads a passage as k (3, 4, 2, 5) statements of one
  cell: `{cell, slots, xs, gap, before, cut}` (gap tiles between, also before the first, the
  last tile cut = on the 1); written readings first, a "gap" equal to the cell's own fixed edge
  is refused (so the study reads "6 6 X 3 X X 3 X X X 6", last on the 1). `sayStatements`
  writes it back with other xs; `rebalances(xs)` = Even + `BALANCES[k]` (widening, narrowing,
  swelling, pinched; d 1–3) with the sum shown ("5+7+9 = 3×7"); `balanceName`; `ramps` = a
  written-out slowing down / speeding up (arithmetic steps adding to 0, n ≥ 4 tiles).
- **Vary**: first group **Balanced: same sum, same landing** (kind `balance`): rebalances of
  a real reading (a plain repeat / tihai, or a named sharing-out; accidental readings are
  skipped) and the ramps. Three 7s ↔ 5 7 9 ↔ 9 7 5.
- **Browse**: family `yati` (after Chakradhar): `yatiFills(R, sizes)` builds cells ("X X f",
  "X f X", "X X X f", the study's "X f X X f X X X" and "+ g") three times with balanced xs, gaps of
  1–3 equal strokes, between or before each, cut or not; xs never equal a fixed size; only fills
  that `yatiLabel` reads back are kept ("Widening 5 → 7 → 9 · X X 4, 6 6 between, last on the
  1"; label needs ≥ 8 tiles, a cell of ≥ 3 with a fixed tile, a named shape). Measure `seams`
  (`measureFill`): the share of statement / gap edges on a beat; sort "Across inside, on the
  beat at the seams" (seams × crossing); yatis with seams on beats first in their family.
- Land's yati rows say the arithmetic too ("… · 5+7+9 = 3×7").
- **One level down, and between gaps and cells** (yati.ts; Vary's Balanced group, user request):
  `runsOf(cell, slots)` reads the runs of the main size between fixed tiles (X | 3 | X X | 3 |
  X X X | 6 = 1 2 3), `withRuns` writes them back; `innerBalances(st)` = `rebalances` of the
  runs (same count of X, so every statement keeps its length), the same inner shape in every
  statement ("Inside: narrowing 3 → 2 → 1 · …"); a passage that is no statements is one cell of
  its own (`oneStatement`). `headAsGap(st)`: fixed tiles at the head of a cell with no gap are
  the gap before each (the study's 6 6). `gapTrades(st)`: every main size + Δ (shape kept, Δ ±1–3)
  and each gap changes by −(X per cell × k × Δ) ÷ gaps (whole, ≥ 0), written in strokes of its own
  size, else one stroke ≤ 16 ("Gaps give 18: 6 6 → 6, cells 6 → 8 → 10"). Browse also builds the
  studied cell turned round and evened out ("X X X f X X f X", "X X f X X f X X").
- **Speeds** (engine/speeds.ts; study 2 `speeds-3-2-1`, user request): `runsAll` (runs of
  equal tiles), `ladderOf(cell)` = neighbouring runs with the same count n ≥ 2, each a new size
  (`{at, n, sizes}`), `withLadder`. The dual of a yati's inside: the count stays, the size
  changes; `speedBalances` = `rebalances` of the ladder's sizes, applied to every statement
  (Vary → Balanced: "Speeds 1 → 2 → 3 (slower and slower), 5 strokes each"). `speedsName` names by
  direction (shorter and shorter = faster and faster). Browse family `speeds` (before `repeat`
  in LABELS): `speedFills` = ladders of 3–4 speeds in **simple ratios** (`simpleRatios`: a unit ×
  1–6; 16 15 14 is no change of speed), n 3–8, closing stroke or none, once or ×3 (cut or not);
  `speedsLabel` needs ≥ 9 tiles, three runs of ≥ 3, the ladder from the cell's start with ≤ 1
  closing tile. Land kind `speeds` (`speedWays`): the pattern ÷ its gcd g said at multiples g,
  then smaller (every decreasing ladder from g, 2–4 speeds, and turned round), closing g or none,
  once or three times, exact fits first.
- **Across the statements, a third level** (yati.ts / speeds.ts, user request "continue": join
  the two studies): `acrossPaths(v, k)` = ways for an inner shape v to change from statement to
  statement with every statement's length kept: turning round (v, even…, v backwards), there and
  back (no whole even), arriving at it (even…, v), leaving it (v, even…). `sayCells(st, cells)`
  writes statements with a cell each; `cellOf(st, i)`. `innerAcross(st)` (runs: "Inside 1 2 3
  | 2 2 2 | 3 2 1 (turning round)") and `speedsAcross(t)` ("Speeds 3 2 1 | 2 2 2 | 1 2 3
  (turning round)": numbers first, so phones show them) in Vary's Balanced group. A passage that
  is a speeds ladder gets no runs reading (Inside / gap trades), its inner shape being its speeds. Land's `speedWays` adds,
  three times, the paths except "leaving it" ("Speeds 3 2 1 | 2 2 2 | 1 2 3 (turning round)"),
  sorted after the plain ladder.
- **Reading statements that differ** (speeds.ts): `speedsAcrossOf(t)` cuts a passage into three
  statements of equal length (their edges on tile edges; a closing stroke ending each, the last
  maybe cut), reads each as n strokes a speed (one speed = a run of n × speeds) and accepts it
  when the speeds follow an `acrossPaths` path from the first or the last statement (three
  equal statements are plain speeds: null). `speedsAcrossLabel` names it in Browse (family
  `speeds`, after `speedsLabel` in LABELS); `speedFills` also builds them (×3, every path);
  `otherWaysAcross` (Vary → Balanced) offers the plain forms ("… every time") and the other
  paths. `sayAcross` writes one.
- **Inside, read across** (yati.ts): `innerAcrossOf(t)` = three statements (gap / before / cut as
  in `statementsOf`; a cut statement gets the first one's last tile back) whose cells are the
  same fixed stretches with runs of their main size between them (`partsOf`), the runs following
  an `acrossPaths` path, the main sizes equal or a named sharing-out ("Inside 1 2 3 | 2 2 2 |
  3 2 1 (turning round) · 5 → 7 → 9", `innerAcrossLabel`, family `yati`, after `yatiLabel`).
  `yatiFills` also builds them (`innerAcross` of each built yati); `otherInsideAcross` (Vary)
  offers "Inside 1 2 3, every time" (the way back) and the other paths. Costs ~10 % of
  `shapeFills` with 16 sizes.

### Calm lists, however many options (user request: more and more options, never more clutter)

- **One rule for Browse ("All shapes"), Vary and Land**: every kind shows its first
  `GROUP_FEW` (3) rows under a one-line heading (`GroupHead` in fillParts.tsx: small caps name,
  an optional quiet note, and **all N** / **fewer** as a link, `aria-expanded`); `useOpenGroups`
  keeps which kinds are open and closes them all for a new passage / pattern / region;
  `shownRows` always keeps the row on trial in view. So the best of each kind must come first:
  order rows by musical sense, not by how they were made.
- **Vary caps each kind** (`KIND_CAP` in vary.ts: balance 24, nudge 16, longshort 12, order 16,
  weight 12, shuffle 6), so no kind crowds the others out (nudges once filled the whole list of
  80 and hid Reordered / Broader / Same long and short). Land went from ~70–86 rows to ~18 by
  default. When adding a new kind of option: give it a group, put its best first, and let
  "all N" hold the rest; do not add new buttons or rows to the panel heads.

### Long forms, from the research report (user request "do everything but 13 and 14")

Studies 3–6 (`docs/studies/long-forms.md`, test `studies.test.ts`): Shrinivas's mora with eduppu,
Palani Subramania Pillai's tail korvai, Viswanathan's kuraippu, a compound mora.

- **Land kinds** (engine/longforms.ts, `patternLandings` takes them as `LongWay.full`, the last
  tile dropped with `on1`; `ends` [end, last tile] become `PatternLanding.landings`, pulses from
  the first written tile): `korvai` (a yati of strokes, narrowing / widening runs or the pattern
  worn away / built up, into a mora with a gap g; ×3 only when it fills the stretch exactly; a
  mora with a gap first), `nested` (tihai of tihais, g inside, G between; `inner` = statement
  [start, end] per inner tihai: the panel marks **Farmaishi** when inner tihai j's statement j
  starts or lands on a 1, and lists those first), `chain` (three tihais, the cell's main size
  ± d each time, the gaps the other way, so the onset spacing is kept), `tail` (3–5 phrases:
  abcd ×3, bcd ×2, cd, c, each phrase ±3 so it fills exactly; as written when it fits),
  `halving` (`halvings`: the last half at tile edges, ≥ 3 stages; eduppu e0 halving too, later
  eduppus added to the tile before; once or traded 2·2·2·4), `gati` (`gatiWays(beats, …)`, made
  in LandPanel only for a region on beat lines and no shift: three subdivisions dividing the
  pattern's sum, monotone, gaps of whole beats; `writeGati` sets the subdivisions then
  `fillRange`; `PatternLanding.gati`; the strip is in a common unit with `Strip labels`).
  Kind order in the list: `ORDER` in LandPanel.tsx. `l.gap` is only set for tihai / gapped.
- **Lands early / late** (`ui.landShift`, pulses; clamped to −(R−1) … pulses after the region):
  the ways are computed for R + shift; early writes the pattern then the air (a rest, or the
  landing tile sounding when "Last tile on the 1"); late writes past the region's end
  (`landingResult` in state/fill.ts). ‹ › by a pulse, « » by a beat (when the region has one
  subdivision); the middle button resets.
- **Outline** (`ui.outline`, device pref, key **O**, button `data-testid="outline"` in the zoom
  group): `outlineOf(sizes)` reads three equal statements with equal gaps (a gap never longer
  than the statement, whole readings before cut ones), else `statementsOf` (k 3–5), else a
  korvai (a yati of ≥ 2 tiles, then a mora to the end, gapped moras first); inner tihais at
  depth 1. state/outline.ts `outlineMarks` (cached by doc + region): the selection, else each
  passage (silences at its edges trimmed). Drawn under the band like totals: `geometry(…,
extra)` levels totals and outline together (totals' indices first); `drawOutline` (dashed,
  `--sel`, labels via `whereWords`, "on 1" in red). Not on the stage or in print.
- **Browse → Woven** (`woven`, `wovenLabel`): pairs a b of one sum, a stepping ±1/±2, ≥ 3 pairs.
- **Practice**: `ui.silentOne` (the piece's 1: no landing click and no stroke at pulse 0, not in
  a loop, not on the stage) on the Practice page; `ui.hiddenBeat {on, every 2–16}` on the Click
  page: `playHidden` (a rounder triangle, Beats fader) every `every` pulses since Play
  (`pulsesHeard` in player.ts). Both device prefs.
- **Expanding phrases** (study 7, Karaikudi R. Mani, `docs/studies/expanding-mani.md`,
  engine/expanding.ts): every phrase = a head + the cells so far, each new cell of one template
  ("X 4") with X a step longer (7 | 1 4 · 7 | 1 4 | 2 4 · … | 4 [4 on the 1]). `expandingOf`
  (3–8 phrases, cells of 1–3 tiles, a cell of one never cut, contracting = longest first);
  Fill family `expanding` (after Speeds; `expandingFills`, label "Expanding 12 → 18 → 25 → 33 ·
  …", checked before `additive`); Land kind `expanding` (the pattern = the first phrase, its last
  1–2 tiles the cell); `outlineOf` reads the phrases before trying a korvai; Vary → Balanced
  `expandingTrades` (turned round, head ↔ cells).
- **Four statements around a half mean** (study 8, Mani, `docs/studies/yati-four-mani.md`:
  5 5 5 · 2 · 6 6 6 · 2 · 7 7 7 · 2 · 8 8 8 = 4×6½): `rebalances` / `balanceName` count in half
  sizes when k = 4 (`halfOffsets`, `meanText` "4×6½"); `yatiLabel` reads k 3 or 4 and accepts a
  cell of the main size alone when there is a gap; `yatiFills` builds four statements of 2–4
  strokes with one gap stroke (their own share of the list); Land's `yatiWays` also says the
  cell four times, kind `yati4` (its own group "Yati ×4" after Yati; no Even: that is
  `gapped`), ranked exact / begun as written / widening or narrowing / smallest step / short gap.
- **Seven strokes, held longer** (study 9, Mani, `docs/studies/seven-strokes-mani.md`, with
  his notation): 1×7 · 6 · (1 2)×3 1 · 6 · (1 3)×3 1. Land's `yatiWays` tries every size in the
  pattern as the one that changes (`Xs`; the most frequent first), so `1 2 1 2 1 2 1` gives the
  held 2s 1 → 2 → 3; `outlineOf` reads no inner tihai in a run of one size.
- **Vary → Keep the ending** (`vary-rhyme`): locks the last ⌈n/3⌉ tiles (a kaida's rhyme).
- **Shapes on 7** (study 10, Tomer's own, `docs/studies/shapes-on-7.md`, engine/series.ts):
  - **Countdown** (`Series {template, xs, between, cut}`): one shape said 4+ times, its main size
    X stepping ±1/±2 (`seriesOf`, `saySeries`, `seriesName` "Countdown 10 → 1", `seriesNote`
    "X X X 3 3, 3 between"). Fill family `series` "Countdown" (after Expanding in LABELS, so
    yati ×4 keeps study 8); `seriesFills`. Land kind `series` (`seriesWays`: the pattern = the
    first statement, X its most frequent size or another; between none or one of its other sizes,
    **written accented**: `PatternLanding.accents`, set by `accented()` in state/fill.ts).
    `outlineOf` reads its statements (between tiles left out).
  - Land kind `spaced`: one statement (a countdown's, or the pattern itself ×n) in each of n
    equal parts, each ending where its part ends; the time before each is silence
    (`PatternLanding.rests`, written as rests, drawn as gaps in the strip). Parts of whole bars
    first (`LandOptions.bar`, from LandPanel: pulses per bar when every bar of the region has the
    same); named "Countdown 10 → 1 · one every 2 bars". With on1 each last tile is its part's 1.
    No air at all = not spaced (that is the plain way).
  - Land kind `thick` "Twice over" …: `thicken(t, k)` / `thickened` (via `statementsOf`): each
    stroke of the main size k times, every other tile (fixed, gaps) ×k, those accented; exactly
    k times as long. `thickOf` reads it back; Fill's yati label says "· 3 1 4 1 5 twice over"
    (`thickYatiLabel`). `yatiLabel` now also takes a cell of two main strokes with a gap.
  - Land's duplicate rule counts rests: a way's identity is lead + sizes + rests.

### Calm round (user request: simple, clean, spacious, every capability kept)

- **The bars show what is done most; More holds the rest** (`MoreToggle` in SelectionBar.tsx,
  `ui.barMore`, device pref, `data-testid="bar-more"`, "More" / "Less"): tiles: −1 +1 Split
  (Merge) Duplicate Remove · ← → · Loop Vary… | More: Chord, Refill, Reverse, Swap, clipboard,
  Select several / all, Total, Mute, Repeat, Section end, Ending, Subdivision. Range: ⇤ ⇥ Loop
  Duplicate Empty (Remove bars) Browse fills Vary… Land… | More: Swap, Ending, Repeat, Section
  end, Total, Mute, Subdivision, Select all, clipboard. Caret: (arrows) (Paste) (Bar before /
  after) (Chord) Start here, Select ⇥, (repeat ×N) | More: Break line, Phrase mark, Name,
  Subdivision, Row, Bars, Metre, Modulate, repeat signs, Section end, Select all. Everything is
  also in the context menu and on a key. e2e: `more(page)` in helpers opens it.
- The settings line names the drag mode only when it is not Pulse. The meta under the score
  ("4×2 · 4:1 · 32 pulses") is for screen readers only (the settings line says it).
- **First hint** (`FirstHint` in Status.tsx, `ui.hintSeen`): one line under the score for a
  newcomer (select, write, play, the menu), ✕ or a dozen edits put it away for good.
- **Browse folds Sizes and Shape on every screen** (one layout everywhere; `fillFold` works).
- Help topics are grouped under headings (`.help-group`): Write and shape · Fill, vary, land ·
  Listen and practise · Time and form · The page. "Options" is called **Sound** and points to
  the metronome menu. User text fields and names have `dir="auto"` (Hebrew titles read right).

### Pattern panels round (Fill · Land · Vary; see UX-LOG.md)

- **One head** (`PanelHead` in FillPanel.tsx, sticky): tabs **Fill · Land · Vary**
  (`data-testid="panel-browse|land|vary"`, `ui.fillPanel` stays `'browse' | 'land' | 'vary'`),
  the stretch ("the open space (9 pulses)"; phones "9 pulses"), Close. A tab switches on the same
  stretch; Vary is `aria-disabled` while the region is the open space. **Esc closes the panel**
  (before collapsing the selection). No other Close in the panels.
- **Land's options fold** into one line (`land-options`, local `optsOpen`): "Landing: on the end,
  beginning anywhere" or what is set; e2e `landOptions(page)`.
- **Recent** (`ui.recentFills`, 12, device pref; `noteRecent` in state/fill.ts on every write
  from Fill, Land, Vary): Fill's chip "Recent" and the first group of All shapes (then **Kept**,
  the hearts; "Mine" is called Kept now). **Lately** (`ui.landRecent`, 4): patterns landed,
  offered in Land when the pattern is empty. Land rows have the heart.
- Fill's groups use `GroupHead` / `useOpenGroups` / `shownRows` like Land and Vary (in place).
  `listKeys` (fillParts) walks every list; focus previews in all three.
- Words: the panel is **Fill** ("Fill…" in the bars and menus, "Fill it…" in the state line); the
  Use bar's in-place button is **Variations**.

### The notation layer (user request: Western notes under the tiles; engine/notation.ts)

- **A tile stays one tile**; how it is played inside is `doc.strokes {groupId: number[]}`
  (sizes adding up to n, negative = the low drum; absent = one high stroke `[n]`, never stored).
  Fill, Land, Vary, the outline and every op see the tile; only drawing, the player and the file
  read strokes. `setStrokes` refuses sums that do not add up; `flipStroke`, `setDrum`,
  `strokePresets(n)`, `parseStrokes` / `formatStrokes` ("3 3L 3L").
- **Strokes follow their group** (`carryStrokes`, wrapped around everything in the store's
  `commit`, like chords): a resize fits them (`fitStrokes`: a small change goes to the last
  stroke, a ratio ≥ 1.5 or ≤ 2/3 scales them all, so a subdivision change keeps the shape), a
  split shares them out (`cutStrokes`), a merge joins them, a removed group takes them along;
  copy / paste / Duplicate / Swap carry them (`GroupSpec.strokes`, `placeChords`, `copyStrokes`);
  a range cut keeps its head's. `run()` keeps them past `joinRests`.
- **Where notes show**: `meter.staves` (stretches in beats, ride in `Form` like mutes:
  `toggleSpan(doc, 'staves' | 'tied' | 'mutes', a, b, on?)`, `spanCovers`, `spanAt`). The view is
  a device pref `ui.notes` 'set' (default) | 'all' | 'off'; `ui.staffGuides` 'pulses' (default)
  | 'beats' | 'none'. Overview never shows notes.
- **The notes** (`notesOf(doc, mode, real)`): without a melody only eighths, quarters and halves,
  dotted or not; a pulse is always an eighth, whatever the subdivision (proportional, no tuplets).
  **With a melody** (`realValues(doc, ui.melody)`: melody notes and its view not off; `g.real`;
  user's compromise) the drum notes take **real values** like the melody's staff: `Note.vt` /
  `tuplet` from `writtenValues` (pitched.ts, shared with `staffNotes`), tied over beat lines a
  stroke crosses part-way and always over bar lines; sixteenths get two beams (stubs) or flags,
  tuplet beats a bracket over the whole beat with its number. `drumJoined` (geometry.ts) is the
  one beam rule for spacing and drawing.
  **Standard by choice** (user request): `ui.notesReal` (device pref; "Note values: A pulse is an
  eighth | Standard" in `NotesDialog`, the first disabled while a melody brings standard values):
  `realValues(doc, melody, chosen)`, `geometry(…, real)`, also the PDF / PNG.
- **Half-pulse strokes** (user request: an eighth split into two sixteenths): a stroke may be
  `0.5` multiples (`isStrokeSize`, `hasHalves`; `halfText` "1½", `parseStrokes` reads ½ / .5).
  Notes' `k` / `len` can then be halves (`pulseTime(times, p)` for their time; knots stay whole
  pulses, so `drumOnsets` asks the pulse for room for two heads). Proportional: ½ = a sixteenth,
  1½ = a dotted eighth (`plainValues`); standard: a value one step shorter than the pulse's own.
  `strokeStarts` maps a pulse to its strokes (`off` 0 or ½: the player plays the second half way
  through the pulse). `fitStrokes` scales in halves only when there were halves. The pad has a
  ½ key (key "."). MusicXML counts the rhythm in half pulses when any half stroke exists (UNIT
  10–16, `DIV` 1680); MIDI uses `pulseTime`; the file allows `0.5` steps. `valuesFor(len)`
  splits a stroke into the fewest, most even values, tied. A long stroke is one note; in a
  `meter.tied` stretch it is cut at beat lines; in a `meter.barTied` stretch at the bar lines it
  crosses (both by the stroke's onset; beat ties win). Default: one note, even over a bar line,
  like the tiles (user's choice). `crossesBarLine(doc, id)`. Each head sits **on its pulse's tick**.
- **Drawing** (score/staff.ts): `geometry(…, notes)` gives rows with notes a staff of
  `STAFF_H` (62) **above the tiles** (`g.staff[r]`, `staffY`). **Staves stand above the tiles**
  (user request): a row's block reads lane → melody staff → drum staff → names line → beat
  numbers → tiles → band → totals / outline (`rowTop` = tops + lane + mel + staff + names;
  `laneBottom` for lane hits; hit zones `'melody'` / `'staff'` are tested by y before the
  tiles). Over a drum staff the melody's gives up `MEL_TUCK` (18) below its lines. Two
  lines (H / L), guides, beams within a beat and a row, natural stems, dots, accents, ties to the
  row's end when a stroke wraps; a row whose pulses are < 7 px says "Zoom in to read the notes".
  Notes sounding now are in the accent colour, selected ones in `--sel`. Printed in PDF / PNG.
- **Every tile starts its own beam** (user request): eighths are beamed within one tile and one
  row, across beat lines too (user request: a beat does not break them) (`staff.ts`, and `drumOnsets` gives a lone eighth room for its flag).
- **Dense rows make room** (user report: heads, dots and flags ran into each other at 6:1):
  rows with the drum staff are spaced like the melody's (`drumOnsets` in geometry.ts: half a
  head each side, a dot or a lone eighth's flag on the right; merged with the melody's needs
  when both show). `warpRow` never lets a row run past its end: when the notes need more than
  ¾ of the row, the room is shared out. `row.pw` = the plain beat width before spacing: use it
  (not `row.bw`, the scale between knots) for density decisions (numbers, ticks, "Zoom in",
  hit tolerances).
- **Sound follows sight**: the player plays a group's inner strokes (`strokeStarts`) only where
  its notes are shown, low strokes deeper (`playGroup(…, low)`); plain groups sound as before;
  not on the stage.
- **UI** (state/notation.ts): N / "Notes" (tile bar; range bar's More; menus; the bar page:
  "Notes for this row") shows or hides notes under a tile, selection or range; with the view Off
  it comes back on; with Everywhere a toast says the choice is kept. ⇧N / "Played as…" opens
  `NotesDialog` (presets, a strip whose strokes flip the drum, a pad of sizes 1–min(n, 16) + ⌫ with a High | Low switch that
  builds the strokes anew (the strip shows the draft and "N to go"; used when it adds up; keys
  1–9, L, ⌫; user request: tiles, not a typed "3 3L 3L"; `parseStrokes` stays in the engine; the
  switch is back on High for each new tile), "Every 5 like this (N more)" (`strokesForAllLike`:
  every other sound tile of that size, one undo step; `othersLike`), "Tie it at
  the bar line" (only when the tile crosses one), "Tie it at the beat lines", the piece's view /
  guides / ties (One note | Tied at bars | Tied at beats: `setTiesEverywhere(TieMode)`,
  `tiesEverywhere()` null when mixed) folded, Previous / Next); the bar page of the menu has
  "Tie notes over its bar line" where notes show (`toggleBarTiesOver`); editing strokes
  shows that tile's notes. While a tile's notes show, "Played as…" stands beside Notes in the
  tile bar (`PlayedAsButton`; under More otherwise). Review: docs/UX-notation-round3.md. A tap on a note flips its drum; a tap on empty staff selects the tile
  above; a drag sweeps a range. ⌥N / the ♪ button (`data-testid="notes-view"`, beside Outline)
  turns the view on and off (on with nothing set = everywhere).
- File: `FileGroup.strokes`, `notes`, `tiedNotes`, `barTiedNotes` (`{fromBeat, toBeat}`). e2e
  `notes.spec.ts`.
- **Exports**: strokes are written always (they are the piece; the view only decides what the app
  plays). MusicXML: a tile is written stroke by stroke (chord and accent on its first); with any
  low stroke the staff is percussion with two `score-instrument`s, high = C5, low = A4 (above /
  below the middle line, as in the app). XML keeps conventional ties across beats (it is
  engraving, not the proportional staff). MIDI: with any strokes the piece is a drum part on
  channel 10, high `HIGH_DRUM` 62 (mute high conga), low `LOW_DRUM` 64 (low conga), accent
  velocity 124 on the first stroke; pieces without strokes export as before.

### Layers of tiles (user request: more than one line of tiles, a subdivision each; engine/layers.ts)

- **One layer in focus, the others waiting**: a layer's **body** (`LayerBody`) is its
  subdivision, items, nextId, chords, colours, accents, strokes, arrival, melody, melodyStaves,
  staves, tied, barTied. The focused layer's body _is_ the document's own fields, so every op,
  the caret, Fill / Land / Vary and the staves work on it unchanged; the others wait in
  `doc.layers[k].body` (`doc.focus` = which; no `layers` = one layer). `focusLayer` swaps bodies;
  `canonical` = layer 1 in focus (what is saved). Shared: bars, metre, sections, repeats, marks,
  breaks, mutes, keys / clefs, row sizes. So a drum or melody staff always belongs to one tile
  layer (the hierarchy the user proposed).
- **Length changes reach every layer**: `insertBars`, `removeBars`, `prependBars`, `appendBars`,
  `resizeMeter`, `resizeBeats` are wrapped with `layered()` (the op runs on each layer's view with
  the same arguments). Plain ops drop `layers` (they build docs from fields they know): the
  store's `commit` carries them (`carryLayers`, fitting bodies at the end if a length changed
  without saying where, `fitBody`), and carries chords / colours / strokes … only when the focus
  did not change (ids are per layer). `run()` keeps `layers` past `joinRests`.
- Focus is not an edit: `useDocStore.view(doc)` replaces the doc keeping the history (every undo
  step holds its own focus). state/layers.ts: `focusLayerAt(k, t)` (lets go of selection,
  panels, writing; caret to the nearest pulse), `addTileLayer(d)` (empty, every beat d:1, voice
  click, in focus), remove / rename / voice / mute / move. Keys **⌥1–⌥6**.
- **Drawn**: other layers are strips (`STRIP_H` 30, tiles `STRIP_TILE` 20, their own pulse ticks,
  bar ticks red, sizes, the sounding one ringed, muted = faint) in layer order around the focused
  one: earlier layers above the row's staves (`g.above`), later ones under the band
  (`g.below`); numbers in the left gutter (the focused one in the accent). `stripY`,
  `stripAt`, hit zone `'layer'` (a tap focuses that layer there). `rowTop`, `melY`, `totalsY`
  include the strips. Score's `activeDoc` gives a preview the piece's layers.
- **Heard**: every layer, its own voice (`Layer.voice` 'drum' | 'click'; `voiceOf`), muted ones
  not: the player walks the focused grid and calls `others(…)` for the other layers' onsets /
  strokes / melody in each step. `playTock` (voices.ts): a soft digital click, 1760 Hz for a 1
  down two octaves to 16, under 1.8 kHz, short; fader **Click tiles** (`mix.tock`, shown when a
  click layer exists).
- UI: `LayersButton` (components/Layers.tsx) in the zoom group (`data-testid="layers"`, badge =
  focused layer); on phones it is in the settings instead (`layers-field`), one panel rendered
  (`text === phone`). Panel: rows (number + ratios + tiles = focus button `layer-N`, name field,
  Drum | Click, mute, ↑ ↓, remove asks twice), then "A new layer, each beat in 1…8" + Add
  (`add-layer`; closes the panel and the settings).
- File: `layers` (docs/file-format.md); the first layer is the piece's own fields, so older
  readers see layer 1. **Readable without the app** (user request: a model given the JSON must
  understand it): `about` (a plain-language key, first after format / version), every layer
  numbered (`layer`) with its own derived `sounds`, and every sound says `bar`, `beat` (from 1),
  `inBeat` ("1/3") and its `chord` / `accent`. Keep `ABOUT` in serialize.ts in step with the
  format. Exports (PDF prints the strips of `canonical`; MusicXML / MIDI: layer 1
  only for now). e2e `layers.spec.ts`, unit `layers.test.ts`.
- Next (not built): MusicXML / MIDI parts per layer; the outline / Land reading other layers;
  solo; per-layer volume.

### The melody's staff (the pitched layer; docs/pitch-layer.md)

- **Its own voice** (Tomer's decision: like another instrument's staff, independent of the
  tiles; the drums' two-line staff is a separate layer, either or both shown):
  `meter.melody {a, b, pitches}` (beats, ascending, disjoint, several pitches = a chord, gaps =
  rest), `meter.melodyStaves` (where shown when `ui.melody` is 'set'; 'all' / 'off'; device
  pref), `meter.keys`, `meter.clefs` (by hand only). All ride in `Form`. engine/pitch.ts:
  spelling, `staffStep`, `pitchOfStep`, keys, `accidentalsShown`. engine/pitched.ts:
  `writeMelody` (overwrites like a fill), `eraseMelody`, `moveMelody` / `movePitch` (step in the
  key, semitone = the key's note else ♯ up ♭ down, octave), `staffNotes` (cached per meter: notes
  **always tied over bar lines**, at beats in `tied` stretches; rests at beats; accidentals;
  **real values**: `vt` −2 whole … 3 thirty-second, a beat = a quarter, `tuplet` 3/5/6/7 inside
  such beats, whole beats joined; the drum staff keeps "a pulse is an eighth"),
  `melodyText` (the `data-testid="melody"` sr-only line in Status).
- **Drawn** (score/melody.ts) with Bravura (assets/bravura-subset.woff2, SMuFL, OFL; loaded by
  score/musicFont.ts, redraw via `DrawState.onFont`; the PDF awaits it): clef + key at the start
  of every row with the staff, key / clef changes, heads on ticks, stems, beams in a beat, flags,
  dots, ledgers, accidental columns, seconds, ties, rests, whole-bar rests, bar lines;
  sixteenth / thirty-second beams (`joined` in spacing.ts, stubs) and flags, tuplet numbers
  (a bracket unless one beam holds the beat). `MEL_H`
  112 above the drum staff, right under the lane (`g.mel[r]`, `melY`, zone `'melody'`).
- **Rows with the staff are spaced** (score/spacing.ts `warpRow`): knots per pulse (`row.kt`,
  `row.kx`, `row.kl` = where the room before a knot begins); room for clef/key, changes, bar
  lines, and each note's needs; the row's end stays. **Always use `rowX(row, t)` / `rowT(row, x)`**
  (geometry.ts), never `L.margin + (t - b0) * bw`; `row.bw` is then only the scale between knots.
- **Writing** (state/melody.ts, components/melodyKeys.ts, PitchPad.tsx, KeyDialog.tsx): W (or
  "Write notes" in the bars) toggles `ui.melodyInput` (adds the staff if needed, closes the
  ratios row; with tiles selected, writing begins where they begin: `caretK`); A–G nearest pitch in the key, ↑↓ step, ⇧ semitone, ⌘ octave, ⌥↑↓ the note just
  written, ↑↓ with a range move its notes (transposing), − = 0 signs (also typed before the
  letter), digits write n pulses and move the caret, Q chord (`ui.melodyChord`), "," rest,
  ⌫ back, ⇧L clef, ⇧K key dialog, W / Esc stop. Handled in useKeyboard before F (stage) and
  everything else. Touch: the pitch pad over the number pad (whose digits and ⌫ then write
  notes); a tap on the staff = caret + pitch from the line (`pitchAtStep`). Ghost head at the
  caret (`DrawState.melodyCursor`). 𝄞 view button `data-testid="melody-view"`, "Melody staff"
  in the range bar's More.
- **Sound**: the player plays `playPitch` (a soft sine) for every melody note that begins at a
  pulse where its staff is shown, with the drums. Not on the stage.
- File: `melody` `{fromBeat, toBeat, pitches}`, `melodyStaff`, `keys`, `clefs` (also in share
  links and backups). e2e `melody.spec.ts`.
- **Writing on**: ⇧ + two digits (and the pad's 10+) write long notes; a note past the end
  appends bars (one undo step). ↑ ↓ move the notes of any selection (tiles too); W keeps the
  selection. Keep-in-view shows the caret's staff while writing (phones). Review: docs/UX-melody.md.
- **Exports**: MusicXML adds a part "Melody" (P2, listed above "Rhythm" P1) only when there is a
  melody: real pitches, `<chord/>`, keys / clefs at the start and wherever they change (inside a
  bar too, `changesIn`), ties, the rhythm's tuplets, `<accidental>` as shown; tempo / rehearsal
  only in the top part. Both parts share `beatPieces(voice, first, d)` (a `Voice` = owner per
  pulse). MIDI: the melody on channel 2 (`MELODY_CHANNEL`), every pitch of a chord, through
  `playOrder`, mutes left out; always written, whatever the view. MusicXML's melody part is
  written from `staffNotes` (vt, dots, tuplets, ties, shown accidentals), so it reads as the screen.
- **Values**: on a beat, a beat and a half = dotted quarter; off the beat, half to half = a
  quarter across the beat (not over the middle of a bar of 4); two empty beats on the half of a
  bar of 4 = a half rest (`values` in `staffNotes`).
- **Transpose** (`TransposeDialog`, `ui.transposeDialog`, `transposeNotes` / `transposeScope` in
  state/melody.ts): T while writing, "Transpose…" in the pad's head and the range bar's More (when
  notes are there); in the key (2nd…octave) or semitones (1–12), up / down; selection else all.
- **Notes' clipboard**: while writing, ⌘C/⌘X/⌘V use `copyNotes` / `pasteNotes` (`ui.melodyClip`,
  engine `sliceMelody` / `pasteMelody` / `formatMelodyClip` / `parseMelodyClip`; a paste past the
  end appends bars). Tile copy keeps the notes over a stretch of whole tiles (`tileNotes` in
  editing.ts) and `write(…, notes)` pastes them with the tiles, one undo step. ⌘A while writing =
  the range 0..TS (`selectAll`).
- **MIDI keyboard** (state/midiIn.ts, `ui.midiIn`, "MIDI" on the pad only where Web MIDI exists):
  a key → `midiNote` (spelled in the key, `ui.melodyLen` long, chord when another is held); with it
  on a digit only sets `melodyLen` (`writeNote(n, fromKeys)`). e2e fakes `requestMIDIAccess`.
