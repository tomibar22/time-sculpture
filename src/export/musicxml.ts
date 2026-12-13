import {
  barMap,
  buildGrid,
  chordOf,
  clefAt,
  EPS,
  isSpace,
  keyAt,
  melodyOf,
  nearestPulse,
  repeatsOf,
  staffNotes,
  hasHalves,
  strokesOf,
  voltaRepeat,
  canonical,
} from '../engine';
import type { Doc, Pitch, StaffNote } from '../engine';

/**
 * The piece as MusicXML, as it is written: one staff with the rhythm on a single pitch, ready to
 * be given notes in a notation program (Dorico, Sibelius, MuseScore…). A beat is a quarter note;
 * beats with 3, 5, 6 or 7 pulses are tuplets; a group that crosses a beat is tied; silences and
 * the open space are rests. Bars, metric modulations (a new tempo and time signature), repeat
 * signs and endings that sit on bar lines, and named phrase marks (as rehearsal marks) are kept.
 * A tile played inside (the notation layer's strokes) is written stroke by stroke; when any
 * stroke is on the low drum the staff is a percussion staff of two drums (high above the middle
 * line, low below it), as on the app's own staff.
 *
 * A piece with a melody (the pitched layer) gets a second part above the rhythm, "Melody", with
 * its real pitches, chords, key signatures, clefs and accidentals as the app shows them; notes
 * are tied over beat and bar lines as the rhythm's are. Tempo, rehearsal marks and repeats are
 * written in both parts where they belong (tempo and words in the top part only).
 */

/** General MIDI drums for the two drums (as in the MIDI export): a dry high conga, an open low one. */
export const HIGH_DRUM = 62;
export const LOW_DRUM = 64;

/** Divisions per quarter note: divisible by every subdivision 1–8, and in half pulses 10–16. */
const DIV = 1680;

/** How a beat of d pulses is written: its pulse's note type, and its tuplet (actual in normal). */
const UNIT: Record<number, { type: number; tuplet?: [number, number] }> = {
  // type as a power of two under a quarter: 0 = quarter, 1 = eighth, 2 = 16th, 3 = 32nd
  1: { type: 0 },
  2: { type: 1 },
  3: { type: 1, tuplet: [3, 2] },
  4: { type: 2 },
  5: { type: 2, tuplet: [5, 4] },
  6: { type: 2, tuplet: [6, 4] },
  7: { type: 2, tuplet: [7, 4] },
  8: { type: 3 },
  // a beat counted in half pulses (a tile played with half-pulse strokes)
  10: { type: 3, tuplet: [10, 8] },
  12: { type: 3, tuplet: [12, 8] },
  14: { type: 3, tuplet: [14, 8] },
  16: { type: 4 },
};
const TYPES = ['whole', 'half', 'quarter', 'eighth', '16th', '32nd', '64th'];
/** Note values in pulses that have a plain or dotted shape. */
const SHAPES: [number, number, boolean][] = [
  // pulses, steps longer than the unit, dotted
  [8, 3, false],
  [6, 2, true],
  [4, 2, false],
  [3, 1, true],
  [2, 1, false],
  [1, 0, false],
];

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

interface Piece {
  /** Its first pulse (in the piece). */
  k: number;
  /** What it belongs to: a unit (stroke or melody note), or a rest. */
  u: number;
  /** Pulses in this beat, and the beat's subdivision. */
  j: number;
  d: number;
  sound: boolean;
  /** Tied from the note before / to the note after (the same sounding group). */
  tieIn: boolean;
  tieOut: boolean;
  /** The chord symbol written over the group, on its first note only. */
  chord?: string;
  /** An accented group: an accent on its first note. */
  accent?: boolean;
  /** On the low drum. */
  low?: boolean;
}

