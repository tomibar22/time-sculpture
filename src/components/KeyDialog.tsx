import { useEffect, useRef, useState } from 'react';
import * as E from '../engine';
import { describePulse } from '../state/editing';
import { setKeyAtCaret } from '../state/melody';
import { useDocStore, useUiStore } from '../state/store';

const FIFTHS = Array.from({ length: 15 }, (_, i) => i - 7);

/**
 * A key from the caret on (⇧K while writing the melody, "Key…" on the pitch pad): the fifteen
 * signatures, major or minor. Its signature stands at the start of every line of the melody's
 * staff from there, as on paper.
 */
export function KeyDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const open = useUiStore((s) => s.keyDialog);
  const set = useUiStore((s) => s.set);
  const doc = useDocStore((s) => s.doc);
  const caret = useUiStore((s) => s.caret);
  const range = useUiStore((s) => s.range);
  const k = range?.a ?? caret ?? 0;
  const g = E.buildGrid(doc.meter);
  const t = g.times[Math.min(k, g.TS)]!;
  const now = E.keyAt(doc.meter, t);
  const here = (doc.meter.keys ?? []).some((v) => Math.abs(v.at - t) < 1e-9);
  const [mode, setMode] = useState<'major' | 'minor'>(now.mode ?? 'major');

  useEffect(() => {
    if (!open) return dialog.current?.close();
    setMode(E.keyAt(useDocStore.getState().doc.meter, t).mode ?? 'major');
    if (!dialog.current?.open) dialog.current?.showModal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const close = () => set({ keyDialog: false });
  const choose = (fifths: number) => {
    setKeyAtCaret({ fifths, ...(mode === 'minor' ? { mode } : {}) });
    close();
  };

  return (
    <dialog
      ref={dialog}
      className="library"
      aria-labelledby="key-h"
      onClose={close}
      onClick={(e) => e.target === dialog.current && close()}
    >
      <div className="lib-inner">
        <div className="lib-head">
          <h2 id="key-h">Key</h2>
          <button type="button" className="ghost" onClick={close}>
            Close
          </button>
        </div>
        <p className="rows-hint">
          From {describePulse(k)}. Now: {E.keyName(now)} ({E.keySignatureWords(now.fifths)}).
        </p>
        <div className="segs text" role="group" aria-label="Major or minor">
          {(['major', 'minor'] as const).map((m) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>
              {m === 'major' ? 'Major' : 'Minor'}
            </button>
          ))}
        </div>
        <div className="key-grid">
          {FIFTHS.map((f) => (
            <button
              key={f}
              type="button"
              className={`key-choice${f === now.fifths && (now.mode ?? 'major') === mode ? ' on' : ''}`}
              onClick={() => choose(f)}
            >
              <span className="key-tonic">
                {E.keyName({ fifths: f, mode }).replace(/ (major|minor)$/, '')}
              </span>
              <span className="key-sig">{E.keySignatureWords(f)}</span>
            </button>
          ))}
        </div>
        {here && (
          <div className="lib-actions">
            <button
              type="button"
              className="ghost"
              onClick={() => {
                setKeyAtCaret(null);
                close();
              }}
            >
              Remove this key change
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}
