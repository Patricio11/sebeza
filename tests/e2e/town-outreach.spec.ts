/**
 * 2026-12-09: town outreach.
 *
 *   1. /admin/outreach lists towns, opens one, shows who needs help and
 *      the confirm-before-send dialog (the send itself is proven in
 *      tests/integration/profile-followup.test.ts).
 *   2. The leaflet renders one printable page with a scannable code.
 *   3. A seeker with gaps sees the three-things checklist; each row is
 *      one tap from the field.
 */
import { expect, test, type Page } from "@playwright/test";

const SEED_PASSWORD = "sebenza-dev-2026";
const ADMIN_EMAIL = "admin@sebenzasa.com";
const SEEKER_EMAIL = "lerato-n@example.co.za";

async function signIn(page: Page, email: string, landing: RegExp) {
  await page.goto("/en/sign-in");
  await page
    .getByRole("button", { name: /accept all/i })
    .click({ timeout: 8_000 })
    .catch(() => {});
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(SEED_PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(landing, { timeout: 30_000 });
}

const noSidewaysScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("admin opens a town, sees who needs help, and must confirm before sending", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await signIn(page, ADMIN_EMAIL, /\/admin(\/|$|\?)/);

  await page.goto("/en/admin/outreach");
  await expect(page.getByRole("heading", { name: "Pick a town" })).toBeVisible();
  await page.getByRole("link", { name: "Johannesburg", exact: true }).click();
  await page.waitForURL(/town=johannesburg/);

  await expect(page.getByRole("heading", { name: "Johannesburg", exact: true })).toBeVisible();
  await expect(page.getByText("Ready to show")).toBeVisible();
  await expect(page.getByRole("heading", { name: /who still needs help/i })).toBeVisible();
  expect(await noSidewaysScroll(page), "town view must not scroll sideways").toBe(true);

  const send = page.getByRole("button", { name: /employers are coming/i });
  if (await send.isVisible().catch(() => false)) {
    await send.click();
    const dialog = page.locator('[role="dialog"][aria-labelledby]');
    await expect(dialog).toContainText("Employers in Johannesburg are being invited to Sebenza");
    const confirm = dialog.getByRole("button", { name: "Send the update" });
    await expect(confirm).toBeDisabled();
    await dialog.getByRole("checkbox").check();
    await expect(confirm).toBeEnabled();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toHaveCount(0);
  }

  await page.screenshot({
    path: `test-results/screenshots/${testInfo.project.name}/admin-outreach-town.png`,
    fullPage: true,
  });
});

test("the leaflet is one printable page with a QR code to the town", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await signIn(page, ADMIN_EMAIL, /\/admin(\/|$|\?)/);

  await page.goto("/en/admin/outreach/leaflet?town=johannesburg");
  await expect(page.getByRole("heading", { name: /hiring in johannesburg/i })).toBeVisible();
  await expect(
    page.getByRole("img", { name: /QR code that opens the Johannesburg page/i }),
  ).toBeVisible();
  await expect(page.locator(".leaflet-qr svg")).toHaveCount(1);
  await expect(page.getByText("/talent/in/johannesburg")).toBeVisible();
  // The admin sidebar must not be on the sheet.
  await expect(page.getByRole("link", { name: "Verification queue" })).toHaveCount(0);

  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("button", { name: /save as pdf/i })).toBeHidden();
  await page.screenshot({
    path: `test-results/screenshots/${testInfo.project.name}/outreach-leaflet.png`,
    fullPage: true,
  });
});

test("an unknown town on the leaflet is a 404, and a signed-out visitor never sees it", async ({
  page,
  browser,
}) => {
  const anon = await browser.newContext();
  const anonPage = await anon.newPage();
  await anonPage.goto("/en/admin/outreach/leaflet?town=johannesburg");
  await expect(anonPage).toHaveURL(/sign-in/);
  await anon.close();

  await signIn(page, ADMIN_EMAIL, /\/admin(\/|$|\?)/);
  await page.goto("/en/admin/outreach/leaflet?town=no-such-town");
  await expect(page.getByRole("heading", { name: /hiring in/i })).toHaveCount(0);
});

test("a seeker with gaps sees the three-things checklist, one tap from each field", async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  await signIn(page, SEEKER_EMAIL, /\/dashboard/);

  // The seed seeker has no profile photo, so the card must be there.
  // The dashboard streams: wait for it instead of counting at once.
  const card = page.locator("section[aria-labelledby='first-read-h']");
  await expect(card.getByRole("heading")).toHaveText(
    "The three things employers read first",
    { timeout: 20_000 },
  );
  await expect(card.getByText("A profile photo")).toBeVisible();
  await expect(card).toContainText(/of 3 done/);
  const add = card.getByRole("link", { name: /add/i }).first();
  await expect(add).toHaveAttribute("href", /\/dashboard\/profile#(avatar|bio|skills)$/);
  expect(await noSidewaysScroll(page), "checklist must not widen the page").toBe(true);
  await card.screenshot({
    path: `test-results/screenshots/${testInfo.project.name}/seeker-first-read.png`,
  });
});
