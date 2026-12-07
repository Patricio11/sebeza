/**
 * Reach work of 2026-12-07: the pages a stranger from a search engine
 * lands on, and the nudges that turn them into the right kind of user.
 *
 *   - /employers and /recruiters: public, indexable, lead into the
 *     existing sign-up, carry FAQ structured data
 *   - /talent, /talent/in/<town>, /talent/<profession>: only exist where
 *     enough people are; anything else is a 404
 *   - /search shows the "not a job board" hint to a job hunter
 *   - robots.txt blocks /employer (the workspace) without blocking
 *     /employers, and the sitemap lists the new pages
 *
 * Every page must render with no console error (which is how a missing
 * translation key shows up).
 */
import { expect, test, type Page } from "@playwright/test";

function watchConsole(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}

async function dismissCookies(page: Page): Promise<void> {
  await page
    .getByRole("button", { name: /accept all/i })
    .click({ timeout: 5_000 })
    .catch(() => {});
}

function relevant(errors: string[]): string[] {
  // Dev-only noise that is not ours (failed third-party beacons etc.).
  return errors.filter((e) => /MISSING_MESSAGE|Hydration|Unhandled|TypeError/i.test(e));
}

for (const kind of ["employers", "recruiters"] as const) {
  test(`/${kind} is a public front door into employer sign-up`, async ({ page }, info) => {
    const errors = watchConsole(page);
    const res = await page.goto(`/en/${kind}`);
    expect(res?.status()).toBe(200);
    await dismissCookies(page);

    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // Indexable: no noindex, canonical set, FAQ structured data present.
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      new RegExp(`/${kind}$`),
    );
    const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(ld.some((s) => s.includes('"FAQPage"'))).toBe(true);

    // Live counts link into the directory.
    await expect(page.getByRole("heading", { name: "Where the talent is right now" })).toBeVisible();
    await expect(page.locator('main a[href$="/talent/in/johannesburg"]').first()).toBeVisible();

    // The primary call to action goes to the existing employer form.
    const cta = page.locator("main").getByRole("link", { name: "Register your organisation" }).first();
    await expect(cta).toHaveAttribute("href", /\/sign-up\/employer$/);

    await page.screenshot({
      path: `preview/reach-${kind}-${info.project.name}.png`,
      fullPage: true,
    });
    expect(relevant(errors)).toEqual([]);
  });
}

test("the header and footer lead to the employer page", async ({ page }, info) => {
  await page.goto("/en/search");
  await dismissCookies(page);
  if (info.project.name === "desktop") {
    await expect(
      page.locator("header").getByRole("link", { name: "For employers" }),
    ).toHaveAttribute("href", /\/employers$/);
  }
  const footer = page.locator("footer");
  await expect(footer.getByRole("link", { name: "For employers" })).toHaveAttribute("href", /\/employers$/);
  await expect(footer.getByRole("link", { name: "For recruiters" })).toHaveAttribute("href", /\/recruiters$/);
  await expect(footer.getByRole("link", { name: "Talent by town" })).toHaveAttribute("href", /\/talent$/);
});

