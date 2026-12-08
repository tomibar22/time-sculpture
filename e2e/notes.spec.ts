import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { DEFAULT_SEQ, M, P, at, expectSeq, ready, score, tap } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await expectSeq(page, DEFAULT_SEQ);
});

/** Mirrors geometry: a row's staff is its top (top pad 4), above the numbers and the tiles. */
const STAFF_TOP = 4;
const HIGH = 34;

const strip = (page: Page) => page.locator('.stroke-strip button');
/** The strokes in the dialog's strip, as "2 1L". */
const said = (page: Page) =>
  strip(page).evaluateAll((bs) =>
    bs
      .map((b) => `${b.querySelector('b')!.textContent}${b.classList.contains('low') ? 'L' : ''}`)
      .join(' '),
  );
const height = async (page: Page) => (await page.getByTestId('score').boundingBox())!.height;

test('notes under a tile: shown by N, played as 2 1, drums flipped, undone', async ({ page }) => {
  let s = await score(page);
  const before = await height(page);
  await tap(page, at(s, P(3.5)));
  const bar = page.getByRole('toolbar', { name: 'Selected groups' });
  const notes = bar.getByRole('button', { name: 'Notes', exact: true });
  await expect(notes).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('KeyN');
  await expect(notes).toHaveAttribute('aria-pressed', 'true');
  // the row with notes gets its staff (only that row is taller)
  await expect.poll(() => height(page)).toBe(before + 62);

  // ⇧N: how it is played
  await page.keyboard.press('Shift+KeyN');
  const dialog = page.getByRole('dialog', { name: 'How it is played' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '2 1', exact: true }).click();
  await expect(strip(page)).toHaveCount(2);
  await strip(page).nth(1).click();
  await expect(strip(page).nth(1)).toContainText('Low');
  await expect.poll(() => said(page)).toBe('2 1L');
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expectSeq(page, DEFAULT_SEQ); // still one tile of 3

  // a tap on the first note sends it to the low drum
  s = await score(page);
  const bw = (s.w - 2 * M) / s.beats;
  await tap(page, { x: s.x + M + P(2) * bw, y: s.y + STAFF_TOP + HIGH });
  await page.keyboard.press('Shift+KeyN');
  await expect.poll(() => said(page)).toBe('2L 1L');
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();

  // undo the flip, then the 2 1
  await page.keyboard.press('ControlOrMeta+KeyZ');
  await page.keyboard.press('ControlOrMeta+KeyZ');
  await page.keyboard.press('Shift+KeyN');
  await expect.poll(() => said(page)).toBe('2 1');
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  await expectSeq(page, DEFAULT_SEQ);
});

test('played as: built on the pad of sizes, a stroke at a time', async ({ page }) => {
  const s = await score(page);
  await tap(page, at(s, P(3.5))); // the 3
  await page.keyboard.press('Shift+KeyN');
  const dialog = page.getByRole('dialog', { name: 'How it is played' });
  const key = (n: number) => dialog.getByRole('button', { name: new RegExp(`^Stroke of ${n}\\b`) });
  await key(1).click();
  await expect(dialog.locator('.stroke-room')).toContainText('2');
  await key(3).click(); // too long: refused, nothing changes
  await expect(dialog.getByText('Only 2 left')).toBeVisible();
  await dialog.getByRole('button', { name: 'Low', exact: true }).click();
  await key(1).click();
  await expect(dialog.locator('.stroke-room')).toContainText('1');
  // keys work too: L back to the high drum, then 1 completes it
  await page.keyboard.press('KeyL');
  await page.keyboard.press('Digit1');
  await expect(dialog.locator('.stroke-room')).toHaveCount(0);
  await expect.poll(() => said(page)).toBe('1 1L 1');
  // ⌫ steps back from the tile as played; the next size builds on
  await dialog.getByRole('button', { name: 'One stroke back' }).click();
  await key(1).click();
  await expect.poll(() => said(page)).toBe('1 1L 1');
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  await expectSeq(page, DEFAULT_SEQ); // still one tile of 3
});

test('played as: half a pulse (two sixteenths), and standard values by choice', async ({
  page,
}) => {
  const s = await score(page);
  await tap(page, at(s, P(3.5))); // the 3
  await page.keyboard.press('Shift+KeyN');
  const dialog = page.getByRole('dialog', { name: 'How it is played' });
  await dialog.getByRole('button', { name: /^Stroke of half a pulse/ }).click();
  await expect(dialog.locator('.stroke-room')).toContainText('2½');
  await page.keyboard.press('Period');
  await page.keyboard.press('Digit2');
  await expect.poll(() => said(page)).toBe('½ ½ 2');
  // a pulse is an eighth until standard values are chosen (no melody here)
  const plain = dialog.getByRole('button', { name: 'A pulse is an eighth' });
  const std = dialog.getByRole('button', { name: 'Standard', exact: true });
  await expect(plain).toHaveAttribute('aria-pressed', 'true');
  await std.click();
  await expect(std).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  await expectSeq(page, DEFAULT_SEQ); // still one tile of 3
});

test('played as: beside Notes, the drum starts high on each tile, every tile alike', async ({
  page,
}) => {
  const s = await score(page);
  await tap(page, at(s, P(3.5))); // the first 3 (four 3s in the piece)
  const bar = page.getByRole('toolbar', { name: 'Selected groups' });
  const played = bar.getByRole('button', { name: 'Played as…' });
  await bar.getByRole('button', { name: 'Notes', exact: true }).click();
  // beside Notes (and not twice, when More is open too)
  await expect(played).toHaveCount(1);
  await played.click();
  const dialog = page.getByRole('dialog', { name: 'How it is played' });
  const key = (n: number) => dialog.getByRole('button', { name: new RegExp(`^Stroke of ${n}\\b`) });
  await dialog.getByRole('button', { name: 'Low', exact: true }).click();
  await key(2).click();
  await dialog.getByRole('button', { name: 'High', exact: true }).click();
  await key(1).click();
  await expect.poll(() => said(page)).toBe('2L 1');
  await dialog.getByRole('button', { name: 'Every 3 like this (3 more)' }).click();
  await expect(dialog.getByRole('button', { name: /^Every 3 like this/ })).toHaveCount(0);
  // the next 3 is played so already; the switch is back on High
  await dialog.getByRole('button', { name: 'Next ›' }).click();
  await expect.poll(() => said(page)).toBe('2L 1');
  await expect(dialog.getByRole('button', { name: 'High', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  await expectSeq(page, DEFAULT_SEQ);
  // one step takes the other three back (the second 3, still selected, is one stroke again)
  await page.keyboard.press('ControlOrMeta+KeyZ');
  await page.keyboard.press('Shift+KeyN');
  await expect.poll(() => said(page)).toBe('3');
});

test('the ♪ button shows the notes everywhere when none is set, and hides them', async ({
  page,
}) => {
  const before = await height(page);
  const view = page.getByTestId('notes-view');
  await expect(view).toHaveAttribute('aria-pressed', 'true'); // on: where set (none yet)
  await view.click();
  await expect(view).toHaveAttribute('aria-pressed', 'false');
  await view.click();
  await expect(view).toHaveAttribute('aria-pressed', 'true');
  // nothing set anywhere: every row gets its staff
  await expect.poll(() => height(page)).toBeGreaterThan(before + 62);
  await view.click();
  await expect.poll(() => height(page)).toBe(before);
});
