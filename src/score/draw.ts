import {
  barMap,
  clickHeard,
  commonSubdivision,
  fromMain,
  patternLabel,
  sectionAt,
  toMain,
  isSpace,
  passesLabel,
  startOf,
  buildGrid,
  ceilPulse,
  layerOnsets,
  layerView,
  layersOf,
  focusOf,
} from '../engine';
import type { ClickPattern, Doc, ItemId, StaffGuides } from '../engine';
import { inkFor, tileColor } from './colors';
import type { Palette } from './colors';
import {
  blockTop,
  boundaries,
  handlePos,
  KNOB_R,
  L,
  bandY,
  rowEndX,
  rowOf,
  rowStartingAt,
  laneBottom,
  rowT,
  rowTop,
  rowX,
  segments,
  stripY,
  STRIP_TILE,
  tileY,
  TOTAL_H,
  totalsY,
  xOf,
} from './geometry';
import type { Geo } from './geometry';
import { drawMelody } from './melody';
import { drawStaff } from './staff';

/** A bracket of the outline under the band (beats), with where it lands, if said. */
export interface OutlineMark {
  a: number;
  b: number;
  label: string | null;
  /** The yati leading into a korvai's mora: drawn lighter. */
  yati?: boolean;
  /** The last statement: it lands on the end. */
  home?: boolean;
}

export interface DrawState {
  doc: Doc;
  /** The outline of what is written (statements and where they land); levels follow the totals'. */
  outline?: readonly OutlineMark[] | null;
  /**
   * Only this stretch of the score (CSS px from its top) is on the canvas: rows outside it are
   * skipped (a long piece is painted a screenful at a time). Absent = everything (print).
   */
  view?: { y0: number; y1: number; x0?: number; x1?: number } | null;
  selection: ReadonlySet<ItemId>;
  lifted: ReadonlySet<ItemId>;
  /** Beats picked in the subdivision band (being swept, or the ones the ratios row works on). */
  picked: ReadonlySet<number> | null;
  activeBoundary: string | null;
  hoverBoundary: string | null;
  showHandles: boolean;
  /**
   * Touch: only the lines next to these groups show their handle (a line is reshaped after its
   * group was selected). Null = every line.
   */
  armed?: ReadonlySet<ItemId> | null;
  /** Hide the knobs of the caret and the range (print, pictures). */
  noKnobs?: boolean;
  /** Where Play starts (beats), when it is not the top. */
  playStart?: number | null;
  /** Text caret (a pulse), drawn when nothing is selected. */
  cursor: number | null;
  /** Selected pulse range. */
  range?: { a: number; b: number } | null;
  /** A stretch (beats) about to be removed with its bars: tinted red as a warning. */
  doomed?: { t0: number; t1: number } | null;
  /** The first stretch of a swap (beats), marked while the other one is chosen. */
  swapA?: { t0: number; t1: number } | null;
  playhead: number | null;
  flash: { ids: ReadonlySet<ItemId>; alpha: number };
  focusedId: ItemId | null;
  /** Single selected group that shows trim grips on its edges, and the grip being dragged. */
  grips: ItemId | null;
  /** Main tempo (for the tempo shown on modulation markers). */
  mainTempo?: number;
  activeGrip: 'start' | 'end' | null;
  /** Printing: draw onto an existing page instead of clearing the canvas. */
  noClear?: boolean;
  /**
   * The stage (filming a performance): no editing marks and no open space; while playing, what
   * has been played fades back and the sounding group lights up.
   */
  stage?: boolean;
  /** The piece was just completed: a light sweeps over the tiles once (progress 0 → 1). */
  sweep?: number | null;
  /** An empty piece invites the first number (the words depend on the device). */
  invite?: string | null;
  /** Practice loop (beats): its ends are marked while it plays. */
  loop?: { a: number; b: number } | null;
  /**
   * Stage build: only this stretch of time [a, b] (beats) is filled in; groups, marks and totals
   * outside it are not drawn yet. `pop` is the group that just appeared (alpha 1 → 0).
   */
  reveal?: { a: number; b: number } | null;
  pop?: { id: ItemId; alpha: number } | null;
  /**
   * A click pattern is on: the band shows the click as a rhythm of its own. A pulse that clicks
   * has a head on its tick (the 1 red, a pulse picked by hand in the accent colour); one that is
   * silent is faint. `phase` places the cycle of bars against the written bars (bar B is bar
   * B + phase of the cycle); `beats` / `ticks` are the two switches of the mix.
   */
  clicks?: { pat: ClickPattern; phase: number; beats: boolean; ticks: boolean } | null;
  /** Guides in the notes' staff (the device's choice). */
  staffGuides?: StaffGuides;
  /** Writing the melody: the pitch about to be written at the caret (a ghost head). */
  melodyCursor?: { k: number; pitch: string | null } | null;
  /** Redraw when the music font has arrived. */
  onFont?: () => void;
}

/** How long (in beats) a group's ring keeps the extra weight of its onset. */
const ONSET_BEATS = 0.35;

function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.max(0, Math.min(r, Math.abs(w) / 2, h / 2));
  c.beginPath();
  if (c.roundRect) c.roundRect(x, y, Math.max(0, w), h, rad);
  else c.rect(x, y, Math.max(0, w), h);
}

/** The handle of a caret or of a range's end: a stem through the band and a knob to drag. */
function knob(
  c: CanvasRenderingContext2D,
  g: Geo,
  p: { x: number; y: number; r: number },
  P: Palette,
) {
  const top = tileY(g, p.r) + L.tileH + 6;
  c.fillStyle = P.sel;
  c.fillRect(p.x - 1, top, 2, p.y - top);
  c.beginPath();
  c.arc(p.x, p.y, KNOB_R, 0, Math.PI * 2);
  c.fill();
  c.lineWidth = 1.5;
  c.strokeStyle = P.card;
  c.stroke();
}

const MONO = '"IBM Plex Mono", ui-monospace, monospace';
const BODY = '"Atkinson Hyperlegible", system-ui, sans-serif';

const EPS_D = 1e-9;

