import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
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
  othersLike,
  strokesForAllLike,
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
 * a tap on a stroke sends it to the other drum. Below, a pad of sizes builds it anew a stroke at
 * a time, like writing tiles (user request: no typed "3 3L 3L"): the strip shows what is built
 * and the room still open; it is used as soon as it adds up. Next / Previous go from tile to
 * tile, as in the chord dialog.
 */
export function NotesDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const state = useUiStore((s) => s.notesDialog);
  const set = useUiStore((s) => s.set);
  const mode = useUiStore((s) => s.notes);
  const guides = useUiStore((s) => s.staffGuides);
  const notesReal = useUiStore((s) => s.notesReal);
  const melodyMode = useUiStore((s) => s.melody);
  const doc = useDocStore((s) => s.doc);
  usePalette();
  const id = state?.id ?? null;
  const where = id ? groupWhere(id) : null;
  const strokes = id ? E.strokesOf(doc, id) : [];
  // the strokes being built on the pad (null = none: the strip shows the tile as it is played)
  const [draft, setDraft] = useState<number[] | null>(null);
  const [low, setLow] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  useEffect(() => {
    if (!state) return dialog.current?.close();
    if (!dialog.current?.open) dialog.current?.showModal();
    useUiStore.getState().set({ selection: [state.id], anchor: state.id, range: null });
  }, [state]);

  // a new tile, or the tile changed (chips, undo): what was being built goes
  const said = E.formatStrokes(strokes);
  useEffect(() => {
    setDraft(null);
    setRefused(null);
  }, [id, said]);
  // a new tile starts on the high drum (it stayed on Low from the tile before; user review)
  useEffect(() => setLow(false), [id]);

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
  const built = draft ?? [];
  const room = n - built.reduce((a, v) => a + Math.abs(v), 0);
  /** A stroke of `size` on the pad: added to what is built; used once it adds up to the tile. */
  const add = (size: number) => {
    if (!id || size <= 0) return;
    if (size > room)
      return setRefused(`Only ${E.halfText(room)} left: a ${E.halfText(size)} does not fit.`);
    setRefused(null);
    const next = [...built, low ? -size : size];
    if (size === room) {
      setDraft(null);
      applyStrokes(id, next);
    } else setDraft(next);
  };
  /** ⌫: one stroke back (from the tile as played, when nothing is being built). */
  const back = () => {
    setRefused(null);
    setDraft((d) => (d ?? strokes).slice(0, -1));
  };
  const flip = (j: number) => {
    if (!id) return;
    if (draft) {
      const d = [...draft];
      d[j] = -d[j]!;
      return setDraft(d);
    }
    const s = [...strokes];
    s[j] = -s[j]!;
    applyStrokes(id, s, 'drum');
  };
  const shownStrokes = draft ?? strokes;
  const others = id ? othersLike(id, strokes) : [];
  // ½: half a pulse (user request: an eighth split into two sixteenths)
  const sizes = [0.5, ...Array.from({ length: Math.min(n, 16) }, (_, i) => i + 1)];
  const col = (v: number) => sizeColor(Math.max(1, Math.ceil(Math.abs(v))));
  // a melody brings standard values with it (both staves then count alike)
  const melodyReal = E.realValues(doc, melodyMode);
  const real = notesReal || melodyReal;
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target instanceof HTMLInputElement) return;
    if (/^Digit[1-9]$/.test(e.code)) add(Number(e.code.slice(5)));
    else if (e.code === 'Period' || e.key === '½') add(0.5);
    else if (e.key === 'Backspace') back();
    else if (e.code === 'KeyL') setLow((v) => !v);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <dialog
      ref={dialog}
      className="library notes-dialog"
      aria-labelledby="notes-h"
      onClose={() => !dialog.current?.open && set({ notesDialog: null })}
      onClick={(e) => e.target === dialog.current && close()}
      onKeyDown={onKeyDown}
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
          {shownStrokes.map((v, j) => (
            <button
              key={j}
              type="button"
              className={v < 0 ? 'low' : 'high'}
              style={{ flex: `${Math.abs(v)} 1 0`, background: col(v) }}
              onClick={() => flip(j)}
            >
              <b>{E.halfText(Math.abs(v))}</b>
              <span>{v < 0 ? 'Low' : 'High'}</span>
            </button>
          ))}
          {draft && room > 0 && (
            <div className="stroke-room" style={{ flex: `${room} 1 0` }}>
              <b>{E.halfText(room)}</b>
              <span>to go</span>
            </div>
          )}
        </div>

        <div className="stroke-pad" role="group" aria-label="Build it stroke by stroke">
          <div className="stroke-pad-head">
            <span className="notes-sub" id="stroke-pad-h">
              Build it
            </span>
            <div className="segs text" role="group" aria-label="Drum of the next stroke">
              <button type="button" aria-pressed={!low} onClick={() => setLow(false)}>
                High
              </button>
              <button type="button" aria-pressed={low} onClick={() => setLow(true)}>
                Low
              </button>
            </div>
          </div>
          <div className="stroke-keys">
            {sizes.map((k) => (
              <button
                key={k}
                type="button"
                className={`key${k > room ? ' big' : ''}${k < 1 ? ' half' : ''}`}
                style={{ '--key': col(k) } as CSSProperties}
                aria-label={`Stroke of ${k < 1 ? 'half a pulse' : k}${low ? ', low drum' : ''}`}
                title={k < 1 ? 'Half a pulse (key .)' : undefined}
                onClick={() => add(k)}
              >
                {E.halfText(k)}
              </button>
            ))}
            <button
              type="button"
              className="key del"
              aria-label="One stroke back"
              disabled={draft?.length === 0}
              onClick={back}
            >
              ⌫
            </button>
          </div>
        </div>
        <p className={`rows-hint${refused ? ' warn' : ''}`} aria-live="polite">
          {refused ??
            (draft
              ? `${E.halfText(room)} to go. It is used when it adds up to ${n}.`
              : 'Tap sizes to build it anew, a stroke at a time (keys 1–9, . for ½, L for the drum).')}
        </p>

        {id && others.length > 0 && !draft && (
          <button type="button" className="notes-all-like" onClick={() => strokesForAllLike(id)}>
            Every {n} like this ({others.length} more)
          </button>
        )}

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

        <div className="notes-values">
          <span className="notes-sub" id="notes-values-h">
            Note values
          </span>
          <div className="segs text" role="group" aria-labelledby="notes-values-h">
            <button
              type="button"
              aria-pressed={!real}
              disabled={melodyReal}
              onClick={() => set({ notesReal: false })}
            >
              A pulse is an eighth
            </button>
            <button type="button" aria-pressed={real} onClick={() => set({ notesReal: true })}>
              Standard
            </button>
          </div>
          <p className="rows-hint">
            {melodyReal
              ? 'Standard while the piece has a melody: both staves read alike.'
              : real
                ? 'A beat is a quarter: at 4:1 a pulse is a sixteenth, at 3:1 a triplet.'
                : 'Every pulse an eighth, whatever the ratio (½ a pulse is a sixteenth).'}
          </p>
        </div>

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
