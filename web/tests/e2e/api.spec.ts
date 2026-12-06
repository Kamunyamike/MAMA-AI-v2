import { expect, test } from "@playwright/test";

/* Runs only when a backend is up:  API_URL=http://127.0.0.1:8000 npx playwright test api.spec.ts
   Navigation uses in-app links (a full reload returns to demo mode by design). */
const API = process.env.API_URL;
test.skip(!API, "set API_URL to run against a live backend");

test("API mode: researcher sees seeded studies, datasets and synthetic evaluations; CHW registers, scans and gets a persisted analysis", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message));
  const connect = async (email: string) => {
    await page.getByRole("button", { name: /Connect to backend API|Connection settings/ }).click();
    await page.fill("#c-url", API!); await page.fill("#c-email", email); await page.fill("#c-pw", "MamaAI-demo-2026");
    await page.getByRole("button", { name: "Connect", exact: true }).click();
    await expect(page.getByText(`Connected to the MAMA-AI API as ${email}`)).toBeVisible({ timeout: 10_000 });
  };
  const nav = (name: string) => page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name, exact: true }).click();

  await page.goto("/");
  await connect("researcher@mama-ai.demo");
  await nav("Research");
  await expect(page.getByText("MAMA-PILOT-01").first()).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("ACOUSLIC-AI blind-sweep set")).toBeVisible();
  await nav("Analytics");
  await expect(page.locator("main h1").first()).toBeVisible();

  await page.getByRole("button", { name: "Connection settings" }).click();
  await page.getByRole("button", { name: "Back to demo" }).click();
  await connect("chw@mama-ai.demo");
  await nav("Virtual scanner");
  await expect(page.getByText("No mothers are registered on this server yet")).toBeVisible();
  await nav("Patient registration");
  await page.getByRole("button", { name: "Fill with example data" }).click();
  await page.getByTestId("register-submit").click();
  await expect(page).toHaveURL(/scanner/);
  await page.getByTestId("sweep").click();
  await expect(page.getByTestId("sweep")).toHaveText(/Guided sweep/, { timeout: 15_000 });
  await page.getByTestId("upload-analyse").click();
  await expect(page.getByTestId("recommendation")).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("send-referral").click();
  await expect(page.getByTestId("ref-status")).toHaveText("pending", { timeout: 10_000 });
  await page.screenshot({ path: "test-results/api-mode-scanner.png", fullPage: true });
  expect(errors).toEqual([]);
});
