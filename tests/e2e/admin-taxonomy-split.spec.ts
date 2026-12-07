/**
 * /admin/taxonomy/suggestions: the split editor and the "also known as" field
 * (migration 0082). The founder's queue held "Cashier and petrol
 * attendant": two roles with no "|" between them, and no way to say so.
 *
 * The suggestion is submitted by the admin account (no seeker profile),
 * so this spec touches no profile another spec depends on. Text is
 * per-project because desktop and mobile-360 share one database.
 */
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const SEED_PASSWORD = "sebenza-dev-2026";
const ADMIN_EMAIL = "admin@sebenzasa.com";

let sql: ReturnType<typeof postgres> | null = null;

test.beforeAll(async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL missing");
  sql = postgres(url, { max: 1 });
});

test.afterAll(async () => {
  if (!sql) return;
  await sql`DELETE FROM taxonomy_suggestions WHERE custom_text ILIKE '%e2esplit%'`;
  await sql`DELETE FROM professions WHERE label ILIKE '%e2esplit%'`;
  await sql.end();
  sql = null;
});

async function signInAdmin(page: Page): Promise<void> {
  await page.goto("/en/sign-in");
  await page.locator("#email").fill(ADMIN_EMAIL);
  await page.locator("#password").fill(SEED_PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(/\/admin/, { timeout: 30_000 });
}

test("split a joined line into edited parts, then promote one with an alias", async ({
  page,
}, testInfo) => {
  const tag = `e2esplit${testInfo.project.name.replace(/[^a-z0-9]/gi, "")}`;
  const joined = `Cashier and ${tag} attendant`;
  const newPart = `${tag.charAt(0).toUpperCase()}${tag.slice(1)} attendant`;
  const adminRows = await sql!<{ id: string }[]>`
    SELECT id FROM app_user WHERE email = ${ADMIN_EMAIL} LIMIT 1`;
  await sql!`DELETE FROM taxonomy_suggestions WHERE custom_text ILIKE ${`%${tag}%`}`;
  await sql!`DELETE FROM professions WHERE label ILIKE ${`%${tag}%`}`;
  await sql!`
    INSERT INTO taxonomy_suggestions (id, kind, custom_text, submitted_by_user_id)
    VALUES (${`tx_${tag}`}, 'profession', ${joined}, ${adminRows[0]!.id})`;

  await signInAdmin(page);
  await page.goto("/en/admin/taxonomy/suggestions");
  await page
    .getByRole("button", { name: /accept all/i })
    .click({ timeout: 8_000 })
    .catch(() => {});

  const card = page
    .locator("li")
    .filter({ has: page.getByText(joined, { exact: true }) })
    .first();
  await expect(card).toBeVisible();

  // Every profession row can be split now, separator or not.
  await card.getByRole("button", { name: "Split" }).click();
  const main = card.getByLabel("Main");
  const second = card.getByLabel("Also does");
  // The editor opens with a guess the admin can correct.
  await expect(main).toHaveValue("Cashier");
  await expect(second).toHaveValue(newPart);
  await expect(card.getByText("In the list", { exact: true })).toBeVisible();
  await expect(card.getByText("New, needs review", { exact: true })).toBeVisible();
  await card.screenshot({
    path: testInfo.outputPath("split-editor.png"),
  });

  await card.getByRole("button", { name: "Confirm split" }).click();
  // The write is the truth. On this Windows harness a server action can
  // commit while its refresh response stalls, so wait on the row, then
  // reload (the house idiom, same as integrations.spec).
  await expect
    .poll(
      async () =>
        (
          await sql!<{ state: string }[]>`
            SELECT state FROM taxonomy_suggestions WHERE id = ${`tx_${tag}`}`
        )[0]?.state,
      { timeout: 30_000 },
    )
    .toBe("merged");
  await page.reload();
  // The joined row is gone; the new part has its own row.
  await expect(page.getByText(joined, { exact: true })).toHaveCount(0);
  const partCard = page
    .locator("li")
    .filter({ has: page.getByText(newPart, { exact: true }) })
    .first();
  await expect(partCard).toBeVisible();

  // Promote it with an "also known as" name.
  await partCard.getByRole("button", { name: "Promote" }).click();
  await partCard
    .getByLabel(/also known as/i)
    .fill(`${tag} pump jockey`);
  await partCard.getByRole("button", { name: "Confirm promote" }).click();

  await expect
    .poll(
      async () => {
        const rows = await sql!<{ aliases: string[] }[]>`
          SELECT aliases FROM professions WHERE lower(label) = lower(${newPart})`;
        return rows[0]?.aliases ?? null;
      },
      { timeout: 30_000 },
    )
    .toEqual([`${tag} pump jockey`]);
});
