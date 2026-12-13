import { describe, expect, it } from 'vitest';
import {
  addSection,
  docFrom,
  makeMeter,
  sequence,
  setVolta,
  toggleBreak,
  toggleMark,
  nameMark,
  toggleTotal,
  toggleRepeatEnd,
  toggleRepeatStart,
  toggleDoubleBar,
  setChord,
  setColors,
  setAccents,
  setArrival,
  toggleArrivalAt,
  setStrokes,
  toggleSpan,
  setKey,
  setClef,
  writeMelody,
  melodyOf,
} from '../engine';
import { decodeShare, encodeShare, fromSaved, toSaved } from './serialize';
import { add, addLayer, carryLayers, checkInvariants, focusOf, layerView } from '../engine';

// 4 beats × 2 cycles; beat 2 is 3:1, beat 5 is 2:1, the rest 4:1 (29 pulses)
const doc = docFrom(makeMeter(4, 2, [4, 3, 4, 4, 2, 4, 4, 4]), [[2], 3, '|', 5, 2]);
const settings = { tempo: 96, perRow: 2 };

describe('the Time Sculpture file (v2)', () => {
  it('keeps layers of tiles, each with its own subdivision, whichever is in focus', () => {
    let d = addLayer(doc, 3, 'click', 'Clave').doc;
    d = carryLayers(d, add(d, 5, 'sound', 'start').doc);
    d = setChord(d, d.items[0]!.id, 'G7');
    const f = toSaved(d, 'Phrase', settings);
    // the first layer is the piece's own fields, as without layers
    expect(f.subdivision).toEqual([4, 3, 4, 4, 2, 4, 4, 4]);
    expect(f.layers).toHaveLength(2);
    expect(f.layers![1]).toMatchObject({
      name: 'Clave',
      voice: 'click',
      subdivision: [3, 3, 3, 3, 3, 3, 3, 3],
    });
    const back = fromSaved(JSON.parse(JSON.stringify(f))).doc;
    expect(checkInvariants(back)).toEqual([]);
    expect(focusOf(back)).toBe(0);
    const two = layerView(back, 1);
    expect(two.items.filter((x) => x.kind === 'sound').map((x) => x.n)).toEqual([5]);
    expect(two.chords).toEqual({ g1: 'G7' });
    expect(toSaved(back, 'Phrase', settings)).toEqual(f);
    // read without the app: every layer numbered, with its strokes in time
    expect(f.about).toMatch(/several layers/);
    expect(f.layers!.map((l) => l.layer)).toEqual([1, 2]);
    expect(f.layers![1]!.sounds).toEqual([
      { at: 0, length: 1.666667, pulses: 5, bar: 1, beat: 1, chord: 'G7' },
    ]);
  });

  it('keeps section ends (double bar lines)', () => {
    const d = toggleDoubleBar(doc, 15).doc;
    const f = toSaved(d, 'Phrase', settings);
    expect(f.sectionEnds).toEqual([4]);
    expect(fromSaved(JSON.parse(JSON.stringify(f))).doc.meter.doubleBars).toEqual([4]);
  });
  it('is plain and readable', () => {
    const f = toSaved(doc, 'Phrase', settings);
    expect(f).toMatchObject({
      format: 'time-sculpture',
      version: 2,
      title: 'Phrase',
      tempo: 96,
      beatsPerCycle: 4,
      cycles: 2,
      subdivision: [4, 3, 4, 4, 2, 4, 4, 4],
      start: [{ pulses: 2, rest: true }, { pulses: 3 }],
      ending: [{ pulses: 5 }, { pulses: 2 }],
      layout: { cyclesPerRow: 2, breaks: [] },
    });
  });

  it('lists the sounding groups in beats for other programs', () => {
    const f = toSaved(doc, 'Phrase', settings);
    // the 3 starts at pulse 2 = beat 0.5 and lasts 2 pulses of 4:1 + 1 of 3:1
    expect(f.sounds![0]).toEqual({
      at: 0.5,
      length: 0.833333,
      pulses: 3,
      bar: 1,
      beat: 1.5,
      inBeat: '1/2',
    });
    // with a key to the file for whoever reads it without the app
    expect(f.about).toMatch(/subdivision/);
    // the last 2 ends exactly on the next beat 1 (beat 8)
    const last = f.sounds![f.sounds!.length - 1]!;
    expect(last.at + last.length).toBeCloseTo(8);
  });

  it('round-trips', () => {
    const back = fromSaved(JSON.parse(JSON.stringify(toSaved(doc, 'Phrase', settings))));
    expect(sequence(back.doc)).toEqual(sequence(doc));
    expect(back.doc.meter.subdivision).toEqual(doc.meter.subdivision);
    expect(back.settings).toEqual(settings);
    expect(back.name).toBe('Phrase');
  });

  it('still reads version 1 files', () => {
    const v1 = {
      format: 'time-sculpture',
      version: 1,
      name: 'Old',
      beats: 4,
      cycles: 2,
      subdivision: [4, 4, 4, 4, 4, 4, 4, 4],
      items: ['r2', '3', '|', '4'],
      tray: [2, 3],
      tempo: 80,
    };
    const back = fromSaved(v1);
    expect(sequence(back.doc)).toEqual({ start: ['(2)', '3'], ending: ['4'] });
    expect(back.settings).toEqual({ tempo: 80, perRow: 1 });
    expect(back.name).toBe('Old');
  });

  it('saves line breaks (in beats) and reads them back', () => {
    const withBreak = toggleBreak(doc, 6).doc; // pulse 6 = beat 1 + 2/3 (beat 1 is 3:1)
    const f = toSaved(withBreak, 'B', settings);
    expect(f.layout.breaks).toEqual([1 + 2 / 3]);
    expect(fromSaved(JSON.parse(JSON.stringify(f))).doc.meter.breaks).toEqual([1 + 2 / 3]);
  });

  it('saves phrase marks as phraseStarts (in beats)', () => {
    const marked = toggleMark(toggleMark(doc, 0).doc, 6).doc;
    const f = toSaved(marked, 'M', settings);
    expect(f.phraseStarts).toEqual([0, 1 + 2 / 3]);
    expect(fromSaved(JSON.parse(JSON.stringify(f))).doc.meter.marks).toEqual([0, 1 + 2 / 3]);
    expect(toSaved(doc, 'none', settings).phraseStarts).toBeUndefined();
  });

  it('saves phrase-mark names and totals, and reads them back', () => {
    let d = nameMark(toggleMark(doc, 0).doc, 6, 'answer').doc;
    d = toggleTotal(d, 0, 6).doc;
    const f = toSaved(d, 'N', settings);
    expect(f.phraseNames).toEqual(['', 'answer']);
    expect(f.totals).toEqual([{ fromBeat: 0, toBeat: 1 + 2 / 3, pulses: 6 }]);
    const back = fromSaved(JSON.parse(JSON.stringify(f))).doc.meter;
    expect(back.markNames).toEqual(['', 'answer']);
    expect(back.totals).toEqual([{ a: 0, b: 1 + 2 / 3 }]);
    expect(toSaved(doc, 'none', settings).totals).toBeUndefined();
  });

  it('keeps a zoom of part of a bar', () => {
    const f = toSaved(doc, 'Z', { tempo: 72, perRow: 0.5 });
    expect(f.layout.cyclesPerRow).toBe(0.5);
    expect(fromSaved(JSON.parse(JSON.stringify(f))).settings.perRow).toBe(0.5);
    expect(fromSaved({ ...f, layout: { ...f.layout, cyclesPerRow: 0.3 } }).settings.perRow).toBe(1);
  });

  it('saves repeats and endings, with the play order for other programs', () => {
    // pulses: beat 0 = 0–4, beat 1 = 4–7, beat 2 = 7–11, beat 3 = 11–15, beat 4 = 15–17
    let d = toggleRepeatStart(doc, 4).doc; // |: at beat 1
    d = toggleRepeatEnd(d, 15, 3).doc; // :| ×3 at beat 4
    d = setVolta(d, 11, 15, [1, 2]).doc;
    d = setVolta(d, 15, 17, [3]).doc;
    const f = toSaved(d, 'R', settings);
    expect(f.repeats).toEqual({
      starts: [1],
      ends: [{ atBeat: 4, times: 3 }],
      endings: [
        { fromBeat: 3, toBeat: 4, passes: [1, 2] },
        { fromBeat: 4, toBeat: 5, passes: [3] },
      ],
    });
    expect(f.playOrder).toEqual([
      { fromBeat: 0, toBeat: 4 },
      { fromBeat: 1, toBeat: 4 },
      { fromBeat: 1, toBeat: 3 },
      { fromBeat: 4, toBeat: 8 },
    ]);
    const back = fromSaved(JSON.parse(JSON.stringify(f))).doc.meter;
    expect(back.repeatStarts).toEqual(d.meter.repeatStarts);
    expect(back.repeatEnds).toEqual(d.meter.repeatEnds);
    expect(back.voltas).toEqual(d.meter.voltas);
    const plain = toSaved(doc, 'none', settings);
    expect(plain.repeats).toBeUndefined();
    expect(plain.playOrder).toBeUndefined();
  });

  it('saves modulations, and gives sounds in main-tempo beats', () => {
    const plain = docFrom(makeMeter(4, 2, 2), ['|', 2, 2]); // two 2s ending the piece
    const mod = addSection(plain, 4, { from: 2, to: 3, beatsPerBar: 4 }).doc;
    const f = toSaved(mod, 'Mod', settings);
    expect(f.modulations).toEqual([{ atBeat: 4, from: 2, to: 3, beatsPerBar: 4 }]);
    // the last 2 (one local beat, 6..7 → 7..8) lasts 1.5 main beats and ends at 4 + 4 × 1.5 = 10
    expect(f.sounds![1]).toEqual({ at: 8.5, length: 1.5, pulses: 2, bar: 2, beat: 4 });
    const back = fromSaved(JSON.parse(JSON.stringify(f)));
    expect(back.doc.meter.sections).toEqual(mod.meter.sections);
    expect(back.doc.meter.cycles).toBe(mod.meter.cycles);
  });

  it('remembers fitted rows', () => {
    const f = toSaved(doc, 'F', { ...settings, fitRows: true });
    expect(f.layout.fitRows).toBe(true);
    expect(fromSaved(JSON.parse(JSON.stringify(f))).settings.fitRows).toBe(true);
  });

  it('turns an old bars-per-row layout into line breaks', () => {
    const old = { ...toSaved(doc, 'Old', settings), layout: { cyclesPerRow: 1, rows: [1, 1] } };
    expect(fromSaved(old).doc.meter.breaks).toEqual([4]);
  });

  it('rejects foreign, future and damaged files', () => {
    expect(() => fromSaved({ hello: 1 })).toThrow('Not a Time Sculpture file');
    expect(() => fromSaved({ format: 'time-sculpture', version: 9 })).toThrow(/newer version/);
    const bad = { ...toSaved(doc, 'x', settings), ending: [{ pulses: 99 }] };
    expect(() => fromSaved(bad)).toThrow(/damaged/);
    const zero = { ...toSaved(doc, 'x', settings), start: [{ pulses: 0 }] };
    expect(() => fromSaved(zero)).toThrow(/damaged/);
  });

  it('round-trips through a compact share code without the derived sounds', async () => {
    const saved = toSaved(doc, 'Phrase', settings);
    const code = await encodeShare(saved);
    expect(code.startsWith('z')).toBe(true);
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
    const lean = { ...saved };
    delete lean.sounds;
    expect(await decodeShare(code)).toEqual(lean);
  });
});

