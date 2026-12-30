import { expect, test, type Page } from '@playwright/test';

type Permission = 'granted' | 'denied' | 'prompt';

interface FakeMidi {
  requests: number;
  plug(id: string, name: string): void;
  unplug(id: string): void;
  press(id: string, midi: number): void;
}

declare global {
  interface Window {
    fakeMidi: FakeMidi;
  }
}

/**
 * A pretend Web MIDI. Permission is kept in sessionStorage, so it outlives a
 * reload as the browser's own does; `answer` is what the prompt's user picks.
 */
async function fakeMidi(
  page: Page,
  options: { devices?: [id: string, name: string][]; answer?: Permission } = {},
) {
  await page.addInitScript(
    ({ devices, answer }) => {
      class Input extends EventTarget {
        state = 'connected';
        manufacturer = 'Acme';
        constructor(
          public id: string,
          public name: string,
        ) {
          super();
        }
        open() {
          return Promise.resolve(this);
        }
        close() {
          return Promise.resolve(this);
        }
        send(bytes: number[]) {
          this.dispatchEvent(
            Object.assign(new Event('midimessage'), { data: new Uint8Array(bytes) }),
          );
        }
      }

      const inputs = new Map(devices.map(([id, name]) => [id, new Input(id, name)]));
      const access = Object.assign(new EventTarget(), { inputs });
      const key = 'fake-midi-permission';

      window.fakeMidi = {
        requests: 0,
        plug(id, name) {
          inputs.set(id, new Input(id, name));
          access.dispatchEvent(new Event('statechange'));
        },
        unplug(id) {
          const input = inputs.get(id);
          if (input) input.state = 'disconnected';
          inputs.delete(id);
          access.dispatchEvent(new Event('statechange'));
        },
        press(id, midi) {
          inputs.get(id)?.send([0x90, midi, 90]);
          inputs.get(id)?.send([0x80, midi, 0]);
        },
      };

      const permission = new EventTarget();
      Object.defineProperty(permission, 'state', {
        get: () => sessionStorage.getItem(key) ?? 'prompt',
      });
      Object.defineProperty(navigator, 'permissions', {
        value: { query: async () => permission },
      });
      Object.defineProperty(navigator, 'requestMIDIAccess', {
        configurable: true,
        value: async () => {
          window.fakeMidi.requests += 1;
          sessionStorage.setItem(key, answer);
          if (answer !== 'granted') throw new DOMException('no', 'NotAllowedError');
          return access;
        },
      });
    },
    { devices: options.devices ?? [], answer: options.answer ?? 'granted' },
  );
}

const requests = (page: Page) => page.evaluate(() => window.fakeMidi.requests);
const press = (page: Page, midi: number, id = 'a') =>
  page.evaluate(([device, note]) => window.fakeMidi.press(device, note), [id, midi] as const);

const mainSwitch = (page: Page) => page.getByRole('switch', { name: 'Use a MIDI keyboard' });

async function turnOn(page: Page) {
  await page.goto('/settings');
  await mainSwitch(page).click();
  await expect(page.getByText(/^Connected to/)).toBeVisible();
}

async function openDrill(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole('button', { name: /^Replay the/ })).toBeVisible({ timeout: 30_000 });
}

const CHROMA: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** The tonic from the key chip ("E♭ major"), from C4 up. */
async function tonicMidi(page: Page): Promise<number> {
  const key = (await page.getByText(/^[A-G][♭♯]? (major|minor)$/).textContent()) ?? '';
  const shift = key[1] === '♭' ? -1 : key[1] === '♯' ? 1 : 0;
  return 60 + (((CHROMA[key[0] ?? ''] ?? 0) + shift + 12) % 12);
}

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test('settings: turn it on, pick a keyboard, test a note, and reload without a prompt', async ({
  page,
}) => {
  await fakeMidi(page, {
    devices: [
      ['a', 'Keystation 49'],
      ['b', 'Drum pads'],
    ],
  });
  await page.goto('/settings');
  await expect(mainSwitch(page)).not.toBeChecked();
  expect(await requests(page)).toBe(0);

  await mainSwitch(page).click();
  await expect(page.getByText('Connected to 2 devices')).toBeVisible();
  expect(await requests(page)).toBe(1);

  await page.getByLabel('Keyboard', { exact: true }).selectOption('Keystation 49');
  await expect(page.getByText('Connected to Keystation 49')).toBeVisible();
  await press(page, 40, 'b');
  await expect(page.getByText('Nothing heard yet.')).toBeVisible();
  await press(page, 63);
  await expect(page.getByText('Heard E♭4')).toBeVisible();
  await noSidewaysScroll(page);

  // Already allowed, so this connects by itself.
  await page.reload();
  await expect(page.getByText('Connected to Keystation 49')).toBeVisible();
  await expect(page.getByLabel('Keyboard', { exact: true })).toHaveValue('a');

  // Once the browser would have to ask, it waits for a tap.
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  const connect = page.getByRole('button', { name: 'Connect' });
  await expect(connect).toBeVisible();
  expect(await requests(page)).toBe(0);
  await connect.click();
  await expect(page.getByText('Connected to Keystation 49')).toBeVisible();

  await mainSwitch(page).click();
  await page.reload();
  await expect(mainSwitch(page)).not.toBeChecked();
  expect(await requests(page)).toBe(0);
});

