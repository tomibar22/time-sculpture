import { focusedLayer, freqOf, midiOf, parsePitch, pitchLevel } from '../engine';
import type { ClickKind } from '../engine';
import { mixGain, useDocStore, useUiStore } from '../state/store';
import type { MixChannel } from '../state/store';
import { audioNow, ensureAudio, noise, sine, tone } from './context';

/** The mixer: how loud a voice is now (1 = as it was made). */
const vol = (ch: MixChannel) => mixGain(useUiStore.getState().mix, ch);

/**
 * Musical voices used by the player. The mixer has four faders, each on its own: the 1 (the
 * landing and every bar's downbeat; not switched off with the beats), the other beats (`beats`
 * = they are on), the subdivision ticks (`ticks`), and the drum (the tiles). `level` lifts a
 * voice for one stroke (the count-in's ticks are meant to be heard).
 */
export function playClick(
  t: number,
  kind: ClickKind,
  ticks: boolean,
  beats = true,
  level = 1,
): void {
  switch (kind) {
    case 'landing': {
      // the 1 of the piece: a soft low drum under the bar's click (it is what the phrase lands
      // on); the Mix page can leave the drum out (user request), the click stays
      const g = vol('one');
      if (g <= 0) break;
      if (useUiStore.getState().landDrum) tone(t, 'sine', 150, 0.5 * g, 0.45, 52);
      woodblock(t, 1900, 0.11 * g);
      break;
    }
    case 'downbeat':
      // the 1 of every bar has its own fader, whatever the other beats do
      woodblock(t, 1900, 0.11 * vol('one') * level);
      break;
    case 'beat':
      if (beats) woodblock(t, 1350, 0.07 * vol('beat') * level);
      break;
    case 'tick':
      if (ticks) {
        const g = 0.014 * vol('sub') * level;
        if (g > 0) tone(t, 'sine', 2600, g, 0.02);
      }
  }
}

/**
 * A pulse inside a beat that was picked by hand (the click pattern): a clear click, a little
 * lighter than a beat's, on the Subdivision fader (which reaches less far up here: these are
 * already loud).
 */
export function playPicked(t: number): void {
  woodblock(t, 1120, 0.07 * Math.sqrt(vol('sub')));
}

/**
 * The hidden beat (practice): a click every so many pulses, a new, larger pulse over the written
 * one. Lower and rounder than the beat's woodblock, so the two are told apart; on the Beats fader.
 */
export function playHidden(t: number): void {
  const g = vol('beat');
  if (g <= 0) return;
  tone(t, 'triangle', 780, 0.09 * g, 0.06, 700);
}

/** A dry, woody click: a sine that drops a little, with a breath of its octave on top. */
function woodblock(t: number, f: number, gain: number): void {
  if (gain <= 0) return;
  tone(t, 'sine', f, gain, 0.035, f * 0.82);
  tone(t, 'triangle', f * 2.02, gain * 0.25, 0.012);
}

/**
 * A sounding group: a stroke on a frame drum, not a note. Long groups are deep, open strokes
 * ("dum"), short ones are bright and dry, near the rim ("tek"), with every size in between, so
 * the ear still hears long = low and short = high, but no pitch to hum: the skin's tone falls
 * while it sounds, its overtones are those of a membrane (not a harmonic series), and much of
 * the stroke is the breath of the skin (noise). `seconds` is how long the group lasts: long
 * groups ring a little longer.
 */
/**
 * The arrival on the 1 after the piece (Doc.arrival): a stroke with no length of its own, deep and
 * open, with the accent's boom under it.
 */
export function playArrival(t: number): void {
  playGroup(t, 9, 0.7, 1.1, true, true);
}

export function playGroup(
  t: number,
  n: number,
  seconds = 0.3,
  level = 1,
  accent = false,
  /** The low drum (the notation layer): the same stroke, deeper and more open. */
  low = false,
): void {
  level *= vol('drum');
  if (level <= 0) return;
  if (accent) {
    // an accent ("boom"): the stroke a little louder, with a deep drum under it that falls
    level *= 1.35;
    tone(t, 'sine', 120, 0.42 * level, 0.55, 46);
    noise(t, 240, 1.2, 0.12 * level, 0.18);
  }
  // 0 for a group of 1 … 1 for 16 and longer; the small sizes (the common ones) are spread widest
  const x0 = Math.log(Math.min(16, Math.max(1, n))) / Math.log(16);
  const x = low ? 0.62 + 0.38 * x0 : x0;
  const f = 290 * Math.pow(78 / 290, x);
  const ring = Math.min(0.5, Math.max(0.09, seconds * 0.6)) * (0.45 + 0.75 * x);
  // the skin: a tone that drops as it sounds, with two membrane overtones that die quickly
  tone(t, 'sine', f * 1.55, (0.2 + 0.2 * x) * level, ring, f * 0.8);
  tone(t, 'sine', f * 2.47, 0.07 * level, ring * 0.45, f * 1.45);
  tone(t, 'sine', f * 3.6, 0.035 * level, ring * 0.28, f * 2.2);
  // the stroke itself: bright and short near the rim, soft and dark in the middle
  noise(t, 3400 - 2400 * x, 0.9, (0.34 - 0.2 * x) * level, 0.03 + 0.04 * x);
  // a little air around the skin on the deeper strokes
  if (x > 0.3) noise(t, 420 - 180 * x, 1.4, 0.1 * x * level, ring * 0.7);
}

