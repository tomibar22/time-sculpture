import { midiNote } from './melody';
import { announce, toast } from './actions';
import { useUiStore } from './store';

/*
 * Notes from a MIDI keyboard (Web MIDI: Chrome, Edge, Firefox; not Safari, so not on the iPhone
 * or iPad). While the melody is being written and this is on, a key pressed writes a note at the
 * caret (the length used last; a digit sets it), and keys pressed while another is held join it
 * as a chord.
 */

type Port = {
  name?: string | null;
  onmidimessage: ((e: { data: Uint8Array | null }) => void) | null;
};
type Access = {
  inputs: Map<string, Port>;
  onstatechange: (() => void) | null;
};

let access: Access | null = null;
const held = new Set<number>();

export const midiAvailable = (): boolean =>
  typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator;

const onMessage = (e: { data: Uint8Array | null }) => {
  const d = e.data;
  if (!d || d.length < 3) return;
  const kind = d[0]! & 0xf0;
  const note = d[1]!;
  if (kind === 0x90 && d[2]! > 0) {
    const joins = held.size > 0;
    held.add(note);
    midiNote(note, joins);
  } else if (kind === 0x80 || kind === 0x90) held.delete(note);
};

const listen = (on: boolean) => {
  if (!access) return;
  for (const input of access.inputs.values()) input.onmidimessage = on ? onMessage : null;
  access.onstatechange = on ? () => listen(true) : null;
};

/** Turn the MIDI keyboard on or off. */
export async function toggleMidiIn(on = !useUiStore.getState().midiIn): Promise<void> {
  held.clear();
  if (!on) {
    listen(false);
    useUiStore.getState().set({ midiIn: false });
    return announce('MIDI keyboard off');
  }
  if (!midiAvailable()) return toast('This browser has no MIDI (try Chrome or Edge)');
  try {
    access ??= (await (
      navigator as unknown as { requestMIDIAccess: () => Promise<Access> }
    ).requestMIDIAccess()) as Access;
  } catch {
    return toast('MIDI was not allowed');
  }
  listen(true);
  useUiStore.getState().set({ midiIn: true });
  const names = [...access.inputs.values()].map((x) => x.name).filter(Boolean);
  toast(
    names.length
      ? `MIDI: ${names.join(', ')}. Play a note to write it; a digit sets its length`
      : 'No MIDI keyboard found yet: plug one in',
  );
}
