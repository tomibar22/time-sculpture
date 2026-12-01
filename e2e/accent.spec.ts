import { expect, test } from '@playwright/test';
import { DEFAULT_SEQ, at, expectSeq, P, ready, score, tap } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await expectSeq(page, DEFAULT_SEQ);
});

test('a tile is accented ("boom") by the button or E, and back; undo works', async ({ page }) => {
  const s = await score(page);
  await tap(page, at(s, P(3.5)));
  const bar = page.getByRole('toolbar', { name: 'Selected groups' });
  const accent = bar.getByRole('button', { name: 'Accent' });
  await expect(accent).toHaveAttribute('aria-pressed', 'false');
  await accent.click();
  await expect(accent).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('KeyE');
  await expect(accent).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('ControlOrMeta+KeyZ');
  await expect(accent).toHaveAttribute('aria-pressed', 'true');
  await expectSeq(page, DEFAULT_SEQ); // nothing else changed
});
