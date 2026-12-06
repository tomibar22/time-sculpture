import { useEffect, useState } from 'react';
import { zoomLabel, zoomLevels } from '../score/rows';
import { useDocStore, useUiStore } from '../state/store';
import { toggleOverview, zoomStep } from '../state/zoom';
import { toggleOutline } from '../state/outline';
import { toggleNotesView } from '../state/notation';
import { toggleMelodyView } from '../state/melody';
import { FitIcon, NotesIcon, OutlineIcon, StaffIcon } from './Icons';

/** − level + and ⤢ (everything): how much a score row holds. Pinch and ⌥ − = 0 do the same. */
export function ZoomControl() {
  const per = useUiStore((s) => s.perRow);
  const overview = useUiStore((s) => s.overview);
  const meter = useDocStore((s) => s.doc.meter);
  const ls = zoomLevels(meter.beatsPerCycle, meter.cycles);
  const level = overview ? 'Everything' : `${zoomLabel(meter.beatsPerCycle, per)} per row`;
  return (
    <div className="zoom" role="group" aria-label="Zoom">
      <button
        type="button"
        className="icon ghost"
        aria-label="Zoom out"
        title="Zoom out: more in a row (⌥−, pinch)"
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
        title="Zoom in: less in a row, wider beats (⌥=, pinch)"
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
      <OutlineButton />
      <NotesViewButton />
      <MelodyViewButton />
    </div>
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

/** The notes under the tiles on and off (⌥N): where set, or everywhere when none is set. */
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
          ? 'Notes (⌥N): show the notes under the tiles'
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
