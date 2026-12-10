import { rowAtY, rowOf, rowT, rowTop, rowX } from './geometry';
import type { Geo } from './geometry';

/**
 * What the score currently shows, so zooming can keep a point of the music where it is on the
 * screen: before a zoom an anchor is taken (a time and its screen y); after the new layout the
 * score scrolls the page so that time is back at that y. Nothing jumps.
 */
export interface Anchor {
  /** Time in beats. */
  t: number;
  /** Distance from the top of its row (px) and where that point was on the screen (client y). */
  dy: number;
  y: number;
  /** Instead: put the top of the score near the top of the screen (entering the overview). */
  top?: boolean;
  /**
   * The one-line view: where that time was across the screen (client x). The line scrolls
   * sideways so it is there again. Absent = the time is brought into view (a third in).
   */
  x?: number;
}

export const view: {
  geo: Geo | null;
  canvas: HTMLCanvasElement | null;
  anchor: Anchor | null;
  /** Bars per row the overview is showing (set by the score while it is on). */
  overviewPer: number | null;
  /** The one-line view: the element that scrolls sideways (null in rows). */
  scroller: HTMLElement | null;
} = { geo: null, canvas: null, anchor: null, overviewPer: null, scroller: null };

/** The one-line view: the part of the screen the line is seen through (client px). */
export function lineWindow(): { left: number; right: number; width: number } | null {
  const sc = view.scroller;
  if (!sc || !view.geo?.line) return null;
  const b = sc.getBoundingClientRect();
  return { left: b.left, right: b.right, width: b.width };
}

/** An anchor at time t (its row's top + dy). With no dy: the middle of its tiles. */
export function anchorAtTime(t: number, dy = 50): Anchor | null {
  const { geo: g, canvas } = view;
  if (!g || !canvas) return null;
  const box = canvas.getBoundingClientRect();
  const r = rowOf(g, t);
  const top = box.top + rowTop(g, r);
  return { t, dy, y: top + dy, ...(g.line ? { x: box.left + rowX(g.rows[r]!, t) } : {}) };
}

/** An anchor at a point on the screen (a pinch centre, a tap). */
export function anchorAtPoint(clientX: number, clientY: number): Anchor | null {
  const { geo: g, canvas } = view;
  if (!g || !canvas) return null;
  const box = canvas.getBoundingClientRect();
  const y = clientY - box.top;
  const r = rowAtY(g, y);
  const row = g.rows[r]!;
  const t = Math.max(row.b0, Math.min(row.b0 + row.nb, rowT(row, clientX - box.left)));
  return { t, dy: y - rowTop(g, r), y: clientY, ...(g.line ? { x: clientX } : {}) };
}

/** The row at the top of what is visible (below the top edge of the screen). */
export function anchorAtTop(): Anchor | null {
  const { geo: g, canvas } = view;
  if (!g || !canvas) return null;
  const box = canvas.getBoundingClientRect();
  const win = lineWindow();
  if (win) {
    // one line: what is at its left edge stays there
    const row = g.rows[0]!;
    const x = win.left + 1;
    const t = Math.max(0, Math.min(row.b0 + row.nb, rowT(row, x - box.left)));
    const top = box.top + rowTop(g, 0);
    return { t, dy: 0, y: Math.max(top, 0), x: box.left + rowX(row, t) };
  }
  for (let r = 0; r < g.R; r++) {
    const top = box.top + rowTop(g, r);
    if (top >= 0) return { t: g.rows[r]!.b0, dy: 0, y: top };
  }
  return { t: g.rows[g.R - 1]!.b0, dy: 0, y: box.top + rowTop(g, g.R - 1) };
}

/** After a new layout: scroll so the anchor's time is back where it was. */
export function restoreAnchor(g: Geo, canvas: HTMLCanvasElement): void {
  const a = view.anchor;
  view.anchor = null;
  if (!a) return;
  const sc = g.line ? view.scroller : null;
  if (a.top) {
    if (sc) sc.scrollLeft = 0;
    const dy = canvas.getBoundingClientRect().top - 12;
    if (Math.abs(dy) >= 1) window.scrollBy({ top: dy, behavior: 'instant' });
    return;
  }
  const r = rowOf(g, a.t);
  const now = canvas.getBoundingClientRect().top + rowTop(g, r) + a.dy;
  const dy = now - a.y;
  if (Math.abs(dy) >= 1) window.scrollBy({ top: dy, behavior: 'instant' });
  if (!sc) return;
  // sideways: the time back where it was across the screen (or a third of the way in)
  const sb = sc.getBoundingClientRect();
  const want = a.x ?? sb.left + sb.width * LEAD;
  const x = canvas.getBoundingClientRect().left + rowX(g.rows[r]!, a.t);
  sc.scrollLeft += x - want;
}

/** The one-line view keeps what it follows (the playhead, a time brought into view) this far in. */
export const LEAD = 0.3;
