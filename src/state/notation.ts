import * as E from '../engine';
import type { ItemId, Note, NotesMode } from '../engine';
import { ui as sfx } from '../audio/voices';
import { announce, toast } from './actions';
import { selectedRegion } from './editing';
import { colorTargets } from './tileColors';
import { useDocStore, useUiStore } from './store';

/*
 * The notation layer (engine/notation.ts): where notes are shown, how a group is played inside,
 * on which drum. Every change here is one undo step; the view (where set / everywhere / off) is a
 * device preference.
 */

const doc = () => useDocStore.getState().doc;
const ui = () => useUiStore.getState();
const commit = (d: E.Doc, label: string) => useDocStore.getState().commit(d, label);

/** The stretch N works on (pulses): a range, the selected tiles, else the tile at the caret. */
export function notesRegion(): { a: number; b: number } | null {
  const r = selectedRegion();
  if (r && r.b > r.a) return r;
  const id = colorTargets()[0];
  return id ? E.spanOf(doc(), [id]) : null;
}

/** Are notes shown all over this stretch (pulses)? */
export function notesShownOver(region: { a: number; b: number } | null): boolean {
  if (!region || region.b <= region.a) return false;
  const s = ui();
  if (s.notes === 'all') return true;
  if (s.notes === 'off') return false;
  const g = E.buildGrid(doc().meter);
  return E.spanCovers(doc().meter, 'staves', g.times[region.a]!, g.times[region.b]!);
}

const pulsesWord = (n: number) => `${n} pulse${n === 1 ? '' : 's'}`;

/**
 * N: show the notes under a stretch (a tile, a selection, a range), or hide them there when they
 * are shown. With the view on Off it comes back on; with Everywhere, the choice is kept for when
 * the view is back on Where set (said in the toast).
 */
export function toggleNotesOver(region: { a: number; b: number } | null = notesRegion()): void {
  if (!region || region.b <= region.a) {
    sfx.nope();
    return void toast('Select tiles (or put the caret in one) to show their notes');
  }
  const s = ui();
  const d = doc();
  const g = E.buildGrid(d.meter);
  const covered = E.spanCovers(d.meter, 'staves', g.times[region.a]!, g.times[region.b]!);
  if (s.notes === 'off') {
    // the notes were hidden: show them again, and here too
    s.set({ notes: 'set' });
    if (!covered) {
      const r = E.toggleSpan(d, 'staves', region.a, region.b, true);
      if (r.report.ok) commit(r.doc, 'show notes');
    }
    announce('Notes shown');
    return void toast('Notes shown again', { action: { label: 'Hide all', run: () => setNotesMode('off') } });
  }
  const r = E.toggleSpan(d, 'staves', region.a, region.b, !covered);
  if (!r.report.ok) return void sfx.nope();
  commit(r.doc, covered ? 'hide notes' : 'show notes');
  if (s.notes === 'all')
    return void toast(
      covered
        ? 'Hidden here once the notes are shown only where set'
        : 'Kept for when the notes are shown only where set',
      { action: { label: 'Where set', run: () => setNotesMode('set') } },
    );
  announce(covered ? 'Notes hidden here' : 'Notes shown here');
  toast(covered ? 'Notes hidden here' : `Notes under ${pulsesWord(region.b - region.a)}`, {
    undo: true,
  });
}

/** Notes under the whole of row r (the bar page of the menu). */
export function toggleNotesRow(region: { a: number; b: number }): void {
  toggleNotesOver(region);
}

/** Where set / everywhere / off (a device preference: the view, not the piece). */
export function setNotesMode(mode: NotesMode): void {
  ui().set({ notes: mode });
  announce(
    mode === 'off'
      ? 'Notes hidden'
      : mode === 'all'
        ? 'Notes under every row'
        : 'Notes where they are set',
  );
}

/** The notes view on and off (the score's ♪ button): Off ↔ where set (or everywhere). */
export function toggleNotesView(): void {
  const s = ui();
  if (s.notes !== 'off') return setNotesMode('off');
  const d = doc();
  // nothing set anywhere: turning them on shows them under every row
  setNotesMode(d.meter.staves?.length ? 'set' : 'all');
}

