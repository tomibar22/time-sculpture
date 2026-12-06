import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { DEFAULT_SEQ, M, P, at, expectSeq, ready, score, tap } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await expectSeq(page, DEFAULT_SEQ);
});

/** Mirrors geometry: a row's staff starts under its band (top pad 4 + BAND_END 103). */
const STAFF_TOP = 4 + 103;
const HIGH = 34;

const strip = (page: Page) => page.locator('.stroke-strip button');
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
  await expect(dialog.getByRole('textbox')).toHaveValue('2 1L');
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expectSeq(page, DEFAULT_SEQ); // still one tile of 3

  // a tap on the first note sends it to the low drum
  s = await score(page);
  const bw = (s.w - 2 * M) / s.beats;
  await tap(page, { x: s.x + M + P(2) * bw, y: s.y + STAFF_TOP + HIGH });
  await page.keyboard.press('Shift+KeyN');
  await expect(dialog.getByRole('textbox')).toHaveValue('2L 1L');
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();

  // undo the flip, then the 2 1
  await page.keyboard.press('ControlOrMeta+KeyZ');
  await page.keyboard.press('ControlOrMeta+KeyZ');
  await page.keyboard.press('Shift+KeyN');
  await expect(dialog.getByRole('textbox')).toHaveValue('2 1');
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  await expectSeq(page, DEFAULT_SEQ);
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
