import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import * as E from '../engine';
import { FollowIcon } from '../components/Icons';
import { useDocStore, useUiStore } from '../state/store';
import { toggleFollow } from '../state/zoom';
import { inkFor, readPalette, tileColor } from './colors';
import type { Palette } from './colors';
import { L, rowT, rowX } from './geometry';
import type { Geo } from './geometry';
import { view } from './view';

/**
 * The one-line view's map: the whole piece in miniature under the line, with a window around
 * what is on the screen. It is the line's scrollbar: press anywhere to go there, drag the window
 * to look along the piece; ← → move a bar, Page Up / Down a screen, Home / End the ends.
 * The score tells it to redraw (`notifyLine`) after every frame it paints and every scroll.
 */
const listeners = new Set<() => void>();
export function notifyLine(): void {
  for (const f of listeners) f();
}

const H = 34;
const TILE_Y = 7;
const TILE_H = 11;
/** The peek: a close look at the music under the pointer, above the map. */
const PEEK_W = 196;
const PEEK_H = 40;

/** The time span the map shows: the piece, and the arrival after it. */
const spanOf = (g: Geo) => g.grid.NB + (g.ghost?.beats ?? 0);

/** The stretch of time on the screen now (beats). */
function windowOf(g: Geo, sc: HTMLElement): { a: number; b: number } {
  const row = g.rows[0]!;
  const T = spanOf(g);
  const a = E.clamp(rowT(row, sc.scrollLeft), 0, T);
  const b = E.clamp(rowT(row, sc.scrollLeft + sc.clientWidth), a, T);
  return { a, b };
}

