// @vitest-environment jsdom
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as E from '../engine';
import { docFrom, makeMeter } from '../engine';
import { MIDI_PPQ, midiFile } from './midi';
import { musicXml } from './musicxml';

const parse = (xml: string) => {
  const d = new DOMParser().parseFromString(xml, 'application/xml');
  expect(d.querySelector('parsererror')).toBeNull();
  return d;
};
const num = (el: Element, sel: string) => Number(el.querySelector(sel)?.textContent);

/** Read a format-0 file back: notes (on tick, off tick, pitch), tempo changes and the end. */
function readMidi(bytes: Uint8Array) {
  const head = new TextDecoder('latin1').decode(bytes.slice(0, 4));
  const ppq = (bytes[12]! << 8) | bytes[13]!;
  const len = (bytes[18]! << 24) | (bytes[19]! << 16) | (bytes[20]! << 8) | bytes[21]!;
  let i = 22;
  let tick = 0;
  const on = new Map<number, number>();
  const notes: { on: number; off: number; pitch: number; ch: number; vel: number }[] = [];
  const vel = new Map<number, number>();
  const tempi: { tick: number; us: number }[] = [];
  let end = -1;
  while (i < 22 + len) {
    let delta = 0;
    for (;;) {
      const b = bytes[i++]!;
      delta = (delta << 7) | (b & 0x7f);
      if (!(b & 0x80)) break;
    }
    tick += delta;
    const status = bytes[i++]!;
    if (status === 0xff) {
      const type = bytes[i++]!;
      const n = bytes[i++]!;
      if (type === 0x51)
        tempi.push({ tick, us: (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]! });
      if (type === 0x2f) end = tick;
      i += n;
    } else {
      const pitch = bytes[i++]!;
      const v = bytes[i++]!;
      const key = (status & 15) * 128 + pitch;
      if ((status & 0xf0) === 0x90) {
        on.set(key, tick);
        vel.set(key, v);
      } else
        notes.push({
          on: on.get(key)!,
          off: tick,
          pitch,
          ch: (status & 15) + 1,
          vel: vel.get(key)!,
        });
    }
  }
  return { head, ppq, len, total: bytes.length, notes, tempi, end };
}

describe('MIDI export', () => {
  it('writes every sounding group as a note, in beats', () => {
    // 4 beats × 2 bars at 4:1: 3 3 2 | space 8 | (2) 3 3 … wait for the ending
    const doc = docFrom(makeMeter(4, 2, 4), [3, 3, [2], '|', 4, 4]);
    const m = readMidi(midiFile(doc, 'Phrase', 120));
    expect(m.head).toBe('MThd');
    expect(m.ppq).toBe(MIDI_PPQ);
    expect(m.total).toBe(22 + m.len);
    expect(m.tempi).toEqual([{ tick: 0, us: 500_000 }]);
    expect(m.end).toBe(8 * MIDI_PPQ);
    const q = MIDI_PPQ / 4;
    expect(m.notes.map((n) => n.on).sort((a, b) => a - b)).toEqual([0, 3 * q, 24 * q, 28 * q]);
    // longer groups sound lower
    const byOn = [...m.notes].sort((a, b) => a.on - b.on);
    expect(byOn[0]!.pitch).toBeGreaterThan(byOn[2]!.pitch);
  });

  it('plays repeats out and changes tempo at a modulation', () => {
    let doc = docFrom(makeMeter(4, 2, 2), [2, 2, 2, 2, '|', 4, 4]);
    doc = E.toggleRepeatEnd(doc, 8).doc; // bar 1 twice
    doc = E.addSection(doc, 4, { from: 2, to: 3, beatsPerBar: 4 }).doc;
    const m = readMidi(midiFile(doc, 'x', 60));
    expect(m.end).toBe(12 * MIDI_PPQ);
    expect(m.notes).toHaveLength(4 + 4 + 2);
    // ♩60, then 2:1 = 3:1 → ♩40 from the second bar (after the repeat: beat 8 as heard)
    expect(m.tempi).toEqual([
      { tick: 0, us: 1_000_000 },
      { tick: 8 * MIDI_PPQ, us: 1_500_000 },
    ]);
  });
});

