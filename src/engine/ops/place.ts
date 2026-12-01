import { buildGrid } from '../grid';
import { clamp, group, isSpace, syncSpace, withItems } from '../doc';
import { fail, report } from '../report';
import { selectedIndices } from '../selection';
import type { Doc, Group, Item, ItemId, OpResult } from '../types';
import { SPACE_ID } from '../types';

/**
 * Placing groups on the grid (the drag, and the arrow keys): the selected groups are picked up
 * as they are (sizes kept) and put down at a pulse. Nothing is overwritten or resized:
 * - where they fit into empty time (silence or open space), they go there and nothing else moves;
 * - dropped onto other groups, they go in between two of them, and the groups on one side step
 *   aside into the nearest empty time (only as far as they must; the side that moves fewer
 *   groups is chosen);
 * - where there is no room, the op fails.
 * The time they leave behind becomes empty.
 */

interface Placed {
  item: Group;
  at: number;
}

interface Picked {
  TS: number;
  block: Group[];
  L: number;
  /** The other sounding groups, in time order, with their onsets. */
  others: Placed[];
  /** Pulses that belonged to the open space. */
  open: boolean[];
  /** Where the block starts now. */
  s0: number;
  restIds: ItemId[];
}

function pick(doc: Doc, ids: Iterable<ItemId>): Picked | null {
  const idx = selectedIndices(doc.items, ids);
  if (!idx.length) return null;
  const sel = new Set(idx);
  const TS = buildGrid(doc.meter).TS;
  const open = new Array<boolean>(TS).fill(false);
  const others: Placed[] = [];
  const block: Group[] = [];
  const restIds: ItemId[] = [];
  let a = 0;
  doc.items.forEach((x, i) => {
    if (isSpace(x)) for (let p = a; p < a + x.n; p++) open[p] = true;
    else if (sel.has(i)) block.push(x);
    else if (x.kind === 'sound') others.push({ item: x, at: a });
    else restIds.push(x.id);
    a += x.n;
  });
  if (!block.length) return null;
  const L = block.reduce((t, g) => t + g.n, 0);
  return { TS, block, L, others, open, s0: startAt(doc.items, idx[0]!), restIds };
}

function startAt(items: readonly Item[], i: number): number {
  let s = 0;
  for (let j = 0; j < i; j++) s += items[j]!.n;
  return s;
}

/** Push others[i..] later so that nothing starts before `from`. Null if they run out of room. */
function pushLater(others: Placed[], i: number, from: number, TS: number): Placed[] | null {
  let cur = from;
  const out = others.map((o) => ({ ...o }));
  for (let j = i; j < out.length; j++) {
    const o = out[j]!;
    o.at = Math.max(o.at, cur);
    cur = o.at + o.item.n;
  }
  return cur > TS ? null : out;
}

/** Push others[..i) earlier so that nothing ends after `to`. Null if they run out of room. */
function pushEarlier(others: Placed[], i: number, to: number): Placed[] | null {
  let cur = to;
  const out = others.map((o) => ({ ...o }));
  for (let j = i - 1; j >= 0; j--) {
    const o = out[j]!;
    o.at = Math.min(o.at + o.item.n, cur) - o.item.n;
    cur = o.at;
  }
  return cur < 0 ? null : out;
}

const movedCount = (a: Placed[], b: Placed[]) => a.filter((o, i) => o.at !== b[i]!.at).length;

/**
 * Where the block would go when dropped with its start at pulse s: its start and the others.
 * Like sorting a list: it goes in after every group whose middle its own middle has passed.
 * If the empty time there holds it, it goes as near s as it can and nothing moves; otherwise
 * the groups on one side step aside (fewer moved first, then nearer to s).
 */
function arrange(p: Picked, s0: number): { at: number; others: Placed[] } | null {
  const { TS, L, others } = p;
  if (L > TS) return null;
  const s = clamp(Math.round(s0), 0, TS - L);
  const mid = s + L / 2;
  let i = 0;
  while (i < others.length && others[i]!.at + others[i]!.item.n / 2 < mid) i++;
  const A = others[i - 1];
  const B = others[i];
  const ea = A ? A.at + A.item.n : 0;
  const sb = B ? B.at : TS;
  if (sb - ea >= L) return { at: clamp(s, ea, sb - L), others };
  const options: { at: number; others: Placed[]; cost: number; far: number }[] = [];
  const later = pushLater(others, i, ea + L, TS);
  if (later) options.push({ at: ea, others: later, cost: movedCount(later, others), far: 0 });
  const earlier = pushEarlier(others, i, sb - L);
  if (earlier)
    options.push({ at: sb - L, others: earlier, cost: movedCount(earlier, others), far: 0 });
  if (!options.length) return null;
  for (const o of options) o.far = Math.abs(o.at - s);
  options.sort((x, y) => x.cost - y.cost || x.far - y.far);
  return options[0]!;
}

