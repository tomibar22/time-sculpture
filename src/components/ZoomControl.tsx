import { useEffect, useState } from 'react';
import { useDocStore, useUiStore } from '../state/store';
import { levelText, toggleOverview, toggleScoreView, viewLevels, zoomStep } from '../state/zoom';
import { toggleOutline } from '../state/outline';
import { toggleNotesView } from '../state/notation';
import { toggleMelodyView } from '../state/melody';
import { LayersButton } from './Layers';
import { FitIcon, LineViewIcon, NotesIcon, OutlineIcon, StaffIcon } from './Icons';

/**
 * − level + and ⤢ (everything): how much a score row holds, or on one line how much the screen's
 * width holds. Pinch and ⌥ − = 0 do the same. Then the view (rows / one line) and the layers.
 */
export function ZoomControl() {
  const line = useUiStore((s) => s.scoreView === 'line');
  const per = useUiStore((s) => (s.scoreView === 'line' ? s.lineZoom : s.perRow));
  const overview = useUiStore((s) => s.overview);
  const stage = useUiStore((s) => s.stage);
  const meter = useDocStore((s) => s.doc.meter);
  const ls = viewLevels(line, meter.beatsPerCycle, meter.cycles);
  const level = overview ? 'Everything' : levelText(line, meter.beatsPerCycle, per);
  return (
    <div className="zoom" role="group" aria-label="Zoom">
      <button
        type="button"
        className="icon ghost"
        aria-label="Zoom out"
        title={`Zoom out: more ${line ? 'across the screen' : 'in a row'} (⌥−, pinch)`}
        disabled={overview || per >= ls[ls.length - 1]! - 1e-9}
        onClick={() => zoomStep(-1)}
      >
        −
      </button>
      <span className="zoom-level" data-testid="zoom-level">
        {level}
      </span>
      <button
        type="button"
        className="icon ghost"
        aria-label="Zoom in"
        title={`Zoom in: less ${line ? 'across the screen' : 'in a row'}, wider beats (⌥=, pinch)`}
        disabled={!overview && per <= ls[0]! + 1e-9}
        onClick={() => zoomStep(1)}
      >
        +
      </button>
      <button
        type="button"
        className="icon ghost"
        aria-pressed={overview}
        aria-label="See everything"
        title="See the whole piece (⌥0). Tap a place in it to zoom in there."
        onClick={toggleOverview}
      >
        <FitIcon />
      </button>
      <LineViewButton />
      <OutlineButton />
      <NotesViewButton />
      <MelodyViewButton />
      {!stage && <LayersButton />}
    </div>
  );
}

/** Rows, or the whole piece on one line that scrolls sideways (⌥L). */
function LineViewButton() {
  const on = useUiStore((s) => s.scoreView === 'line');
  return (
    <button
      type="button"
      className="icon ghost line-view-btn"
      aria-pressed={on}
      aria-label="One line"
      data-testid="line-view"
      title={
        on
          ? 'One line (⌥L): the piece scrolls sideways, unbroken. Tap for rows again.'
          : 'One line (⌥L): the whole piece on one line that scrolls sideways, so phrases over the bar lines read unbroken'
      }
      onClick={toggleScoreView}
    >
      <LineViewIcon />
    </button>
  );
}

/** The outline under the score: the statements of what is written, and where each lands (O). */
function OutlineButton() {
  const on = useUiStore((s) => s.outline);
  return (
    <button
      type="button"
      className="icon ghost"
      aria-pressed={on}
      aria-label="Outline"
      data-testid="outline"
      title="Outline (O): brackets under the score for the statements of a tihai, a yati or a korvai, and where each lands (2 before 1, on 1). Of the selection, or of everything written."
      onClick={toggleOutline}
    >
      <OutlineIcon />
    </button>
  );
}

/** The notes above the tiles on and off (⌥N): where set, or everywhere when none is set. */
function NotesViewButton() {
  const mode = useUiStore((s) => s.notes);
  return (
    <button
      type="button"
      className="icon ghost"
      aria-pressed={mode !== 'off'}
      aria-label="Notes"
      data-testid="notes-view"
      title={
        mode === 'off'
          ? 'Notes (⌥N): show the notes above the tiles'
          : mode === 'all'
            ? 'Notes (⌥N): shown under every row. Tap to hide them.'
            : 'Notes (⌥N): shown where they are set (N). Tap to hide them.'
      }
      onClick={toggleNotesView}
    >
      <NotesIcon />
    </button>
  );
}

/** A quiet label in the middle of the screen while zooming (the level is also announced). */
export function ZoomHud() {
  const hud = useUiStore((s) => s.zoomHud);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!hud) return;
    setShown(true);
    const t = window.setTimeout(() => setShown(false), 1100);
    return () => clearTimeout(t);
  }, [hud]);
  if (!hud) return null;
  return (
    <div className={`zoom-hud ${shown ? 'on' : ''}`} aria-hidden="true">
      {hud.text}
    </div>
  );
}

/** The melody's five-line staff on and off (where set, or everywhere when none is set). */
function MelodyViewButton() {
  const mode = useUiStore((s) => s.melody);
  return (
    <button
      type="button"
      className="icon ghost"
      aria-pressed={mode !== 'off'}
      aria-label="Melody staff"
      data-testid="melody-view"
      title={
        mode === 'off'
          ? 'Melody staff: show the five-line staff with its pitches'
          : 'Melody staff: shown. Tap to hide it (W writes notes on it)'
      }
      onClick={toggleMelodyView}
    >
      <StaffIcon />
    </button>
  );
}
