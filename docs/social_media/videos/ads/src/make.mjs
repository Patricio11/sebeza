// Builds one Sebenza ad (9:16, 1080x1920) from a spec in ./specs/<id>.json:
// motion-graphic scenes + clean recordings of the real app on a phone +
// voiceover + word-by-word captions + an original instrumental bed.
//
//   AD_PYTHON=<python with edge-tts + numpy> node make.mjs <id>
//
// Output lands in ../<id>/ : <id>.mp4, <id>-no-music.mp4, SCRIPT.md
// The app clips in ./clips were recorded against the disposable TEST
// database only (serve-test.mjs + record-clips-*.mjs). Never the live register.

import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, copyFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const SRC = path.dirname(fileURLToPath(import.meta.url)).replace(/\\/g, "/");
const REPO = path.resolve(SRC, "../../../../..").replace(/\\/g, "/");
const id = process.argv[2];
const spec = JSON.parse(readFileSync(`${SRC}/specs/${id}.json`, "utf8"));
const WORK = `${SRC}/.work/${id}`, OUT = path.resolve(SRC, "..", id).replace(/\\/g, "/");
mkdirSync(WORK, { recursive: true }); mkdirSync(OUT, { recursive: true });
const { chromium } = createRequire(REPO + "/package.json")("playwright");
const ffmpeg = createRequire(REPO + "/docs/social_media/videos/package.json")("ffmpeg-static");
const PY = process.env.AD_PYTHON ?? "python";
const run = (cmd, args, cwd = WORK) => { const r = spawnSync(cmd, args, { cwd, encoding: "utf8" }); if (r.status !== 0) throw new Error(`${cmd} failed:\n${(r.stderr || "").slice(-2500)}`); return r; };
const ff = (args) => run(ffmpeg, args);
const n2 = (i) => String(i).padStart(2, "0");

// ---- 1. voice ----
if (!process.env.SKIP_VOICE) run(PY, ["-I", `${SRC}/voice.py`, `${SRC}/specs/${id}.json`, WORK]);
const wordsMeta = JSON.parse(readFileSync(`${WORK}/words.json`, "utf8"));
const L = spec.lines.map((l, i) => {
  const ws = wordsMeta[i]; if (!ws.length) throw new Error(`no word timings for line ${i}`);
  const a = Math.max(0, ws[0].a - 0.06), b = ws[ws.length - 1].a + ws[ws.length - 1].d + 0.16;
  ff(["-y", "-i", `l${n2(i)}.mp3`, "-af", `atrim=start=${a.toFixed(3)}:end=${b.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=out:st=${(b - a - 0.05).toFixed(3)}:d=0.05`, "-ar", "48000", "-ac", "1", `t${n2(i)}.wav`]);
  // caption words <- spoken word timings (the tail absorbs any spoken-only extras)
  const caps = l.t.split(" ");
  const starts = caps.map((_, j) => (j < ws.length ? ws[j].a - a : null));
  if (starts.includes(null) || (ws.length !== caps.length && !l.say)) console.warn(`  line ${i}: ${caps.length} caption words vs ${ws.length} spoken`);
  for (let j = 0; j < caps.length; j++) if (starts[j] === null) starts[j] = (b - a) * (j / caps.length);
  return { i, text: l.t, gap: l.gap ?? 0.4, dur: b - a, caps, starts, file: `t${n2(i)}.wav` };
});

// ---- 2. timeline ----
const speech = L.reduce((s, l) => s + l.dur, 0), gapSum = L.reduce((s, l) => s + l.gap, 0);
const TAIL = spec.tail ?? 1.2;
const k = spec.total ? (spec.total - TAIL - speech) / gapSum : 1;
let t = 0; for (const l of L) { t += l.gap * k; l.start = t; t += l.dur; l.end = t; }
const TOTAL = spec.total ?? Math.ceil((t + TAIL) * 10) / 10;
const scenes = spec.scenes.map((s, i) => ({ ...s, i, start: i === 0 ? 0 : L[s.at].start - 0.35 }));
scenes.forEach((s, i) => { s.stop = i < scenes.length - 1 ? scenes[i + 1].start : TOTAL; });
const st = (i, off = 0) => (L[i].start + off).toFixed(2) + "s";
console.log(`${id}: ${TOTAL}s, gap scale ${k.toFixed(2)}, scenes at ${scenes.map((s) => s.start.toFixed(2)).join(" ")}`);

