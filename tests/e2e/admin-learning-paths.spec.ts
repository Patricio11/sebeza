/**
 * Phase 18.2 ("Living Learning Catalog")  the editorial / freshness admin.
 *
 * Proves the freshness loop end-to-end: a path that's gone 90+ days unverified
 * surfaces in the "Needs re-verification" rail; an admin re-verifies it and it
 * clears. Plus the curation loop: remove a path, then restore it.
 *
 * One path is forced stale in beforeAll; afterAll restores every path to fresh
 * + active so other suites see an untouched catalog.
 */
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const SEED_PASSWORD = "sebenza-dev-2026";
const ADMIN_EMAIL = "admin@sebenzasa.com";

let sql: ReturnType<typeof postgres> | null = null;

test.beforeAll(async () => {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL missing  playwright.config loads it from .env.test.local.",
    );
  }
  sql = postgres(url, { max: 1 });
  // Force the first path stale so the re-verification rail has one entry.
  await sql`
    UPDATE learning_paths
    SET last_verified_at = now() - interval '200 days'
    WHERE id = (SELECT id FROM learning_paths ORDER BY sort_order LIMIT 1)
  `;
});

test.afterAll(async () => {
  if (!sql) return;
  // Restore: every path fresh + active.
  await sql`UPDATE learning_paths SET last_verified_at = now(), deleted_at = NULL`;
  await sql`UPDATE learning_paths SET cost_note = NULL WHERE cost_note = 'Checked by e2e'`;
  await sql.end();
  sql = null;
});

async function dismissCookies(page: Page): Promise<void> {
  await page
    .getByRole("button", { name: /accept all/i })
    .click({ timeout: 5_000 })
    .catch(() => {});
}

async function signInAdmin(page: Page): Promise<void> {
  await page.goto("/en/sign-in");
  await page.locator("#email").fill(ADMIN_EMAIL);
  await page.locator("#password").fill(SEED_PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(/\/admin/, { timeout: 30_000 });
}

test("admin opens a stale path, reviews it and marks it verified", async ({
  page,
}) => {
  await signInAdmin(page);
  await page.goto("/en/admin/learning-paths");

  await expect(
    page.getByRole("heading", { name: "Needs re-verification" }),
  ).toBeVisible();
  const review = page.getByRole("button", { name: /review and verify/i });
  await expect(review.first()).toBeVisible();
  const staleBefore = Number(
    (
      await sql!<{ n: number }[]>`
        SELECT count(*)::int AS n FROM learning_paths
        WHERE deleted_at IS NULL
          AND (last_verified_at IS NULL OR last_verified_at < now() - interval '90 days')`
    )[0]!.n,
  );
  expect(staleBefore).toBeGreaterThan(0);

  await page.waitForLoadState("networkidle");
  await dismissCookies(page);
  await review.first().click();

  // The review workspace: every field labelled, the course check beside it.
  const dialog = page.locator('[role="dialog"][aria-labelledby]');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Course title")).toBeVisible();
  await expect(dialog.getByLabel("Provider", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Check the course itself")).toBeVisible();
  await expect(dialog.getByText("Last verified")).toBeVisible();

  // Edit a detail and verify in the same step.
  await dialog.getByLabel(/Cost note/).fill("Checked by e2e");
  await dialog.getByRole("button", { name: /save and mark verified/i }).click();

  await expect
    .poll(
      async () =>
        Number(
          (
            await sql!<{ n: number }[]>`
              SELECT count(*)::int AS n FROM learning_paths
              WHERE deleted_at IS NULL
                AND (last_verified_at IS NULL OR last_verified_at < now() - interval '90 days')`
          )[0]!.n,
        ),
      { timeout: 30_000 },
    )
    .toBe(staleBefore - 1);
  const saved = await sql!<{ n: number }[]>`
    SELECT count(*)::int AS n FROM learning_paths
    WHERE cost_note = 'Checked by e2e' AND sebenza_reviewed`;
  expect(Number(saved[0]!.n)).toBeGreaterThan(0);
  await expect(page.getByText(/^Verified "/)).toBeVisible({ timeout: 15_000 });
});

test("admin can remove and restore a path", async ({ page }) => {
  await signInAdmin(page);
  await page.goto("/en/admin/learning-paths");

  await expect(page.getByRole("heading", { name: /All paths/ })).toBeVisible();

  // The page must be interactive before the click, or it is dropped.
  await page.waitForLoadState("networkidle");
  await page
    .getByRole("button", { name: /^Remove$/ })
    .first()
    .click();

  const restore = page.getByRole("button", { name: /^Restore$/ });
  await expect(restore.first()).toBeVisible({ timeout: 15_000 });

  await restore.first().click();
  await expect(page.getByRole("button", { name: /^Restore$/ })).toHaveCount(0, {
    timeout: 15_000,
  });
});
