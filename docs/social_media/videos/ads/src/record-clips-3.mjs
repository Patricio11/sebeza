// Clean (no overlays) 9:16 app clips, set 3 (government, CV, compass, sharing), test server only.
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

const toY = (p, re, off) => p.evaluate(({ src, off }) => { const r = new RegExp(src, "i"); const h = [...document.querySelectorAll("h1,h2,h3")].find((e) => r.test(e.textContent)); if (h) scrollTo(0, h.getBoundingClientRect().top + scrollY - off); }, { src: re, off });
// The test server builds links from localhost; production shows the real domain.
const realDomain = (p) => p.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (n.nodeValue.includes("localhost:3100")) n.nodeValue = n.nodeValue.replace(/https?:\/\/localhost:3100/g, "https://sebenzasa.com");
  document.querySelectorAll("input").forEach((i) => { if (i.value.includes("localhost:3100")) i.value = i.value.replace(/https?:\/\/localhost:3100/g, "https://sebenzasa.com"); }); });
await clip("gov-overview", async (p, mark) => {
  await signIn(p, "admin@sebenzasa.com", /admin|gov/);
  await p.goto(BASE + "/gov", { waitUntil: "load" }); await p.waitForTimeout(1500);
  mark(); await p.waitForTimeout(2200); await glide(p, 720, 4200); await p.waitForTimeout(2000);
});
await clip("gov-provinces", async (p, mark) => {
  await signIn(p, "admin@sebenzasa.com", /admin|gov/);
  await p.goto(BASE + "/gov/provinces", { waitUntil: "load" }); await p.waitForTimeout(1500);
  mark(); await p.waitForTimeout(1300);
  await p.getByRole("link", { name: /Gauteng/ }).first().click(); await p.waitForLoadState("load"); await p.waitForTimeout(1500);
  await glide(p, 650, 4000); await p.waitForTimeout(1000);
});
await clip("gov-brief", async (p, mark) => {
  await signIn(p, "admin@sebenzasa.com", /admin|gov/);
  await p.goto(BASE + "/gov/brief", { waitUntil: "load" }); await p.waitForTimeout(1500);
  mark(); await p.waitForTimeout(1200); await glide(p, 420, 4500); await p.waitForTimeout(800);
});
await clip("insights-heat", async (p, mark) => {
  await p.goto(BASE + "/insights", { waitUntil: "load" }); await accept(p); await p.waitForTimeout(1500);
  await toY(p, "Supply heatmap", 140); await p.waitForTimeout(900);
  mark(); await p.waitForTimeout(1200); await glide(p, 260, 4500); await p.waitForTimeout(800);
});
await clip("cv", async (p, mark) => {
  await signIn(p, "andile-z@example.co.za", "**/dashboard**");
  await p.goto(BASE + "/dashboard/cv", { waitUntil: "load" }); await p.waitForTimeout(1500); await realDomain(p);
  mark(); await p.waitForTimeout(1800); await glide(p, 300, 3800); await p.waitForTimeout(600);
  await glide(p, -300, 900); await p.waitForTimeout(500);
  await p.getByRole("button", { name: /print \/ save as pdf/i }).hover(); await p.waitForTimeout(2600);
});
await clip("share-profile", async (p, mark) => {
  await signIn(p, "andile-z@example.co.za", "**/dashboard**");
  await p.goto(BASE + "/dashboard/profile", { waitUntil: "load" }); await p.waitForTimeout(1500); await realDomain(p);
  await p.evaluate(() => scrollTo(0, 250)); await p.waitForTimeout(600);
  mark(); await p.waitForTimeout(1500);
  await p.getByRole("button", { name: /^copy link$/i }).first().click().catch(() => {}); await realDomain(p); await p.waitForTimeout(2800);
});
await clip("compass", async (p, mark) => {
  await signIn(p, "andile-z@example.co.za", "**/dashboard**");
  await p.goto(BASE + "/dashboard/grow", { waitUntil: "load" }); await p.waitForTimeout(1500);
  mark(); await p.waitForTimeout(2600); await glide(p, 330, 3200); await p.waitForTimeout(1200);
  await p.getByRole("button", { name: /i already have this/i }).first().hover(); await p.waitForTimeout(2200);
  await p.getByText(/quick check/i).first().click(); await p.waitForTimeout(600); await glide(p, 260, 1200); await p.waitForTimeout(2600);
});
await clip("share-card", async (p, mark) => {
  await signIn(p, "andile-z@example.co.za", "**/dashboard**");
  await p.goto(BASE + "/dashboard", { waitUntil: "load" }); await p.waitForTimeout(1500);
  await toY(p, "Know someone looking for work", 520); await p.waitForTimeout(700);
  mark(); await glide(p, 260, 2500); await p.waitForTimeout(500);
  await p.getByRole("link", { name: /share on whatsapp/i }).or(p.getByRole("button", { name: /share on whatsapp/i })).first().hover(); await p.waitForTimeout(3000);
});
await browser.close();