describe('chords', () => {
  it('are saved on their groups and come back', () => {
    const d = setChord(doc, doc.items[1]!.id, 'Dbmaj7(#5)');
    const saved = toSaved(d, 'With chords', settings);
    expect(saved.start[1]).toEqual({ pulses: 3, chord: 'Dbmaj7(#5)' });
    const back = fromSaved(JSON.parse(JSON.stringify(saved)));
    expect(Object.values(back.doc.chords ?? {})).toEqual(['Dbmaj7(#5)']);
    expect(back.doc.chords?.[back.doc.items[1]!.id]).toBe('Dbmaj7(#5)');
  });
  it('tile colours are saved on their groups and come back', () => {
    const d = setColors(doc, [doc.items[1]!.id], () => '#a1b2c3');
    const saved = toSaved(d, 'With colours', settings);
    expect(saved.start[1]).toEqual({ pulses: 3, color: '#a1b2c3' });
    const back = fromSaved(JSON.parse(JSON.stringify(saved)));
    expect(back.doc.colors?.[back.doc.items[1]!.id]).toBe('#a1b2c3');
  });
  it('accents are saved on their groups and come back', () => {
    const d = setAccents(doc, [doc.items[1]!.id], true);
    const saved = toSaved(d, 'With an accent', settings);
    expect(saved.start[1]).toEqual({ pulses: 3, accent: true });
    const back = fromSaved(JSON.parse(JSON.stringify(saved)));
    expect(back.doc.accents?.[back.doc.items[1]!.id]).toBe(true);
  });
  it('arrivals on a 1 inside the piece are saved and come back', () => {
    const d = toggleArrivalAt(doc, 15).doc; // the 1 of bar 2 (4 + 3 + 4 + 4 pulses in)
    const saved = toSaved(d, 'Arriving inside', settings);
    expect(saved.arrivals).toEqual([4]);
    expect(fromSaved(JSON.parse(JSON.stringify(saved))).doc.meter.arrivals).toEqual([4]);
  });
  it('the arrival on the 1 after the end is saved and comes back', () => {
    const saved = toSaved(setArrival(doc, 'bar'), 'Arriving', settings);
    expect(saved.arrival).toBe('bar');
    expect(fromSaved(JSON.parse(JSON.stringify(saved))).doc.arrival).toBe('bar');
    // none: not written, and none read back
    expect(toSaved(setArrival(doc, 'off'), 'Plain', settings).arrival).toBeUndefined();
    expect(fromSaved(JSON.parse(JSON.stringify(toSaved(doc, 'P', settings)))).doc.arrival).toBe(
      undefined,
    );
  });
  it('the notation layer is saved: strokes on their groups, where notes show and tie', () => {
    let d = setStrokes(doc, doc.items[1]!.id, [1, -2]);
    d = toggleSpan(d, 'staves', 2, 5).doc;
    d = toggleSpan(d, 'tied', 0, 29).doc;
    d = toggleSpan(d, 'barTied', 4, 8).doc;
    const saved = toSaved(d, 'Notes', settings);
    expect(saved.start[1]).toEqual({ pulses: 3, strokes: [1, -2] });
    expect(saved.notes).toEqual([
      { fromBeat: d.meter.staves![0]!.a, toBeat: d.meter.staves![0]!.b },
    ]);
    const back = fromSaved(JSON.parse(JSON.stringify(saved)));
    expect(back.doc.strokes?.[back.doc.items[1]!.id]).toEqual([1, -2]);
    expect(back.doc.meter.staves).toEqual(d.meter.staves);
    expect(back.doc.meter.tied).toEqual(d.meter.tied);
    expect(back.doc.meter.barTied).toEqual(d.meter.barTied);
    expect(saved.barTiedNotes).toHaveLength(1);
    // strokes that do not add up are left out
    const bad = JSON.parse(JSON.stringify(saved));
    bad.start[1].strokes = [2, 2];
    expect(fromSaved(bad).doc.strokes).toBeUndefined();
  });

  it('keeps the melody, its staff, keys and clefs; drops names it cannot read', async () => {
    let d = writeMelody(doc, 0, 4, ['Eb4', 'G4']).doc;
    d = writeMelody(d, 15, 17, ['C#5']).doc;
    d = toggleSpan(d, 'melodyStaves', 0, 29).doc;
    d = setKey(d, 0, { fifths: -3 }).doc;
    d = setKey(d, 15, { fifths: 2, mode: 'minor' }).doc;
    d = setClef(d, 15, 'bass').doc;
    const f = JSON.parse(JSON.stringify(toSaved(d, 'P', settings)));
    expect(f.keys).toEqual([
      { atBeat: 0, fifths: -3 },
      { atBeat: 4, fifths: 2, mode: 'minor' },
    ]);
    expect(f.clefs).toEqual([{ atBeat: 4, clef: 'bass' }]);
    expect(f.melody.map((n: { pitches: string[] }) => n.pitches)).toEqual([['Eb4', 'G4'], ['C#5']]);
    const back = fromSaved(f).doc;
    expect(back.meter.melody).toEqual(d.meter.melody);
    expect(back.meter.melodyStaves).toEqual(d.meter.melodyStaves);
    expect(back.meter.keys).toEqual(d.meter.keys);
    expect(back.meter.clefs).toEqual(d.meter.clefs);
    // a share link carries it too
    expect(fromSaved(await decodeShare(await encodeShare(f))).doc.meter).toEqual(back.meter);
    // nothing sung, nothing written
    const plain = toSaved(doc, 'x', settings);
    expect(plain.keys).toBeUndefined();
    expect(plain.melody).toBeUndefined();
    // bad names and bad keys are dropped, not loaded
    const bad = JSON.parse(JSON.stringify(f));
    bad.melody[1].pitches = ['H9', 'C4'];
    bad.keys.push({ atBeat: 5, fifths: 12 });
    const b = fromSaved(bad).doc;
    expect(melodyOf(b.meter).map((n) => n.pitches)).toEqual([['Eb4', 'G4'], ['C4']]);
    expect(b.meter.keys?.length).toBe(2);
  });
});
