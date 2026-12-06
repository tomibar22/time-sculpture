import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { DEFAULT_SEQ, expectSeq, ready, score, showPad, tap } from './helpers';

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