// ---- 3. graphics ----
const PHONE = { x: 213, y: 110, w: 654, bezel: 21, status: 58, sw: 612, sh: 1088 };
PHONE.h = PHONE.sh + PHONE.status + PHONE.bezel * 2;
const phoneHtml = (filled) => `<div class="phone${filled ? " filled" : ""}">
  <i class="btn l1"></i><i class="btn l2"></i><i class="btn l3"></i><i class="btn r1"></i>
  <div class="glass"><div class="status"><span class="time">9:41</span><span class="island"></span>
   <span class="sys"><span class="sig"><b></b><b></b><b></b><b></b></span><span class="net">5G</span><span class="bat"><b></b></span></span></div>
   <div class="app"></div><div class="home"></div></div></div>`;
const BASE_CSS = `
:root{--paper:#fbf8f0;--deep:#003d1f;--soft:#0a8c50;--gold:#c98214;--bright:#f5a623;--red:#de3831;--ink:#14110b}
*{margin:0;padding:0;box-sizing:border-box}html,body{width:1080px;height:1920px;overflow:hidden}
body{font-family:"Fraunces",Georgia,serif;color:var(--paper)}
.phone{position:absolute;left:${PHONE.x}px;top:${PHONE.y}px;width:${PHONE.w}px;height:${PHONE.h}px;border-radius:92px;border:${PHONE.bezel - 6}px solid #050505;
 box-shadow:0 0 0 2px #8f8f94,0 0 0 6px #3b3b3f,0 0 0 7px #151517}
.phone.filled{box-shadow:0 0 0 2px #8f8f94,0 0 0 6px #3b3b3f,0 0 0 7px #151517,0 50px 110px rgba(0,0,0,.6),0 12px 30px rgba(0,0,0,.4)}
.btn{position:absolute;width:7px;background:linear-gradient(90deg,#2a2a2d,#6a6a6f,#2a2a2d);border-radius:3px}
.btn.l1{left:-${PHONE.bezel + 7}px;top:190px;height:56px}.btn.l2{left:-${PHONE.bezel + 7}px;top:290px;height:104px}.btn.l3{left:-${PHONE.bezel + 7}px;top:416px;height:104px}
.btn.r1{right:-${PHONE.bezel + 7}px;top:340px;height:164px}
.glass{position:absolute;inset:0;border-radius:${92 - (PHONE.bezel - 6)}px;border:6px solid #000;overflow:hidden}
.status{position:absolute;left:0;right:0;top:0;height:${PHONE.status}px;background:var(--paper);display:flex;align-items:center;justify-content:space-between;padding:6px 40px 0 46px;
 font-family:"Hanken Grotesk",sans-serif;font-weight:700;font-size:25px;color:var(--ink)}
.island{position:absolute;left:50%;top:11px;width:172px;height:42px;margin-left:-86px;border-radius:21px;background:#000}
.island::after{content:"";position:absolute;right:16px;top:14px;width:14px;height:14px;border-radius:50%;background:#16161d;box-shadow:inset 0 0 0 3px #0b0b10}
.sys{display:flex;align-items:center;gap:9px;font-size:21px}
.sig{display:flex;align-items:flex-end;gap:3px;height:20px}.sig b{width:5px;background:var(--ink);border-radius:1px}
.sig b:nth-child(1){height:7px}.sig b:nth-child(2){height:11px}.sig b:nth-child(3){height:15px}.sig b:nth-child(4){height:19px}
.bat{width:40px;height:20px;border:2px solid rgba(20,17,11,.55);border-radius:6px;padding:2px;position:relative}.bat b{display:block;width:78%;height:100%;background:var(--ink);border-radius:2px}
.bat::after{content:"";position:absolute;right:-6px;top:5px;width:3px;height:7px;background:rgba(20,17,11,.55);border-radius:0 2px 2px 0}
.app{position:absolute;left:0;right:0;top:${PHONE.status}px;bottom:0}
.phone.filled .app{background:var(--paper)}
.home{position:absolute;left:50%;bottom:9px;width:200px;height:7px;margin-left:-100px;border-radius:4px;background:rgba(20,17,11,.82)}`;
const FONTS = `<link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300..900;1,9..144,300..900&family=Hanken+Grotesk:wght@400..800&display=block" rel="stylesheet">`;

