import { expect, test } from '@playwright/test';

test('pick Major, miss a card, see the piano answer, go to the next card', async ({ page }) => {
  await page.goto('/chord-flashcards');

  await page.getByRole('radio', { name: 'Major', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Major', exact: true })).toHaveAttribute(
    'aria-checked',
    'true',
  );

  const name = page.getByTestId('chord-name');
  await expect(name).toHaveText(/ major$/);
  const missed = await name.textContent();

  // Nothing revealed yet.
  await expect(page.getByRole('img', { name: /^Piano from C4/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Missed it' }).click();

  await expect(page.getByText('This one will come back in a few cards.')).toBeVisible();
  await expect(page.getByRole('img', { name: /^Piano from C4/ })).toBeVisible();
  await expect(page.getByTestId('chord-spelling')).toHaveText(/^\S+ – \S+ – \S+$/);
  await expect(page.getByText('root + 4 + 3 half steps')).toBeVisible();
  await expect(page.getByRole('img', { name: /^Piano from C4/ }).locator('text')).toHaveCount(3);

  await expect(page.getByRole('button', { name: 'Missed it' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Hear it' })).toBeVisible();
  // A fresh browser, so this miss is the only grade.
  await expect(page.getByText('0/1 · 0%', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Next card' }).click();

  await expect(page.getByRole('img', { name: /^Piano from C4/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Got it' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show answer' })).toBeVisible();
  await expect(name).not.toHaveText(missed ?? '');

  // Mobile first: nothing scrolls sideways.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
