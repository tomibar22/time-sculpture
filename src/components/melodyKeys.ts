import {
  eraseBack,
  pitchLetter,
  pitchMove,
  pitchSign,
  toggleChordMode,
  toggleClefAtCaret,
  toggleMelodyInput,
  toggleRestNext,
  writeNote,
} from '../state/melody';
import { useUiStore } from '../state/store';

/**
 * The keys while the melody is being written (W), Dorico's way where it fits: A–G a pitch (the
 * nearest one), ↑ ↓ a step in the key, ⇧↑ ⇧↓ a semitone, ⌘↑ ⌘↓ an octave, ⌥↑ ⌥↓ the note just
 * written, − = 0 flat / sharp / natural, a digit a note of that many pulses, Q chord, "," rest,
 * ⌫ back, ⇧L clef, ⇧K key, T transpose, W or Esc stop. Returns true when the key was taken.
 */
export function melodyKey(e: KeyboardEvent, k: string): boolean {
  const mod = e.metaKey || e.ctrlKey;
  const take = (f: () => void) => {
    e.preventDefault();
    f();
    return true;
  };
  if (e.key === 'Escape' || (k === 'w' && !mod && !e.altKey && !e.shiftKey))
    return take(() => toggleMelodyInput(false));
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    const n = e.key === 'ArrowUp' ? 1 : -1;
    if (mod) return take(() => pitchMove({ by: 'octave', n }, e.altKey));
    if (e.shiftKey) return take(() => pitchMove({ by: 'semitone', n }, e.altKey));
    return take(() => pitchMove({ by: 'step', n }, e.altKey));
  }
  if (mod) return false;
  if (!e.altKey && /^[a-g]$/.test(k) && !e.shiftKey)
    return take(() => pitchLetter('cdefgab'.indexOf(k)));
  if (e.shiftKey && k === 'l') return take(toggleClefAtCaret);
  if (e.shiftKey && k === 'k') return take(() => useUiStore.getState().set({ keyDialog: true }));
  if (e.altKey) return false;
  if (k === 't' && !e.shiftKey)
    return take(() => useUiStore.getState().set({ transposeDialog: true }));
  if (e.code === 'Minus' || e.key === '-') return take(() => pitchSign(-1));
  if (e.code === 'Equal' || e.key === '+' || e.key === '#' || e.key === '=')
    return take(() => pitchSign(1));
  const digit =
    /^Digit(\d)$/.exec(e.code)?.[1] ??
    /^Numpad(\d)$/.exec(e.code)?.[1] ??
    (/^\d$/.test(e.key) ? e.key : undefined);
  if (digit === '0' && !e.shiftKey) return take(() => pitchSign(0));
  if (digit !== undefined && !e.shiftKey) return take(() => writeNote(Number(digit)));
  if (k === 'q' && !e.shiftKey) return take(toggleChordMode);
  if (e.key === ',' || e.code === 'Comma') return take(toggleRestNext);
  if (e.key === 'Backspace' || e.key === 'Delete') return take(eraseBack);
  return false;
}
