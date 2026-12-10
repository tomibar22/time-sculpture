import { useCallback, useEffect, useRef } from 'react';
import * as E from '../engine';
import type { Doc, ItemId, OpResult } from '../engine';
import { startPlayback, stopPlayback } from '../audio/player';
import { ui as sfx } from '../audio/voices';
import { announce, reportPlace, run, select, splitSelection, toast } from '../state/actions';
import {
  setCaret,
  setRange,
  closeSubdivision,
  pickBeats,
  escape,
  selectedRegion,
} from '../state/editing';
import { outlineMarks } from '../state/outline';
import { flipNote } from '../state/notation';
import { noteAt } from './staff';
import { diveAt, zoomStep } from '../state/zoom';
import { lineBeatWidth, OVERVIEW_LEVELS, zoomLevels } from './rows';
import { anchorAtPoint, LEAD, restoreAnchor, view } from './view';
import { LineMap, notifyLine } from './LineMap';
import { openMenuAt } from './menu';
import { useDocStore, useUiStore } from '../state/store';
import type { BuildDir } from '../state/store';
import { buildReveal } from '../state/stage';
import { readPalette } from './colors';
import type { Palette } from './colors';
import { pitchAtStep } from '../state/melody';
import { drawLineMargin } from './melody';
import { SP } from './spacing';
import { drawScore } from './draw';
import {
  rowHeight,
  blockTop,
  geometry,
  hit,
  edgeSlot,
  hitBoundary,
  hitHandle,
  itemAt,
  L,
  rowOf,
  MEL_MID,
  laneBottom,
  melY,
  rowT,
  rowTop,
  rowX,
  slotAt,
  totalAt,
  xOf,
} from './geometry';
import type { Geo } from './geometry';

const LONG_PRESS_MS = 450;
/** After the line was scrolled by hand, following what plays waits this long. */
const HAND_MS = 2500;
/** How long a group's entrance lasts in a stage build. */
const POP_MS = 650;
const reveal = (doc: Doc, step: number, dir: BuildDir) => {
  const r = buildReveal(doc, dir, step);
  return { a: r.a, b: r.b };
};
/** How long the light takes to pass over a piece that was just completed. */
const SWEEP_MS = 900;
const DOUBLE_TAP_MS = 330;
const DRAG_THRESHOLD = 8;

type Gesture =
  | { kind: 'lane'; beats: Set<number> }
  | {
      kind: 'press';
      id: ItemId;
      x0: number;
      y0: number;
      mods: { shift: boolean; toggle: boolean };
      long: boolean;
      timer: number;
      touch: boolean;
      /** The group was already selected when the finger came down: its drag moves the selection. */
      wasSelected: boolean;
    }
  | {
      kind: 'slide';
      base: Doc;
      ids: ItemId[];
      s0: number;
      offT: number;
      delta: number;
      result: OpResult | null;
    }
  | { kind: 'place'; base: Doc; ids: ItemId[]; result: OpResult | null }
  | { kind: 'empty'; slot: number | null }
  /** Press and drag to select a pulse range, like selecting text (a tap places the caret). */
  | {
      kind: 'sweep';
      anchor: number;
      x0: number;
      y0: number;
      moved: boolean;
      tap: () => void;
      touch: boolean;
    }
  /** Selecting several: a finger dragged over groups adds them to the selection. */
  | { kind: 'paint'; base: ItemId[]; anchor: number };

const ui = () => useUiStore.getState();
const setUi = (p: Parameters<ReturnType<typeof useUiStore.getState>['set']>[0]) => ui().set(p);
const activeDoc = () => ui().preview ?? useDocStore.getState().doc;

/**
 * The overview's bars per row: the closest zoom (never closer than the current one) at which the
 * whole piece fits between the top of the screen and the dock.
 */
function overviewPer(width: number, doc: Doc, perRow: number, fit: boolean): number {
  // on the stage only its title line takes room (its controls fade while playing)
  const below = ui().stage
    ? (document.querySelector<HTMLElement>('.stage-head')?.offsetHeight ?? 0)
    : (document.querySelector<HTMLElement>('.dock')?.offsetHeight ?? 0);
  const room = window.innerHeight - below - 24;
  const ls = zoomLevels(doc.meter.beatsPerCycle, doc.meter.cycles, OVERVIEW_LEVELS).filter(
    (z) => z >= perRow - 1e-9,
  );
  for (const z of ls) if (geometry(width, doc, z, fit).h <= room) return z;
  return ls[ls.length - 1] ?? perRow;
}

/** Bars about to be removed, as a stretch of beats for drawing. */
function doomedSpan(doc: Doc, d: { a: number; b: number } | null) {
  if (!d) return null;
  const map = E.barMap(doc.meter);
  return { t0: map.barStarts[d.a] ?? 0, t1: map.barStarts[d.b + 1] ?? map.NB };
}

/** A pulse range as a stretch of beats, for drawing. */
function pulseSpan(doc: Doc, r: { a: number; b: number }) {
  const times = E.buildGrid(doc.meter).times;
  return { t0: times[r.a] ?? 0, t1: times[r.b] ?? times[times.length - 1]! };
}

/** The beats picked in the band, as a set for drawing. */
function pickedBeats(sel: { a: number; b: number } | null): ReadonlySet<number> | null {
  if (!sel) return null;
  const out = new Set<number>();
  for (let b = sel.a; b <= sel.b; b++) out.add(b);
  return out;
}

