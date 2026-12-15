import { expect, test } from '@playwright/test';
import {
  at,
  clearAll,
  DEFAULT_SEQ,
  drag,
  expectSeq,
  P,
  score,
  showPad,
  tap,
  ready,
} from './helpers';

// Default: (2) 3 3 2 │ 3 (1) 3 2 4 — lines at pulses 2, 5, 8; open space 10–19.

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await expectSeq(page, DEFAULT_SEQ);
});

test('hold Shift and type two digits for a long group', async ({ page }) => {
  await clearAll(page);
  const s = await score(page);
  await tap(page, at(s, P(0.2)));
  await page.keyboard.down('Shift');
  await page.keyboard.press('Digit1');
  await page.keyboard.press('Digit2');
  await page.keyboard.up('Shift');
  await expectSeq(page, '12 │ ·');
  await page.keyboard.down('Shift');
  await page.keyboard.press('Digit3');
  await page.keyboard.up('Shift');
  await page.keyboard.press('2');
  await expectSeq(page, '12 3 2 │ ·');
});

test('the number pad writes two digits with 10+', async ({ page }) => {
  await clearAll(page);
  await showPad(page);
  const s = await score(page);
  await tap(page, at(s, P(0.2)));
  await page.getByTestId('key-tens').click();
  await expect(page.getByTestId('key-1')).toHaveText('1_');
  await page.getByTestId('key-1').click();
  await expect(page.getByTestId('key-2')).toHaveText('12');
  await page.getByTestId('key-2').click();
  await expectSeq(page, '12 │ ·');
  await expect(page.getByTestId('key-2')).toHaveText('2'); // back to 1–9
  await page.getByTestId('key-tens').click();
  await page.getByTestId('key-1').click();
  await page.getByTestId('key-tens').click(); // now "10"
  await expectSeq(page, '12 10 │ ·');
});

test('chords: written over tiles, one after another', async ({ page }) => {
  const s = await score(page);
  await tap(page, at(s, P(5)));
  await page.keyboard.press('c');
  const field = page.getByRole('textbox', { name: 'Chord' });
  await expect(field).toBeVisible();
  await field.fill('C-7(b6)');
  await page.getByRole('button', { name: 'Next ›' }).click();
  await expect(field).toHaveValue('');
  await field.fill('F7');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(field).toBeHidden();
  // part of the piece: undo takes the last one back
  await page.keyboard.press('z');
  await page.keyboard.press('c');
  await expect(field).toHaveValue('');
  await page.getByRole('button', { name: '‹ Previous' }).click();
  await expect(field).toHaveValue('C-7(b6)');
  await page.keyboard.press('Escape');
});

test('copy and paste bring the chords along', async ({ page }) => {
  const s = await score(page);
  await tap(page, at(s, P(5)));
  await page.keyboard.press('c');
  const field = page.getByRole('textbox', { name: 'Chord' });
  await field.fill('C-7(b6)');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(field).toBeHidden();
  await page.keyboard.press('ControlOrMeta+c'); // the tile the chord went on is selected
  await tap(page, at(s, P(10)));
  await page.keyboard.press('ControlOrMeta+v');
  await expectSeq(page, '(2) 3 3 2 3 │ 3 (1) 3 2 4');
  await page.keyboard.press('c');
  await expect(field).toHaveValue('C-7(b6)');
  await page.keyboard.press('Escape');
  await expect(field).toBeHidden();
  await page.keyboard.press('Escape'); // the tile the dialog showed lets go: a caret after it
  // and as text, from anywhere: a size, then its chord in brackets
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData('text/plain', '2[F7 alt]');
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
  });
  await expectSeq(page, '(2) 3 3 2 3 2 │ 3 (1) 3 2 4');
  await page.keyboard.press('c');
  await expect(field).toHaveValue('F7 alt');
  await page.keyboard.press('Escape');
});

test('tap a line to place a caret, then type sizes', async ({ page }) => {
  const s = await score(page);
  await tap(page, at(s, P(5)));
  await expect(page.getByTestId('caretname')).toContainText('bar 1, beat 2 +1/4');
  await page.keyboard.press('1');
  await expectSeq(page, '(2) 3 1 3 2 │ 3 (1) 3 2 4');
  await page.keyboard.press('Shift+2');
  await expectSeq(page, '(2) 3 1 2 3 2 │ 3 (1) 3 2 4');
});

