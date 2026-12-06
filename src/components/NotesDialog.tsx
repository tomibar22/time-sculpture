import { useEffect, useRef, useState } from 'react';
import * as E from '../engine';
import type { NotesMode, StaffGuides } from '../engine';
import type { TieMode } from '../state/notation';
import { sizeColor } from '../score/colors';
import { groupWhere } from '../state/chords';
import { describePulse } from '../state/editing';
import {
  applyStrokes,
  barTiedOver,
  tiesEverywhere,
  toggleBarTiesOver,
  neighbourTile,
  setNotesMode,
  setTiesEverywhere,
  tiedOver,
  toggleNotesOver,
  toggleTiesOver,
} from '../state/notation';
import { useDocStore, useUiStore } from '../state/store';
import { usePalette } from './usePalette';

const MODES: [NotesMode, string][] = [
  ['set', 'Where set'],
  ['all', 'Everywhere'],
  ['off', 'Off'],
];
const TIES: [TieMode, string][] = [
  ['none', 'One note'],
  ['bars', 'Tied at bars'],
  ['beats', 'Tied at beats'],
];
const GUIDES: [StaffGuides, string][] = [
  ['pulses', 'Every pulse'],
  ['beats', 'Beats'],
  ['none', 'None'],
];

/**
 * How a tile is played inside, and on which drum (the notation layer). The tile stays one tile
 * of its size for Fill, Land, Vary and the Outline; this is a reading of how it is played.
 * Chips choose a way to divide it (each stroke keeps its drum); the strip under them is the tile,
 * a tap on a stroke sends it to the other drum; a typed "3 3L 3L" works too. Next / Previous go
 * from tile to tile, as in the chord dialog.
 */
