// Эмуляция iPhone 16 Pro (Safari-подобно): 393x852, DPR 3, iOS UA, касания. Замеры: DPR, запросы текстур/теней, кадры, треугольники.
// node scripts/mobile.mjs <url> <out-prefix> [p1,p2,...] [seconds]
import { chromium } from "playwright-core";
const url = process.argv[2], out = process.argv[3] || "shots/final/mobile";
const ps = (process.argv[4] || "0.03,0.3,0.64").split(",").map(Number);
const secs = +(process.argv[5] || 6);
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, userAgent: UA, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errs = [], reqs = [];
page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 200)); });
page.on("pageerror", (e) => errs.push(e.message));
page.on("requestfailed", (r) => errs.push("failed " + r.url()));
page.on("response", (r) => { reqs.push([r.status(), r.url().replace(url, ""), +(r.headers()["content-length"] || 0)]); });
await page.goto(url + (url.includes("?") ? "&" : "?") + "dbg=1", { waitUntil: "load" });
await page.waitForFunction(() => window.__zim && window.__dbg && window.__zim.ready(), null, { timeout: 240000 });
await page.waitForTimeout(3000);
const res = [];
for (const p of ps) {
  await page.evaluate((p) => window.scrollTo(0, p * (document.documentElement.scrollHeight - innerHeight)), p);
  await page.waitForTimeout(secs * 1000);
  const m = await page.evaluate(() => {
    const d = window.__dbg, gl = d.gl;
    const sz = { x: gl.domElement.width, y: gl.domElement.height };
    let tris = 0, meshes = 0, inst = 0; const byName = {};
    d.scene.traverse((o) => { if (o.isMesh || o.isPoints) { meshes++; const g = o.geometry; const n = (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); tris += n; } });
    return { fps: window.__zim.fps(), worstMs: window.__zim.frameMs(), pr: gl.getPixelRatio(), buf: [sz.x, sz.y], info: window.__info, sceneTris: Math.round(tris), meshes, shadowSize: (() => { let s = 0; d.scene.traverse((o) => { if (o.isDirectionalLight) s = o.shadow.mapSize.x; }); return s; })(), shadowAuto: gl.shadowMap.autoUpdate, shadowOn: gl.shadowMap.enabled, tone: gl.toneMapping };
  });
  await page.screenshot({ path: out + "_" + p.toFixed(2) + ".png" });
  res.push({ p, ...m });
}
const tex = reqs.filter((r) => /tex2k|tex\//.test(r[1])).map((r) => r[1] + ":" + r[0]);
const big = reqs.filter((r) => /tex2k/.test(r[1]) || /bg_4k/.test(r[1]));
console.log(JSON.stringify({ res, texRequests: tex.length, tex2kOr4k: big.map((r) => r[1]), totalBytes: reqs.reduce((a, r) => a + r[2], 0), bad: reqs.filter((r) => r[0] >= 400), errs }, null, 1));
await browser.close();
