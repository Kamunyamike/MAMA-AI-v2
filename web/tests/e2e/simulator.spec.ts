import { expect, test, type Page } from "@playwright/test";

const errors: string[] = [];
test.beforeEach(({ page }) => { page.on("pageerror", (e) => errors.push(e.message)); });
test.afterEach(() => { expect(errors, "no uncaught page errors").toEqual([]); errors.length = 0; });

const role = (page: Page, r: string) => page.getByRole("group", { name: "Demo role" }).getByRole("button", { name: r }).click();

test("full Scan-to-Insight flow: patient → image → scan → upload → analysis → recommendation → referral outcome", async ({ page }) => {
  await page.goto("/scanner/");
  await expect(page.getByTestId("us-canvas")).toBeVisible();
  await page.getByRole("button", { name: /Thickened, heterogeneous/ }).click();
  await page.getByTestId("sweep").click();
  await expect(page.getByTestId("sweep")).toHaveText(/Guided sweep/, { timeout: 15_000 });
  await page.getByTestId("upload-analyse").click();
  await expect(page.getByTestId("recommendation")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("risk-prob")).toHaveText(/%/);
  await page.getByTestId("send-referral").click();
  await expect(page.getByTestId("ref-status")).toHaveText("pending");
  await page.getByTestId("simulate-outcome").click();
  await expect(page.getByTestId("outcome")).toContainText("SIMULATED OUTCOME", { timeout: 10_000 });
  await page.screenshot({ path: "test-results/scanner-flow.png", fullPage: true });
});

test("registration enforces consent, then hands off to the scanner", async ({ page }) => {
  await page.goto("/register/");
  await page.fill("#full_name", "E2E Mother"); await page.fill("#ga", "27");
  await page.getByTestId("register-submit").click();
  await expect(page.getByText(/Record consent before registering/)).toBeVisible();
  await page.getByRole("button", { name: "Fill with example data" }).click();
  await page.getByTestId("register-submit").click();
  await expect(page).toHaveURL(/scanner/);
  await expect(page.getByLabel("Select patient")).toContainText("Rose A.");
});

test("role-based access: admin and research pages are gated", async ({ page }) => {
  await page.goto("/admin/");
  await expect(page.getByRole("heading", { name: "Administrator role required" })).toBeVisible();
  await role(page, "Admin");
  await expect(page.getByRole("heading", { name: "System overview" })).toBeVisible();
  await page.goto("/research/");
  await role(page, "Research");
  await expect(page.getByRole("heading", { name: "Studies, data and models" })).toBeVisible();
  await expect(page.getByText("ACOUSLIC-AI blind-sweep set")).toBeVisible();
});

for (const path of ["/", "/about/", "/chw/", "/patient/", "/history/", "/risk/", "/referrals/", "/analytics/"]) {
  test(`page renders without errors: ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator("main h1").first()).toBeVisible();
  });
}