export function LineMap({
  scroller,
  onHand,
}: {
  scroller: RefObject<HTMLDivElement | null>;
  /** The line was moved by hand (following what plays waits a moment). */
  onHand: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const frame = useRef(0);
  const grab = useRef<{ off: number; id: number } | null>(null);
  const peekRef = useRef<HTMLDivElement>(null);
  const peekCv = useRef<HTMLCanvasElement>(null);
  const peekText = useRef<HTMLSpanElement>(null);
  const follow = useUiStore((s) => s.follow);

  useEffect(() => {
    let palette: Palette | null = null;
    const draw = () => {
      frame.current = 0;
      const cv = ref.current;
      const g = view.geo;
      const sc = scroller.current;
      if (!cv || !g?.line || !sc) return;
      const w = cv.clientWidth;
      if (!w) return;
      const dpr = window.devicePixelRatio || 1;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(H * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(H * dpr);
      }
      const c = cv.getContext('2d');
      if (!c) return;
      palette ??= readPalette();
      const P = palette;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, w, H);
      const ui = useUiStore.getState();
      const doc = ui.preview ?? useDocStore.getState().doc;
      const T = spanOf(g);
      const mw = w - 2 * L.margin;
      const xm = (t: number) => L.margin + (t / T) * mw;
      const { times } = g.grid;
      const map = E.barMap(doc.meter);

      // the bed, with a line at every bar (the bars' numbers under it, as many as fit)
      c.fillStyle = P.soft;
      roundRect(c, L.margin, TILE_Y - 2, mw, TILE_H + 4, 5);
      c.fill();
      const barW = mw / Math.max(1, map.barStarts.length);
      const every = [1, 2, 4, 5, 8, 10, 16, 20, 25, 50, 100].find((n) => n * barW >= 26) ?? 200;
      c.font = `500 9px "IBM Plex Mono", ui-monospace, monospace`;
      c.textAlign = 'left';
      c.textBaseline = 'alphabetic';
      map.barStarts.forEach((b, i) => {
        const x = xm(b);
        if (i > 0 && barW >= 3) {
          c.fillStyle = P.line;
          c.fillRect(x - 0.5, TILE_Y - 2, 1, TILE_H + 4);
        }
        if (i % every === 0) {
          c.fillStyle = P.faint;
          c.fillText(String(i + 1), x + 2, H - 4);
        }
      });
      // the tiles, in their colours (silence and the open space stay empty)
      let k = 0;
      for (const it of doc.items) {
        const k1 = k + it.n;
        if (it.kind === 'sound') {
          const x0 = xm(times[k]!);
          const x1 = xm(times[k1]!);
          c.fillStyle = tileColor(it.n, doc.colors?.[it.id]);
          c.fillRect(x0 + (x1 - x0 > 3 ? 0.5 : 0), TILE_Y, Math.max(1, x1 - x0 - 1), TILE_H);
        }
        k = k1;
      }
      // the arrival on the 1 after the end
      if (g.ghost) {
        c.fillStyle = P.land;
        c.fillRect(xm(g.grid.NB) - 1, TILE_Y - 2, 2, TILE_H + 4);
      }
      // the selection or the caret, the loop and the playhead
      const span = ui.range ?? E.spanOf(doc, ui.selection);
      if (span && span.b > span.a) {
        c.fillStyle = P.sel;
        c.globalAlpha = 0.85;
        c.fillRect(
          xm(times[span.a]!),
          TILE_Y + TILE_H + 2,
          Math.max(2, xm(times[span.b]!) - xm(times[span.a]!)),
          2,
        );
        c.globalAlpha = 1;
      } else if (ui.caret !== null) {
        c.fillStyle = P.sel;
        c.fillRect(xm(times[E.clamp(ui.caret, 0, g.grid.TS)]!) - 1, TILE_Y - 3, 2, TILE_H + 6);
      }
      if (ui.playhead !== null) {
        c.fillStyle = P.land;
        c.fillRect(xm(Math.min(ui.playhead, T)) - 1, 1, 2, H - 12);
      }
      // the window: what is on the screen
      const win = windowOf(g, sc);
      if (win.b - win.a < T - 1e-6) {
        const a = xm(win.a);
        const b = Math.max(a + 6, xm(win.b));
        c.fillStyle = P.fg;
        c.globalAlpha = 0.07;
        roundRect(c, a, 1, b - a, H - 12, 6);
        c.fill();
        c.globalAlpha = 0.55;
        c.strokeStyle = P.fg;
        c.lineWidth = 1.5;
        roundRect(c, a + 0.75, 1.75, b - a - 1.5, H - 13.5, 5);
        c.stroke();
        c.globalAlpha = 1;
      }
      // for assistive technology: the bars in view
      const barAt = (t: number) =>
        (map.barOf[Math.floor(E.clamp(t, 0, g.grid.NB - 1e-6))] ?? 0) + 1;
      const first = barAt(win.a);
      const last = barAt(Math.max(win.a, win.b - 1e-6));
      cv.setAttribute('aria-valuemax', String(map.barStarts.length));
      cv.setAttribute('aria-valuenow', String(first));
      cv.setAttribute(
        'aria-valuetext',
        first === last
          ? `Bar ${first} of ${map.barStarts.length}`
          : `Bars ${first} to ${last} of ${map.barStarts.length}`,
      );
    };
    const request = () => {
      if (!frame.current) frame.current = requestAnimationFrame(draw);
    };
    listeners.add(request);
    const ro = new ResizeObserver(request);
    if (ref.current) ro.observe(ref.current);
    const retheme = () => {
      palette = null;
      request();
    };
    const mo = new MutationObserver(retheme);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', retheme);
    request();
    return () => {
      listeners.delete(request);
      ro.disconnect();
      mo.disconnect();
      mq.removeEventListener('change', retheme);
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, [scroller]);

  /** The time under a point of the map. */
  const timeAt = (clientX: number): number | null => {
    const cv = ref.current;
    const g = view.geo;
    if (!cv || !g?.line) return null;
    const box = cv.getBoundingClientRect();
    const mw = box.width - 2 * L.margin;
    return E.clamp(((clientX - box.left - L.margin) / mw) * spanOf(g), 0, spanOf(g));
  };
  /** Scroll the line so that time t is at its left edge. */
  const scrollTo = (t: number) => {
    const g = view.geo;
    const sc = scroller.current;
    if (!g?.line || !sc) return;
    onHand();
    sc.scrollLeft = rowX(g.rows[0]!, t);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const g = view.geo;
    const sc = scroller.current;
    const t = timeAt(e.clientX);
    if (!g?.line || !sc || t === null || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const win = windowOf(g, sc);
    // inside the window: it is taken where it was held; elsewhere it comes there, centred
    const off = t >= win.a && t <= win.b ? t - win.a : (win.b - win.a) / 2;
    grab.current = { off, id: e.pointerId };
    scrollTo(t - off);
    peek(e.clientX, t);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const t = timeAt(e.clientX);
    if (t === null) return;
    const gr = grab.current;
    // a mouse that only hovers peeks too; a finger peeks while it drags
    if (gr && gr.id === e.pointerId) scrollTo(t - gr.off);
    else if (gr || e.pointerType !== 'mouse' || e.buttons) return;
    peek(e.clientX, t);
  };
  const letGo = (e: React.PointerEvent<HTMLCanvasElement>) => {
    grab.current = null;
    if (e.pointerType !== 'mouse' || e.type === 'pointercancel') hidePeek();
  };
  const hidePeek = () => peekRef.current?.classList.remove('on');

  /** Show the music around time t above the map, at the pointer. */
  const peek = (clientX: number, t: number) => {
    const box = peekRef.current;
    const cv = peekCv.current;
    const label = peekText.current;
    const g = view.geo;
    const mapCv = ref.current;
    if (!box || !cv || !label || !g?.line || !mapCv) return;
    const doc = useUiStore.getState().preview ?? useDocStore.getState().doc;
    const map = E.barMap(doc.meter);
    const { times, NB, TS } = g.grid;
    // two bars' worth around the pointer (at least four beats, at most the piece)
    const bar0 = map.barOf[Math.floor(E.clamp(t, 0, NB - 1e-6))] ?? 0;
    const barLen = (map.barStarts[bar0 + 1] ?? NB) - (map.barStarts[bar0] ?? 0);
    const span = Math.min(NB, Math.max(4, barLen * 2));
    const a = E.clamp(t - span / 2, 0, Math.max(0, NB - span));
    const b = a + span;
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== PEEK_W * dpr) {
      cv.width = PEEK_W * dpr;
      cv.height = PEEK_H * dpr;
    }
    const c = cv.getContext('2d');
    if (!c) return;
    const P = readPalette();
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, PEEK_W, PEEK_H);
    const pad = 6;
    const xs = (u: number) => pad + ((u - a) / span) * (PEEK_W - 2 * pad);
    const ty = 6;
    const th = 22;
    // beat ticks, bars in red
    for (let beat = Math.ceil(a); beat <= Math.floor(b); beat++) {
      const isBar = map.barStarts.includes(beat) || beat === NB;
      c.fillStyle = isBar ? P.land : P.line;
      c.fillRect(xs(beat) - 0.5, isBar ? 2 : ty + th + 1, 1, isBar ? PEEK_H - 4 : 5);
    }
    // the tiles, with their sizes where they fit
    c.font = `600 11px "IBM Plex Mono", ui-monospace, monospace`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    let k = 0;
    for (const it of doc.items) {
      const k1 = k + it.n;
      const t0 = times[k]!;
      const t1 = times[Math.min(k1, TS)]!;
      if (it.kind === 'sound' && t1 > a && t0 < b) {
        const x0 = Math.max(pad - 2, xs(t0));
        const x1 = Math.min(PEEK_W - pad + 2, xs(t1));
        const col = tileColor(it.n, doc.colors?.[it.id]);
        c.fillStyle = col;
        roundRect(c, x0 + 0.5, ty, Math.max(1, x1 - x0 - 1), th, 4);
        c.fill();
        if (x1 - x0 >= 12) {
          c.fillStyle = inkFor(col);
          c.fillText(String(it.n), (x0 + x1) / 2, ty + th / 2 + 0.5);
        }
      }
      k = k1;
    }
    // where the pointer is
    c.fillStyle = P.fg;
    c.globalAlpha = 0.5;
    c.fillRect(xs(t) - 0.75, 1, 1.5, PEEK_H - 2);
    c.globalAlpha = 1;
    const beatIn = (map.beatInBar[Math.floor(E.clamp(t, 0, NB - 1e-6))] ?? 0) + 1;
    label.textContent = t >= NB - 1e-6 ? 'The end' : `Bar ${bar0 + 1} · beat ${beatIn}`;
    // above the map, at the pointer, kept inside the map's width
    const mb = mapCv.getBoundingClientRect();
    const left = E.clamp(
      clientX - mb.left - PEEK_W / 2 - 6,
      0,
      Math.max(0, mb.width - PEEK_W - 12),
    );
    box.style.transform = `translateX(${left}px)`;
    box.classList.add('on');
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    const g = view.geo;
    const sc = scroller.current;
    if (!g?.line || !sc) return;
    const map = E.barMap(useDocStore.getState().doc.meter);
    const bar = map.barStarts;
    const { a } = windowOf(g, sc);
    let to: number | null = null;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      // to the bar line before / after what is at the left edge
      if (e.key === 'ArrowRight') to = bar.find((b) => b > a + 1e-6) ?? g.grid.NB;
      else to = [...bar].reverse().find((b) => b < a - 1e-6) ?? 0;
    } else if (e.key === 'PageUp' || e.key === 'PageDown') {
      onHand();
      sc.scrollLeft += (e.key === 'PageDown' ? 1 : -1) * sc.clientWidth * 0.85;
    } else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = spanOf(g);
    else return;
    e.preventDefault();
    e.stopPropagation(); // not the score's caret keys
    if (to !== null) scrollTo(to);
  };

  return (
    <div className="line-map-row">
      <div className="line-map-box">
        <canvas
          ref={ref}
          className="line-map"
          data-testid="line-map"
          role="slider"
          tabIndex={0}
          aria-label="Where the line is"
          aria-orientation="horizontal"
          aria-valuemin={1}
          title="The whole piece: press or drag to look along the line (← → a bar, Page Up / Down a screen)"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={letGo}
          onPointerCancel={letGo}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse' && !grab.current) hidePeek();
          }}
          onKeyDown={onKeyDown}
          onBlur={hidePeek}
        />
        <div className="line-peek" ref={peekRef} aria-hidden="true">
          <span ref={peekText} />
          <canvas ref={peekCv} width={PEEK_W} height={PEEK_H} />
        </div>
      </div>
      <button
        type="button"
        className="line-follow"
        data-testid="follow"
        aria-pressed={follow}
        title={
          follow
            ? 'While playing, the line follows the music (⌥F: stay put)'
            : 'While playing, the line stays where you put it (⌥F: follow)'
        }
        onClick={toggleFollow}
      >
        <FollowIcon />
        <span className="sr-only">Follow the music</span>
      </button>
    </div>
  );
}

function roundRect(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  c.beginPath();
  if (c.roundRect) c.roundRect(x, y, Math.max(0, w), h, Math.min(r, w / 2, h / 2));
  else c.rect(x, y, Math.max(0, w), h);
}
