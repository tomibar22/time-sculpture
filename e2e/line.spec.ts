import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { DEFAULT_SEQ, expectSeq, fingers, M, openSetup, ready, settle } from './helpers';

/*
 * The one-line view: the whole piece on one line that scrolls sideways (⌥L, or "The score: One
 * line" in the settings), with its own zoom (bars across the screen) and a map under it.
 */
const level = (page: Page) => page.getByTestId('zoom-level');
const scroller = (page: Page) => page.locator('.score-scroll');
const scrollLeft = (page: Page) => scroller(page).evaluate((n) => n.scrollLeft);
const TILE_MID = 4 + 20 + 4 + 26;

/** The line on: by its key on a keyboard, else by the settings (phones fold them). */
async function lineOn(page: Page, hasTouch: boolean) {
  if (hasTouch) {
    await openSetup(page);
    await page.getByRole('button', { name: 'One line', exact: true }).last().click();
  } else await page.keyboard.press('Alt+KeyL');
  await expect(page.locator('.score-wrap.line')).toBeVisible();
  await settle(page, true);
}

/** Client point at time t (beats) on the line, with `across` beats on the screen's width. */
async function lineAt(page: Page, t: number, across: number) {
  const sc = (await scroller(page).boundingBox())!;
  const cv = (await page.getByTestId('score').boundingBox())!;
  const bw = (sc.width - 2 * M) / across;
  return { x: cv.x + M + t * bw, y: cv.y + TILE_MID };
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await expectSeq(page, DEFAULT_SEQ);
});

// a recording is kept when a test here fails (CI uploads test-results/)
test.use({ trace: 'retain-on-failure' });

test('one line: its own zoom, scrolls sideways, and back to rows without touching the music', async ({
  page,
  hasTouch,
}) => {
  await lineOn(page, hasTouch);
  // the default piece (2 bars) fits across the screen at 2 bars
  if (!hasTouch || (page.viewportSize()?.width ?? 0) > 560)
    await expect(page.getByTestId('line-view')).toHaveAttribute('aria-pressed', 'true');
  await expect(level(page)).toHaveText('2 bars across');
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(level(page)).toHaveText('1 bar across');
  // now the line is twice as wide as the screen
  await expect
    .poll(() => scroller(page).evaluate((n) => n.scrollWidth / n.clientWidth))
    .toBeGreaterThan(1.8);
  // the line, not rows: one row of numbers (the score is short)
  const h = (await page.getByTestId('score').boundingBox())!.height;
  expect(h).toBeLessThan(160);
  await expectSeq(page, DEFAULT_SEQ);
  // back to rows: the rows keep their own zoom
  if (hasTouch) await page.getByRole('button', { name: 'Rows', exact: true }).click();
  else await page.keyboard.press('Alt+KeyL');
  await expect(page.locator('.score-wrap.line')).toHaveCount(0);
  await expect(level(page)).toHaveText('1 bar per row');
  await expectSeq(page, DEFAULT_SEQ);
  // the choice is kept on the device
  await page.reload();
  await ready(page);
  await expect(page.locator('.score-wrap.line')).toHaveCount(0);
});

test('one line: the caret is kept in view, the map takes you anywhere', async ({
  page,
  hasTouch,
}) => {
  await lineOn(page, hasTouch);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(level(page)).toHaveText('2 beats across');
  expect(await scrollLeft(page)).toBe(0);
  // the caret to the very end: the line scrolls there
  if (hasTouch) await page.getByRole('button', { name: 'Caret to the end' }).first().click();
  else await page.keyboard.press('End');
  await expect.poll(() => scrollLeft(page)).toBeGreaterThan(200);
  const max = await scroller(page).evaluate((n) => n.scrollWidth - n.clientWidth);
  await expect.poll(() => scrollLeft(page)).toBeGreaterThan(max - 60);
  // the map: a press at its start brings the line back to the top
  await page.getByTestId('line-map').evaluate((n) => n.scrollIntoView({ block: 'center' }));
  const map = (await page.getByTestId('line-map').boundingBox())!;
  await page.mouse.click(map.x + M + 2, map.y + map.height / 2);
  await expect.poll(() => scrollLeft(page)).toBeLessThan(40);
  // dragged along, the window follows
  await page.mouse.move(map.x + M + 10, map.y + 10);
  await page.mouse.down();
  await page.mouse.move(map.x + map.width * 0.6, map.y + 10, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => scrollLeft(page)).toBeGreaterThan(200);
  await expect(page.getByTestId('line-map')).toHaveAttribute('aria-valuetext', /Bar/);
  await expectSeq(page, DEFAULT_SEQ);
});

