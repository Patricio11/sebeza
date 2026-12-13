// Clean (no overlays) 9:16 app clips, set 4 (shortlist links), test server only.
// Stages its own state in the TEST database and puts it back afterwards.
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { rmSync, readFileSync } from "node:fs";
const repo = process.argv[2], out = process.argv[3];
const require = createRequire(repo + "/package.json");
const { chromium } = require("playwright");
const postgres = require("postgres");
const ffmpeg = createRequire(repo + "/docs/social_media/videos/package.json")("ffmpeg-static");
const BASE = "http://localhost:3100";
// Narrower than sets 1 to 3 so dialog text reads on the phone frame.
const VIEW = { width: 540, height: 960 };

let dbUrl = "";
for (const raw of readFileSync(repo + "/.env.test.local", "utf8").replace(/^﻿/, "").split(/\r?\n/)) {
  const m = raw.match(/^\s*DATABASE_URL\s*=\s*(.*)\s*$/); if (m) dbUrl = m[1].replace(/^["']|["']$/g, "");
}
if (!/localhost:54329\/sebenza_test/.test(dbUrl)) { console.error("REFUSING: not the test database"); process.exit(1); }
const sql = postgres(dbUrl, { max: 1 });

const ORG = "org_discovery-bank", USER = "user_naledi-k", VAC = "vac_ad-shortlist", FLAG = "feature_flag_shortlist_share";
const AGENCY = "Khanya Recruitment";
const PEOPLE = [["inv_ad-sl-1", "prof_lerato-n"], ["inv_ad-sl-2", "prof_andile-z"]];
const [{ name: realName, org_kind: realKind }] = await sql`SELECT name, org_kind FROM organizations WHERE id = ${ORG}`;
async function restore() {
  await sql`DELETE FROM vacancies WHERE id = ${VAC}`;
  await sql`DELETE FROM notifications WHERE kind IN ('vacancy.share.sent', 'vacancy.share.response')`;
  await sql`DELETE FROM platform_settings WHERE key = ${FLAG}`;
  await sql`UPDATE organizations SET name = ${realName === AGENCY ? "Discovery Bank" : realName}, org_kind = ${realKind} WHERE id = ${ORG}`;
}
await restore();
await sql`UPDATE organizations SET name = ${AGENCY}, org_kind = 'recruitment_agency' WHERE id = ${ORG}`;
await sql`INSERT INTO platform_settings (key, value) VALUES (${FLAG}, 'true'::jsonb) ON CONFLICT (key) DO UPDATE SET value = 'true'::jsonb`;
await sql`INSERT INTO vacancies (id, organization_id, created_by_user_id, title, profession_slug, province_slug, status, skill_slugs, skill_any_of)
  VALUES (${VAC}, ${ORG}, ${USER}, 'Software Developer', 'software-developer', 'gauteng', 'open',
          ${["react", "node", "python", "typescript"]}, ${sql.json([["react", "node", "python"]])})`;
for (const [id, prof] of PEOPLE) {
  await sql`INSERT INTO vacancy_invitations (id, vacancy_id, profile_id, invited_by_user_id, state, responded_at) VALUES (${id}, ${VAC}, ${prof}, ${USER}, 'accepted', now())`;
}

const browser = await chromium.launch();
const accept = (p) => p.evaluate(() => [...document.querySelectorAll("button")].find((x) => /accept all/i.test(x.textContent ?? ""))?.click());
const glide = (p, px, ms) => p.evaluate(({ px, ms }) => new Promise((res) => { const s = performance.now(), f = scrollY;
  const step = (n) => { const t = Math.min(1, (n - s) / ms); scrollTo(0, f + px * t); t < 1 ? requestAnimationFrame(step) : res(); }; requestAnimationFrame(step); }), { px, ms });
// Put the first element holding this text `off` pixels from the top.
const textToY = (p, text, off) => p.evaluate(({ text, off }) => {
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) if (n.nodeValue.includes(text) && n.parentElement.offsetParent) { scrollTo(0, n.parentElement.getBoundingClientRect().top + scrollY - off); return; }
}, { text, off });
// The test server builds links from localhost; production shows the real domain.
const realDomain = (p) => p.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (n.nodeValue.includes("localhost:3100")) n.nodeValue = n.nodeValue.replace(/https?:\/\/localhost:3100/g, "https://sebenzasa.com");
  document.querySelectorAll("input").forEach((i) => { if (i.value.includes("localhost:3100")) i.value = i.value.replace(/https?:\/\/localhost:3100/g, "https://sebenzasa.com"); }); });
