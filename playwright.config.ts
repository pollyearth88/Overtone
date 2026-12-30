import { defineConfig, devices } from '@playwright/test';

import { ANON_KEY, APP_PORT, SERVICE_KEY, STAND_IN_URL } from './e2e/support/config';

/**
 * End-to-end flows. Mobile first, so the one project is a 390px-wide phone.
 *
 * CI runs against a production build; locally it reuses `pnpm dev` if one is
 * already up on the port.
 */

/**
 * Set over whatever `.env.local` says, so a test run can never reach the hosted
 * project. The stand-in is the real migrations in an in-process Postgres; see
 * e2e/support/stand-in.ts.
 */
const STAND_IN = {
  NEXT_PUBLIC_SUPABASE_URL: STAND_IN_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
};

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${APP_PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'phone',
      use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } },
    },
  ],
  webServer: [
    {
      command: 'node e2e/support/stand-in.ts',
      url: `${STAND_IN_URL}/test/ready`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: process.env.CI
        ? `pnpm build && pnpm start -p ${APP_PORT}`
        : `pnpm dev -p ${APP_PORT}`,
      url: `http://localhost:${APP_PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: STAND_IN,
    },
  ],
});
