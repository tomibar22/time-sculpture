import { LayersButton } from './Layers';
import { MAX_BEATS, MAX_CYCLES, MIN_BEATS, MIN_CYCLES, meterSummary } from '../engine';
import { announce, setMeter } from '../state/actions';
import { ui as sfx } from '../audio/voices';
import { useDocStore, useUiStore } from '../state/store';
import type { MoveMode } from '../state/store';
import { ChevronIcon } from './Icons';
import { ZoomControl } from './ZoomControl';
import { RowsControl } from './RowsControl';
import { setFollow, setScoreView } from '../state/zoom';
import { Stepper } from './Stepper';

const MODES: { m: MoveMode; label: string }[] = [
  { m: 'pulse', label: 'Pulse' },
  { m: 'beat', label: 'Beat' },
  { m: 'place', label: 'Place' },
];

export function Toolbar() {
  const meter = useDocStore((s) => s.doc.meter);
  const mix = [...new Set(meter.subdivision)]
    .sort((a, b) => a - b)
    .map((d) => `${d}:1`)
    .join(' ');
  const moveMode = useUiStore((s) => s.moveMode);
  const open = useUiStore((s) => s.setupOpen);
  const set = useUiStore((s) => s.set);
  const shape = meterSummary(meter);
  const short = meterSummary(meter, true);

  return (
    <div className="toolbar-block">
      <div className="score-head">
        {/* phones and tablets: the settings fold into one line so the score is on the first screen */}
        <button
          type="button"
          className="setup-toggle"
          aria-expanded={open}
          aria-controls="setup-body"
          onClick={() => set({ setupOpen: !open })}
        >
          {/* a phone has room for the short form only; cut off, the long one said nothing */}
          <span className="setup-sum sum-long">
            <b>{shape}</b>
            {/* the drag mode is said only when it is not the usual one */}
            <span className="dim">
              {' '}
              · {mix}
              {moveMode !== 'pulse' ? ` · drag by ${moveMode}` : ''}
            </span>
          </span>
          <span className="setup-sum sum-short" aria-hidden="true">
            <b>{short}</b>
            <span className="dim">
              {' '}
              · {mix}
              {moveMode !== 'pulse' ? ` · ${moveMode}` : ''}
            </span>
          </span>
          <ChevronIcon />
        </button>
        <ZoomControl />
      </div>
      <div id="setup-body" className={`setup-body ${open ? 'open' : ''}`}>
        <div className="toolbar">
          <Stepper
            label="Beats"
            value={meter.beatsPerCycle}
            min={MIN_BEATS}
            max={MAX_BEATS}
            fewer="Fewer beats per bar"
            more="More beats per bar"
            onChange={(b) => setMeter(b, meter.cycles)}
          />
          <Stepper
            label="Bars"
            value={meter.cycles}
            min={MIN_CYCLES}
            max={MAX_CYCLES}
            fewer="Fewer bars"
            more="More bars"
            onChange={(c) => setMeter(meter.beatsPerCycle, c)}
          />
          <button
            type="button"
            className="ghost rows-btn"
            title="Add bars anywhere, or remove some"
            aria-haspopup="dialog"
            onClick={() => set({ barsDialog: true })}
          >
            Add or remove bars…
          </button>
          <button
            type="button"
            className="ghost rows-btn"
            title="The bars of the piece: one size, or a pattern like 5 5 4"
            aria-haspopup="dialog"
            onClick={() => set({ meterDialog: { at: 0 } })}
          >
            Metre…
          </button>
          <RowsControl />
        </div>
        <ScoreViewField />
        <div className="field layers-field">
          <span>Layers of tiles</span>
          <LayersButton text />
        </div>
        <FollowField />
        <div className="field wrap-field">
          <span id="lbl-move">Dragging moves by</span>
          <div className="segs text" role="group" aria-labelledby="lbl-move">
            {MODES.map(({ m, label }) => (
              <button
                key={m}
                type="button"
                aria-pressed={moveMode === m}
                onClick={() => {
                  set({ moveMode: m });
                  sfx.snap();
                  announce(
                    m === 'place'
                      ? 'Dragging reorders groups'
                      : `Dragging moves groups one ${m} at a time`,
                  );
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** While playing: the score keeps what plays in sight, or stays where it was put (⌥F). */
function FollowField() {
  const on = useUiStore((s) => s.follow);
  return (
    <div className="field wrap-field">
      <span id="lbl-follow">While playing</span>
      <div className="segs text" role="group" aria-labelledby="lbl-follow">
        {(
          [
            [true, 'Follow the music', 'The score scrolls to keep what plays in sight (⌥F)'],
            [false, 'Stay put', 'The score stays where you left it (⌥F)'],
          ] as const
        ).map(([v, label, title]) => (
          <button
            key={label}
            type="button"
            aria-pressed={on === v}
            title={title}
            onClick={() => setFollow(v)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The score as rows that wrap like text, or the whole piece on one line that scrolls (⌥L). */
function ScoreViewField() {
  const v = useUiStore((s) => s.scoreView);
  return (
    <div className="field wrap-field">
      <span id="lbl-view">The score</span>
      <div className="segs text" role="group" aria-labelledby="lbl-view">
        {(
          [
            ['rows', 'Rows', 'Rows that wrap like lines of text'],
            ['line', 'One line', 'The whole piece on one line that scrolls sideways (⌥L)'],
          ] as const
        ).map(([m, label, title]) => (
          <button
            key={m}
            type="button"
            aria-pressed={v === m}
            title={title}
            onClick={() => setScoreView(m)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