describe('the notation layer in the exports', () => {
  // 4 beats of 4 pulses: a 6 played 3 3L (accented), a plain 2, then the open space
  const drumDoc = () => {
    let d = docFrom(makeMeter(4, 1, 4), [6, 2, '|']);
    d = E.setStrokes(d, d.items[0]!.id, [3, -3]);
    return E.setAccents(d, [d.items[0]!.id], true);
  };

  it('MIDI: every stroke a drum note on channel 10, the accent on the first', () => {
    const m = readMidi(midiFile(drumDoc(), 'x', 60));
    const q = MIDI_PPQ / 4;
    const byOn = [...m.notes].sort((a, b) => a.on - b.on);
    expect(byOn.map((n) => [n.on, n.pitch, n.ch])).toEqual([
      [0, 62, 10],
      [3 * q, 64, 10],
      [6 * q, 62, 10],
    ]);
    expect(byOn.map((n) => n.vel)).toEqual([124, 96, 96]);
    expect(byOn[0]!.off).toBeLessThanOrEqual(3 * q);
  });

  it('MusicXML: a percussion staff, stroke by stroke, high above the middle line', () => {
    const d = parse(musicXml(drumDoc(), 'S', 72));
    expect(d.querySelector('clef sign')?.textContent).toBe('percussion');
    expect(d.querySelectorAll('score-instrument')).toHaveLength(2);
    const notes = [...d.querySelectorAll('note')].filter((n) => n.querySelector('unpitched'));
    const said = notes.map(
      (n) =>
        `${n.querySelector('display-step')?.textContent}${n.querySelector('tie[type="start"]') ? '~' : ''}`,
    );
    // 3 (C), 3L (A), the 2 (C): the 3L crosses beat 2 and is tied there, not to the next stroke
    expect(said.filter((x) => !x.endsWith('~')).join(' ')).toBe('C A C');
    expect(notes[0]!.querySelector('accent')).not.toBeNull();
    expect(notes.slice(1).some((n) => n.querySelector('accent'))).toBe(false);
  });

  it('pieces without strokes export as before (one pitch, channel 1)', () => {
    const doc = docFrom(makeMeter(4, 1, 4), [6, 2, '|']);
    expect(parse(musicXml(doc, 'S', 72)).querySelector('clef sign')?.textContent).toBe('G');
    expect(readMidi(midiFile(doc, 'x', 60)).notes.every((n) => n.ch === 1)).toBe(true);
  });
});

