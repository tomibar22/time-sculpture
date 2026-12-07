import { blankDoc } from '../state/defaults';
import { announce, clearSelection, toast } from '../state/actions';
import { useDocStore, useUiStore } from '../state/store';
import { chordOf } from '../engine';
import type { Doc } from '../engine';
import {
  currentPieceId,
  deletePiece,
  listPieces,
  loadPiece,
  loadShelf,
  newId,
  savePiece,
  setCurrentPieceId,
  writeShelf,
} from './library';
import { newer, readFolder } from './shelf';
import type { Folder, Place } from './shelf';
import { decodeShare, encodeShare, fromSaved, toSaved } from './serialize';
import type { SavedPiece } from './serialize';
import { startSync } from './sync';

/** Glue between the stores and the IndexedDB library: open, autosave, share. */

const ui = () => useUiStore.getState();

export function currentSaved(): SavedPiece {
  const { tempo, currentName, perRow, fitRows } = ui();
  return toSaved(useDocStore.getState().doc, currentName, { tempo, perRow, fitRows });
}

/** Make a parsed file (any version) the open composition. Returns its name. */
function adopt(id: string, raw: unknown, rename?: (name: string) => string): string {
  const parsed = fromSaved(raw);
  const { doc, settings } = parsed;
  const name = rename ? rename(parsed.name) : parsed.name;
  useDocStore.getState().load(doc);
  clearSelection();
  ui().set({
    currentId: id,
    currentName: name,
    tempo: settings.tempo,
    perRow: settings.perRow ?? 1,
    fitRows: settings.fitRows ?? false,
    preview: null,
    fillPanel: null,
    subPanel: false,
    beatSel: null,
    overview: false,
    selection: [],
    caret: null,
    range: null,
  });
  // opening is not editing: saving it again unchanged must keep its date (otherwise an old copy
  // opened on one device would look newer than the edits made since on another)
  lastSaved = id + JSON.stringify(currentSaved());
  return name;
}

/** What was last written for the open piece, so a save with nothing new keeps its date. */
let lastSaved = '';

/** Is there an edit not yet written? (The autosave waits 400 ms.) */
let pending = false;

/** The date given to the open piece's last edit here (the sync sends it when the app leaves). */
let lastEdit: { id: string; updated: number } | undefined;

/**
 * The open piece as it is now, dated at once if it changed (nothing waits for storage): what
 * the sync sends when the app leaves the screen, before iOS freezes it. `updated` is the date
 * of the last edit made here, if any. The library write it starts finishes on its own.
 */
export function openPieceNow(): { id: string; piece: SavedPiece; updated?: number } | null {
  const id = ui().currentId;
  if (!id) return null;
  const { piece, write } = stamp(id);
  write.catch(() => undefined); // storage unavailable (private mode): it is still sent
  return { id, piece, updated: lastEdit?.id === id ? lastEdit.updated : undefined };
}

/** Date the open piece now if it changed since it was last written, and start writing it. */
function stamp(id: string): { piece: SavedPiece; write: Promise<void> } {
  const piece = currentSaved();
  const json = id + JSON.stringify(piece);
  pending = false;
  clearTimeout(saveTimer);
  if (json === lastSaved) return { piece, write: savePiece(id, piece, { touch: false }) };
  lastSaved = json;
  lastEdit = { id, updated: Date.now() };
  return { piece, write: savePiece(id, piece, { updated: lastEdit.updated }) };
}

/**
 * The open piece goes on under another id (the sync keeps this device's version as a copy when
 * the same piece was changed on another device meanwhile).
 */
export function rekeyOpen(id: string, name: string, updated: number): void {
  ui().set({ currentId: id, currentName: name });
  lastSaved = id + JSON.stringify(currentSaved());
  lastEdit = { id, updated };
}

export async function saveNow(): Promise<void> {
  const id = ui().currentId;
  if (!id) return;
  await stamp(id).write;
}

let saveTimer: number | undefined;
function scheduleSave(): void {
  clearTimeout(saveTimer);
  pending = true;
  saveTimer = window.setTimeout(() => void saveNow(), 400);
}

/**
 * A newer version of the open piece came from another device: show it (the undo history starts
 * again). Not while an edit here is still waiting to be saved: that one is newer.
 */
export function reloadOpen(id: string, piece: SavedPiece): boolean {
  if (pending || id !== ui().currentId) return false;
  adopt(id, piece);
  return true;
}

