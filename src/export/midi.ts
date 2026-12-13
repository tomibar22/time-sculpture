import {
  barMap,
  buildGrid,
  EPS,
  isSpace,
  midiOf,
  parsePitch,
  mutedAt,
  pitchForSize,
  playOrder,
  sectionAt,
  pulseTime,
  strokesOf,
  canonical,
} from '../engine';
import { HIGH_DRUM, LOW_DRUM } from './musicxml';
import type { Doc } from '../engine';

/**
 * The piece as a Standard MIDI File (format 0), as it is heard: repeats and endings played out,
 * every sounding group one note from its onset to its end, pitched by its size like the app's own
 * tones. Time is written in the piece's own beats (quarter notes), so every subdivision from 1:1
 * to 8:1 is exact, and a metric modulation is a tempo change (with its bar size as the time
 * signature). Opens in any DAW or notation program.
 *
 * A piece with tiles played inside (the notation layer's strokes) is a drum track instead: every
 * stroke a note on channel 10, the high drum a dry high conga, the low drum an open low conga
 * (General MIDI), so it opens as a drum part with the two drums on their own lines.
 *
 * The melody (the pitched layer) is on channel 2, its real pitches (a chord is several notes),
 * played out with the repeats like the rest.
 */

/** The melody's channel (0-based: channel 2). */
export const MELODY_CHANNEL = 1;

/** Ticks per beat: divisible by every subdivision 1–8. */
export const MIDI_PPQ = 840;

const vlq = (n: number): number[] => {
  const out = [n & 0x7f];
  for (n >>= 7; n > 0; n >>= 7) out.unshift((n & 0x7f) | 0x80);
  return out;
};
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0) & 0x7f);

/** MIDI note number of a frequency (A4 = 440 Hz = 69). */
const noteOf = (f: number) => Math.round(69 + 12 * Math.log2(f / 440));

interface Ev {
  tick: number;
  /** Order at the same tick: metas, then note-offs, then note-ons. */
  rank: number;
  bytes: number[];
}

export function midiFile(doc0: Doc, title: string, tempo: number): Uint8Array {
  // the first layer of tiles (the others are not written yet)
  const doc = canonical(doc0);
  const grid = buildGrid(doc.meter);
  const bm = barMap(doc.meter);
  const tick = (beats: number) => Math.round(beats * MIDI_PPQ);
  const evs: Ev[] = [];
  const name = new TextEncoder().encode(title || 'Untitled');
  evs.push({ tick: 0, rank: 0, bytes: [0xff, 0x03, ...vlq(name.length), ...name] });

  const sectionMeta = (at: number, si: number) => {
    const sec = bm.sections[si]!;
    const usPerBeat = Math.round((60_000_000 / tempo) * sec.scale);
    evs.push({
      tick: at,
      rank: 0,
      bytes: [0xff, 0x51, 3, (usPerBeat >> 16) & 255, (usPerBeat >> 8) & 255, usPerBeat & 255],
    });
  };
  // a time signature wherever the bars change size (a pattern such as 5 5 4 changes often)
  let sig = -1;
  const barMetas = (a: number, b: number, out0: number) => {
    bm.barStarts.forEach((b0, i) => {
      if (b0 < a - EPS || b0 >= b - EPS) return;
      const size = (bm.barStarts[i + 1] ?? bm.NB) - b0;
      if (size === sig) return;
      sig = size;
      evs.push({ tick: tick(out0 + b0 - a), rank: 0, bytes: [0xff, 0x58, 4, size, 2, 24, 8] });
    });
  };

  // the sounding groups in written time
  const drums = Object.keys(doc.strokes ?? {}).length > 0;
  const sounds: { t0: number; t1: number; note: number; boom: boolean }[] = [];
  let k = 0;
  for (const x of doc.items) {
    if (!isSpace(x) && x.kind === 'sound') {
      const boom = !!doc.accents?.[x.id];
      if (!drums)
        sounds.push({
          t0: grid.times[k]!,
          t1: grid.times[k + x.n]!,
          note: noteOf(pitchForSize(x.n)),
          boom,
        });
      else {
        // stroke by stroke; the accent on the group's first
        let a = k;
        strokesOf(doc, x.id).forEach((v, j) => {
          const n = Math.abs(v);
          // (half-pulse strokes begin and end inside a pulse)
          sounds.push({
            t0: pulseTime(grid.times, a),
            t1: pulseTime(grid.times, a + n),
            note: v < 0 ? LOW_DRUM : HIGH_DRUM,
            boom: boom && j === 0,
          });
          a += n;
        });
      }
    }
    k += x.n;
  }
  const [on_, off_] = drums ? [0x99, 0x89] : [0x90, 0x80];
  // the melody: every pitch of every note
  const tunes: { t0: number; t1: number; note: number }[] = [];
  for (const v of doc.meter.melody ?? [])
    for (const name of v.pitches) {
      const p = parsePitch(name);
      if (p) tunes.push({ t0: v.a, t1: v.b, note: Math.max(0, Math.min(127, midiOf(p))) });
    }

  let out = 0; // beats written so far
  let section = -1;
  for (const span of playOrder(doc.meter)) {
    // tempo and bar size wherever a section begins (or the music jumps into another one)
    for (let si = sectionAt(doc.meter, span.a); si < bm.sections.length; si++) {
      const sec = bm.sections[si]!;
      const at = Math.max(sec.at, span.a);
      if (at >= span.b - EPS) break;
      if (si !== section) sectionMeta(tick(out + at - span.a), si);
      section = si;
    }
    barMetas(span.a, span.b, out);
    for (const s of sounds) {
      // a group sounds when its onset is played (as in the app)
      if (s.t0 < span.a - EPS || s.t0 >= span.b - EPS) continue;
      if (mutedAt(doc.meter, s.t0)) continue; // a muted stretch is not heard
      const on = tick(out + s.t0 - span.a);
      const off = Math.max(on + 1, tick(out + Math.min(s.t1, span.b) - span.a) - 8);
      evs.push({ tick: on, rank: 2, bytes: [on_, s.note, s.boom ? 124 : 96] });
      evs.push({ tick: off, rank: 1, bytes: [off_, s.note, 0] });
    }
    for (const s of tunes) {
      if (s.t0 < span.a - EPS || s.t0 >= span.b - EPS) continue;
      if (mutedAt(doc.meter, s.t0)) continue;
      const on = tick(out + s.t0 - span.a);
      const off = Math.max(on + 1, tick(out + Math.min(s.t1, span.b) - span.a) - 8);
      evs.push({ tick: on, rank: 2, bytes: [0x90 | MELODY_CHANNEL, s.note, 90] });
      evs.push({ tick: off, rank: 1, bytes: [0x80 | MELODY_CHANNEL, s.note, 0] });
    }
    out += span.b - span.a;
  }
  evs.push({ tick: tick(out), rank: 3, bytes: [0xff, 0x2f, 0] });
  evs.sort((a, b) => a.tick - b.tick || a.rank - b.rank);

  const track: number[] = [];
  let last = 0;
  for (const e of evs) {
    track.push(...vlq(e.tick - last), ...e.bytes);
    last = e.tick;
  }
  return new Uint8Array([
    ...ascii('MThd'),
    ...u32(6),
    0,
    0,
    0,
    1,
    (MIDI_PPQ >> 8) & 255,
    MIDI_PPQ & 255,
    ...ascii('MTrk'),
    ...u32(track.length),
    ...track,
  ]);
}