describe('MusicXML export', () => {
  it('writes chords as harmony before the first note of their group', () => {
    let doc = docFrom(makeMeter(4, 1, 1), [2, 2]);
    doc = E.setChord(doc, doc.items[0]!.id, 'Dbmaj7(#5)');
    const d = parse(musicXml(doc, 'S', 72));
    const h = d.querySelectorAll('harmony');
    expect(h.length).toBe(1);
    expect(h[0]!.querySelector('root-step')?.textContent).toBe('D');
    expect(h[0]!.querySelector('root-alter')?.textContent).toBe('-1');
    expect(h[0]!.querySelector('kind')?.getAttribute('text')).toBe('maj7(#5)');
  });
  it('writes a section end on a bar line as a light-heavy bar', () => {
    const doc = E.toggleDoubleBar(docFrom(makeMeter(4, 3, 1), ['|']), 4).doc;
    const d = parse(musicXml(doc, 'S', 72));
    const ms = [...d.querySelectorAll('measure')];
    expect(ms[0]!.querySelector('barline[location="right"] bar-style')?.textContent).toBe(
      'light-heavy',
    );
    expect(ms[1]!.querySelector('barline')).toBeNull();
  });
  it('writes half-pulse strokes as values half as long (a beat counted in half pulses)', () => {
    // 2 beats of 2: a 1 played ½ ½ (two sixteenths), then 3
    let doc = docFrom(makeMeter(2, 1, 2), [1, 3, '|']);
    doc = E.setStrokes(doc, 'g1', [0.5, 0.5]);
    const d = parse(musicXml(doc, 'H', 72));
    const notes = [...d.querySelectorAll('measure')[0]!.querySelectorAll('note')];
    expect(notes.reduce((a, n) => a + num(n, 'duration'), 0)).toBe(2 * 1680);
    expect(notes.slice(0, 2).map((n) => n.querySelector('type')?.textContent)).toEqual([
      '16th',
      '16th',
    ]);
  });
  it('writes bars whose notes add up, with ties across beats and tuplets', () => {
    // 3 beats, subdivisions 4 3 5: a group of 5 crosses from beat 1 into the triplet
    const doc = docFrom(makeMeter(3, 1, [4, 3, 5]), [5, 2, [1], '|', 4]);
    const d = parse(musicXml(doc, 'A & B', 72));
    expect(d.querySelector('work-title')?.textContent).toBe('A & B');
    const ms = [...d.querySelectorAll('measure')];
    expect(ms).toHaveLength(1);
    const notes = [...ms[0]!.querySelectorAll('note')];
    expect(notes.reduce((a, n) => a + num(n, 'duration'), 0)).toBe(3 * 1680);
    // 5 = a whole beat (quarter) tied to one triplet eighth
    expect(notes[0]!.querySelector('type')?.textContent).toBe('quarter');
    expect(notes[0]!.querySelector('tie')?.getAttribute('type')).toBe('start');
    expect(notes[1]!.querySelector('tie')?.getAttribute('type')).toBe('stop');
    expect(notes[1]!.querySelector('actual-notes')?.textContent).toBe('3');
    expect(notes[1]!.querySelector('tuplet')?.getAttribute('type')).toBe('start');
    // the group of 2 fills the rest of the triplet as a quarter in it
    expect(notes[2]!.querySelector('type')?.textContent).toBe('quarter');
    expect(num(notes[2]!, 'duration')).toBe(1120);
    // the silence of 1 is a rest in the quintuplet, then the group of 4
    expect(notes[3]!.querySelector('rest')).not.toBeNull();
    expect(notes[3]!.querySelector('actual-notes')?.textContent).toBe('5');
    expect(num(d.documentElement, 'time beats')).toBe(3);
    expect(d.querySelector('sound')?.getAttribute('tempo')).toBe('72');
  });

  it('keeps repeats and endings on bar lines, modulations and named marks', () => {
    let doc = docFrom(makeMeter(4, 4, 2), [4, 4, 4, 4, '|', 4, 4, 4, 4]);
    doc = E.toggleRepeatEnd(doc, 16, 3).doc;
    doc = E.setVolta(doc, 8, 16, [1, 2]).doc;
    doc = E.setVolta(doc, 16, 24, [3]).doc;
    doc = E.nameMark(doc, 0, 'Theme <A>').doc;
    doc = E.addSection(doc, 12, { from: 2, to: 3, beatsPerBar: 3 }).doc;
    const d = parse(musicXml(doc, 'Form', 90));
    const ms = [...d.querySelectorAll('measure')];
    expect(d.querySelector('rehearsal')?.textContent).toBe('Theme <A>');
    expect(d.querySelector('repeat[direction="backward"]')?.getAttribute('times')).toBe('3');
    expect(d.querySelectorAll('ending[type="start"]')).toHaveLength(2);
    // the modulated bars are in 3 and slower
    const times = ms.map((m) => m.querySelector('time beats')?.textContent ?? '');
    expect(times.filter(Boolean)).toContain('3');
    expect([...d.querySelectorAll('sound')].map((s) => s.getAttribute('tempo'))).toEqual([
      '90',
      '60',
    ]);
  });

  it('every bar adds up for any piece', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 3, max: 7 }),
        fc.integer({ min: 1, max: 3 }),
        fc.array(fc.integer({ min: 1, max: 8 }), { minLength: 21, maxLength: 21 }),
        fc.array(fc.record({ n: fc.integer({ min: 1, max: 9 }), rest: fc.boolean() }), {
          maxLength: 12,
        }),
        (beats, bars, subs, groups) => {
          const meter = makeMeter(beats, bars, subs.slice(0, beats * bars));
          let doc = E.emptyDoc(meter);
          for (const g of groups) {
            const r = E.add(doc, g.n, g.rest ? 'rest' : 'sound', 'start');
            if (r.report.ok) doc = r.doc;
          }
          const d = parse(musicXml(doc, 't', 72));
          const ms = [...d.querySelectorAll('measure')];
          expect(ms).toHaveLength(bars);
          for (const m of ms) {
            const notes = [...m.querySelectorAll('note')];
            expect(notes.reduce((a, n) => a + num(n, 'duration'), 0)).toBe(beats * 1680);
            for (const n of notes) expect(n.querySelector('type')?.textContent).toBeTruthy();
          }
          // ties come in pairs: every start is followed by a stop on the next note
          const all = [...d.querySelectorAll('note')];
          all.forEach((n, i) => {
            const starts = !!n.querySelector('tie[type="start"]');
            const next = all[i + 1];
            expect(starts).toBe(!!next?.querySelector('tie[type="stop"]'));
          });
          // sounding onsets = sounding groups
          const onsets = all.filter(
            (n) => n.querySelector('pitch') && !n.querySelector('tie[type="stop"]'),
          ).length;
          expect(onsets).toBe(doc.items.filter((x) => x.kind === 'sound').length);
        },
      ),
      { numRuns: 60 },
    );
  });

  describe('the melody', () => {
    // 4 beats × 2 bars at 2:1: C5 a beat, then E5+G5 over the bar line (tied), F#5, a rest, Bb4
    const tune = () => {
      let d = docFrom(makeMeter(4, 2, 2), [3, 3, 2, '|']);
      d = E.writeMelody(d, 0, 2, ['C5']).doc;
      d = E.writeMelody(d, 6, 10, ['E5', 'G5']).doc;
      d = E.writeMelody(d, 10, 11, ['F#5']).doc;
      d = E.writeMelody(d, 11, 12, ['F#5']).doc;
      d = E.writeMelody(d, 14, 16, ['Bb4']).doc;
      return d;
    };

    it('MusicXML: a Melody part above the rhythm, with pitches, chords, ties and accidentals', () => {
      const d = parse(musicXml(tune(), 'T', 72));
      const parts = [...d.querySelectorAll('score-part part-name')].map((x) => x.textContent);
      expect(parts).toEqual(['Melody', 'Rhythm']);
      const mel = d.querySelector('part#P2')!;
      expect(mel.querySelector('clef sign')?.textContent).toBe('G');
      expect(mel.querySelector('key fifths')?.textContent).toBe('0');
      // tempo once, in the top part
      expect(mel.querySelectorAll('metronome')).toHaveLength(1);
      expect(d.querySelector('part#P1 metronome')).toBeNull();
      const said = [...mel.querySelectorAll('note')].map((n) => {
        const p = n.querySelector('pitch');
        const name = p
          ? `${p.querySelector('step')!.textContent}${p.querySelector('alter') ? (num(p, 'alter') > 0 ? '#' : 'b') : ''}${num(p, 'octave')}`
          : 'r';
        return `${n.querySelector('chord') ? '+' : ''}${name}${n.querySelector('tie[type="start"]') ? '~' : ''}${n.querySelector('accidental') ? `!` : ''}`;
      });
      // the sharp is shown once in its bar; the flat in the second bar
      expect(said.join(' ')).toBe('C5 r r E5~ +G5~ E5 +G5 F#5! F#5 r Bb4!');
      // each bar adds up to four quarters
      for (const part of ['P1', 'P2'])
        for (const m of d.querySelectorAll(`part#${part} measure`)) {
          const sum = [...m.querySelectorAll('note')]
            .filter((n) => !n.querySelector('chord'))
            .reduce((a, n) => a + num(n, 'duration'), 0);
          expect(sum).toBe(4 * 1680);
        }
    });

    it('MusicXML: key and clef changes, also inside a bar', () => {
      let d = tune();
      d = E.setKey(d, 0, { fifths: -2 }).doc;
      d = E.setClef(d, 9, 'bass').doc;
      d = E.setKey(d, 8, { fifths: 1, mode: 'minor' }).doc;
      const x = parse(musicXml(d, 'T', 72)).querySelector('part#P2')!;
      expect([...x.querySelectorAll('key fifths')].map((k) => k.textContent)).toEqual(['-2', '1']);
      expect(x.querySelectorAll('key mode')[1]?.textContent).toBe('minor');
      expect([...x.querySelectorAll('clef sign')].map((k) => k.textContent)).toEqual(['G', 'F']);
      // in B♭ major the B♭ needs no sign
      const bb = [...x.querySelectorAll('note')].filter((n) => n.querySelector('alter'));
      expect(bb.length).toBeGreaterThan(0);
    });

    it('MusicXML writes the values the staff shows: dotted quarter, half rest, triplets', () => {
      // bar 1 at 2:1: a dotted quarter on 1, an eighth, then two empty beats (a half rest)
      // bar 2 at 3:1: a triplet quarter + eighth, then three empty beats
      const m = makeMeter(4, 2, 2);
      let d = docFrom(m, [4, '|']);
      d = E.setSubdivision(d, [4, 5, 6, 7], 3).doc;
      d = E.writeMelody(d, 0, 3, ['C5']).doc;
      d = E.writeMelody(d, 3, 4, ['D5']).doc;
      d = E.writeMelody(d, 8, 10, ['E5']).doc;
      d = E.writeMelody(d, 10, 11, ['F5']).doc;
      const x = parse(musicXml(d, 'T', 72)).querySelector('part#P2')!;
      const said = [...x.querySelectorAll('note')].map(
        (n) =>
          `${n.querySelector('rest') ? 'r' : 'n'}:${n.querySelector('type')!.textContent}${n.querySelector('dot') ? '.' : ''}${n.querySelector('time-modification') ? '/3' : ''}`,
      );
      expect(said.slice(0, 3)).toEqual(['n:quarter.', 'n:eighth', 'r:half']);
      expect(said.slice(3, 5)).toEqual(['n:quarter/3', 'n:eighth/3']);
      expect(x.querySelectorAll('tuplet[type="start"]')).toHaveLength(1);
      expect(x.querySelectorAll('tuplet[type="stop"]')).toHaveLength(1);
    });

    it('no melody, no melody part', () => {
      const d = parse(musicXml(docFrom(makeMeter(4, 1, 1), [4, '|']), 'T', 72));
      expect(d.querySelectorAll('score-part')).toHaveLength(1);
    });

    it('MIDI: the melody on channel 2 with its real pitches, chords as several notes', () => {
      const m = readMidi(midiFile(tune(), 'x', 60));
      const q = MIDI_PPQ / 2;
      const mel = m.notes
        .filter((n) => n.ch === 2)
        .sort((a, b) => a.on - b.on || a.pitch - b.pitch);
      expect(mel.map((n) => [n.on / q, n.pitch])).toEqual([
        [0, 72],
        [6, 76],
        [6, 79],
        [10, 78],
        [11, 78],
        [14, 70],
      ]);
      expect(mel[1]!.off).toBeLessThanOrEqual(10 * q);
      expect(mel[1]!.off).toBeGreaterThan(9 * q);
    });
  });
});