/**
 * A tile of a click layer (engine/layers.ts; user request: another layer of tiles in a sound of
 * its own, digital, like a metronome's click, clear but never sharp). A short sine blip that
 * falls a little, with a breath of its octave at the attack; long tiles are lower and a little
 * rounder, short ones higher (two octaves from 1 to 16, like the drum's tek → dum), all of it
 * under 1.8 kHz and soft at the attack so it does not hurt. On the Click tiles fader.
 */
export function playTock(
  t: number,
  n: number,
  seconds = 0.3,
  level = 1,
  accent = false,
  /** The low stroke of the notation layer: a fourth lower. */
  low = false,
): void {
  level *= vol('tock');
  if (level <= 0) return;
  const x = Math.log(Math.min(16, Math.max(1, n))) / Math.log(16);
  const f = 1760 * Math.pow(0.25, x) * (low ? 0.75 : 1);
  const ring = Math.min(0.16, Math.max(0.045, seconds * 0.35)) * (0.8 + 0.6 * x);
  if (accent) {
    level *= 1.3;
    tone(t, 'sine', f / 2, 0.12 * level, ring * 1.6, f * 0.42);
  }
  tone(t, 'sine', f, 0.11 * level, ring, f * 0.94);
  tone(t, 'triangle', f * 2, 0.022 * level, 0.012);
}

/** How a layer's tiles sound (engine/layers.ts `LayerVoice`). */
export const voiceOf = (voice: 'drum' | 'click') => (voice === 'click' ? playTock : playGroup);

/**
 * A sung stroke of the pitched layer (docs/pitch-layer.md): each pitch a plain, gentle sine
 * (user request: clear, basic, never harsh), levelled across the registers (`pitchLevel`), a
 * chord shared out so it is no louder than a single note. `seconds` is how long the stroke
 * lasts; the note holds that long, then fades. On the drum's fader for now (no channel of its
 * own yet). Names it cannot read are left out.
 */
export function playPitch(t: number, names: readonly string[], seconds = 0.4, level = 1): void {
  level *= vol('drum');
  if (level <= 0 || !names.length) return;
  const share = 1 / Math.sqrt(names.length);
  for (const name of names) {
    const p = parsePitch(name);
    if (!p) continue;
    const m = midiOf(p);
    sine(t, freqOf(m), 0.16 * share * level * pitchLevel(m), seconds);
  }
}

/**
 * Quiet interface sounds. Dragging, stretching, trimming, selecting and moving the caret are
 * silent on purpose (user request): `snap`, `lift` and `drop` stay as no-ops so call sites read
 * the same. Typing a size, removing, undo, a refused action and completing a piece still sound.
 */
const now = () => (ensureAudio() ? audioNow() : -1);
export const ui = {
  snap() {},
  add(n: number) {
    const t = now();
    // writing a group plays its stroke (in its layer's voice), a little softer than in playback
    if (t >= 0) voiceOf(focusedLayer(useDocStore.getState().doc).voice)(t, n, 0.3, 0.6);
  },
  /** A stroke whose drum was just changed: heard on that drum. */
  stroke(n: number, low: boolean) {
    const t = now();
    const play = voiceOf(focusedLayer(useDocStore.getState().doc).voice);
    if (t >= 0) play(t, n, 0.3, 0.6, false, low);
  },
  /** A note just written or changed (the pitched layer): heard softly, as typing a size is. */
  pitch(names: readonly string[]) {
    const t = now();
    if (t >= 0) playPitch(t, names, 0.45, 0.7);
  },
  lift() {},
  drop() {},
  remove() {
    const t = now();
    if (t >= 0) tone(t, 'sine', 420, 0.07, 0.12, 260);
  },
  nope() {
    const t = now();
    if (t >= 0) tone(t, 'square', 140, 0.045, 0.12);
  },
  done() {
    const t = now();
    if (t < 0) return;
    [0, 4, 7, 12].forEach((s, i) => tone(t + i * 0.07, 'triangle', 392 * 2 ** (s / 12), 0.09, 0.3));
  },
};
