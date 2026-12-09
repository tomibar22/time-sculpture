import { expect, test } from '@playwright/test';
import { DEFAULT_SEQ, expectSeq, ready } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await expectSeq(page, DEFAULT_SEQ);
});

test('the arrival on the 1 after the end: on, a whole bar, off, undo; kept on reload', async ({
  page,
}) => {
  await page.keyboard.press('End');
  const bar = page.getByRole('toolbar', { name: 'Caret' });
  const arrive = bar.getByRole('button', { name: 'Arrive on 1' });
  await expect(arrive).toHaveAttribute('aria-pressed', 'false');
  await arrive.click();
  await expect(arrive).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('It arrives on the 1 after the end')).toBeVisible();
  // the whole next bar, and back to one beat
  await bar.getByRole('button', { name: 'Show the bar' }).click();
  await expect(bar.getByRole('button', { name: 'Show one beat' })).toBeVisible();
  // J takes it away; undo brings it back; nothing written changed
  await page.keyboard.press('KeyJ');
  await expect(arrive).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('ControlOrMeta+KeyZ');
  await expect(arrive).toHaveAttribute('aria-pressed', 'true');
  await expectSeq(page, DEFAULT_SEQ);
  // saved with the piece
  await page.waitForTimeout(700);
  await page.reload();
  await ready(page);
  await page.keyboard.press('End');
  await expect(
    page.getByRole('toolbar', { name: 'Caret' }).getByRole('button', { name: 'Show one beat' }),
  ).toBeVisible();
});

test('an arrival on the 1 of any bar: J at a bar line, refused inside a bar; undo; kept', async ({
  page,
}) => {
  await page.keyboard.press('Home');
  // 16 pulses on: the 1 of bar 2
  for (let i = 0; i < 16; i++) await page.keyboard.press('ArrowRight');
  const bar = page.getByRole('toolbar', { name: 'Caret' });
  const arrive = bar.getByRole('button', { name: 'Arrive on 1' });
  await expect(arrive).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('KeyJ');
  await expect(arrive).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('It arrives on the 1 of bar 2')).toBeVisible();
  await expectSeq(page, DEFAULT_SEQ); // nothing written changed
  // inside a bar there is no 1 to arrive on
  await page.keyboard.press('ArrowRight');
  await expect(bar.getByRole('button', { name: 'Arrive on 1' })).toHaveCount(0);
  await page.keyboard.press('KeyJ');
  await expect(page.getByText('An arrival goes on a 1')).toBeVisible();
  // saved with the piece
  await page.waitForTimeout(700);
  await page.reload();
  await ready(page);
  await page.keyboard.press('Home');
  for (let i = 0; i < 16; i++) await page.keyboard.press('ArrowRight');
  await expect(
    page.getByRole('toolbar', { name: 'Caret' }).getByRole('button', { name: 'Arrive on 1' }),
  ).toHaveAttribute('aria-pressed', 'true');
  // the button takes it away; undo brings it back
  await page
    .getByRole('toolbar', { name: 'Caret' })
    .getByRole('button', { name: 'Arrive on 1' })
    .click();
  await expect(
    page.getByRole('toolbar', { name: 'Caret' }).getByRole('button', { name: 'Arrive on 1' }),
  ).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('ControlOrMeta+KeyZ');
  await expect(
    page.getByRole('toolbar', { name: 'Caret' }).getByRole('button', { name: 'Arrive on 1' }),
  ).toHaveAttribute('aria-pressed', 'true');
});
