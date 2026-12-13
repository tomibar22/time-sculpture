/**
 * Layers of tiles (user request: more than one line of tiles, each with a subdivision of its
 * own, like the staves of a score).
 *
 * The piece's time is shared: beats, bars, metre, modulations, repeats, marks, breaks, mutes,
 * keys. What belongs to a layer is its **body**: its subdivision, its tiles (and open space),
 * and everything that hangs on its tiles or its pulses: chords, colours, accents, strokes (the
 * drum staff), the arrival, the melody and where its staves are shown. A drum or melody staff
 * therefore always belongs to one tile layer and lives on that layer's pulses: the hierarchy
 * the user asked for (tiles first, staves under them).
 *
 * One layer is **in focus**: its body is the document's own fields (`doc.items`,
 * `doc.meter.subdivision`, …), so every op, the caret, Fill / Land / Vary and the staves work on
 * it unchanged. The others wait in `doc.layers[k].body`. `focusLayer` swaps bodies; nothing is
 * lost or recomputed. A document without `layers` is a piece of one layer.
 */
import { buildGrid, EPS } from './grid';
import { fail, report } from './report';
import { SPACE_ID } from './types';
import type { Doc, Item, Meter, OpResult } from './types';

/** How a layer's tiles sound: the frame drum, or a soft digital click (pitched by size). */
export type LayerVoice = 'drum' | 'click';

/** The fields of a document that belong to one layer. */
export interface LayerBody {
  readonly subdivision: readonly number[];
  readonly items: readonly Item[];
  readonly nextId: number;
  readonly chords?: Doc['chords'];
  readonly colors?: Doc['colors'];
  readonly accents?: Doc['accents'];
  readonly strokes?: Doc['strokes'];
  readonly arrival?: Doc['arrival'];
  readonly melody?: Meter['melody'];
  readonly melodyStaves?: Meter['melodyStaves'];
  readonly staves?: Meter['staves'];
  readonly tied?: Meter['tied'];
  readonly barTied?: Meter['barTied'];
}

export interface Layer {
  /** Stable id ("L1", "L2", …), never reused in a piece. */
  readonly id: string;
  /** Its name ('' = "Layer N"). */
  readonly name: string;
  readonly voice: LayerVoice;
  /** Not heard (still shown). */
  readonly muted?: boolean;
  /** The body, for every layer but the one in focus (whose body is the document itself). */
  readonly body?: LayerBody;
}

export const MAX_LAYERS = 6;
export const MAX_LAYER_NAME = 24;

const DOC_KEYS = ['chords', 'colors', 'accents', 'strokes', 'arrival'] as const;
const METER_KEYS = ['melody', 'melodyStaves', 'staves', 'tied', 'barTied'] as const;

/** The body of the layer in focus. */
export function bodyOf(doc: Doc): LayerBody {
  const b: Record<string, unknown> = {
    subdivision: doc.meter.subdivision,
    items: doc.items,
    nextId: doc.nextId,
  };
  for (const k of DOC_KEYS) if (doc[k] !== undefined) b[k] = doc[k];
  for (const k of METER_KEYS) if (doc.meter[k] !== undefined) b[k] = doc.meter[k];
  return b as unknown as LayerBody;
}

/** The document with `body` in the place of the focused layer's own fields. */
export function withBody(doc: Doc, body: LayerBody): Doc {
  const meter: Record<string, unknown> = { ...doc.meter, subdivision: body.subdivision };
  for (const k of METER_KEYS) {
    if (body[k] !== undefined) meter[k] = body[k];
    else delete meter[k];
  }
  const out: Record<string, unknown> = {
    ...doc,
    meter,
    items: body.items,
    nextId: body.nextId,
  };
  for (const k of DOC_KEYS) {
    if (body[k] !== undefined) out[k] = body[k];
    else delete out[k];
  }
  return out as unknown as Doc;
}