/** A chord symbol as MusicXML: root + free text when it starts with a note name, else words. */
function harmony(chord: string): string {
  const m = /^([A-G])([#b♯♭]?)(.*)$/.exec(chord);
  if (!m)
    return `      <direction placement="above"><direction-type><words>${esc(chord)}</words></direction-type></direction>`;
  const alter = m[2] === '#' || m[2] === '♯' ? 1 : m[2] ? -1 : 0;
  return [
    '      <harmony>',
    `        <root><root-step>${m[1]}</root-step>${alter ? `<root-alter>${alter}</root-alter>` : ''}</root>`,
    `        <kind text="${esc(m[3]!)}">other</kind>`,
    '      </harmony>',
  ].join('\n');
}

type Tup = 'start' | 'stop' | 'both' | null;

/** A voice of the score: what every pulse belongs to (an index into its units), and which sound. */
interface Voice {
  owner: number[];
  sounds: (u: number) => boolean;
}

/** The notes and rests of beat b of a voice. */
function beatPieces(v: Voice, first: number, d: number): Piece[] {
  const { owner, sounds } = v;
  const out: Piece[] = [];
  let j0 = 0;
  while (j0 < d) {
    const it = owner[first + j0]!;
    const snd = sounds(it);
    let j1 = j0 + 1;
    // a sound runs to the end of its unit; rests of any kind run together
    while (j1 < d && (snd ? owner[first + j1] === it : !sounds(owner[first + j1]!))) j1++;
    const begins = snd && owner[first + j0 - 1] !== it;
    const ends = snd && owner[first + j1] !== it;
    // cut the run into writable values (5 pulses = 4 tied to 1)
    let left = j1 - j0;
    const parts: number[] = [];
    if (left === d) parts.push(d);
    else
      while (left > 0) {
        const val = SHAPES.find(([p]) => p <= left)![0];
        parts.push(val);
        left -= val;
      }
    let k = first + j0;
    parts.forEach((p, pi) => {
      out.push({
        k,
        u: snd ? it : -1,
        j: p,
        d,
        sound: snd,
        tieIn: snd && (pi > 0 || !begins),
        tieOut: snd && (pi < parts.length - 1 || !ends),
      });
      k += p;
    });
    j0 = j1;
  }
  return out;
}

const CLEF_XML = { treble: '<sign>G</sign><line>2</line>', bass: '<sign>F</sign><line>4</line>' };

export function musicXml(doc0: Doc, title: string, tempo: number): string {
  // the first layer of tiles (the others are not written yet)
  const doc = canonical(doc0);
  const grid = buildGrid(doc.meter);
  const bm = barMap(doc.meter);
  const sd = doc.meter.subdivision;

  // the rhythm: what every pulse belongs to, a stroke (a sounding group is one or more) or a silence
  const units: { item: number; stroke: number; low: boolean; sound: boolean }[] = [];
  const rhythm: Voice = { owner: [], sounds: (u) => !!units[u]?.sound };
  // half-pulse strokes anywhere: the rhythm is counted in half pulses (every beat of d as 2d)
  const q = doc.items.some(
    (x) => !isSpace(x) && x.kind === 'sound' && hasHalves(strokesOf(doc, x.id)),
  )
    ? 2
    : 1;
  doc.items.forEach((x, i) => {
    const sound = !isSpace(x) && x.kind === 'sound';
    const strokes = sound ? strokesOf(doc, x.id) : [x.n];
    strokes.forEach((v, j) => {
      units.push({ item: i, stroke: j, low: v < 0, sound });
      for (let n = 0; n < Math.abs(v) * q; n++) rhythm.owner.push(units.length - 1);
    });
  });
  const drums = units.some((u) => u.sound && u.low);

  // the melody, as the app's staff writes it (values, tuplets, ties, accidentals)
  const tunes = melodyOf(doc.meter).filter((n) => n.kb > n.ka && n.pitches.length);
  const staff = tunes.length ? staffNotes(doc) : [];
  const hasMelody = tunes.length > 0;

  const noteType = (p: Piece) => {
    const u = UNIT[p.d]!;
    if (p.j === p.d) return { type: 'quarter', dot: false, tm: undefined };
    const shape = SHAPES.find(([n]) => n === p.j)!;
    return { type: TYPES[2 + u.type - shape[1]]!, dot: shape[2], tm: u.tuplet };
  };
  const notations = (p: Piece, tuplet: Tup, accent: boolean) => {
    const n: string[] = [];
    if (p.tieIn) n.push('<tied type="stop"/>');
    if (p.tieOut) n.push('<tied type="start"/>');
    if (tuplet === 'start' || tuplet === 'both') n.push('<tuplet type="start"/>');
    if (tuplet === 'stop' || tuplet === 'both') n.push('<tuplet type="stop"/>');
    if (accent) n.push('<articulations><accent/></articulations>');
    return n.length ? `        <notations>${n.join('')}</notations>` : '';
  };

  /** A rhythm note (a stroke, or a rest). */
  const rhythmNote = (p: Piece, tuplet: Tup): string => {
    const { type, dot, tm } = noteType(p);
    const unit = units[p.u];
    const head = p.sound && unit && !p.tieIn && unit.stroke === 0; // the group's own first note
    const groupId = unit ? doc.items[unit.item]!.id : '';
    const chord = head ? chordOf(doc, groupId) : undefined;
    const accent = !!head && !!doc.accents?.[groupId];
    const low = p.sound && !!unit?.low;
    return [
      chord ? harmony(chord) : '',
      '      <note>',
      !p.sound
        ? '        <rest/>'
        : drums
          ? `        <unpitched><display-step>${low ? 'A' : 'C'}</display-step><display-octave>${low ? 4 : 5}</display-octave></unpitched>`
          : '        <pitch><step>B</step><octave>4</octave></pitch>',
      `        <duration>${(DIV / p.d) * p.j}</duration>`,
      p.tieIn ? '        <tie type="stop"/>' : '',
      p.tieOut ? '        <tie type="start"/>' : '',
      p.sound && drums ? `        <instrument id="P1-I${low ? 2 : 1}"/>` : '',
      '        <voice>1</voice>',
      `        <type>${type}</type>`,
      dot ? '        <dot/>' : '',
      tm
        ? `        <time-modification><actual-notes>${tm[0]}</actual-notes><normal-notes>${tm[1]}</normal-notes></time-modification>`
        : '',
      p.sound ? '        <stem>up</stem>' : '',
      notations(p, tuplet, accent),
      '      </note>',
    ]
      .filter(Boolean)
      .join('\n');
  };

  /** A piece of the melody (each pitch of a chord a <note>, the others with <chord/>), or a rest. */
  const ACC = { [-2]: 'flat-flat', [-1]: 'flat', 0: 'natural', 1: 'sharp', 2: 'double-sharp' };
  const melodyNote = (p: StaffNote, tuplet: Tup): string => {
    const dur = Math.round((grid.times[p.k + p.len]! - grid.times[p.k]!) * DIV);
    const tieIn = !p.rest && !p.head;
    const tm = p.tuplet ? [p.tuplet, p.tuplet === 3 ? 2 : 4] : null;
    const one = (q: Pitch | null, i: number) => {
      const sign = q ? p.shown[i] : null;
      const n: string[] = [];
      if (tieIn) n.push('<tied type="stop"/>');
      if (p.tie) n.push('<tied type="start"/>');
      // a tuplet bracket belongs to the chord's first note only
      if (i === 0 && (tuplet === 'start' || tuplet === 'both')) n.push('<tuplet type="start"/>');
      if (i === 0 && (tuplet === 'stop' || tuplet === 'both')) n.push('<tuplet type="stop"/>');
      return [
        '      <note>',
        i > 0 ? '        <chord/>' : '',
        q
          ? `        <pitch><step>${'CDEFGAB'[q.step]}</step>${q.alter ? `<alter>${q.alter}</alter>` : ''}<octave>${q.octave}</octave></pitch>`
          : '        <rest/>',
        `        <duration>${dur}</duration>`,
        tieIn ? '        <tie type="stop"/>' : '',
        p.tie ? '        <tie type="start"/>' : '',
        '        <voice>1</voice>',
        `        <type>${TYPES[p.vt + 2]}</type>`,
        p.dotted ? '        <dot/>' : '',
        sign !== null && sign !== undefined
          ? `        <accidental>${ACC[sign as -2 | -1 | 0 | 1 | 2]}</accidental>`
          : '',
        tm
          ? `        <time-modification><actual-notes>${tm[0]}</actual-notes><normal-notes>${tm[1]}</normal-notes></time-modification>`
          : '',
        n.length ? `        <notations>${n.join('')}</notations>` : '',
        '      </note>',
      ]
        .filter(Boolean)
        .join('\n');
    };
    return (p.rest || !p.pitches.length ? [null] : p.pitches).map(one).join('\n');
  };

  // repeat signs and endings that sit on bar lines
  const barAt = new Map(bm.barStarts.map((t, i) => [t, i]));
  const isBarLine = (t: number) =>
    Math.abs(t - Math.round(t)) < EPS && (barAt.has(Math.round(t)) || Math.round(t) === bm.NB);
  const starts = new Set((doc.meter.repeatStarts ?? []).filter(isBarLine).map(Math.round));
  // a repeat that goes back to the top needs no start sign; one that goes back to an earlier end
  // sign does
  for (const r of repeatsOf(doc.meter))
    if (r.s > EPS && isBarLine(r.s) && isBarLine(r.e)) starts.add(Math.round(r.s));
  const ends = new Map(
    (doc.meter.repeatEnds ?? []).filter((e) => isBarLine(e.at)).map((e) => [Math.round(e.at), e]),
  );
  const voltas = (doc.meter.voltas ?? []).filter((v) => isBarLine(v.a) && isBarLine(v.b));
  // section ends on bar lines: a light-heavy double bar
  const doubles = new Set((doc.meter.doubleBars ?? []).filter(isBarLine).map(Math.round));
  const names = doc.meter.markNames ?? [];
  const marks = (doc.meter.marks ?? []).map((t, i) => ({ t, name: names[i] ?? '' }));

  // key and clef changes of the melody, by pulse
  const keyAtPulse = new Map((doc.meter.keys ?? []).map((v) => [nearestPulse(grid, v.at), v]));
  const clefAtPulse = new Map((doc.meter.clefs ?? []).map((v) => [nearestPulse(grid, v.at), v]));
  /** The last change after pulse a, up to and at pulse b. */
  const changesIn = <T>(m: Map<number, T>, a: number, b: number): T | undefined => {
    let found: T | undefined;
    for (let k = a + 1; k <= b; k++) found = m.get(k) ?? found;
    return found;
  };
  const keyXml = (fifths: number, mode?: string) =>
    `        <key><fifths>${fifths}</fifths>${mode ? `<mode>${mode}</mode>` : '<mode>major</mode>'}</key>`;

  const byBeat = new Map<number, StaffNote[]>();
  for (const p of staff) byBeat.set(p.beat, [...(byBeat.get(p.beat) ?? []), p]);

  const part = (which: 'rhythm' | 'melody', top: boolean): string => {
    const measures: string[] = [];
    let barSize = -1;
    let done = 0; // key and clef changes written up to this pulse
    bm.barStarts.forEach((b0, bar) => {
      const b1 = bm.barStarts[bar + 1] ?? bm.NB;
      const si = bm.sectionOf[b0]!;
      const sec = bm.sections[si]!;
      const lines: string[] = [`    <measure number="${bar + 1}">`];
      // left barline: a start repeat, the start of an ending
      const vStart = voltas.find((v) => Math.round(v.a) === b0);
      if (starts.has(b0) || vStart) {
        lines.push('      <barline location="left">');
        if (starts.has(b0)) lines.push('        <bar-style>heavy-light</bar-style>');
        if (vStart)
          lines.push(
            `        <ending number="${vStart.passes.join(',')}" type="start">${vStart.passes.map((p) => `${p}.`).join(' ')}</ending>`,
          );
        if (starts.has(b0)) lines.push('        <repeat direction="forward"/>');
        lines.push('      </barline>');
      }
      const k0 = grid.pre[b0]!;
      const newSize = bar === 0 || b1 - b0 !== barSize;
      // changes at the bar's start (or still waiting from inside a note held over the bar line)
      const key0 = which === 'melody' && bar > 0 ? changesIn(keyAtPulse, done, k0) : undefined;
      const clef0 = which === 'melody' && bar > 0 ? changesIn(clefAtPulse, done, k0) : undefined;
      done = k0;
      if (newSize || key0 || clef0) {
        barSize = b1 - b0;
        lines.push('      <attributes>');
        if (bar === 0) lines.push(`        <divisions>${DIV}</divisions>`);
        if (which === 'melody') {
          const k = bar === 0 ? keyAt(doc.meter, 0) : key0;
          if (k) lines.push(keyXml(k.fifths, k.mode));
        }
        if (newSize)
          lines.push(`        <time><beats>${barSize}</beats><beat-type>4</beat-type></time>`);
        if (bar === 0)
          lines.push(
            which === 'melody'
              ? `        <clef>${CLEF_XML[clefAt(doc.meter, 0)]}</clef>`
              : drums
                ? '        <clef><sign>percussion</sign></clef>'
                : '        <clef><sign>G</sign><line>2</line></clef>',
          );
        else if (clef0) lines.push(`        <clef>${CLEF_XML[clef0.clef]}</clef>`);
        lines.push('      </attributes>');
      }
      if (top && b0 === sec.at) {
        const bpm = Math.round((tempo / sec.scale) * 100) / 100;
        const eq = si > 0 ? `<words>${sec.from}:1 = ${sec.to}:1</words>` : '';
        lines.push(
          '      <direction placement="above">',
          eq ? `        <direction-type>${eq}</direction-type>` : '',
          `        <direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type>`,
          `        <sound tempo="${bpm}"/>`,
          '      </direction>',
        );
      }
      for (let b = b0; b < b1; b++) {
        // named phrase marks that start in this beat become rehearsal marks
        if (top)
          for (const m of marks)
            if (m.name && m.t >= b - EPS && m.t < b + 1 - EPS)
              lines.push(
                `      <direction placement="above"><direction-type><rehearsal>${esc(m.name)}</rehearsal></direction-type></direction>`,
              );
        if (which === 'rhythm') {
          const ps = beatPieces(rhythm, grid.pre[b]! * q, sd[b]! * q);
          const tup = !!UNIT[sd[b]! * q]!.tuplet && ps.length > 1;
          ps.forEach((p, i) => {
            const tp: Tup = !tup ? null : i === 0 ? 'start' : i === ps.length - 1 ? 'stop' : null;
            lines.push(rhythmNote(p, tp));
          });
          continue;
        }
        const ps = byBeat.get(b) ?? [];
        const tups = ps.filter((p) => p.tuplet > 0);
        ps.forEach((p) => {
          // a key or a clef from inside the bar (one inside a held note waits for the next)
          const kc = changesIn(keyAtPulse, done, p.k);
          const cc = changesIn(clefAtPulse, done, p.k);
          done = p.k;
          if (kc || cc)
            lines.push(
              '      <attributes>',
              kc ? keyXml(kc.fifths, kc.mode) : '',
              cc ? `        <clef>${CLEF_XML[cc.clef]}</clef>` : '',
              '      </attributes>',
            );
          const j = tups.indexOf(p);
          const tp: Tup =
            j < 0 || tups.length < 2
              ? null
              : j === 0
                ? 'start'
                : j === tups.length - 1
                  ? 'stop'
                  : null;
          lines.push(melodyNote(p, tp));
        });
      }
      // right barline: an end repeat, the end of an ending, the final bar
      const end = ends.get(b1);
      const vEnd = voltas.find((v) => Math.round(v.b) === b1);
      const final = bar === bm.barStarts.length - 1 || doubles.has(b1);
      if (end || vEnd || final) {
        lines.push('      <barline location="right">');
        if (end || final) lines.push('        <bar-style>light-heavy</bar-style>');
        if (vEnd) {
          // an ending inside its repeat closes with a hook; the last one is left open
          const closes = voltaRepeat(doc.meter, vEnd).inside;
          lines.push(
            `        <ending number="${vEnd.passes.join(',')}" type="${closes ? 'stop' : 'discontinue'}"/>`,
          );
        }
        if (end)
          lines.push(
            `        <repeat direction="backward"${end.times > 2 ? ` times="${end.times}"` : ''}/>`,
          );
        lines.push('      </barline>');
      }
      lines.push('    </measure>');
      measures.push(lines.filter(Boolean).join('\n'));
    });
    return measures.join('\n');
  };

  const rhythmPart = `    <score-part id="P1"><part-name>Rhythm</part-name>${
    drums
      ? `
      <score-instrument id="P1-I1"><instrument-name>High drum</instrument-name></score-instrument>
      <score-instrument id="P1-I2"><instrument-name>Low drum</instrument-name></score-instrument>
      <midi-instrument id="P1-I1"><midi-channel>10</midi-channel><midi-unpitched>${HIGH_DRUM + 1}</midi-unpitched></midi-instrument>
      <midi-instrument id="P1-I2"><midi-channel>10</midi-channel><midi-unpitched>${LOW_DRUM + 1}</midi-unpitched></midi-instrument>
    `
      : ''
  }</score-part>`;
  const melodyPart = `    <score-part id="P2"><part-name>Melody</part-name></score-part>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
  <work><work-title>${esc(title || 'Untitled')}</work-title></work>
  <identification><encoding><software>Time Sculpture</software></encoding></identification>
  <part-list>
${hasMelody ? `${melodyPart}\n` : ''}${rhythmPart}
  </part-list>
${
  hasMelody
    ? `  <part id="P2">
${part('melody', true)}
  </part>
`
    : ''
}  <part id="P1">
${part('rhythm', !hasMelody)}
  </part>
</score-partwise>
`;
}
