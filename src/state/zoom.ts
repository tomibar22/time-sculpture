import { ui as sfx } from '../audio/voices';
import * as E from '../engine';
import { rowOf, rowX } from '../score/geometry';
import { LINE_LEVELS, zoomLabel, zoomLevels } from '../score/rows';
import { anchorAtPoint, anchorAtTime, anchorAtTop, lineWindow, view } from '../score/view';
import type { Anchor } from '../score/view';
import { announce } from './actions';
import { useDocStore, useUiStore } from './store';

/**
 * Zoom: how much time a score row holds (`ui.perRow`, bars per row; below 1 a share of a bar).
 * Rows reflow like text, so tiles never blur or change height, and every change keeps a point of
 * the music where it was on the screen. The overview (`ui.overview`) fits the whole piece above
 * the dock for a moment; it is not saved and the PDF keeps the zoom.
 */

const ui = () => useUiStore.getState();
const barLen = () => useDocStore.getState().doc.meter.beatsPerCycle;
/** The one-line view is on (it has a zoom of its own: bars across the screen). */
const isLine = () => ui().scoreView === 'line';
/** The zoom levels of the view that is on. */
export const viewLevels = (line: boolean, barLen: number, cycles: number) =>
  line ? zoomLevels(barLen, cycles, LINE_LEVELS) : zoomLevels(barLen, cycles);
const levels = () => viewLevels(isLine(), barLen(), useDocStore.getState().doc.meter.cycles);
/** The zoom of the view that is on. */
const zoomNow = () => (isLine() ? ui().lineZoom : ui().perRow);
/** "2 bars per row", or in the one-line view "2 bars across". */
export const levelText = (line: boolean, barLen: number, per: number) =>
  `${zoomLabel(barLen, per)} ${line ? 'across' : 'per row'}`;

/** Stop a smooth scroll that is still running (keep-in-view), so it cannot fight the anchor. */
const stopScroll = () => window.scrollTo({ top: window.scrollY, behavior: 'instant' });

/** Where to keep things steady: the caret, range or selection, else the row at the top. */
function focusAnchor(): Anchor | null {
  stopScroll();
  const s = ui();
  const d = useDocStore.getState().doc;
  const grid = E.buildGrid(d.meter);
  const span = s.range ?? E.spanOf(d, s.selection);
  const k = span ? span.a : s.caret;
  const box = view.canvas?.getBoundingClientRect();
  if (k !== null && box) {
    const a = anchorAtTime(grid.times[Math.min(k, grid.TS)]!);
    // only when it is on the screen; otherwise keep what is at the top
    const win = lineWindow();
    const across = !win || a?.x === undefined || (a.x >= win.left && a.x <= win.right);
    if (a && a.y > 0 && a.y < window.innerHeight && across) return a;
  }
  return anchorAtTop();
}

function hud(text: string) {
  useUiStore.getState().set({ zoomHud: { text, at: performance.now() } });
  announce(text);
}

/** Show this many bars per row, keeping the anchor (or the focus) in place. */
export function setZoom(per: number, anchor: Anchor | null = focusAnchor()): void {
  view.anchor = anchor;
  ui().set(isLine() ? { lineZoom: per, overview: false } : { perRow: per, overview: false });
  hud(levelText(isLine(), barLen(), per));
}

/** One step in (+1: fewer beats per row) or out (−1). Out of the overview, in goes back. */
export function zoomStep(dir: 1 | -1, anchor?: Anchor | null): void {
  const s = ui();
  if (s.overview) {
    if (dir > 0) return exitOverview(anchor ?? focusAnchor());
    return void sfx.nope();
  }
  const ls = levels();
  // the nearest level to the current zoom (older pieces may have saved another number)
  const now = zoomNow();
  let i = ls.findIndex((z) => z >= now - 1e-9);
  if (i < 0) i = ls.length - 1;
  if (ls[i]! > now + 1e-9 && dir < 0) i--;
  const j = i - dir;
  if (j < 0 || j >= ls.length) {
    sfx.nope();
    if (dir < 0) announce('This is the widest zoom. ⤢ shows everything.');
    return;
  }
  sfx.snap();
  setZoom(ls[j]!, anchor === undefined ? focusAnchor() : anchor);
}

/** The overview: everything on the screen at once (the score scrolls to its top). */
export function toggleOverview(): void {
  if (ui().overview) return exitOverview(focusAnchor());
  sfx.snap();
  view.anchor = { t: 0, dy: 0, y: 0, top: true };
  ui().set({ overview: true });
  hud('Everything · tap a place to zoom in there');
}

/** Back to the zoom from before the overview, keeping this point where it is. */
export function exitOverview(anchor: Anchor | null): void {
  if (!ui().overview) return;
  sfx.snap();
  view.anchor = anchor;
  ui().set({ overview: false });
  hud(levelText(isLine(), barLen(), zoomNow()));
}

/**
 * Rows, or the whole piece on one line that scrolls sideways (⌥L). What is in focus (the caret,
 * the selection, else what is at the top of the screen) stays where it was on the screen.
 */
export function setScoreView(v: 'rows' | 'line'): void {
  if (ui().scoreView === v) return;
  const a = focusAnchor();
  // the time keeps its place across the screen too (a row's x becomes the line's)
  if (a && view.geo && view.canvas && a.x === undefined) {
    const g = view.geo;
    a.x = view.canvas.getBoundingClientRect().left + rowX(g.rows[rowOf(g, a.t)]!, a.t);
  }
  sfx.snap();
  view.anchor = a;
  ui().set({ scoreView: v, overview: false });
  hud(v === 'line' ? 'One line' : 'Rows');
}

export const toggleScoreView = () => setScoreView(isLine() ? 'rows' : 'line');

/** A tap in the overview: zoom back in around that point. */
export function diveAt(clientX: number, clientY: number): void {
  stopScroll();
  exitOverview(anchorAtPoint(clientX, clientY));
}

/** While playing, the score keeps what plays in sight, or stays where it was put (⌥F). */
export function setFollow(on: boolean): void {
  const st = useUiStore.getState();
  if (st.follow === on) return;
  st.set({ follow: on });
  hud(on ? 'Follows the music' : 'Stays where it is');
}
export const toggleFollow = (): void => setFollow(!useUiStore.getState().follow);
