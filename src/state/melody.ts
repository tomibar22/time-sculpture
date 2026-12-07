import * as E from '../engine';
import type { PitchMove } from '../engine';
import { ui as sfx } from '../audio/voices';
import { announce, toast } from './actions';
import { selectedRegion, setCaret } from './editing';
import { useDocStore, useUiStore } from './store';

/*
 * Writing the melody (engine/pitched.ts), as on paper and as in Dorico (user request):
 *
 * - a pitch cursor (`ui.melodyPitch`, drawn as a ghost head at the caret) is set by a letter
 *   (A–G: the nearest octave, in the key), moved by ↑ ↓ (a step in the key), ⇧↑ ⇧↓ (a semitone),
 *   ⌘↑ ⌘↓ (an octave), and given a sign by − (flat), = or + (sharp), 0 (natural);
 * - a digit writes a note of that many pulses at the caret, like a tile, and the caret moves on;
 * - Q (chord) keeps the caret where it is, so the next digit adds a pitch to the same note;
 *   "," (rest) makes the next digit leave that many pulses silent;
 * - ⌥↑ ⌥↓ (and ↑ ↓ with a range) move notes already written; ⌫ takes back the note before
 *   the caret, or empties the range.
 *
 * On touch the pitch pad (PitchPad) gives the same, and a tap on the staff picks a pitch by where
 * it falls (the caret goes there too).
 */

const doc = () => useDocStore.getState().doc;
const ui = () => useUiStore.getState();
const commit = (d: E.Doc, label: string) => useDocStore.getState().commit(d, label);

const fifthsAt = (k: number) => {
  const g = E.buildGrid(doc().meter);
  return E.keyAt(doc().meter, g.times[Math.min(k, g.TS)]!).fifths;
};
const caretK = () => {
  const s = ui();
  if (s.range) return s.range.a;
  // tiles selected: writing begins where they begin (not at a caret left elsewhere)
  const sel = s.selection.length ? selectedRegion() : null;
  if (sel) return sel.a;
  if (s.caret !== null) return s.caret;
  // no caret: after the last note written
  const notes = E.melodyOf(doc().meter);
  return notes.length ? notes[notes.length - 1]!.kb : 0;
};
/** A sign typed before a letter (Dorico's order: "= f" is F♯). */
let pendingSign: number | null = null;
const cursorPitch = (): E.Pitch => E.parsePitch(ui().melodyPitch) ?? E.parsePitch('C5')!;
const setCursor = (p: E.Pitch, hear = true) => {
  const name = E.formatPitch(p);
  ui().set({ melodyPitch: name });
  if (hear) sfx.pitch([name]);
  announce(E.showPitch(p));
};

/** Turn writing the melody on or off (W). Shows the staff where the caret is when needed. */
export function toggleMelodyInput(on = !ui().melodyInput): void {
  const s = ui();
  if (!on) {
    s.set({ melodyInput: false, melodyChord: false, melodyRest: false });
    return announce('Writing tiles again');
  }
  if (s.caret === null && !s.range && !s.selection.length) setCaret(caretK());
  ui().set({
    melodyInput: true,
    melodyChord: false,
    melodyRest: false,
    subPanel: false,
    beatSel: null,
  });
  // the staff must be there to write on
  const d = doc();
  const g = E.buildGrid(d.meter);
  const t = g.times[Math.min(caretK(), g.TS)]!;
  if (s.melody === 'off') ui().set({ melody: 'set' });
  if (ui().melody === 'set' && !E.melodyOver(d, 'set', Math.max(0, t - 1e-6), t + 1e-6)) {
    const r = E.toggleSpan(d, 'melodyStaves', 0, g.TS, true);
    if (r.report.ok) commit(r.doc, 'melody staff');
  }
  toast('Writing notes: a letter or ↑ ↓ for the pitch, a digit for its length. W or Esc to stop');
}

/** A–G: the nearest such pitch to the cursor, with the key's sign. */
export function pitchLetter(step: number): void {
  const cur = cursorPitch();
  const here = E.diatonicOf(cur);
  let best: E.Pitch = cur;
  let bestD = Infinity;
  for (let o = cur.octave - 1; o <= cur.octave + 1; o++) {
    if (o < E.MIN_OCTAVE || o > E.MAX_OCTAVE) continue;
    const alter = pendingSign ?? E.keyAlter(fifthsAt(caretK()), step);
    const p = { step, alter, octave: o };
    const dd = Math.abs(E.diatonicOf(p) - here);
    if (dd < bestD) {
      bestD = dd;
      best = p;
    }
  }
  pendingSign = null;
  setCursor(best);
}

