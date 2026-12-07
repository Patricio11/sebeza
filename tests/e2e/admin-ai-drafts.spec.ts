/**
 * AI drafts are reviewable where the admin can find them (2026-12-07).
 *
 * The founder drafted blueprints in bulk and learning-path entries and
 * could not tell where they went or what to do next. Both screens now
 * keep every pending draft in a "Drafts waiting for your review" list and
 * open each in the wide review dialog, with labelled fields.
 *
 * No model is called: the drafts are inserted straight into the tables,
 * exactly as the drafting actions leave them. Rows are per-project because
 * desktop and mobile-360 share one database.
 */
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const SEED_PASSWORD = "sebenza-dev-2026";
const ADMIN_EMAIL = "admin@sebenzasa.com";

let sql: ReturnType<typeof postgres> | null = null;
const touchedProfessions: string[] = [];


test.beforeAll(async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL missing");
  sql = postgres(url, { max: 1 });
});

test.afterAll(async () => {
  if (!sql) return;
  await sql`DELETE FROM catalog_drafts WHERE id LIKE 'cd_e2edraft%'`;
  await sql`DELETE FROM learning_paths WHERE title LIKE 'E2E draft course%'`;
  await sql`DELETE FROM blueprint_drafts WHERE id LIKE 'bd_e2edraft%'`;
  for (const slug of touchedProfessions) {
    await sql`DELETE FROM profession_skill_blueprints WHERE profession_slug = ${slug}`;
    await sql`DELETE FROM professions WHERE slug = ${slug}`;
  }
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

test("a course draft waits in the review list and is approved from the dialog", async ({
  page,
}, testInfo) => {
  const tag = testInfo.project.name.replace(/[^a-z0-9]/gi, "");
  const id = `cd_e2edraft${tag}`;
  const title = `E2E draft course ${tag}`;
  const admin = await sql!<{ id: string }[]>`
    SELECT id FROM app_user WHERE email = ${ADMIN_EMAIL} LIMIT 1`;
  const skill = (
    await sql!<{ slug: string; label: string }[]>`
      SELECT slug, label FROM skills ORDER BY slug LIMIT 1`
  )[0]!;
  await sql!`DELETE FROM catalog_drafts WHERE id = ${id}`;
  await sql!`DELETE FROM learning_paths WHERE title = ${title}`;
  await sql!`
    INSERT INTO catalog_drafts (id, skill_slugs, payload, state, raw_model, created_by_user_id)
    VALUES (${id}, ${[skill.slug]}, ${sql!.json({
      title,
      provider: "E2E College",
      providerKind: "tvet",
      cost: "free",
      costNote: null,
      outcome: "A certificate that proves the skill.",
      durationWeeks: 12,
      unlocksSkills: [skill.label],
      national: true,
    })}, 'pending', 'e2e-model', ${admin[0]!.id})`;

  await signInAdmin(page);
  await page.goto("/en/admin/learning-paths");
  await expect(page.getByText("Drafts waiting for your review")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await dismissCookies(page);

  const row = page.getByRole("listitem").filter({ hasText: title });
  await row.getByRole("button", { name: "Review" }).click();

  const dialog = page.locator('[role="dialog"][aria-labelledby]');
  await expect(dialog.getByLabel("Course title")).toHaveValue(title);
  await expect(dialog.getByLabel("Provider", { exact: true })).toHaveValue(
    "E2E College",
  );
  await expect(dialog.getByText("Written by AI, not live")).toBeVisible();

  // No link: approval waits for the "I checked it is real" confirmation.
  const approve = dialog.getByRole("button", {
    name: /approve into catalogue/i,
  });
  await expect(approve).toBeDisabled();
  await dialog.getByRole("checkbox", { name: /No link added/ }).check();
  await expect(approve).toBeEnabled();
  await approve.click();

  await expect
    .poll(
      async () =>
        (
          await sql!<{ n: number }[]>`
            SELECT count(*)::int AS n FROM learning_paths WHERE title = ${title}`
        )[0]!.n,
      { timeout: 30_000 },
    )
    .toBe(1);
  const state = await sql!<{ state: string }[]>`
    SELECT state FROM catalog_drafts WHERE id = ${id}`;
  expect(state[0]!.state).toBe("approved");
});

test("a blueprint draft for another profession is listed and approved from the dialog", async ({
  page,
}, testInfo) => {
  const tag = testInfo.project.name.replace(/[^a-z0-9]/gi, "");
  const id = `bd_e2edraft${tag}`;
  // Its own throwaway profession: every seeded one already has live rows,
  // and approving a draft replaces them.
  const profession = {
    slug: `e2edraft-role-${tag}`,
    label: `E2E Draft Role ${tag}`,
  };
  touchedProfessions.push(profession.slug);
  await sql!`
    INSERT INTO professions (slug, label) VALUES (${profession.slug}, ${profession.label})
    ON CONFLICT (slug) DO NOTHING`;
  await sql!`DELETE FROM profession_skill_blueprints WHERE profession_slug = ${profession.slug}`;
  const skills = await sql!<{ slug: string; label: string }[]>`
    SELECT slug, label FROM skills ORDER BY slug LIMIT 5`;
  await sql!`DELETE FROM blueprint_drafts WHERE profession_slug = ${profession.slug}`;
  await sql!`
    INSERT INTO blueprint_drafts (id, profession_slug, payload, state, raw_model)
    VALUES (${id}, ${profession.slug}, ${sql!.json({
      core: skills.slice(0, 3).map((s) => s.slug),
      expected: [skills[3]!.slug],
      tracks: [{ name: "Team lead", skills: [skills[4]!.slug] }],
      proveIt: {},
      newSkills: [],
    })}, 'pending', 'e2e-model')`;

  await signInAdmin(page);
  await page.goto("/en/admin/blueprints");
  await expect(page.getByText("Drafts waiting for your review")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await dismissCookies(page);

  await page
    .getByRole("button", {
      name: `Review the draft for ${profession.label}`,
      exact: true,
    })
    .click();

  const dialog = page.locator('[role="dialog"][aria-labelledby]');
  await expect(
    dialog.getByRole("heading", {
      name: `Proposed blueprint for ${profession.label}`,
    }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("checkbox", { name: `Keep ${skills[0]!.label}` }),
  ).toBeChecked();

  // Untick the expected skill; approve the rest.
  await dialog
    .getByRole("checkbox", { name: `Keep ${skills[3]!.label}` })
    .uncheck();
  await dialog.getByRole("button", { name: /approve 4 skills/i }).click();

  await expect
    .poll(
      async () =>
        (
          await sql!<{ n: number }[]>`
            SELECT count(*)::int AS n FROM profession_skill_blueprints
            WHERE profession_slug = ${profession.slug}`
        )[0]!.n,
      { timeout: 30_000 },
    )
    .toBe(4);
  const state = await sql!<{ state: string }[]>`
    SELECT state FROM blueprint_drafts WHERE id = ${id}`;
  expect(state[0]!.state).toBe("approved");
});