export function Score() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /**
   * The canvas that is painted: only the stretch of the score on screen (and a margin), laid
   * over the full-height score canvas, which takes the pointer and gives every coordinate but
   * holds no pixels. A canvas as tall as a long piece is more than a browser will paint (iPhone
   * Safari stops at about 16.7 million pixels), so a piece may have any number of bars.
   */
  const paintRef = useRef<HTMLCanvasElement>(null);
  /** The stretch of the score (CSS px from its top and left) the paint canvas holds now. */
  const painted = useRef({ y0: 0, y1: 0, x0: 0, x1: 0 });
  /** The one-line view: the element that scrolls sideways, and the fades at its edges. */
  const scrollRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const whereRef = useRef<HTMLDivElement>(null);
  /** The one-line view's margin: the clef and key at its left edge once the start is gone. */
  const marginRef = useRef<HTMLCanvasElement>(null);
  const line = useUiStore((st) => st.scoreView === 'line');
  /** The line was scrolled by hand (a swipe, the wheel, the map): following waits until then. */
  const handUntil = useRef(0);
  /** Practice: the tiles are silent this time round, and look it. */
  const hushed = useUiStore((st) => st.hushed);
  const gesture = useRef<Gesture | null>(null);
  const palette = useRef<Palette | null>(null);
  const geo = useRef<Geo | null>(null);
  const width = useRef(0);
  const frame = useRef(0);
  const lastTap = useRef<{ id: ItemId | null; t: number }>({ id: null, t: 0 });
  const lastRuler = useRef({ bar: -1, t: 0 });
  /** Fingers on the score, and a pinch in progress (its last distance). */
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number } | null>(null);
  /** Safari's own pinch events (iOS, macOS trackpads) take over from the pointer pinch. */
  const gestureEvents = useRef(false);
  /** A finger lifted: false while a pinch is still winding down (no tap or drag then). */
  const twoFingers = useRef(false);
  /** A drag that owns the touch: the page does not scroll under it. */
  const locked = useRef(false);
  const lastPt = useRef<{ x: number; y: number } | null>(null);
  /** The context menu was opened by the finger that is still down (see `held` in dragTo / end). */
  const held = useRef(false);
  const holdAt = useRef({ x: 0, y: 0 });
  const holdTimer = useRef<number | undefined>(undefined);
  /** When the finger that may be held came down (a late timer still counts as a hold). */
  const holdSince = useRef(0);
  const pointerType = useRef('mouse');
  const scrollRaf = useRef(0);
  /** The last pointer was a finger: lines show their handles only next to a selected group. */
  const byTouch = useRef(
    typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches,
  );
  const lift = (id: number) => {
    pointers.current.delete(id);
    if (!twoFingers.current) return true;
    if (!pointers.current.size) {
      twoFingers.current = false;
      pinch.current = null;
    }
    return false;
  };

  const draw = useCallback(() => {
    frame.current = 0;
    const cv = canvasRef.current;
    if (!cv || !width.current) return;
    const s = ui();
    const doc = activeDoc();
    // the overview fits everything above the dock; otherwise the zoom (bars per row)
    const line = s.scoreView === 'line';
    const per =
      s.overview && !line ? overviewPer(width.current, doc, s.perRow, s.fitRows) : s.perRow;
    view.overviewPer = s.overview && !line ? per : null;
    // one line: the zoom is bars across the screen; the overview fits the whole piece across it
    const lineBw = !line
      ? null
      : s.overview
        ? Math.max(
            0.5,
            (width.current - 2 * L.margin) / (E.buildGrid(doc.meter).NB + E.arrivalBeats(doc) || 1),
          )
        : lineBeatWidth(width.current, L.margin, doc.meter.beatsPerCycle, s.lineZoom);
    const outline = s.outline && !s.stage ? outlineMarks(doc, selectedRegion()) : null;
    const g = geometry(
      width.current,
      doc,
      per,
      s.fitRows,
      outline ?? [],
      s.overview ? 'off' : s.notes,
      s.overview ? 'off' : s.melody,
      s.notesReal,
      lineBw,
    );
    geo.current = g;
    view.geo = g;
    view.canvas = cv;
    const sc = scrollRef.current;
    view.scroller = line ? sc : null;
    const pc = paintRef.current;
    if (!pc) return;
    const dpr = window.devicePixelRatio || 1;
    if (cv.style.height !== `${g.h}px`) cv.style.height = `${g.h}px`;
    const cssW = line ? `${g.w}px` : '';
    if (cv.style.width !== cssW) cv.style.width = cssW;
    // after a zoom: keep the point that was in focus where it was on the screen
    restoreAnchor(g, cv);
    // paint what is on screen, and as much again above and below it (one line: and as much
    // again left and right of it)
    const box = cv.getBoundingClientRect();
    const vh = window.innerHeight;
    const y0 = Math.max(0, Math.floor(-box.top - vh));
    const y1 = Math.max(y0 + 1, Math.min(g.h, Math.ceil(vh - box.top + vh)));
    const vw = sc?.clientWidth ?? g.w;
    const sl = line && sc ? sc.scrollLeft : 0;
    const x0 = line ? Math.max(0, Math.floor(sl - vw)) : 0;
    const x1 = line ? Math.max(x0 + 1, Math.min(g.w, Math.ceil(sl + 2 * vw))) : g.w;
    painted.current = { y0, y1, x0, x1 };
    const W = Math.round((x1 - x0) * dpr);
    const H = Math.round((y1 - y0) * dpr);
    if (pc.width !== W || pc.height !== H) {
      pc.width = W;
      pc.height = H;
    }
    pc.style.width = `${x1 - x0}px`;
    pc.style.height = `${y1 - y0}px`;
    pc.style.left = `${cv.offsetLeft + x0}px`;
    pc.style.top = `${cv.offsetTop + y0}px`;
    const c = pc.getContext('2d');
    if (!c) return;
    c.setTransform(dpr, 0, 0, dpr, -x0 * dpr, -y0 * dpr);
    palette.current ??= readPalette();
    const now = performance.now();
    const flashAlpha = s.flash.until > now ? (s.flash.until - now) / 1600 : 0;
    const popAlpha = s.buildPop ? Math.max(0, 1 - (now - s.buildPop.at) / POP_MS) : 0;
    const gs = gesture.current;
    const stage = s.stage;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const sweepT = s.completedAt && !still && !stage ? (now - s.completedAt) / SWEEP_MS : 2;
    const sweep = sweepT >= 0 && sweepT < 1 ? sweepT : null;
    drawScore(
      c,
      g,
      {
        doc,
        outline,
        view: painted.current,
        stage,
        selection: new Set(stage ? [] : s.selection),
        lifted: new Set(s.lifted),
        picked: gs?.kind === 'lane' ? gs.beats : stage ? null : pickedBeats(s.beatSel),
        activeBoundary: null,
        hoverBoundary: null,
        showHandles: false,
        armed: byTouch.current ? new Set(s.selection) : null,
        playStart: stage ? null : s.playStart,
        mainTempo: s.tempo,
        onFont: () => request(),
        melodyCursor:
          s.melodyInput && !stage
            ? { k: s.range ? s.range.a : (s.caret ?? 0), pitch: s.melodyPitch }
            : null,
        cursor: stage ? null : s.caret,
        range: stage ? null : s.range,
        doomed: stage ? null : doomedSpan(doc, s.doomed),
        swapA: stage || !s.swapA ? null : pulseSpan(doc, s.swapA),
        playhead: s.playhead,
        loop: stage ? null : s.loop,
        sweep,
        invite: stage
          ? null
          : matchMedia('(pointer: coarse)').matches || s.keypad
            ? 'Tap a number to begin'
            : 'Type a number to begin',
        flash: { ids: new Set(s.flash.ids), alpha: flashAlpha },
        // no focus frames (user request): the group the keyboard is on is not ringed
        focusedId: null,
        grips: null,
        activeGrip: null,
        reveal:
          stage && s.build && !s.playing ? reveal(doc, s.build.step, s.stagePrefs.buildDir) : null,
        pop: stage && s.build && popAlpha > 0 ? { id: s.buildPop!.id, alpha: popAlpha } : null,
        clicks:
          !stage && s.clickPat.on
            ? {
                pat: s.clickPat,
                // not playing: the cycle starts in the bar where Play would start
                phase:
                  s.clickPhase ??
                  -(E.barMap(doc.meter).barOf[Math.floor((s.playStart ?? 0) + 1e-6)] ?? 0),
                beats: s.click || s.hushed,
                ticks: s.ticks,
              }
            : null,
        staffGuides: s.staffGuides,
      },
      palette.current,
    );
    if (flashAlpha > 0 || popAlpha > 0 || sweep !== null) request();
    if (line) {
      edges();
      margin();
    }
    notifyLine();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const request = useCallback(() => {
    if (!frame.current) frame.current = requestAnimationFrame(draw);
  }, [draw]);

  /*
   * A mouse drag ends however the button is let go: also off the score (a release the canvas
   * never hears of) and when the window loses the focus mid-drag (released outside it).
   */
  const endRef = useRef<(cancelled: boolean) => void>(() => {});
  useEffect(() => {
    const up = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || !gesture.current) return;
      pointers.current.delete(e.pointerId);
      endRef.current(false);
    };
    const blur = () => {
      if (gesture.current && pointerType.current !== 'touch') endRef.current(false);
    };
    // like a word processor: a click anywhere off the score that is not a control lets go of
    // the selected range or tiles (a mouse on press; a finger on its tap, so a scroll does not)
    const away = (target: EventTarget | null) => {
      const el = target instanceof Element ? target : null;
      if (!el || el.closest(KEEPS_SELECTION)) return;
      const st = ui();
      if (st.stage || (!st.range && !st.selection.length) || gesture.current) return;
      escape();
    };
    let lastDown = 'mouse';
    const press = (e: PointerEvent) => {
      lastDown = e.pointerType;
      if (e.pointerType !== 'touch' && e.button === 0) away(e.target);
    };
    const click = (e: MouseEvent) => {
      if (lastDown === 'touch') away(e.target);
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('blur', blur);
    document.addEventListener('pointerdown', press);
    document.addEventListener('click', click);
    return () => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('blur', blur);
      document.removeEventListener('pointerdown', press);
      document.removeEventListener('click', click);
    };
  }, []);

  /* redraw on any store change, resize, theme change, fonts */
  useEffect(() => {
    const unsubs = [useDocStore.subscribe(request), useUiStore.subscribe(request)];
    const cv = canvasRef.current!;
    const ro = new ResizeObserver((entries) => {
      width.current = entries[0]!.contentRect.width;
      request();
    });
    ro.observe(cv.parentElement!);
    const retheme = () => {
      palette.current = null;
      request();
    };
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', retheme);
    const mo = new MutationObserver(retheme);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    void document.fonts?.ready.then(request);
    // scrolling: paint again when the screen nears the edge of what is painted
    const onScroll = () => {
      const box = cv.getBoundingClientRect();
      const { y0, y1 } = painted.current;
      const g = geo.current;
      const top = Math.max(0, -box.top);
      const bottom = Math.min(g?.h ?? 0, window.innerHeight - box.top);
      const vh = window.innerHeight / 2;
      if ((top < y0 + vh && y0 > 0) || (bottom > y1 - vh && y1 < (g?.h ?? 0))) request();
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', request);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', request);
      unsubs.forEach((u) => u());
      ro.disconnect();
      mq.removeEventListener('change', retheme);
      mo.disconnect();
      cancelAnimationFrame(frame.current);
      frame.current = 0; // else no frame is ever asked for again (a remount)
    };
  }, [request]);

  /* pinch on a trackpad (⌘/Ctrl + wheel) and Safari's pinch events; resizes refit the overview */
  useEffect(() => {
    const cv = canvasRef.current!;
    let acc = 0;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault(); // not the browser's page zoom
      acc += e.deltaY;
      if (Math.abs(acc) < 40) return;
      zoomStep(acc < 0 ? 1 : -1, anchorAtPoint(e.clientX, e.clientY));
      acc = 0;
    };
    let scale = 1;
    type GestureEvt = Event & { scale: number; clientX: number; clientY: number };
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      gestureEvents.current = true;
      twoFingers.current = true;
      pinch.current = null;
      scale = 1;
      end(true);
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const ge = e as GestureEvt;
      const ratio = ge.scale / scale;
      if (ratio > 1.25 || ratio < 0.8) {
        zoomStep(ratio > 1 ? 1 : -1, anchorAtPoint(ge.clientX, ge.clientY));
        scale = ge.scale;
      }
    };
    const onGestureEnd = (e: Event) => {
      e.preventDefault();
      pinch.current = null;
    };
    // a drag that is ours (a selection, a move, a trim) must not scroll the page under the finger
    const onTouchMove = (e: TouchEvent) => {
      if (locked.current && e.cancelable) e.preventDefault();
    };
    cv.addEventListener('touchmove', onTouchMove, { passive: false });
    cv.addEventListener('wheel', onWheel, { passive: false });
    cv.addEventListener('gesturestart', onGestureStart);
    cv.addEventListener('gesturechange', onGestureChange);
    cv.addEventListener('gestureend', onGestureEnd);
    window.addEventListener('resize', request);
    return () => {
      cv.removeEventListener('touchmove', onTouchMove);
      cv.removeEventListener('wheel', onWheel);
      cv.removeEventListener('gesturestart', onGestureStart);
      cv.removeEventListener('gesturechange', onGestureChange);
      cv.removeEventListener('gestureend', onGestureEnd);
      window.removeEventListener('resize', request);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* keep the caret, range or selection in view above the dock (on phones the dock is tall) */
  useEffect(() => {
    let raf = 0;
    const keepInView = () => {
      const g = geo.current;
      const cv = canvasRef.current;
      if (!g || !cv || gesture.current) return;
      const s = ui();
      const span =
        s.range ??
        (s.caret !== null
          ? { a: s.caret, b: s.caret }
          : E.spanOf(useDocStore.getState().doc, s.selection));
      if (!span) return;
      const t = (k: number) => g.grid.times[E.clamp(k, 0, g.grid.TS)]!;
      const r0 = rowOf(g, t(span.a));
      const r1 = Math.max(r0, rowOf(g, t(Math.max(span.a, span.b - 1))));
      const box = cv.getBoundingClientRect();
      // writing the melody: its staff is what must be seen (on a phone, before the tiles)
      const sung = s.melodyInput && g.mel[r1]! > 0;
      const top = box.top + (sung && r0 === r1 ? melY(g, r0) - 3 * SP : melY(g, r0)) - 8;
      // one line: the map under it too (it is the line's scrollbar), when there is room
      const map = g.line ? document.querySelector('.line-map-row')?.getBoundingClientRect() : null;
      const bottom = sung
        ? box.top + melY(g, r1) + g.mel[r1]! + 4
        : map
          ? map.bottom + 4
          : box.top + rowTop(g, r1) + L.numH + L.gap1 + L.tileH + 8; // the tiles
      const dock = document.querySelector<HTMLElement>('.dock');
      const limit = window.innerHeight - (dock?.offsetHeight ?? 0) - 8;
      let dy = bottom > limit ? bottom - limit : 0;
      if (top - dy < 8) dy = top - 8; // when it cannot all fit, its first row wins
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (Math.abs(dy) >= 2) window.scrollBy({ top: dy, behavior: still ? 'auto' : 'smooth' });
      // one line: sideways too, with a little room around it (its start wins when it is wider)
      const sc = scrollRef.current;
      if (!g.line || !sc) return;
      const row = g.rows[0]!;
      const sb = sc.getBoundingClientRect();
      const xa = box.left + rowX(row, t(span.a));
      const xb = box.left + rowX(row, t(span.b));
      const pad = Math.min(56, sb.width * 0.15);
      let dx = xb > sb.right - pad ? xb - (sb.right - pad) : 0;
      if (xa - dx < sb.left + pad) dx = xa - (sb.left + pad);
      if (Math.abs(dx) >= 2) sc.scrollBy({ left: dx, behavior: still ? 'auto' : 'smooth' });
    };
    const soon = () => {
      cancelAnimationFrame(raf);
      // after React has re-rendered the dock and the score has been laid out
      raf = requestAnimationFrame(() => (raf = requestAnimationFrame(keepInView)));
    };
    const unsub = useUiStore.subscribe((s, p) => {
      if (
        s.caret === p.caret &&
        s.range === p.range &&
        s.selection === p.selection &&
        s.melodyInput === p.melodyInput
      )
        return;
      soon();
    });
    // the dock grows (a panel opens, the bar changes): keep what you work on above it
    const dock = document.querySelector('.dock');
    let lastH = -1;
    const ro = new ResizeObserver(() => {
      if (ui().overview) request(); // the overview fits above the dock
      const h = (dock as HTMLElement | null)?.offsetHeight ?? 0;
      if (h > lastH && lastH >= 0) soon();
      lastH = h;
    });
    if (dock) ro.observe(dock);
    return () => {
      unsub();
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [request]);

  /*
   * Stage: follow the playhead. When it moves to another row, scroll so that row sits near the
   * top, with the row before it still in view when there is room, like turning a page early.
   */
  useEffect(() => {
    let lastRow = -1;
    const follow = (s: ReturnType<typeof ui>) => {
      const g = geo.current;
      const cv = canvasRef.current;
      // what to keep in view: the playhead, or in a build the group that appears next to the rest
      let focus = s.playhead;
      if (focus === null && s.stage && s.build) {
        const rv = buildReveal(useDocStore.getState().doc, s.stagePrefs.buildDir, s.build.step);
        focus = s.stagePrefs.buildDir === 'start' ? Math.max(0, rv.b - 1e-6) : rv.a;
      }
      if (!s.stage || focus === null || !g || !cv) return void (lastRow = -1);
      const r = rowOf(g, Math.min(focus, g.grid.NB - 1e-6));
      if (r === lastRow) return;
      lastRow = r;
      const head = document.querySelector<HTMLElement>('.stage-head')?.offsetHeight ?? 0;
      const room = window.innerHeight - head;
      const context = room >= 3 * rowHeight(g, r) && r > 0 ? 1 : 0;
      const pageTop = cv.getBoundingClientRect().top + window.scrollY;
      // the top row in view sits under the title line (at the top: the title is shown)
      const top = r - context <= 0 ? 0 : pageTop + blockTop(g, r - context) - head - 8;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const y = E.clamp(top, 0, Math.max(0, max));
      if (Math.abs(y - window.scrollY) < 2) return;
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: y, behavior: still ? 'auto' : 'smooth' });
    };
    // The editor follows too, more quietly: only when the playhead reaches a row that is out of
    // sight (above the screen or under the dock), and never while a finger is at work.
    let editRow = -1;
    const followEdit = (s: ReturnType<typeof ui>) => {
      const g = geo.current;
      const cv = canvasRef.current;
      if (s.stage || !s.follow || s.playhead === null || !g || !cv) return void (editRow = -1);
      const r = rowOf(g, Math.min(s.playhead, g.grid.NB - 1e-6));
      if (r === editRow || gesture.current) return;
      editRow = r;
      const top = cv.getBoundingClientRect().top + blockTop(g, r);
      const height = rowHeight(g, r) - L.gapR;
      const dock = document.querySelector<HTMLElement>('.dock')?.offsetHeight ?? 0;
      const limit = window.innerHeight - dock;
      if (top >= 4 && top + height <= limit - 4) return;
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollBy({
        top: top - Math.max(12, (limit - height) * 0.2),
        behavior: still ? 'auto' : 'smooth',
      });
    };
    return useUiStore.subscribe((s, p) => {
      if (s.playhead !== p.playhead) followEdit(s);
      if (
        s.playhead !== p.playhead ||
        s.stage !== p.stage ||
        s.build !== p.build ||
        s.stagePrefs !== p.stagePrefs
      )
        follow(s);
    });
  }, []);

  /* ---------------------------------------------------------------- the one-line view */
  /** Fades at the line's edges say there is more to the left or right. */
  const edges = () => {
    const sc = scrollRef.current;
    const el = viewRef.current;
    if (!sc || !el) return;
    const left = sc.scrollLeft > 2;
    const right = sc.scrollLeft + sc.clientWidth < sc.scrollWidth - 2;
    el.classList.toggle('more-left', left);
    el.classList.toggle('more-right', right);
  };
  /** The clef and the key in force at the line's left edge, once its start has scrolled away. */
  const margin = () => {
    const mc = marginRef.current;
    const g = geo.current;
    const sc = scrollRef.current;
    const cv = canvasRef.current;
    if (!mc || !g?.line || !sc || !cv) return;
    const dpr = window.devicePixelRatio || 1;
    const W = 120;
    const H = Math.ceil(g.h);
    if (mc.width !== W * dpr || mc.height !== H * dpr) {
      mc.width = W * dpr;
      mc.height = H * dpr;
      mc.style.width = `${W}px`;
      mc.style.height = `${H}px`;
    }
    const c = mc.getContext('2d');
    if (!c) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    let used = 0;
    if (sc.scrollLeft > L.margin && !ui().overview) {
      palette.current ??= readPalette();
      const t = E.clamp(rowT(g.rows[0]!, sc.scrollLeft + L.margin), 0, g.grid.NB - 1e-6);
      used = drawLineMargin(c, g, activeDoc(), t, cv.offsetTop, palette.current, () => request());
    }
    // the clef stands where the left fade would be
    viewRef.current?.classList.toggle('margin-on', used > 0);
  };
  /** While the line is scrolled by hand, a quiet label says which bars are in view. */
  const whereTimer = useRef(0);
  const showWhere = () => {
    const el = whereRef.current;
    const g = geo.current;
    const sc = scrollRef.current;
    if (!el || !g?.line || !sc) return;
    const row = g.rows[0]!;
    const doc = activeDoc();
    const map = E.barMap(doc.meter);
    const NB = g.grid.NB;
    const barAt = (x: number) => {
      const t = E.clamp(rowT(row, x), 0, NB - 1e-6);
      return (map.barOf[Math.floor(t + 1e-9)] ?? 0) + 1;
    };
    const a = barAt(sc.scrollLeft + L.margin);
    const b = barAt(sc.scrollLeft + sc.clientWidth - L.margin);
    const n = map.barStarts.length;
    el.textContent = a === b ? `Bar ${a} of ${n}` : `Bars ${a}–${b} of ${n}`;
    el.classList.add('on');
    clearTimeout(whereTimer.current);
    whereTimer.current = window.setTimeout(() => el.classList.remove('on'), 1100);
  };

  useEffect(() => {
    const sc = scrollRef.current;
    if (!line || !sc) return;
    const byHand = () => {
      handUntil.current = performance.now() + HAND_MS;
    };
    const onScroll = () => {
      const g = geo.current;
      edges();
      margin();
      notifyLine();
      if (performance.now() < handUntil.current || !ui().playing) showWhere();
      if (!g) return;
      // paint again when the screen nears the edge of what is painted
      const { x0, x1 } = painted.current;
      const half = sc.clientWidth / 2;
      if (
        (sc.scrollLeft < x0 + half && x0 > 0) ||
        (sc.scrollLeft + sc.clientWidth > x1 - half && x1 < g.w)
      )
        request();
    };
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) byHand();
    };
    const onTouch = () => {
      if (!locked.current) byHand();
    };
    sc.addEventListener('scroll', onScroll, { passive: true });
    sc.addEventListener('wheel', onWheel, { passive: true });
    sc.addEventListener('touchmove', onTouch, { passive: true });
    request();
    return () => {
      sc.removeEventListener('scroll', onScroll);
      sc.removeEventListener('wheel', onWheel);
      sc.removeEventListener('touchmove', onTouch);
      view.scroller = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [line, request]);

  /*
   * The one-line view follows what plays: the music moves under the playhead, which stays a
   * third of the way in (at the start and the end of the piece the playhead moves instead). A
   * jump (a loop coming round, a new start) glides there. Scrolling by hand lets you look ahead:
   * following waits a moment, then glides back. On the stage a build follows its newest group.
   */
  useEffect(() => {
    let pos: number | null = null;
    let raf = 0;
    /** Where the line should be scrolled to now (null: nothing to follow). */
    const target = (): number | null => {
      const s = ui();
      const g = geo.current;
      const sc = scrollRef.current;
      let focus = s.playhead;
      if (focus === null && s.stage && s.build) {
        const rv = buildReveal(useDocStore.getState().doc, s.stagePrefs.buildDir, s.build.step);
        focus = s.stagePrefs.buildDir === 'start' ? Math.max(0, rv.b - 1e-6) : rv.a;
      }
      if (!g?.line || !sc || focus === null || s.overview) return null;
      // following can be switched off in the editor (the stage always follows)
      if (!s.stage && !s.follow) return null;
      if (performance.now() < handUntil.current || gesture.current) return null;
      const x = rowX(g.rows[0]!, Math.min(focus, g.grid.NB));
      const max = sc.scrollWidth - sc.clientWidth;
      return E.clamp(x - sc.clientWidth * LEAD, 0, Math.max(0, max));
    };
    const step = () => {
      raf = 0;
      const sc = scrollRef.current;
      const to = target();
      if (to === null || !sc) return void (pos = null);
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      // scrolled from elsewhere (keep-in-view, a zoom): start from where it is
      const cur = pos !== null && Math.abs(pos - sc.scrollLeft) < 2 ? pos : sc.scrollLeft;
      const d = to - cur;
      // follow closely; a jump (a loop coming round, a build's step) glides
      const next = still || Math.abs(d) < 1 ? to : cur + d * 0.2;
      pos = next;
      if (Math.abs(next - sc.scrollLeft) >= 0.5) sc.scrollLeft = next;
      if (ui().playhead !== null || Math.abs(to - next) >= 1) raf = requestAnimationFrame(step);
    };
    const unsub = useUiStore.subscribe((s, p) => {
      if (
        s.playhead === p.playhead &&
        s.build === p.build &&
        s.stage === p.stage &&
        s.scoreView === p.scoreView &&
        s.follow === p.follow
      )
        return;
      if (!raf) raf = requestAnimationFrame(step);
    });
    return () => {
      unsub();
      cancelAnimationFrame(raf);
    };
  }, []);

  const point = (cx: number, cy: number) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return [cx - r.left, cy - r.top] as const;
  };

  /*
   * A drag that is ours: the page must not scroll under it (a native touchmove listener checks
   * `locked`), and near the top of the screen or the dock the score scrolls by itself, so a
   * selection or a move can go on past the rows in view.
   */
  const lock = () => {
    if (locked.current) return;
    locked.current = true;
    if (!scrollRaf.current) scrollRaf.current = requestAnimationFrame(autoScroll);
  };
  const autoScroll = () => {
    scrollRaf.current = 0;
    const p = lastPt.current;
    if (!locked.current || !gesture.current || !p) return;
    const dock = document.querySelector<HTMLElement>('.dock');
    const limit = window.innerHeight - (dock?.offsetHeight ?? 0);
    const zone = 44;
    let dy = 0;
    if (p.y < zone) dy = -Math.ceil((zone - p.y) / 3);
    else if (p.y > limit - zone) dy = Math.ceil((p.y - (limit - zone)) / 3);
    dy = E.clamp(dy, -16, 16);
    // one line: near its left or right edge the line scrolls sideways
    const sc = geo.current?.line ? scrollRef.current : null;
    let dx = 0;
    if (sc) {
      const sb = sc.getBoundingClientRect();
      if (p.x < sb.left + zone) dx = -Math.ceil((sb.left + zone - p.x) / 3);
      else if (p.x > sb.right - zone) dx = Math.ceil((p.x - (sb.right - zone)) / 3);
      dx = E.clamp(dx, -20, 20);
    }
    if (dy || dx) {
      const before = window.scrollY;
      const left = sc?.scrollLeft ?? 0;
      if (dy) window.scrollBy({ top: dy, behavior: 'instant' });
      if (dx && sc) sc.scrollLeft += dx;
      if (window.scrollY !== before || (sc && sc.scrollLeft !== left)) dragTo(p.x, p.y);
    }
    scrollRaf.current = requestAnimationFrame(autoScroll);
  };
  /**
   * Is this drag ours yet? A finger's drag is claimed once it has clearly moved sideways; a
   * swipe that starts up or down belongs to the page (it scrolls). A mouse just needs to move.
   */
  const claim = (
    x0: number,
    y0: number,
    x: number,
    y: number,
    touch: boolean,
    /** The finger took hold of something selected (it moves): sideways is ours on one line too. */
    mine = false,
    threshold = DRAG_THRESHOLD,
  ): 'wait' | 'ours' | 'scroll' => {
    if (locked.current) return 'ours';
    const dx = x - x0;
    const dy = y - y0;
    if (Math.hypot(dx, dy) <= threshold) return 'wait';
    if (touch && Math.abs(dy) > Math.abs(dx)) return 'scroll';
    // one line: a finger's swipe scrolls it, whichever way (a range is selected with a held
    // finger, a knob, or by moving what is selected)
    if (touch && !mine && geo.current?.line) return 'scroll';
    lock();
    return 'ours';
  };
  /** Let go of a gesture without doing anything (the page scrolls instead). */
  const drop = () => {
    const gs = gesture.current;
    if (gs?.kind === 'press') clearTimeout(gs.timer);
    gesture.current = null;
    if (ui().preview || ui().lifted.length) setUi({ preview: null, lifted: [] });
    request();
  };

  /* ---------------------------------------------------------------- pointer down */
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointerType.current = e.pointerType;
    held.current = false;
    holdSince.current = 0;
    clearTimeout(holdTimer.current);
    down(e);
    // a finger held still anywhere but on a group (those have their own timer: they are picked
    // up as well) opens the context menu
    const gs = gesture.current;
    if (e.pointerType !== 'touch' || !gs || gs.kind === 'press' || locked.current) return;
    const [x0, y0] = point(e.clientX, e.clientY);
    holdAt.current = { x: x0, y: y0 };
    const cx = e.clientX;
    const cy = e.clientY;
    holdSince.current = performance.now();
    holdTimer.current = window.setTimeout(() => {
      const now = gesture.current;
      if (now !== gs || locked.current || (now.kind === 'sweep' && now.moved)) return;
      const p = lastPt.current;
      if (p && Math.hypot(p.x - cx, p.y - cy) > DRAG_THRESHOLD) return;
      held.current = true;
      // one line: the finger now owns the touch (dragging on selects; it does not scroll)
      if (geo.current?.line) lock();
      sfx.lift();
      openMenuAt(cx, cy, true);
    }, LONG_PRESS_MS);
  };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const g = geo.current;
    if (!g) return;
    // a new first touch: any earlier fingers are gone (even if a lift was never reported)
    if (e.isPrimary) {
      pointers.current.clear();
      twoFingers.current = false;
      pinch.current = null;
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // a second finger: whatever the first one started is undone, and nothing edits until every
    // finger is up; the fingers zoom (with our own pinch, or Safari's pinch events)
    if (pointers.current.size >= 2 || twoFingers.current) {
      twoFingers.current = true;
      end(true);
      if (pointers.current.size === 2 && !gestureEvents.current && !pinch.current) {
        const [a, b] = [...pointers.current.values()];
        pinch.current = { d: Math.hypot(a!.x - b!.x, a!.y - b!.y) };
      }
      return;
    }
    // in the overview a tap zooms back in around that place
    if (ui().overview) {
      diveAt(e.clientX, e.clientY);
      return;
    }
    // nothing edits on the stage (a tap there only brings its controls back)
    if (ui().stage) return;
    const [x, y] = point(e.clientX, e.clientY);
    e.currentTarget.setPointerCapture(e.pointerId);
    const touch = e.pointerType === 'touch';
    if (byTouch.current !== touch) {
      byTouch.current = touch;
      request();
    }
    lastPt.current = { x: e.clientX, y: e.clientY };
    const doc = useDocStore.getState().doc;
    const h = hit(g, x, y);
    // the knob of the caret, or of an end of the range: drag it to select on from there, across
    // rows too (the selection is kept: its other end stays where it is)
    const st0 = ui();
    if (!st0.selection.length) {
      const hh = hitHandle(g, st0.range, st0.range ? null : st0.caret, x, y, touch);
      if (hh) {
        const anchor = hh === 'a' ? st0.range!.b : hh === 'b' ? st0.range!.a : st0.caret!;
        gesture.current = {
          kind: 'sweep',
          anchor,
          x0: x,
          y0: y,
          moved: false,
          tap: () => {},
          touch,
        };
        lock();
        return;
      }
    }
    // a click on a modulation or metre marker (in the lane above its row) opens it for editing
    const sections = doc.meter.sections ?? [];
    for (let i = 0; i < sections.length; i++) {
      const p = xOf(g, sections[i]!.at);
      if (
        p.r === h.r &&
        y >= blockTop(g, p.r) - 4 &&
        y < laneBottom(g, p.r) &&
        x >= p.x - 4 &&
        x <= p.x + 150
      ) {
        setUi(
          sections[i]!.from === sections[i]!.to
            ? { meterDialog: { at: sections[i]!.at } }
            : { modDialog: { index: i } },
        );
        return;
      }
    }
    if (g.lane && doc.meter.bars && h.r === 0 && y < laneBottom(g, 0) && x <= L.margin + 110) {
      setUi({ meterDialog: { at: 0 } });
      return;
    }
    // a click on a phrase mark's flag (in the number row) names it
    const marks = doc.meter.marks ?? [];
    for (let i = 0; i < marks.length; i++) {
      const t = marks[i]!;
      const p = xOf(g, Math.min(t, g.grid.NB - 1e-6));
      const named = !!doc.meter.markNames?.[i];
      const fx = named ? p.x - 1 : p.x + (Math.abs(t - Math.round(t)) < 1e-9 ? 10 : 0);
      const w = named ? 190 : 16;
      const top = rowTop(g, p.r);
      // a name sits on its own line above the numbers; a plain flag in the number row
      const y0 = named ? top - g.names[p.r]! : top;
      const y1 = named ? top : top + L.numH;
      if (p.r === h.r && y >= y0 && y <= y1 && x >= fx - 4 && x <= fx + w) {
        setUi({ markDialog: { k: E.nearestPulse(g.grid, t) } });
        return;
      }
    }
    // the notes' staff: a tap on a note sends its stroke to the other drum; a tap elsewhere selects
    // the tile above; a drag selects a range, as everywhere
    if (h.zone === 'staff') {
      const note = noteAt(g, doc, x, y);
      const k = slotAt(g, x, y);
      gesture.current = sweep(k, x, y, touch, () => {
        if (note) return flipNote(note);
        const at = E.floorPulse(g.grid, h.t);
        const idx = itemAt(g, doc.items, x, rowTop(g, h.r) + L.numH + L.gap1 + 4);
        const it = idx >= 0 ? doc.items[idx] : undefined;
        if (it && it.kind === 'sound') return select(it.id);
        setCaret(E.clamp(at, 0, g.grid.TS));
      });
      return;
    }
    // the melody's staff: a tap puts the caret on that pulse and the pitch on that line or space
    // (and starts writing); a drag selects a range, as everywhere
    if (h.zone === 'melody') {
      const k = E.clamp(E.nearestPulse(g.grid, h.t), 0, g.grid.TS);
      const step = Math.round((melY(g, h.r) + MEL_MID - y) / (SP / 2));
      gesture.current = sweep(k, x, y, touch, () => pitchAtStep(k, step));
      return;
    }
    // a click on a total's bracket (under the band) selects what it spans
    if (h.zone === 'totals') {
      const ti = totalAt(g, doc, x, y);
      const v = doc.meter.totals?.[ti];
      if (v) {
        sfx.snap();
        setRange(E.nearestPulse(g.grid, v.a), E.nearestPulse(g.grid, v.b));
      }
      return;
    }
    // a click on an ending's bracket (in the lane above a row) opens it for editing
    if (g.lane && y < laneBottom(g, h.r) && y >= blockTop(g, h.r)) {
      const voltas = doc.meter.voltas ?? [];
      const row = g.rows[h.r]!;
      const t = rowT(row, x);
      const i = voltas.findIndex((v) => t >= v.a - 0.05 && t <= v.b + 0.05);
      if (i >= 0) return void setUi({ voltaDialog: { index: i } });
    }
    // the beat-number row above the tiles is a ruler: drag along it to select a range (a click
    // there puts the caret on the nearest pulse)
    if (h.zone === 'tiles' && !h.outside && y < rowTop(g, h.r) + L.numH && !e.shiftKey) {
      const k = slotAt(g, x, y);
      gesture.current = sweep(k, x, y, touch, () => {
        // while the piece plays, a tap on the ruler jumps there (like a playhead on a timeline)
        const now = ui();
        if (now.playing && !now.loop) {
          stopPlayback();
          startPlayback(g.grid.times[Math.min(k, g.grid.TS - 1)]!, null, { noCount: true });
          return;
        }
        // a second tap on the same bar selects the whole bar
        const map = E.barMap(doc.meter);
        const bar = map.barOf[E.beatOfPulse(g.grid, Math.min(k, g.grid.TS - 1))] ?? 0;
        const t = performance.now();
        if (lastRuler.current.bar === bar && t - lastRuler.current.t < DOUBLE_TAP_MS) {
          lastRuler.current = { bar: -1, t: 0 };
          const a = map.barStarts[bar] ?? 0;
          const b = map.barStarts[bar + 1] ?? map.NB;
          setRange(g.grid.pre[a]!, g.grid.pre[b]!);
          return;
        }
        lastRuler.current = { bar, t };
        sfx.snap();
        setCaret(k);
      });
      return;
    }
    // Shift-click with a caret or range (and no tiles selected) selects a pulse range, like text;
    // ⌥-click puts the caret on any pulse, even inside a tile
    const st = ui();
    if (h.zone === 'tiles' && !h.outside && !st.selection.length) {
      if (e.shiftKey && (st.caret !== null || st.range)) {
        const anchor = st.rangeAnchor ?? st.caret ?? 0;
        setRange(anchor, E.clamp(slotAt(g, x, y), 0, g.grid.TS));
        gesture.current = {
          kind: 'sweep',
          anchor,
          x0: x,
          y0: y,
          moved: true,
          tap: () => {},
          touch,
        };
        lock();
        return;
      }
      if (e.altKey) {
        const k = slotAt(g, x, y);
        gesture.current = sweep(k, x, y, touch, () => {
          sfx.snap();
          setCaret(k);
        });
        return;
      }
    }
    // the band under the tiles is selectable like the tiles: a tap picks a beat, a drag a run
    // of beats (⇧ reaches on from the beats already picked), and the row of ratios opens for them
    if (h.zone === 'lane') {
      const had = e.shiftKey ? ui().beatSel : null;
      const beats = new Set<number>([h.beat]);
      if (had)
        for (let b = Math.min(had.a, h.beat); b <= Math.max(had.b, h.beat); b++) beats.add(b);
      gesture.current = { kind: 'lane', beats };
      request();
      return;
    }
    // anything else lets go of the beats picked in the band
    if (ui().beatSel) closeSubdivision();
    // a line between groups: a tap puts the caret on it, a drag selects a range that starts
    // exactly there (tiles are never stretched by dragging: + − and ⌥ arrows resize them)
    const b = hitBoundary(g, doc.items, x, y, touch);
    if (b) {
      gesture.current = sweep(b.slot, x, y, touch, () => {
        sfx.snap();
        setCaret(b.slot);
      });
      return;
    }
    // the very start and end of the piece (and the end of a short row) take the caret
    const edge = edgeSlot(g, x, y, touch);
    if (edge !== null) {
      gesture.current = sweep(edge, x, y, touch, () => {
        sfx.snap();
        setCaret(edge);
      });
      return;
    }
    const i = itemAt(g, doc.items, x, y);
    const item = doc.items[i];
    if (!item) {
      gesture.current = { kind: 'empty', slot: null };
      return;
    }
    if (E.isSpace(item) || item.kind === 'rest') {
      // a tap in the open space or a silence puts the caret on that pulse; a drag selects a range
      const k = slotAt(g, x, y);
      gesture.current = sweep(k, x, y, touch, () => {
        if (ui().multi) return;
        sfx.snap();
        setCaret(k);
      });
      return;
    }
    const mods = { shift: e.shiftKey, toggle: e.metaKey || e.ctrlKey };
    const timer = window.setTimeout(() => {
      const gs = gesture.current;
      if (gs?.kind !== 'press' || gs.id !== item.id) return;
      gs.long = true;
      const cur = ui().selection;
      if (touch) {
        // a finger held on a group picks it up: drag on to move it (with whatever is selected),
        // or let go to select several
        if (!cur.includes(item.id))
          setUi({
            selection: ui().multi ? [...cur, item.id] : [item.id],
            anchor: item.id,
            caret: null,
            range: null,
            rangeAnchor: null,
          });
        setUi({ lifted: ui().selection });
        lock();
        sfx.lift();
        // …and its menu opens; dragging on puts the menu away and moves the group
        held.current = true;
        holdAt.current = { x, y };
        openMenuAt(e.clientX, e.clientY, true);
        return;
      }
      setUi({
        multi: true,
        selection: cur.includes(item.id) ? cur : [...cur, item.id],
        anchor: item.id,
      });
      sfx.lift();
      announce('Selecting several. Tap more groups.');
    }, LONG_PRESS_MS);
    gesture.current = {
      kind: 'press',
      id: item.id,
      x0: x,
      y0: y,
      mods,
      long: false,
      timer,
      touch,
      wasSelected: ui().selection.includes(item.id),
    };
  };

  const sweep = (
    anchor: number,
    x0: number,
    y0: number,
    touch: boolean,
    tap: () => void,
  ): Gesture => ({
    kind: 'sweep',
    anchor: E.clamp(anchor, 0, geo.current?.grid.TS ?? anchor),
    x0,
    y0,
    moved: false,
    tap,
    touch,
  });

  /* ---------------------------------------------------------------- pointer move */
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pointers.current.has(e.pointerId))
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (twoFingers.current) {
      if (!pinch.current || pointers.current.size !== 2) return;
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      const ratio = d / pinch.current.d;
      // one zoom step each time the fingers spread or close by a quarter
      if (ratio > 1.25 || ratio < 0.8) {
        zoomStep(ratio > 1 ? 1 : -1, anchorAtPoint((a!.x + b!.x) / 2, (a!.y + b!.y) / 2));
        pinch.current.d = d;
      }
      return;
    }
    const g = geo.current;
    if (!g) return;
    if (gesture.current) {
      // a mouse whose button is no longer down: it was let go where we never heard of it
      // (outside the window, or after the capture was lost), so the drag ends here
      if (e.pointerType !== 'touch' && e.buttons === 0) {
        lift(e.pointerId);
        return end(false);
      }
      lastPt.current = { x: e.clientX, y: e.clientY };
      return dragTo(e.clientX, e.clientY);
    }
    if (ui().stage) return;
    const [x, y] = point(e.clientX, e.clientY);
    const cv = e.currentTarget;
    const doc = useDocStore.getState().doc;
    const h = hit(g, x, y);
    const st = ui();
    const sel = E.selectedIndices(doc.items, st.selection);
    const knob = !sel.length && hitHandle(g, st.range, st.range ? null : st.caret, x, y);
    const i = itemAt(g, doc.items, x, y);
    const ruler = h.zone === 'tiles' && !h.outside && y < rowTop(g, h.r) + L.numH;
    const selected = i >= 0 && st.selection.includes(doc.items[i]!.id);
    // a selected group can be picked up; everywhere else a drag selects, like text
    cv.style.cursor = knob
      ? 'ew-resize'
      : ruler
        ? 'text'
        : h.zone === 'lane'
          ? 'cell'
          : h.zone === 'totals' ||
              h.zone === 'melody' ||
              (h.zone === 'staff' && noteAt(g, doc, x, y))
            ? 'pointer'
            : selected && !e.altKey
              ? 'grab'
              : i >= 0 || h.zone === 'tiles'
                ? 'text'
                : 'default';
  };

  /** The gesture in progress follows the pointer (also called while the score scrolls itself). */
  const dragTo = (cx: number, cy: number): void => {
    const g = geo.current;
    const gs = gesture.current;
    const cv = canvasRef.current;
    if (!g || !gs || !cv) return;
    const [x, y] = point(cx, cy);

    // one line: a finger held still long enough owns the touch, even if the hold's timer has
    // not run yet (a busy page runs it late, and the first move would scroll instead)
    if (
      g.line &&
      gs.kind === 'sweep' &&
      gs.touch &&
      !gs.moved &&
      !held.current &&
      !locked.current &&
      holdSince.current &&
      performance.now() - holdSince.current >= LONG_PRESS_MS
    ) {
      clearTimeout(holdTimer.current);
      lock();
    }

    if (held.current) {
      // the menu is open under a finger that is still down: a clear move puts it away and
      // the drag goes on (a held group moves, a held place selects from there)
      if (Math.hypot(x - holdAt.current.x, y - holdAt.current.y) <= DRAG_THRESHOLD * 1.5) return;
      held.current = false;
      setUi({ menu: null });
      lock();
    }

    if (gs.kind === 'sweep') {
      if (!gs.moved) {
        const c = claim(gs.x0, gs.y0, x, y, gs.touch);
        if (c === 'scroll') return drop();
        if (c === 'wait') return;
        gs.moved = true;
      }
      lock();
      const k = E.clamp(slotAt(g, x, y), 0, g.grid.TS);
      const st = ui();
      const cur = st.range ? (st.caret ?? -1) : -1;
      if (k === cur || (k === gs.anchor && !st.range && st.caret === k)) return;
      sfx.snap();
      setRange(gs.anchor, k);
      return;
    }

    if (gs.kind === 'paint') {
      // selecting several: every group the finger passes over joins the selection
      const doc = useDocStore.getState().doc;
      const kNow = E.floorPulse(g.grid, hit(g, x, y).t);
      const lo = Math.min(gs.anchor, kNow);
      const hi = Math.max(gs.anchor, kNow) + 1;
      const add: ItemId[] = [];
      let s = 0;
      for (const it of doc.items) {
        if (it.kind === 'sound' && s < hi && s + it.n > lo) add.push(it.id);
        s += it.n;
      }
      const next = [...gs.base, ...add.filter((id) => !gs.base.includes(id))];
      if (next.join() !== ui().selection.join()) {
        setUi({ selection: next, anchor: next[next.length - 1] ?? null });
        sfx.snap();
      }
      return;
    }

    if (gs.kind === 'lane') {
      const beat = hit(g, x, y).beat;
      if (!gs.beats.has(beat)) {
        // a run, not a scatter: everything between the ends is in
        const lo = Math.min(beat, ...gs.beats);
        const hi = Math.max(beat, ...gs.beats);
        for (let b = lo; b <= hi; b++) gs.beats.add(b);
        request();
      }
      return;
    }

    if (gs.kind === 'press') {
      const st = ui();
      const kf = E.floorPulse(g.grid, hit(g, gs.x0, gs.y0).t);
      const inRange = !!st.range && !st.selection.length && kf >= st.range.a && kf < st.range.b;
      const c =
        gs.long && gs.touch
          ? 'ours'
          : claim(gs.x0, gs.y0, x, y, gs.touch, gs.wasSelected || inRange);
      if (c === 'wait') return;
      clearTimeout(gs.timer);
      if (c === 'scroll') return drop();
      const base = useDocStore.getState().doc;
      const k0 = slotAt(g, gs.x0, gs.y0);
      // a mouse held still and then dragged selects a range from where the press began; so
      // does a finger dragged over a group that is not selected (select first, then move:
      // nothing is moved or resized by a drag that only meant to select)
      if ((!gs.touch && gs.long) || (!gs.long && !gs.wasSelected && !inRange)) {
        // selecting several (not the mouse's own long press that just turned it on): a drag
        // over groups adds them
        if (st.multi && !gs.long) {
          gesture.current = {
            kind: 'paint',
            base: st.selection,
            anchor: E.floorPulse(g.grid, hit(g, gs.x0, gs.y0).t),
          };
          return dragTo(cx, cy);
        }
        gesture.current = {
          kind: 'sweep',
          anchor: k0,
          x0: gs.x0,
          y0: gs.y0,
          moved: true,
          tap: () => {},
          touch: gs.touch,
        };
        return dragTo(cx, cy);
      }
      let sel = st.selection;
      if (inRange) {
        // a drag from inside the selected range moves the groups that begin in it
        const inside: ItemId[] = [];
        let s = 0;
        for (const it of base.items) {
          if (it.kind === 'sound' && s >= st.range!.a && s < st.range!.b) inside.push(it.id);
          s += it.n;
        }
        sel = inside.includes(gs.id) ? inside : [gs.id];
        setUi({ selection: sel, anchor: gs.id, caret: null, range: null, rangeAnchor: null });
      } else if (!sel.includes(gs.id)) {
        sel = [gs.id];
        setUi({ selection: sel, anchor: gs.id });
      }
      const idx = E.selectedIndices(base.items, sel);
      const ids = idx.map((i) => base.items[i]!.id);
      const mode = ui().moveMode;
      sfx.lift();
      cv.style.cursor = 'grabbing';
      if (mode !== 'place') {
        // every selected group moves, neighbours or not, by the same number of pulses
        const s0 = E.startOf(base.items, idx[0]!);
        gesture.current = {
          kind: 'slide',
          base,
          ids,
          s0,
          offT: hit(g, gs.x0, gs.y0).t - g.grid.times[s0]!,
          delta: 0,
          result: null,
        };
      } else gesture.current = { kind: 'place', base, ids, result: null };
      lock();
      setUi({ lifted: ids, preview: base });
      return dragTo(cx, cy);
    }

    if (gs.kind === 'slide') {
      const { base, ids, s0 } = gs;
      const t = hit(g, x, y).t - gs.offT;
      const gridB = E.buildGrid(base.meter);
      const target =
        ui().moveMode === 'beat'
          ? gridB.pre[E.clamp(Math.round(t), 0, gridB.NB)]!
          : E.nearestPulse(gridB, E.clamp(t, 0, gridB.NB));
      // picked up as it is and put down there: into empty time, or in between two groups
      // (the others step aside, nothing is shortened or covered); no room = it stays
      const d = target - s0;
      if (d === gs.delta) return;
      gs.delta = d;
      gs.result = d ? E.placeAt(base, ids, target) : null;
      if (gs.result && !gs.result.report.ok) gs.result = null;
      setUi({ preview: gs.result?.doc ?? base });
      sfx.snap();
      if (gs.result) announce(`${d > 0 ? '+' : ''}${plural(d)}`);
      return;
    }

    if (gs.kind === 'place') {
      const { base, ids } = gs;
      const r = E.reorderAtPulse(base, ids, slotAt(g, x, y));
      const nextDoc = r.report.ok ? r.doc : base;
      if (
        nextDoc.items.map((z) => z.id).join() !==
        activeDoc()
          .items.map((z) => z.id)
          .join()
      ) {
        gs.result = r.report.ok ? r : null;
        setUi({ preview: nextDoc });
        sfx.snap();
      }
    }
  };

  /* ---------------------------------------------------------------- pointer up */
  const end = (cancelled: boolean) => {
    const gs = gesture.current;
    gesture.current = null;
    locked.current = false;
    lastPt.current = null;
    clearTimeout(holdTimer.current);
    if (!gs) return;
    const clearDrag = () => setUi({ preview: null, lifted: [] });
    if (held.current) {
      // the finger that opened the menu is up: the menu stays, nothing else happens
      held.current = false;
      if (gs.kind === 'press') clearTimeout(gs.timer);
      if (ui().lifted.length || ui().preview) clearDrag();
      request();
      return;
    }

    if (gs.kind === 'sweep') {
      if (!cancelled && !gs.moved) gs.tap();
      return;
    }
    if (gs.kind === 'paint') {
      if (!cancelled) announce(`${ui().selection.length} selected`);
      return;
    }
    if (gs.kind === 'lane') {
      request();
      if (!cancelled) pickBeats(Math.min(...gs.beats), Math.max(...gs.beats));
      return;
    }
    if (gs.kind === 'slide') {
      clearDrag();
      if (!cancelled && !gs.result && gs.delta) {
        sfx.nope();
        toast('No room there: it stays where it was.');
      }
      if (cancelled || !gs.result) return;
      if (
        run(gs.result, {
          label: `move ${gs.delta > 0 ? '+' : ''}${gs.delta}`,
          select: gs.ids,
          sound: sfx.drop,
        })
      )
        reportPlace(gs.result.report, gs.ids);
      return;
    }
    if (gs.kind === 'place') {
      clearDrag();
      if (cancelled || !gs.result) return;
      const desc = gs.ids
        .map((id) => E.findItem(gs.base, id))
        .filter((z): z is E.Item => !!z)
        .map(E.describeItem)
        .join(' ');
      if (run(gs.result, { label: `move ${desc}`, select: gs.ids, sound: sfx.drop })) {
        announce(`Moved ${plural(gs.ids.length, 'group')}`);
        if (new Set(gs.base.meter.subdivision).size > 1)
          toast(
            'Moved. Lengths are kept in pulses, so a group can take more or less time under another subdivision.',
          );
      }
      return;
    }
    if (gs.kind === 'press') {
      clearTimeout(gs.timer);
      if (ui().lifted.length) setUi({ lifted: [] });
      if (cancelled) return;
      if (gs.long) return;
      const now = performance.now();
      const { multi } = ui();
      if (
        lastTap.current.id === gs.id &&
        now - lastTap.current.t < DOUBLE_TAP_MS &&
        !gs.mods.shift &&
        !gs.mods.toggle &&
        !multi
      ) {
        lastTap.current = { id: null, t: 0 };
        setUi({ selection: [gs.id], anchor: gs.id });
        splitSelection();
        return;
      }
      lastTap.current = { id: gs.id, t: now };
      select(gs.id, gs.mods);
      return;
    }
    if (gs.kind === 'empty' && !cancelled && !ui().multi) {
      if (gs.slot === null) return setUi({ selection: [], anchor: null });
      // a tap in the open space puts the caret on that pulse
      sfx.snap();
      setCaret(gs.slot);
    }
  };

  endRef.current = end;

  return (
    <div className={line ? 'score-wrap line' : 'score-wrap'}>
      <div className="score-view" ref={viewRef}>
        <div className="score-scroll" ref={scrollRef}>
          <canvas
            ref={canvasRef}
            className={hushed ? 'score hushed' : 'score'}
            data-testid="score"
            tabIndex={0}
            aria-label="Score. Drag a group to move it, drag a line to reshape, tap to select, shift-click to select several, drag in the open space or along the beat numbers (or alt-drag anywhere, or long-press and drag) to select a range of pulses, drag the knob under the caret or under an end of the selection to select on, drag the grips of a selected group to trim it, pick beats in the band under a row to change their subdivision. Use the group list after this for keyboard and screen reader access."
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={(e) => {
              if (lift(e.pointerId)) end(false);
            }}
            onPointerCancel={(e) => {
              lift(e.pointerId);
              end(true);
            }}
            onLostPointerCapture={(e) => {
              // the drag lost its pointer (released elsewhere): a mouse's drag ends where it was
              if (e.pointerType !== 'touch' && gesture.current && lift(e.pointerId)) end(false);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              // a finger's long press is timed here (iOS sends no such event); this is the mouse
              if (pointerType.current === 'touch') return;
              end(true);
              openMenuAt(e.clientX, e.clientY, false);
            }}
          />
          <canvas
            ref={paintRef}
            className={hushed ? 'score-paint hushed' : 'score-paint'}
            aria-hidden="true"
          />
        </div>
        {line && <canvas className="line-margin" ref={marginRef} aria-hidden="true" />}
        {line && <div className="line-where" ref={whereRef} aria-hidden="true" />}
      </div>
      {line && (
        <LineMap
          scroller={scrollRef}
          onHand={() => {
            handUntil.current = performance.now() + HAND_MS;
            showWhere();
          }}
        />
      )}
    </div>
  );
}

/** What a press may land on without letting go of the selection: the score and every control. */
const KEEPS_SELECTION = [
  'canvas',
  'button',
  'a',
  'input',
  'select',
  'textarea',
  'label',
  'summary',
  'dialog',
  '[role="dialog"]',
  '[role="menu"]',
  '[role="toolbar"]',
  '[contenteditable]',
  '.dock',
  '.ctx',
  '.ctx-back',
  '.toast',
].join(',');

function plural(d: number, word = 'pulse') {
  const n = Math.abs(d);
  return `${d} ${n === 1 ? word : `${word}s`}`;
}