/** The layers of a piece (a piece without `layers` has one: the drum). */
export function layersOf(doc: Doc): readonly Layer[] {
  return doc.layers?.length ? doc.layers : [{ id: 'L1', name: '', voice: 'drum' }];
}
export const focusOf = (doc: Doc) => (doc.layers?.length ? (doc.focus ?? 0) : 0);
export const layerCount = (doc: Doc) => layersOf(doc).length;
/** The layer in focus. */
export const focusedLayer = (doc: Doc): Layer => layersOf(doc)[focusOf(doc)]!;
/** "Layer 2", or its name. */
export const layerName = (doc: Doc, k: number) => layersOf(doc)[k]?.name || `Layer ${k + 1}`;

/** Put layer k in focus (its body becomes the document's own fields). */
export function focusLayer(doc: Doc, k: number): Doc {
  const layers = doc.layers;
  const f = focusOf(doc);
  if (!layers || k === f || !layers[k]?.body) return doc;
  const here = bodyOf(doc);
  const next = layers.map((l, i) => {
    if (i === f) return { ...l, body: here };
    if (i === k) {
      const { body: _b, ...rest } = l;
      void _b;
      return rest;
    }
    return l;
  });
  return { ...withBody(doc, layers[k].body), layers: next, focus: k };
}

/** The document as saved: the first layer in focus. */
export const canonical = (doc: Doc): Doc => focusLayer(doc, 0);

/** The document without its other layers (what the plain ops see). */
export function bare(doc: Doc): Doc {
  if (!doc.layers) return doc;
  const { layers: _l, focus: _f, ...rest } = doc;
  void _l;
  void _f;
  return rest as Doc;
}

const views = new WeakMap<LayerBody, { meter: Meter; doc: Doc }>();
/**
 * Layer k as a document of its own (for drawing and playing it): the shared meter with its body.
 * The layer in focus is the document itself. Cached, so its grid is cached too.
 */
export function layerView(doc: Doc, k: number): Doc {
  if (k === focusOf(doc)) return doc;
  const body = layersOf(doc)[k]?.body;
  if (!body) return doc;
  const hit = views.get(body);
  if (hit && hit.meter === doc.meter) return hit.doc;
  const view = bare(withBody(doc, body));
  views.set(body, { meter: doc.meter, doc: view });
  return view;
}

/** Every layer with its view, in order. */
export function allLayers(doc: Doc): { k: number; layer: Layer; doc: Doc }[] {
  return layersOf(doc).map((layer, k) => ({ k, layer, doc: layerView(doc, k) }));
}

function freshLayerId(layers: readonly Layer[]): string {
  let n = layers.length + 1;
  const ids = new Set(layers.map((l) => l.id));
  while (ids.has(`L${n}`)) n++;
  return `L${n}`;
}

/** An empty body: every beat at `d`, all open space. */
export function emptyBody(meter: Meter, d: number): LayerBody {
  const subdivision = meter.subdivision.map(() => d);
  const TS = subdivision.reduce((a, x) => a + x, 0);
  return { subdivision, items: [{ id: SPACE_ID, kind: 'space', n: TS }], nextId: 1 };
}

/**
 * Add an empty layer at the end, every beat at `d` (1–8) pulses, sounding as `voice`, and put it
 * in focus.
 */
export function addLayer(doc: Doc, d: number, voice: LayerVoice = 'click', name = ''): OpResult {
  const layers = layersOf(doc);
  if (layers.length >= MAX_LAYERS || !Number.isInteger(d) || d < 1 || d > 8)
    return { doc, report: fail('out-of-range') };
  const f = focusOf(doc);
  const here = bodyOf(doc);
  const id = freshLayerId(layers);
  const list: Layer[] = layers.map((l, i) => (i === f ? { ...l, body: here } : l));
  list.push({ id, name: name.slice(0, MAX_LAYER_NAME), voice });
  const out = { ...withBody(doc, emptyBody(doc.meter, d)), layers: list, focus: list.length - 1 };
  // the layer left behind keeps its body; the new one is in focus
  return { doc: out, report: report() };
}

