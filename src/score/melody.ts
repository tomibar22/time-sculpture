/**
 * The melody's five-line staff (engine/pitched.ts), drawn as engraved music (user request: "the
 * most professional classical notation", Bravura = Dorico's font): a clef and the key at the
 * start of every line where the staff is shown, key and clef changes, heads centred on their
 * pulse's tick, stems by the chord, beams within a beat, flags, dots, ledger lines, accidentals
 * (columns in a chord), seconds beside the stem, ties, rests and whole-bar rests, bar lines.
 * The row's spacing (score/spacing.ts) has made the room all this needs.
 */
import {
  barMap,
  chordStemUp,
  clefAt,
  keyAt,
  keySignature,
  ledgerLines,
  melodySpans,
  parsePitch,
  staffNotes,
  staffStep,
} from '../engine';
import type { Clef, Doc, StaffNote } from '../engine';
import type { Palette } from './colors';
import { L, MEL_MID, melY, rowEndX, rowOf, rowX, wholeRests } from './geometry';
import type { Geo, Row } from './geometry';
import { accidentalGlyph, G, MUSIC_FONT, musicFontReady } from './musicFont';
import {
  accWidth,
  BAR_ROOM,
  cancels,
  CLEF_W,
  flaggedOf,
  HEAD_W,
  joined,
  REST_W,
  keyStep,
  keyWidth,
  onsetsOf,
  SMALL_CLEF_W,
  SP,
} from './spacing';
import type { Onset } from './spacing';

const EPS = 1e-9;
const HALF = HEAD_W / 2;
const STEM_W = 0.12 * SP;
const LINE_W = 0.13 * SP;
const LEDGER_W = 0.16 * SP;
const LEDGER_EXT = 0.4 * SP;
const BEAM_W = 0.5 * SP;
const STEM_LEN = 3.5 * SP;
/** From one beam to the next (sixteenths, thirty-seconds). */
const BEAM_GAP = 0.75 * SP;
const FLAGS: Record<number, [string, string]> = {
  1: [G.flagUp, G.flagDown],
  2: [G.flag16Up, G.flag16Down],
  3: [G.flag32Up, G.flag32Down],
};

export interface MelodyState {
  doc: Doc;
  playhead: number | null;
  /** Selected pulse range: the notes that begin in it are drawn in the selection colour. */
  range?: { a: number; b: number } | null;
  /** Writing: where the next note goes (a pulse) and at what pitch; drawn as a ghost head. */
  cursor?: { k: number; pitch: string | null } | null;
  reveal?: { a: number; b: number } | null;
  view?: { y0: number; y1: number } | null;
  /** Ask for a redraw once the music font has arrived. */
  onFont?: () => void;
}

/** A staff piece placed on the page. */
interface Placed {
  p: StaffNote & { whole?: boolean };
  r: number;
  x: number;
  /** Steps of its pitches (sorted low → high). */
  steps: number[];
  up: boolean;
  /** Heads' left x per step index (seconds stand beside the stem). */
  heads: number[];
  /** Stem x and its end y (set with beams). */
  sx: number;
  sy: number;
  beamed: boolean;
}