const esc = (x) => String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const builders = {
  pile(s, c) {
    const first = L[s.countLine ?? s.at];
    const sheets = Array.from({ length: 18 }, (_, i) => {
      const rot = ((i * 37) % 23) - 11, dx = ((i * 53) % 90) - 45, dy = -i * 9;
      const d = i < 4 ? -1 : first.start + ((i - 4) / 14) * (first.dur + 0.2);
      return `<div class="sheet" style="--r:${rot}deg;--dx:${dx}px;--dy:${dy}px;--d:${d.toFixed(2)}s"><b>CV</b><i></i><i></i><i style="width:60%"></i><i></i><i style="width:45%"></i></div>`;
    }).join("");
    const card = s.card ? `<div class="calls"><svg viewBox="0 0 24 24"><path d="m16 2 6 6M22 2l-6 6"/><path d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384"/></svg><div><div class="lab">${esc(s.card.label)}</div><div class="zero">${esc(s.card.value)}</div></div></div>` : "";
    const dimAt = s.card ? st(s.card.line) : st(s.nudgeLine);
    return { html: `<div class="inner"><div class="count" id="count">0</div><div class="eyebrow">${esc(s.eyebrow)}</div><div class="pilewrap"><div class="pile">${sheets}</div></div>${card}</div>`,
      css: `${c} .count{position:absolute;top:190px;left:0;right:0;text-align:center;font-size:300px;font-weight:600;line-height:1;font-variation-settings:"opsz" 144;letter-spacing:-.02em}
${c} .eyebrow{position:absolute;top:500px;left:0;right:0;text-align:center;font-family:"Hanken Grotesk",sans-serif;font-weight:700;font-size:38px;letter-spacing:.3em;text-transform:uppercase;color:rgba(251,248,240,.6)}
${c} .pile{position:absolute;left:540px;top:1010px}
.sheet{position:absolute;width:340px;height:450px;left:-170px;top:-225px;background:var(--paper);border-radius:6px;box-shadow:0 10px 30px rgba(0,0,0,.35);padding:34px 30px;animation:drop .5s cubic-bezier(.3,.9,.4,1) var(--d) both;animation-play-state:paused}
.sheet b{display:block;font-size:54px;color:var(--ink);margin-bottom:22px}.sheet i{display:block;height:12px;background:#d9d3c4;border-radius:6px;margin-bottom:20px}
@keyframes drop{0%{opacity:1;transform:translate(var(--dx),-1700px)}100%{opacity:1;transform:translate(var(--dx),var(--dy)) rotate(var(--r))}}
body.play .sheet{animation-play-state:running}
.pilewrap,.inner{position:absolute;inset:0}
body.play ${c} .pilewrap{animation:dim .5s ease ${dimAt} forwards}@keyframes dim{to{opacity:.6}}
.calls{position:absolute;left:140px;right:140px;top:880px;background:var(--ink);border:3px solid rgba(251,248,240,.25);border-radius:40px;padding:44px 50px;display:flex;align-items:center;gap:40px;opacity:0}
.calls svg{width:130px;height:130px;stroke:var(--red);fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:none}
.calls .lab{font-family:"Hanken Grotesk",sans-serif;font-weight:700;font-size:40px;letter-spacing:.22em;text-transform:uppercase;color:rgba(251,248,240,.6)}
.calls .zero{font-size:170px;font-weight:650;line-height:1}
${s.card ? `body.play .calls{animation:pop .45s ease ${st(s.card.line, 0.1)} forwards}` : ""}
body.play ${c} .inner{animation:nudge .35s ease ${st(s.nudgeLine)} 2}`,
      js: `{const el=document.getElementById("count"),t0=T0+${(first.start * 1000).toFixed(0)},d=${((first.dur + 0.2) * 1000).toFixed(0)};const f=(n)=>{const p=Math.min(1,Math.max(0,(n-t0)/d));el.textContent=Math.round(${s.count ?? 200}*p*p*(3-2*p));if(p<1)requestAnimationFrame(f)};requestAnimationFrame(f)}` };
  },
  lens(s, c) {
    const l = L[s.at];
    return { html: `<div class="ring"></div><div class="you"></div><div class="lens"></div>`,
      css: `.you{position:absolute;left:540px;top:800px;width:120px;height:120px;margin:-60px;border-radius:50%;background:var(--paper)}
.lens{position:absolute;left:540px;top:800px;width:520px;height:520px;margin:-260px;border-radius:50%;border:22px solid var(--bright);transform:translate(900px,-500px)}
.lens::after{content:"";position:absolute;left:430px;top:440px;width:170px;height:22px;background:var(--bright);border-radius:11px;transform:rotate(45deg);transform-origin:left center}
@keyframes seek{0%{transform:translate(900px,-500px)}35%{transform:translate(-260px,300px)}70%{transform:translate(160px,-120px)}100%{transform:translate(0,0)}}
body.play .lens{animation:seek ${(l.dur * 0.8).toFixed(2)}s cubic-bezier(.4,0,.2,1) ${st(s.at)} forwards}
.ring{position:absolute;left:540px;top:800px;width:120px;height:120px;margin:-60px;border-radius:50%;border:6px solid var(--paper);opacity:0}
@keyframes pulse{0%{opacity:.9;transform:scale(1)}100%{opacity:0;transform:scale(4.2)}}
body.play .ring{animation:pulse 1s ease-out ${st(s.at, l.dur * 0.8)} 2}` };
  },
  phone() { return { html: phoneHtml(true), css: "" }; },
  slam(s, c) {
    return { html: `<div class="slam" style="${s.size ? `font-size:${s.size}px;` : ""}">${esc(s.text)}</div><div class="bar"></div>`,
      css: `${c} .slam{position:absolute;top:420px;left:0;right:0;text-align:center;font-size:560px;font-weight:700;line-height:1;color:var(--bright);font-variation-settings:"opsz" 144;letter-spacing:-.03em;opacity:0}
@keyframes slam{0%{opacity:0;transform:scale(2.2)}55%{opacity:1;transform:scale(.94)}100%{opacity:1;transform:scale(1)}}
body.play ${c} .slam{animation:slam .4s cubic-bezier(.2,.9,.3,1) ${st(s.at)} forwards}
${c} .bar{position:absolute;top:1020px;left:240px;width:600px;height:26px;background:var(--paper);border-radius:13px;transform:scaleX(0);transform-origin:left}
@keyframes sweep{to{transform:scaleX(1)}}
${s.barLine != null ? `body.play ${c} .bar{animation:sweep .3s ease ${st(s.barLine)} forwards}` : ""}` };
  },
  cards(s, c) {
    let css = `${c} .card{position:absolute;left:110px;right:110px;height:270px;background:var(--paper);color:var(--ink);border-radius:22px;padding:54px 56px;box-shadow:0 18px 50px rgba(0,0,0,.4);border-left:16px solid var(--gold);opacity:0}
${c} .card .ti{font-size:84px;font-weight:620;line-height:1;letter-spacing:-.015em;font-variation-settings:"opsz" 144;display:inline-block;position:relative}
${c} .card .su{font-family:"Hanken Grotesk",sans-serif;font-weight:600;font-size:36px;color:rgba(20,17,11,.62);margin-top:22px}
${c} .card .ti::after{content:"";position:absolute;left:-10px;right:-10px;top:52%;height:12px;background:var(--red);border-radius:6px;transform:scaleX(0);transform-origin:left}
${c} .stamp{position:absolute;right:40px;top:132px;font-family:"Hanken Grotesk",sans-serif;font-weight:800;font-size:66px;letter-spacing:.08em;color:var(--red);border:9px solid var(--red);border-radius:16px;padding:6px 26px;transform:rotate(-9deg);opacity:0;background:var(--paper)}
@keyframes cardin{0%{opacity:0;transform:translateY(60px) scale(.94)}100%{opacity:1;transform:none}}
@keyframes stampin{0%{opacity:0;transform:rotate(-9deg) scale(2.4)}60%{opacity:1;transform:rotate(-9deg) scale(.92)}100%{opacity:1;transform:rotate(-9deg) scale(1)}}
@keyframes fade55{to{opacity:.55}}\n`;
    const html = s.items.map((it, j) => {
      const k2 = `${c} .c${j}`, top = 250 + j * 330, l = L[it.line];
      css += `${k2}{top:${top}px}`;
      css += j === 0 && it.line === s.at && s.i === 0 ? `${k2}{opacity:1}` : `body.play ${k2}{animation:cardin .4s cubic-bezier(.2,.9,.3,1) ${st(it.line, -0.1)} forwards}`;
      const mAt = it.markLine != null ? L[it.markLine].start + (it.markLine === it.line ? L[it.markLine].dur * 0.55 : 0.05) : null;
      if (it.mark === "strike") css += `body.play ${k2} .ti::after{animation:sweep .3s ease ${mAt.toFixed(2)}s forwards}`;
      if (it.mark === "stamp") css += `body.play ${k2} .stamp{animation:stampin .35s ease ${mAt.toFixed(2)}s forwards}`;
      void l;
      return `<div class="card c${j}"><div class="ti"${it.size ? ` style="font-size:${it.size}px"` : ""}>${esc(it.title)}</div>${it.sub ? `<div class="su">${esc(it.sub)}</div>` : ""}${it.mark === "stamp" ? `<div class="stamp">${esc(it.stamp)}</div>` : ""}</div>`;
    }).join("");
    if (s.nudgeLine != null) css += `body.play ${c} .inner{animation:nudge .35s ease ${st(s.nudgeLine)} 2}`;
    return { html: `<div class="inner">${html}</div>`, css };
  },
  end(s, c) {
    return { bg: "var(--paper)", html: `<img class="logo" src="file:///${REPO}/public/sebenza-logo.svg"><div class="url">${esc(s.url)}</div><div class="free">${esc(s.tagline)}</div>`,
      css: `.logo{position:absolute;left:140px;top:640px;width:800px;opacity:0}
@keyframes rise{from{opacity:0;transform:translateY(30px)}to{opacity:1;transform:none}}
body.play .logo{animation:rise .6s ease ${st(s.at, -0.1)} forwards}
.url{position:absolute;left:0;right:0;top:900px;text-align:center;font-family:"Hanken Grotesk",sans-serif;font-weight:800;font-size:76px;color:var(--deep);opacity:0}
body.play .url{animation:rise .5s ease ${st(s.urlLine)} forwards}
.free{position:absolute;left:0;right:0;top:1020px;text-align:center;font-family:"Hanken Grotesk",sans-serif;font-weight:700;font-size:34px;letter-spacing:.24em;text-transform:uppercase;color:var(--gold);opacity:0}
body.play .free{animation:rise .5s ease ${st(s.urlLine, 0.3)} forwards}` };
  },
};
let css = "", body = "", js = "";
for (const s of scenes) {
  const c = `.s${s.i}`, b = builders[s.type](s, c);
  css += `${c}{position:absolute;inset:0;z-index:${s.i + 1};background:${b.bg ?? "var(--deep)"};opacity:${s.i === 0 ? 1 : 0}}\n`;
  if (s.i > 0) css += `body.play ${c}{animation:in .25s ease ${(s.start - 0.25).toFixed(2)}s forwards}\n`;
  css += b.css + "\n"; body += `<div class="${c.slice(1)}">${b.html}</div>\n`; js += b.js ?? "";
}
const html = `<!doctype html><html><head><meta charset="utf-8">${FONTS}<style>${BASE_CSS}
body{background:var(--deep)}
.stripe{display:flex;height:20px;width:100%;position:absolute;left:0;bottom:0;z-index:90}
.stripe .g{flex:3;background:var(--soft)}.stripe .a{flex:2;background:var(--gold)}.stripe .r{flex:1;background:var(--red)}
@keyframes in{from{opacity:0}to{opacity:1}}
@keyframes pop{0%{opacity:0;transform:scale(.8)}60%{opacity:1;transform:scale(1.05)}100%{opacity:1;transform:scale(1)}}
@keyframes nudge{0%,100%{transform:translateX(0)}25%{transform:translateX(-14px)}75%{transform:translateX(14px)}}
@keyframes sweep{to{transform:scaleX(1)}}
${css}</style></head><body>${body}<div class="stripe"><div class="g"></div><div class="a"></div><div class="r"></div></div><div id="pre" style="position:fixed;inset:0;background:#000;z-index:999"></div>
<script>window.go=()=>{const T0=performance.now();document.getElementById("pre").remove();document.body.classList.add("play");${js}};</script></body></html>`;
writeFileSync(`${WORK}/gfx.html`, html);
writeFileSync(`${WORK}/phone.html`, `<!doctype html><html><head><meta charset="utf-8">${FONTS}<style>${BASE_CSS}html,body{background:transparent}</style></head><body>${phoneHtml(false)}</body></html>`);

