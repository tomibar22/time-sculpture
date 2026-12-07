import { expect, test } from '@playwright/test';
import { DEFAULT_SEQ, expectSeq, fillFold, ready } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await expectSeq(page, DEFAULT_SEQ);
});

test('keep a fill, breed from it, and fill from the next generation', async ({ page }) => {
  await page.getByRole('button', { name: 'Fill it…' }).click();
  await fillFold(page, 'Sizes');
  await page.getByTestId('fill-1').click();
  const list = page.getByRole('list', { name: 'Ways to fill' });
  await list
    .getByRole('button', { name: /^Keep / })
    .first()
    .click();
  await fillFold(page, 'Shape');
  await expect(page.getByRole('button', { name: /Kept/ })).toBeVisible();
  await page.getByRole('button', { name: /Breed/ }).click();
  // on a phone the Shape fold closes by itself once the shape changes (an effect after the
  // click), so on a slow machine it may still look open for a moment: look again until it is shut
  const generation = page.getByRole('button', { name: /Generation 1/ });
  // (the fold can shut again after it was looked at, so the check of the chip goes inside too)
  await expect(async () => {
    await fillFold(page, 'Shape');
    await expect(generation).toBeVisible({ timeout: 1000 });
    await expect(generation).toHaveAttribute('aria-pressed', 'true', { timeout: 1000 });
  }).toPass();
  await list.locator('.fill-main').first().click();
  await page.getByRole('button', { name: 'Use', exact: true }).click();
  await expect(page.getByTestId('status')).toContainText('Complete · lands on 1');
});

test('the map: arrow keys walk between fills, Enter uses one', async ({ page }) => {
  await page.getByRole('button', { name: 'Fill it…' }).click();
  await page.getByRole('button', { name: 'Map', exact: true }).click();
  const map = page.getByRole('application', { name: /Map of/ });
  await map.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('group', { name: 'Trying' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('status')).toContainText('Complete · lands on 1');
});

test('vary with a locked group: it keeps its place', async ({ page }) => {
  await page.keyboard.press('Shift+KeyA');
  await page.keyboard.press('Shift+KeyV');
  const lock = page.getByRole('group', { name: 'Lock groups' });
  // lock the first written group (after the opening silence)
  await lock.getByRole('button').nth(1).click();
  await expect(lock.getByRole('button').nth(1)).toHaveAttribute('aria-pressed', 'true');
  const list = page.getByRole('list', { name: 'Variations' });
  await list.locator('.fill-main').nth(1).click();
  await page.getByRole('button', { name: 'Use', exact: true }).click();
  await expect(page.getByTestId('sequence')).toContainText('(2) 3');
  // a new branch, and back to the start through the trail
  await page.getByRole('button', { name: 'From here' }).click();
  const trail = page.getByRole('group', { name: 'Where you have been' });
  await trail.getByRole('button').first().click();
  await expect(page.getByTestId('sequence')).toContainText('(2) 3 3 2');
});

test('deleting everything leaves open space, ready to fill again', async ({ page }) => {
  await page.keyboard.press('Shift+KeyA');
  await page.keyboard.press('Delete');
  await expect(page.getByTestId('status')).not.toContainText('Complete');
  await page.getByRole('button', { name: 'Fill it…' }).click();
  await expect(page.getByRole('list', { name: 'Ways to fill' })).toBeVisible();
});
