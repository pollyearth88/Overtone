import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end flows. Phase 8 owns the full set; for now this runs the Chord
 * Flashcards flow. Mobile first, so the one project is a 390px-wide phone.
 *
 * CI runs against a production build; locally it reuses `pnpm dev` if one is
 * already up on the port.
 */
const PORT = 3100;

/**
 * Set over whatever `.env.local` says, so a test run can never reach the hosted
 * project. Nothing listens here: each test answers the requests it cares about.
 */
const STAND_IN = {
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54399',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'stand-in-key',
  SUPABASE_SERVICE_ROLE_KEY: '',
};

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'phone',
      use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } },
    },
  ],
  webServer: {
    command: process.env.CI ? `pnpm build && pnpm start -p ${PORT}` : `pnpm dev -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: STAND_IN,
  },
});
