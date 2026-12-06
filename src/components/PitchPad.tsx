import * as E from '../engine';
import {
  pitchLetter,
  pitchMove,
  pitchSign,
  toggleChordMode,
  toggleClefAtCaret,
  toggleMelodyInput,
  toggleRestNext,
} from '../state/melody';
import { midiAvailable, toggleMidiIn } from '../state/midiIn';
import { useUiStore } from '../state/store';

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;

/**
 * The pitch pad (touch, and a reminder on a computer): while the melody is written it sits over
 * the number pad, whose digits then write notes of that many pulses. Shaped after the note-input
 * pads of Dorico for iPad and StaffPad: the seven letters (the nearest octave, in the key), the
 * signs, a step and an octave up and down, chord and rest, the clef. A tap on the staff picks a
 * pitch too.
 */
export function PitchPad() {
  const pitch = useUiStore((s) => s.melodyPitch);
  const chord = useUiStore((s) => s.melodyChord);
  const rest = useUiStore((s) => s.melodyRest);
  const midi = useUiStore((s) => s.midiIn);
  const len = useUiStore((s) => s.melodyLen);
  const set = useUiStore((s) => s.set);
  const p = E.parsePitch(pitch);
  const key = (
    label: string,
    title: string,
    run: () => void,
    opts: { on?: boolean; cls?: string; testid?: string } = {},
  ) => (
    <button
      key={label}
      type="button"
      className={`pkey${opts.cls ? ` ${opts.cls}` : ''}${opts.on ? ' on' : ''}`}
      title={title}
      aria-pressed={opts.on}
      data-testid={opts.testid}
      onClick={run}
    >
      {label}
    </button>
  );
  return (
    <div className="pitchpad" role="group" aria-label="Pitch pad">
      <div className="pitchpad-head">
        <span className="pitch-now" aria-live="polite">
          <span className="sr-only">Pitch </span>
          {p ? E.showPitch(p) : pitch}
        </span>
        <span className="pitch-hint">
          {rest
            ? 'Next: a rest'
            : chord
              ? 'Chord: the next note joins this one'
              : midi
                ? `Play a key: ${len} pulse${len > 1 ? 's' : ''} (a digit sets it)`
                : 'A digit writes it'}
        </span>
        {key('Clef', 'Treble or bass clef from the caret (⇧L)', toggleClefAtCaret)}
        {key('Key…', 'A key from the caret (⇧K)', () => set({ keyDialog: true }))}
        {key('Transpose…', 'Transpose the selection, or every note (T)', () =>
          set({ transposeDialog: true }),
        )}
        {key('Done', 'Stop writing notes (W, Esc)', () => toggleMelodyInput(false), {
          testid: 'melody-done',
        })}
      </div>
      <div className={`pitchpad-keys${midiAvailable() ? ' midi' : ''}`}>
        {LETTERS.map((l, i) =>
          key(l, `${l}: the nearest one (${l.toLowerCase()})`, () => pitchLetter((i + 0) % 7), {
            on: p?.step === i,
            cls: 'letter',
            testid: `pitch-${l}`,
          }),
        )}
        {key('♭', 'Flat (−)', () => pitchSign(-1), { on: p?.alter === -1, cls: 'sign' })}
        {key('♮', 'Natural (0)', () => pitchSign(0), { cls: 'sign' })}
        {key('♯', 'Sharp (=)', () => pitchSign(1), { on: p?.alter === 1, cls: 'sign' })}
        {key('▲', 'A step up, in the key (↑)', () => pitchMove({ by: 'step', n: 1 }), {
          testid: 'pitch-up',
        })}
        {key('▼', 'A step down, in the key (↓)', () => pitchMove({ by: 'step', n: -1 }), {
          testid: 'pitch-down',
        })}
        {key('8↑', 'An octave up (⌘↑)', () => pitchMove({ by: 'octave', n: 1 }), { cls: 'oct' })}
        {key('8↓', 'An octave down (⌘↓)', () => pitchMove({ by: 'octave', n: -1 }), {
          cls: 'oct',
        })}
        {key(
          'Chord',
          'Chord: the next digit adds this pitch to the same note (Q)',
          toggleChordMode,
          {
            on: chord,
            cls: 'word',
            testid: 'melody-chord',
          },
        )}
        {key('Rest', 'The next digit is a rest (,)', toggleRestNext, { on: rest, cls: 'word' })}
        {midiAvailable() &&
          key(
            'MIDI',
            'Write from a MIDI keyboard: a key writes a note, a digit sets its length',
            () => void toggleMidiIn(),
            {
              on: midi,
              cls: 'word',
              testid: 'melody-midi',
            },
          )}
      </div>
    </div>
  );
}
