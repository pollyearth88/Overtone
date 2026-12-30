import { expect, test, type Page } from '@playwright/test';

/** Waits for the drill to be asking, past "Loading sounds…". */
async function openDrill(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole('button', { name: /^Replay the/ })).toBeVisible({ timeout: 30_000 });
}

/** The Buttons / Piano / Fretboard picker. Not by text alone: "Piano" is also an instrument chip. */
function inputOption(page: Page, name: 'Buttons' | 'Piano' | 'Fretboard') {
  return page.getByRole('group', { name: 'Answer with' }).locator('label', { hasText: name });
}

/** The first unlocked answer button in the grid. */
function firstAnswer(page: Page) {
  return page.locator('.grid button:not([disabled])').first();
}

test('intervals: answer a question and get feedback in words', async ({ page }) => {
  await openDrill(page, '/drill/intervals?level=1');
  await expect(page.getByRole('heading', { name: 'Which interval is that?' })).toBeVisible();
  // No key reference in this mode.
  await expect(page.getByRole('button', { name: 'Replay cadence' })).toHaveCount(0);

  await firstAnswer(page).click();
  await expect(page.getByRole('status').filter({ hasText: /Correct|Not quite/ })).toBeVisible();
  await expect(page.getByText(/^(Rising) · /)).toBeVisible();
});

test('progressions: fill four slots, check, and see each slot marked', async ({ page }) => {
  await openDrill(page, '/drill/progressions?level=1');
  const check = page.getByRole('button', { name: 'Check' });
  await expect(check).toBeDisabled();

  for (let i = 0; i < 4; i += 1) await firstAnswer(page).click();
  await expect(page.getByLabel(/^Chord 4: /)).toBeVisible();
  await page.getByRole('button', { name: 'Undo the last entry' }).click();
  await expect(page.getByLabel('Chord 4: empty')).toBeVisible();
  await firstAnswer(page).click();

  await check.click();
  await expect(page.getByText(/of 4 right/)).toBeVisible();
  // Graded slots become buttons that replay their chord.
  await expect(page.getByRole('button', { name: /^Chord 1: .*play it$/ })).toBeVisible();
  await expect(page.getByText(/major: /)).toBeVisible();
});

test('dictation: enter the melody on the piano', async ({ page }) => {
  await openDrill(page, '/drill/dictation?level=1');
  await inputOption(page, 'Piano').click();

  const piano = page.getByRole('group', { name: 'Piano: play the note to answer' });
  await expect(piano).toBeVisible();
  // Default labels are degrees: the tonic's key reads "1".
  const tonic = piano.getByRole('button', { name: /, 1$/ });
  for (let i = 0; i < 3; i += 1) await tonic.click();
  await expect(page.getByLabel(/^Note 3: 1$/)).toBeVisible();

  await page.getByRole('button', { name: 'Check' }).click();
  await expect(page.getByText(/of 3 right/)).toBeVisible();

  // The answer-input choice sticks for next time.
  const stored = await page.evaluate(() => localStorage.getItem('overtone:settings'));
  expect(stored).toContain('"answerInput":"piano"');
});

test('scale degrees: answer on the fretboard, which scrolls rather than shrinks', async ({
  page,
}) => {
  await openDrill(page, '/drill/scale-degrees?level=1');
  await inputOption(page, 'Fretboard').click();

  const board = page.getByRole('group', { name: /^Guitar fretboard/ });
  await expect(board).toBeVisible();
  await board
    .getByRole('button', { name: /^String 1, open: .*, / })
    .first()
    .click();
  await expect(
    page.getByRole('status').filter({ hasText: /Correct|Not quite|isn't/ }),
  ).toBeVisible();

  // The board scrolls inside its own container; the page itself never does.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('shortcut badges and the hint line are hidden on a touch phone', async ({ page }) => {
  await openDrill(page, '/drill/intervals?level=1');
  await expect(page.locator('[data-shortcut-badge]').first()).toBeHidden();
  await expect(page.locator('[data-shortcut-hint]')).toBeHidden();
});

test('dark mode draws black keys dark', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/chord-flashcards');
  await page.getByRole('button', { name: 'Show answer' }).click();

  const fills = await page
    .getByRole('img', { name: /^Piano from C4/ })
    .locator('rect.fill-key-black')
    .evaluateAll((rects) => rects.map((rect) => getComputedStyle(rect).fill));
  expect(fills.length).toBeGreaterThan(0);
  for (const fill of fills) {
    const [r, g, b] = (fill.match(/\d+/g) ?? []).map(Number);
    // Near-black, not the cream `text` colour that inverted the keyboard.
    expect((r ?? 255) + (g ?? 255) + (b ?? 255)).toBeLessThan(120);
  }
});

test('mixed review starts from Practice and mixes modes', async ({ page }) => {
  await page.goto('/practice');
  await page.getByRole('button', { name: 'Start mixed review' }).click();
  await expect(page).toHaveURL(/\/drill\/mixed$/);
  await expect(page.getByRole('button', { name: /^Replay the/ })).toBeVisible({ timeout: 30_000 });
  // The chip row names which mode this question comes from.
  await expect(
    page.getByText(/^(Scale degrees|Intervals|Chords|Progressions|Melodic dictation)$/).first(),
  ).toBeVisible();
  await expect(page.getByText(/^1\/20$/)).toBeVisible();
});

test('practise chosen items: only those come up, and the session belongs to Stats', async ({
  page,
}) => {
  await openDrill(
    page,
    '/drill/focus?mode=intervals&items=intervals%3AP5,intervals%3AP8',
  );
  await expect(page.getByRole('heading', { name: 'Which interval is that?' })).toBeVisible();
  await firstAnswer(page).click();
  await expect(page.getByText(/^Rising · /)).toBeVisible();

  await page.goto('/drill/focus?mode=intervals&items=nonsense');
  await expect(page.getByRole('heading', { name: 'Nothing to practise here' })).toBeVisible();
});
