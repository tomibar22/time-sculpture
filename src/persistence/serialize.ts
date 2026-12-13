import {
  buildGrid,
  MAX_CHORD,
  isTileColor,
  MAX_MARK_NAME,
  nearestPulse,
  checkInvariants,
  group,
  spaceIndex,
  syncSpace,
  toMain,
  withBreaks,
  withMarks,
  withRowSizes,
} from '../engine';
import type { Doc, Item, Meter } from '../engine';
import {
  hasForm,
  isPitchName,
  isPlainStrokes,
  isStrokeSize,
  playOrder,
  refitForm,
  strokesOf,
} from '../engine';
import { SPACE_ID, barMap } from '../engine';
import { bodyOf, canonical, fitBody, layerView, MAX_LAYER_NAME, MAX_LAYERS } from '../engine';
import type { Layer } from '../engine';

/**
 * The Time Sculpture file (version 2): plain, readable JSON meant to be easy to use elsewhere.
 * See docs/file-format.md. Version 1 files (and library entries) still load.
 */

/** Settings saved with a composition (not part of the undoable document). */
export interface PieceSettings {
  tempo: number;
  /** Score layout: bars per row before it wraps (line breaks are part of the document). */
  perRow?: number;
  /** Stretch short rows to the full width. */
  fitRows?: boolean;
}

/** One group of the phrase: `pulses` long; `rest: true` for silence. */
export interface FileGroup {
  pulses: number;
  rest?: true;
  /** A chord symbol written over the group (free text). */
  chord?: string;
  /** A colour of the tile's own ("#rrggbb"), over its size's colour. */
  color?: string;
  /** An accented stroke ("boom"). */
  accent?: boolean;
  /**
   * How it is played inside (the notation layer): its strokes in pulses, adding up to `pulses`;
   * negative = the low drum. Absent = one stroke on the high drum.
   */
  strokes?: number[];
}

/** A sounding group in time, derived for other programs (ignored when reading). */
export interface FileSound {
  /** Onset in beats from the top of the phrase (0 = beat 1 of cycle 1). */
  at: number;
  /** Length in beats. */
  length: number;
  pulses: number;
  /** Where it begins in the written score: the bar (from 1) and the beat in it (from 1; 2.5 = halfway through beat 2). */
  bar: number;
  beat: number;
  /** Off the beat: how far into its beat it begins, as a fraction ("1/3" of a beat of 3 pulses). */
  inBeat?: string;
  chord?: string;
  accent?: true;
}

/**
 * A plain-language key to the file, written at its top for whoever reads it without the app (a
 * person, or a language model). Derived; ignored when the file is opened.
 */
const ABOUT = [
  'A rhythmic composition from Time Sculpture. Time is counted in beats; every beat is split into',
  '`subdivision[b]` equal pulses (beat b, from 0). A bar has `beatsPerCycle` beats (unless',
  '`barPattern` or `modulations` say otherwise); `cycles` is the number of bars. The music is a',
  'row of tiles ("groups"): each lasts `pulses` pulses: one stroke, held until the next tile',
  'begins (`rest: true` = silence). `start` is written from the first pulse onwards; `ending` is',
  'written backwards from the end, so it always lands on beat 1 of the bar after the piece; the',
  'pulses between them are still empty ("open space"). `sounds` lists every stroke already placed',
  'in time: `at` and `length` in beats from the very start, `bar` and `beat` counted from 1',
  '(`inBeat` "1/3" = a third of the way into that beat), with its chord if any. Other fields are',
  'named for what they are; their times are beats from 0: `repeats`, `modulations` (a new tempo by',
  'a pulse equation), `phraseStarts`, `totals`, `muted`, `melody` (pitches, C4 = middle C),',
  '`strokes` inside a tile (pulses; negative = the low drum). `about`, `sounds`, `playOrder` and',
  'the `layer` numbers are derived, for reading only: the app ignores them when it opens the file.',
].join(' ');
const ABOUT_LAYERS = [
  'This piece has several layers of tiles that play at the same time, like the staves of a score',
  '(`layers`, in order, top to bottom). They share the bars, tempo and form; each has its own',
  'subdivision, tiles and sound (`voice`: "drum" = a frame drum, "click" = a soft click). Layer 1',
  'is the top-level `subdivision`, `start` and `ending`; every later layer carries its own, and',
  'each layer lists its strokes in time as its own `sounds`.',
].join(' ');

