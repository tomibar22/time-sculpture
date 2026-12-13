/**
 * Layers of tiles (engine/layers.ts): put a layer in focus, add, remove, name, voice, mute, order.
 * Putting a layer in focus is not an edit: it changes what the editor works on, with no undo
 * step of its own (each undo step holds the layer it was made in, so undo shows it there).
 */
import * as E from '../engine';
import type { LayerVoice } from '../engine';
import { announce, run, toast } from './actions';
import { useDocStore, useUiStore } from './store';

const doc = () => useDocStore.getState().doc;
const ui = () => useUiStore.getState();

/** What a layer is, in a few words: "Layer 2 · click · 3:1". */
export function layerSummary(d: E.Doc, k: number): string {
  const l = E.layersOf(d)[k];
  if (!l) return '';
  const sub = E.layerView(d, k).meter.subdivision;
  const ratios = [...new Set(sub)];
  return `${E.layerName(d, k)} · ${l.voice === 'click' ? 'click' : 'drum'} · ${ratios
    .slice(0, 3)
    .map((r) => `${r}:1`)
    .join(' ')}${ratios.length > 3 ? ' …' : ''}`;
}

/** What the editor holds on to that belongs to the layer in focus, let go of. */
function letGo(): void {
  ui().set({
    selection: [],
    anchor: null,
    multi: false,
    range: null,
    rangeAnchor: null,
    preview: null,
    lifted: [],
    fillPanel: null,
    subPanel: false,
    beatSel: null,
    swapA: null,
    melodyInput: false,
  });
}

/** Put layer k in focus; the caret goes to the pulse nearest time t (beats), or where it was. */
export function focusLayerAt(k: number, t?: number): void {
  const d = doc();
  if (k === E.focusOf(d) || !E.layersOf(d)[k]) return;
  const g0 = E.buildGrid(d.meter);
  const caret = ui().caret;
  const time = t ?? (caret !== null ? g0.times[Math.min(caret, g0.TS)]! : null);
  const next = E.focusLayer(d, k);
  letGo();
  useDocStore.getState().view(next);
  const g = E.buildGrid(next.meter);
  ui().set({ caret: time === null ? null : E.nearestPulse(g, time) });
  announce(`Editing ${layerSummary(next, k)}`);
}

/** The next (+1) or previous (−1) layer in focus. */
export function stepLayer(dir: 1 | -1): void {
  const d = doc();
  const n = E.layerCount(d);
  if (n < 2) return;
  focusLayerAt((E.focusOf(d) + dir + n) % n);
}

/** A new layer of tiles, every beat at `d` pulses, in focus and ready to write. */
export function addTileLayer(d: number, voice: LayerVoice = 'click'): void {
  const before = doc();
  const r = E.addLayer(before, d, voice);
  if (!r.report.ok) {
    toast(`At most ${E.MAX_LAYERS} layers`);
    return;
  }
  letGo();
  run(r, { label: 'layer +', select: 'none' });
  // the panel steps aside: the new layer is in the score, ready to write
  ui().set({ caret: 0, layersOpen: false, setupOpen: false });
  const k = E.focusOf(doc());
  toast(`${E.layerName(doc(), k)} added (${d}:1). Write its tiles; tap a strip to go back.`, {
    undo: true,
  });
}

export function removeTileLayer(k: number): void {
  const d = doc();
  const name = E.layerName(d, k);
  const r = E.removeLayer(d, k);
  if (!r.report.ok) return;
  if (k === E.focusOf(d)) letGo();
  run(r, { label: 'layer −', select: 'none' });
  toast(`${name} removed`, { undo: true });
}

export function setLayerVoice(k: number, voice: LayerVoice): void {
  run(E.setLayer(doc(), k, { voice }), { label: 'layer voice', select: 'keep' });
}

export function toggleLayerMute(k: number): void {
  const l = E.layersOf(doc())[k];
  if (!l) return;
  run(E.setLayer(doc(), k, { muted: !l.muted }), { label: 'layer mute', select: 'keep' });
  announce(`${E.layerName(doc(), k)} ${l.muted ? 'heard again' : 'muted'}`);
}

export function renameLayer(k: number, name: string): void {
  const l = E.layersOf(doc())[k];
  if (!l || l.name === name.trim()) return;
  run(E.setLayer(doc(), k, { name }), { label: 'layer name', select: 'keep' });
}

export function moveTileLayer(k: number, dir: -1 | 1): void {
  run(E.moveLayer(doc(), k, dir), { label: 'layer order', select: 'keep' });
}

/** The ratio a new layer starts from: a different one from the layer in focus (3 over 4, …). */
export function suggestedRatio(d: E.Doc): number {
  const c = E.commonSubdivision(d.meter);
  return c === 3 ? 4 : c === 4 ? 3 : c === 2 ? 3 : c === 6 ? 4 : 3;
}