test('one line: playing, the music moves under the playhead', async ({ page, hasTouch }) => {
  await lineOn(page, hasTouch);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(level(page)).toHaveText('2 beats across');
  const before = await scrollLeft(page);
  await page.locator('.bigplay').first().click();
  // at 72 a beat is 0.83 s: after two seconds the playhead has passed a third of the screen
  await expect.poll(() => scrollLeft(page), { timeout: 6000 }).toBeGreaterThan(before + 100);
  await page.locator('.bigplay').first().click();
  await expectSeq(page, DEFAULT_SEQ);
});

test('one line by touch: a swipe scrolls it, a held finger dragged selects', async ({
  page,
  hasTouch,
}) => {
  test.skip(!hasTouch, 'touch only');
  await lineOn(page, hasTouch);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(level(page)).toHaveText('2 beats across');
  await settle(page, true);
  const f = await fingers(page);
  // a swipe across the tiles: the line scrolls, nothing is selected or moved
  let a = await lineAt(page, 1.5, 2);
  await f.swipe([a, { x: a.x - 160, y: a.y }]);
  await expect.poll(() => scrollLeft(page)).toBeGreaterThan(60);
  await expect(page.getByTestId('caretname')).toHaveCount(0);
  await expectSeq(page, DEFAULT_SEQ);
  // held still on the beat numbers, then dragged: a range is selected and the line stays put
  await scroller(page).evaluate((n) => (n.scrollLeft = 0));
  await settle(page, true);
  a = await lineAt(page, 0.75, 2);
  const b = await lineAt(page, 1.75, 2);
  await f.swipe(
    [
      { x: a.x, y: a.y - 36 },
      { x: b.x, y: b.y - 36 },
    ],
    600,
  );
  await expect(page.getByTestId('caretname')).toContainText('4 pulses');
  // it stays put (a busy browser may pan a few pixels before the finger is past the threshold)
  expect(await scrollLeft(page)).toBeLessThan(12);
  await expectSeq(page, DEFAULT_SEQ);
});

test('one line: the map peeks at the music; following can be switched off', async ({
  page,
  hasTouch,
}) => {
  await lineOn(page, hasTouch);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(level(page)).toHaveText('2 beats across');
  await page.getByTestId('line-map').evaluate((n) => n.scrollIntoView({ block: 'center' }));
  const map = (await page.getByTestId('line-map').boundingBox())!;
  const peek = page.locator('.line-peek');
  if (!hasTouch) {
    // a mouse over the map: the music there and its bar, without going there
    await page.mouse.move(map.x + map.width * 0.75, map.y + map.height / 2);
    await expect(peek).toHaveClass(/on/);
    await expect(peek).toContainText('Bar 2');
    expect(await scrollLeft(page)).toBe(0);
    await page.mouse.move(map.x + map.width / 2, map.y - 120);
    await expect(peek).not.toHaveClass(/on/);
  } else {
    // a finger dragging along the map peeks while it drags, and the peek goes with the finger
    const f = await fingers(page);
    await f.swipe([
      { x: map.x + M + 4, y: map.y + map.height / 2 },
      { x: map.x + map.width * 0.75, y: map.y + map.height / 2 },
    ]);
    await expect(peek).not.toHaveClass(/on/);
    await expect.poll(() => scrollLeft(page)).toBeGreaterThan(100);
    await scroller(page).evaluate((n) => (n.scrollLeft = 0));
  }
  // following off (the button beside the map, or ⌥F): playing leaves the line where it is
  const follow = page.getByTestId('follow');
  await expect(follow).toHaveAttribute('aria-pressed', 'true');
  await follow.click();
  await expect(follow).toHaveAttribute('aria-pressed', 'false');
  await settle(page, true);
  const before = await scrollLeft(page);
  await page.locator('.bigplay').first().click();
  await page.waitForTimeout(2500);
  expect(await scrollLeft(page)).toBe(before);
  await page.locator('.bigplay').first().click();
  // on again (kept on the device)
  if (!hasTouch) await page.keyboard.press('Alt+KeyF');
  else await follow.click();
  await expect(follow).toHaveAttribute('aria-pressed', 'true');
  await expectSeq(page, DEFAULT_SEQ);
});