test('quick digits are separate groups', async ({ page }) => {
  await clearAll(page);
  const s = await score(page);
  await tap(page, at(s, P(0.2)));
  await page.keyboard.press('1');
  await page.keyboard.press('2');
  await expectSeq(page, '1 2 │ ·');
  await page.keyboard.press('z');
  await expectSeq(page, '1 │ ·');
});

test('typing over a selection replaces it', async ({ page }) => {
  const s = await score(page);
  await tap(page, at(s, P(3.5)));
  await page.keyboard.press('5');
  await expectSeq(page, '(2) 5 3 2 │ 3 (1) 3 2 4');
});

test('Backspace and Delete remove beside the caret', async ({ page }) => {
  const s = await score(page);
  await tap(page, at(s, P(5)));
  await page.keyboard.press('Backspace');
  // nothing moves: the 3's time is empty now
  await expectSeq(page, '(5) 3 2 │ 3 (1) 3 2 4');
  await page.keyboard.press('Delete');
  await expectSeq(page, '(8) 2 │ 3 (1) 3 2 4');
});

test('copy a group and paste it at the start of the ending', async ({ page }) => {
  const s = await score(page);
  await tap(page, at(s, P(3.5)));
  await page.keyboard.press('ControlOrMeta+c');
  await tap(page, at(s, P(18.8)));
  await page.keyboard.press('ControlOrMeta+v');
  await expectSeq(page, '(2) 3 3 2 │ 3 3 (1) 3 2 4');
});

test('cut and paste moves a phrase', async ({ page }) => {
  const s = await score(page);
  await tap(page, at(s, P(3.5)));
  await page.keyboard.press('Shift+ArrowRight');
  await expect(page.getByTestId('selname')).toContainText('2 selected');
  await page.keyboard.press('ControlOrMeta+x');
  await expectSeq(page, '(8) 2 │ 3 (1) 3 2 4');
  await page.keyboard.press('End');
  await page.keyboard.press('ControlOrMeta+v');
  await expectSeq(page, '(8) 2 │ 3 (1) 3 2 4 3 3');
});

test('Shift+arrows select pulses like text; typing fills the selection', async ({ page }) => {
  const s = await score(page);
  await tap(page, at(s, P(2)));
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await expect(page.getByTestId('caretname')).toContainText('3 pulses');
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(page.getByTestId('caretname')).toContainText('2 pulses');
  // the 2 pulses cut the first 3: typing 1 writes a 1 and silences the rest of the selection
  await page.keyboard.press('1');
  await expectSeq(page, '(2) 1 (2) 3 2 │ 3 (1) 3 2 4');
});

test('the caret moves pulse by pulse, also inside tiles', async ({ page }) => {
  const s = await score(page);
  await tap(page, at(s, P(2)));
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('caretname')).toContainText('bar 1, beat 1 +3/4');
  // typing inside a tile splits it: head, the new group, then silence for the old tail
  await page.keyboard.press('1');
  await expectSeq(page, '(2) 1 1 (2) 3 2 │ 3 (1) 3 2 4');
});

test('Backspace on a range silences it', async ({ page }) => {
  const s = await score(page);
  await tap(page, at(s, P(2)));
  for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Backspace');
  await expectSeq(page, '(8) 2 │ 3 (1) 3 2 4');
});

test('resize and reverse a selection', async ({ page }) => {
  const s = await score(page);
  await tap(page, at(s, P(20.5)));
  await tap(page, at(s, P(27)), ['Shift']);
  await page.keyboard.press('Shift+R');
  await expectSeq(page, '(2) 3 3 2 │ 2 3 (1) 3 4');
  await page.keyboard.press('Escape');
  await tap(page, at(s, P(3.5)));
  await page.keyboard.press('+');
  await expectSeq(page, '(2) 4 3 2 │ 2 3 (1) 3 4');
});

test('touch: the number pad and the Paste button work at the caret', async ({ page }) => {
  const s = await score(page);
  await tap(page, at(s, P(8)));
  await showPad(page);
  await page.getByTestId('key-4').click();
  await expectSeq(page, '(2) 3 3 4 2 │ 3 (1) 3 2 4');
  const s2 = await score(page); // the tray click scrolled the page
  await tap(page, at(s2, P(3.5)));
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await page.getByRole('button', { name: 'Done, clear the selection' }).click();
  await page.getByRole('button', { name: 'Paste 3' }).click();
  await expectSeq(page, '(2) 3 3 3 4 2 │ 3 (1) 3 2 4');
});