/** A length in beats as a musician reads it: "3", "1¾", "2⅓", or "5/8" when small. */
export function beatsLabel(beats: number): string {
  const den = 840; // lcm of 1..8: every pulse length is a whole number of these
  let num = Math.round(beats * den);
  let d = den;
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const g = gcd(num, d);
  num /= g;
  d /= g;
  const whole = Math.floor(num / d);
  const rest = num - whole * d;
  const FR: Record<string, string> = {
    '1/2': '½',
    '1/3': '⅓',
    '2/3': '⅔',
    '1/4': '¼',
    '3/4': '¾',
    '1/8': '⅛',
    '3/8': '⅜',
    '5/8': '⅝',
    '7/8': '⅞',
    '1/5': '⅕',
    '2/5': '⅖',
    '3/5': '⅗',
    '4/5': '⅘',
    '1/6': '⅙',
    '5/6': '⅚',
  };
  if (!rest) return `${whole}`;
  const f = FR[`${rest}/${d}`] ?? `${rest}/${d}`;
  return whole ? `${whole}${f.length > 1 ? ' ' : ''}${f}` : f;
}
const E_clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function drawScore(c: CanvasRenderingContext2D, g: Geo, s: DrawState, P: Palette): void {
  const { doc } = s;
  const sd = doc.meter.subdivision;
  const common = commonSubdivision(doc.meter);
  if (!s.noClear) c.clearRect(0, 0, g.w, g.h);

  /* ---------------- rows: beat numbers, tile bed with guides, subdivision band */
  // Rows may start and end anywhere (manual line breaks), so everything is drawn from pulse and
  // beat *times* clipped to the row, not from whole beats.
  // bars come from the bar map (each section has its own bar size and starts a new bar)
  const bm = barMap(doc.meter);
  const inBar = (b: number) => (b >= bm.NB ? 0 : (bm.beatInBar[b] ?? 0));
  const isDown = (b: number) => inBar(b) === 0;
  const { times, pre } = g.grid;
  /** Is row r (with the room above and below it) inside what the canvas holds? */
  const seen = (r: number) =>
    !s.view || (blockTop(g, r) - 40 < s.view.y1 && blockTop(g, r + 1) + 40 > s.view.y0);
  for (let r = 0; r < g.R; r++) {
    if (!seen(r)) continue;
    const row = g.rows[r]!;
    const top = rowTop(g, r);
    const ty = tileY(g, r);
    const by = bandY(g, r);
    const bw = row.pw ?? row.bw; // the row's average beat width (density), not the scale between knots
    const showNumbers = bw >= 15;
    const xAt = (t: number) => rowX(row, t);
    const rowW = rowX(row, row.b0 + row.nb) - L.margin;
    // one line: only the beats near the stretch that is painted (the rest is off the canvas)
    const vt0 = s.view?.x0 !== undefined ? rowT(row, s.view.x0 - 80) : -Infinity;
    const vt1 = s.view?.x1 !== undefined ? rowT(row, s.view.x1 + 80) : Infinity;
    const bFirst = Math.max(Math.floor(row.b0 + EPS_D), Math.floor(vt0));
    const bLast = Math.min(Math.ceil(row.b0 + row.nb - EPS_D) - 1, Math.ceil(vt1));
    const kFirst = Math.max(row.k0 + 1, pre[Math.max(0, bFirst)] ?? row.k0);
    const kLast = Math.min(row.k1, pre[bLast + 1] ?? row.k1);

    // beat numbers, centred on the beat's tick (only beats that begin in this row)
    for (let gb = bFirst; gb <= bLast; gb++) {
      if (gb < row.b0 - EPS_D) continue;
      const inCycle = inBar(gb);
      if (inCycle !== 0 && !showNumbers) continue;
      c.textBaseline = 'alphabetic';
      c.textAlign = 'center';
      c.fillStyle = inCycle === 0 ? P.land : P.muted;
      c.font = `${inCycle === 0 ? 700 : 500} ${bw >= 24 ? 13 : 11}px ${MONO}`;
      c.fillText(String(inCycle + 1), Math.max(xAt(gb), 5), top + 14);
    }
    // a row that starts at a manual break, in the middle of a beat, says where it is
    if (row.manual && Math.abs(row.b0 - Math.round(row.b0)) > EPS_D) {
      const b = Math.floor(row.b0 + EPS_D);
      const j = row.k0 - pre[b]!;
      const d = pre[b + 1]! - pre[b]!;
      c.textAlign = 'left';
      c.fillStyle = P.muted;
      c.font = `500 10px ${MONO}`;
      c.fillText(`${inBar(b) + 1}+${j}/${d}`, L.margin + 1, top + 14);
    }

    // tile bed: faint pulse guides, stronger beat guides, red at bar lines
    c.fillStyle = P.soft;
    rr(c, L.margin, ty, rowW, L.tileH, 12);
    c.fill();
    for (let k = kFirst; k < kLast; k++) {
      const t = times[k]!;
      const x = xAt(t);
      const onBeat = Math.abs(t - Math.round(t)) < EPS_D;
      if (!onBeat) {
        // zoomed far out, a guide for every pulse is only noise
        const b = Math.floor(t);
        if (bw / (pre[b + 1]! - pre[b]!) < 3) continue;
        c.fillStyle = P.line;
        c.fillRect(x - 0.5, ty + 8, 1, L.tileH - 16);
        continue;
      }
      const down = isDown(Math.round(t));
      c.fillStyle = down ? P.land : P.faint;
      c.globalAlpha = down ? 0.55 : 0.6;
      c.fillRect(x - (down ? 0.9 : 0.6), ty + 3, down ? 1.8 : 1.2, L.tileH - 6);
      c.globalAlpha = 1;
    }

    // subdivision band: a tick where every pulse begins; beats taller, bar lines red;
    // beats whose ratio differs are tinted, and a run of them is named once, where it starts,
    // in the lower half of the band (pulse ticks only use the upper half)
    c.fillStyle = P.soft;
    rr(c, L.margin, by, rowW, L.bandH, 7);
    c.fill();
    const ratioAt = (b: number) => sd[b] ?? 0;
    const labels: { x: number; text: string }[] = [];
    for (let gb = bFirst; gb <= bLast; gb++) {
      const painting = !!s.picked && s.picked.has(gb);
      const d = ratioAt(gb);
      const odd = d !== common;
      if (odd || painting) {
        const x0 = xAt(Math.max(gb, row.b0));
        const x1 = xAt(Math.min(gb + 1, row.b0 + row.nb));
        c.fillStyle = painting ? P.sel : P.accent;
        c.globalAlpha = painting ? 0.3 : 0.13;
        rr(c, x0 + 1, by, Math.max(0, x1 - x0 - 2), L.bandH, 6);
        c.fill();
        c.globalAlpha = 1;
        if (painting) {
          c.strokeStyle = P.sel;
          c.lineWidth = 1.5;
          c.stroke();
        }
      }
      // named at the start of the piece and of each section, and wherever the ratio changes
      // (back to the main one too)
      const startsRun = gb === 0 || bm.sections.some((x) => x.at === gb) || ratioAt(gb - 1) !== d;
      if (startsRun && bw >= 26 && gb >= row.b0 - EPS_D)
        labels.push({ x: xAt(gb) + 4, text: `${d}:1` });
      const kEnd = Math.min(pre[gb + 1]!, row.k1);
      const dense = bw / (pre[gb + 1]! - pre[gb]!) < 3;
      // the click pattern: what this pulse gets ('usual' also covers the plain ticks)
      const ck = s.clicks;
      const heard = (j: number) => {
        if (!ck) return 'usual';
        const v = clickHeard(ck.pat, {
          beatInBar: inBar(gb),
          j,
          d,
          bar: (bm.barOf[gb] ?? 0) + ck.phase,
        });
        if (j === 0) return v && (isDown(gb) || ck.beats) ? v : null;
        return v && ck.ticks ? v : null;
      };
      for (let k = Math.max(pre[gb]!, row.k0); k < kEnd; k++) {
        const t = times[k]!;
        const x = xAt(t);
        if (dense && k !== pre[gb]) continue;
        const v = heard(k - pre[gb]!);
        const quiet = v ? 1 : 0.3;
        if (k === pre[gb]) {
          const down = isDown(gb);
          c.fillStyle = down ? P.land : P.fg;
          c.globalAlpha = (down ? 1 : 0.55) * quiet;
          c.fillRect(x - (down ? 1 : 0.75), by, down ? 2 : 1.5, L.bandH);
          if (ck && v) {
            // a beat that clicks: a head on its line
            c.globalAlpha = down ? 1 : 0.8;
            c.beginPath();
            c.arc(x, by + L.bandH - 4, 3.2, 0, Math.PI * 2);
            c.fill();
          }
        } else if (v === 'picked') {
          // a pulse picked by hand: a clear click, a clear mark
          c.fillStyle = P.accent;
          c.fillRect(x - 0.8, by, 1.6, L.bandH - 4);
          c.beginPath();
          c.arc(x, by + L.bandH - 4, 2.8, 0, Math.PI * 2);
          c.fill();
        } else {
          c.fillStyle = odd || painting ? P.fg : P.muted;
          c.globalAlpha = (odd || painting ? 0.7 : 0.6) * quiet;
          c.fillRect(x - 0.6, by, 1.2, L.bandH * 0.5);
        }
        c.globalAlpha = 1;
      }
    }
    c.fillStyle = P.accent;
    c.font = `700 10px ${MONO}`;
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    for (const l of labels) c.fillText(l.text, l.x, by + L.bandH - 3);
    // closing tick at the end of the row (red on a bar line, a short pulse tick mid-beat)
    {
      const tEnd = row.b0 + row.nb;
      const onBeat = Math.abs(tEnd - Math.round(tEnd)) < EPS_D;
      const down = onBeat && isDown(Math.round(tEnd));
      c.fillStyle = down ? P.land : P.fg;
      c.globalAlpha = down ? 1 : 0.55;
      c.fillRect(
        xAt(tEnd) - (down ? 1 : 0.75),
        by,
        down ? 2 : 1.5,
        onBeat ? L.bandH : L.bandH * 0.5,
      );
      c.globalAlpha = 1;
    }
    // a manual break is marked at the left of its row, in the accent colour
    if (row.manual) {
      c.fillStyle = P.accent;
      c.fillRect(L.margin - 3, ty + 6, 2.5, L.tileH - 12);
    }
  }

  /* ---------------- tiles */
  let a = 0;
  const ph = s.stage ? s.playhead : null;
  // in the editor the sounding group answers too (a lighter ring), so playing feels alive
  const live = s.stage ? null : s.playhead;
  for (const x of doc.items) {
    if (x.n > 0) {
      const lifted = s.lifted.has(x.id);
      const selected = s.selection.has(x.id);
      const dy = lifted ? -5 : 0;
      const t0 = times[a]!;
      const t1 = times[a + x.n]!;
      // stage: played groups fade back, the sounding one lights up
      const past = ph !== null && t1 <= ph + EPS_D;
      const sounding = ph !== null && x.kind === 'sound' && t0 <= ph + EPS_D && ph < t1 - EPS_D;
      const hidden = !!s.reveal && (t0 < s.reveal.a - EPS_D || t1 > s.reveal.b + EPS_D);
      if ((s.stage && isSpace(x)) || hidden) {
        a += x.n;
        continue;
      }
      const pop = s.pop?.id === x.id ? s.pop.alpha : 0;
      for (const seg of segments(g, a, x.n)) {
        if (!seen(seg.r)) continue;
        const p0 = xOf(g, seg.t0);
        const p1x = rowX(g.rows[seg.r]!, seg.t1);
        if (s.view?.x0 !== undefined && (p1x < s.view.x0 - 40 || p0.x > s.view.x1! + 40)) continue;
        const ty = tileY(g, seg.r) + dy;
        const X = p0.x + (seg.first ? 2 : 0);
        const W = p1x - p0.x - (seg.first ? 2 : 0) - (seg.last ? 2 : 0);
        if (lifted && x.kind !== 'rest') {
          c.save();
          c.shadowColor = 'rgba(0,0,0,.28)';
          c.shadowBlur = 14;
          c.shadowOffsetY = 6;
          c.fillStyle = isSpace(x) ? P.card : tileColor(x.n, doc.colors?.[x.id]);
          rr(c, X, ty + 2, W, L.tileH - 4, 9);
          c.fill();
          c.restore();
        }
        if (isSpace(x)) {
          c.setLineDash([4, 5]);
          c.strokeStyle = P.faint;
          c.lineWidth = 1.5;
          rr(c, X + 1, ty + 5, W - 2, L.tileH - 10, 9);
          c.stroke();
          c.setLineDash([]);
          if (seg.first && W > 70) {
            c.fillStyle = P.muted;
            c.font = `14px ${BODY}`;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            const empty = doc.items.length === 1 && !!s.invite;
            const words = empty && c.measureText(s.invite!).width < W - 16 ? s.invite! : null;
            c.fillText(words ?? `open ${x.n}`, X + W / 2, ty + L.tileH / 2);
          }
          continue;
        }
        if (x.kind === 'rest') {
          // Silence is simply empty time: nothing is drawn unless it is being handled.
          if (selected || lifted || s.focusedId === x.id) {
            c.fillStyle = P.sel;
            c.globalAlpha = 0.08;
            rr(c, X, ty + 3, W, L.tileH - 6, 9);
            c.fill();
            c.globalAlpha = 1;
          }
        } else {
          const col = tileColor(x.n, doc.colors?.[x.id]);
          const boom = !!doc.accents?.[x.id];
          c.fillStyle = col;
          if (boom && !s.noClear) {
            // an accent ("boom") glows a little in its own colour, as if struck
            c.save();
            c.shadowColor = col;
            c.shadowBlur = 12;
            rr(c, X, ty + 2, W, L.tileH - 4, 9);
            c.fill();
            c.restore();
          }
          rr(c, X, ty + 2, W, L.tileH - 4, 9);
          c.fill();
          if (!s.noClear && W > 6) {
            // a little light from above and weight below, so a tile reads as a solid thing
            const sheen = c.createLinearGradient(0, ty + 2, 0, ty + L.tileH - 2);
            sheen.addColorStop(0, 'rgba(255,255,255,0.16)');
            sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
            sheen.addColorStop(0.8, 'rgba(0,0,0,0)');
            sheen.addColorStop(1, 'rgba(0,0,0,0.14)');
            c.fillStyle = sheen;
            c.fill();
          }
          if (s.sweep != null) {
            // completed: a light passes over the phrase from its first group to the 1
            const u = (t0 + t1) / 2 / g.grid.NB;
            const near = Math.max(0, 1 - Math.abs(s.sweep * 1.3 - 0.15 - u) / 0.16);
            if (near > 0) {
              c.fillStyle = '#ffffff';
              c.globalAlpha = 0.42 * near;
              c.fill();
              c.globalAlpha = 1;
            }
          }
        }
        if (selected) {
          c.strokeStyle = P.sel;
          c.lineWidth = 3;
          rr(c, X - 1.5, ty + 0.5, W + 3, L.tileH - 1, 10);
          c.stroke();
        }
        if (s.focusedId === x.id && !selected) {
          c.setLineDash([2, 3]);
          c.strokeStyle = P.sel;
          c.lineWidth = 2;
          rr(c, X - 1.5, ty + 0.5, W + 3, L.tileH - 1, 10);
          c.stroke();
          c.setLineDash([]);
        }
        if (s.flash.alpha > 0 && s.flash.ids.has(x.id)) {
          c.strokeStyle = P.warn;
          c.lineWidth = 3;
          c.globalAlpha = s.flash.alpha;
          rr(c, X - 1, ty + 1, W + 2, L.tileH - 2, 10);
          c.stroke();
          c.globalAlpha = 1;
        }
        let numRight = X;
        const showRestNumber = selected || lifted || s.focusedId === x.id;
        const chord = seg.first && x.kind === 'sound' ? doc.chords?.[x.id] : undefined;
        // a chord that does not fit beside the size number takes the whole tile (the colour and
        // the width still tell the size)
        const chordAlone = !!chord && !chordFits(c, chord, W - (W > 26 ? 8 : 4) - 22);
        if (W > 15 && (x.kind !== 'rest' || showRestNumber) && !chordAlone) {
          c.fillStyle = x.kind === 'rest' ? P.muted : inkFor(tileColor(x.n, doc.colors?.[x.id]));
          c.globalAlpha = seg.first ? 1 : 0.6;
          c.font = `${x.kind === 'sound' && doc.accents?.[x.id] ? 800 : 600} ${W > 26 ? 16 : 12}px ${MONO}`;
          c.textAlign = 'left';
          c.textBaseline = 'middle';
          // a start-repeat sign over the tile's beginning (inside a row; at a row's start it
          // stands in the gutter) pushes the number past its dots
          const signHere =
            Math.abs(seg.t0 - g.rows[seg.r]!.b0) > EPS_D &&
            (doc.meter.repeatStarts ?? []).some((t) => Math.abs(t - seg.t0) < EPS_D);
          // and one at its end (inside a row) leaves a narrow tile's number at its very left
          const row = g.rows[seg.r]!;
          const endHere =
            !signHere &&
            W <= 26 &&
            Math.abs(seg.t1 - row.b0 - row.nb) > EPS_D &&
            (doc.meter.repeatEnds ?? []).some((e) => Math.abs(e.at - seg.t1) < EPS_D);
          const lx = X + (signHere ? (W > 26 ? 12 : 9) : endHere ? 2 : W > 26 ? 8 : 4);
          c.fillText(seg.first ? String(x.n) : `…${x.n}`, lx, ty + L.tileH / 2);
          c.globalAlpha = 1;
          numRight = lx + c.measureText(seg.first ? String(x.n) : `…${x.n}`).width;
        }
        if (x.kind === 'sound' && doc.accents?.[x.id])
          drawAccent(c, x.n, doc.colors?.[x.id], X, W, ty, seg.first, chord ? X + W : numRight);
        if (chord) drawChord(c, chord, chordAlone ? X + 3 : numRight + 6, X + W - 3, X + W / 2, ty);
        if (s.grips === x.id) {
          const drawGrip = (gx: number, on: boolean) => {
            c.fillStyle = P.sel;
            rr(c, gx - 3, ty + L.tileH / 2 - 14, 6, 28, 3);
            c.fill();
            c.strokeStyle = P.card;
            c.lineWidth = on ? 2 : 1.5;
            c.stroke();
          };
          if (seg.first) drawGrip(X + 1, s.activeGrip === 'start');
          if (seg.last) drawGrip(X + W - 1, s.activeGrip === 'end');
        }
        if (past && x.kind === 'sound') {
          // a veil in the bed's colour, so the played group fades back
          c.fillStyle = P.soft;
          c.globalAlpha = 0.68;
          rr(c, X, ty + 2, W, L.tileH - 4, 9);
          c.fill();
          c.globalAlpha = 1;
        }
        if (pop > 0) {
          // its entrance: a ring that thins and fades
          c.strokeStyle = P.fg;
          c.globalAlpha = pop;
          c.lineWidth = 1.5 + 4 * pop;
          rr(c, X - 2 - 3 * pop, ty - 3 * pop, W + 4 + 6 * pop, L.tileH + 6 * pop, 11);
          c.stroke();
          c.globalAlpha = 1;
        }
        if (live !== null && x.kind === 'sound' && t0 <= live + EPS_D && live < t1 - EPS_D) {
          const hit = Math.max(0, 1 - (live - t0) / ONSET_BEATS);
          c.strokeStyle = P.fg;
          c.globalAlpha = 0.55 + 0.45 * hit;
          c.lineWidth = 1.5 + 2 * hit;
          rr(c, X - 1.5 - hit, ty + 0.5 - hit, W + 3 + 2 * hit, L.tileH - 1 + 2 * hit, 10.5);
          c.stroke();
          c.globalAlpha = 1;
        }
        if (sounding) {
          const hit = Math.max(0, 1 - (ph - t0) / ONSET_BEATS);
          c.strokeStyle = P.fg;
          c.lineWidth = 2.5 + 2.5 * hit;
          rr(c, X - 2, ty, W + 4, L.tileH, 11);
          c.stroke();
        }
      }
    }
    a += x.n;
  }

  /* ---------------- one line: where the rows view breaks its rows by hand (a small ↵) */
  if (g.line && !s.stage && !s.noKnobs && doc.meter.breaks?.length) {
    const row = g.rows[0]!;
    const y = tileY(g, 0) - 1.5;
    c.strokeStyle = P.accent;
    c.lineWidth = 1.5;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (const t of doc.meter.breaks) {
      const x = rowX(row, t) - 2;
      c.beginPath();
      c.moveTo(x, y - 6);
      c.lineTo(x, y);
      c.lineTo(x - 5.5, y);
      c.moveTo(x - 3.25, y - 2.25);
      c.lineTo(x - 5.5, y);
      c.lineTo(x - 3.25, y + 2.25);
      c.stroke();
    }
  }

  /* ---------------- handles */
  if (s.showHandles) {
    const maxD = Math.max(...sd);
    // the selected group's grips replace the handles on its own edges
    const gi = s.grips ? doc.items.findIndex((y) => y.id === s.grips) : -1;
    const gs0 = gi >= 0 ? startOf(doc.items, gi) : -1;
    const ge0 = gi >= 0 ? gs0 + doc.items[gi]!.n : -1;
    for (const b of boundaries(doc.items)) {
      if (b.slot <= 0 || b.slot >= g.grid.TS) continue;
      if (b.slot === gs0 || b.slot === ge0) continue;
      const on0 = s.activeBoundary === b.key || s.hoverBoundary === b.key;
      if (s.armed && !on0) {
        const near = [doc.items[b.i], b.kind === 'line' ? doc.items[b.i + 1] : undefined];
        if (!near.some((x) => x && s.armed!.has(x.id))) continue;
      }
      const p = xOf(g, g.grid.times[b.slot]!);
      const ty = tileY(g, p.r);
      const on = s.activeBoundary === b.key || s.hoverBoundary === b.key;
      if (b.kind === 'line') {
        if (!on && (g.rows[p.r]!.pw ?? g.rows[p.r]!.bw) / maxD < 9) continue;
        // at rest a line's handle is a slim, quiet mark (a row of them was louder than the
        // tiles); it takes its full size under the pointer or the finger
        c.fillStyle = on ? P.fg : P.card;
        if (on) rr(c, p.x - 3.5, ty + L.tileH / 2 - 12, 7, 24, 3.5);
        else rr(c, p.x - 2.5, ty + L.tileH / 2 - 9, 5, 18, 2.5);
        c.fill();
        c.strokeStyle = on ? P.fg : P.muted;
        c.globalAlpha = on ? 1 : 0.55;
        c.lineWidth = 1;
        c.stroke();
        c.globalAlpha = 1;
      } else {
        c.fillStyle = P.accent;
        c.globalAlpha = on ? 1 : 0.9;
        rr(c, p.x - 5, ty + L.tileH / 2 - 15, 10, 30, 5);
        c.fill();
        c.globalAlpha = 1;
        c.fillStyle = P.accentInk;
        c.font = `bold 11px ${BODY}`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(b.kind === 'edgeR' ? '›' : '‹', p.x, ty + L.tileH / 2);
      }
    }
  }

  /* ---------------- range, caret and playhead */
  const TSp = g.grid.TS;
  /** x and row of a pulse; at a row boundary the end of a range belongs to the row above. */
  const pulseAt = (k: number, attachLeft: boolean) => {
    const t = g.grid.times[E_clamp(k, 0, TSp)]!;
    const startsRow = rowStartingAt(g, t);
    if (attachLeft && startsRow > 0) return { x: rowEndX(g, startsRow - 1), r: startsRow - 1 };
    if (t >= g.grid.NB) return { x: rowEndX(g, g.R - 1), r: g.R - 1 };
    return xOf(g, t);
  };
  if (doc.meter.mutes?.length) {
    // muted stretches (nothing sounds there): a veil of the bed's colour over the tiles,
    // hatched, with a thin line along the top
    for (const m of doc.meter.mutes) {
      for (let r = 0; r < g.R; r++) {
        const row = g.rows[r]!;
        const a = Math.max(m.a, row.b0);
        const b = Math.min(m.b, row.b0 + row.nb);
        if (b <= a) continue;
        const x0 = rowX(row, a);
        const x1 = rowX(row, b);
        const y0 = tileY(g, r) - 3;
        const h = L.tileH + 6;
        c.save();
        c.fillStyle = P.card;
        c.globalAlpha = 0.45;
        c.fillRect(x0, y0, x1 - x0, h);
        c.beginPath();
        c.rect(x0, y0, x1 - x0, h);
        c.clip();
        c.strokeStyle = P.muted;
        c.globalAlpha = 0.35;
        c.lineWidth = 1;
        c.beginPath();
        for (let x = x0 - h; x < x1; x += 7) {
          c.moveTo(x, y0 + h);
          c.lineTo(x + h, y0);
        }
        c.stroke();
        c.restore();
        c.fillStyle = P.muted;
        c.fillRect(x0, y0, x1 - x0, 2);
      }
    }
  }
  if (s.doomed) {
    // the bars a "Delete bar" would take away: a red wash from the numbers down to the band
    for (let r = 0; r < g.R; r++) {
      const row = g.rows[r]!;
      const a = Math.max(s.doomed.t0, row.b0);
      const b = Math.min(s.doomed.t1, row.b0 + row.nb);
      if (b <= a) continue;
      const x0 = rowX(row, a);
      const x1 = rowX(row, b);
      const top = rowTop(g, r);
      const h = tileY(g, r) + L.tileH + 8 - top;
      c.fillStyle = P.land;
      c.globalAlpha = 0.16;
      c.fillRect(x0, top, x1 - x0, h);
      c.globalAlpha = 0.9;
      c.fillRect(x0, top, x1 - x0, 2);
      c.fillRect(x0, top + h - 2, x1 - x0, 2);
      c.globalAlpha = 1;
    }
  }
  if (s.swapA) {
    // the stretch waiting to be swapped: a dashed outline round it, row by row, faintly tinted
    for (let r = 0; r < g.R; r++) {
      const row = g.rows[r]!;
      const a = Math.max(s.swapA.t0, row.b0);
      const b = Math.min(s.swapA.t1, row.b0 + row.nb);
      if (b <= a + 1e-9) continue;
      const x0 = rowX(row, a);
      const x1 = rowX(row, b);
      const ty = tileY(g, r);
      c.fillStyle = P.sel;
      c.globalAlpha = 0.1;
      c.fillRect(x0, ty - 5, x1 - x0, L.tileH + 10);
      c.globalAlpha = 1;
      c.strokeStyle = P.sel;
      c.lineWidth = 2;
      c.setLineDash([5, 4]);
      rr(c, x0 - 1, ty - 5, x1 - x0 + 2, L.tileH + 10, 10);
      c.stroke();
      c.setLineDash([]);
    }
  }
  if (s.range) {
    // a translucent band over the selected pulses, row by row, with clear edges
    for (const seg of segments(g, s.range.a, s.range.b - s.range.a)) {
      const x0 = xOf(g, seg.t0).x;
      const x1 = rowX(g.rows[seg.r]!, seg.t1);
      const ty = tileY(g, seg.r);
      c.fillStyle = P.sel;
      c.globalAlpha = 0.16;
      c.fillRect(x0, ty - 4, x1 - x0, L.tileH + 8);
      c.globalAlpha = 1;
      if (seg.first) c.fillRect(x0 - 1, ty - 6, 2, L.tileH + 12);
      if (seg.last) c.fillRect(x1 - 1, ty - 6, 2, L.tileH + 12);
    }
    if (!s.noKnobs) {
      knob(c, g, handlePos(g, s.range.a, false), P);
      knob(c, g, handlePos(g, s.range.b, true), P);
    }
  } else if (s.cursor !== null && s.selection.size === 0) {
    const k = s.cursor;
    // a caret where one row ends and the next begins is shown at both: the end of the row above
    // and the start of the row below (the same place in time)
    const t = g.grid.times[E_clamp(k, 0, TSp)]!;
    const both = k > 0 && k < TSp && rowStartingAt(g, t) > 0;
    const ends = both ? [false, true] : [k >= TSp];
    for (const attachLeft of ends) {
      const p = pulseAt(k, attachLeft);
      const ty = tileY(g, p.r);
      c.fillStyle = P.sel;
      c.fillRect(p.x - 1.5, ty - 6, 3, L.tileH + 12);
      // small caps top and bottom, like a text caret
      c.fillRect(p.x - 4.5, ty - 7, 9, 2.5);
      c.fillRect(p.x - 4.5, ty + L.tileH + 4.5, 9, 2.5);
      if (!s.noKnobs) knob(c, g, handlePos(g, k, attachLeft), P);
    }
  }
  /* ---------------- metric modulation: section markers and the main tempo's ghost grid */
  const mainBar = doc.meter.beatsPerCycle;
  // named in the lane above the row, so the beat numbers under them stay readable: a modulation
  // as an amber pill with its equation, a change of metre as the new bars ("5+5+4")
  if (g.lane && (bm.sections.length > 1 || doc.meter.bars)) {
    bm.sections.forEach((sec, si) => {
      const p = xOf(g, sec.at);
      const y = blockTop(g, p.r);
      const modulation = sec.from !== sec.to;
      const bars = patternLabel(sec.pattern);
      const tempo =
        modulation && s.mainTempo ? ` · ♩=${Math.round((s.mainTempo / sec.scale) * 10) / 10}` : '';
      const label = modulation ? `${sec.from}:1 = ${sec.to}:1${tempo}` : bars;
      c.font = `700 11px ${MONO}`;
      const w = c.measureText(label).width + 12;
      const fx = Math.min(p.x, g.w - w - 2);
      if (modulation) {
        c.fillStyle = P.warn;
        rr(c, fx, y + 1, w, 15, 4);
        c.fill();
        c.fillStyle = P.card;
      } else {
        c.fillStyle = P.card;
        rr(c, fx, y + 1, w, 15, 4);
        c.fill();
        c.strokeStyle = P.fg;
        c.lineWidth = 1.2;
        rr(c, fx + 0.6, y + 1.6, w - 1.2, 13.8, 4);
        c.stroke();
        c.fillStyle = P.fg;
      }
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      c.fillText(label, fx + 6, y + 9);
      // a modulation that also changes the bars says so after its equation
      const prev = bm.sections[si - 1];
      if (modulation && prev && bars !== patternLabel(prev.pattern)) {
        c.fillStyle = P.muted;
        c.fillText(bars, fx + w + 6, y + 9);
      }
    });
  }
  if (bm.sections.some((x) => x.scale !== 1)) {
    // inside a modulated section, show where the main tempo's beats fall: bar lines as a dashed
    // red line through the tiles, other beats as small ticks under the band
    for (let r = 0; r < g.R; r++) {
      const row = g.rows[r]!;
      if (bm.sections[sectionAt(doc.meter, row.b0)]!.scale === 1) continue;
      const m0 = toMain(doc.meter, row.b0);
      const m1 = toMain(doc.meter, row.b0 + row.nb);
      const ty = tileY(g, r);
      const by = ty + L.tileH + L.bandGap;
      for (let M = Math.ceil(m0 - 1e-9); M <= m1 + 1e-9; M++) {
        const t = fromMain(doc.meter, M);
        if (t < row.b0 - 1e-9 || t > row.b0 + row.nb + 1e-9) continue;
        const x = rowX(row, t);
        const down = M % mainBar === 0;
        c.fillStyle = down ? P.land : P.muted;
        c.globalAlpha = down ? 0.75 : 0.6;
        if (down) {
          for (let y = ty - 2; y < ty + L.tileH + 2; y += 6) c.fillRect(x - 0.75, y, 1.5, 3);
          c.beginPath();
          c.moveTo(x - 4, by + L.bandH + 6);
          c.lineTo(x + 4, by + L.bandH + 6);
          c.lineTo(x, by + L.bandH);
          c.closePath();
          c.fill();
        } else c.fillRect(x - 0.6, by + L.bandH + 1, 1.2, 5);
        c.globalAlpha = 1;
      }
    }
  }

  /* ---------------- where Play starts, when it is not the top */
  if (s.playStart != null && s.playStart > EPS_D && s.playStart < g.grid.NB - EPS_D) {
    const p = xOf(g, s.playStart);
    const top = rowTop(g, p.r);
    const ty = tileY(g, p.r);
    c.fillStyle = P.accent;
    c.globalAlpha = 0.85;
    c.fillRect(p.x - 1, top + 19, 2, ty + L.tileH + 4 - top - 19);
    c.globalAlpha = 1;
    c.beginPath();
    // beside the beat's number, not on it
    c.fillRect(p.x - 1, top + 15, 2, 4);
    c.moveTo(p.x + 7, top + 4);
    c.lineTo(p.x + 16, top + 10);
    c.lineTo(p.x + 7, top + 16);
    c.closePath();
    c.fill();
  }

  /* ---------------- phrase marks: a line and a flag (with the mark's name, if it has one) */
  // in the score's ink, so they never read as a tile's colour
  const marks = doc.meter.marks ?? [];
  const shown = (t: number) => !s.reveal || (t >= s.reveal.a - EPS_D && t < s.reveal.b - EPS_D);
  marks.forEach((t, i) => {
    if (!shown(t)) return;
    const p = xOf(g, Math.min(t, g.grid.NB - 1e-6));
    const top = rowTop(g, p.r);
    const ty = tileY(g, p.r);
    const onBeat = Math.abs(t - Math.round(t)) < EPS_D;
    // on a beat the line starts under the beat number, so the number stays readable
    const lineTop = onBeat ? top + 17 : top + 2;
    c.fillStyle = P.fg;
    c.globalAlpha = 0.55;
    c.fillRect(p.x - 0.75, lineTop, 1.5, ty - lineTop + L.tileH + 2);
    c.globalAlpha = 1;
    // the flag starts after the beat's number when on a beat
    const fx = p.x + (onBeat ? 10 : 0);
    const name = doc.meter.markNames?.[i] ?? '';
    if (!name) {
      c.beginPath();
      c.moveTo(fx, top + 3);
      c.lineTo(fx + 9, top + 8);
      c.lineTo(fx, top + 13);
      c.closePath();
      c.fill();
      return;
    }
    // a named mark: its name on the line above the beat numbers, never over them, joined to
    // the mark's line by a short stem
    c.font = `700 11px ${BODY}`;
    const label = fitText(c, name, 180);
    const w = c.measureText(label).width + 12;
    const ny = top - g.names[p.r]! + 2;
    const nx = Math.min(p.x - 1, rowEndX(g, p.r) + L.margin - 2 - w);
    c.globalAlpha = 0.55;
    // the stem stops above a beat's number, so the number stays clear
    const stemEnd = onBeat ? top - 1 : lineTop;
    c.fillRect(p.x - 0.75, ny + 15, 1.5, stemEnd - ny - 15);
    c.globalAlpha = 1;
    rr(c, nx, ny, w, 15, 4);
    c.fill();
    c.fillStyle = P.card;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText(label, nx + 6, ny + 8);
  });

  drawStaff(
    c,
    g,
    {
      doc,
      selection: s.selection,
      playhead: s.playhead,
      reveal: s.reveal ?? null,
      view: s.view ?? null,
      guides: s.staffGuides ?? 'pulses',
    },
    P,
  );
  drawMelody(
    c,
    g,
    {
      doc,
      playhead: s.playhead,
      range: s.range ?? null,
      cursor: s.melodyCursor ?? null,
      reveal: s.reveal ?? null,
      view: s.view ?? null,
      onFont: s.onFont,
    },
    P,
  );
  drawTotals(c, g, doc, P, s.reveal ?? null);
  if (g.above.length || g.below.length) drawLayerStrips(c, g, s, P);
  if (s.outline?.length) drawOutline(c, g, s.outline, (doc.meter.totals ?? []).length, P);

  drawForm(c, g, doc, P);
  if (g.ghost) drawArrival(c, g, s, P);
  for (const t of doc.meter.arrivals ?? []) {
    if (s.reveal && t > s.reveal.b + EPS_D) continue;
    const p = xOf(g, t);
    if (s.view && (blockTop(g, p.r) - 40 > s.view.y1 || blockTop(g, p.r + 1) + 40 < s.view.y0))
      continue;
    const near = s.playhead !== null && s.playhead >= t - EPS_D && s.playhead < t + 0.25;
    arrivalMark(c, g, p.r, p.x, near, P);
  }

  if (s.loop && s.playhead !== null) {
    // the practice loop: a bracket over the number row at both ends
    for (const [t, dir] of [
      [s.loop.a, 1],
      [s.loop.b, -1],
    ] as const) {
      const p = dir === 1 ? xOf(g, Math.min(t, g.grid.NB - 1e-6)) : endPoint(g, t);
      const ty = tileY(g, p.r);
      c.fillStyle = P.accent;
      c.fillRect(p.x - 1, ty - 10, 2, L.tileH + 20);
      c.fillRect(dir === 1 ? p.x : p.x - 8, ty - 10, 8, 2);
      c.fillRect(dir === 1 ? p.x : p.x - 8, ty + L.tileH + 8, 8, 2);
    }
  }

  if (s.playhead !== null) {
    // a playhead on the very end (the landing) stays on the last row, in the downbeat red
    const end = s.playhead >= g.grid.NB - EPS_D;
    const p = end ? { x: rowEndX(g, g.R - 1), r: g.R - 1 } : xOf(g, s.playhead);
    const ty = tileY(g, p.r);
    const w = s.stage ? (end ? 5 : 3) : 2;
    c.fillStyle = end && s.stage ? P.land : P.fg;
    c.fillRect(p.x - w / 2, ty - (s.stage ? 8 : 4), w, L.tileH + (s.stage ? 16 : 8));
  }
}

