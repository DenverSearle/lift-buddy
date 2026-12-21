import { defineConfig } from "@playwright/test";

// End-to-end tests run against the Firebase emulators.
// From the project root: `npm run test:e2e` (starts emulators + dev server),
// or, with `npm run dev` already running: `npm --prefix web run test:e2e`.
process.env.FIRESTORE_EMULATOR_HOST ??= "127.0.0.1:8080";
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= "127.0.0.1:9099";

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1,
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: "http://localhost:5173",
    // Uses the Edge that ships with Windows, so no browser download is needed.
    channel: process.env.PW_CHANNEL ?? "msedge",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev -- --port 5173 --strictPort",
    url: "http://localhost:5173",
    reuseExistingServer: true,
    env: { VITE_USE_EMULATORS: "true" },
  },
});
