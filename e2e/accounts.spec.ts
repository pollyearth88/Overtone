import { expect, test } from '@playwright/test';

import { createAccount, signInAs, uniqueName } from './support/accounts';

test('someone new picks a username and lands back where they were going', async ({
  page,
  context,
  baseURL,
}) => {
  await signInAs(context, await createAccount(null), baseURL!);
  await page.goto('/practice');
  await expect(page).toHaveURL(/\/auth\/username\?next=%2Fpractice$/, { timeout: 30_000 });
  const name = uniqueName('new');
  const box = page.getByLabel('Choose a username');

  await box.fill('b1tch_please');
  await expect(page.getByText(/isn’t available/)).toBeVisible();

  await box.fill(name);
  await expect(page.getByText(`@${name} is available`)).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/practice$/);
});

test('the brand fonts are the ones on screen', async ({ page }) => {
  await page.goto('/practice');
  const family = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((node) => getComputedStyle(node).fontFamily);
  expect(await family('body')).toMatch(/^"?Space Grotesk/);
  expect(await family('.font-mono')).toMatch(/^"?JetBrains Mono/);
});