if (!process.env.SKIP_GFX) {
  for (const f of readdirSync(WORK)) if (f.endsWith(".webm")) rmSync(`${WORK}/${f}`);
  const browser = await chromium.launch();
  const pp = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  await pp.goto(`file:///${WORK}/phone.html`); await pp.evaluate(() => document.fonts.ready); await pp.waitForTimeout(300);
  await pp.screenshot({ path: `${WORK}/phone.png`, omitBackground: true }); await pp.close();
  const ctx = await browser.newContext({ viewport: { width: 1080, height: 1920 }, recordVideo: { dir: WORK, size: { width: 1080, height: 1920 } } });
  const page = await ctx.newPage();
  await page.goto(`file:///${WORK}/gfx.html`);
  await page.evaluate(() => document.fonts.ready); await page.waitForLoadState("load"); await page.waitForTimeout(900);
  await page.evaluate(() => window.go());
  await page.waitForTimeout(TOTAL * 1000 + 600); await ctx.close(); await browser.close();
  // Sync marker: the page is solid black until go() fires, so the end of the
  // black lead in the recording IS the instant the choreography starts.
  const webm = await page.video().path();
  const det = run(ffmpeg, ["-i", webm, "-vf", "blackdetect=d=0.2:pix_th=0.08", "-an", "-f", "null", "-"]).stderr;
  const m = [...det.matchAll(/black_end:([\d.]+)/g)]; if (!m.length) throw new Error("sync marker not found");
  const lead = +m[0][1]; console.log("  sync lead", lead);
  ff(["-y", "-ss", lead.toFixed(3), "-i", webm, "-t", String(TOTAL), "-r", "30", "-c:v", "libx264", "-preset", "medium", "-crf", "14", "-pix_fmt", "yuv420p", "gfx.mp4"]);
}