/** The cursor's sign: −1 flat, 0 natural, 1 sharp (the key's own when it is the same). */
export function pitchSign(alter: number): void {
  // as in Dorico the sign may come first: it then goes to the next letter too
  pendingSign = alter;
  const p = cursorPitch();
  setCursor({ ...p, alter: p.alter === alter && alter !== 0 ? 0 : alter });
}

/** ↑ ↓ (and the pad's arrows): the cursor, or the notes of a selection (range or tiles). */
export function pitchMove(move: PitchMove, notes = false): void {
  const reg = selectedRegion();
  if (reg && reg.b > reg.a) return moveNotes(reg.a, reg.b, move);
  if (notes) {
    // ⌥↑ ⌥↓: the note just written (ending at the caret), else the one at the caret
    const k = caretK();
    const n = E.noteEndingAt(doc().meter, k) ?? E.noteAtPulse(doc().meter, k);
    if (!n) return void (sfx.nope(), toast('No note at the caret to move'));
    return moveNotes(n.ka, n.ka, move);
  }
  const p = E.movePitch(cursorPitch(), move, fifthsAt(caretK()));
  if (!p) return void sfx.nope();
  setCursor(p);
}

function moveNotes(a: number, b: number, move: PitchMove): void {
  const r = E.moveMelody(doc(), a, b, move);
  if (!r.report.ok) return void sfx.nope();
  commit(r.doc, 'move notes');
  const n = E.melodyOf(r.doc.meter).find((x) => x.ka >= a && (a === b ? x.ka === a : x.ka < b));
  if (n) {
    const top = E.parsePitch(n.pitches[n.pitches.length - 1]!);
    ui().set({ melodyPitch: n.pitches[n.pitches.length - 1]! });
    sfx.pitch(n.pitches);
    if (top) announce(E.showPitch(top));
  }
}

/** A digit: a note of n pulses at the caret (or a chord's next pitch, or n pulses of rest). */
export function writeNote(n: number, fromKeys = false): void {
  pendingSign = null;
  const s = ui();
  // with a MIDI keyboard the keyboard's keys write; a digit only says how long (as in Dorico)
  if (s.midiIn && !fromKeys && !s.melodyRest && n > 0) {
    ui().set({ melodyLen: n });
    return toast(`Notes of ${n} pulse${n > 1 ? 's' : ''}: play them on the keyboard`);
  }
  let d = doc();
  let g = E.buildGrid(d.meter);
  const k = caretK();
  const kb = s.range && s.range.b > s.range.a && n === 0 ? s.range.b : k + n;
  // writing on past the end: the piece grows by the bars that takes (one step to undo), as it
  // does for tiles
  let grown = 0;
  while (kb > g.TS && grown < 8) {
    const r = E.appendBars(d, 1);
    if (!r.report.ok) break;
    d = r.doc;
    g = E.buildGrid(d.meter);
    grown++;
  }
  if (kb > g.TS) return void (sfx.nope(), toast('Past the end of the piece'));
  if (grown) toast(grown === 1 ? 'A bar added' : `${grown} bars added`);
  if (s.melodyRest) {
    const r = E.eraseMelody(d, k, kb);
    if (r.report.ok || grown) commit(r.report.ok ? r.doc : d, 'rest');
    ui().set({ melodyRest: false });
    return setCaret(kb, { quiet: true });
  }
  const name = s.melodyPitch;
  const there = s.melodyChord ? E.noteAtPulse(d.meter, k) : null;
  const pitches = there && there.ka === k ? [...there.pitches, name] : [name];
  const r = E.writeMelody(d, k, kb, pitches);
  if (!r.report.ok) return void sfx.nope();
  commit(r.doc, 'note');
  if (kb > k) ui().set({ melodyLen: kb - k });
  sfx.pitch(pitches);
  if (!s.melodyChord) setCaret(kb, { quiet: true });
  else ui().set({ caret: k, range: null, rangeAnchor: null });
}

/** Q: chord mode. Leaving it moves the caret past the chord. */
export function toggleChordMode(): void {
  const on = !ui().melodyChord;
  ui().set({ melodyChord: on });
  if (!on) {
    const n = E.noteAtPulse(doc().meter, caretK());
    if (n) setCaret(n.kb, { quiet: true });
  }
  announce(on ? 'Chord: the next notes go together' : 'Chord done');
}