/** Load the share link, or the last piece, or create the first one. Then autosave on change. */
export async function initSession(): Promise<void> {
  const hash = location.hash;
  let loaded = false;
  if (hash.startsWith('#s=')) {
    try {
      const piece = await decodeShare(decodeURIComponent(hash.slice(3)));
      const id = newId();
      adopt(id, piece, (n) => `${n} (shared)`);
      await savePiece(id, currentSaved());
      toast('Opened a shared composition. It is saved in your library.');
      loaded = true;
    } catch {
      toast('That share link could not be read.');
    }
    history.replaceState(null, '', location.pathname + location.search);
  }
  if (!loaded) {
    try {
      const id = await currentPieceId();
      const piece = id ? await loadPiece(id) : undefined;
      if (id && piece) adopt(id, piece);
      else {
        const nid = newId();
        ui().set({ currentId: nid, currentName: 'First phrase' });
        await savePiece(nid, currentSaved());
      }
    } catch {
      // storage unavailable (private mode): keep working in memory
    }
  }
  useDocStore.subscribe((s, prev) => {
    if (s.version !== prev.version) scheduleSave();
  });
  useUiStore.subscribe((s, prev) => {
    if (
      s.tempo !== prev.tempo ||
      s.currentName !== prev.currentName ||
      s.perRow !== prev.perRow ||
      s.fitRows !== prev.fitRows
    )
      scheduleSave();
  });
  window.addEventListener('pagehide', () => void saveNow());
  // iOS may suspend a home-screen app without `pagehide`: save when it leaves the screen too
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void saveNow();
  });
  // ask the browser to keep the library (otherwise it may be evicted when storage runs low)
  void navigator.storage?.persist?.().catch(() => undefined);
  startSync();
  // lets tests (and anything else) know the composition is loaded and edits are safe
  document.documentElement.dataset.ready = '1';
}

/* ------------------------------------------------------------------ library actions */

export async function openPiece(id: string): Promise<void> {
  await saveNow();
  const piece = await loadPiece(id);
  if (!piece) return toast('That composition is gone.');
  const name = adopt(id, piece);
  await setCurrentPieceId(id);
  announce(`Opened ${name}`);
}

export async function createPiece(doc: Doc = blankDoc(), name = 'Untitled'): Promise<void> {
  await saveNow();
  const id = newId();
  useDocStore.getState().load(doc);
  clearSelection();
  ui().set({
    currentId: id,
    currentName: name,
    caret: null,
    range: null,
    preview: null,
    fillPanel: null,
    subPanel: false,
    beatSel: null,
    overview: false,
  });
  await savePiece(id, currentSaved());
  announce(`New composition: ${name}`);
}

export async function duplicatePiece(): Promise<void> {
  await createPiece(useDocStore.getState().doc, `${ui().currentName} copy`);
  toast('Duplicated. You are now editing the copy.');
}

export function renamePiece(name: string): void {
  const n = name.trim();
  if (n) ui().set({ currentName: n });
}

export async function removePiece(id: string, opts: { remote?: boolean } = {}): Promise<void> {
  const wasOpen = id === ui().currentId;
  // forget it first: opening the next piece saves "the current one", which would bring it back
  if (wasOpen) {
    clearTimeout(saveTimer);
    ui().set({ currentId: null });
  }
  await deletePiece(id, opts);
  if (wasOpen) {
    const rest = await listPieces();
    if (rest[0]) await openPiece(rest[0].id);
    else await createPiece();
  }
}

export { listPieces };

/** A safe file name from a title (keeps letters in any script). */
export const fileName = (title: string, ext: string) =>
  `${title.replace(/[\\/:*?"<>|]+/g, '').trim() || 'composition'}.${ext}`;

/**
 * Hand a file to the user. On phones the share sheet ("Save to Files", AirDrop…) is the natural
 * way; elsewhere it downloads.
 */
