import { expect, test } from '@playwright/test';
import { clearAll, DEFAULT_SEQ, expectSeq, ready } from './helpers';

/** Study 10, Shapes on 7: countdowns, spaced statements, a yati said thicker (engine/series.ts). */
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await expectSeq(page, DEFAULT_SEQ);
  await clearAll(page);
  await page.getByRole('button', { name: 'Land…' }).first().click();
});

const way = (page: import('@playwright/test').Page, text: string) =>
  page
    .getByRole('list', { name: 'Ways it lands' })
    .locator('.fill-main', { hasText: text })
    .first();

test('land: 3 1 4 1 5 said twice over lands twice as far', async ({ page }) => {
  for (const n of [3, 1, 4, 1, 5]) await page.getByTestId(`land-${n}`).click();
  const w = way(page, 'Twice over');
  await w.click();
  await w.click();
  await expect(page.getByTestId('sequence')).toContainText('3 3 2 4 4 2 5 5');
});

test('land: a countdown back to back, and one spaced a bar apart', async ({ page }) => {
  for (const n of [4, 4, 1]) await page.getByTestId(`land-${n}`).click();
  const list = page.getByRole('list', { name: 'Ways it lands' });
  await expect(list).toContainText('Countdown 4 → 1');
  const back = way(page, 'Countdown 4 → 1');
  await back.click();
  await back.click();
  await expect(page.getByTestId('sequence')).toContainText('4 4 1 1 3 3 1 1 2 2 1 1 1 1 1');
  // (the first is the one with a landing stroke between, the 1 of each made a stroke)
  // spaced: the pattern itself, one in each bar, each ending on the bar line
  await page.getByRole('button', { name: /Clear/ }).first().click();
  for (const n of [3, 2]) await page.getByTestId(`land-${n}`).click();
  const spaced = way(page, '×2 · one every bar');
  await spaced.click();
  await spaced.click();
  await expect(page.getByTestId('sequence')).toContainText('3 2 (11) 3 2');
});
