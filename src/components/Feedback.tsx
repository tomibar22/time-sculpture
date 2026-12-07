import { useEffect, useRef } from 'react';
import { undo } from '../state/actions';
import { useDocStore, useUiStore } from '../state/store';

export function ToastHost() {
  const toast = useUiStore((s) => s.toast);
  const version = useDocStore((s) => s.version);
  const set = useUiStore((s) => s.set);
  const canUndo = toast?.undoVersion !== undefined && toast.undoVersion === version;
  const hasAction = canUndo || !!toast?.action;
  // the words stay while the pill fades out (cleared at once, a blank pill was left to fade)
  const last = useRef('');
  if (toast) last.current = toast.message;

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(
      () => {
        if (useUiStore.getState().toast?.id === toast.id) set({ toast: null });
      },
      hasAction ? 3000 : 1500,
    );
    return () => clearTimeout(t);
  }, [toast, hasAction, set]);

  return (
    <div
      className={`toast ${toast ? 'show' : ''}`}
      role="status"
      aria-live="polite"
      data-testid="toast"
    >
      {toast ? (
        <span key="now">{toast.message}</span>
      ) : (
        <span key="was" aria-hidden="true">
          {last.current}
        </span>
      )}
      {toast && canUndo && (
        <button
          type="button"
          onClick={() => {
            undo();
            set({ toast: null });
          }}
        >
          Undo
        </button>
      )}
      {toast?.action && (
        <button
          type="button"
          onClick={() => {
            toast.action!.run();
            set({ toast: null });
          }}
        >
          {toast.action.label}
        </button>
      )}
    </div>
  );
}

export function Announcer() {
  const msg = useUiStore((s) => s.announcement);
  return (
    <div className="sr-only" aria-live="polite" data-testid="announcer">
      {msg}
    </div>
  );
}