test('settings: a refusal is explained once, and never asked again on load', async ({ page }) => {
  await fakeMidi(page, { answer: 'denied' });
  await page.goto('/settings');
  await mainSwitch(page).click();
  await expect(page.getByText(/^MIDI is blocked for Overtone/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/^MIDI is blocked for Overtone/)).toBeVisible();
  expect(await requests(page)).toBe(0);
});

test('settings: no MIDI card where the browser has no Web MIDI', async ({ page }) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(Navigator.prototype, 'requestMIDIAccess');
  });
  await page.goto('/settings');
  // Only there once the page has hydrated.
  await expect(page.getByRole('heading', { name: 'Piano and fretboard' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'MIDI keyboard' })).toHaveCount(0);
});

test('nothing asks for MIDI until it is turned on', async ({ page }) => {
  await fakeMidi(page, { devices: [['a', 'Keystation 49']] });
  for (const path of ['/', '/settings', '/practice']) {
    await page.goto(path);
    await expect(page.locator('#main')).toBeVisible();
    expect(await requests(page)).toBe(0);
  }
  await openDrill(page, '/drill/scale-degrees?level=1');
  await press(page, await tonicMidi(page));
  await expect(page.getByText(/^MIDI:/)).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: /Correct|Not quite/ })).toHaveCount(0);
  expect(await requests(page)).toBe(0);
});

test('scale degrees: any octave answers, with the buttons or the piano showing', async ({
  page,
}) => {
  await fakeMidi(page, { devices: [['a', 'Keystation 49']] });
  await turnOn(page);

  const graded = page.getByRole('status').filter({ hasText: /Correct|Not quite/ });
  for (const [input, octaves] of [
    ['Buttons', -2],
    ['Piano', 2],
  ] as const) {
    await openDrill(page, '/drill/scale-degrees?level=1');
    await page
      .getByRole('group', { name: 'Answer with' })
      .locator('label', { hasText: input })
      .click();
    await expect(page.getByText('MIDI: Keystation 49')).toBeVisible();
    const tonic = await tonicMidi(page);

    // ♭2 isn't an answer at level 1, and says so.
    await press(page, tonic + 1 + 12 * octaves);
    await expect(page.getByRole('status').filter({ hasText: /^♭2 isn't/ })).toBeVisible();
    await expect(graded).toHaveCount(0);

    await page.waitForTimeout(120);
    await press(page, tonic + 12 * octaves);
    await expect(graded).toBeVisible();
    await expect(graded).toContainText('1');
    await noSidewaysScroll(page);
  }
});

test('dictation: fill the slots and check, with the keyboard pulled out halfway', async ({
  page,
}) => {
  await fakeMidi(page, { devices: [['a', 'Keystation 49']] });
  await turnOn(page);
  await page.getByLabel('Keyboard', { exact: true }).selectOption('Keystation 49');

  await openDrill(page, '/drill/dictation?level=1');
  const chip = page.getByText('MIDI: Keystation 49');
  await expect(chip).toBeVisible();
  const tonic = await tonicMidi(page);

  // A whole chord is one entry.
  await page.evaluate((note) => {
    for (const midi of [note, note + 12, note + 24]) window.fakeMidi.press('a', midi);
  }, tonic);
  await expect(page.getByLabel('Note 1: 1')).toBeVisible();
  await expect(page.getByLabel('Note 2: empty')).toBeVisible();

  await page.evaluate(() => window.fakeMidi.unplug('a'));
  await expect(chip).toHaveCount(0);
  await page.evaluate(() => window.fakeMidi.plug('new-id', 'Keystation 49'));
  await expect(chip).toBeVisible();

  for (const [slot, octave] of [
    [2, -1],
    [3, 1],
  ] as const) {
    await page.waitForTimeout(120);
    await press(page, tonic + 12 * octave, 'new-id');
    await expect(page.getByLabel(`Note ${slot}: 1`)).toBeVisible();
  }
  await page.getByRole('button', { name: 'Check' }).click();
  await expect(page.getByText(/of 3 right/)).toBeVisible();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`looks right at 390px, ${colorScheme}`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme });
    await fakeMidi(page, {
      devices: [['a', 'Keystation 49 MK3 with a very long name USB MIDI Port 1']],
    });
    const card = page.locator('#midi');
    const shoot = async (name: string) => {
      await noSidewaysScroll(page);
      await card.screenshot({ path: info.outputPath(`${name}.png`) });
    };

    await page.goto('/settings');
    await expect(card).toBeVisible();
    await shoot('off');
    await mainSwitch(page).click();
    await press(page, 63);
    await expect(page.getByText('Heard E♭4')).toBeVisible();
    await card.getByLabel('Keyboard', { exact: true }).selectOption({ index: 1 });
    await press(page, 63);
    await shoot('on');
    await page.evaluate(() => window.fakeMidi.unplug('a'));
    await shoot('unplugged');
    await page.evaluate(() => sessionStorage.setItem('fake-midi-permission', 'denied'));
    await page.reload();
    await expect(page.getByText(/^MIDI is blocked/)).toBeVisible();
    await shoot('denied');

    await page.evaluate(() => sessionStorage.setItem('fake-midi-permission', 'granted'));
    await openDrill(page, '/drill/scale-degrees?level=1');
    await expect(page.getByText(/^MIDI:/)).toBeVisible();
    await press(page, (await tonicMidi(page)) + 1);
    await expect(page.getByRole('status').filter({ hasText: /^♭2 isn't/ })).toBeVisible();
    await noSidewaysScroll(page);
    await page.screenshot({ path: info.outputPath('drill.png'), fullPage: true });
  });
}
