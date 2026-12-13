import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { DEFAULT_SEQ, expectSeq, openSetup, ready, showPad } from './helpers';

/*
 * Layers of tiles: a second layer with its own subdivision, written on its own, the first one
 * kept; the focus moves between them; the piece keeps them after a reload.
 */

/** The layers panel: from the score's head, or from the settings on a phone. */
async function openLayers(page: Page) {
  const head = page.getByTestId('layers');
  if (await head.isVisible()) await head.click();
  else {
    await openSetup(page);
    await page.getByTestId('layers-field').click();
  }
  await expect(page.getByRole('dialog', { name: 'Layers of tiles' })).toBeVisible();
}

test('a second layer of tiles with its own subdivision', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await expectSeq(page, DEFAULT_SEQ);
  await openLayers(page);
  await expect(page.getByRole('radio', { name: '1 pulse', exact: true })).toBeVisible();
  await page.getByRole('radio', { name: '3 pulses' }).click();
  await page.getByTestId('add-layer').click();
  // the new layer is in focus, empty, at 3:1 (8 beats × 3 = 24 pulses)
  await expectSeq(page, '· │ ·');
  await showPad(page);
  await page.getByTestId('key-2').click();
  await page.getByTestId('key-3').click();
  await expectSeq(page, '2 3 │ ·');

  // back to the first layer: as it was
  await openLayers(page);
  await page.getByTestId('layer-1').click();
  await expectSeq(page, DEFAULT_SEQ);
  // and to the second again
  await page.getByTestId('layer-2').click();
  await expectSeq(page, '2 3 │ ·');
  await page.keyboard.press('Escape');

  // kept with the piece
  await page.waitForTimeout(700);
  await page.reload();
  await ready(page);
  await expectSeq(page, DEFAULT_SEQ);
  await openLayers(page);
  await expect(page.getByTestId('layer-list').locator('li')).toHaveCount(2);
  await page.getByTestId('layer-2').click();
  await expectSeq(page, '2 3 │ ·');
});