export async function deliverFile(blob: Blob, name: string): Promise<void> {
  const file = new File([blob], name, { type: blob.type });
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  if (coarse && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
    }
  }
  // a computer: the browser's own "Save as" where there is one (it says where the file went,
  // and is never held back as an "automatic download"); not under test automation
  const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  if (!coarse && picker && !navigator.webdriver) {
    try {
      const ext = name.slice(name.lastIndexOf('.'));
      const handle = await picker({
        suggestedName: name,
        types: blob.type ? [{ description: name, accept: { [blob.type]: [ext] } }] : undefined,
      });
      const w = await handle.createWritable();
      await w.write(blob);
      await w.close();
      toast(`Saved ${handle.name}`);
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      // no permission for a dialog now (too long since the click), or refused: download instead
    }
  }
  const save = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    // inside the open dialog when there is one: the rest of the page is inert under it
    (document.querySelector('dialog[open]') ?? document.body).append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };
  save();
  // the browser may have held it back without a word: the button downloads it by hand
  if (!coarse) toast(`${name} is in your downloads`, { action: { label: 'Download', run: save } });
}

interface SavePicker {
  (opts: {
    suggestedName: string;
    types?: { description: string; accept: Record<string, string[]> }[];
  }): Promise<{
    name: string;
    createWritable(): Promise<{ write(b: Blob): Promise<void>; close(): Promise<void> }>;
  }>;
}

export async function exportFile(): Promise<void> {
  const piece = currentSaved();
  const blob = new Blob([JSON.stringify(piece, null, 2) + '\n'], { type: 'application/json' });
  await deliverFile(blob, fileName(piece.title, 'timesculpture.json'));
}

export async function importFile(file: File): Promise<void> {
  try {
    const raw: unknown = JSON.parse(await file.text());
    if ((raw as Partial<Backup> | null)?.format === 'time-sculpture-library') {
      const n = await restoreBackup(raw as Backup);
      return toast(
        n
          ? `${n} composition${n === 1 ? '' : 's'} added from the backup`
          : 'Everything in that backup is already here',
      );
    }
    fromSaved(raw); // validate before touching anything
    await saveNow();
    const id = newId();
    const name = adopt(id, raw);
    await savePiece(id, currentSaved());
    toast(`Imported ${name}`);
  } catch (e) {
    toast(e instanceof Error ? e.message : 'That file could not be read.');
  }
}

/** The piece for a notation program: MusicXML (Dorico, Sibelius, MuseScore, Finale…). */
export async function exportMusicXml(): Promise<void> {
  const { musicXml } = await import('../export/musicxml');
  const { tempo, currentName } = ui();
  const xml = musicXml(useDocStore.getState().doc, currentName, tempo);
  await deliverFile(
    new Blob([xml], { type: 'application/vnd.recordare.musicxml+xml' }),
    fileName(currentName, 'musicxml'),
  );
}

/** The piece as it is heard, for a DAW or any player: a MIDI file. */
export async function exportMidi(): Promise<void> {
  const { midiFile } = await import('../export/midi');
  const { tempo, currentName } = ui();
  const bytes = midiFile(useDocStore.getState().doc, currentName, tempo);
  await deliverFile(
    new Blob([bytes as BlobPart], { type: 'audio/midi' }),
    fileName(currentName, 'mid'),
  );
}

/** The first page of the printed sheet as a picture (PNG), to send or post. */
export async function exportImage(): Promise<void> {
  const { renderSheet } = await import('../export/sheet');
  const { tempo, currentName, perRow, fitRows, notes, melody, staffGuides, notesReal } = ui();
  const pages = await renderSheet({
    doc: useDocStore.getState().doc,
    title: currentName,
    tempo,
    perRow,
    fitRows,
    notes,
    melody,
    staffGuides,
    notesReal,
    crop: true,
  });
  const blob = await new Promise<Blob | null>((res) => pages[0]!.toBlob(res, 'image/png'));
  if (!blob) return toast('The picture could not be made.');
  await deliverFile(blob, fileName(currentName, 'png'));
}

/** The phrase as plain text ("3 3 2 | 3 (1) 3 2 4"): paste it in a message, or back in here. */
export function phraseText(): string {
  const doc = useDocStore.getState().doc;
  const si = doc.items.findIndex((x) => x.kind === 'space');
  const side = (xs: typeof doc.items) =>
    xs
      .map((x) => {
        if (x.kind === 'rest') return `(${x.n})`;
        const c = chordOf(doc, x.id);
        return c ? `${x.n}[${c.replace(/[[\]]/g, '')}]` : `${x.n}`;
      })
      .join(' ');
  const open = doc.items[si]!.n;
  return [side(doc.items.slice(0, si)), open ? `[${open} open]` : '', side(doc.items.slice(si + 1))]
    .filter(Boolean)
    .join(open ? '  ' : ' | ');
}

/* ------------------------------------------------------------------ backup of the whole library */

