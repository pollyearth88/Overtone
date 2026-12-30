/** Shared by playwright.config.ts, the stand-in and the tests. Not real credentials. */
/** Both ports can be moved, so two checkouts can run their tests side by side. */
export const APP_PORT = Number(process.env.E2E_PORT ?? 3100);
export const STAND_IN_PORT = Number(process.env.E2E_DB_PORT ?? 54399);
export const STAND_IN_URL = `http://127.0.0.1:${STAND_IN_PORT}`;
export const ANON_KEY = 'stand-in-key';
export const SERVICE_KEY = 'stand-in-service-key';
