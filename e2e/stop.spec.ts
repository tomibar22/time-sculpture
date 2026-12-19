import { expect, test } from '@playwright/test';
import { at, DEFAULT_SEQ, expectSeq, P, ready, score, tap } from './helpers';

// Stopping never lets go of what is selected (user request): by Play / Stop, by Loop, or by a
// tap on the count-in (which is off the score, but is not a click away from the selection).
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('time-sculpture/prefs', JSON.stringify({ countIn: 1 })),
  );
  await page.goto('/');
  await ready(page);
  await expectSeq(page, DEFAULT_SEQ);
});

test('stopping during the count-in keeps the selection', async ({ page }) => {
  const s = await score(page);
  await tap(page, at(s, P(3)));
  const name = page.getByTestId('selname');
  const before = await name.textContent();
  await page.locator('.bigplay').click();
  const veil = page.getByTestId('count-overlay');
  await expect(veil).toBeVisible();
  await veil.click();
  await expect(veil).toHaveCount(0);
  await expect(name).toHaveText(before!);
});

test('stopping a looped range keeps the range', async ({ page }) => {
  const s = await score(page);
  await tap(page, at(s, P(2)));
  await page.keyboard.press('Escape');
  await tap(page, at(s, P(0.5)));
  for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowRight');
  const bar = page.locator('.selbar').first();
  await expect(bar).toContainText('6 pulses');
  await page.locator('.bigplay').click();
  await expect(page.locator('.bigplay')).toHaveAttribute('aria-label', 'Stop');
  await page.locator('.bigplay').click();
  await expect(page.locator('.bigplay')).toHaveAttribute('aria-label', 'Play');
  await expect(bar).toContainText('6 pulses');
});