export interface Backup {
  format: 'time-sculpture-library';
  version: 1;
  saved: string;
  pieces: { id: string; updated: number; piece: SavedPiece }[];
  /** The folders, and the folder each piece is in (optional: older backups have none). */
  folders?: Record<string, { name: string; parent: string | null; updated: number }>;
  places?: Record<string, { folder: string | null; updated: number }>;
}

/** Every composition in one file, to keep somewhere safe or move to another device. */
export async function exportBackup(): Promise<void> {
  await saveNow();
  const entries = await listPieces();
  const pieces: Backup['pieces'] = [];
  for (const e of entries) {
    const piece = await loadPiece(e.id);
    if (piece) pieces.push({ id: e.id, updated: e.updated, piece });
  }
  const shelf = await loadShelf();
  const folders: NonNullable<Backup['folders']> = {};
  for (const [id, f] of Object.entries(shelf.folders))
    if (!f.deleted) folders[id] = { name: f.name, parent: f.parent, updated: f.updated };
  const places: NonNullable<Backup['places']> = {};
  for (const e of entries) {
    const p = shelf.places[e.id];
    if (p?.folder && folders[p.folder]) places[e.id] = p;
  }
  const backup: Backup = {
    format: 'time-sculpture-library',
    version: 1,
    saved: new Date().toISOString(),
    pieces,
    ...(Object.keys(folders).length ? { folders, places } : {}),
  };
  const day = backup.saved.slice(0, 10);
  await deliverFile(
    new Blob([JSON.stringify(backup) + '\n'], { type: 'application/json' }),
    `Time Sculpture library ${day}.json`,
  );
}

/**
 * Bring a backup in: every piece in it joins the library. A piece that is still here unchanged
 * is skipped; one that has changed since comes in beside it as "(from backup)". Nothing is
 * replaced or deleted. Returns how many were added.
 */
async function restoreBackup(raw: Backup): Promise<number> {
  const have = new Map((await listPieces()).map((e) => [e.id, e]));
  const shelf = await loadShelf();
  // folders come back where they are missing or older here; a piece goes into its folder
  const folders: Record<string, Folder> = {};
  for (const [id, rf] of Object.entries(raw.folders ?? {})) {
    if (!/^[\w-]{1,80}$/.test(id)) continue;
    const f = readFolder(rf, Number(rf?.updated) || Date.now());
    if (f && newer(shelf.folders[id], f)) folders[id] = f;
  }
  const places: Record<string, Place> = {};
  const placeOf = (from: string, to: string) => {
    const p = raw.places?.[from];
    if (typeof p?.folder !== 'string' || !(p.folder in (raw.folders ?? {}))) return;
    if (to === from && shelf.places[to]) return; // placed here already: that stays
    places[to] = { folder: p.folder, updated: Date.now() };
  };
  let added = 0;
  for (const entry of raw.pieces ?? []) {
    try {
      fromSaved(entry.piece); // only pieces that read cleanly
    } catch {
      continue;
    }
    const here = have.has(entry.id) ? await loadPiece(entry.id) : undefined;
    if (here && JSON.stringify(here) === JSON.stringify(entry.piece)) continue;
    const piece = here
      ? { ...entry.piece, title: `${entry.piece.title} (from backup)` }
      : entry.piece;
    const id = here ? newId() : entry.id;
    await savePiece(id, piece, {
      current: false,
      updated: Number(entry.updated) || Date.now(),
    });
    placeOf(entry.id, id);
    added++;
  }
  if (Object.keys(folders).length || Object.keys(places).length)
    await writeShelf({ folders, places });
  return added;
}

export async function shareLink(): Promise<string> {
  const code = await encodeShare(currentSaved());
  return `${location.origin}${location.pathname}#s=${code}`;
}

/** Save the composition as a printed score sheet (PDF). The renderer loads on demand. */
export async function exportPdf(): Promise<void> {
  const { sheetPdf } = await import('../export/sheet');
  const { tempo, currentName, perRow, fitRows, notes, melody, staffGuides, notesReal } = ui();
  toast('Preparing the PDF…');
  const blob = await sheetPdf({
    doc: useDocStore.getState().doc,
    title: currentName,
    tempo,
    perRow,
    notes,
    melody,
    staffGuides,
    notesReal,
    fitRows,
  });
  await deliverFile(blob, fileName(currentName, 'pdf'));
}