async function signIn(p, email, dest) {
  await p.goto(BASE + "/sign-in", { waitUntil: "load" });
  await p.fill('input[type="email"]', email); await p.fill('input[type="password"]', "sebenza-dev-2026");
  await p.getByRole("button", { name: /sign in/i }).click(); await p.waitForURL(dest, { timeout: 30000 });
  await accept(p); await p.waitForTimeout(300);
}
async function clip(name, fn) {
  const ctx = await browser.newContext({ viewport: VIEW, serviceWorkers: "block", permissions: ["clipboard-read", "clipboard-write"], recordVideo: { dir: out, size: VIEW } });
  const t0 = Date.now(); let lead = 0; const mark = () => { lead = Date.now() - t0; };
  const p = await ctx.newPage(); await fn(p, mark); await ctx.close();
  const webm = await p.video().path();
  const r = spawnSync(ffmpeg, ["-y", "-ss", (lead / 1000).toFixed(2), "-i", webm, "-vf", "scale=1080:1920:flags=lanczos", "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-r", "30", `${out}/${name}.mp4`], { stdio: ["ignore", "ignore", "pipe"] });
  if (r.status !== 0) throw new Error(String(r.stderr)); rmSync(webm); console.log("clip", name);
}
const dialogOf = (p) => p.locator('[role="dialog"][aria-labelledby]');
async function openVacancy(p) {
  await signIn(p, "naledi.khumalo@discovery.co.za", /employer/);
  await p.goto(`${BASE}/employer/vacancies/${VAC}`, { waitUntil: "load" }); await p.waitForTimeout(1500);
  await textToY(p, "Shortlist links", 190); await p.waitForTimeout(700);
}

try {
  // 1. Pick the people who said yes and add a line about one of them.
  await clip("sl-pick", async (p, mark) => {
    await openVacancy(p);
    mark(); await p.waitForTimeout(1300);
    await p.getByRole("button", { name: "Share a shortlist" }).click();
    const d = dialogOf(p); await d.getByText("Who goes on the shortlist?").waitFor(); await p.waitForTimeout(1100);
    for (const who of [/Andile Z\./, /Lerato N\./]) { await d.getByRole("checkbox", { name: who }).check(); await p.waitForTimeout(750); }
    const note = d.getByLabel("Note about Lerato N."); await note.click();
    await note.pressSequentially("Strong on React. Can start in January.", { delay: 55 });
    await p.waitForTimeout(2200);
  });

  // 2. The link is ready: copy it.
  await clip("sl-link", async (p, mark) => {
    await openVacancy(p);
    await p.getByRole("button", { name: "Share a shortlist" }).click();
    const d = dialogOf(p); await d.getByText("Who goes on the shortlist?").waitFor();
    for (const who of [/Andile Z\./, /Lerato N\./]) await d.getByRole("checkbox", { name: who }).check();
    await d.getByLabel("Note about Lerato N.").fill("Strong on React. Can start in January.");
    await d.getByLabel(/Message at the top of the page/).fill("Two strong people for the role. Both can start in January.");
    await d.getByRole("button", { name: /Create link for 2 people/ }).click();
    await d.getByText("Your link is ready").waitFor({ timeout: 30000 });
    // React re-renders the field, so keep the real domain in it for the whole take.
    await p.evaluate(() => setInterval(() => document.querySelectorAll("input").forEach((i) => { if (i.value.includes("localhost:3100")) i.value = i.value.replace(/https?:\/\/localhost:3100/g, "https://sebenzasa.com"); }), 30));
    await p.waitForTimeout(600);
    mark(); await p.waitForTimeout(1900);
    await d.getByRole("button", { name: "Copy link" }).click(); await p.waitForTimeout(3200);
  });

  const [{ token }] = await sql`SELECT token FROM vacancy_shares WHERE vacancy_id = ${VAC} ORDER BY created_at DESC LIMIT 1`;
  const SHARE = `${BASE}/shortlist/${token}`;

  // 3. The client opens it with no account.
  await clip("sl-client", async (p, mark) => {
    await p.goto(SHARE, { waitUntil: "load" }); await accept(p); await p.waitForTimeout(1500);
    mark(); await p.waitForTimeout(2400); await glide(p, 560, 3600); await p.waitForTimeout(2500);
  });

  // 4. Profiles, and the answer.
  await clip("sl-answer", async (p, mark) => {
    await p.goto(SHARE, { waitUntil: "load" }); await accept(p); await p.waitForTimeout(1500);
    await textToY(p, "people on this shortlist", 90); await p.waitForTimeout(700);
    mark(); await p.waitForTimeout(2200);
    await p.getByRole("group", { name: "Your answer for Andile Z." }).getByRole("button", { name: "Interested" }).click();
    await p.waitForTimeout(2200);
    await p.getByRole("group", { name: "Your answer for Lerato N." }).getByRole("button", { name: "Interested" }).click();
    await p.waitForTimeout(3200);
  });

  // 5. What the page promises.
  await clip("sl-privacy", async (p, mark) => {
    await p.goto(SHARE, { waitUntil: "load" }); await accept(p); await p.waitForTimeout(1500);
    await textToY(p, "What you are looking at", 200); await p.waitForTimeout(800);
    mark(); await p.waitForTimeout(6000);
  });

  // 6. The person was told.
  await clip("sl-told", async (p, mark) => {
    await signIn(p, "lerato-n@example.co.za", "**/dashboard**");
    await p.goto(`${BASE}/dashboard/invitations/inv_ad-sl-1`, { waitUntil: "load" }); await p.waitForTimeout(1500);
    await textToY(p, "Shared with their hiring contact", 230); await p.waitForTimeout(800);
    mark(); await p.waitForTimeout(6000);
  });
} finally {
  await browser.close();
  await restore();
  await sql.end();
}