export function drawMelody(c: CanvasRenderingContext2D, g: Geo, s: MelodyState, P: Palette) {
  if (!g.mel.some((h) => h)) return;
  const glyphs = musicFontReady(s.onFont);
  const { doc } = s;
  const { times } = g.grid;
  const bm = barMap(doc.meter);
  const barK = new Set(bm.barStarts.map((b) => g.grid.pre[b]!));
  const seen = (r: number) => {
    const y = melY(g, r);
    return !s.view || (y - 40 < s.view.y1 && y + g.mel[r]! + 40 > s.view.y0);
  };
  const all = staffNotes(doc);
  const flagged = flaggedOf(all);

  const glyph = (ch: string, x: number, y: number, scale = 1) => {
    if (!glyphs) return;
    c.font = `${4 * SP * scale}px "${MUSIC_FONT}"`;
    c.fillText(ch, x, y);
  };
  c.save();
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';

  const placedAll: Placed[] = [];
  /** Tuplet beats on each row: their pieces (notes and rests), drawn with a number. */
  const tuplets: { r: number; n: number; ps: StaffNote[]; xs: number[] }[] = [];
  for (let r = 0; r < g.R; r++) {
    if (!g.mel[r] || !seen(r)) continue;
    const row = g.rows[r]!;
    const mid = melY(g, r) + MEL_MID;
    const yOf = (step: number) => mid - (step * SP) / 2;
    const spans = melodySpans(doc, g.melody, row.b0, row.b0 + row.nb);
    for (const sp of spans) {
      const kS = pulseOf(times, sp.a);
      const kE = pulseOf(times, sp.b);
      const x0 = sp.a <= row.b0 + EPS ? L.margin : knotLeft(row, kS, sp.a);
      const x1 = sp.b >= row.b0 + row.nb - EPS ? rowEndX(g, r) : rowX(row, sp.b);
      // the five lines
      c.fillStyle = P.fg;
      c.globalAlpha = 0.72;
      for (let l = -4; l <= 4; l += 2) c.fillRect(x0, yOf(l) - LINE_W / 2, x1 - x0, LINE_W);
      c.globalAlpha = 1;
      // clef and key where the staff begins
      const clef = clefAt(doc.meter, sp.a);
      const fifths = keyAt(doc.meter, sp.a).fifths;
      let x = x0 + 0.7 * SP;
      drawClef(clef, x, yOf, glyph, 1);
      x += CLEF_W + 0.6 * SP;
      drawKey(fifths, clef, x, yOf, glyph);
      // key and clef changes inside
      for (const v of doc.meter.keys ?? []) {
        const k = pulseOf(times, v.at);
        if (k <= kS || k >= kE) continue;
        const from = keyAt(doc.meter, v.at - 1e-6).fifths;
        let kx = knotLeft(row, k, v.at) + 1.1 * SP;
        const cl = clefAt(doc.meter, v.at);
        const n = cancels(from, v.fifths);
        for (const a of keySignature(from, cl).slice(0, n)) {
          glyph(G.natural, kx, yOf(a.step));
          kx += accWidth(0) + 0.22 * SP;
        }
        drawKey(v.fifths, cl, kx, yOf, glyph);
      }
      for (const v of doc.meter.clefs ?? []) {
        const k = pulseOf(times, v.at);
        if (k <= kS || k >= kE) continue;
        drawClef(v.clef, knotLeft(row, k, v.at) + 0.35 * SP, yOf, glyph, 0.76);
      }

      // the pieces of this span (a bar of rests is one whole-bar rest)
      const mine = wholeRests(
        doc,
        g.grid,
        all.filter((p) => p.k >= kS && p.k < kE && p.k >= row.k0 && p.k < row.k1),
      ) as (StaffNote & { whole?: boolean })[];
      const ons = new Map<number, Onset>();
      for (const o of onsetsOf(mine, flagged, barK)) ons.set(o.k, o);

      const keyK = new Set((doc.meter.keys ?? []).map((v) => pulseOf(times, v.at)));
      const clefK = new Set((doc.meter.clefs ?? []).map((v) => pulseOf(times, v.at)));
      // bar lines: between the note before and the next one's accidentals
      c.fillStyle = P.fg;
      mine.forEach((p, i) => {
        if (i === 0 || !barK.has(p.k) || p.k <= row.k0) return;
        const q = mine[i - 1]!;
        const qx = rowX(row, times[q.k]!) + (ons.get(q.k)?.right ?? HALF);
        const px = rowX(row, times[p.k]!) - ((ons.get(p.k)?.left ?? HALF) - BAR_ROOM);
        let bx = qx + (px - qx) * 0.45;
        // a key change stands after the bar line; a clef change before it
        if (keyK.has(p.k)) bx = knotLeft(row, p.k, times[p.k]!) + 0.45 * SP;
        else if (clefK.has(p.k))
          bx = knotLeft(row, p.k, times[p.k]!) + 0.35 * SP + SMALL_CLEF_W + 0.35 * SP;
        c.fillRect(bx - 0.08 * SP, yOf(4), 0.16 * SP, 4 * SP);
      });
      // the end of the row's staff: a bar line where a bar ends; the end of the piece: final
      const endK = Math.min(kE, row.k1);
      if (sp.b >= row.b0 + row.nb - EPS && (barK.has(endK) || endK >= g.grid.TS)) {
        if (endK >= g.grid.TS) {
          c.fillRect(x1 - 0.5 * SP, yOf(4), 0.5 * SP, 4 * SP);
          c.fillRect(x1 - 0.5 * SP - 0.4 * SP - 0.16 * SP, yOf(4), 0.16 * SP, 4 * SP);
        } else c.fillRect(x1 - 0.16 * SP, yOf(4), 0.16 * SP, 4 * SP);
      }

      for (const p of mine) {
        const t = times[p.k]!;
        if (s.reveal && (t < s.reveal.a - EPS || t >= s.reveal.b - EPS)) continue;
        const x = rowX(row, t);
        if (p.tuplet) {
          const last = tuplets[tuplets.length - 1];
          if (last && last.r === r && last.ps[0]!.beat === p.beat) {
            last.ps.push(p);
            last.xs.push(x);
          } else tuplets.push({ r, n: p.tuplet, ps: [p], xs: [x] });
        }
        const ink = inkOf(p, times, s, P);
        c.fillStyle = ink;
        c.strokeStyle = ink;
        if (p.rest) {
          if (p.whole) {
            // centred in its bar, hanging from the fourth line
            const xb = rowX(row, times[p.k + p.len] ?? t);
            const cx = (x + xb) / 2;
            glyph(G.restWhole, cx - 0.564 * SP, yOf(2));
          } else drawRest(p, x, yOf, glyph);
          continue;
        }
        placedAll.push(placeNote(p, r, x));
      }
    }
  }

  // beams: eighths and shorter back to back in one beat and one row, one stem direction
  const groups: Placed[][] = [];
  placedAll.forEach((q, i) => {
    const prev = placedAll[i - 1];
    const last = groups[groups.length - 1];
    if (prev && last && last.includes(prev) && q.r === prev.r && joined(prev.p, q.p)) last.push(q);
    else groups.push([q]);
  });
  for (const gr of groups) {
    const r = gr[0]!.r;
    const mid = melY(g, r) + MEL_MID;
    const yOf = (step: number) => mid - (step * SP) / 2;
    if (gr.length > 1) {
      const up = chordStemUp(gr.flatMap((q) => q.steps));
      for (const q of gr) setStem(q, up);
      // a gentle slope from the first to the last note, at most a space
      const f = gr[0]!;
      const l = gr[gr.length - 1]!;
      const ends = (q: Placed) => (up ? Math.max(...q.steps) : Math.min(...q.steps));
      const dy = Math.max(-SP, Math.min(SP, (yOf(ends(l)) - yOf(ends(f))) * 0.5));
      const slope = l.sx === f.sx ? 0 : dy / (l.sx - f.sx);
      // shift the line so that every stem is long enough (longer under more beams)
      const levels = Math.max(...gr.map((q) => q.p.vt));
      const len = STEM_LEN + Math.max(0, levels - 2) * BEAM_GAP;
      let base = up ? Infinity : -Infinity;
      for (const q of gr) {
        const need = yOf(ends(q)) + (up ? -len : len) - slope * (q.sx - f.sx);
        base = up ? Math.min(base, need) : Math.max(base, need);
      }
      // beams far from the staff reach back to the middle line
      if (up) base = Math.min(base, mid + (gr.every((q) => Math.max(...q.steps) < -6) ? 0 : 99));
      else base = Math.max(base, mid - (gr.every((q) => Math.min(...q.steps) > 6) ? 0 : 99));
      for (const q of gr) {
        q.sy = base + slope * (q.sx - f.sx);
        q.beamed = true;
      }
      const ink = gr.map((q) => inkOf(q.p, times, s, P));
      c.fillStyle = ink.every((v) => v === ink[0]) ? ink[0]! : P.fg;
      const xa = f.sx - STEM_W / 2;
      const xb = l.sx + STEM_W / 2;
      const ya = f.sy;
      const yb = l.sy;
      const th = up ? BEAM_W : -BEAM_W;
      const beam = (x0: number, x1: number, level: number) => {
        const off = (up ? 1 : -1) * level * BEAM_GAP;
        const y0 = ya + slope * (x0 - xa) + off;
        const y1 = ya + slope * (x1 - xa) + off;
        c.beginPath();
        c.moveTo(x0, y0);
        c.lineTo(x1, y1);
        c.lineTo(x1, y1 + th);
        c.lineTo(x0, y0 + th);
        c.closePath();
        c.fill();
      };
      void yb;
      beam(xa, xb, 0);
      // sixteenths and thirty-seconds: a beam more between neighbours that both have it, else a
      // stub (to the right for the first note, else to the left)
      for (let lv = 2; lv <= levels; lv++) {
        gr.forEach((q, i) => {
          if (q.p.vt < lv) return;
          const n = gr[i + 1];
          const pv = gr[i - 1];
          if (n && n.p.vt >= lv) beam(q.sx - STEM_W / 2, n.sx + STEM_W / 2, lv - 1);
          else if (!pv || pv.p.vt < lv) {
            const stub = Math.min(1.1 * SP, Math.abs((n ?? pv)!.sx - q.sx) / 2);
            if (i === 0) beam(q.sx - STEM_W / 2, q.sx + stub, lv - 1);
            else beam(q.sx - stub, q.sx + STEM_W / 2, lv - 1);
          }
        });
      }
    } else {
      const q = gr[0]!;
      setStem(q, q.up);
      const hi = yOf(Math.max(...q.steps));
      const lo = yOf(Math.min(...q.steps));
      // flags of sixteenths and thirty-seconds need a longer stem
      const len = STEM_LEN + Math.max(0, q.p.vt - 1) * 0.5 * SP;
      q.sy = q.up ? Math.min(hi - len, mid) : Math.max(lo + len, mid);
      if (q.up && Math.max(...q.steps) >= -6) q.sy = hi - len;
      if (!q.up && Math.min(...q.steps) <= 6) q.sy = lo + len;
    }
  }

  // heads, stems, flags, dots, ledger lines, accidentals
  for (const q of placedAll) {
    const mid = melY(g, q.r) + MEL_MID;
    const yOf = (step: number) => mid - (step * SP) / 2;
    const ink = inkOf(q.p, times, s, P);
    c.fillStyle = ink;
    const p = q.p;
    const head = p.vt <= -2 ? G.headWhole : p.vt === -1 ? G.headHalf : G.headBlack;
    // ledger lines, as wide as the heads they hold (wider where a second sits beside the stem)
    const lo = Math.min(...q.steps);
    const hi = Math.max(...q.steps);
    const xl = Math.min(...q.heads) - LEDGER_EXT;
    const xr = Math.max(...q.heads) + HEAD_W + LEDGER_EXT;
    c.globalAlpha = 0.9;
    for (const l of [...ledgerLines(lo), ...ledgerLines(hi)].filter(
      (v, i, a) => a.indexOf(v) === i,
    ))
      c.fillRect(xl, yOf(l) - LEDGER_W / 2, xr - xl, LEDGER_W);
    c.globalAlpha = 1;
    q.steps.forEach((st, i) => glyph(head, q.heads[i]!, yOf(st)));
    // stem
    const ext = q.up ? -0.168 * SP : 0.168 * SP;
    const y0 = q.up ? yOf(lo) + ext : yOf(hi) + ext;
    if (p.vt > -2) c.fillRect(q.sx - STEM_W / 2, Math.min(y0, q.sy), STEM_W, Math.abs(q.sy - y0));
    if (flagged.has(p) && !q.beamed) {
      const f = FLAGS[Math.min(3, p.vt)]!;
      glyph(q.up ? f[0] : f[1], q.sx - STEM_W / 2, q.sy);
    }
    // dots: right of the heads, in a space
    if (p.dotted) {
      const dx = Math.max(...q.heads) + HEAD_W + 0.4 * SP;
      const done = new Set<number>();
      for (const st of q.steps) {
        const ds = st % 2 === 0 ? st + 1 : st;
        if (done.has(ds)) continue;
        done.add(ds);
        glyph(G.dot, dx, yOf(ds));
      }
    }
    // accidentals: top down, each in the first column where it does not touch another
    const left = Math.min(...q.heads) - 0.2 * SP;
    const signs = q.steps
      .map((st, i) => ({ st, alter: shownAt(p, q, i) }))
      .filter((a): a is { st: number; alter: number } => a.alter !== null)
      .sort((a, b) => b.st - a.st);
    const cols: { st: number; alter: number }[][] = [];
    const colX: number[] = [];
    for (const a of signs) {
      let ci = cols.findIndex((col) => col.every((b) => Math.abs(b.st - a.st) >= 6));
      if (ci < 0) {
        cols.push([]);
        ci = cols.length - 1;
      }
      cols[ci]!.push(a);
    }
    let cx = left;
    cols.forEach((col) => {
      const w = Math.max(...col.map((a) => accWidth(a.alter)));
      colX.push(cx - w);
      cx -= w + 0.15 * SP;
    });
    cols.forEach((col, ci) => {
      for (const a of col) glyph(accidentalGlyph(a.alter), colX[ci]!, yOf(a.st));
    });
  }

  // ties: from each head to the same pitch in the next piece of the note (to the row's end when
  // the next piece is on the next row), curved away from the stem
  placedAll.forEach((q, i) => {
    if (!q.p.tie) return;
    const n = placedAll[i + 1];
    const mid = melY(g, q.r) + MEL_MID;
    const yOf = (step: number) => mid - (step * SP) / 2;
    c.fillStyle = inkOf(q.p, times, s, P);
    const xa = Math.max(...q.heads) + HEAD_W + 0.15 * SP;
    const same = n && n.r === q.r;
    const xb = same ? Math.min(...n.heads) - 0.15 * SP : rowEndX(g, q.r) + 0.4 * SP;
    q.steps.forEach((st, j) => {
      const upward = q.steps.length > 1 ? j >= q.steps.length / 2 : !q.up;
      const y = yOf(st) + (upward ? -0.55 * SP : 0.55 * SP);
      tie(c, xa, xb, y, upward);
    });
    // the end of a tie that comes from the row before
    if (n && n.r !== q.r) {
      const nm = melY(g, n.r) + MEL_MID;
      const nx = Math.min(...n.heads) - 0.15 * SP;
      const xs = Math.max(L.margin, nx - 2.2 * SP);
      n.steps.forEach((st, j) => {
        const upward = n.steps.length > 1 ? j >= n.steps.length / 2 : !n.up;
        tie(c, xs, nx, nm - (st * SP) / 2 + (upward ? -0.55 * SP : 0.55 * SP), upward);
      });
    }
  });

  // tuplets: the number over the beat (with a bracket unless one beam holds it all)
  for (const tp of tuplets) {
    const mid = melY(g, tp.r) + MEL_MID;
    const yOf = (step: number) => mid - (step * SP) / 2;
    const notes = tp.ps.map((p) => placedAll.find((q) => q.p === p)).filter((q) => !!q);
    const allBeamed =
      notes.length === tp.ps.length && notes.length > 1 && notes.every((q) => q.beamed);
    // above the staff, the heads and the stems
    let top = yOf(5);
    for (const q of notes) top = Math.min(top, yOf(Math.max(...q.steps) + 2), q.sy);
    const y = top - 0.6 * SP;
    const x0 = tp.xs[0]! - HALF;
    const x1 = tp.xs[tp.xs.length - 1]! + HALF;
    const cx = (x0 + x1) / 2;
    c.fillStyle = P.fg;
    c.font = `italic 700 ${1.7 * SP}px Georgia, 'Times New Roman', serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const label = String(tp.n);
    c.fillText(label, cx, y);
    if (!allBeamed && x1 - x0 > 2 * SP) {
      const half = c.measureText(label).width / 2 + 0.35 * SP;
      const w = 0.1 * SP;
      c.fillRect(x0, y, cx - half - x0, w);
      c.fillRect(cx + half, y, x1 - cx - half, w);
      c.fillRect(x0, y, w, 0.6 * SP);
      c.fillRect(x1 - w, y, w, 0.6 * SP);
    }
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
  }

  // the pitch about to be written: a ghost head at the caret
  if (s.cursor && s.cursor.pitch) {
    const k = s.cursor.k;
    const t = times[Math.min(k, times.length - 1)]!;
    const r = rowOf(g, t);
    if (g.mel[r] && seen(r)) {
      const row = g.rows[r]!;
      const step = cursorStep(s.cursor.pitch, doc, t);
      if (step !== null) {
        const mid = melY(g, r) + MEL_MID;
        const yOf = (st: number) => mid - (st * SP) / 2;
        const x = rowX(row, t) - HALF;
        c.fillStyle = P.sel;
        c.globalAlpha = 0.55;
        for (const l of ledgerLines(step))
          c.fillRect(x - LEDGER_EXT, yOf(l) - LEDGER_W / 2, HEAD_W + 2 * LEDGER_EXT, LEDGER_W);
        glyph(G.headBlack, x, yOf(step));
        if (!glyphs) {
          c.beginPath();
          c.ellipse(x + HALF, yOf(step), HALF, SP / 2, -0.35, 0, Math.PI * 2);
          c.fill();
        }
        c.globalAlpha = 1;
      }
    }
  }
  c.restore();
}

/** The step a pitch name would sit on at time t (the clef there). */
function cursorStep(name: string, doc: Doc, t: number): number | null {
  const p = parsePitch(name);
  return p ? staffStep(p, clefAt(doc.meter, t)) : null;
}

function drawClef(
  clef: Clef,
  x: number,
  yOf: (s: number) => number,
  glyph: (ch: string, x: number, y: number, scale?: number) => void,
  scale: number,
) {
  if (clef === 'bass') glyph(G.fClef, x, yOf(2), scale);
  else glyph(G.gClef, x, yOf(-2), scale);
}

function drawKey(
  fifths: number,
  clef: Clef,
  x: number,
  yOf: (s: number) => number,
  glyph: (ch: string, x: number, y: number, scale?: number) => void,
): number {
  for (const a of keySignature(fifths, clef)) {
    glyph(a.alter > 0 ? G.sharp : G.flat, x, yOf(a.step));
    x += keyStep(fifths);
  }
  return x;
}

function drawRest(
  p: StaffNote,
  x: number,
  yOf: (s: number) => number,
  glyph: (ch: string, x: number, y: number, scale?: number) => void,
) {
  const g =
    p.vt <= -2
      ? G.restWhole
      : p.vt === -1
        ? G.restHalf
        : p.vt === 0
          ? G.restQuarter
          : p.vt === 1
            ? G.restEighth
            : p.vt === 2
              ? G.rest16
              : G.rest32;
  const w = REST_W[p.vt] ?? SP;
  // a whole rest hangs from the fourth line; the others sit on the middle
  glyph(g, x - w / 2, yOf(p.vt <= -2 ? 2 : 0));
  if (p.dotted) glyph(G.dot, x + w / 2 + 0.4 * SP, yOf(1));
}

/** Place a note: steps, stem direction, heads (a second beside the stem). */
function placeNote(p: StaffNote, r: number, x: number): Placed {
  const steps = p.pitches.map((q) => staffStep(q, p.clef));
  const order = steps.map((st, i) => ({ st, i })).sort((a, b) => a.st - b.st);
  const sorted = order.map((o) => o.st);
  const up = chordStemUp(sorted);
  const q: Placed = {
    p,
    r,
    x,
    steps: sorted,
    up,
    heads: [],
    sx: 0,
    sy: 0,
    beamed: false,
  };
  // keep each step's own sign: remember the original index
  (q as Placed & { order: number[] }).order = order.map((o) => o.i);
  setStem(q, up);
  return q;
}

/** Heads and stem x for a stem direction. */
function setStem(q: Placed, up: boolean) {
  q.up = up;
  const left = q.x - HALF;
  const heads = q.steps.map(() => left);
  if (up) {
    // from the bottom up: a head a step above one in place goes to the right of the stem
    let prevIn: number | null = null;
    q.steps.forEach((st, i) => {
      if (prevIn !== null && st - prevIn === 1) {
        heads[i] = left + HEAD_W - STEM_W;
        prevIn = null;
      } else prevIn = st;
    });
    q.sx = left + HEAD_W - STEM_W / 2;
  } else {
    let prevIn: number | null = null;
    for (let i = q.steps.length - 1; i >= 0; i--) {
      const st = q.steps[i]!;
      if (prevIn !== null && prevIn - st === 1) {
        heads[i] = left - HEAD_W + STEM_W;
        prevIn = null;
      } else prevIn = st;
    }
    q.sx = left + STEM_W / 2;
  }
  q.heads = heads;
}

/** The sign shown over the i-th (sorted) pitch of a placed note. */
function shownAt(p: StaffNote, q: Placed, i: number): number | null {
  const order = (q as Placed & { order?: number[] }).order;
  const j = order ? order[i]! : i;
  return p.shown[j] ?? null;
}

function inkOf(p: StaffNote, times: readonly number[], s: MelodyState, P: Palette): string {
  const t0 = times[p.k]!;
  const t1 = times[p.k + p.len] ?? t0;
  if (s.playhead !== null && s.playhead >= t0 - EPS && s.playhead < t1 - EPS) return P.accent;
  if (s.range && p.k >= s.range.a && p.k < s.range.b) return P.sel;
  return P.fg;
}

/** A tie: a slur-like crescent, thick in the middle and thin at the ends. */
function tie(c: CanvasRenderingContext2D, xa: number, xb: number, y: number, upward: boolean) {
  if (xb - xa < 2) return;
  const h = Math.min(1.2 * SP, 0.25 * SP + (xb - xa) * 0.08) * (upward ? -1 : 1);
  const th = 0.22 * SP * (upward ? -1 : 1);
  const mx = (xa + xb) / 2;
  c.beginPath();
  c.moveTo(xa, y);
  c.quadraticCurveTo(mx, y + h * 2, xb, y);
  c.quadraticCurveTo(mx, y + h * 2 - th * 2, xa, y);
  c.fill();
}

/** Where the room made before knot k begins (the clef or key drawn there). */
function knotLeft(row: Row, k: number, t: number): number {
  const j = k - row.k0;
  return row.kl?.[j] ?? rowX(row, t);
}

/** The pulse at time t. */
function pulseOf(times: readonly number[], t: number): number {
  let lo = 0;
  let hi = times.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid]! < t - 1e-9) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * The one-line view's margin: once the start of the line has scrolled away, the clef and the key
 * in force at its left edge (time t) stand there, over the staff's lines, like a galley view's
 * fixed margin. Drawn on a small canvas laid over the line's left edge; `y0` is where the score
 * starts on it. Returns the width used (0 when no staff is shown there).
 */
export function drawLineMargin(
  c: CanvasRenderingContext2D,
  g: Geo,
  doc: Doc,
  t: number,
  y0: number,
  P: Palette,
  onFont?: () => void,
): number {
  if (!g.line || !g.mel[0] || !melodySpans(doc, g.melody, t, t + 1e-6).length) return 0;
  const glyphs = musicFontReady(onFont);
  const clef = clefAt(doc.meter, t);
  const fifths = keyAt(doc.meter, t).fifths;
  const mid = y0 + melY(g, 0) + MEL_MID;
  const yOf = (step: number) => mid - (step * SP) / 2;
  const w = Math.ceil(0.5 * SP + CLEF_W + 0.6 * SP + keyWidth(fifths) + 0.6 * SP);
  // the card under it, fading out to the right so the music passes under softly
  const fade = 14;
  const grad = c.createLinearGradient(w, 0, w + fade, 0);
  grad.addColorStop(0, P.card);
  // (the card's own colour, see-through: 'transparent' would fade through black)
  grad.addColorStop(1, /^#[0-9a-f]{6}$/i.test(P.card) ? `${P.card}00` : 'rgba(255,255,255,0)');
  c.fillStyle = P.card;
  c.fillRect(0, yOf(8), w, yOf(-8) - yOf(8));
  c.fillStyle = grad;
  c.fillRect(w, yOf(8), fade, yOf(-8) - yOf(8));
  c.fillStyle = P.fg;
  c.globalAlpha = 0.72;
  for (let l = -4; l <= 4; l += 2) c.fillRect(0, yOf(l) - LINE_W / 2, w + fade, LINE_W);
  c.globalAlpha = 1;
  if (!glyphs) return w;
  c.save();
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  const glyph = (ch: string, x: number, y: number, scale = 1) => {
    c.font = `${4 * SP * scale}px "${MUSIC_FONT}"`;
    c.fillText(ch, x, y);
  };
  let x = 0.5 * SP;
  drawClef(clef, x, yOf, glyph, 1);
  x += CLEF_W + 0.6 * SP;
  drawKey(fifths, clef, x, yOf, glyph);
  c.restore();
  return w;
}