// ---- 4. captions ----
const ts = (x) => `${Math.floor(x / 3600)}:${String(Math.floor(x / 60) % 60).padStart(2, "0")}:${(x % 60).toFixed(2).padStart(5, "0")}`;
const endAt = scenes.find((s) => s.type === "end")?.at ?? 999;
let ev = "";
for (const l of L) {
  const times = l.starts.map((x) => l.start + x), words = l.caps;
  const chunks = []; let cur = [];
  words.forEach((x, i) => { const len = cur.reduce((a, j) => a + words[j].length + 1, 0) + x.length; if (cur.length && (cur.length >= 3 || len > 17)) { chunks.push(cur); cur = []; } cur.push(i); });
  chunks.push(cur);
  const end = l.i >= endAt, style = end ? "End" : "Main", hi = end ? "&H1482C9&" : "&H23A6F5&";
  chunks.forEach((ch, ci) => ch.forEach((wi, j) => {
    const a = j === 0 ? times[wi] - 0.04 : times[wi];
    const b = j < ch.length - 1 ? times[ch[j + 1]] : ci < chunks.length - 1 ? times[chunks[ci + 1][0]] - 0.04 : l.end + 0.1;
    const txt = ch.map((x) => (x === wi ? `{\\c${hi}\\fscx108\\fscy108}${words[x]}{\\r}` : words[x])).join(" ");
    ev += `Dialogue: 0,${ts(Math.max(0, a))},${ts(b)},${style},,0,0,0,,{\\pos(540,1470)}${txt}\n`;
  }));
}
writeFileSync(`${WORK}/caps.ass`, `[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\nWrapStyle: 0\nScaledBorderAndShadow: yes\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Main,Segoe UI Black,104,&H00F0F8FB,&H00F0F8FB,&H000B1114,&H80000000,0,0,0,0,100,100,0,0,1,9,3,5,70,70,0,1\nStyle: End,Segoe UI Black,100,&H001F3D00,&H001F3D00,&H00F0F8FB,&H00000000,0,0,0,0,100,100,0,0,1,8,0,5,70,70,0,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n${ev}`);