/** Remove layer k (never the last one left). The focus moves to a neighbour when it was k. */
export function removeLayer(doc: Doc, k: number): OpResult {
  const layers = layersOf(doc);
  if (layers.length < 2 || !layers[k]) return { doc, report: fail('out-of-range') };
  let d = doc;
  if (focusOf(d) === k) d = focusLayer(d, k > 0 ? k - 1 : 1);
  const f = focusOf(d);
  const list = d.layers!.filter((_, i) => i !== k);
  if (list.length === 1) return { doc: bare(d), report: report() };
  return { doc: { ...d, layers: list, focus: f > k ? f - 1 : f }, report: report() };
}

/** Change a layer's name, voice or mute. */
export function setLayer(
  doc: Doc,
  k: number,
  patch: { name?: string; voice?: LayerVoice; muted?: boolean },
): OpResult {
  const layers = layersOf(doc);
  const l = layers[k];
  if (!l) return { doc, report: fail('out-of-range') };
  const next: Layer = {
    ...l,
    ...(patch.name !== undefined ? { name: patch.name.trim().slice(0, MAX_LAYER_NAME) } : {}),
    ...(patch.voice ? { voice: patch.voice } : {}),
  };
  if (patch.muted !== undefined) {
    if (patch.muted) (next as { muted?: boolean }).muted = true;
    else delete (next as { muted?: boolean }).muted;
  }
  const list = layers.map((x, i) => (i === k ? next : x));
  return { doc: { ...doc, layers: list, focus: focusOf(doc) }, report: report() };
}

/** Move layer k one place up (−1) or down (+1); the focus goes with it. */
export function moveLayer(doc: Doc, k: number, dir: -1 | 1): OpResult {
  const layers = doc.layers;
  const j = k + dir;
  if (!layers || !layers[k] || !layers[j]) return { doc, report: fail('out-of-range') };
  const list = layers.slice();
  [list[k], list[j]] = [list[j]!, list[k]!];
  const f = focusOf(doc);
  const focus = f === k ? j : f === j ? k : f;
  return { doc: { ...doc, layers: list, focus }, report: report() };
}

/**
 * Fit a body to a piece of `NB` beats, at its end: new beats copy its last beat's subdivision
 * (open space), cut beats take their tiles (the groups nearest the open space go first, as when
 * the bars are cut). Used when the length changed by an op that does not say where.
 */
export function fitBody(body: LayerBody, NB: number): LayerBody {
  const old = body.subdivision;
  if (old.length === NB) return body;
  const last = old[old.length - 1] ?? 4;
  const subdivision =
    NB > old.length ? [...old, ...Array<number>(NB - old.length).fill(last)] : old.slice(0, NB);
  const TS = subdivision.reduce((a, x) => a + x, 0);
  const items = body.items.slice();
  const sum = () => items.reduce((a, x) => a + (x.kind === 'space' ? 0 : x.n), 0);
  while (sum() > TS) {
    const si = items.findIndex((x) => x.kind === 'space');
    // the start side first, then the ending
    const i = si > 0 ? si - 1 : si + 1;
    if (!items[i]) break;
    items.splice(i, 1);
  }
  const si = items.findIndex((x) => x.kind === 'space');
  items[si] = { id: SPACE_ID, kind: 'space', n: TS - sum() };
  const keep = new Set(items.map((x) => x.id));
  const prune = <T>(rec: Readonly<Record<string, T>> | undefined) =>
    rec && Object.fromEntries(Object.entries(rec).filter(([id]) => keep.has(id)));
  const out: Record<string, unknown> = { ...body, subdivision, items };
  for (const k of ['chords', 'colors', 'accents', 'strokes'] as const)
    if (body[k]) out[k] = prune(body[k] as Record<string, unknown>);
  const end = NB - EPS;
  for (const k of ['melody', 'melodyStaves', 'staves', 'tied', 'barTied'] as const) {
    const spans = body[k] as readonly { a: number; b: number }[] | undefined;
    if (spans) out[k] = spans.filter((s) => s.a < end).map((s) => (s.b > NB ? { ...s, b: NB } : s));
  }
  return out as unknown as LayerBody;
}

