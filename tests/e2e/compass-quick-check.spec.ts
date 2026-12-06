/**
 * Career compass Quick check (2026-12-06): two practice questions on the
 * next-step card. The seeker reveals what a good answer covers and judges
 * themselves; nothing is stored and no request leaves the page.
 */
import { expect, test } from "@playwright/test";
import postgres from "postgres";

const SEED_PASSWORD = "sebenza-dev-2026";
const SEEKER_EMAIL = "lerato-n@example.co.za";
const FLAG = "feature_flag_role_blueprints";

let sql: ReturnType<typeof postgres> | null = null;

test.beforeAll(async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL missing");
  sql = postgres(url, { max: 1 });
  await sql`
    INSERT INTO platform_settings (key, value)
    VALUES (${FLAG}, 'true'::jsonb)
    ON CONFLICT (key) DO UPDATE SET value = 'true'::jsonb, updated_at = now()
  `;
});

test.afterAll(async () => {
  if (!sql) return;
  await sql`DELETE FROM platform_settings WHERE key = ${FLAG}`;
  await sql.end();
  sql = null;
});

test("a seeker answers the quick check without any server call", async ({
  page,
}) => {
  await page.goto("/en/sign-in");
  await page.locator("#email").fill(SEEKER_EMAIL);
  await page.locator("#password").fill(SEED_PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 30_000 });
  await page.goto("/en/dashboard/grow?tab=next");

  const card = page.locator('section[aria-labelledby="next-step-h"]');
  await expect(card).toBeVisible();
  const fold = card.locator("details").filter({ hasText: /Quick check/ });
  await fold.locator("summary").click();
  await expect(fold.getByText("Question 1 of 2")).toBeVisible();

  // From here on the check must be pure client state.
  const posts: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST") posts.push(r.url());
  });

  for (const n of [1, 2]) {
    await expect(fold.getByText(`Question ${n} of 2`)).toBeVisible();
    await fold
      .getByRole("button", { name: "Show what a good answer covers" })
      .click();
    await expect(fold.getByText("A good answer covers")).toBeVisible();
    await fold.getByRole("button", { name: "I could answer that" }).click();
  }

  await expect(fold.getByText(/You could answer both/)).toBeVisible();
  await expect(fold.getByText(/Nothing is saved, scored/)).toBeVisible();
  expect(posts).toEqual([]);

  // The honest next action sits right below, untouched.
  await expect(
    card.getByRole("button", { name: "I already have this" }),
  ).toBeVisible();
});