/** Write the groups back as items: empty time between them as silence, one open space. */
function rebuild(doc: Doc, p: Picked, at: number, others: Placed[]): Doc {
  const { TS, open } = p;
  const sounds: Placed[] = [...others];
  let k = at;
  for (const g of p.block) {
    sounds.push({ item: g, at: k });
    k += g.n;
  }
  sounds.sort((x, y) => x.at - y.at);
  // empty stretches
  const gaps: { a: number; b: number }[] = [];
  let cur = 0;
  for (const o of sounds) {
    if (o.at > cur) gaps.push({ a: cur, b: o.at });
    cur = o.at + o.item.n;
  }
  if (cur < TS) gaps.push({ a: cur, b: TS });
  // the open space: the last empty stretch that holds some of the old open space
  let spaceGap = -1;
  gaps.forEach((g, i) => {
    for (let q = g.a; q < g.b; q++) if (open[q]) spaceGap = i;
  });
  let spaceAt = TS;
  if (spaceGap < 0) {
    // the open space is full: it stays (empty) after the group that ends nearest its old place
    const old = open.indexOf(true);
    const was = old >= 0 ? old : oldSpaceStart(doc);
    const ends = [0, ...sounds.map((o) => o.at + o.item.n)].filter(
      (e) => !sounds.some((o) => o.at < e && e < o.at + o.item.n),
    );
    spaceAt = ends.reduce((b, e) => (Math.abs(e - was) < Math.abs(b - was) ? e : b), ends[0]!);
  }
  let nextId = doc.nextId;
  const restIds = [...p.restIds];
  const items: Item[] = [];
  let spacePlaced = false;
  const placeSpaceAt = (t: number) => {
    if (!spacePlaced && spaceGap < 0 && t === spaceAt) {
      items.push({ id: SPACE_ID, kind: 'space', n: 0 });
      spacePlaced = true;
    }
  };
  cur = 0;
  let gi = 0;
  const emit = (a: number, b: number) => {
    const isSpaceGap = gaps[gi] && gaps[gi]!.a === a && gi === spaceGap;
    if (isSpaceGap) {
      items.push({ id: SPACE_ID, kind: 'space', n: b - a });
      spacePlaced = true;
    } else items.push(group(restIds.shift() ?? `g${nextId++}`, b - a, 'rest'));
    gi++;
  };
  for (const o of sounds) {
    placeSpaceAt(cur);
    if (o.at > cur) {
      emit(cur, o.at);
      placeSpaceAt(o.at);
    }
    items.push(o.item);
    cur = o.at + o.item.n;
  }
  placeSpaceAt(cur);
  if (cur < TS) emit(cur, TS);
  if (!spacePlaced) items.push({ id: SPACE_ID, kind: 'space', n: 0 });
  return withItems(doc, syncSpace(items, TS), nextId);
}

function oldSpaceStart(doc: Doc): number {
  let a = 0;
  for (const x of doc.items) {
    if (isSpace(x)) return a;
    a += x.n;
  }
  return a;
}

function result(doc: Doc, p: Picked, at: number, others: Placed[]): OpResult {
  const before = new Map(p.others.map((o) => [o.item.id, o.at]));
  const pushed = others.filter((o) => before.get(o.item.id) !== o.at).map((o) => o.item.id);
  if (at === p.s0 && !pushed.length) return { doc, report: fail('no-change') };
  const out = rebuild(doc, p, at, others);
  const alive = new Set(out.items.map((x) => x.id));
  const had = new Set(doc.items.map((x) => x.id));
  return {
    doc: out,
    report: report({
      moved: [...p.block.map((g) => g.id), ...pushed],
      created: out.items.filter((x) => !had.has(x.id)).map((x) => x.id),
      removed: doc.items.filter((x) => !alive.has(x.id)).map((x) => x.id),
    }),
  };
}

/** Pick up the selected groups and put them down with their start at pulse s (see above). */
export function placeAt(doc: Doc, ids: Iterable<ItemId>, s: number): OpResult {
  const p = pick(doc, ids);
  if (!p) return { doc, report: fail('nothing-selected') };
  const a = arrange(p, s);
  if (!a) return { doc, report: fail('no-room') };
  return result(doc, p, a.at, a.others);
}

/** Where the selected groups start (pulse), or null. */
export function blockStart(doc: Doc, ids: Iterable<ItemId>): number | null {
  const p = pick(doc, ids);
  return p ? p.s0 : null;
}

/**
 * One step (arrow keys): by `step` pulses into empty time; when a group is right next to it in
 * that direction, the block hops over it instead (the two change places, nothing else moves).
 */
export function stepPlace(doc: Doc, ids: Iterable<ItemId>, dir: -1 | 1, step = 1): OpResult {
  const p = pick(doc, ids);
  if (!p) return { doc, report: fail('nothing-selected') };
  const { s0, L, TS, others } = p;
  const end = s0 + L;
  const next =
    dir > 0
      ? others.find((o) => o.at >= end)
      : [...others].reverse().find((o) => o.at + o.item.n <= s0);
  const room = dir > 0 ? (next ? next.at : TS) - end : s0 - (next ? next.at + next.item.n : 0);
  if (room > 0) {
    const d = Math.min(step, room);
    return result(doc, p, s0 + dir * d, others);
  }
  if (!next) return { doc, report: fail('out-of-range') };
  if (others.some((o) => o.at >= s0 && o.at < end)) return placeAt(doc, ids, s0 + dir * step);
  // hop over the neighbour: the two change places, nothing else moves
  const n = next.item.n;
  const moved = others.map((o) => (o === next ? { ...o, at: dir > 0 ? s0 : end - n } : o));
  return result(doc, p, dir > 0 ? s0 + n : s0 - n, moved);
}
