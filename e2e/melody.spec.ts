import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { DEFAULT_SEQ, P, at, expectSeq, ready, score, showPad, tap } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await expectSeq(page, DEFAULT_SEQ);
});

const melody = (page: Page) => page.getByTestId('melody');
const height = async (page: Page) => (await page.getByTestId('score').boundingBox())!.height;

test('writing a melody by keys: letters, signs, digits, chords, moves, erase', async ({ page }) => {
  await score(page);
  const before = await height(page);
  await page.getByTestId('score').focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('KeyW');
  await expect(page.getByRole('group', { name: 'Pitch pad' })).toBeVisible();
  // the staff comes with it: every row is taller
  await expect.poll(() => height(page)).toBeGreaterThan(before + 100);

  for (const k of ['c', '2', 'e', '2', '=', 'f', '2']) await page.keyboard.press(k);
  await expect(melody(page)).toHaveText('Melody: C5:2 E5:2 F#5:2');
  // ⌥↑ raises the note just written, a step in the key
  await page.keyboard.press('Alt+ArrowUp');
  await expect(melody(page)).toHaveText('Melody: C5:2 E5:2 G5:2');
  // a chord: Q keeps the caret, the next digit adds a pitch
  await page.keyboard.press('q');
  await page.keyboard.press('b');
  await page.keyboard.press('4');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('4');
  await page.keyboard.press('q');
  await expect(melody(page)).toHaveText('Melody: C5:2 E5:2 G5:2 B5+D6:4');
  // a rest, then a flat typed before the letter (Dorico's order)
  await page.keyboard.press(',');
  await page.keyboard.press('2');
  await page.keyboard.press('-');
  await page.keyboard.press('a');
  await page.keyboard.press('1');
  await expect(melody(page)).toHaveText('Melody: C5:2 E5:2 G5:2 B5+D6:4 (2) Ab5:1');
  // ⌫ takes the last note back; undo brings it again
  await page.keyboard.press('Backspace');
  await expect(melody(page)).toHaveText('Melody: C5:2 E5:2 G5:2 B5+D6:4');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(melody(page)).toContainText('Ab5:1');
  // W stops: digits write tiles again
  await page.keyboard.press('KeyW');
  await expect(page.getByRole('group', { name: 'Pitch pad' })).toBeHidden();
});

test('Write notes with a tile selected begins at the tile', async ({ page }) => {
  const s = await score(page);
  await tap(page, at(s, P(3.5))); // the 3 that begins at pulse 2
  await page.keyboard.press('KeyW');
  for (const k of ['c', '2']) await page.keyboard.press(k);
  await expect(melody(page)).toHaveText('Melody: (2) C5:2');
});

test('writing a melody by touch: the pitch pad and the number pad', async ({ page }) => {
  await score(page);
  await showPad(page);
  await page.getByRole('button', { name: 'Caret to the start' }).click();
  await page.getByTestId('melody-view').click(); // off
  await page.getByTestId('melody-view').click(); // on again (everywhere: nothing set yet)
  await page
    .getByTestId('bar-more')
    .click()
    .catch(() => {});
  await page.getByTestId('write-notes').first().click();
  const pad = page.getByRole('group', { name: 'Pitch pad' });
  await expect(pad).toBeVisible();
  await pad.getByTestId('pitch-E').click();
  await page.getByTestId('key-4').click();
  await pad.getByTestId('pitch-down').click();
  await page.getByTestId('key-2').click();
  await expect(melody(page)).toHaveText('Melody: E5:4 D5:2');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(melody(page)).toHaveText('Melody: E5:4');
  await pad.getByTestId('melody-done').click();
  await expect(pad).toBeHidden();
});

test('a tap on the staff picks the pitch by where it falls', async ({ page }) => {
  await score(page);
  await page.getByTestId('score').focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('KeyW');
  await expect(page.getByRole('group', { name: 'Pitch pad' })).toBeVisible();
  // the staff of the first row: under the band (and no drum staff); its middle line is B4
  const s = await score(page);
  await tap(page, { x: s.x + s.w / 2, y: s.y + 4 + 103 + 56 });
  await expect(page.locator('.pitch-now')).toHaveText(/B4/);
  // (the score may have scrolled to keep the caret in view)
  const s2 = await score(page);
  await tap(page, { x: s2.x + s2.w / 2, y: s2.y + 4 + 103 + 56 - 8 });
  await expect(page.locator('.pitch-now')).toHaveText(/D5/);
});