export function NotesDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const state = useUiStore((s) => s.notesDialog);
  const set = useUiStore((s) => s.set);
  const mode = useUiStore((s) => s.notes);
  const guides = useUiStore((s) => s.staffGuides);
  const doc = useDocStore((s) => s.doc);
  usePalette();
  const id = state?.id ?? null;
  const where = id ? groupWhere(id) : null;
  const strokes = id ? E.strokesOf(doc, id) : [];
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);

  useEffect(() => {
    if (!state) return dialog.current?.close();
    if (!dialog.current?.open) dialog.current?.showModal();
    useUiStore.getState().set({ selection: [state.id], anchor: state.id, range: null });
  }, [state]);

  // the typed field follows the tile (and what the chips and the strip did to it)
  const said = E.formatStrokes(strokes);
  useEffect(() => {
    setText(said);
    setBad(false);
  }, [id, said]);

  // the tile went away (removed, undone): the dialog closes
  useEffect(() => {
    if (state && !where) close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, where]);

  const close = () => {
    if (dialog.current?.open) dialog.current.close();
    set({ notesDialog: null });
  };
  const go = (dir: -1 | 1) => {
    if (!id) return;
    const to = neighbourTile(id, dir);
    if (!to) return close();
    set({ notesDialog: { id: to } });
  };
  const prev = id ? neighbourTile(id, -1) : null;
  const next = id ? neighbourTile(id, 1) : null;
  const n = where?.n ?? 0;
  const span = id ? E.spanOf(doc, [id]) : null;
  const tied = tiedOver(span);
  const barTied = barTiedOver(span);
  const crosses = !!id && E.crossesBarLine(doc, id);
  const ties = tiesEverywhere();
  const shown =
    mode === 'all' ||
    (mode === 'set' &&
      !!span &&
      E.spanCovers(
        doc.meter,
        'staves',
        E.buildGrid(doc.meter).times[span.a]!,
        E.buildGrid(doc.meter).times[span.b]!,
      ));
  const typed = () => {
    if (!id) return;
    const s = E.parseStrokes(text, n);
    if (!s) return setBad(true);
    setBad(false);
    applyStrokes(id, s);
  };
  const flip = (j: number) => {
    if (!id) return;
    const s = [...strokes];
    s[j] = -s[j]!;
    applyStrokes(id, s, 'drum');
  };

  return (
    <dialog
      ref={dialog}
      className="library notes-dialog"
      aria-labelledby="notes-h"
      onClose={() => !dialog.current?.open && set({ notesDialog: null })}
      onClick={(e) => e.target === dialog.current && close()}
    >
      <div className="lib-inner">
        <div className="lib-head">
          <h2 id="notes-h">How it is played</h2>
          <button type="button" className="ghost" onClick={close}>
            Close
          </button>
        </div>
        <p className="rows-hint">
          {where ? `The ${n} at ${describePulse(where.at)}. ` : ''}It stays one tile of {n}: Fill,
          Land, Vary and the outline still see {n}.
        </p>

        <div className="pat-presets notes-ways" role="group" aria-label={`Ways to play ${n}`}>
          {E.strokePresets(n).map((p) => {
            const on = p.join(' ') === strokes.map(Math.abs).join(' ');
            return (
              <button
                key={p.join(' ')}
                type="button"
                aria-pressed={on}
                onClick={() => id && applyStrokes(id, E.resized(strokes, p))}
              >
                {p.join(' ')}
              </button>
            );
          })}
        </div>

        <div className="stroke-strip" role="group" aria-label="Strokes: tap one to change its drum">
          {strokes.map((v, j) => (
            <button
              key={j}
              type="button"
              className={v < 0 ? 'low' : 'high'}
              style={{ flex: `${Math.abs(v)} 1 0`, background: sizeColor(Math.abs(v)) }}
              onClick={() => flip(j)}
            >
              <b>{Math.abs(v)}</b>
              <span>{v < 0 ? 'Low' : 'High'}</span>
            </button>
          ))}
        </div>

        <form
          className="notes-typed"
          onSubmit={(e) => {
            e.preventDefault();
            typed();
          }}
        >
          <label className="field">
            <span>Or type it</span>
            <input
              type="text"
              className="chord-name"
              inputMode="text"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              value={text}
              aria-invalid={bad}
              aria-describedby="notes-typed-hint"
              onChange={(e) => setText(e.target.value)}
              onBlur={() => text !== said && typed()}
            />
          </label>
          <button type="submit">Use</button>
        </form>
        <p id="notes-typed-hint" className={`rows-hint${bad ? ' warn' : ''}`}>
          {bad
            ? `That does not add up to ${n}. Sizes with L for the low drum: 3 3L 3L.`
            : 'Sizes, with L for the low drum: 3 3L 3L.'}
        </p>

        {crosses && !tied && (
          <label className="opt">
            <input type="checkbox" checked={barTied} onChange={() => toggleBarTiesOver(span)} />
            <span>Tie it at the bar line (here only)</span>
          </label>
        )}
        <label className="opt">
          <input type="checkbox" checked={tied} onChange={() => toggleTiesOver(span)} />
          <span>Tie it at the beat lines (here only)</span>
        </label>

        <details className="notes-view">
          <summary>Notes in this piece</summary>
          <div className="notes-view-rows">
            <span className="notes-sub" id="notes-shown-h">
              Notes shown
            </span>
            <div className="segs text" role="group" aria-labelledby="notes-shown-h">
              {MODES.map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  onClick={() => setNotesMode(m)}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="notes-sub" id="notes-guides-h">
              Guides in the staff
            </span>
            <div className="segs text" role="group" aria-labelledby="notes-guides-h">
              {GUIDES.map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={guides === v}
                  onClick={() => set({ staffGuides: v })}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="notes-ties">
              <span className="notes-sub" id="notes-ties-h">
                Long strokes in the whole piece
              </span>
              <div className="segs text" role="group" aria-labelledby="notes-ties-h">
                {TIES.map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={ties === m}
                    onClick={() => setTiesEverywhere(m)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </details>

        <div className="lib-actions">
          <button type="button" disabled={!prev} onClick={() => go(-1)}>
            ‹ Previous
          </button>
          <button type="button" className="primary" disabled={!next} onClick={() => go(1)}>
            Next ›
          </button>
          <button type="button" onClick={close}>
            Done
          </button>
          {shown && mode === 'set' && span && (
            <button
              type="button"
              className="ghost"
              onClick={() => {
                toggleNotesOver(span);
                close();
              }}
            >
              Hide its notes
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
