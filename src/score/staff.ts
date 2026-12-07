/**
 * The notation layer's staff, under the band of every row that has notes (engine/notation.ts):
 * two lines (the high drum above, the low one below), a guide at every pulse (beats stronger, bar
 * lines red), and each stroke as a note whose head sits on its pulse's tick. Without a melody
 * only eighths, quarters and halves, dotted or not; with one, real values (sixteenths, tuplets
 * with their number, wholes). Eighths and shorter in one tile are beamed.
 */
import { barMap, notesOf, pulseTime } from '../engine';
import type { Doc, ItemId, Note, StaffGuides } from '../engine';
import type { Palette } from './colors';
import { drumJoined, L, rowEndX, rowOf, rowX, staffY, STAFF_H } from './geometry';
import type { Geo } from './geometry';

/** The two lines, from the top of the staff. */
export const STAFF_HIGH = 34;
export const STAFF_LOW = 44;
const STEM = 24;
/** From one beam (or flag) to the next. */
const BEAM_STEP = 5;
/** Narrower pulses than this make the notes unreadable: the row says to zoom in instead. */
const MIN_PULSE = 7;

const EPS = 1e-9;

export interface StaffState {
  doc: Doc;
  selection: ReadonlySet<ItemId>;
  /** Beats; the notes sounding now are drawn in the accent colour. */
  playhead: number | null;
  /** Stage build: only notes inside [a, b] (beats) are drawn. */
  reveal?: { a: number; b: number } | null;
  view?: { y0: number; y1: number } | null;
  /** Guides in the staff: every pulse (default), beats only, none. */
  guides?: StaffGuides;
}

/** Where a note head is on screen: x, y, its row. */
export interface NoteSpot {
  note: Note;
  x: number;
  y: number;
  r: number;
}

/** Every note with where its head is (rows without room for notes left out). */
export function noteSpots(g: Geo, doc: Doc): NoteSpot[] {
  if (!g.staff.some((h) => h)) return [];
  const { times } = g.grid;
  const out: NoteSpot[] = [];
  for (const note of notesOf(doc, g.notes, g.real)) {
    const t = pulseTime(times, note.k);
    const r = rowOf(g, t);
    if (!g.staff[r] || !readable(g, r)) continue;
    const row = g.rows[r]!;
    out.push({
      note,
      x: rowX(row, t),
      y: staffY(g, r) + (note.low ? STAFF_LOW : STAFF_HIGH),
      r,
    });
  }
  return out;
}

/** Is every pulse of row r wide enough for a note? */
function readable(g: Geo, r: number): boolean {
  const row = g.rows[r]!;
  const { pre } = g.grid;
  const b0 = Math.floor(row.b0 + EPS);
  const b1 = Math.ceil(row.b0 + row.nb - EPS);
  for (let b = b0; b < b1; b++) {
    const d = pre[b + 1]! - pre[b]!;
    if ((row.pw ?? row.bw) / d < MIN_PULSE) return false;
  }
  return true;
}

/** The stretches of row r that have a staff (beats). */
function spansOf(g: Geo, doc: Doc, r: number): { a: number; b: number }[] {
  const row = g.rows[r]!;
  const r0 = row.b0;
  const r1 = row.b0 + row.nb;
  if (g.notes === 'all') return [{ a: r0, b: r1 }];
  return (doc.meter.staves ?? [])
    .map((s) => ({ a: Math.max(s.a, r0), b: Math.min(s.b, r1) }))
    .filter((s) => s.b > s.a + EPS);
}