/**
 * An op that changes the piece's length, made to change every layer the same way: it runs on the
 * focused layer, then on each other layer's view with the same arguments; their bodies are kept,
 * the shared meter is the focused result's. A layer whose length comes out different is fitted
 * at its end.
 */
export function layered<A extends unknown[]>(
  op: (doc: Doc, ...args: A) => OpResult,
): (doc: Doc, ...args: A) => OpResult {
  return (doc, ...args) => {
    if (!doc.layers?.length) return op(doc, ...args);
    const plain = bare(doc);
    const r = op(plain, ...args);
    if (!r.report.ok) return { doc, report: r.report };
    const f = focusOf(doc);
    const NB = r.doc.meter.subdivision.length;
    const layers = doc.layers.map((l, i) => {
      if (i === f || !l.body) return l;
      const lr = op(bare(withBody(plain, l.body)), ...args);
      const body = lr.report.ok ? bodyOf(lr.doc) : l.body;
      return { ...l, body: fitBody(body, NB) };
    });
    return { doc: { ...r.doc, layers, focus: f }, report: r.report };
  };
}

/**
 * The store's commit: plain ops drop `layers` (they build new documents from the fields they
 * know), so the layers of the document before are carried on, fitted to the new length if an op
 * changed it without saying where.
 */
export function carryLayers(prev: Doc, next: Doc): Doc {
  if (next.layers || !prev.layers) return fitLayers(next);
  return fitLayers({ ...next, layers: prev.layers, focus: prev.focus ?? 0 });
}

function fitLayers(doc: Doc): Doc {
  if (!doc.layers) return doc;
  const NB = doc.meter.subdivision.length;
  if (doc.layers.every((l) => !l.body || l.body.subdivision.length === NB)) return doc;
  return {
    ...doc,
    layers: doc.layers.map((l) => (l.body ? { ...l, body: fitBody(l.body, NB) } : l)),
  };
}

/** Layer errors for `checkInvariants`. */
export function layerErrors(doc: Doc): string[] {
  const layers = doc.layers;
  if (!layers) return [];
  const errs: string[] = [];
  const f = doc.focus ?? 0;
  if (!Number.isInteger(f) || !layers[f]) errs.push(`bad layer focus ${f}`);
  const NB = doc.meter.subdivision.length;
  const ids = new Set<string>();
  layers.forEach((l, i) => {
    if (ids.has(l.id)) errs.push(`duplicate layer id ${l.id}`);
    ids.add(l.id);
    if (i === f) {
      if (l.body) errs.push(`layer in focus ${l.id} keeps a body`);
      return;
    }
    const b = l.body;
    if (!b) return void errs.push(`layer ${l.id} has no body`);
    if (b.subdivision.length !== NB) errs.push(`layer ${l.id} has ${b.subdivision.length} beats`);
    if (b.subdivision.some((d) => !Number.isInteger(d) || d < 1 || d > 8))
      errs.push(`layer ${l.id}: bad subdivision`);
    const TS = b.subdivision.reduce((a, x) => a + x, 0);
    const sum = b.items.reduce((a, x) => a + x.n, 0);
    if (sum !== TS) errs.push(`layer ${l.id}: sum ${sum} != ${TS}`);
    if (b.items.filter((x) => x.kind === 'space').length !== 1)
      errs.push(`layer ${l.id}: expected one space`);
  });
  return errs;
}

/**
 * The sounding groups of a layer view as times (beats): what the player and the strips read.
 */
export interface LayerOnset {
  id: string;
  t0: number;
  t1: number;
  n: number;
}
const onsetCache = new WeakMap<Doc, LayerOnset[]>();
export function layerOnsets(view: Doc): LayerOnset[] {
  const hit = onsetCache.get(view);
  if (hit) return hit;
  const g = buildGrid(view.meter);
  const out: LayerOnset[] = [];
  let k = 0;
  for (const x of view.items) {
    if (x.kind === 'sound') out.push({ id: x.id, t0: g.times[k]!, t1: g.times[k + x.n]!, n: x.n });
    k += x.n;
  }
  onsetCache.set(view, out);
  return out;
}
