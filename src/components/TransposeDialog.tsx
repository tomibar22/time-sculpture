import { useEffect, useRef, useState } from 'react';
import { transposeNotes, transposeScope } from '../state/melody';
import { describePulse } from '../state/editing';
import { useDocStore, useUiStore } from '../state/store';

/** Intervals in the key: a step count and its name. */
const IN_KEY = [
  [1, '2nd'],
  [2, '3rd'],
  [3, '4th'],
  [4, '5th'],
  [5, '6th'],
  [6, '7th'],
  [7, 'Octave'],
] as const;
/** Semitones and the interval they usually spell. */
const SEMIS = [
  [1, 'm2'],
  [2, 'M2'],
  [3, 'm3'],
  [4, 'M3'],
  [5, 'P4'],
  [6, 'TT'],
  [7, 'P5'],
  [8, 'm6'],
  [9, 'M6'],
  [10, 'm7'],
  [11, 'M7'],
  [12, '8ve'],
] as const;

/**
 * Transpose (T while writing the melody, "Transpose…" on the pitch pad and in the bars): the
 * notes of the selection, or every note. An interval up or down, in the key (a 3rd stays in the
 * key: C → E, D → F) or by semitones (spelled for the key). One tap does it; one undo step.
 */
export function TransposeDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const open = useUiStore((s) => s.transposeDialog);
  const set = useUiStore((s) => s.set);
  useDocStore((s) => s.doc);
  useUiStore((s) => s.range);
  useUiStore((s) => s.selection);
  const [up, setUp] = useState(true);
  const [how, setHow] = useState<'key' | 'semi'>('key');
  const scope = open ? transposeScope() : null;

  useEffect(() => {
    if (!open) return dialog.current?.close();
    if (!dialog.current?.open) dialog.current?.showModal();
  }, [open]);

  const close = () => set({ transposeDialog: false });
  const go = (n: number, name: string) => {
    const dir = up ? 1 : -1;
    const words = `${up ? 'Up' : 'Down'} ${how === 'key' ? `a ${name}, in the key` : `${n} semitone${n > 1 ? 's' : ''} (${name})`}`;
    const ok =
      how === 'key'
        ? n === 7
          ? transposeNotes({ by: 'octave', n: dir }, words)
          : transposeNotes({ by: 'step', n: n * dir }, words)
        : n === 12
          ? transposeNotes({ by: 'octave', n: dir }, words)
          : transposeNotes({ by: 'semitone', n: n * dir }, words);
    if (ok) close();
  };

  return (
    <dialog
      ref={dialog}
      className="library"
      aria-labelledby="transpose-h"
      onClose={close}
      onClick={(e) => e.target === dialog.current && close()}
    >
      <div className="lib-inner">
        <div className="lib-head">
          <h2 id="transpose-h">Transpose</h2>
          <button type="button" className="ghost" onClick={close}>
            Close
          </button>
        </div>
        <p className="rows-hint">
          {scope?.all
            ? 'Every note of the melody.'
            : scope
              ? `The notes from ${describePulse(scope.a)} to ${describePulse(scope.b)}.`
              : ''}
        </p>
        <div className="segs text" role="group" aria-label="Up or down">
          <button type="button" aria-pressed={up} onClick={() => setUp(true)}>
            Up
          </button>
          <button type="button" aria-pressed={!up} onClick={() => setUp(false)}>
            Down
          </button>
        </div>
        <div className="segs text" role="group" aria-label="In the key or by semitones">
          <button type="button" aria-pressed={how === 'key'} onClick={() => setHow('key')}>
            In the key
          </button>
          <button type="button" aria-pressed={how === 'semi'} onClick={() => setHow('semi')}>
            Semitones
          </button>
        </div>
        <div className="key-grid transpose-grid">
          {(how === 'key' ? IN_KEY : SEMIS).map(([n, name]) => (
            <button
              key={`${how}${n}`}
              type="button"
              className="key-choice"
              data-testid={`transpose-${how}-${n}`}
              onClick={() => go(n, name)}
            >
              <span className="key-tonic">{how === 'key' ? name : n}</span>
              {how === 'semi' && <span className="key-sig">{name}</span>}
            </button>
          ))}
        </div>
      </div>
    </dialog>
  );
}