/** Are long strokes tied at the beat lines all over this stretch? */
export function tiedOver(region: { a: number; b: number } | null): boolean {
  if (!region || region.b <= region.a) return false;
  const g = E.buildGrid(doc().meter);
  return E.spanCovers(doc().meter, 'tied', g.times[region.a]!, g.times[region.b]!);
}

/** Long strokes here tied at the beat lines, or (when they are) one note each again. */
export function toggleTiesOver(region: { a: number; b: number } | null = notesRegion()): void {
  if (!region || region.b <= region.a) return void sfx.nope();
  const had = tiedOver(region);
  const r = E.toggleSpan(doc(), 'tied', region.a, region.b, !had);
  if (!r.report.ok) return void sfx.nope();
  commit(r.doc, had ? 'one note' : 'tie at beats');
  announce(had ? 'One note per stroke here' : 'Tied at the beat lines here');
}

/** Ties at the beat lines in the whole piece, or nowhere (the default). */
export function setTiesEverywhere(on: boolean): void {
  const d = doc();
  const g = E.buildGrid(d.meter);
  const meter = E.withForm(d.meter, {
    ...E.formOf(d.meter),
    tied: on ? [{ a: 0, b: g.NB }] : [],
  });
  if (JSON.stringify(meter.tied ?? []) === JSON.stringify(d.meter.tied ?? [])) return;
  commit({ ...d, meter }, on ? 'tie everywhere' : 'tie nowhere');
}

/** How a group is played: these strokes (one undo step); its notes are shown if they were not. */
export function applyStrokes(id: ItemId, strokes: readonly number[], label = 'strokes'): boolean {
  const d = doc();
  let next = E.setStrokes(d, id, strokes);
  if (next === d) return false;
  next = withNotesShown(next, id);
  commit(next, label);
  return true;
}

/** The document with the notes of this group shown (when they are not), in the same step. */
function withNotesShown(d: E.Doc, id: ItemId): E.Doc {
  const s = ui();
  if (s.notes === 'off') s.set({ notes: 'set' });
  if (s.notes === 'all') return d;
  const span = E.spanOf(d, [id]);
  if (!span) return d;
  const g = E.buildGrid(d.meter);
  if (E.spanCovers(d.meter, 'staves', g.times[span.a]!, g.times[span.b]!)) return d;
  const r = E.toggleSpan(d, 'staves', span.a, span.b, true);
  return r.report.ok ? r.doc : d;
}

/** A tap on a note in the staff: its stroke goes to the other drum. */
export function flipNote(note: Note): void {
  const d = doc();
  const next = E.flipStroke(d, note.id, note.stroke);
  if (next === d) return;
  commit(next, 'drum');
  const v = E.strokesOf(next, note.id)[note.stroke]!;
  sfx.stroke(Math.abs(v), v < 0);
  announce(v < 0 ? 'Low drum' : 'High drum');
}

/** Every stroke of the tiles here on the low drum, or (when they all are) the high one. */
export function toggleLowDrum(): void {
  const ids = colorTargets();
  if (!ids.length) return void sfx.nope();
  const d = doc();
  const low = !E.allLow(d, ids);
  let next = E.setDrum(d, ids, low);
  if (next === d) return;
  for (const id of ids) next = withNotesShown(next, id);
  commit(next, low ? 'low drum' : 'high drum');
  announce(low ? 'Low drum' : 'High drum');
}

/** ⇧N: how the tile here is played (the notes dialog), its notes shown if they were not. */
export function openNotes(): void {
  const id = colorTargets()[0];
  if (!id) {
    sfx.nope();
    return void toast('Select a tile (or put the caret in one) to say how it is played');
  }
  const d = doc();
  const next = withNotesShown(d, id);
  if (next !== d) commit(next, 'show notes');
  ui().set({ notesDialog: { id }, selection: [id], anchor: id, range: null });
}

/** The next / previous sounding group from this one (the dialog's Next and Previous). */
export function neighbourTile(id: ItemId, dir: 1 | -1): ItemId | null {
  const sounds = doc().items.filter((x) => x.kind === 'sound');
  const i = sounds.findIndex((x) => x.id === id);
  return sounds[i + dir]?.id ?? null;
}