// ---- 5. composite ----
run(PY, ["-I", `${SRC}/music.py`, `${WORK}/music.wav`, String(TOTAL), String(spec.music?.transpose ?? 0)]);
const inputs = ["-i", "gfx.mp4", "-loop", "1", "-i", "phone.png"]; let fc = "", last = "0:v", idx = 2;
const ax = PHONE.x + PHONE.bezel, ay = PHONE.y + PHONE.bezel + PHONE.status;
for (const s of scenes.filter((x) => x.type === "phone")) {
  const a0 = s.start, b0 = s.stop - 0.25;
  s.clips.forEach((cl, j) => {
    const a = j === 0 ? a0 : L[cl.line].start - 0.2 + (cl.off ?? 0), nx = s.clips[j + 1];
    const b = nx ? L[nx.line].start - 0.2 + (nx.off ?? 0) : b0, sp = cl.sp ?? 1;
    // Each clip starts two frames early and stays on a little past its cut (the next clip is
    // drawn over it). ffmpeg can switch an overlay a frame early or late, and without the
    // overlap that frame shows the empty screen. fps=30 puts the clip on the same frame times
    // as the picture under it, so both agree on which frame the cut falls on.
    inputs.push("-i", `${SRC}/clips/${cl.f}`);
    fc += `[${idx}:v]trim=start=${cl.s0 ?? 0.2}:duration=${((b - a + 0.35) * sp).toFixed(3)},setpts=(PTS-STARTPTS)/${sp}+${(a - 0.06).toFixed(3)}/TB,fps=30,scale=${PHONE.sw}:${PHONE.sh}:flags=lanczos[a${idx}];`;
    fc += `[${last}][a${idx}]overlay=${ax}:${ay}:enable='between(t,${a.toFixed(3)},${(nx ? b + 0.15 : b).toFixed(3)})':eof_action=pass[o${idx}];`; last = `o${idx}`; idx++;
  });
  fc += `[${last}][1:v]overlay=0:0:enable='between(t,${a0.toFixed(3)},${b0.toFixed(3)})'[p${s.i}];`; last = `p${s.i}`;
}
fc += `[${last}]ass=caps.ass,format=yuv420p,split=2[v][vb];`;
L.forEach((l, i) => { inputs.push("-i", l.file); fc += `[${idx + i}:a]adelay=${Math.round(l.start * 1000)}:all=1,volume=${spec.voiceGain ?? 2}[v${i}];`; });
fc += L.map((_, i) => `[v${i}]`).join("") + `amix=inputs=${L.length}:normalize=0,apad=whole_dur=${TOTAL},alimiter=limit=0.9,asplit=2[vo1][vo2];`;
inputs.push("-i", "music.wav");
fc += `[${idx + L.length}:a]volume=0.2[mu];[vo1][mu]amix=inputs=2:normalize=0,alimiter=limit=0.9[amix]`;
const enc = ["-c:v", "libx264", "-preset", "slow", "-crf", "18", "-r", "30", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-t", String(TOTAL), "-movflags", "+faststart"];
ff(["-y", ...inputs, "-filter_complex", fc, "-map", "[v]", "-map", "[amix]", ...enc, "with-music.mp4", "-map", "[vb]", "-map", "[vo2]", ...enc, "no-music.mp4"]);
copyFileSync(`${WORK}/with-music.mp4`, `${OUT}/${id}.mp4`); copyFileSync(`${WORK}/no-music.mp4`, `${OUT}/${id}-no-music.mp4`);

// contact sheet for the frame check (first, mid-line and last frames)
const picks = [0.1, ...L.map((l) => l.start + l.dur * 0.6), TOTAL - 0.15].slice(0, 16);
const sel = picks.map((x) => `eq(n\\,${Math.round(x * 30)})`).join("+");
ff(["-y", "-i", "with-music.mp4", "-vf", `select='${sel}',scale=270:480,tile=8x2`, "-fps_mode", "vfr", "-frames:v", "1", "check.png"]);

writeFileSync(`${OUT}/SCRIPT.md`, `# ${spec.title}\n\n${spec.purpose}\n\n- Length: ${TOTAL}s, 1080x1920, 30fps\n- Voice: ${spec.voice} (Microsoft neural voice)\n- Audience: ${spec.audience}\n\n## Voiceover (exact)\n\n${L.map((l) => `- ${l.start.toFixed(1)}s  ${l.text}`).join("\n")}\n\n## What is on screen\n\n${spec.notes.map((x) => `- ${x}`).join("\n")}\n\n## Before posting\n\n- [ ] Listen to the whole ad once (voice pace, how the web address is said)\n- [ ] Every line is still true of the live platform today\n- [ ] Caption for the post written (no numbers of users or hires, no job promises)\n`);
console.log(`built ${OUT}/${id}.mp4`);
