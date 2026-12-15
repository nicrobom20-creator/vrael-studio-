// Скриншоты/кадры: node scripts/shoot.mjs --w 1280 --h 720 --ps 0.03,0.2 --out shots/x --tier high [--video 30 --fps 30 --from 0 --to 1]
import { chromium } from "playwright-core";
import fs from "node:fs";
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const W = +arg("w", 1280), H = +arg("h", 720), out = arg("out", "shots/s"), tier = arg("tier", "high");
const ps = arg("ps", "0.03").split(",").map(Number);
const video = +arg("video", 0), fps = +arg("fps", 30), from = +arg("from", 0), to = +arg("to", 1);
const extra = arg("q", "");
const start = +arg("start", 0);
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl"] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const errors = [];
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning" || m.text().startsWith("MAT")) errors.push(m.type() + ": " + m.text().slice(0, 300)); });
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
await page.goto("http://localhost:3456/?capture=1&tier=" + tier + "&g=0" + extra, { waitUntil: "load" });
await page.waitForFunction(() => window.__zim && window.__zim.ready(), null, { timeout: 180000 });
await page.evaluate(() => { window.__zim.render(0.01, 0.5); window.__zim.render(0.01, 0.6); });
await page.waitForTimeout(1500);
const t0 = Date.now();
if (video) {
  const n = Math.round(video * fps);
  fs.mkdirSync(out, { recursive: true });
  for (let i = start; i < n; i++) {
    const k = i / (n - 1);
    const e = k; // линейно; сюжет сам содержит ускорения
    const p = from + (to - from) * e;
    await page.evaluate(([p, t, dt]) => window.__zim.render(p, t, dt), [p, 1 + i / fps, 1 / fps]);
    await page.screenshot({ timeout: 180000, path: out + "/f" + String(i).padStart(5, "0") + ".jpg", type: "jpeg", quality: 88 });
    if (i % 60 === 0) console.log("frame", i, "/", n, ((Date.now() - t0) / 1000).toFixed(0) + "s");
  }
} else {
  for (const p of ps) {
    // прогрев: несколько кадров с ходом времени (снег, дыхание, сканер)
    for (let j = 0; j < 4; j++) await page.evaluate(([p, t]) => window.__zim.render(p, t, 1 / 30), [p, 3 + j / 30]);
    const tA = Date.now();
    await page.evaluate(([p]) => window.__zim.render(p, 3.2, 1 / 30), [p]);
    const ms = Date.now() - tA;
    await page.waitForTimeout(1600);
    await page.evaluate(([p]) => window.__zim.render(p, 3.25, 1 / 30), [p]);
    await page.screenshot({ timeout: 180000, path: out + "_" + p.toFixed(3) + ".png" });
    console.log("shot", p, JSON.stringify(await page.evaluate(() => window.__info)));
  }
}
console.log("ERRORS", JSON.stringify([...new Set(errors)].slice(0, 20), null, 1));
await browser.close();