/**
 * A layer of tiles (engine/layers.ts) in a file: its name and sound; every layer after the first
 * also carries its own part of a piece (`LAYER_KEYS`: subdivision, start / ending, arrival,
 * melody, where its notes show), written exactly as the piece's own fields are.
 */
export interface FileLayer {
  name: string;
  voice: 'drum' | 'click';
  muted?: boolean;
  [key: string]: unknown;
}
/** The fields of a saved piece that belong to one layer. */
const LAYER_KEYS = [
  'subdivision',
  'start',
  'ending',
  'arrival',
  'melody',
  'melodyStaff',
  'notes',
  'tiedNotes',
  'barTiedNotes',
] as const;

export interface SavedPiece {
  format: 'time-sculpture';
  version: 2;
  title: string;
  /** Derived: a plain-language key to the file (ignored when reading). */
  about?: string;
  /** Layers of tiles, when there are more than one (the first is the piece's own fields). */
  layers?: FileLayer[];
  /** Beats per minute. */
  tempo: number;
  beatsPerCycle: number;
  cycles: number;
  /** Pulses per beat, one number for every beat of the piece. */
  subdivision: number[];
  /** Phrase marks: times in beats where a phrase starts (optional). */
  phraseStarts?: number[];
  /** Their names, one per phrase mark ('' = unnamed; optional). */
  phraseNames?: string[];
  /**
   * Totals (optional): brackets over [fromBeat, toBeat) that show how many pulses they hold
   * (`pulses`, derived), to show the larger division a run of groups makes.
   */
  totals?: { fromBeat: number; toBeat: number; pulses: number }[];
  /** Section ends (optional): times in beats of double bar lines that close a part. */
  sectionEnds?: number[];
  /** Arrivals on a 1 inside the piece (optional): times in beats, on bar lines. */
  arrivals?: number[];
  /** Muted stretches (optional): [fromBeat, toBeat) where nothing sounds while playing. */
  muted?: { fromBeat: number; toBeat: number }[];
  /** Where the notes (the notation layer) are shown (optional): [fromBeat, toBeat). */
  notes?: { fromBeat: number; toBeat: number }[];
  /** Where long strokes are written tied at the beat lines (optional): [fromBeat, toBeat). */
  tiedNotes?: { fromBeat: number; toBeat: number }[];
  /** Where long strokes beginning there are tied at the bar lines (optional): [fromBeat, toBeat). */
  barTiedNotes?: { fromBeat: number; toBeat: number }[];
  /** Key signatures of the pitched layer (optional): from `atBeat` on, `fifths` −7 … 7. */
  keys?: { atBeat: number; fifths: number; mode?: 'major' | 'minor' }[];
  /** Clefs of the pitched layer (optional): from `atBeat` on. */
  clefs?: { atBeat: number; clef: 'treble' | 'bass' }[];
  /**
   * The melody (optional): notes of one voice, [fromBeat, toBeat) with their pitches (spelled
   * names, C4 = middle C; several = a chord), in time order, never overlapping.
   */
  melody?: { fromBeat: number; toBeat: number; pitches: string[] }[];
  /** Where the melody's staff is shown (optional): [fromBeat, toBeat). */
  melodyStaff?: { fromBeat: number; toBeat: number }[];
  /**
   * Metric modulations (optional): from local beat `atBeat`, a pulse of `from`:1 before equals a
   * pulse of `to`:1 after, and bars have `beatsPerBar` beats.
   */
  modulations?: {
    atBeat: number;
    from: number;
    to: number;
    beatsPerBar: number;
    /** A pattern of bar sizes that goes round ("5 5 4"); beatsPerBar is its first. */
    bars?: number[];
  }[];
  /** The main section's bars when they follow a pattern (else every bar has beatsPerCycle beats). */
  barPattern?: number[];
  /**
   * Repeats (optional): start signs `|:` and end signs `:|` (times in beats; `times` = how often
   * the passage is played in all), and endings (brackets over [fromBeat, toBeat) played on the
   * listed passes: 1., 2. …). An end sign without a start repeats from the previous end sign or
   * from the top.
   */
  repeats?: {
    starts: number[];
    ends: { atBeat: number; times: number }[];
    endings: { fromBeat: number; toBeat: number; passes: number[] }[];
  };
  /**
   * The arrival (optional): the phrase lands on the 1 after the piece, shown as the next bar's
   * first beat ('beat') or its whole bar ('bar'), and heard there. The length is not changed.
   */
  arrival?: 'beat' | 'bar';
  /** The phrase as written from the top; the open space comes next. */
  start: FileGroup[];
  /** The phrase as written to the end; it ends exactly on the next beat 1. */
  ending: FileGroup[];
  /** Bars per row, and manual line breaks (times in beats where a new row starts). */
  layout: {
    cyclesPerRow: number;
    breaks: number[];
    /** Rows with a size of their own: from `fromBeat`, `bars` bars a row (0 = the zoom again). */
    rowSizes?: { fromBeat: number; bars: number }[];
    fitRows?: boolean;
  };
  sounds?: FileSound[];
  /**
   * Derived for other programs (ignored when reading): the order the piece is heard in, as
   * stretches of written time in beats, with every repeat and ending played out.
   */
  playOrder?: { fromBeat: number; toBeat: number }[];
}