/** ",": the next digit is a rest of that many pulses. */
export function toggleRestNext(): void {
  ui().set({ melodyRest: !ui().melodyRest });
}

/** ⌫: empty the range, else take back the note before the caret (or at it). */
export function eraseBack(): void {
  const s = ui();
  const d = doc();
  const reg = selectedRegion();
  if (reg && reg.b > reg.a) {
    const r = E.eraseMelody(d, reg.a, reg.b);
    if (!r.report.ok) return void sfx.nope();
    commit(r.doc, 'erase notes');
    return setCaret(reg.a, { quiet: true });
  }
  const k = s.caret ?? caretK();
  const n = E.noteEndingAt(d.meter, k) ?? E.noteAtPulse(d.meter, k);
  if (!n) {
    // a rest before: just step back over it to the note before
    const prev = [...E.melodyOf(d.meter)].reverse().find((x) => x.kb <= k);
    if (!prev) return void sfx.nope();
    return setCaret(prev.kb, { quiet: true });
  }
  const r = E.eraseMelody(d, n.ka, n.kb);
  if (!r.report.ok) return void sfx.nope();
  commit(r.doc, 'erase note');
  setCaret(n.ka, { quiet: true });
}

/** A tap on the staff: the caret to that pulse and the cursor to that line or space. */
export function pitchAtStep(k: number, step: number): void {
  const g = E.buildGrid(doc().meter);
  const t = g.times[Math.min(k, g.TS)]!;
  const clef = E.clefAt(doc().meter, t);
  const p = E.pitchOfStep(step, clef, E.keyAt(doc().meter, t).fifths);
  setCaret(k, { quiet: true });
  if (!ui().melodyInput) ui().set({ melodyInput: true });
  setCursor(p);
}

/* ------------------------------------------------------------------ the staff and its view */

/** Show the melody's staff over a stretch (pulses), or hide it there. */
export function toggleMelodyStaffOver(region = selectedRegion()): void {
  const d = doc();
  const g = E.buildGrid(d.meter);
  const a = region && region.b > region.a ? region.a : 0;
  const b = region && region.b > region.a ? region.b : g.TS;
  const covered = E.spanCovers(d.meter, 'melodyStaves', g.times[a]!, g.times[b]!);
  if (ui().melody === 'off') ui().set({ melody: 'set' });
  const r = E.toggleSpan(d, 'melodyStaves', a, b, !covered);
  if (!r.report.ok) return void sfx.nope();
  commit(r.doc, covered ? 'hide melody staff' : 'melody staff');
  toast(covered ? 'Melody staff hidden here' : 'Melody staff', { undo: true });
}

/** The 𝄞 button: the melody's staff on (where set; everywhere when nothing is set) or off. */
export function toggleMelodyView(): void {
  const s = ui();
  if (s.melody !== 'off') {
    s.set({ melody: 'off', melodyInput: false });
    return announce('Melody staff hidden');
  }
  const set = (doc().meter.melodyStaves ?? []).length > 0;
  s.set({ melody: set ? 'set' : 'all' });
  announce('Melody staff shown');
}

/* ------------------------------------------------------------------ keys and clefs */

/** The key from the caret on (null = remove a change there). */
export function setKeyAtCaret(key: E.Key | null): void {
  const k = caretK();
  const r = E.setKey(doc(), k, key);
  if (!r.report.ok) return void sfx.nope();
  commit(r.doc, 'key');
  toast(key ? `Key: ${E.keyName(key)}` : 'Key change removed', { undo: true });
}

/** Treble ↔ bass from the caret on. */
export function toggleClefAtCaret(): void {
  const k = caretK();
  const g = E.buildGrid(doc().meter);
  const now = E.clefAt(doc().meter, g.times[Math.min(k, g.TS)]!);
  const next: E.Clef = now === 'treble' ? 'bass' : 'treble';
  const r = E.setClef(doc(), k, next);
  if (!r.report.ok) return void sfx.nope();
  commit(r.doc, 'clef');
  // keep the cursor on the staff
  const p = cursorPitch();
  if (next === 'bass' && p.octave >= 4)
    ui().set({ melodyPitch: E.formatPitch({ ...p, octave: 3 }) });
  if (next === 'treble' && p.octave <= 3)
    ui().set({ melodyPitch: E.formatPitch({ ...p, octave: 4 }) });
  toast(next === 'bass' ? 'Bass clef from here' : 'Treble clef from here', { undo: true });
}

