import { defineConfig } from "@playwright/test";
/* Serves the static export and drives it with Chrome. CI: `npx playwright install chromium` and drop `channel`. */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  use: { baseURL: "http://127.0.0.1:4173", channel: process.env.CI ? undefined : "chrome", viewport: { width: 1360, height: 900 } },
  webServer: { command: "python3 -m http.server 4173 -d out", url: "http://127.0.0.1:4173", reuseExistingServer: true },
});