const round = (x: number) => Math.round(x * 1e6) / 1e6;
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/** j/d in lowest terms ("2/4" → "1/2"). */
const fraction = (j: number, d: number) => `${j / gcd(j, d)}/${d / gcd(j, d)}`;

export function toSaved(
  doc0: Doc,
  title: string,
  settings: PieceSettings,
  opts: { sounds?: boolean } = { sounds: true },
): SavedPiece {
  // saved with the first layer in focus: its fields are the piece's own, as before layers
  const doc = canonical(doc0);
  const one = toSavedOne(doc, title, settings, opts);
  // the key to the file first, so it is read before anything else
  const { format, version, ...rest } = one;
  const piece: SavedPiece = {
    format,
    version,
    ...(opts.sounds ? { about: doc.layers ? `${ABOUT} ${ABOUT_LAYERS}` : ABOUT } : {}),
    ...rest,
  };
  if (!doc.layers) return piece;
  piece.layers = doc.layers.map((l, k) => {
    const meta: FileLayer = {
      ...(opts.sounds ? { layer: k + 1 } : {}),
      name: l.name,
      voice: l.voice,
      ...(l.muted ? { muted: true } : {}),
    };
    const own = toSavedOne(layerView(doc, k), '', settings, opts) as unknown as Record<
      string,
      unknown
    >;
    if (k > 0) for (const key of LAYER_KEYS) if (own[key] !== undefined) meta[key] = own[key];
    if (opts.sounds) meta.sounds = own.sounds;
    return meta;
  });
  return piece;
}

