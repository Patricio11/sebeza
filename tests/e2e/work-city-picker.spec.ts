/**
 * "City you work in" picker, end to end.
 *
 *   1. A seeker searches the town list and picks Cape Town; it is still
 *      there after a reload.
 *   2. The seeker's town is not in the list: "My town isn't listed",
 *      type it, save.
 *   3. The admin sees that town, with a head count, on the Cities tab of
 *      /admin/taxonomy, adds it to the list, and the seeker's wording is
 *      replaced by the list's spelling.
 *
 * Self-resetting: the seeker's work town and the spec's town are put
 * back at start and end.
 */
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const SEED_PASSWORD = "sebenza-dev-2026";
const SEEKER_EMAIL = "andile-z@example.co.za";
const PROFILE = "prof_andile-z";
const ADMIN_EMAIL = "admin@sebenzasa.com";

let sql: ReturnType<typeof postgres> | null = null;

async function workTown(): Promise<string | null> {
  const rows = await sql!`
    SELECT current_role_city FROM profiles WHERE id = ${PROFILE}
  `;
  return (rows[0]?.current_role_city as string | null) ?? null;
}

async function cleanup() {
  if (!sql) return;
  await sql`UPDATE profiles SET current_role_city = NULL WHERE id = ${PROFILE}`;
  await sql`DELETE FROM cities WHERE slug LIKE 'e2e-worktown-%'`;
}

test.beforeAll(async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL missing, see playwright.config.");
  sql = postgres(url, { max: 1 });
  await cleanup();
});

test.afterAll(async () => {
  if (!sql) return;
  await cleanup();
  await sql.end();
  sql = null;
});

async function dismissCookieBanner(page: Page) {
  await page
    .getByRole("button", { name: /accept all/i })
    .click({ timeout: 8_000 })
    .catch(() => {});
}

async function signIn(page: Page, email: string, urlRe: RegExp) {
  await page.goto("/sign-in");
  await dismissCookieBanner(page);
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(SEED_PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(urlRe, { timeout: 30_000 });
}

test("a seeker picks a work town, or types one the admin then adds", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(180_000);
  // One town per project so desktop and 360px never collide.
  const tag = testInfo.project.name.replace(/[^a-z0-9]/gi, "").toLowerCase();
  const typed = `  zz worktown ${tag}  `;
  const label = `Zz Worktown ${tag}`;
  const slug = `e2e-worktown-${tag}`;

  await signIn(page, SEEKER_EMAIL, /\/dashboard/);
  await page.goto("/dashboard/profile");
  const section = page.locator("#current-employment");
  await section.scrollIntoViewIfNeeded();

  // 1. Search and pick from the list.
  await section.locator("#role-city-dash").click();
  await page.getByPlaceholder("Search towns").fill("cape");
  await page.getByRole("option", { name: /^Cape Town/ }).first().click();
  await section.getByRole("button", { name: "Save", exact: true }).click();
  await expect(section.getByText(/^Saved\./)).toBeVisible({ timeout: 20_000 });
  expect(await workTown()).toBe("Cape Town");

  await page.reload();
  await expect(section.locator("#role-city-dash")).toContainText("Cape Town");
  await page.screenshot({
    path: `test-results/screenshots/${testInfo.project.name}/work-town-picked.png`,
  });

  // 2. Not in the list.
  await section.locator("#role-city-dash").click();
  await page.getByRole("option", { name: /my town isn't listed/i }).click();
  await section.getByPlaceholder("Type the town you work in").fill(typed);
  await section.getByRole("button", { name: "Save", exact: true }).click();
  await expect(section.getByText(/^Saved\./)).toBeVisible({ timeout: 20_000 });
  expect(await workTown()).toBe(typed.trim().replace(/\s+/g, " "));

  // 3. The admin sees it and adds it.
  const adminCtx = await browser.newContext();
  const admin = await adminCtx.newPage();
  await signIn(admin, ADMIN_EMAIL, /\/admin/);
  await admin.goto("/admin/taxonomy?tab=cities");
  const panel = admin.getByTestId("unlisted-work-towns");
  await expect(panel).toBeVisible();
  await expect(panel).toContainText(new RegExp(`zz worktown ${tag}`, "i"));
  await admin.screenshot({
    path: `test-results/screenshots/${testInfo.project.name}/work-town-admin.png`,
    fullPage: true,
  });

  const main = admin.getByRole("main");
  await main.getByRole("button", { name: /^add/i }).first().click();
  await main.getByPlaceholder("Label (display name)").fill(label);
  await main.getByPlaceholder("slug-kebab-case").fill(slug);
  await main.getByLabel("Province", { exact: true }).click();
  await admin.getByRole("option", { name: "North West", exact: true }).click();
  await main.getByRole("button", { name: "Add", exact: true }).click();

  await expect
    .poll(workTown, { timeout: 20_000 })
    .toBe(label);
  await admin.reload();
  // The panel is not drawn at all when nothing is waiting.
  await expect(admin.getByRole("main")).toContainText(label);
  await expect(
    admin
      .getByTestId("unlisted-work-towns")
      .getByText(new RegExp(`zz worktown ${tag}`, "i")),
  ).toHaveCount(0);
  await adminCtx.close();
});
