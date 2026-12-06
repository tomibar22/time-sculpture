/**
 * Bravura (SMuFL, Steinberg; SIL Open Font License, see assets/bravura-LICENSE.txt), the font
 * Dorico engraves with, cut down to the glyphs the melody's staff uses (≈ 7 KB). It is loaded
 * the first time a staff is drawn; until then the staff is drawn without glyphs and redrawn when
 * it arrives.
 */
import url from '../assets/bravura-subset.woff2';

export const MUSIC_FONT = 'TS Bravura';

/** SMuFL code points used by the melody's staff. */
export const G = {
  gClef: '',
  fClef: '',
  headWhole: '',
  headHalf: '',
  headBlack: '',
  dot: '',
  flagUp: '',
  flagDown: '',
  flag16Up: '',
  flag16Down: '',
  flag32Up: '',
  flag32Down: '',
  flat: '',
  natural: '',
  sharp: '',
  doubleSharp: '',
  doubleFlat: '',
  accent: '',
  restWhole: '',
  restHalf: '',
  restQuarter: '',
  restEighth: '',
  rest16: '',
  rest32: '',
} as const;

/** The sign for an alter (−2 … 2). */
export const accidentalGlyph = (alter: number): string =>
  alter === 2
    ? G.doubleSharp
    : alter === 1
      ? G.sharp
      : alter === -1
        ? G.flat
        : alter === -2
          ? G.doubleFlat
          : G.natural;

let state: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
let pending: Promise<boolean> | null = null;
const waiting = new Set<() => void>();

/** Load the font (once). Resolves true when it can be drawn with. */
export function loadMusicFont(): Promise<boolean> {
  if (state === 'ready') return Promise.resolve(true);
  if (pending) return pending;
  if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) {
    state = 'failed';
    return Promise.resolve(false);
  }
  state = 'loading';
  pending = new FontFace(MUSIC_FONT, `url(${url})`)
    .load()
    .then((face) => {
      document.fonts.add(face);
      state = 'ready';
      for (const f of waiting) f();
      waiting.clear();
      return true;
    })
    .catch(() => {
      state = 'failed';
      return false;
    });
  return pending;
}

/** Is the font there? If not, start loading it and call `onReady` when it is. */
export function musicFontReady(onReady?: () => void): boolean {
  if (state === 'ready') return true;
  if (onReady) waiting.add(onReady);
  void loadMusicFont();
  return false;
}