function toSavedOne(
  doc: Doc,
  title: string,
  settings: PieceSettings,
  opts: { sounds?: boolean },
): SavedPiece {
  const si = spaceIndex(doc.items);
  const fg = (x: Item): FileGroup =>
    x.kind === 'rest'
      ? { pulses: x.n, rest: true }
      : {
          pulses: x.n,
          ...(doc.chords?.[x.id] ? { chord: doc.chords[x.id] } : {}),
          ...(doc.colors?.[x.id] ? { color: doc.colors[x.id] } : {}),
          ...(doc.accents?.[x.id] ? { accent: true } : {}),
          ...(doc.strokes?.[x.id] && !isPlainStrokes(strokesOf(doc, x.id))
            ? { strokes: strokesOf(doc, x.id) }
            : {}),
        };
  const piece: SavedPiece = {
    format: 'time-sculpture',
    version: 2,
    title,
    tempo: settings.tempo,
    beatsPerCycle: doc.meter.beatsPerCycle,
    cycles: doc.meter.cycles,
    subdivision: [...doc.meter.subdivision],
    ...(doc.meter.marks?.length ? { phraseStarts: [...doc.meter.marks] } : {}),
    ...(doc.meter.markNames ? { phraseNames: [...doc.meter.markNames] } : {}),
    ...(doc.meter.doubleBars?.length ? { sectionEnds: [...doc.meter.doubleBars] } : {}),
    ...(doc.meter.arrivals?.length ? { arrivals: [...doc.meter.arrivals] } : {}),
    ...(doc.meter.totals?.length
      ? {
          totals: doc.meter.totals.map((v) => {
            const g = buildGrid(doc.meter);
            return {
              fromBeat: v.a,
              toBeat: v.b,
              pulses: nearestPulse(g, v.b) - nearestPulse(g, v.a),
            };
          }),
        }
      : {}),
    ...(doc.meter.mutes?.length
      ? { muted: doc.meter.mutes.map((v) => ({ fromBeat: v.a, toBeat: v.b })) }
      : {}),
    ...(doc.meter.staves?.length
      ? { notes: doc.meter.staves.map((v) => ({ fromBeat: v.a, toBeat: v.b })) }
      : {}),
    ...(doc.meter.tied?.length
      ? { tiedNotes: doc.meter.tied.map((v) => ({ fromBeat: v.a, toBeat: v.b })) }
      : {}),
    ...(doc.meter.barTied?.length
      ? { barTiedNotes: doc.meter.barTied.map((v) => ({ fromBeat: v.a, toBeat: v.b })) }
      : {}),
    ...(doc.meter.keys?.length
      ? {
          keys: doc.meter.keys.map((v) => ({
            atBeat: v.at,
            fifths: v.fifths,
            ...(v.mode ? { mode: v.mode } : {}),
          })),
        }
      : {}),
    ...(doc.meter.melody?.length
      ? {
          melody: doc.meter.melody.map((v) => ({
            fromBeat: v.a,
            toBeat: v.b,
            pitches: [...v.pitches],
          })),
        }
      : {}),
    ...(doc.meter.melodyStaves?.length
      ? { melodyStaff: doc.meter.melodyStaves.map((v) => ({ fromBeat: v.a, toBeat: v.b })) }
      : {}),
    ...(doc.meter.clefs?.length
      ? { clefs: doc.meter.clefs.map((v) => ({ atBeat: v.at, clef: v.clef })) }
      : {}),
    ...(doc.meter.bars ? { barPattern: [...doc.meter.bars] } : {}),
    ...(doc.meter.sections?.length
      ? {
          modulations: doc.meter.sections.map((m) => ({
            atBeat: m.at,
            from: m.from,
            to: m.to,
            beatsPerBar: m.beatsPerBar,
            ...(m.bars ? { bars: [...m.bars] } : {}),
          })),
        }
      : {}),
    ...(hasForm(doc.meter)
      ? {
          repeats: {
            starts: [...(doc.meter.repeatStarts ?? [])],
            ends: (doc.meter.repeatEnds ?? []).map((e) => ({ atBeat: e.at, times: e.times })),
            endings: (doc.meter.voltas ?? []).map((v) => ({
              fromBeat: v.a,
              toBeat: v.b,
              passes: [...v.passes],
            })),
          },
        }
      : {}),
    ...(doc.arrival && doc.arrival !== 'off' ? { arrival: doc.arrival } : {}),
    start: doc.items.slice(0, si).map(fg),
    ending: doc.items.slice(si + 1).map(fg),
    layout: {
      cyclesPerRow: settings.perRow ?? 1,
      breaks: [...(doc.meter.breaks ?? [])],
      ...(doc.meter.rowSizes?.length
        ? { rowSizes: doc.meter.rowSizes.map((r) => ({ fromBeat: r.at, bars: r.per })) }
        : {}),
      ...(settings.fitRows ? { fitRows: true } : {}),
    },
  };
  if (opts.sounds) {
    const { times, pre } = buildGrid(doc.meter);
    const bm = barMap(doc.meter);
    const sounds: FileSound[] = [];
    let k = 0;
    for (const x of doc.items) {
      if (x.kind === 'sound') {
        const t = times[k]!;
        const b = Math.min(Math.floor(t + 1e-9), bm.NB - 1);
        // in beats of the main tempo, so modulated sections come out in real time
        sounds.push({
          at: round(toMain(doc.meter, t)),
          length: round(toMain(doc.meter, times[k + x.n]!) - toMain(doc.meter, t)),
          pulses: x.n,
          bar: (bm.barOf[b] ?? 0) + 1,
          beat: round((bm.beatInBar[b] ?? 0) + 1 + (t - b)),
          ...(k > pre[b]! ? { inBeat: fraction(k - pre[b]!, doc.meter.subdivision[b] ?? 1) } : {}),
          ...(doc.chords?.[x.id] ? { chord: doc.chords[x.id] } : {}),
          ...(doc.accents?.[x.id] ? { accent: true as const } : {}),
        });
      }
      k += x.n;
    }
    piece.sounds = sounds;
    if (hasForm(doc.meter)) {
      // contiguous stretches joined, so the list reads like the jumps a player makes
      const order: { fromBeat: number; toBeat: number }[] = [];
      for (const x of playOrder(doc.meter)) {
        const last = order[order.length - 1];
        if (last && Math.abs(last.toBeat - round(x.a)) < 1e-6) last.toBeat = round(x.b);
        else order.push({ fromBeat: round(x.a), toBeat: round(x.b) });
      }
      piece.playOrder = order;
    }
  }
  return piece;
}