/** What Transpose works on: the selection's stretch, else the whole piece. */
export function transposeScope(): { a: number; b: number; all: boolean } {
  const reg = selectedRegion();
  const TS = E.buildGrid(doc().meter).TS;
  if (reg && reg.b > reg.a) return { ...reg, all: reg.a === 0 && reg.b >= TS };
  return { a: 0, b: TS, all: true };
}

/** Transpose the selection's notes (or every note): in the key by steps, by semitones, octaves. */
export function transposeNotes(move: PitchMove, words = ''): boolean {
  const { a, b } = transposeScope();
  const r = E.moveMelody(doc(), a, b, move);
  if (!r.report.ok) {
    sfx.nope();
    toast(
      r.report.reason === 'out-of-range'
        ? 'Some notes would go off the staff\u2019s range'
        : 'No notes there to transpose',
    );
    return false;
  }
  commit(r.doc, 'transpose');
  if (words) toast(words, { undo: true });
  return true;
}

/* ------------------------------------------------------------------ the notes' clipboard */

/**
 * ⌘C / ⌘X while writing the melody: the notes that begin in the selection (range or tiles),
 * without the tiles; a cut leaves rests. Returns the text for the system clipboard.
 */
export function copyNotes(cut = false): string | null {
  const reg = selectedRegion();
  if (!reg || reg.b <= reg.a) {
    sfx.nope();
    toast('Select a stretch to copy its notes');
    return null;
  }
  const clip = E.sliceMelody(doc().meter, reg.a, reg.b);
  if (!clip.notes.length) {
    sfx.nope();
    toast('No notes there to copy');
    return null;
  }
  ui().set({ melodyClip: clip });
  const text = E.formatMelodyClip(clip);
  const said = `${clip.notes.length} note${clip.notes.length > 1 ? 's' : ''}`;
  if (cut) {
    const r = E.eraseMelody(doc(), reg.a, reg.b);
    if (r.report.ok) commit(r.doc, 'cut notes');
    setCaret(reg.a);
    toast(`Cut ${said}`, { undo: true });
  } else toast(`Copied ${said} (without the tiles)`);
  return text;
}

/** ⌘V while writing the melody: the notes copied, from the caret (or the range's start). */
export function pasteNotes(clip: E.MelodyClip | null = ui().melodyClip): void {
  if (!clip?.notes.length) {
    sfx.nope();
    return void toast('Nothing to paste. Select notes and copy them first (⌘C)');
  }
  const k = caretK();
  let d = doc();
  // writing on past the end: the bars it needs (as writing a note does)
  let g = E.buildGrid(d.meter);
  let grown = 0;
  while (k + clip.len > g.TS && grown < 8) {
    const r = E.appendBars(d, 1);
    if (!r.report.ok) break;
    d = r.doc;
    g = E.buildGrid(d.meter);
    grown++;
  }
  const r = E.pasteMelody(d, k, clip);
  if (!r.report.ok) return void sfx.nope();
  commit(r.doc, 'paste notes');
  setCaret(Math.min(k + clip.len, E.buildGrid(r.doc.meter).TS));
  toast(
    `Pasted ${clip.notes.length} note${clip.notes.length > 1 ? 's' : ''}${grown ? `, ${grown} bar${grown > 1 ? 's' : ''} added` : ''}`,
    { undo: true },
  );
}

/* ------------------------------------------------------------------ a MIDI keyboard */

let chordAt: number | null = null;

/**
 * A key played on a MIDI keyboard (state/midiIn.ts): spelled in the key at the caret, written as
 * a note of the length used last. Played while another key is still held, it joins that note
 * (a chord).
 */
export function midiNote(midi: number, joins: boolean): void {
  const s = ui();
  if (!s.melodyInput) return;
  const d = doc();
  const name = E.formatPitch(E.spell(midi, fifthsAt(caretK())));
  if (joins && chordAt !== null) {
    const n = E.noteAtPulse(d.meter, chordAt);
    if (n && n.ka === chordAt && !n.pitches.includes(name)) {
      const r = E.writeMelody(d, n.ka, n.kb, [...n.pitches, name]);
      if (r.report.ok) {
        commit(r.doc, 'note');
        ui().set({ melodyPitch: name });
        sfx.pitch([name]);
      }
      return;
    }
  }
  chordAt = caretK();
  ui().set({ melodyPitch: name, melodyChord: false, melodyRest: false });
  writeNote(s.melodyLen, true);
  const p = E.parsePitch(name);
  if (p) announce(E.showPitch(p));
}
