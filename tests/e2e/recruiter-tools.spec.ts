/**
 * Recruiter tools, end to end (docs/RECRUITER_TOOLS_PLAN.md, VERIFY).
 *
 *   1. Flag OFF (dark ship): an unknown shortlist link shows the calm
 *      not-available page, and the vacancy page has no "Shortlist links"
 *      section.
 *   2. Flag ON: the recruiter shares the people who accepted, the link
 *      opens WITHOUT an account, carries no contact detail or salary,
 *      the reader answers "Interested", the recruiter sees the answer,
 *      the seeker sees that their profile was shared, and switching the
 *      link off takes the page away.
 *   3. Vacancy form (agency): typing "React or Node.js or Python" makes
 *      ONE "any one of" requirement, and a private client shows the
 *      description, never the name, to the seeker.
 *
 * Self-resetting: the spec's vacancies, the flag row and the org kind
 * are put back at start and end.
 */
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import postgres from "postgres";

const SEED_PASSWORD = "sebenza-dev-2026";
const SEEKER_EMAIL = "lerato-n@example.co.za";
const EMPLOYER_EMAIL = "naledi.khumalo@discovery.co.za";
const EMPLOYER_ID = "user_naledi-k";
const ORG = "org_discovery-bank";

const FLAG = "feature_flag_shortlist_share";
const VAC = "vac_e2e-recruiter-tools";
const VAC_TITLE = "E2E Shortlist Developer";
const INV_LERATO = "inv_e2e-rt-lerato";
const INV_ANDILE = "inv_e2e-rt-andile";
const FORM_TITLE_PREFIX = "E2E Any-Of Role";
const SECRET_CLIENT = "Hidden Client Holdings";
const SECRET_SALARY = "R77 777 secret band";

let sql: ReturnType<typeof postgres> | null = null;

async function setFlag(on: boolean) {
  await sql!`
    INSERT INTO platform_settings (key, value)
    VALUES (${FLAG}, ${on ? "true" : "false"}::jsonb)
    ON CONFLICT (key) DO UPDATE SET value = ${on ? "true" : "false"}::jsonb
  `;
}

async function cleanup() {
  if (!sql) return;
  await sql`DELETE FROM vacancies WHERE id = ${VAC}`;
  await sql`DELETE FROM vacancies WHERE title LIKE ${FORM_TITLE_PREFIX + "%"}`;
  await sql`
    DELETE FROM notifications
    WHERE kind IN ('vacancy.share.sent', 'vacancy.share.response')
  `;
  await sql`DELETE FROM platform_settings WHERE key = ${FLAG}`;
  await sql`
    UPDATE organizations SET org_kind = 'direct_employer' WHERE id = ${ORG}
  `;
}

