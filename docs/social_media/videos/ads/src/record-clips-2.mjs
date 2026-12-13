// Clean (no overlays) 9:16 app clips for the ad, test server only.
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
const repo = process.argv[2], out = process.argv[3];
const require = createRequire(repo + "/package.json");
const { chromium } = require("playwright");
const ffmpeg = createRequire(repo + "/docs/social_media/videos/package.json")("ffmpeg-static");
const BASE = "http://localhost:3100";
const VIEW = { width: 756, height: 1344 };
const browser = await chromium.launch();
const accept = (p) => p.evaluate(() => [...document.querySelectorAll("button")].find((x) => /accept all/i.test(x.textContent ?? ""))?.click());
const glide = (p, px, ms) => p.evaluate(({ px, ms }) => new Promise((res) => { const s = performance.now(), f = scrollY;
  const step = (n) => { const t = Math.min(1, (n - s) / ms); scrollTo(0, f + px * t); t < 1 ? requestAnimationFrame(step) : res(); }; requestAnimationFrame(step); }), { px, ms });
async function signIn(p, email, dest) {
  await p.goto(BASE + "/sign-in", { waitUntil: "load" });
  await p.fill('input[type="email"]', email); await p.fill('input[type="password"]', "sebenza-dev-2026");
  await p.getByRole("button", { name: /sign in/i }).click(); await p.waitForURL(dest, { timeout: 30000 });
  await accept(p); await p.waitForTimeout(300);
}
async function clip(name, fn) {
  const ctx = await browser.newContext({ viewport: VIEW, serviceWorkers: "block", recordVideo: { dir: out, size: VIEW } });
  const t0 = Date.now(); let lead = 0; const mark = () => { lead = Date.now() - t0; };
  const p = await ctx.newPage(); await fn(p, mark); await ctx.close();
  const webm = await p.video().path();
  const r = spawnSync(ffmpeg, ["-y", "-ss", (lead / 1000).toFixed(2), "-i", webm, "-vf", "scale=1080:1920:flags=lanczos", "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-r", "30", `${out}/${name}.mp4`], { stdio: ["ignore", "ignore", "pipe"] });
  if (r.status !== 0) throw new Error(String(r.stderr)); rmSync(webm); console.log("clip", name);
}

await clip("emp-invite", async (p, mark) => {
  await signIn(p, "naledi.khumalo@discovery.co.za", "**/employer**");
  await p.goto(BASE + "/search?q=developer", { waitUntil: "load" }); await p.waitForTimeout(1200);
  await p.evaluate(() => scrollTo(0, 380)); await p.waitForTimeout(500); mark(); await p.waitForTimeout(500);
  for (const who of ["Andile Z.", "Lerato N.", "BSc CS Cohort 06"]) { await p.getByLabel(`Select ${who} to invite`).click(); await p.waitForTimeout(600); }
  await p.waitForTimeout(700);
  await p.getByRole("button", { name: /^Invite$/ }).click(); await p.waitForTimeout(1200);
  await p.locator("label").filter({ hasText: "Senior Software Engineer" }).locator('input[name="invite-selection-vacancy"]').check(); await p.waitForTimeout(500);
  await p.locator("textarea").pressSequentially("Hi, your profile looks like a strong match.", { delay: 28 }); await p.waitForTimeout(600);
  await p.getByRole("button", { name: /^Send \d+ invitation/ }).click(); await p.waitForTimeout(3500);
});
await clip("pub-profile", async (p, mark) => {
  await p.goto(BASE + "/p/lerato-n", { waitUntil: "load" }); await accept(p); await p.waitForTimeout(1200);
  const y = await p.evaluate(() => { const h = [...document.querySelectorAll("h1,h2,h3,p,div")].find((e) => /rest of this dossier is locked/i.test(e.textContent) && e.children.length === 0) ; return h ? h.getBoundingClientRect().top + scrollY : 2000; });
  mark(); await p.waitForTimeout(1500); await glide(p, Math.max(300, y - 600), 5500); await p.waitForTimeout(2000);
});
await clip("seeker-invites", async (p, mark) => {
  await signIn(p, "andile-z@example.co.za", "**/dashboard**");
  await p.goto(BASE + "/dashboard/invitations", { waitUntil: "load" }); await p.waitForTimeout(1200);
  mark(); await p.waitForTimeout(2200);
  await p.getByRole("link", { name: /Senior Software Engineer at Discovery/i }).first().click(); await p.waitForTimeout(1800);
  await glide(p, 800, 3000); await glide(p, 700, 2500); await p.waitForTimeout(2200);
});
await clip("seeker-privacy", async (p, mark) => {
  await signIn(p, "andile-z@example.co.za", "**/dashboard**");
  await p.goto(BASE + "/dashboard/privacy", { waitUntil: "load" }); await p.waitForTimeout(1200);
  mark(); await p.waitForTimeout(1000); await glide(p, 700, 5000); await p.waitForTimeout(800);
});
await clip("employers", async (p, mark) => {
  await p.goto(BASE + "/employers", { waitUntil: "load" }); await accept(p); await p.waitForTimeout(1200);
  mark(); await p.waitForTimeout(1500); await glide(p, 900, 5000);
});
await browser.close();
