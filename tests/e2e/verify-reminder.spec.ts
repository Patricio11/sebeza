/**
 * 2026-12-08: confirm-your-email follow-ups.
 *
 *   1. The sign-up form spots a mistyped domain ("gmail.co") and fixes
 *      it in one tap, without blocking the form.
 *   2. /admin/users?status=unconfirmed lists the accounts that never
 *      confirmed, an admin can send a fresh link once, and a mistyped
 *      address is refused with the fix named.
 *
 * The automatic day-after reminder is proven against the database in
 * tests/integration/verify-email-reminder.test.ts.
 */
import { expect, test } from "@playwright/test";
import postgres from "postgres";

const SEED_PASSWORD = "sebenza-dev-2026";
const ADMIN_EMAIL = "admin@sebenzasa.com";

let sql: ReturnType<typeof postgres> | null = null;

test.beforeAll(async () => {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL missing: playwright.config loads it from .env.test.local.",
    );
  }
  sql = postgres(url, { max: 1 });
});

test.afterAll(async () => {
  if (!sql) return;
  await sql`DELETE FROM app_user WHERE id LIKE 'user_e2e_vr_%'`;
  await sql.end();
  sql = null;
});

async function dismissCookies(page: import("@playwright/test").Page) {
  await page
    .getByRole("button", { name: /accept all/i })
    .click({ timeout: 8_000 })
    .catch(() => {});
}

test("sign-up spots a mistyped email domain and fixes it in one tap", async ({ page }) => {
  await page.goto("/en/sign-up/seeker");
  await dismissCookies(page);

  const email = page.locator("#email");
  await email.fill("thabo@gmail.com");
  await expect(page.getByText(/did you mean/i)).toHaveCount(0);

  await email.fill("thabo@gmail.co");
  await expect(page.getByText("Did you mean thabo@gmail.com?")).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow, "hint must not widen the page").toBe(false);

  await page.getByRole("button", { name: "Use this address" }).click();
  await expect(email).toHaveValue("thabo@gmail.com");
  await expect(page.getByText(/did you mean/i)).toHaveCount(0);
});

test("admin sees unconfirmed accounts and sends a fresh link once", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const tag = testInfo.project.name.replace(/[^a-z0-9]/gi, "").toLowerCase();
  const waiting = { id: `user_e2e_vr_wait_${tag}`, email: `e2e-vr-wait-${tag}@example.co.za` };
  const typo = { id: `user_e2e_vr_typo_${tag}`, email: `e2e-vr-typo-${tag}@gmail.co` };
  await sql!`DELETE FROM app_user WHERE id IN (${waiting.id}, ${typo.id})`;
  await sql!`
    INSERT INTO app_user (id, name, email, role, email_verified, created_at)
    VALUES
      (${waiting.id}, 'Waiting Person', ${waiting.email}, 'seeker', false, now() - interval '30 days'),
      (${typo.id}, 'Typo Person', ${typo.email}, 'seeker', false, now() - interval '3 days')`;

  await page.goto("/en/sign-in");
  await dismissCookies(page);
  await page.locator("#email").fill(ADMIN_EMAIL);
  await page.locator("#password").fill(SEED_PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(/\/admin(\/|$|\?)/, { timeout: 30_000 });

  await page.goto("/en/admin/users?status=unconfirmed");
  await expect(
    page.getByRole("heading", { name: /never confirmed their email/i }),
  ).toBeVisible();

  const row = (email: string) =>
    page.locator("tr:visible, li:visible").filter({ hasText: email });

  await expect(row(waiting.email)).toContainText("Email not confirmed");
  await expect(row(waiting.email)).toContainText("No reminder sent yet");
  await expect(row(typo.email)).toContainText("Looks mistyped");

  // A mistyped address is refused, and the fix is named.
  await row(typo.email).getByRole("button", { name: "Send confirmation link" }).click();
  await expect(row(typo.email)).toContainText(/looks mistyped\. Use Edit/i);
  const [typoRow] = await sql!`
    SELECT verification_admin_sent_at FROM app_user WHERE id = ${typo.id}`;
  expect(typoRow?.verification_admin_sent_at).toBeNull();

  // The real one goes out, and the page says so.
  await row(waiting.email).getByRole("button", { name: "Send confirmation link" }).click();
  await expect(row(waiting.email)).toContainText("Link sent. It works for 24 hours.", {
    timeout: 20_000,
  });
  const [sentRow] = await sql!`
    SELECT verification_admin_sent_at FROM app_user WHERE id = ${waiting.id}`;
  expect(sentRow?.verification_admin_sent_at).not.toBeNull();

  // After a reload the row remembers, so nobody is mailed twice by accident.
  await page.reload();
  await expect(row(waiting.email)).toContainText("You sent a link on");

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow, "unconfirmed view must not scroll sideways").toBe(false);

  await page.screenshot({
    path: `test-results/screenshots/${testInfo.project.name}/admin-users-unconfirmed.png`,
    fullPage: true,
  });
});