test("the talent directory lists towns and work, and each has a page", async ({ page }, info) => {
  const errors = watchConsole(page);
  await page.goto("/en/talent");
  await dismissCookies(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "People ready to work, by town and by trade",
  );
  await page.screenshot({ path: `preview/reach-talent-hub-${info.project.name}.png`, fullPage: true });

  // Town page.
  await page.locator('main a[href$="/talent/in/johannesburg"]').first().click();
  await page.waitForURL(/\/talent\/in\/johannesburg$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("ready to work in Johannesburg");
  await expect(page).toHaveTitle(/Hire in Johannesburg/);
  await expect(page.locator("main ol > li").first()).toBeVisible();
  await expect(
    page.locator("main").getByRole("link", { name: /See all \d+ in Johannesburg/ }).first(),
  ).toHaveAttribute("href", /\/search\?province=gauteng&city=johannesburg$/);
  await page.screenshot({ path: `preview/reach-talent-town-${info.project.name}.png`, fullPage: true });

  // Profession page.
  await page.goto("/en/talent/software-developer");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("listed as Software Developer");
  await expect(page.locator("main ol > li").first()).toBeVisible();
  await page.screenshot({ path: `preview/reach-talent-profession-${info.project.name}.png`, fullPage: true });

  expect(relevant(errors)).toEqual([]);
});

test("a town or profession without enough people has no page", async ({ page }) => {
  for (const path of [
    "/en/talent/in/not-a-real-town",
    "/en/talent/not-a-real-profession",
    "/en/talent/in/Johannesburg%27%20OR%201=1",
  ]) {
    await page.goto(path);
    // Public pages stream (there is a loading boundary), so Next cannot
    // change the status line once it has started: a missing page is
    // served as the not-found screen plus a noindex tag, exactly like a
    // missing /p/<handle>. What matters: no directory page is rendered
    // and search engines are told not to index it.
    await expect(
      page.locator('meta[name="robots"][content*="noindex"]'),
      path,
    ).not.toHaveCount(0);
    await expect(page.locator("main ol > li"), path).toHaveCount(0);
    await expect(page.getByText(/ready to work in|listed as/), path).toHaveCount(0);
  }
});

test("a job hunter on /search is told what Sebenza is and where to go", async ({ page }, info) => {
  await page.goto("/en/search?q=cashier%20jobs");
  await dismissCookies(page);
  const hint = page.locator("aside").filter({ hasText: "not a job board" });
  await expect(hint).toBeVisible();
  await expect(hint.getByRole("link")).toHaveAttribute("href", /\/sign-up\/seeker$/);
  await hint.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `preview/reach-search-hint-${info.project.name}.png` });

  // An ordinary employer search does not get the hint.
  await page.goto("/en/search?q=chef");
  await expect(page.locator("aside").filter({ hasText: "not a job board" })).toHaveCount(0);
});

test("unknown filter values are dropped, not passed on", async ({ page }) => {
  const res = await page.goto("/en/search?province=%27%3B%20DROP%20TABLE&city=%3Cscript%3E&status=owner");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("DROP TABLE");
});

test("robots and sitemap expose the new pages", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /employer$");
  expect(robots).toContain("Disallow: /employer/");
  expect(robots).toContain("Allow: /employers");
  expect(robots).not.toMatch(/Disallow: \/employer\s*$/m);

  const sitemap = await (await request.get("/sitemap.xml")).text();
  for (const path of [
    "/employers",
    "/recruiters",
    "/talent",
    "/talent/in/johannesburg",
    "/talent/software-developer",
  ]) {
    expect(sitemap, path).toContain(`${path}</loc>`);
  }
});

test("a profile's title names the town", async ({ page }) => {
  await page.goto("/en/p/andile-z");
  await expect(page).toHaveTitle(/Software Developer in Johannesburg/);
});

test("a seeker can pass Sebenza on with a link that names only their town", async ({
  page,
}, info) => {
  const errors = watchConsole(page);
  await page.goto("/en/sign-in");
  await page.locator("#email").fill("andile-z@example.co.za");
  await page.locator("#password").fill("sebenza-dev-2026");
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 30_000 });
  await dismissCookies(page);

  const card = page.locator("section").filter({
    has: page.getByRole("heading", { name: "Know someone looking for work?" }),
  });
  await expect(card).toBeVisible();
  const href = await card.getByRole("link", { name: "Share on WhatsApp" }).getAttribute("href");
  expect(href).toMatch(/^https:\/\/wa\.me\/\?text=/);
  const text = decodeURIComponent(href!.split("text=")[1]!);
  expect(text).toContain("utm_source=whatsapp");
  expect(text).toContain("utm_campaign=seeker-invite");
  expect(text).toContain("utm_content=johannesburg");
  // Nothing that identifies the sharer.
  expect(text).not.toMatch(/andile|user_|@/i);

  await card.scrollIntoViewIfNeeded();
  await card.screenshot({ path: `preview/reach-share-card-${info.project.name}.png` });
  expect(relevant(errors)).toEqual([]);
});
