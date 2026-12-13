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
await clip("app-signup", async (p, mark) => {
  await p.goto(BASE + "/sign-up", { waitUntil: "load" }); await accept(p); await p.waitForTimeout(900);
  mark(); await p.waitForTimeout(1200);
  await p.getByText("Create a seeker profile").hover(); await p.waitForTimeout(2500);
});
const section = (name, heading, offset) => clip(name, async (p, mark) => {
  await signIn(p, "andile-z@example.co.za", "**/dashboard**");
  await p.goto(BASE + "/dashboard/profile", { waitUntil: "load" }); await p.waitForTimeout(1200);
  await p.evaluate(({ heading, offset }) => { const h = [...document.querySelectorAll("h2")].find((e) => e.textContent.trim() === heading);
    scrollTo(0, h.getBoundingClientRect().top + scrollY - offset); }, { heading, offset });
  await p.waitForTimeout(700); mark(); await glide(p, 150, 4000);
});
await section("app-skills", "Skills", 150);
await section("app-province", "Location", 420);
await section("app-availability", "Work availability", 150);
await clip("app-search", async (p, mark) => {
  await signIn(p, "naledi.khumalo@discovery.co.za", "**/employer**");
  await p.goto(BASE + "/search", { waitUntil: "load" }); await p.waitForTimeout(1200);
  const q = p.locator('input[name="q"]'); await q.click(); await p.waitForTimeout(300);
  mark(); await p.waitForTimeout(250);
  await q.pressSequentially("developer", { delay: 75 }); await p.waitForTimeout(250);
  await q.press("Enter"); await p.waitForLoadState("load"); await p.waitForTimeout(900);
  await glide(p, 900, 4500); await p.waitForTimeout(500);
});
await browser.close();