async function seedVacancy() {
  await sql!`DELETE FROM vacancies WHERE id = ${VAC}`;
  await sql!`
    INSERT INTO vacancies
      (id, organization_id, created_by_user_id, title, profession_slug,
       province_slug, status, skill_slugs, skill_any_of, salary_band)
    VALUES
      (${VAC}, ${ORG}, ${EMPLOYER_ID}, ${VAC_TITLE}, 'software-developer',
       'gauteng', 'open',
       ${["react", "node", "python", "typescript"]},
       ${sql!.json([["react", "node", "python"]])},
       ${SECRET_SALARY})
  `;
  await sql!`
    INSERT INTO vacancy_invitations
      (id, vacancy_id, profile_id, invited_by_user_id, state, responded_at)
    VALUES
      (${INV_LERATO}, ${VAC}, 'prof_lerato-n', ${EMPLOYER_ID}, 'accepted', now()),
      (${INV_ANDILE}, ${VAC}, 'prof_andile-z', ${EMPLOYER_ID}, 'accepted', now())
  `;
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

async function shoot(page: Page, testInfo: TestInfo, name: string) {
  await page.screenshot({
    path: `test-results/screenshots/${testInfo.project.name}/${name}.png`,
    fullPage: true,
  });
}

async function dismissCookieBanner(page: Page) {
  await page
    .getByRole("button", { name: /accept all/i })
    .click({ timeout: 8_000 })
    .catch(() => {});
}

async function signIn(page: Page, email: string, urlRe: RegExp) {
  await page.goto("/en/sign-in");
  await dismissCookieBanner(page);
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(SEED_PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(urlRe, { timeout: 30_000 });
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Dark ship
// ─────────────────────────────────────────────────────────────────────────────

test("flag OFF: no shortlist page and no panel on the vacancy", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await setFlag(false);
  await seedVacancy();

  await page.goto("/en/shortlist/not-a-real-token-0000000000");
  await dismissCookieBanner(page);
  await expect(
    page.getByRole("heading", { name: /shortlist is no longer available/i }),
  ).toBeVisible();
  await shoot(page, testInfo, "recruiter-0-flag-off-public");

  await signIn(page, EMPLOYER_EMAIL, /\/employer/);
  await page.goto(`/en/employer/vacancies/${VAC}`);
  await expect(
    page.getByRole("heading", { name: VAC_TITLE }).first(),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Shortlist links" })).toHaveCount(0);
  // Any-of is not flag-gated: the group reads as one requirement.
  await expect(page.getByText("Any one of").first()).toBeVisible();
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. The whole shortlist arc
// ─────────────────────────────────────────────────────────────────────────────

test("flag ON: share, open without an account, answer, see it, switch off", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(240_000);
  await setFlag(true);
  await seedVacancy();

  await signIn(page, EMPLOYER_EMAIL, /\/employer/);
  await page.goto(`/en/employer/vacancies/${VAC}`);
  await dismissCookieBanner(page);
  await expect(
    page.getByRole("heading", { name: "Shortlist links" }),
  ).toBeVisible({ timeout: 30_000 });
  await shoot(page, testInfo, "recruiter-1-panel-empty");

  await page.getByRole("button", { name: "Share a shortlist" }).click();
  const dialog = page.locator('[role="dialog"][aria-labelledby]');
  await expect(dialog).toContainText("Who goes on the shortlist?");

  // A phone number in a note is refused (reveal-flow bypass).
  await dialog.getByRole("checkbox", { name: /Lerato N\./ }).check();
  await dialog.getByRole("checkbox", { name: /Andile Z\./ }).check();
  await dialog.getByLabel("Note about Lerato N.").fill("Call her on 082 555 0142");
  await dialog.getByRole("button", { name: /Create link for 2 people/ }).click();
  await expect(dialog.getByRole("alert")).toBeVisible({ timeout: 20_000 });

  await dialog
    .getByLabel("Note about Lerato N.")
    .fill("Strong on reconciliations, can start in January.");
  await dialog
    .getByLabel(/Message at the top of the page/)
    .fill("Here are the two strongest people for the role.");
  await dialog.getByLabel(/Who is this link for/).fill("Zanele at ClientCo E2E");
  await dialog.getByRole("button", { name: "7 days" }).click();
  await shoot(page, testInfo, "recruiter-2-dialog");
  await dialog.getByRole("button", { name: /Create link for 2 people/ }).click();

  await expect(dialog).toContainText("Your link is ready", { timeout: 30_000 });
  const url = await dialog.getByLabel("Shortlist link").inputValue();
  expect(url).toMatch(/\/shortlist\/[A-Za-z0-9_-]{20,}$/);
  await shoot(page, testInfo, "recruiter-3-link-ready");
  await dialog.getByRole("button", { name: "Done" }).click();

  await expect(page.getByText("Zanele at ClientCo E2E")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Live", { exact: true })).toBeVisible();

  // ── The client: a fresh browser, no account ─────────────────────────
  const sharePath = new URL(url).pathname;
  const anon = await browser.newContext({
    viewport: page.viewportSize() ?? undefined,
  });
  const client = await anon.newPage();
  await client.goto(`/en${sharePath}`);
  await dismissCookieBanner(client);
  await expect(client.getByRole("heading", { name: VAC_TITLE })).toBeVisible({
    timeout: 30_000,
  });
  await expect(client.getByText("2 people on this shortlist")).toBeVisible();
  await expect(client.getByText("Lerato N.").first()).toBeVisible();
  await expect(client.getByText("Andile Z.").first()).toBeVisible();
  await expect(
    client.getByText("Here are the two strongest people for the role."),
  ).toBeVisible();
  await expect(
    client.getByText("Strong on reconciliations, can start in January."),
  ).toBeVisible();
  await expect(client.getByText("Any one of").first()).toBeVisible();

  // Redaction: no email, no salary, nothing private in the HTML at all.
  const html = await client.content();
  expect(html).not.toContain("lerato-n@example.co.za");
  expect(html).not.toContain("andile-z@example.co.za");
  expect(html).not.toContain(SECRET_SALARY);
  expect(html).not.toContain("Zanele at ClientCo E2E");
  await expect(client.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    /noindex/,
  );
  await shoot(client, testInfo, "recruiter-4-public-shortlist");

  await client
    .getByRole("group", { name: "Your answer for Lerato N." })
    .getByRole("button", { name: "Interested" })
    .click();
  await expect(client.getByText(/Sent to Discovery Bank/)).toBeVisible({
    timeout: 20_000,
  });
  await shoot(client, testInfo, "recruiter-5-public-answered");

  // ── Back in the workspace: the answer is on the link ────────────────
  await page.reload();
  const panel = page.locator('section[aria-labelledby="shortlist-share-h"]');
  await expect(panel.getByText("Interested", { exact: true })).toBeVisible({
    timeout: 20_000,
  });
  await expect(panel.getByText("No answer yet")).toBeVisible();
  await shoot(page, testInfo, "recruiter-6-panel-answer");

  // ── The seeker was told, and sees it on the invitation ──────────────
  const seekerCtx = await browser.newContext({
    viewport: page.viewportSize() ?? undefined,
  });
  const seeker = await seekerCtx.newPage();
  await signIn(seeker, SEEKER_EMAIL, /\/dashboard/);
  await seeker.goto(`/en/dashboard/invitations/${INV_LERATO}`);
  await expect(
    seeker.getByText("Shared with their hiring contact"),
  ).toBeVisible({ timeout: 30_000 });
  await shoot(seeker, testInfo, "recruiter-7-seeker-told");
  const told = await sql!`
    SELECT count(*)::int AS n FROM notifications
    WHERE kind = 'vacancy.share.sent' AND user_id = 'user_lerato-n'
  `;
  expect(told[0]!.n).toBe(1);
  await seekerCtx.close();

  // ── Switch it off: the page goes away ───────────────────────────────
  await panel.getByRole("button", { name: "Switch this link off" }).click();
  await panel.getByRole("button", { name: "Switch it off" }).click();
  await expect(panel.getByText("Switched off")).toBeVisible({ timeout: 20_000 });

  await client.reload();
  await expect(
    client.getByRole("heading", { name: /shortlist is no longer available/i }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(client.getByText("Lerato N.")).toHaveCount(0);
  await shoot(client, testInfo, "recruiter-8-public-switched-off");
  await anon.close();
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Vacancy form: "or" makes a group, and the private client
// ─────────────────────────────────────────────────────────────────────────────

test("agency form: typed 'or' groups skills, private client hides the name", async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  const title = `${FORM_TITLE_PREFIX} ${testInfo.project.name}`;
  await sql!`DELETE FROM vacancies WHERE title = ${title}`;
  await sql!`
    UPDATE organizations SET org_kind = 'recruitment_agency' WHERE id = ${ORG}
  `;

  await signIn(page, EMPLOYER_EMAIL, /\/employer/);
  await page.goto("/en/employer/vacancies/new");
  await dismissCookieBanner(page);

  await page.getByLabel(/role title/i).fill(title);
  await page.getByRole("button", { name: "Profession" }).click();
  const professionPicker = page.getByRole("dialog", {
    name: "Profession picker",
  });
  await professionPicker.getByRole("combobox").fill("Software Developer");
  await professionPicker
    .getByRole("option", { name: /^Software Developer$/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Province" }).click();
  await page.getByRole("option", { name: "Gauteng", exact: true }).click();

  // Private client: name typed for the workspace, description for seekers.
  await page
    .getByRole("button", { name: /company isn.t on Sebenza/i })
    .click();
  await page.locator("#client-name").fill(SECRET_CLIENT);
  await page
    .getByRole("checkbox", { name: /Keep the client.s name private/ })
    .check();
  await page
    .locator("#client-description")
    .fill("A global sports-technology company");

  // "A or B or C," in the skills box: three skills, one requirement.
  const skills = page.locator("#skillSlugs");
  await skills.click();
  await skills.pressSequentially("React or Node.js or Python,", { delay: 15 });
  await expect(
    page.getByText("Reads as: React or Node.js or Python"),
  ).toBeVisible({ timeout: 10_000 });
  await skills.pressSequentially("TypeScript,", { delay: 15 });
  await page.keyboard.press("Escape");
  await shoot(page, testInfo, "recruiter-9-form-any-of");

  await page.getByRole("button", { name: /^Create vacancy$/ }).click();
  await page.waitForURL(/\/employer\/vacancies\/?(\?.*)?$/, { timeout: 30_000 });

  const rows = await sql!`
    SELECT id, skill_slugs, skill_any_of, client_confidential,
           client_description, client_name
    FROM vacancies WHERE title = ${title}
  `;
  expect(rows).toHaveLength(1);
  const row = rows[0]!;
  expect([...(row.skill_slugs as string[])].sort()).toEqual(
    ["node", "python", "react", "typescript"].sort(),
  );
  expect(row.skill_any_of).toEqual([["react", "node", "python"]]);
  expect(row.client_confidential).toBe(true);
  expect(row.client_description).toBe("A global sports-technology company");
  expect(row.client_name).toBe(SECRET_CLIENT);

  await page.goto(`/en/employer/vacancies/${row.id as string}`);
  await expect(page.getByText("Any one of").first()).toBeVisible({
    timeout: 30_000,
  });
  await shoot(page, testInfo, "recruiter-10-vacancy-any-of");

  // The seeker reads the description, never the name.
  const inv = `inv_e2e-rt-private-${testInfo.project.name}`;
  await sql!`
    INSERT INTO vacancy_invitations
      (id, vacancy_id, profile_id, invited_by_user_id, state)
    VALUES (${inv}, ${row.id as string}, 'prof_lerato-n', ${EMPLOYER_ID}, 'invited')
  `;
  await page.context().clearCookies();
  await signIn(page, SEEKER_EMAIL, /\/dashboard/);
  await page.goto(`/en/dashboard/invitations/${inv}`);
  await expect(
    page.getByText("A global sports-technology company").first(),
  ).toBeVisible({ timeout: 30_000 });
  expect(await page.content()).not.toContain(SECRET_CLIENT);
  await shoot(page, testInfo, "recruiter-11-seeker-private-client");
});