export function drawStaff(c: CanvasRenderingContext2D, g: Geo, s: StaffState, P: Palette) {
  if (!g.staff.some((h) => h)) return;
  const { doc } = s;
  const { times, pre } = g.grid;
  const bm = barMap(doc.meter);
  const isDown = (b: number) => b >= bm.NB || (bm.beatInBar[b] ?? 0) === 0;
  const seen = (r: number) =>
    !s.view || (staffY(g, r) - 80 < s.view.y1 && staffY(g, r) + STAFF_H + 80 > s.view.y0);

  // lines and guides, row by row
  for (let r = 0; r < g.R; r++) {
    if (!g.staff[r] || !seen(r)) continue;
    const row = g.rows[r]!;
    const top = staffY(g, r);
    const xAt = (t: number) => rowX(row, t);
    const ok = readable(g, r);
    for (const sp of spansOf(g, doc, r)) {
      const atRowStart = sp.a <= row.b0 + EPS;
      const x0 = atRowStart ? L.margin - 6 : xAt(sp.a) - 9;
      const x1 = xAt(sp.b);
      // a guide at every pulse: beats stronger, bar lines red
      const k0 = Math.round(nearestK(times, sp.a));
      const k1 = Math.round(nearestK(times, sp.b));
      const guides = s.guides ?? 'pulses';
      for (let k = k0; k <= k1 && guides !== 'none'; k++) {
        const t = times[k]!;
        const b = Math.floor(t + EPS);
        const onBeat = Math.abs(t - Math.round(t)) < 1e-6;
        const x = xAt(t);
        if (onBeat) {
          const down = isDown(Math.round(t));
          c.fillStyle = down ? P.land : P.faint;
          c.globalAlpha = down ? 0.45 : 0.55;
          c.fillRect(x - (down ? 0.75 : 0.5), top + 4, down ? 1.5 : 1, STAFF_H - 10);
        } else {
          const d = pre[b + 1]! - pre[b]!;
          if (guides === 'beats' || (row.pw ?? row.bw) / d < 4) continue;
          c.fillStyle = P.line;
          c.globalAlpha = 1;
          c.fillRect(x - 0.5, top + 10, 1, STAFF_H - 22);
        }
      }
      c.globalAlpha = 1;
      c.fillStyle = P.faint;
      c.fillRect(x0, top + STAFF_HIGH - 0.5, x1 - x0, 1);
      c.fillRect(x0, top + STAFF_LOW - 0.5, x1 - x0, 1);
      if (atRowStart) {
        c.fillStyle = P.muted;
        c.font = `700 8px "IBM Plex Mono", ui-monospace, monospace`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('H', 6, top + STAFF_HIGH - 5);
        c.fillText('L', 6, top + STAFF_LOW + 5);
      }
      if (!ok) {
        c.fillStyle = P.muted;
        c.font = `500 11px "Atkinson Hyperlegible", system-ui, sans-serif`;
        c.textAlign = 'left';
        c.textBaseline = 'alphabetic';
        c.fillText('Zoom in to read the notes', x0 + 12, top + 22);
      }
    }
  }

  // the notes
  const spots = noteSpots(g, doc).filter(
    (p) =>
      seen(p.r) &&
      (!s.reveal ||
        (pulseTime(times, p.note.k) >= s.reveal.a - EPS &&
          pulseTime(times, p.note.k) < s.reveal.b - EPS)),
  );
  const stemX = (p: NoteSpot) => p.x + 4.4;
  const tops = new Map<NoteSpot, number>();
  // beams: eighths and shorter back to back in one tile and one row, across beat lines too (user
  // requests: every tile starts its own beam, so the tiles read in the notes; a beat line does not
  // break it), a tuplet's inside its beat
  const groups: NoteSpot[][] = [];
  spots.forEach((p, i) => {
    const q = spots[i - 1];
    const last = groups[groups.length - 1];
    if (q && last && last.includes(q) && q.r === p.r && drumJoined(q.note, p.note)) last.push(p);
    else groups.push([p]);
  });
  const ink = (p: NoteSpot) => {
    const t0 = pulseTime(times, p.note.k);
    const t1 = pulseTime(times, p.note.k + p.note.len);
    if (s.playhead !== null && s.playhead >= t0 - EPS && s.playhead < t1 - EPS) return P.accent;
    return s.selection.has(p.note.id) ? P.sel : P.fg;
  };
  /** Stems are longer under more beams or flags. */
  const stemLen = (vt: number) => STEM + Math.max(0, vt - 2) * BEAM_STEP;
  for (const gr of groups) {
    if (gr.length > 1) {
      const levels = Math.max(...gr.map((p) => p.note.vt));
      const by = Math.min(...gr.map((p) => p.y)) - stemLen(levels);
      gr.forEach((p) => tops.set(p, by));
      c.fillStyle = gr.every((p) => ink(p) === ink(gr[0]!)) ? ink(gr[0]!) : P.fg;
      const beam = (x0: number, x1: number, lv: number) =>
        c.fillRect(x0, by + lv * BEAM_STEP, x1 - x0, 3.4);
      beam(stemX(gr[0]!) - 0.7, stemX(gr[gr.length - 1]!) + 0.7, 0);
      // sixteenths and shorter: a beam more between neighbours that both have it, else a stub
      // (to the right for the first note, else to the left)
      for (let lv = 2; lv <= levels; lv++)
        gr.forEach((p, i) => {
          if (p.note.vt < lv) return;
          const n = gr[i + 1];
          const pv = gr[i - 1];
          if (n && n.note.vt >= lv) beam(stemX(p) - 0.7, stemX(n) + 0.7, lv - 1);
          else if (!pv || pv.note.vt < lv) {
            const stub = Math.min(7, Math.abs(stemX((n ?? pv)!) - stemX(p)) / 2);
            if (i === 0) beam(stemX(p) - 0.7, stemX(p) + stub, lv - 1);
            else beam(stemX(p) - stub, stemX(p) + 0.7, lv - 1);
          }
        });
    } else {
      const p = gr[0]!;
      const top = p.y - stemLen(p.note.vt);
      tops.set(p, top);
      // a lone eighth (or shorter): its flags
      c.strokeStyle = ink(p);
      c.lineWidth = 1.5;
      for (let f = 0; f < p.note.vt; f++) {
        const y = top + f * BEAM_STEP;
        c.beginPath();
        c.moveTo(stemX(p), y);
        c.bezierCurveTo(stemX(p) + 1.5, y + 5, stemX(p) + 8, y + 6, stemX(p) + 6, y + 13);
        c.stroke();
      }
    }
  }
  for (const p of spots) {
    const col = ink(p);
    const top = tops.get(p)!;
    const hollow = p.note.vt <= -1;
    c.strokeStyle = col;
    c.fillStyle = col;
    // stem (a whole note has none)
    if (p.note.vt > -2) {
      c.lineWidth = 1.3;
      c.beginPath();
      c.moveTo(stemX(p), p.y - 1);
      c.lineTo(stemX(p), top);
      c.stroke();
    }
    // head, tilted like an engraved one
    c.save();
    c.translate(p.x, p.y);
    c.rotate(-0.35);
    c.beginPath();
    c.ellipse(0, 0, 5.1, 3.6, 0, 0, Math.PI * 2);
    if (hollow) {
      c.fillStyle = P.card;
      c.fill();
      c.lineWidth = 1.5;
      c.stroke();
    } else c.fill();
    c.restore();
    if (p.note.dotted) {
      c.beginPath();
      c.arc(p.x + 9.5, p.y - 2.5, 1.6, 0, Math.PI * 2);
      c.fill();
    }
    if (p.note.accent) {
      // ">" over the stroke a phrase arrives on
      const y = top - 7;
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(p.x - 3, y - 3);
      c.lineTo(p.x + 5, y);
      c.lineTo(p.x - 3, y + 3);
      c.stroke();
    }
  }
  // ties: under the heads, to the next note of the stroke (to the row's end when it wraps)
  c.lineWidth = 1.2;
  spots.forEach((p, i) => {
    if (!p.note.tie) return;
    const q = spots[i + 1];
    c.strokeStyle = ink(p);
    const y = p.y + 6;
    const x0 = p.x + 3;
    const sameRow = q && q.r === p.r && q.note.id === p.note.id;
    const x1 = sameRow ? q.x - 3 : rowEnd(g, p.r);
    c.beginPath();
    c.moveTo(x0, y);
    c.quadraticCurveTo((x0 + x1) / 2, y + 6, x1, y);
    c.stroke();
  });
  // tuplets (real values): the number over each tuplet beat's notes, with a bracket unless one
  // beam holds them all
  const tuplets: NoteSpot[][] = [];
  for (const p of spots) {
    if (!p.note.tuplet) continue;
    const last = tuplets[tuplets.length - 1];
    const q = last?.[last.length - 1];
    if (q && q.r === p.r && q.note.beat === p.note.beat) last.push(p);
    else tuplets.push([p]);
  }
  c.font = `italic 700 11px Georgia, 'Times New Roman', serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (const tp of tuplets) {
    const first = tp[0]!;
    const last = tp[tp.length - 1]!;
    const row = g.rows[first.r]!;
    // the bracket spans the whole beat (the drum staff writes no rests, so it says how long the
    // tuplet is), clipped to the row
    const b = first.note.beat;
    const tb0 = Math.max(times[pre[b]!]!, row.b0);
    const tb1 = Math.min(times[pre[b + 1] ?? pre[b]!]!, row.b0 + row.nb);
    const y = Math.min(...tp.map((p) => tops.get(p)!)) - 7;
    const x0 = Math.min(first.x - 4, rowX(row, tb0) - 4);
    const x1 = Math.max(stemX(last) + 2, rowX(row, tb1) - 6);
    const cx = (x0 + x1) / 2;
    const label = String(first.note.tuplet);
    c.fillStyle = P.fg;
    c.fillText(label, cx, y);
    // one beam over the whole beat says it already
    const span = tp.reduce((a, p) => a + p.note.len, 0);
    const whole = span === (pre[b + 1] ?? 0) - pre[b]!;
    const oneBeam = whole && tp.length > 1 && groups.some((gr) => tp.every((p) => gr.includes(p)));
    if (!oneBeam && x1 - x0 > 14) {
      const half = c.measureText(label).width / 2 + 3;
      c.fillRect(x0, y, cx - half - x0, 1);
      c.fillRect(cx + half, y, x1 - cx - half, 1);
      c.fillRect(x0, y, 1, 4);
      c.fillRect(x1 - 1, y, 1, 4);
    }
  }
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  c.globalAlpha = 1;
}

const rowEnd = (g: Geo, r: number) => rowEndX(g, r);

/** The pulse at time t (times are ascending). */
function nearestK(times: readonly number[], t: number): number {
  let lo = 0;
  let hi = times.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid]! < t - 1e-9) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** The note whose head is under (x, y), within a few pixels. */
export function noteAt(g: Geo, doc: Doc, x: number, y: number): Note | null {
  let best: { n: Note; d: number } | null = null;
  for (const p of noteSpots(g, doc)) {
    const dx = x - p.x;
    const dy = y - p.y;
    if (Math.abs(dy) > 9 || dx < -9 || dx > 12) continue;
    const d = dx * dx + dy * dy;
    if (!best || d < best.d) best = { n: p.note, d };
  }
  return best?.n ?? null;
}