interface Parsed {
  doc: Doc;
  name: string;
  settings: PieceSettings;
}

/** Parse and validate a file (v2, or the older v1). Throws with a readable message. */
export function fromSaved(raw: unknown): Parsed {
  const parsed = fromSavedOne(raw);
  const p = raw as Record<string, unknown>;
  const list = Array.isArray(p.layers) ? (p.layers as Record<string, unknown>[]) : [];
  if (list.length < 2) return parsed;
  const meta = (x: Record<string, unknown> | undefined, k: number) => ({
    id: `L${k + 1}`,
    name: typeof x?.name === 'string' ? x.name.slice(0, MAX_LAYER_NAME) : '',
    voice: x?.voice === 'click' ? ('click' as const) : ('drum' as const),
    ...(x?.muted === true ? { muted: true } : {}),
  });
  const NB = parsed.doc.meter.subdivision.length;
  const layers: Layer[] = [meta(list[0], 0)];
  list.slice(1, MAX_LAYERS).forEach((x, i) => {
    // the piece with this layer's own fields in place of the first one's
    const one: Record<string, unknown> = { ...p };
    delete one.layers;
    for (const key of LAYER_KEYS) {
      if (x?.[key] !== undefined) one[key] = x[key];
      else delete one[key];
    }
    try {
      const body = fitBody(bodyOf(fromSavedOne(one).doc), NB);
      layers.push({ ...meta(x, i + 1), body });
    } catch {
      /* a damaged layer is left out; the rest of the piece opens */
    }
  });
  if (layers.length < 2) return parsed;
  return { ...parsed, doc: { ...parsed.doc, layers, focus: 0 } };
}

