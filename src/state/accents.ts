import * as E from '../engine';
import type { ItemId } from '../engine';
import { ui as sfx } from '../audio/voices';
import { announce, toast } from './actions';
import { colorTargets } from './tileColors';
import { useDocStore } from './store';

/* An accent ("boom"): the stroke a phrase arrives on, drawn and heard heavier (user request). */

const doc = () => useDocStore.getState().doc;

/** Are all the tiles here accented? */
export function accentedHere(ids: readonly ItemId[] = colorTargets()): boolean {
  const d = doc();
  return ids.length > 0 && ids.every((id) => E.isAccented(d, id));
}

/** Accent the tiles here, or, when they all are, take their accent away (one undo step). */
export function toggleAccent(): void {
  const ids = colorTargets();
  if (!ids.length) {
    sfx.nope();
    return toast('Select a tile (or put the caret after one) to accent it');
  }
  const d = doc();
  const on = !accentedHere(ids);
  const next = E.setAccents(d, ids, on);
  if (next === d) return;
  useDocStore.getState().commit(next, on ? 'accent' : 'no accent');
  announce(on ? 'Accented' : 'Accent taken away');
}
