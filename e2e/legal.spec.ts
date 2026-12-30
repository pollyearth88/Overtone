import { expect, test, type Page } from '@playwright/test';

const PAGES = [
  { path: '/about', link: 'About', title: 'About Overtone' },
  { path: '/privacy', link: 'Privacy', title: 'Privacy policy' },
  { path: '/terms', link: 'Terms', title: 'Terms' },
] as const;

const heading = (page: Page, name: string) =>
  page.getByRole('heading', { level: 1, name, exact: true });

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test('all three pages open from Settings and lead back to it', async ({ page }) => {
  await page.goto('/settings');
  const footer = page.getByRole('navigation', { name: 'About and legal' });
  for (const { path, link, title } of PAGES) {
    const target = footer.getByRole('link', { name: link, exact: true });
    const box = await target.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(box?.width).toBeGreaterThanOrEqual(44);
    await target.click();
    await expect(page).toHaveURL(path);
    await expect(heading(page, title)).toBeVisible();
    await page.getByRole('main').getByRole('link', { name: 'Settings' }).first().click();
    await expect(page).toHaveURL('/settings');
  }
});

test('the sign-in page links to what you agree to', async ({ page }) => {
  for (const [link, title] of [
    ['Terms', 'Terms'],
    ['Privacy policy', 'Privacy policy'],
  ] as const) {
    await page.goto('/auth/sign-in');
    await page.getByRole('main').getByRole('link', { name: link, exact: true }).click();
    await expect(heading(page, title)).toBeVisible();
  }
});

test('contents links jump to their section', async ({ page }) => {
  for (const path of ['/privacy', '/terms']) {
    await page.goto(path);
    const contents = page.getByRole('navigation', { name: 'On this page' });
    for (const link of await contents.getByRole('link').all()) {
      const name = await link.innerText();
      await link.click();
      await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeInViewport();
    }
  }
});

test('nothing scrolls sideways, on a phone or a desktop', async ({ page }) => {
  for (const { path, title } of [
    ...PAGES,
    { path: '/settings', title: 'Settings' },
    { path: '/auth/sign-in', title: 'Sign in' },
  ]) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(path);
    await expect(heading(page, title)).toBeVisible();
    await noSidewaysScroll(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await noSidewaysScroll(page);
    // For a person to look at.
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
      await page.screenshot({
        path: `test-results/legal-screens/${path.replaceAll('/', '_')}-${colorScheme}.png`,
        fullPage: true,
        animations: 'disabled',
      });
    }
  }
});