/**
 * The other layers of tiles (engine/layers.ts) as strips, each in its place around the layer in
 * focus: a quiet bed, the layer's own pulse ticks under it (beat ticks taller, bar lines red), its
 * tiles in their colours with their sizes, the one sounding now ringed. A muted layer is faint.
 * A small number in the left gutter says which layer it is; a tap there or on the strip puts
 * that layer in focus (Score.tsx).
 */
function drawLayerStrips(c: CanvasRenderingContext2D, g: Geo, s: DrawState, P: Palette): void {
  const doc = s.doc;
  const layers = layersOf(doc);
  const bm = barMap(doc.meter);
  for (const k of [...g.above, ...g.below]) {
    const view = layerView(doc, k);
    const vg = buildGrid(view.meter);
    const onsets = layerOnsets(view);
    const muted = !!layers[k]?.muted;
    for (let r = 0; r < g.R; r++) {
      if (s.view && (blockTop(g, r) - 40 > s.view.y1 || blockTop(g, r + 1) + 40 < s.view.y0))
        continue;
      const y = stripY(g, r, k)!;
      const row = g.rows[r]!;
      const end = row.b0 + row.nb;
      const xa = rowX(row, row.b0);
      const xb = rowX(row, end);
      c.globalAlpha = 1;
      c.fillStyle = P.soft;
      rr(c, xa, y, xb - xa, STRIP_TILE, 6);
      c.fill();
      // its pulses: a tick under the strip where each begins
      const k0 = ceilPulse(vg, row.b0 - EPS_D);
      const dense = (row.pw ?? row.bw) / Math.max(...view.meter.subdivision) < 3;
      for (let p = k0; p <= vg.TS && vg.times[p]! <= end + EPS_D; p++) {
        const t = vg.times[p]!;
        const onBeat = Math.abs(t - Math.round(t)) < EPS_D;
        if (!onBeat && dense) continue;
        const b = Math.round(t);
        const bar = onBeat && (b >= bm.NB || (bm.beatInBar[b] ?? 0) === 0);
        c.fillStyle = bar ? P.land : onBeat ? P.muted : P.faint;
        const x = rowX(row, t);
        c.fillRect(x - 0.5, y + STRIP_TILE + 1, 1, bar ? 5 : onBeat ? 4 : 2.5);
      }
      c.globalAlpha = muted ? 0.3 : 0.92;
      for (const o of onsets) {
        if (o.t1 <= row.b0 + EPS_D || o.t0 >= end - EPS_D) continue;
        const x0 = rowX(row, Math.max(o.t0, row.b0));
        const x1 = rowX(row, Math.min(o.t1, end));
        const col = tileColor(o.n, view.colors?.[o.id]);
        c.fillStyle = col;
        rr(c, x0 + 1, y, Math.max(2, x1 - x0 - 2), STRIP_TILE, 5);
        c.fill();
        if (o.t0 >= row.b0 - EPS_D && x1 - x0 >= 14) {
          c.fillStyle = inkFor(col);
          c.font = `600 11px ${MONO}`;
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText(String(o.n), x0 + Math.min(x1 - x0, 28) / 2, y + STRIP_TILE / 2 + 0.5);
        }
        if (s.playhead !== null && s.playhead >= o.t0 - EPS_D && s.playhead < o.t1 - EPS_D) {
          c.globalAlpha = 1;
          c.strokeStyle = P.fg;
          c.lineWidth = 1.5;
          rr(c, x0 + 1, y, Math.max(2, x1 - x0 - 2), STRIP_TILE, 5);
          c.stroke();
          c.globalAlpha = muted ? 0.3 : 0.92;
        }
      }
      c.globalAlpha = 1;
      // which layer this is, in the gutter
      c.fillStyle = P.faint;
      c.font = `600 10px ${MONO}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(k + 1), L.margin / 2, y + STRIP_TILE / 2 + 0.5);
    }
  }
  // the layer in focus says its number too, in the accent colour
  const f = focusOf(doc);
  c.fillStyle = P.accent;
  c.font = `700 10px ${MONO}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (let r = 0; r < g.R; r++) c.fillText(String(f + 1), L.margin / 2, tileY(g, r) + L.tileH / 2);
  c.textBaseline = 'alphabetic';
}

/**
 * The arrival on the 1 after the piece (`Doc.arrival`, user request: the 1 a phrase lands on is a
 * moment, not a tile): after the last row's end, the next bar's first beat (or its whole bar) as
 * a faint outline with faint numbers and ticks, and on the 1 a red line through the tiles with a
 * round head (a stroke with no length) and the "1" in a red disc.
 */
function drawArrival(c: CanvasRenderingContext2D, g: Geo, s: DrawState, P: Palette): void {
  const gh = g.ghost!;
  const { r, x0, x1, beats } = gh;
  if (s.view && (blockTop(g, r) - 40 > s.view.y1 || blockTop(g, r + 1) + 40 < s.view.y0)) return;
  const sd = s.doc.meter.subdivision;
  const bm = barMap(s.doc.meter);
  const top = rowTop(g, r);
  const ty = tileY(g, r);
  const by = bandY(g, r);
  const bw = (x1 - x0) / beats;
  // what comes after: an outline only, for the bed and the band
  c.save();
  c.setLineDash([3, 4]);
  c.lineWidth = 1;
  c.strokeStyle = P.faint;
  c.globalAlpha = 0.7;
  rr(c, x0 + 4, ty + 0.5, Math.max(0, x1 - x0 - 4.5), L.tileH - 1, 12);
  c.stroke();
  rr(c, x0 + 4, by + 0.5, Math.max(0, x1 - x0 - 4.5), L.bandH - 1, 7);
  c.stroke();
  c.restore();
  // its beats: numbers and ticks, faint (the 1 is drawn below)
  c.textBaseline = 'alphabetic';
  c.textAlign = 'center';
  for (let i = 0; i < beats; i++) {
    const x = x0 + i * bw;
    const d = Math.max(1, sd[i] ?? 1);
    if (i > 0) {
      c.globalAlpha = 0.4;
      c.fillStyle = P.muted;
      c.font = `500 ${bw >= 24 ? 13 : 11}px ${MONO}`;
      if (bw >= 15) c.fillText(String((bm.beatInBar[i] ?? i) + 1), x, top + 14);
      c.fillStyle = P.faint;
      c.fillRect(x - 0.6, ty + 6, 1.2, L.tileH - 12);
      c.fillRect(x - 0.6, by + 2, 1.2, L.bandH - 4);
    }
    c.globalAlpha = 0.35;
    c.fillStyle = P.muted;
    if (bw / d >= 3)
      for (let j = 1; j < d; j++) c.fillRect(x + (j * bw) / d - 0.6, by + 2, 1.2, L.bandH * 0.4);
  }
  c.globalAlpha = 1;
  arrivalMark(c, g, r, x0, s.playhead !== null && s.playhead >= g.grid.NB - EPS_D, P);
}

/**
 * The mark of an arrival on a 1 at x in row r: a red disc with "1" in the number row, a line
 * through the tiles and the band, a round head (a stroke with no length) ringed in the card
 * colour; with a glow while it sounds (`landed`).
 */
function arrivalMark(
  c: CanvasRenderingContext2D,
  g: Geo,
  r: number,
  x0: number,
  landed: boolean,
  P: Palette,
): void {
  const top = rowTop(g, r);
  const ty = tileY(g, r);
  const by = bandY(g, r);
  const mid = ty + L.tileH / 2;
  c.textBaseline = 'alphabetic';
  c.textAlign = 'center';
  c.fillStyle = P.land;
  c.beginPath();
  c.arc(x0, top + 9.5, 8.5, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = P.card;
  c.font = `700 11px ${MONO}`;
  c.fillText('1', x0, top + 13.5);
  c.fillStyle = P.land;
  rr(c, x0 - 1.5, ty - 3, 3, by + L.bandH - ty + 3, 1.5);
  c.fill();
  if (landed) {
    // landed (the stage holds the end for a moment): a glow round the head
    c.globalAlpha = 0.3;
    c.beginPath();
    c.arc(x0, mid, 17, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 1;
  }
  c.beginPath();
  c.arc(x0, mid, 7, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = P.card;
  c.lineWidth = 2;
  c.stroke();
}

/** Text cut to a width with an ellipsis. */
function fitText(c: CanvasRenderingContext2D, text: string, max: number): string {
  if (c.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && c.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/**
 * Totals: a bracket under the band over a run of groups, open towards the tiles, with how many
 * pulses it holds in the middle. Inner totals sit closer to the score, the ones holding them
 * further down (geometry gives each its level).
 */
function drawTotals(
  c: CanvasRenderingContext2D,
  g: Geo,
  doc: Doc,
  P: Palette,
  reveal: { a: number; b: number } | null,
): void {
  const totals = doc.meter.totals ?? [];
  totals.forEach((v, i) => {
    // in a build, a total appears once everything under it has
    if (reveal && (v.a < reveal.a - EPS_D || v.b > reveal.b + EPS_D)) return;
    const pulses = Math.round(
      g.grid.times.findIndex((t) => Math.abs(t - v.b) < EPS_D) -
        g.grid.times.findIndex((t) => Math.abs(t - v.a) < EPS_D),
    );
    const lv = g.totalLevels[i] ?? 0;
    const ra = rowOf(g, v.a);
    const rb = rowOf(g, v.b - 1e-6);
    // the label goes in the middle of the longest piece of the bracket
    let best = { r: ra, x0: 0, x1: 0 };
    for (let r = ra; r <= rb; r++) {
      const row = g.rows[r]!;
      const t0 = Math.max(v.a, row.b0);
      const t1 = Math.min(v.b, row.b0 + row.nb);
      const x0 = rowX(row, t0) + (r === ra ? 3 : 0);
      const x1 = rowX(row, t1) - (r === rb ? 3 : 0);
      const y = totalsY(g, r) + lv * TOTAL_H;
      const mid = y + 9;
      c.fillStyle = P.fg;
      c.globalAlpha = 0.6;
      c.fillRect(x0, mid - 0.75, x1 - x0, 1.5);
      if (r === ra) c.fillRect(x0, y + 1, 1.5, mid - y - 0.25);
      if (r === rb) c.fillRect(x1 - 1.5, y + 1, 1.5, mid - y - 0.25);
      c.globalAlpha = 1;
      if (x1 - x0 > best.x1 - best.x0) best = { r, x0, x1 };
    }
    const label = String(pulses);
    c.font = `700 11px ${MONO}`;
    const w = c.measureText(label).width + 10;
    const cx = (best.x0 + best.x1) / 2;
    const y = totalsY(g, best.r) + lv * TOTAL_H + 9;
    // a gap in the line, in the card's colour, holds the number
    c.fillStyle = P.card;
    rr(c, cx - w / 2, y - 7.5, w, 15, 5);
    c.fill();
    c.fillStyle = P.fg;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(label, cx, y + 0.5);
  });
}

/**
 * The outline: a dashed bracket under the band for every statement (lighter for a korvai's yati),
 * and at its end, where it lands ("2 before 1"; the accent when it lands on a 1).
 */
function drawOutline(
  c: CanvasRenderingContext2D,
  g: Geo,
  marks: readonly OutlineMark[],
  first: number,
  P: Palette,
): void {
  marks.forEach((m, i) => {
    const lv = g.totalLevels[first + i] ?? 0;
    const ra = rowOf(g, m.a);
    const rb = rowOf(g, m.b - 1e-6);
    c.save();
    c.strokeStyle = P.sel;
    c.lineWidth = 1.5;
    c.globalAlpha = m.yati ? 0.45 : 0.85;
    for (let r = ra; r <= rb; r++) {
      const row = g.rows[r]!;
      const t0 = Math.max(m.a, row.b0);
      const t1 = Math.min(m.b, row.b0 + row.nb);
      const x0 = rowX(row, t0) + (r === ra ? 2 : 0);
      const x1 = rowX(row, t1) - (r === rb ? 2 : 0);
      const y = totalsY(g, r) + lv * TOTAL_H;
      const mid = y + 9;
      c.setLineDash(m.yati ? [2, 3] : [5, 3]);
      c.beginPath();
      c.moveTo(x0, mid);
      c.lineTo(x1, mid);
      c.stroke();
      c.setLineDash([]);
      c.beginPath();
      if (r === ra) {
        c.moveTo(x0, y + 2);
        c.lineTo(x0, mid);
      }
      if (r === rb) {
        c.moveTo(x1, y + 2);
        c.lineTo(x1, mid + 4);
      }
      c.stroke();
    }
    c.restore();
    if (!m.label) return;
    // where it lands, at its end: a pill in the card's colour over the line
    const row = g.rows[rb]!;
    const xe = rowX(row, m.b) - 2;
    const y = totalsY(g, rb) + lv * TOTAL_H + 9;
    c.font = `700 10px ${MONO}`;
    const w = c.measureText(m.label).width + 8;
    const x = Math.max(L.margin, xe - w - 3);
    c.fillStyle = P.card;
    rr(c, x, y - 7, w, 14, 5);
    c.fill();
    c.fillStyle = m.label === 'on 1' ? P.land : P.sel;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText(m.label, x + 4, y + 0.5);
  });
}

/** Where an end-type sign at time t sits: at the end of the row before when t starts a row. */
export function endPoint(g: Geo, t: number): { x: number; r: number } {
  const r = rowOf(g, t - 1e-6);
  const row = g.rows[r]!;
  return { x: rowX(row, t), r };
}

/**
 * Repeat signs through the tiles (thick and thin bar with two dots, drawn over a card-coloured
 * halo so they read on any tile), "×3" counts and ending brackets in the lane above the rows.
 */
function drawForm(c: CanvasRenderingContext2D, g: Geo, doc: Doc, P: Palette): void {
  const { repeatStarts = [], repeatEnds = [], voltas = [] } = doc.meter;
  // At a row's edge the sign stands in the row's gutter, clear of the tiles; inside a row it is
  // slim and sits on the line, so even a tile of one pulse beside it stays in sight.
  const sign = (x: number, r: number, dir: 1 | -1, edge: boolean, withDots = true) => {
    const ty = tileY(g, r);
    const y0 = ty - 3;
    const h = L.tileH + 6;
    // distances from the line: into the piece inside a row, out into the gutter at an edge
    const way = edge ? -dir : dir;
    const bars: [number, number][] = edge
      ? [
          [12.5, 3.5],
          [8.5, 1.5],
        ]
      : [
          [-1.5, 3],
          [3.5, 1.3],
        ];
    const dotX = x + way * (edge ? 4.5 : 7.5);
    const dotR = edge ? 2.2 : 1.9;
    const dots = withDots ? [ty + L.tileH * 0.36, ty + L.tileH * 0.64] : [];
    for (const [colour, grow] of [
      [P.card, edge ? 1.5 : 1],
      [P.fg, 0],
    ] as const) {
      c.fillStyle = colour;
      for (const [near, w] of bars) {
        const x0 = way === 1 ? x + near : x - near - w;
        c.fillRect(x0 - grow, y0 - grow, w + 2 * grow, h + 2 * grow);
      }
      for (const dy of dots) {
        c.beginPath();
        c.arc(dotX, dy, dotR + grow, 0, Math.PI * 2);
        c.fill();
      }
    }
  };
  for (const t of repeatStarts) {
    const p = xOf(g, t);
    sign(p.x, p.r, 1, Math.abs(t - g.rows[p.r]!.b0) < EPS_D);
  }
  // section ends: a double bar line (thin and thick), an end sign without its dots; an end
  // repeat at the same place already draws it
  for (const t of doc.meter.doubleBars ?? []) {
    if (repeatEnds.some((e) => Math.abs(e.at - t) < EPS_D)) continue;
    const p = endPoint(g, t);
    const row = g.rows[p.r]!;
    sign(p.x, p.r, -1, Math.abs(t - row.b0 - row.nb) < EPS_D, false);
  }
  for (const e of repeatEnds) {
    const p = endPoint(g, e.at);
    const row = g.rows[p.r]!;
    sign(p.x, p.r, -1, Math.abs(e.at - row.b0 - row.nb) < EPS_D);
    if (e.times > 2 && g.lane) {
      c.font = `700 12px ${MONO}`;
      c.fillStyle = P.fg;
      c.textAlign = 'right';
      c.textBaseline = 'middle';
      // just left of the sign, under a closing ending bracket's line and clear of its hook
      c.fillText(`×${e.times}`, p.x - 7, blockTop(g, p.r) + 11);
    }
  }
  if (!g.lane) return;
  const closes = (b: number) => repeatEnds.some((e) => Math.abs(e.at - b) < EPS_D);
  for (const v of voltas) {
    const ra = rowOf(g, v.a);
    const rb = rowOf(g, v.b - 1e-6);
    for (let r = ra; r <= rb; r++) {
      const row = g.rows[r]!;
      const t0 = Math.max(v.a, row.b0);
      const t1 = Math.min(v.b, row.b0 + row.nb);
      const x0 = rowX(row, t0) + (r === ra ? 2 : 0);
      const x1 = rowX(row, t1) - (r === rb ? 2 : 0);
      const top = blockTop(g, r) + 2;
      const bottom = laneBottom(g, r) - 1;
      c.fillStyle = P.fg;
      c.fillRect(x0, top, x1 - x0, 1.5);
      if (r === ra) {
        c.fillRect(x0, top, 1.5, bottom - top);
        c.font = `700 11px ${BODY}`;
        c.textAlign = 'left';
        c.textBaseline = 'middle';
        c.fillText(passesLabel(v.passes), x0 + 5, top + 8.5);
      }
      // a first ending closes where its repeat sign is; the last one stays open
      if (r === rb && closes(v.b)) c.fillRect(x1 - 1.5, top, 1.5, bottom - top);
    }
  }
}

/**
 * A chord symbol over a tile: light text on a dark pill, centred on the tile when there is room,
 * else pushed right of the size number; cut with "…" when the tile is too narrow for all of it
 * (and left out when not even a letter fits).
 */
/** Does the chord, in full, fit in this many pixels (its pill included)? */
function chordFits(c: CanvasRenderingContext2D, text: string, room: number): boolean {
  c.font = `600 ${room > 90 ? 15 : 13}px ${MONO}`;
  return c.measureText(text).width + 16 <= room;
}

function drawChord(
  c: CanvasRenderingContext2D,
  text: string,
  left: number,
  right: number,
  centre: number,
  ty: number,
): void {
  const room = right - left;
  if (room < 14) return;
  c.font = `600 13px ${MONO}`;
  const pad = c.measureText(text).width + 16 <= room ? 8 : 4;
  const size = room > 90 ? 15 : pad === 8 ? 13 : 12;
  c.font = `600 ${size}px ${MONO}`;
  let t = text;
  if (c.measureText(t).width + pad * 2 > room) {
    while (t.length > 1 && c.measureText(`${t}…`).width + pad * 2 > room) t = t.slice(0, -1);
    t = `${t}…`;
  }
  const w = Math.min(room, c.measureText(t).width + pad * 2);
  const h = 26;
  const x = Math.min(Math.max(centre - w / 2, left), right - w);
  const y = ty + (L.tileH - h) / 2;
  c.fillStyle = 'rgba(16, 18, 22, 0.86)'; // the same dark pill in every theme and in print
  rr(c, x, y, w, h, 8);
  c.fill();
  c.fillStyle = '#f4f5f7';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(t, x + w / 2, y + h / 2 + 0.5);
}

/**
 * An accented tile ("boom"): the notation's accent wedge ">" on its first part, and a weight
 * along its foot, in the tile's ink (with the glow drawn under it). The wedge stands in the top
 * right corner when there is room beside the number (`numRight`), else small above the number,
 * so a narrow tile never has it over its number.
 */
function drawAccent(
  c: CanvasRenderingContext2D,
  n: number,
  own: string | undefined,
  X: number,
  W: number,
  ty: number,
  first: boolean,
  numRight: number,
): void {
  const ink = inkFor(tileColor(n, own));
  c.save();
  c.strokeStyle = ink;
  c.fillStyle = ink;
  c.lineJoin = 'round';
  c.lineCap = 'round';
  if (W > 14) {
    c.globalAlpha = 0.7;
    rr(c, X + 6, ty + L.tileH - 10, W - 12, 3.5, 1.75);
    c.fill();
  }
  if (first && W > 10) {
    c.globalAlpha = 0.9;
    const wedge = (r: number, m: number, w: number, h: number, lw: number) => {
      c.lineWidth = lw;
      c.beginPath();
      c.moveTo(r - w, m - h);
      c.lineTo(r, m);
      c.lineTo(r - w, m + h);
      c.stroke();
    };
    if (X + W - 9 - 10 >= numRight + 6) wedge(X + W - 9, ty + 15, 10, 5, 2.4);
    else {
      // small, above the number (the number stands in the middle of the tile's height)
      const w = Math.min(7, W - 8);
      wedge(X + W / 2 + w / 2, ty + 11, w, w / 2, 1.8);
    }
  }
  c.restore();
}