function fromSavedOne(raw: unknown): Parsed {
  const p = raw as Record<string, unknown> | null;
  if (!p || p.format !== 'time-sculpture') throw new Error('Not a Time Sculpture file');
  if (p.version === 1) return fromV1(p);
  if (p.version !== 2) throw new Error('This file is from a newer version of Time Sculpture');
  const meter = {
    beatsPerCycle: Number(p.beatsPerCycle),
    cycles: Number(p.cycles),
    subdivision: Array.isArray(p.subdivision) ? p.subdivision.map(Number) : [],
    ...(Array.isArray(p.phraseStarts)
      ? {
          marks: p.phraseStarts.map(Number),
          markNames: p.phraseStarts.map((_, i) => {
            const n = Array.isArray(p.phraseNames) ? (p.phraseNames as unknown[])[i] : '';
            return typeof n === 'string' ? n.slice(0, MAX_MARK_NAME) : '';
          }),
        }
      : {}),
    ...(Array.isArray(p.totals)
      ? {
          totals: (p.totals as Record<string, unknown>[])
            .map((v) => ({ a: Number(v?.fromBeat), b: Number(v?.toBeat) }))
            .filter((v) => Number.isFinite(v.a) && Number.isFinite(v.b)),
        }
      : {}),
    ...(Array.isArray(p.muted)
      ? {
          mutes: (p.muted as Record<string, unknown>[])
            .map((v) => ({ a: Number(v?.fromBeat), b: Number(v?.toBeat) }))
            .filter((v) => Number.isFinite(v.a) && Number.isFinite(v.b)),
        }
      : {}),
    ...(Array.isArray(p.notes) ? { staves: readSpans(p.notes) } : {}),
    ...(Array.isArray(p.tiedNotes) ? { tied: readSpans(p.tiedNotes) } : {}),
    ...(Array.isArray(p.barTiedNotes) ? { barTied: readSpans(p.barTiedNotes) } : {}),
    ...(Array.isArray(p.keys)
      ? {
          keys: (p.keys as Record<string, unknown>[])
            .map((v) => ({
              at: Number(v?.atBeat),
              fifths: Number(v?.fifths),
              ...(v?.mode === 'minor' ? { mode: 'minor' as const } : {}),
            }))
            .filter(
              (v) => Number.isFinite(v.at) && Number.isInteger(v.fifths) && Math.abs(v.fifths) <= 7,
            ),
        }
      : {}),
    ...(Array.isArray(p.clefs)
      ? {
          clefs: (p.clefs as Record<string, unknown>[])
            .map((v) => ({ at: Number(v?.atBeat), clef: v?.clef as 'treble' | 'bass' }))
            .filter((v) => Number.isFinite(v.at) && (v.clef === 'treble' || v.clef === 'bass')),
        }
      : {}),
    ...(Array.isArray(p.melody)
      ? {
          melody: (p.melody as Record<string, unknown>[])
            .map((v) => ({
              a: Number(v?.fromBeat),
              b: Number(v?.toBeat),
              pitches: Array.isArray(v?.pitches)
                ? (v.pitches as unknown[]).filter(isPitchName)
                : [],
            }))
            .filter((v) => Number.isFinite(v.a) && Number.isFinite(v.b) && v.pitches.length),
        }
      : {}),
    ...(Array.isArray(p.melodyStaff) ? { melodyStaves: readSpans(p.melodyStaff) } : {}),
    ...(Array.isArray(p.modulations) && p.modulations.length
      ? {
          sections: (p.modulations as Record<string, unknown>[]).map((m) => ({
            at: Number(m.atBeat),
            from: Number(m.from),
            to: Number(m.to),
            beatsPerBar: Number(m.beatsPerBar),
            ...(Array.isArray(m.bars) && m.bars.length ? { bars: m.bars.map(Number) } : {}),
          })),
        }
      : {}),
    ...(Array.isArray(p.barPattern) && p.barPattern.length
      ? { bars: p.barPattern.map(Number) }
      : {}),
    ...readRepeats(p.repeats),
    ...(Array.isArray(p.sectionEnds)
      ? { doubleBars: p.sectionEnds.map(Number).filter(Number.isFinite) }
      : {}),
    ...(Array.isArray(p.arrivals)
      ? { arrivals: p.arrivals.map(Number).filter(Number.isFinite) }
      : {}),
  };
  let next = 1;
  const chords: Record<string, string> = {};
  const colors: Record<string, string> = {};
  const accents: Record<string, true> = {};
  const strokes: Record<string, number[]> = {};
  const toItem = (g: unknown): Item => {
    const x = g as Partial<FileGroup> | null;
    const id = `g${next++}`;
    if (!x?.rest && typeof x?.chord === 'string' && x.chord.trim())
      chords[id] = x.chord.trim().slice(0, MAX_CHORD);
    if (!x?.rest && isTileColor(x?.color)) colors[id] = x.color.toLowerCase();
    if (!x?.rest && x?.accent === true) accents[id] = true;
    if (!x?.rest && Array.isArray(x?.strokes)) {
      const st = x.strokes.map(Number);
      const n = Number(x?.pulses);
      if (
        st.length &&
        st.every(isStrokeSize) &&
        st.reduce((a, v) => a + Math.abs(v), 0) === n &&
        !isPlainStrokes(st)
      )
        strokes[id] = st;
    }
    return group(id, Number(x?.pulses), x?.rest ? 'rest' : 'sound');
  };
  const start = Array.isArray(p.start) ? p.start.map(toItem) : [];
  const ending = Array.isArray(p.ending) ? p.ending.map(toItem) : [];
  const items: Item[] = [...start, { id: SPACE_ID, kind: 'space', n: 0 }, ...ending];
  const layout = (p.layout ?? {}) as {
    cyclesPerRow?: unknown;
    rows?: unknown;
    breaks?: unknown;
    fitRows?: unknown;
    rowSizes?: unknown;
  };
  const rowSizes = (Array.isArray(layout.rowSizes) ? (layout.rowSizes as unknown[]) : [])
    .map((r) => {
      const x = r as Record<string, unknown> | null;
      return { at: Number(x?.fromBeat), per: Number(x?.bars) };
    })
    .filter((r) => Number.isFinite(r.at) && Number.isInteger(r.per) && r.per >= 0);
  const parsed = finish(
    rowSizes.length ? withRowSizes(meter, rowSizes) : meter,
    items,
    next,
    String(p.title ?? 'Untitled'),
    p.tempo,
    layout.cyclesPerRow,
    layout.rows,
    layout.breaks,
    layout.fitRows,
  );
  const hasChords = Object.keys(chords).length > 0;
  const hasColors = Object.keys(colors).length > 0;
  const hasAccents = Object.keys(accents).length > 0;
  const hasStrokes = Object.keys(strokes).length > 0;
  const arrival = p.arrival === 'beat' || p.arrival === 'bar' ? p.arrival : null;
  return hasChords || hasColors || hasAccents || hasStrokes || arrival
    ? {
        ...parsed,
        doc: {
          ...parsed.doc,
          ...(arrival ? { arrival } : {}),
          ...(hasStrokes ? { strokes } : {}),
          ...(hasChords ? { chords } : {}),
          ...(hasColors ? { colors } : {}),
          ...(hasAccents ? { accents } : {}),
        },
      }
    : parsed;
}