test('paste a phrase typed as text', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await clearAll(page);
  const s = await score(page);
  await tap(page, at(s, P(0.2)));
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData('text/plain', '3 (2) 4');
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
  });
  await expectSeq(page, '3 (2) 4 │ ·');
});

test('drag in the open space, or ⌥-drag over tiles, selects a range', async ({ page }) => {
  const s = await score(page);
  await drag(page, at(s, P(11)), at(s, P(14)));
  await page.keyboard.press('3');
  await expectSeq(page, '(2) 3 3 2 (1) 3 │ 3 (1) 3 2 4'); // written over pulses 11–14
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.down('Alt');
  await drag(page, at(s, P(2)), at(s, P(8)));
  await page.keyboard.up('Alt');
  await page.keyboard.press('Backspace');
  await expectSeq(page, '(8) 2 │ 3 (1) 3 2 4');
});

test('drag along the beat numbers selects a range, even over tiles', async ({ page }) => {
  const s = await score(page);
  await drag(page, at(s, P(2), -40), at(s, P(8), -40));
  await page.keyboard.press('Backspace');
  await expectSeq(page, '(8) 2 │ 3 (1) 3 2 4');
});

test('long-press a tile, then drag, selects a range', async ({ page }) => {
  const s = await score(page);
  const a = at(s, P(3.4)); // inside the first 3 (pulses 2–5)
  const b = at(s, P(8));
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.waitForTimeout(600);
  for (let i = 1; i <= 8; i++) await page.mouse.move(a.x + ((b.x - a.x) * i) / 8, a.y);
  await page.mouse.up();
  await page.keyboard.press('Backspace');
  await expectSeq(page, '(2) 1 (5) 2 │ 3 (1) 3 2 4'); // from pulse 3, where the press began
});

test('keys: write on without selecting; rows, bars, tempo and the panels by key', async ({
  page,
}) => {
  await page.getByTestId('score').focus();
  const seq = page.getByTestId('sequence');
  // 3, a pulse longer, the same again: the keys work on the group just written
  await page.keyboard.press('3');
  await page.keyboard.press('+');
  await page.keyboard.press('d');
  await expect(seq).toContainText('3 3 2 4 4');
  // and writing goes straight on after it
  await page.keyboard.press('1');
  await expect(seq).toContainText('3 3 2 4 4 1');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('s');
  await expect(seq).toContainText('3 3 2 4 2 2');
  await page.keyboard.press('z');
  await page.keyboard.press('-');
  await expect(seq).toContainText('3 3 2 4 3');
  // a range: M merges the groups that begin in it
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('m');
  await expect(seq).toContainText('(2) 6 2');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  // ↑ ↓ rows, ⌘← ⌘→ bar lines
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByTestId('caretname')).toContainText('bar 2, beat 1 +1/4');
  await page.keyboard.press('ArrowUp');
  await expect(page.getByTestId('caretname')).toContainText('bar 1, beat 1 +1/4');
  await page.keyboard.press('ControlOrMeta+ArrowRight');
  await expect(page.getByTestId('caretname')).toContainText('bar 2, beat 1');
  await page.keyboard.press('ControlOrMeta+ArrowLeft');
  await expect(page.getByTestId('caretname')).toContainText('bar 1, beat 1');
  await page.keyboard.press('Shift+ArrowDown');
  await expect(page.getByTestId('caretname')).toContainText('16 pulses');
  await page.keyboard.press('Escape');
  // the tempo
  await page.keyboard.press('Alt+ArrowUp');
  await page.keyboard.press('Alt+Shift+ArrowUp');
  await expect(page.locator('.tempo-num')).toContainText('78');
  // the panels
  await page.keyboard.press('l');
  await expect(page.locator('.land')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+KeyF');
  await expect(page.locator('.fill-browse')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('k');
  await expect(page.getByRole('dialog', { name: 'Practice' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Practice' })).toHaveCount(0);
  // ? opens the help at the keys
  await page.keyboard.press('?');
  await expect(page.locator('#help-keys')).toHaveAttribute('open', '');
});