test('long notes, writing on past the end, transposing a selection of tiles', async ({ page }) => {
  await score(page);
  await page.getByTestId('score').focus();
  await page.keyboard.press('End');
  await page.keyboard.press('KeyW');
  await expect(page.getByRole('group', { name: 'Pitch pad' })).toBeVisible();
  // ⇧1 6: a note of sixteen pulses, past the end: the piece grows by a bar
  await page.keyboard.press('g');
  await page.keyboard.down('Shift');
  await page.keyboard.press('Digit1');
  await page.keyboard.press('Digit6');
  await page.keyboard.up('Shift');
  await expect(melody(page)).toHaveText('Melody: (32) G4:16');
  // a note at the top; select every tile, W keeps the selection, ↑ moves the notes under it
  await page.keyboard.press('Home');
  await page.keyboard.press('2');
  await expect(melody(page)).toHaveText('Melody: G4:2 (30) G4:16');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('KeyW');
  await page.keyboard.press('ArrowUp');
  await expect(melody(page)).toHaveText('Melody: A4:2 (30) G4:16');
});

test('transpose, copy and paste notes, ⌘A over the whole piece', async ({ page }) => {
  await score(page);
  await page.getByTestId('score').focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('KeyW');
  for (const k of ['c', '2', 'd', '2', 'e', '2']) await page.keyboard.press(k);
  await expect(melody(page)).toHaveText('Melody: C5:2 D5:2 E5:2');
  // ⌘A while writing notes: the whole piece; T: up a third, in the key
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('t');
  const dialog = page.getByRole('dialog', { name: 'Transpose' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Every note');
  await dialog.getByTestId('transpose-key-2').click();
  await expect(dialog).toBeHidden();
  await expect(melody(page)).toHaveText('Melody: E5:2 F5:2 G5:2');
  // down two semitones, from the pitch pad
  await page
    .getByRole('group', { name: 'Pitch pad' })
    .getByRole('button', { name: 'Transpose…' })
    .click();
  await dialog.getByRole('button', { name: 'Down' }).click();
  await dialog.getByRole('button', { name: 'Semitones' }).click();
  await dialog.getByTestId('transpose-semi-2').click();
  await expect(melody(page)).toHaveText('Melody: D5:2 Eb5:2 F5:2');
  // copy the notes alone (not the tiles) and paste them at the end: a bar is added
  await page.keyboard.press('Home');
  for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('End');
  await page.keyboard.press('ControlOrMeta+v');
  await expect(melody(page)).toHaveText('Melody: D5:2 Eb5:2 F5:2 (26) D5:2 Eb5:2 F5:2');
});

test('a MIDI keyboard writes notes; keys held together make a chord', async ({ page }) => {
  await page.addInitScript(() => {
    const input = { name: 'Test keys', onmidimessage: null as null | ((e: unknown) => void) };
    const w = window as unknown as Record<string, unknown>;
    w.__midi = (a: number, b: number, c: number) =>
      input.onmidimessage?.({ data: new Uint8Array([a, b, c]) });
    (navigator as unknown as Record<string, unknown>).requestMIDIAccess = () =>
      Promise.resolve({ inputs: new Map([['1', input]]), onstatechange: null });
  });
  await page.reload();
  await ready(page);
  await score(page);
  await page.getByTestId('score').focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('KeyW');
  await page.getByTestId('melody-midi').click();
  await expect(page.getByTestId('melody-midi')).toHaveAttribute('aria-pressed', 'true');
  // a digit sets the length; a key writes
  await page.keyboard.press('3');
  const midi = (a: number, b: number, c: number) =>
    page.evaluate(
      ([a, b, c]) => (window as unknown as { __midi: (...n: number[]) => void }).__midi(a!, b!, c!),
      [a, b, c],
    );
  await midi(0x90, 60, 90);
  await midi(0x80, 60, 0);
  await expect(melody(page)).toHaveText('Melody: C4:3');
  await midi(0x90, 62, 90);
  await midi(0x90, 66, 90);
  await midi(0x80, 62, 0);
  await midi(0x80, 66, 0);
  await expect(melody(page)).toHaveText('Melody: C4:3 D4+F#4:3');
});