/** Stretches [fromBeat, toBeat) as read from a file (bad ones left out). */
function readSpans(v: unknown[]): { a: number; b: number }[] {
  return (v as Record<string, unknown>[])
    .map((x) => ({ a: Number(x?.fromBeat), b: Number(x?.toBeat) }))
    .filter((x) => Number.isFinite(x.a) && Number.isFinite(x.b));
}

function fromV1(p: Record<string, unknown>): Parsed {
  const meter = {
    beatsPerCycle: Number(p.beats),
    cycles: Number(p.cycles),
    subdivision: Array.isArray(p.subdivision) ? p.subdivision.map(Number) : [],
  };
  let next = 1;
  const items: Item[] = (Array.isArray(p.items) ? (p.items as string[]) : []).map((s) => {
    if (s === '|') return { id: SPACE_ID, kind: 'space', n: 0 };
    const rest = s.startsWith('r');
    return group(`g${next++}`, Number(rest ? s.slice(1) : s), rest ? 'rest' : 'sound');
  });
  return finish(
    meter,
    items,
    next,
    String(p.name ?? 'Untitled'),
    p.tempo,
    p.perRow,
    p.rows,
    undefined,
    undefined,
  );
}

/** Old layouts saved as bars per row become line breaks at those bar lines. */
function rowsToBreaks(rows: readonly number[], beatsPerCycle: number, cycles: number): number[] {
  const out: number[] = [];
  let c = 0;
  for (const n of rows) {
    c += n;
    if (c >= cycles) break;
    out.push(c * beatsPerCycle);
  }
  return out;
}

function finish(
  meter: Doc['meter'],
  items: Item[],
  nextId: number,
  name: string,
  tempo0: unknown,
  perRow0: unknown,
  rows0: unknown,
  breaks0: unknown,
  fit0: unknown,
): Parsed {
  if (!Number.isInteger(meter.beatsPerCycle) || !Number.isInteger(meter.cycles))
    throw new Error('This file is damaged: the meter is missing');
  const breaks = Array.isArray(breaks0)
    ? breaks0.map(Number).filter(Number.isFinite)
    : Array.isArray(rows0)
      ? rowsToBreaks(
          rows0.map(Number).filter((n) => Number.isInteger(n) && n >= 1),
          meter.beatsPerCycle,
          meter.cycles,
        )
      : [];
  const withB = breaks.length ? withBreaks(meter, breaks) : meter;
  const m0 = meter.marks ? withMarks(withB, meter.marks, meter.markNames) : withB;
  const m = refitForm(m0); // also drops empty repeat fields
  const doc: Doc = { meter: m, items: syncSpace(items, buildGrid(m).TS), nextId };
  const errs = checkInvariants(doc);
  if (errs.length) throw new Error(`This file is damaged: ${errs[0]}`);
  const tempo = Number.isFinite(tempo0) ? Math.min(160, Math.max(40, Number(tempo0))) : 72;
  // zoom: whole bars per row (1–8), or a quarter / half bar
  const p0 = Number(perRow0);
  const perRow =
    p0 === 0.25 || p0 === 0.5 ? p0 : Number.isInteger(p0) ? Math.min(8, Math.max(1, p0)) : 1;
  return { doc, name, settings: { tempo, perRow, ...(fit0 === true ? { fitRows: true } : {}) } };
}

/** The file's repeats as meter fields (lenient: odd values are cleaned up by refitForm). */
function readRepeats(raw: unknown): Partial<Meter> {
  const r = raw as Record<string, unknown> | null | undefined;
  if (!r || typeof r !== 'object') return {};
  const list = (x: unknown) => (Array.isArray(x) ? (x as Record<string, unknown>[]) : []);
  const num = (x: unknown) => Number(x);
  return {
    repeatStarts: (Array.isArray(r.starts) ? r.starts : []).map(num).filter(Number.isFinite),
    repeatEnds: list(r.ends)
      .map((e) => ({ at: num(e.atBeat), times: num(e.times) }))
      .filter((e) => Number.isFinite(e.at)),
    voltas: list(r.endings)
      .map((v) => ({
        a: num(v.fromBeat),
        b: num(v.toBeat),
        passes: (Array.isArray(v.passes) ? v.passes : []).map(num),
      }))
      .filter((v) => Number.isFinite(v.a) && Number.isFinite(v.b)),
  };
}

/* ------------------------------------------------------------------ share links */

const b64url = {
  encode(bytes: Uint8Array): string {
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
  decode(str: string): Uint8Array {
    const s = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
  },
};

async function pipe(
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** Encode a piece for the URL hash: "z" + deflate + base64url, or "j" + base64url JSON if compression is unavailable. */
export async function encodeShare(piece: SavedPiece): Promise<string> {
  // the derived sounds are left out to keep links short
  const lean: SavedPiece = { ...piece };
  delete lean.sounds;
  const json = new TextEncoder().encode(JSON.stringify(lean));
  if (typeof CompressionStream !== 'undefined')
    return `z${b64url.encode(await pipe(json, new CompressionStream('deflate-raw')))}`;
  return `j${b64url.encode(json)}`;
}

export async function decodeShare(code: string): Promise<SavedPiece> {
  const body = b64url.decode(code.slice(1));
  const bytes = code[0] === 'z' ? await pipe(body, new DecompressionStream('deflate-raw')) : body;
  return JSON.parse(new TextDecoder().decode(bytes)) as SavedPiece;
}
